# ASTRA — squadra di agenti Claude coordinata da un orchestratore

Una ricostruzione funzionante dell'architettura del Reel: un orchestratore (**ASTRA**) che
divide il lavoro fra più agenti Claude in parallelo (**Opus 1, Opus 2, Fable 1, Fable 2**),
un **Auditor** che verifica ogni risultato e il **costo in dollari** sempre visibile.

```
╭─ opus-1 ─────────────────╮╭─ opus-2 ─────────────────╮
│ ● $ curl -s flights/GF1  ││ ● $ npm test             │
╰──────────────────────────╯╰──────────────────────────╯
╭─ astra ──────────────────╮╭─ auditor ────────────────╮
│ • arrivals [developer]   ││ ✓ approvato: floor       │
╰────── orchestrator ──────╯╰──────── verifica ────────╯
╭─ fable-1 ────────────────╮╭─ fable-2 ────────────────╮
│ ▶ Animazione capelli     ││ ● $ ffprobe her.wav      │
╰──────────────────────────╯╰──────────────────────────╯
 ◆ long-distance · astra + 4 agenti   $16.72
```

## Come funziona

1. **Pianificazione**: ASTRA (Claude Opus 5.5) legge il repository e scompone l'obiettivo in
   compiti con ruolo e dipendenze (output strutturato e validato).
2. **Esecuzione in parallelo**: ogni compito va a un worker libero del pool. Ogni worker lavora
   in un **git worktree** separato, sul proprio branch `astra/<compito>`, con lo strumento `bash`
   di Claude: legge, scrive codice, lancia i test, fa commit.
3. **Verifica**: l'Auditor (Opus) legge il diff e il resoconto. Se boccia, il worker riceve i
   problemi e ha un secondo giro per correggere.
4. **Integrazione**: ogni branch approvato viene unito subito in `astra/integration`; i compiti
   che dipendono da altri partono da lì. Il tuo branch principale non viene mai toccato, e nulla
   viene pushato.
5. **Costi**: ogni chiamata è conteggiata per agente; `--budget` ferma tutto al tetto di spesa.

## Avvio rapido

```bash
pip install -r requirements.txt
ant auth login            # oppure: export ANTHROPIC_API_KEY=...

# 1) prima guarda solo il piano (costa pochi centesimi)
python orchestrator.py --repo ../mio-progetto --goal "Aggiungi l'export CSV con i test" --plan-only

# 2) poi eseguilo con la dashboard del Reel
python orchestrator.py --repo ../mio-progetto --goal "Aggiungi l'export CSV con i test" \
    --pool opus:2,fable:2 --budget 20 --tui
```

Opzioni utili:

| Opzione | Significato |
|---|---|
| `--pool opus:2,fable:2` | composizione della squadra (`opus`, `fable`, `sonnet`, `haiku`) |
| `--budget 20` | tetto di spesa in dollari |
| `--team software` / `--team nordall` | set di ruoli (vedi `teams.py`) |
| `--max-tasks 6` | numero massimo di compiti nel piano |
| `--plan-only` | mostra il piano senza eseguirlo |
| `--tui` | dashboard a riquadri come nel video |

> **Sicurezza**: i worker eseguono comandi bash reali. Lancia ASTRA in un container, in una VM
> o in una sessione cloud di Claude Code, non sul tuo computer di lavoro. Il repository deve
> essere pulito (nessuna modifica non committata).

## Costi indicativi

Prezzi per milione di token (input / output): Opus 5.5 $4 / $20, Fable 5.2 $8 / $40,
Sonnet 5.5 $2 / $10, Haiku 5.5 $0,10 / $0,50. Una sessione come quella del Reel
(4 agenti per qualche decina di minuti) sta nell'ordine dei 10–30 $. Per spendere meno usa
`--pool sonnet:4`: Fable costa il doppio di Opus.

## File

| File | Contenuto |
|---|---|
| `orchestrator.py` | ASTRA: pianificazione, pool di worker, auditor, integrazione, costi |
| `teams.py` | modelli, prezzi, ruoli e prompt delle squadre |
| `dashboard.py` | interfaccia a riquadri (libreria `rich`) |

## Alternativa senza codice: Claude Code

Lo stesso schema si ottiene anche dentro Claude Code: la sessione principale fa da orchestratore
e lancia **subagent** in parallelo (anche in worktree isolati), ognuno con il proprio compito,
più un subagent "revisore". Basta chiederlo: *"dividi questo lavoro in 4 subagent paralleli in
worktree separati, poi fai rivedere ogni diff a un revisore"*. ASTRA invece è un programma tuo,
che puoi modificare, schedulare e collegare ai tuoi sistemi.

## Applicazione aziendale (Nord-All)

`--team nordall` definisce i ruoli CFO, Commerciale, Ufficio tecnico e Logistica; il "repository"
è una cartella di memoria condivisa sotto git (per esempio sincronizzata con Google Drive), così
ogni modifica degli agenti è tracciata, verificata dall'Auditor e reversibile.

Cosa manca per farlo lavorare davvero sui sistemi aziendali:

- **Connettori**: per leggere email, Drive, calendario o il gestionale servono strumenti MCP o
  API dedicate, aggiunti ai worker in `orchestrator.py` (oggi hanno solo `bash`).
- **Permessi per ruolo**: ogni agente dovrebbe vedere solo i dati del proprio ruolo
  (credenziali separate, non condivise nel prompt).
- **Approvazione umana**: per azioni verso l'esterno (inviare un'offerta, un ordine, un
  pagamento) l'agente prepara la bozza e una persona conferma. Mai invio automatico.
