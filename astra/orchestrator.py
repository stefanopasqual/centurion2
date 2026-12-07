#!/usr/bin/env python3
"""ASTRA — orchestratore multi-agente su Claude API.

Squadra:
  ASTRA         orchestratore: scompone l'obiettivo, assegna, ripianifica
  Architetto    rivede il piano prima dell'esecuzione
  Worker        pool parallelo (Opus 1, Opus 2, Fable 1, Fable 2, Sonnet 1, ...),
                ciascuno nel proprio git worktree con `bash` e `memoria` condivisa
  Revisori      (es. Auditor + Sicurezza) approvano ogni compito, in parallelo
  Integratore   unisce i lavori approvati e risolve i conflitti di merge
  Collaudatore  verifica il risultato integrato; se fallisce, ASTRA crea compiti
                di correzione e si ripete (fino a --rounds giri)

Il risultato è nel branch `astra/integration`; il branch corrente non viene
toccato e nulla viene pushato. Costo tracciato per agente e limitato da --budget.

ATTENZIONE: gli agenti eseguono comandi bash veri. Usa un container o una VM.

Profili (--profilo): economico = tutto Sonnet 5.5, 8 worker, budget 10 $ (predefinito);
bilanciato = Opus + Fable come nel Reel; massimo = Fable + Opus.

Esempio:
  python orchestrator.py --repo ../mio-progetto --goal "Aggiungi l'export CSV con test" --tui
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import anthropic
from pydantic import BaseModel, Field

from teams import DEFAULT_PROFILE, MODELS, PROFILES, TEAMS, worker_system_prompt

FALLBACK_BETA = "server-side-fallback-2026-07-01"
BASH_TOOL = {"type": "bash_20250124", "name": "bash"}
MEMORY_TOOL = {
    "name": "memoria",
    "description": "Bacheca condivisa da tutti gli agenti della squadra. "
                   "action='leggi' restituisce tutte le note; action='scrivi' aggiunge `testo` come nuova nota.",
    "strict": True,
    "input_schema": {
        "type": "object",
        "properties": {
            "action": {"type": "string", "enum": ["leggi", "scrivi"]},
            "testo": {"type": "string", "description": "la nota da aggiungere (vuoto per 'leggi')"},
        },
        "required": ["action", "testo"],
        "additionalProperties": False,
    },
}
PONTE_TOOLS = [
    {
        "name": "ponte_converti",
        "description": "Converte un codice profilo NordaCAD nel codice articolo SISCO (gestionale), usando la tabella di "
                       "conversione di NordaCAD. Restituisce esito, candidati e note; non indovina mai un codice.",
        "strict": True,
        "input_schema": {
            "type": "object",
            "properties": {
                "codice": {"type": "string", "description": "codice NordaCAD, es. 58428"},
                "serie": {"type": "string", "description": "serie NordaCAD, es. A58_68 (vuoto se non nota)"},
                "finitura": {"type": "string", "description": "prefisso di finitura SISCO, es. GR, BB, EV (vuoto se non nota)"},
            },
            "required": ["codice", "serie", "finitura"],
            "additionalProperties": False,
        },
    },
    {
        "name": "ponte_cerca",
        "description": "Cerca nell'anagrafica SISCO esportata (sola lettura) per codice o descrizione.",
        "strict": True,
        "input_schema": {
            "type": "object",
            "properties": {"testo": {"type": "string"}},
            "required": ["testo"],
            "additionalProperties": False,
        },
    },
    {
        "name": "ponte_distinta",
        "description": "Trasforma una distinta di taglio NordaCAD (CSV con serie, codice, lunghezza, quantità) in righe "
                       "SISCO: codici, pezzi, metri, barre, sfrido, peso, giacenza. Scrive accanto al file una BOZZA CSV "
                       "da controllare: non carica nulla sul gestionale.",
        "strict": True,
        "input_schema": {
            "type": "object",
            "properties": {
                "file": {"type": "string", "description": "percorso del CSV, relativo alla cartella di lavoro"},
                "finitura": {"type": "string", "description": "prefisso di finitura SISCO (vuoto se è nella distinta)"},
                "lama_mm": {"type": "number", "description": "spessore lama in mm; 0 se non noto"},
            },
            "required": ["file", "finitura", "lama_mm"],
            "additionalProperties": False,
        },
    },
]
PONTE_RULES = """
Ponte NordaCAD → SISCO (strumenti `ponte_converti`, `ponte_cerca`, `ponte_distinta`): lavora solo sulle
esportazioni in sola lettura, non scrive sul gestionale. Usa questi strumenti per ogni codice SISCO: non
dedurre codici a mano. Le righe con stato DA VERIFICARE o CONTROLLARE vanno riportate nel resoconto.
"""
MAX_TOOL_OUTPUT = 20_000   # caratteri di output bash rimandati al modello
COMMAND_TIMEOUT = 180      # secondi per singolo comando bash

client = anthropic.Anthropic()
_print_lock = threading.Lock()
DASH = None   # Dashboard attiva (opzione --tui)
PONTE = None  # Ponte NordaCAD → SISCO attivo (opzione --dati)
CFG = dict(PROFILES[DEFAULT_PROFILE])  # profilo di costo attivo (opzione --profilo)


def log(agent: str, msg: str) -> None:
    if DASH is not None:
        DASH.event(agent, msg)
        return
    with _print_lock:
        print(f"[{time.strftime('%H:%M:%S')}] {agent:<12} | {msg}", flush=True)


# =========================================================================== costi
class BudgetExceeded(RuntimeError):
    pass


class CostTracker:
    def __init__(self, budget_usd: float):
        self.budget = budget_usd
        self.by_agent: dict[str, float] = {}
        self._lock = threading.Lock()

    @property
    def total(self) -> float:
        return sum(self.by_agent.values())

    def check(self) -> None:
        if self.total >= self.budget:
            raise BudgetExceeded(f"budget di ${self.budget:.2f} raggiunto")

    def add(self, agent: str, model_key: str, usage) -> None:
        p_in, p_out, p_cache = MODELS[model_key]["price"]
        cost = (
            (usage.input_tokens or 0) * p_in
            + (usage.cache_creation_input_tokens or 0) * p_in * 1.25
            + (usage.cache_read_input_tokens or 0) * p_cache
            + (usage.output_tokens or 0) * p_out
        ) / 1_000_000
        with self._lock:
            self.by_agent[agent] = self.by_agent.get(agent, 0.0) + cost


# =========================================================================== memoria condivisa
class SharedMemory:
    """Bacheca comune a tutti gli agenti (file Markdown fuori dal repository)."""

    def __init__(self, path: Path):
        self.path = path
        self._lock = threading.Lock()
        if not path.exists():
            path.write_text("# Memoria condivisa ASTRA\n\n")

    def read(self) -> str:
        with self._lock:
            return self.path.read_text()

    def write(self, agent: str, text: str) -> None:
        with self._lock, self.path.open("a") as f:
            f.write(f"- [{time.strftime('%H:%M')}] **{agent}**: {text.strip()}\n")


# =========================================================================== chiamate al modello
def _thinking(model_key: str) -> dict:
    # Fable ha il ragionamento sempre attivo: il parametro `thinking` va omesso.
    return {} if model_key == "fable" else {"thinking": {"type": "adaptive"}}


def call_model(costs: CostTracker, agent: str, model_key: str, **kwargs):
    """Chiamata Messages API con fallback lato server, caching automatico e conteggio costi."""
    costs.check()
    response = client.beta.messages.create(
        model=MODELS[model_key]["id"],
        max_tokens=16000,
        cache_control={"type": "ephemeral"},
        betas=[FALLBACK_BETA],
        fallbacks="default",
        **_thinking(model_key),
        **kwargs,
    )
    costs.add(agent, model_key, response.usage)
    return response


def ask_structured(costs: CostTracker, agent: str, model_key: str, system: str, prompt: str, schema,
                   effort: str = "high"):
    """Risposta strutturata e validata (pydantic) da un agente senza strumenti."""
    costs.check()
    response = client.messages.parse(
        model=MODELS[model_key]["id"],
        max_tokens=16000,
        output_config={"effort": effort},
        **_thinking(model_key),
        system=system,
        messages=[{"role": "user", "content": prompt}],
        output_format=schema,
    )
    costs.add(agent, model_key, response.usage)
    if response.stop_reason == "refusal" or response.parsed_output is None:
        raise RuntimeError(f"{agent}: nessuna risposta valida (stop_reason={response.stop_reason})")
    return response.parsed_output


def text_of(response) -> str:
    return "\n".join(b.text for b in response.content if b.type == "text").strip()


# =========================================================================== git
def git(repo: Path, *args: str, check: bool = True) -> str:
    out = subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True)
    if check and out.returncode != 0:
        raise RuntimeError(f"git {' '.join(args)}: {out.stderr.strip()}")
    return out.stdout


def repo_overview(repo: Path) -> str:
    files = git(repo, "ls-files").splitlines()
    readme = next((repo / f for f in ("README.md", "readme.md", "README") if (repo / f).exists()), None)
    head = readme.read_text(errors="replace")[:6000] if readme else "(nessun README)"
    listing = "\n".join(files[:400]) + (f"\n... e altri {len(files) - 400} file" if len(files) > 400 else "")
    return f"FILE TRACCIATI:\n{listing}\n\nREADME:\n{head}"


# =========================================================================== agente con strumenti
def run_bash(cwd: Path, command: str) -> tuple[str, bool]:
    try:
        out = subprocess.run(
            ["bash", "-c", command], cwd=cwd, capture_output=True, text=True, timeout=COMMAND_TIMEOUT
        )
    except subprocess.TimeoutExpired:
        return f"Errore: comando oltre il limite di {COMMAND_TIMEOUT}s", True
    text = (out.stdout + ("\n[stderr]\n" + out.stderr if out.stderr else "")).strip() or "(nessun output)"
    if len(text) > MAX_TOOL_OUTPUT:
        text = text[:MAX_TOOL_OUTPUT] + f"\n... [output troncato: {len(text)} caratteri totali]"
    return f"[exit {out.returncode}]\n{text}", out.returncode != 0


def ponte_tool(name: str, args: dict, cwd: Path) -> tuple[str, bool]:
    """Esegue uno strumento del ponte NordaCAD → SISCO. Errori restituiti al modello, mai sollevati."""
    from ponte_sisco_nordacad import scrivi_bozza
    try:
        if name == "ponte_converti":
            return json.dumps(PONTE.converti(args["codice"], args.get("serie", ""), args.get("finitura", "")),
                              ensure_ascii=False), False
        if name == "ponte_cerca":
            return json.dumps(PONTE.cerca(args["testo"]), ensure_ascii=False) or "[]", False
        if name == "ponte_distinta":
            path = (cwd / args["file"]).resolve()
            if not path.is_relative_to(cwd.resolve()) or not path.exists():
                return f"file non trovato nella cartella di lavoro: {args['file']}", True
            righe = PONTE.distinta(PONTE.leggi_distinta(path), args.get("finitura", ""), float(args.get("lama_mm") or 0))
            out = path.with_name(path.stem + "_BOZZA_SISCO.csv")
            scrivi_bozza(righe, out)
            ok = sum(1 for r in righe if r["stato"] == "OK")
            return json.dumps({"bozza": str(out.relative_to(cwd.resolve())), "righe_pronte": ok,
                               "righe_totali": len(righe), "righe": righe}, ensure_ascii=False)[:MAX_TOOL_OUTPUT], False
    except Exception as e:
        return f"errore del ponte: {e}", True
    return f"strumento sconosciuto: {name}", True


class Agent:
    """Un agente con la propria conversazione; usa `bash` nella sua cartella e la memoria condivisa."""

    def __init__(self, name: str, model_key: str):
        self.name, self.model_key = name, model_key
        self.messages: list = []

    def run(self, system: str, cwd: Path, memory: SharedMemory, costs: CostTracker, done_mark: str = "✓") -> str:
        for _ in range(CFG["turni"]):
            response = call_model(
                costs, self.name, self.model_key,
                system=system + (PONTE_RULES if PONTE else ""), messages=self.messages,
                tools=[BASH_TOOL, MEMORY_TOOL] + (PONTE_TOOLS if PONTE else []),
                output_config={"effort": CFG["effort_lavoro"]},
            )
            self.messages.append({"role": "assistant", "content": response.content})
            if response.stop_reason == "refusal":
                log(self.name, "✗ richiesta rifiutata dal modello")
                return "RIFIUTATO dal modello."
            if response.stop_reason != "tool_use":
                report = text_of(response)
                log(self.name, f"{done_mark} {report.splitlines()[0][:100]}" if report else f"{done_mark} fatto")
                return report
            results = []
            for block in response.content:
                if block.type != "tool_use":
                    continue
                if block.name == "memoria":
                    if block.input.get("action") == "scrivi" and block.input.get("testo", "").strip():
                        memory.write(self.name, block.input["testo"])
                        log(self.name, f"✎ {block.input['testo'][:90]}")
                        content, is_error = "nota salvata", False
                    else:
                        content, is_error = memory.read(), False
                elif block.name.startswith("ponte_"):
                    content, is_error = ponte_tool(block.name, block.input, cwd)
                    log(self.name, f"⇄ {block.name} {json.dumps(block.input, ensure_ascii=False)[:80]}")
                elif block.input.get("restart"):
                    content, is_error = "shell riavviata", False
                else:
                    cmd = block.input.get("command", "")
                    log(self.name, f"$ {cmd.splitlines()[0][:100] if cmd else ''}")
                    content, is_error = run_bash(cwd, cmd)
                results.append({"type": "tool_result", "tool_use_id": block.id, "content": content, "is_error": is_error})
            self.messages.append({"role": "user", "content": results})
        return f"Interrotto dopo {CFG['turni']} turni."


# =========================================================================== pianificazione
class Task(BaseModel):
    id: str = Field(description="identificativo breve, minuscolo, con trattini, es. 'csv-export'")
    title: str
    role: str = Field(description="uno dei ruoli disponibili della squadra")
    instructions: str = Field(description="istruzioni complete e autosufficienti per il worker")
    depends_on: list[str] = Field(default_factory=list, description="id dei compiti da completare prima")


class Plan(BaseModel):
    summary: str
    tasks: list[Task]


def _roles_text(team: str) -> str:
    return "\n".join(f"- {r}: {d}" for r, d in TEAMS[team]["roles"].items())


def _fix_roles(p: Plan, team: str, prefix: str = "") -> Plan:
    valid = TEAMS[team]["roles"]
    ids = {t.id: f"{prefix}{t.id}" for t in p.tasks}
    for t in p.tasks:
        if t.role not in valid:
            t.role = next(iter(valid))
        t.id = ids[t.id]
        t.depends_on = [ids[d] for d in t.depends_on if d in ids]
    return p


def plan(goal: str, repo: Path, team: str, max_tasks: int, n_workers: int, costs: CostTracker) -> Plan:
    system = (
        "Sei ASTRA, l'orchestratore di una squadra di agenti AI che lavorano in parallelo, ciascuno sul proprio "
        f"branch git. Hai {n_workers} worker. Scomponi l'obiettivo in compiti il più possibile indipendenti "
        "(file diversi, poche dipendenze) così che si possano unire senza conflitti; usa le dipendenze solo quando "
        f"servono davvero. Al massimo {max_tasks} compiti. Ruoli disponibili:\n{_roles_text(team)}"
        + ("\nI worker hanno il ponte NordaCAD → SISCO (conversione codici, anagrafica, distinta → bozza d'ordine)."
           if PONTE else "")
    )
    draft = ask_structured(costs, "ASTRA", CFG["staff"]["ASTRA"], system,
                           f"OBIETTIVO:\n{goal}\n\n{repo_overview(repo)}", Plan, CFG["effort_piano"])
    log("ASTRA", f"bozza: {len(draft.tasks)} compiti → all'Architetto")
    review_system = (
        "Sei l'Architetto. Ricevi la bozza di piano di ASTRA e restituisci il piano definitivo. Correggi: compiti "
        "che toccano gli stessi file in parallelo (rischio conflitti), dipendenze mancanti o inutili, istruzioni vaghe, "
        "test mancanti, ruoli sbagliati. Non aggiungere lavoro fuori dall'obiettivo. "
        f"Al massimo {max_tasks} compiti. Ruoli disponibili:\n{_roles_text(team)}"
    )
    final = ask_structured(costs, "Architetto", CFG["staff"]["Architetto"], review_system,
                           f"OBIETTIVO:\n{goal}\n\nBOZZA DI ASTRA:\n{draft.model_dump_json(indent=2)}\n\n{repo_overview(repo)}",
                           Plan, CFG["effort_piano"])
    log("Architetto", f"✓ piano definitivo: {len(final.tasks)} compiti")
    return _fix_roles(final, team)


def replan(goal: str, team: str, problems: str, round_no: int, max_tasks: int, integ_path: Path, costs: CostTracker) -> Plan:
    system = (
        "Sei ASTRA. Il collaudo del lavoro integrato è fallito. Crea solo i compiti di correzione necessari, "
        f"precisi e autosufficienti (al massimo {max_tasks}). Ruoli disponibili:\n{_roles_text(team)}"
    )
    p = ask_structured(costs, "ASTRA", CFG["staff"]["ASTRA"], system,
                       f"OBIETTIVO:\n{goal}\n\nPROBLEMI DEL COLLAUDO:\n{problems}\n\n{repo_overview(integ_path)}",
                       Plan, CFG["effort_piano"])
    return _fix_roles(p, team, prefix=f"fix{round_no}-")


# =========================================================================== revisione
class Verdict(BaseModel):
    approved: bool
    issues: list[str] = Field(default_factory=list, description="problemi concreti da correggere")


def review(task: Task, report: str, diff: str, team: str, costs: CostTracker) -> list[tuple[str, Verdict]]:
    """Tutti i revisori della squadra, in parallelo. Ognuno deve approvare."""
    if not diff.strip():
        return [("Auditor", Verdict(approved=False, issues=["Nessuna modifica committata sul branch."]))]
    prompt = (f"COMPITO: {task.title}\n{task.instructions}\n\nRESOCONTO DEL WORKER:\n{report}\n\n"
              f"DIFF:\n{diff[:150_000]}")
    reviewers = TEAMS[team]["reviewers"]
    with ThreadPoolExecutor(max_workers=len(reviewers)) as ex:
        futs = {name: ex.submit(ask_structured, costs, name, CFG["reviewer"], system, prompt, Verdict,
                                     CFG["effort_revisione"])
                for name, system in reviewers.items()}
    verdicts = []
    for name, fut in futs.items():
        try:
            v = fut.result()
        except BudgetExceeded:
            raise
        except Exception as e:  # una risposta non valida conta come bocciatura
            v = Verdict(approved=False, issues=[f"{name} non ha risposto: {e}"])
        log(name, f"{'✓ approvato' if v.approved else '✗ ' + '; '.join(v.issues)[:150]}: {task.id}")
        verdicts.append((name, v))
    return verdicts


# =========================================================================== esecuzione di un compito
def execute(task: Task, worker: Agent, repo: Path, base: str, team: str, costs: CostTracker,
            wt_root: Path, memory: SharedMemory) -> dict:
    branch, cwd = f"astra/{task.id}", wt_root / task.id
    git(repo, "worktree", "add", "-f", "-B", branch, str(cwd), base)
    log(worker.name, f"▶ {task.title}  ({task.role})")
    worker.messages = [{"role": "user", "content": f"COMPITO: {task.title}\n\n{task.instructions}"}]
    system = worker_system_prompt(team, task.role)
    result = {"task": task, "worker": worker.name, "branch": branch, "approved": False, "issues": [], "report": ""}
    try:
        result["report"] = worker.run(system, cwd, memory, costs)
        for attempt in range(2):
            verdicts = review(task, result["report"], git(repo, "diff", f"{base}...{branch}"), team, costs)
            result["issues"] = [f"{n}: {i}" for n, v in verdicts if not v.approved for i in v.issues]
            result["approved"] = all(v.approved for _, v in verdicts)
            if result["approved"] or attempt == 1:
                break
            worker.messages.append({"role": "user", "content":
                "I revisori hanno respinto il lavoro. Correggi questi punti e committa di nuovo:\n- "
                + "\n- ".join(result["issues"])})
            result["report"] = worker.run(system, cwd, memory, costs)
    except BudgetExceeded as e:
        result["issues"].append(str(e))
    except Exception as e:  # un errore in un compito non deve fermare gli altri
        result["issues"].append(f"errore: {e}")
        log(worker.name, f"✗ errore: {e}")
    finally:
        git(repo, "worktree", "remove", "--force", str(cwd), check=False)
    return result


# =========================================================================== integrazione e collaudo
class Integration:
    """Branch `astra/integration`: ogni lavoro approvato viene unito subito qui; i compiti successivi
    partono da questo punto. I conflitti li risolve l'Integratore."""

    BRANCH = "astra/integration"

    def __init__(self, repo: Path, base: str, wt_root: Path, team: str, memory: SharedMemory, costs: CostTracker):
        self.repo, self.team, self.memory, self.costs = repo, team, memory, costs
        self.path = wt_root / "_integration"
        git(repo, "worktree", "add", "-f", "-B", self.BRANCH, str(self.path), base)
        self._lock = threading.Lock()

    def head(self) -> str:
        return git(self.path, "rev-parse", "HEAD").strip()

    def merge(self, r: dict) -> None:
        with self._lock:
            out = subprocess.run(["git", "-C", str(self.path), "merge", "--no-edit", r["branch"]],
                                 capture_output=True, text=True)
            if out.returncode == 0:
                log("Integratore", f"✓ unito {r['branch']}")
                return
            files = git(self.path, "diff", "--name-only", "--diff-filter=U", check=False).split()
            log("Integratore", f"⚠ conflitto su {r['branch']}: {', '.join(files)[:80]}")
            if self._resolve(r, files):
                log("Integratore", f"✓ conflitto risolto, unito {r['branch']}")
                return
            git(self.path, "merge", "--abort", check=False)
            r["approved"] = False
            r["issues"].append("conflitto di merge non risolto: da sistemare a mano")
            log("Integratore", f"✗ non risolto: {r['branch']}")

    def _resolve(self, r: dict, files: list[str]) -> bool:
        agent = Agent("Integratore", CFG["staff"]["Integratore"])
        agent.messages = [{"role": "user", "content": (
            f"È in corso un merge del branch {r['branch']} (compito: {r['task'].title}) con conflitti in: "
            f"{', '.join(files)}.\nRisolvi i conflitti preservando il lavoro di ENTRAMBE le parti, esegui i test "
            "pertinenti, poi `git add -A && git commit --no-edit`.")}]
        system = ("Sei l'Integratore: risolvi conflitti di merge senza perdere lavoro. Non usare `git merge --abort`, "
                  "non cambiare branch, non fare push.")
        try:
            agent.run(system, self.path, self.memory, self.costs)
        except BudgetExceeded:
            return False
        unresolved = git(self.path, "diff", "--name-only", "--diff-filter=U", check=False).strip()
        merging = (Path(git(self.path, "rev-parse", "--git-dir").strip()) / "MERGE_HEAD")
        if not merging.is_absolute():
            merging = self.path / merging
        return not unresolved and not merging.exists()

    def close(self) -> None:
        git(self.repo, "worktree", "remove", "--force", str(self.path), check=False)


