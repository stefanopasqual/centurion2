#!/usr/bin/env python3
"""ASTRA — orchestratore multi-agente su Claude API.

Flusso:
  1. ASTRA (Opus) legge il repository e scompone l'obiettivo in compiti.
  2. Ogni compito va a un worker del pool (Opus 1, Opus 2, Fable 1, Fable 2...),
     che lavora in parallelo nel proprio git worktree con lo strumento bash.
  3. L'Auditor rivede il diff di ogni compito; se boccia, il worker corregge (1 giro).
  4. Ogni branch approvato viene unito subito in `astra/integration`;
     i compiti che ne dipendono partono da lì.
  5. Il costo totale in dollari è tracciato e limitato da --budget.

ATTENZIONE: i worker eseguono comandi bash veri sulla tua macchina.
Lancialo in un container o in una VM, mai sul tuo computer principale.

Esempio:
  python orchestrator.py --repo ../mio-progetto --goal "Aggiungi l'export CSV con test" \
      --pool opus:2,fable:2 --budget 20
"""
from __future__ import annotations

import argparse
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import anthropic
from pydantic import BaseModel, Field

from teams import AUDITOR_MODEL, MODELS, ORCHESTRATOR_MODEL, TEAMS, worker_system_prompt

FALLBACK_BETA = "server-side-fallback-2026-07-01"
BASH_TOOL = {"type": "bash_20250124", "name": "bash"}
MAX_TOOL_OUTPUT = 20_000   # caratteri di output bash rimandati al modello
MAX_WORKER_TURNS = 40
COMMAND_TIMEOUT = 180      # secondi per singolo comando bash

client = anthropic.Anthropic()
_print_lock = threading.Lock()
DASH = None  # Dashboard attiva (opzione --tui)


def log(agent: str, msg: str) -> None:
    if DASH is not None:
        DASH.event(agent, msg)
        return
    with _print_lock:
        print(f"[{time.strftime('%H:%M:%S')}] {agent:<9} | {msg}", flush=True)


# --------------------------------------------------------------------------- costi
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

    def add(self, agent: str, model_key: str, usage) -> float:
        p_in, p_out, p_cache = MODELS[model_key]["price"]
        cost = (
            (usage.input_tokens or 0) * p_in
            + (usage.cache_creation_input_tokens or 0) * p_in * 1.25
            + (usage.cache_read_input_tokens or 0) * p_cache
            + (usage.output_tokens or 0) * p_out
        ) / 1_000_000
        with self._lock:
            self.by_agent[agent] = self.by_agent.get(agent, 0.0) + cost
        return cost


# --------------------------------------------------------------------------- chiamate al modello
def call_model(costs: CostTracker, agent: str, model_key: str, **kwargs):
    """Una chiamata Messages API con fallback lato server, caching automatico e conteggio costi."""
    costs.check()
    params = dict(
        model=MODELS[model_key]["id"],
        max_tokens=16000,
        cache_control={"type": "ephemeral"},
        betas=[FALLBACK_BETA],
        fallbacks="default",
        **kwargs,
    )
    if model_key != "fable":  # Fable ha il ragionamento sempre attivo: il parametro va omesso
        params.setdefault("thinking", {"type": "adaptive"})
    response = client.beta.messages.create(**params)
    costs.add(agent, model_key, response.usage)
    return response


def text_of(response) -> str:
    return "\n".join(b.text for b in response.content if b.type == "text").strip()


# --------------------------------------------------------------------------- git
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


# --------------------------------------------------------------------------- 1. pianificazione (ASTRA)
class Task(BaseModel):
    id: str = Field(description="identificativo breve, minuscolo, con trattini, es. 'csv-export'")
    title: str
    role: str = Field(description="uno dei ruoli disponibili della squadra")
    instructions: str = Field(description="istruzioni complete e autosufficienti per il worker")
    depends_on: list[str] = Field(default_factory=list, description="id dei compiti da completare prima")


