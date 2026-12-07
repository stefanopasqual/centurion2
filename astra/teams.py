"""Squadre di agenti: ruoli, modelli e prompt di sistema.

Ogni squadra è un dizionario ruolo -> descrizione. ASTRA (l'orchestratore)
assegna ogni compito a un ruolo; il compito viene poi eseguito da uno dei
"worker" del pool (Opus 1, Opus 2, Fable 1, Fable 2, ...).
"""

# Modelli disponibili per il pool di worker. Prezzi $/1M token (input, output, cache read).
MODELS = {
    "opus": {"id": "claude-opus-5-5", "price": (4.00, 20.00, 0.20)},
    "fable": {"id": "claude-fable-5-2", "price": (8.00, 40.00, 0.20)},
    "sonnet": {"id": "claude-sonnet-5-5", "price": (2.00, 10.00, 0.10)},
    "haiku": {"id": "claude-haiku-5-5", "price": (0.10, 0.50, 0.01)},
}

ORCHESTRATOR_MODEL = "opus"  # ASTRA
AUDITOR_MODEL = "opus"       # verifica il lavoro degli altri

COMMON_WORKER_RULES = """\
Lavori dentro un git worktree dedicato: la cartella corrente è la tua copia del
repository, su un branch tutto tuo. Altri agenti lavorano in parallelo su altri
branch: resta nel perimetro del tuo compito e non toccare file non necessari.

Hai lo strumento `bash`. Ogni comando parte dalla radice del worktree (`cd` non
persiste tra un comando e l'altro: usa `cd dir && ...`). Per scrivere file usa
heredoc o python. Non fare push, non cambiare branch, non modificare la
configurazione di git.

Quando hai finito: esegui i test pertinenti, poi fai `git add -A && git commit -m "..."`
e rispondi con un breve resoconto (cosa hai cambiato, test eseguiti ed esito,
problemi aperti). Se il compito è impossibile, spiega perché senza inventare.
"""

TEAMS = {
    # La squadra del Reel: sviluppo software autonomo.
    "software": {
        "description": "Sviluppo software: codice, test, documentazione.",
        "roles": {
            "developer": "Sei uno sviluppatore senior. Implementi la funzionalità richiesta con codice pulito e minimo.",
            "tester": "Sei un ingegnere QA. Scrivi o estendi test automatici e correggi i bug che trovi.",
            "refactorer": "Sei uno sviluppatore che migliora la struttura del codice senza cambiarne il comportamento.",
            "docs": "Sei un technical writer. Aggiorni README e documentazione in modo accurato rispetto al codice.",
        },
    },
    # La squadra aziendale (esempio Nord-All). Qui il "repository" è una cartella
    # di memoria condivisa (es. una cartella sincronizzata con Google Drive).
    # Per agire davvero su email, Drive, gestionale ecc. servono connettori/MCP:
    # vedi README, sezione "Applicazione aziendale".
    "nordall": {
        "description": "Comando centralizzato aziendale con memoria condivisa.",
        "roles": {
            "cfo": "Sei il CFO: tesoreria, scadenzari, controllo di gestione. Lavori su file CSV/XLSX/Markdown nella memoria condivisa.",
            "commerciale": "Sei l'ufficio commerciale: bozze di email, offerte e ordini. Prepari bozze, non invii nulla.",
            "tecnico": "Sei l'ufficio tecnico: distinte, specifiche, note di progettazione (Nordacad / 3D).",
            "logistica": "Sei la logistica: spedizioni, magazzino, date di consegna.",
        },
    },
}


def worker_system_prompt(team: str, role: str) -> str:
    return f"{TEAMS[team]['roles'][role]}\n\n{COMMON_WORKER_RULES}"