def final_check(integ: Integration, goal: str, team: str, memory: SharedMemory, costs: CostTracker) -> tuple[bool, str]:
    """Il Collaudatore verifica il risultato integrato. Risponde con ESITO: OK / ESITO: KO."""
    agent = Agent("Collaudatore", CFG["staff"]["Collaudatore"])
    agent.messages = [{"role": "user", "content": (
        f"OBIETTIVO DELLA SQUADRA:\n{goal}\n\n{TEAMS[team]['final_check']}\n\n"
        "Non correggere nulla e non fare commit: verifica e riferisci. Concludi il messaggio finale con una riga "
        "'ESITO: OK' oppure 'ESITO: KO' seguita dall'elenco puntato dei problemi da correggere.")}]
    system = "Sei il Collaudatore: verifichi il lavoro integrato di tutta la squadra, in modo rigoroso e concreto."
    before = integ.head()
    report = agent.run(system, integ.path, memory, costs, done_mark="·")
    git(integ.path, "reset", "--hard", before, check=False)   # il collaudo non deve lasciare modifiche
    git(integ.path, "clean", "-fd", check=False)
    ok = "ESITO: OK" in report.upper() and "ESITO: KO" not in report.upper()
    log("Collaudatore", "✓ collaudo superato" if ok else "✗ collaudo fallito")
    return ok, report