class Plan(BaseModel):
    summary: str
    tasks: list[Task]


def plan(goal: str, repo: Path, team: str, max_tasks: int, costs: CostTracker) -> Plan:
    roles = "\n".join(f"- {r}: {d}" for r, d in TEAMS[team]["roles"].items())
    system = (
        "Sei ASTRA, l'orchestratore di una squadra di agenti AI che lavorano in parallelo, "
        "ciascuno sul proprio branch git. Scomponi l'obiettivo in compiti indipendenti il più possibile "
        "(file diversi, poche dipendenze) così che si possano unire senza conflitti. "
        f"Al massimo {max_tasks} compiti. Ruoli disponibili:\n{roles}"
    )
    costs.check()
    response = client.messages.parse(
        model=MODELS[ORCHESTRATOR_MODEL]["id"],
        max_tokens=16000,
        thinking={"type": "adaptive"},
        output_config={"effort": "high"},
        system=system,
        messages=[{"role": "user", "content": f"OBIETTIVO:\n{goal}\n\n{repo_overview(repo)}"}],
        output_format=Plan,
    )
    costs.add("ASTRA", ORCHESTRATOR_MODEL, response.usage)
    if response.stop_reason == "refusal" or response.parsed_output is None:
        raise RuntimeError(f"ASTRA non ha prodotto un piano (stop_reason={response.stop_reason})")
    result = response.parsed_output
    valid_roles = TEAMS[team]["roles"]
    for t in result.tasks:
        if t.role not in valid_roles:
            t.role = next(iter(valid_roles))
    return result


# --------------------------------------------------------------------------- 2. worker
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


class Worker:
    def __init__(self, name: str, model_key: str):
        self.name, self.model_key = name, model_key
        self.messages: list = []


def worker_loop(worker: Worker, team: str, task: Task, cwd: Path, costs: CostTracker) -> str:
    """Ciclo agentico manuale: il modello chiama bash finché non ha finito."""
    system = worker_system_prompt(team, task.role)
    for _ in range(MAX_WORKER_TURNS):
        response = call_model(
            costs, worker.name, worker.model_key,
            system=system, tools=[BASH_TOOL], messages=worker.messages,
            output_config={"effort": "high"},
        )
        worker.messages.append({"role": "assistant", "content": response.content})
        if response.stop_reason == "refusal":
            return "RIFIUTATO dal modello."
        if response.stop_reason != "tool_use":
            report = text_of(response)
            log(worker.name, f"✓ {report.splitlines()[0][:100]}" if report else "✓ fatto")
            return report
        results = []
        for block in response.content:
            if block.type != "tool_use":
                continue
            if block.input.get("restart"):
                content, is_error = "shell riavviata", False
            else:
                cmd = block.input.get("command", "")
                log(worker.name, f"$ {cmd.splitlines()[0][:100] if cmd else ''}")
                content, is_error = run_bash(cwd, cmd)
            results.append({"type": "tool_result", "tool_use_id": block.id, "content": content, "is_error": is_error})
        worker.messages.append({"role": "user", "content": results})
    return f"Interrotto dopo {MAX_WORKER_TURNS} turni."


# --------------------------------------------------------------------------- 3. auditor
class Verdict(BaseModel):
    approved: bool
    issues: list[str] = Field(default_factory=list, description="problemi concreti da correggere")


