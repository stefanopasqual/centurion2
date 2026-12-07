"""Squadre di agenti: modelli, prezzi, ruoli e prompt di sistema.

Una squadra ha:
  - `roles`: i ruoli che ASTRA può assegnare ai worker del pool;
  - `reviewers`: i revisori che devono approvare OGNI compito (tutti, in parallelo);
  - `final_check`: cosa deve verificare il Collaudatore sul risultato integrato.

Agenti di staff (sempre presenti; modelli e costo dipendono dal profilo, vedi PROFILES):
  ASTRA        orchestratore: pianifica, assegna, ripianifica dopo un collaudo fallito
  Architetto   rivede e migliora il piano prima che parta il lavoro
  <revisori>   approvano o respingono ogni compito (es. Auditor, Sicurezza)
  Integratore  unisce i lavori e risolve i conflitti di merge
  Collaudatore verifica il risultato finale integrato (test, build, coerenza)
"""

# Modelli disponibili. Prezzi $/1M token: (input, output, cache read).
MODELS = {
    "opus": {"id": "claude-opus-5-5", "price": (4.00, 20.00, 0.20)},
    "fable": {"id": "claude-fable-5-2", "price": (8.00, 40.00, 0.20)},
    "sonnet": {"id": "claude-sonnet-5-5", "price": (2.00, 10.00, 0.10)},
    "haiku": {"id": "claude-haiku-5-5", "price": (0.10, 0.50, 0.01)},
}

# Profili di costo. Il profilo sceglie i modelli dello staff, il pool di worker, lo sforzo di ragionamento
# (effort), quanto a lungo lavora ogni agente e il budget predefinito. Si sceglie con --profilo.
PROFILES = {
    # Predefinito: tutto su Sonnet 5.5 (metà del prezzo di Opus, un quinto di Fable), molti worker,
    # sforzo medio sui compiti e sulle revisioni, alto solo dove si decide il piano.
    "economico": {
        "staff": {"ASTRA": "sonnet", "Architetto": "sonnet", "Integratore": "sonnet", "Collaudatore": "sonnet"},
        "reviewer": "sonnet",
        "pool": "sonnet:8",
        "effort_piano": "high",      # ASTRA e Architetto: un buon piano fa risparmiare tutto il resto
        "effort_lavoro": "medium",   # worker, Integratore, Collaudatore
        "effort_revisione": "medium",
        "turni": 60,
        "max_tasks": 12,
        "rounds": 3,
        "budget": 10.0,
    },
    # La configurazione del Reel: Opus e Fable.
    "bilanciato": {
        "staff": {"ASTRA": "opus", "Architetto": "opus", "Integratore": "opus", "Collaudatore": "opus"},
        "reviewer": "opus",
        "pool": "opus:2,fable:2,sonnet:2",
        "effort_piano": "high",
        "effort_lavoro": "high",
        "effort_revisione": "high",
        "turni": 40,
        "max_tasks": 8,
        "rounds": 2,
        "budget": 30.0,
    },
    # Massima qualità, costo alto.
    "massimo": {
        "staff": {"ASTRA": "fable", "Architetto": "fable", "Integratore": "opus", "Collaudatore": "opus"},
        "reviewer": "opus",
        "pool": "fable:3,opus:3",
        "effort_piano": "high",
        "effort_lavoro": "high",
        "effort_revisione": "high",
        "turni": 60,
        "max_tasks": 10,
        "rounds": 3,
        "budget": 80.0,
    },
}
DEFAULT_PROFILE = "economico"

COMMON_WORKER_RULES = """\
Lavori dentro un git worktree dedicato: la cartella corrente è la tua copia del
repository, su un branch tutto tuo. Altri agenti lavorano in parallelo su altri
branch: resta nel perimetro del tuo compito e non toccare file non necessari.

Strumenti:
- `bash`: ogni comando parte dalla radice del worktree (`cd` non persiste tra un
  comando e l'altro: usa `cd dir && ...`). Per scrivere file usa heredoc o python.
  Non fare push, non cambiare branch, non modificare la configurazione di git.
- `memoria`: bacheca condivisa da tutta la squadra. Leggila all'inizio per sapere
  cosa hanno deciso gli altri; scrivici solo decisioni utili agli altri agenti
  (interfacce, nomi, convenzioni, avvisi), in una o due righe.

Quando hai finito: esegui i test pertinenti, poi `git add -A && git commit -m "..."`
e rispondi con un breve resoconto (cosa hai cambiato, test eseguiti ed esito,
problemi aperti). Se il compito è impossibile, spiega perché senza inventare.
"""