# =========================================================================== scheduler
def run_tasks(tasks: list[Task], pool: list[Agent], repo: Path, integ: Integration, team: str,
              costs: CostTracker, wt_root: Path, memory: SharedMemory, done: dict) -> None:
    """Parte ogni compito le cui dipendenze sono concluse e approvate, finché ci sono worker liberi."""
    pending = {t.id: t for t in tasks}
    known = set(pending) | set(done)
    free = list(pool)
    with ThreadPoolExecutor(max_workers=len(pool)) as ex:
        running = {}
        while pending or running:
            for tid, t in list(pending.items()):
                deps = [d for d in t.depends_on if d in known]
                if any(d in done and not done[d]["approved"] for d in deps):
                    log("ASTRA", f"✗ salto {tid}: una dipendenza non è stata approvata")
                    done[tid] = {"task": t, "worker": "-", "branch": "-", "approved": False,
                                 "issues": ["dipendenza non approvata"], "report": ""}
                    del pending[tid]
                elif free and all(d in done for d in deps):
                    w = free.pop(0)
                    log("ASTRA", f"→ {tid} a {w.name}")
                    running[ex.submit(execute, t, w, repo, integ.head(), team, costs, wt_root, memory)] = w
                    del pending[tid]
            if not running:
                if pending:
                    log("ASTRA", f"dipendenze irrisolvibili: {list(pending)}")
                break
            fut = next(as_completed(running))
            free.append(running.pop(fut))
            r = fut.result()
            if r["approved"]:
                integ.merge(r)
            done[r["task"].id] = r
            if DASH is not None:
                DASH.progress(sum(1 for x in done.values() if x["approved"]), len(known))