def audit(task: Task, report: str, diff: str, costs: CostTracker) -> Verdict:
    if not diff.strip():
        return Verdict(approved=False, issues=["Nessuna modifica committata sul branch."])
    costs.check()
    response = client.messages.parse(
        model=MODELS[AUDITOR_MODEL]["id"],
        max_tokens=16000,
        thinking={"type": "adaptive"},
        output_config={"effort": "high"},
        system=(
            "Sei l'Auditor: verifichi il lavoro degli altri agenti. Approva solo se il diff svolge il compito, "
            "non rompe nulla di evidente e non tocca file estranei. Segnala problemi concreti, non preferenze di stile."
        ),
        messages=[{"role": "user", "content": (
            f"COMPITO: {task.title}\n{task.instructions}\n\nRESOCONTO DEL WORKER:\n{report}\n\n"
            f"DIFF:\n{diff[:150_000]}"
        )}],
        output_format=Verdict,
    )
    costs.add("Auditor", AUDITOR_MODEL, response.usage)
    return response.parsed_output or Verdict(approved=False, issues=["L'Auditor non ha risposto."])


# --------------------------------------------------------------------------- esecuzione di un compito
def execute(task: Task, worker: Worker, repo: Path, base: str, team: str, costs: CostTracker, wt_root: Path) -> dict:
    branch, cwd = f"astra/{task.id}", wt_root / task.id
    git(repo, "worktree", "add", "-B", branch, str(cwd), base)
    log(worker.name, f"▶ {task.title}  ({task.role}, branch {branch})")
    worker.messages = [{"role": "user", "content": f"COMPITO: {task.title}\n\n{task.instructions}"}]
    try:
        report = worker_loop(worker, team, task, cwd, costs)
        for attempt in range(2):
            diff = git(repo, "diff", f"{base}...{branch}")
            verdict = audit(task, report, diff, costs)
            if verdict.approved or attempt == 1:
                break
            log("Auditor", f"✗ {task.id}: {'; '.join(verdict.issues)[:200]}")
            worker.messages.append({"role": "user", "content":
                "L'Auditor ha respinto il lavoro. Correggi questi punti e committa di nuovo:\n- "
                + "\n- ".join(verdict.issues)})
            report = worker_loop(worker, team, task, cwd, costs)
        log("Auditor", f"{'✓ approvato' if verdict.approved else '✗ respinto'}: {task.id}")
        return {"task": task, "worker": worker.name, "branch": branch, "approved": verdict.approved,
                "issues": verdict.issues, "report": report}
    except BudgetExceeded as e:
        return {"task": task, "worker": worker.name, "branch": branch, "approved": False, "issues": [str(e)], "report": ""}
    finally:
        git(repo, "worktree", "remove", "--force", str(cwd), check=False)


def make_pool(spec: str) -> list[Worker]:
    pool = []
    for part in spec.split(","):
        key, _, n = part.partition(":")
        key = key.strip()
        if key not in MODELS:
            sys.exit(f"Modello sconosciuto nel pool: {key} (disponibili: {', '.join(MODELS)})")
        pool += [Worker(f"{key.capitalize()} {i + 1}", key) for i in range(int(n or 1))]
    return pool


# --------------------------------------------------------------------------- main
def main() -> None:
    ap = argparse.ArgumentParser(description="ASTRA — orchestratore multi-agente")
    ap.add_argument("--repo", required=True, type=Path)
    ap.add_argument("--goal", required=True)
    ap.add_argument("--team", default="software", choices=list(TEAMS))
    ap.add_argument("--pool", default="opus:2,fable:2", help="es. opus:2,fable:2 oppure sonnet:4")
    ap.add_argument("--budget", type=float, default=20.0, help="tetto di spesa in dollari")
    ap.add_argument("--max-tasks", type=int, default=6)
    ap.add_argument("--plan-only", action="store_true", help="mostra il piano senza eseguirlo")
    ap.add_argument("--tui", action="store_true", help="dashboard a riquadri come nel Reel (richiede rich)")
    args = ap.parse_args()

    repo = args.repo.resolve()
    if git(repo, "status", "--porcelain").strip():
        sys.exit("Il repository ha modifiche non committate: committale o mettile da parte prima.")
    base = git(repo, "rev-parse", "HEAD").strip()
    git(repo, "worktree", "prune", check=False)
    costs = CostTracker(args.budget)
    pool = make_pool(args.pool)

    log("ASTRA", f"pianifico: {args.goal}")
    p = plan(args.goal, repo, args.team, args.max_tasks, costs)
    log("ASTRA", p.summary)
    for t in p.tasks:
        log("ASTRA", f"  • {t.id} [{t.role}] {t.title}" + (f"  (dopo: {', '.join(t.depends_on)})" if t.depends_on else ""))
    if args.plan_only:
        print(f"\nCosto: ${costs.total:.2f}")
        return

    wt_root = repo.parent / f".astra-worktrees-{repo.name}"
    wt_root.mkdir(exist_ok=True)

    global DASH
    if args.tui:
        from dashboard import Dashboard
        DASH = Dashboard([w.name for w in pool], repo.name, lambda: costs.total)
        DASH.__enter__()
        for t in p.tasks:
            log("ASTRA", f"• {t.id} [{t.role}]")
    integ = Integration(repo, base, wt_root)
    try:
        done = run_tasks(p, pool, repo, integ, args.team, costs, wt_root)
    finally:
        integ.close()
        if DASH is not None:
            DASH.__exit__(None, None, None)
            DASH = None
    print_summary(done, costs)