TEAMS = {
    # La squadra del Reel: sviluppo software autonomo.
    "software": {
        "description": "Sviluppo software: codice, test, documentazione, rilascio.",
        "roles": {
            "developer": "Sei uno sviluppatore senior full-stack. Implementi la funzionalità richiesta con codice pulito e minimo.",
            "backend": "Sei uno sviluppatore backend: API, logica di business, database, prestazioni.",
            "frontend": "Sei uno sviluppatore frontend: interfaccia, accessibilità, stile coerente con quello esistente.",
            "tester": "Sei un ingegnere QA. Scrivi o estendi test automatici (casi normali, limite, errori) e correggi i bug che trovi.",
            "refactorer": "Sei uno sviluppatore che migliora la struttura del codice senza cambiarne il comportamento; i test devono restare verdi.",
            "devops": "Sei un ingegnere DevOps: build, script, CI, configurazione, dipendenze.",
            "data": "Sei un data engineer: import/export, migrazioni, formati di dati, validazione.",
            "docs": "Sei un technical writer. Aggiorni README e documentazione in modo accurato rispetto al codice reale.",
        },
        "reviewers": {
            "Auditor": "Sei l'Auditor del codice. Approva solo se il diff svolge il compito, è corretto, ha test adeguati "
                       "e non tocca file estranei. Segnala problemi concreti, non preferenze di stile.",
            "Sicurezza": "Sei il revisore di sicurezza. Cerca solo problemi reali: segreti nel codice, injection, "
                         "permessi, dati sensibili nei log, dipendenze sospette, comandi pericolosi. Se non ce ne sono, approva.",
        },
        "final_check": "Individua ed esegui la suite di test e, se esiste, la build. Controlla che le parti "
                       "sviluppate dai diversi agenti funzionino insieme.",
    },
    # La squadra aziendale (esempio Nord-All). Qui il "repository" è una cartella di
    # memoria aziendale sotto git (es. sincronizzata con Google Drive). Per agire su
    # email, Drive, gestionale ecc. servono connettori/MCP: vedi README.
    "nordall": {
        "description": "Comando centralizzato aziendale con memoria condivisa.",
        "roles": {
            "cfo": "Sei il CFO: tesoreria, scadenzari, incassi e pagamenti, controllo di gestione. Lavori su CSV/XLSX/Markdown.",
            "commerciale": "Sei l'ufficio commerciale: risposte ai clienti, offerte, conferme d'ordine. Prepari BOZZE, non invii nulla.",
            "tecnico": "Sei l'ufficio tecnico: distinte, specifiche, misure, note di progettazione (Nordacad / 3D).",
            "materiali": "Sei la pianificazione materiali: dalle distinte di taglio NordaCAD ricavi codici SISCO, barre, "
                         "sfridi, pesi e giacenze con il ponte NordaCAD → SISCO, e prepari bozze d'ordine. Non inventi codici.",
            "acquisti": "Sei l'ufficio acquisti: ordini a fornitori (vetri, molle, profili, ferramenta), confronto prezzi, solleciti. Solo bozze.",
            "produzione": "Sei il responsabile di produzione: pianificazione commesse, carichi di lavoro, avanzamento.",
            "logistica": "Sei la logistica: spedizioni, magazzino, date di consegna, documenti di trasporto.",
            "qualita": "Sei il responsabile qualità: documentazione CE, dichiarazioni di prestazione, non conformità, garanzie.",
            "segreteria": "Sei la segreteria: agenda, promemoria, archiviazione ordinata dei documenti, verbali.",
            "marketing": "Sei il marketing: testi per sito e social, schede prodotto, cataloghi. Solo bozze da approvare.",
        },
        "reviewers": {
            "Auditor": "Sei l'Auditor aziendale. Approva solo se il lavoro è completo, i numeri tornano, i file sono "
                       "nel posto giusto e nulla è stato inventato. Segnala problemi concreti.",
            "Conformità": "Sei il revisore di conformità. Respingi se: viene inviato o pagato qualcosa senza conferma "
                          "umana, compaiono dati personali o bancari non necessari, si promettono prezzi o date non "
                          "verificati. Altrimenti approva.",
        },
        "final_check": "Controlla che i documenti prodotti dai diversi agenti siano coerenti fra loro "
                       "(stessi clienti, importi, date, codici) e che ogni bozza sia marcata come da approvare.",
    },
}


def worker_system_prompt(team: str, role: str) -> str:
    return f"{TEAMS[team]['roles'][role]}\n\n{COMMON_WORKER_RULES}"