def make_pool(spec: str) -> list[Agent]:
    pool = []
    for part in spec.split(","):
        key, _, n = part.partition(":")
        key = key.strip()
        if key not in MODELS:
            sys.exit(f"Modello sconosciuto nel pool: {key} (disponibili: {', '.join(MODELS)})")
        pool += [Agent(f"{key.capitalize()} {i + 1}", key) for i in range(int(n or 1))]
    return pool


# =========================================================================== rapporto
def write_report(path: Path, goal: str, plans: list[Plan], done: dict, checks: list[tuple[bool, str]],
                 costs: CostTracker, memory: SharedMemory) -> None:
    lines = [f"# Rapporto ASTRA — {time.strftime('%Y-%m-%d %H:%M')}", "", f"**Obiettivo:** {goal}", ""]
    for i, p in enumerate(plans):
        lines += [f"## {'Piano' if i == 0 else f'Correzioni, giro {i}'}", "", p.summary, ""]
    lines += ["## Compiti", "", "| Esito | Compito | Ruolo | Agente | Branch |", "|---|---|---|---|---|"]
    for r in done.values():
        t = r["task"]
        lines.append(f"| {'✓' if r['approved'] else '✗'} | {t.title} | {t.role} | {r['worker']} | `{r['branch']}` |")
    for r in done.values():
        lines += ["", f"### {r['task'].id}", "", r["report"] or "(nessun resoconto)"]
        if not r["approved"] and r["issues"]:
            lines += ["", "**Problemi:**", *[f"- {i}" for i in r["issues"]]]
    for i, (ok, rep) in enumerate(checks, 1):
        lines += ["", f"## Collaudo {i}: {'superato' if ok else 'fallito'}", "", rep]
    lines += ["", "## Costi", "", "| Agente | $ |", "|---|---|"]
    lines += [f"| {a} | {c:.2f} |" for a, c in sorted(costs.by_agent.items())]
    lines += [f"| **Totale** | **{costs.total:.2f}** |", "", "## Memoria condivisa", "", memory.read()]
    path.write_text("\n".join(lines))