class Integration:
    """Branch `astra/integration`: ogni lavoro approvato viene unito subito qui, e i compiti
    successivi partono da questo punto, così vedono il lavoro da cui dipendono.
    Il branch corrente del repository non viene mai toccato."""

    BRANCH = "astra/integration"

    def __init__(self, repo: Path, base: str, wt_root: Path):
        self.path = wt_root / "_integration"
        git(repo, "worktree", "add", "-f", "-B", self.BRANCH, str(self.path), base)
        self.repo = repo

    def head(self) -> str:
        return git(self.path, "rev-parse", "HEAD").strip()

    def merge(self, r: dict) -> None:
        out = subprocess.run(["git", "-C", str(self.path), "merge", "--no-edit", r["branch"]],
                             capture_output=True, text=True)
        if out.returncode != 0:
            git(self.path, "merge", "--abort", check=False)
            r["approved"], r["issues"] = False, ["conflitto di merge con il lavoro già integrato: da risolvere a mano"]
            log("ASTRA", f"✗ conflitto su {r['branch']}")
        else:
            log("ASTRA", f"✓ unito {r['branch']} → {self.BRANCH}")

    def close(self) -> None:
        git(self.repo, "worktree", "remove", "--force", str(self.path), check=False)


def run_tasks(p: Plan, pool: list[Worker], repo: Path, integ: Integration, team: str, costs: CostTracker, wt_root: Path) -> dict:
    """Esecuzione a ondate: parte ogni compito le cui dipendenze sono concluse e approvate, finché ci sono worker liberi."""
    done: dict[str, dict] = {}
    pending = {t.id: t for t in p.tasks}
    known = set(pending)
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
                    start = integ.head()
                    running[ex.submit(execute, t, w, repo, start, team, costs, wt_root)] = w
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
            log("ASTRA", f"costo finora ${costs.total:.2f} / ${costs.budget:.2f}")
    return done


def print_summary(done: dict, costs: CostTracker) -> None:
    print("\n" + "=" * 72 + "\nRIEPILOGO ASTRA\n" + "=" * 72)
    for r in done.values():
        mark = "✓" if r["approved"] else "✗"
        print(f"{mark} {r['task'].id:<24} {r['worker']:<9} {r['branch']}")
        for issue in r["issues"] if not r["approved"] else []:
            print(f"    - {issue}")
    print("\nCosti per agente:")
    for agent, c in sorted(costs.by_agent.items()):
        print(f"  {agent:<9} ${c:.2f}")
    print(f"  TOTALE    ${costs.total:.2f}")
    print("\nRisultato nel branch 'astra/integration' (nulla è stato pushato o unito a main).")


if __name__ == "__main__":
    main()