def print_summary(done: dict, checks: list[tuple[bool, str]], costs: CostTracker, report: Path) -> None:
    print("\n" + "=" * 72 + "\nRIEPILOGO ASTRA\n" + "=" * 72)
    for r in done.values():
        print(f"{'✓' if r['approved'] else '✗'} {r['task'].id:<28} {r['worker']:<10} {r['branch']}")
        for issue in [] if r["approved"] else r["issues"]:
            print(f"    - {issue}")
    if checks:
        print(f"\nCollaudo finale: {'SUPERATO' if checks[-1][0] else 'FALLITO'} (giri: {len(checks)})")
    print("\nCosti per agente:")
    for agent, c in sorted(costs.by_agent.items()):
        print(f"  {agent:<12} ${c:.2f}")
    print(f"  {'TOTALE':<12} ${costs.total:.2f} / ${costs.budget:.2f}")
    print(f"\nRisultato nel branch 'astra/integration' (nulla è stato pushato o unito al tuo branch).")
    print(f"Rapporto completo: {report}")


# =========================================================================== main
def main() -> None:
    ap = argparse.ArgumentParser(description="ASTRA — orchestratore multi-agente")
    ap.add_argument("--repo", required=True, type=Path)
    ap.add_argument("--goal", required=True)
    ap.add_argument("--team", default="software", choices=list(TEAMS))
    ap.add_argument("--profilo", default=DEFAULT_PROFILE, choices=list(PROFILES),
                    help="economico (tutto Sonnet, predefinito) · bilanciato (Opus+Fable, come il Reel) · massimo")
    ap.add_argument("--pool", help="worker, es. sonnet:8 oppure opus:2,fable:2 (predefinito: dal profilo)")
    ap.add_argument("--budget", type=float, help="tetto di spesa in dollari (predefinito: dal profilo)")
    ap.add_argument("--max-tasks", type=int, help="compiti massimi nel piano (predefinito: dal profilo)")
    ap.add_argument("--rounds", type=int, help="giri di correzione dopo un collaudo fallito (predefinito: dal profilo)")
    ap.add_argument("--plan-only", action="store_true", help="mostra il piano senza eseguirlo")
    ap.add_argument("--no-check", action="store_true", help="salta il collaudo finale")
    ap.add_argument("--tui", action="store_true", help="dashboard a riquadri come nel Reel (richiede rich)")
    ap.add_argument("--dati", type=Path, help="cartella dati del ponte NordaCAD → SISCO (attiva gli strumenti ponte_*)")
    args = ap.parse_args()
    CFG.clear()
    CFG.update(PROFILES[args.profilo])
    args.pool = args.pool or CFG["pool"]
    args.budget = args.budget if args.budget is not None else CFG["budget"]
    args.max_tasks = args.max_tasks or CFG["max_tasks"]
    args.rounds = args.rounds if args.rounds is not None else CFG["rounds"]
    log("ASTRA", f"profilo {args.profilo}: worker {args.pool}, staff {CFG['staff']['ASTRA']}, "
                 f"revisori {CFG['reviewer']}, budget ${args.budget:.2f}")

    global PONTE
    if args.dati:
        from ponte_sisco_nordacad import Ponte
        PONTE = Ponte(args.dati)
        log("ASTRA", f"ponte NordaCAD → SISCO attivo · {PONTE.fonti()}")

    repo = args.repo.resolve()
    if git(repo, "status", "--porcelain").strip():
        sys.exit("Il repository ha modifiche non committate: committale o mettile da parte prima.")
    base = git(repo, "rev-parse", "HEAD").strip()
    git(repo, "worktree", "prune", check=False)
    costs = CostTracker(args.budget)
    pool = make_pool(args.pool)
    wt_root = repo.parent / f".astra-worktrees-{repo.name}"
    wt_root.mkdir(exist_ok=True)
    memory = SharedMemory(wt_root / "memoria.md")
    report_path = repo.parent / f"astra-rapporto-{repo.name}-{time.strftime('%Y%m%d-%H%M')}.md"

    log("ASTRA", f"obiettivo: {args.goal}")
    p = plan(args.goal, repo, args.team, args.max_tasks, len(pool), costs)
    log("ASTRA", p.summary)
    for t in p.tasks:
        log("ASTRA", f"  • {t.id} [{t.role}] {t.title}" + (f"  (dopo: {', '.join(t.depends_on)})" if t.depends_on else ""))
    if args.plan_only:
        print(json.dumps(p.model_dump(), indent=2, ensure_ascii=False))
        print(f"\nCosto: ${costs.total:.2f}")
        return

    global DASH
    if args.tui:
        from dashboard import Dashboard
        staff = ["ASTRA", "Architetto", *TEAMS[args.team]["reviewers"], "Integratore", "Collaudatore"]
        DASH = Dashboard([w.name for w in pool], staff, repo.name, costs)
        DASH.__enter__()
        for t in p.tasks:
            log("ASTRA", f"• {t.id} [{t.role}]")

    plans, done, checks = [p], {}, []
    integ = Integration(repo, base, wt_root, args.team, memory, costs)
    try:
        run_tasks(p.tasks, pool, repo, integ, args.team, costs, wt_root, memory, done)
        for round_no in range(1, args.rounds + 2):
            if args.no_check or not any(r["approved"] for r in done.values()):
                break
            ok, rep = final_check(integ, args.goal, args.team, memory, costs)
            checks.append((ok, rep))
            if ok or round_no > args.rounds:
                break
            fix = replan(args.goal, args.team, rep, round_no, args.max_tasks, integ.path, costs)
            plans.append(fix)
            log("ASTRA", f"giro di correzione {round_no}: {len(fix.tasks)} compiti")
            run_tasks(fix.tasks, pool, repo, integ, args.team, costs, wt_root, memory, done)
    except BudgetExceeded as e:
        log("ASTRA", f"✗ {e}: mi fermo")
    finally:
        integ.close()
        if DASH is not None:
            DASH.__exit__(None, None, None)
            DASH = None
    write_report(report_path, args.goal, plans, done, checks, costs, memory)
    print_summary(done, checks, costs, report_path)


if __name__ == "__main__":
    main()
