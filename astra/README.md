# ASTRA — squadra di agenti Claude coordinata da un orchestratore

Una ricostruzione funzionante dell'architettura del Reel, ampliata: un orchestratore (**ASTRA**)
che divide il lavoro fra molti agenti Claude in parallelo, con revisori, integratore, collaudatore,
memoria condivisa e **costo in dollari** sempre visibile (dashboard con `--tui`).

## La squadra

| Agente | Modello | Cosa fa |
|---|---|---|
| **ASTRA** | Opus 5.5 | scompone l'obiettivo in compiti, li assegna, ripianifica se il collaudo fallisce |
| **Architetto** | Opus 5.5 | rivede il piano: conflitti fra compiti, dipendenze, istruzioni vaghe, test mancanti |
| **Worker** (pool) | Opus / Fable / Sonnet / Haiku | eseguono i compiti in parallelo, ognuno nel proprio git worktree, con `bash` e `memoria` |
| **Auditor** | Opus 5.5 | approva o respinge ogni compito (correttezza, test, perimetro) |
| **Sicurezza** / **Conformità** | Opus 5.5 | secondo revisore, in parallelo all'Auditor (squadra software / aziendale) |
| **Integratore** | Opus 5.5 | unisce i lavori approvati e risolve da solo i conflitti di merge |
| **Collaudatore** | Opus 5.5 | verifica il risultato integrato (test, build, coerenza fra le parti) |

Pool predefinito: **6 worker** (Opus 1–2, Fable 1–2, Sonnet 1–2), 12 agenti in tutto.
Con `--pool` puoi metterne quanti vuoi, ad esempio `opus:3,fable:3,sonnet:4`.

## Come funziona

1. **Piano**: ASTRA scrive una bozza, l'Architetto la corregge e produce il piano definitivo.
2. **Lavoro in parallelo**: ogni compito va a un worker libero, sul proprio branch `astra/<compito>`
   in un worktree separato. I compiti con dipendenze partono dal lavoro già integrato.
3. **Memoria condivisa**: una bacheca comune dove gli agenti si lasciano le decisioni utili agli
   altri (nomi, interfacce, convenzioni).
4. **Doppia revisione**: Auditor e Sicurezza (o Conformità) devono approvare entrambi. Se uno
   boccia, il worker riceve i problemi e ha un secondo giro.
5. **Integrazione**: ogni lavoro approvato viene unito subito in `astra/integration`; i conflitti
   li risolve l'Integratore.
6. **Collaudo e correzione**: il Collaudatore verifica il risultato completo. Se fallisce, ASTRA
   crea compiti di correzione e si ripete (fino a `--rounds` giri, predefinito 2).
7. **Rapporto**: alla fine viene scritto `astra-rapporto-<progetto>-<data>.md` accanto al
   repository: piano, esito di ogni compito, collaudi, costi per agente, memoria condivisa.

Il tuo branch non viene mai toccato e nulla viene pushato. `--budget` ferma tutto al tetto di spesa.

## Avvio rapido

```bash
pip install -r requirements.txt
ant auth login            # oppure: export ANTHROPIC_API_KEY=...

# 1) prima guarda solo il piano (costa pochi centesimi)
python orchestrator.py --repo ../mio-progetto --goal "Aggiungi l'export CSV con i test" --plan-only

# 2) poi eseguilo con la dashboard del Reel
python orchestrator.py --repo ../mio-progetto --goal "Aggiungi l'export CSV con i test" \
    --pool opus:2,fable:2,sonnet:2 --budget 30 --tui
```

Opzioni utili:

| Opzione | Significato |
|---|---|
| `--pool opus:2,fable:2,sonnet:2` | composizione dei worker (`opus`, `fable`, `sonnet`, `haiku`) |
| `--budget 30` | tetto di spesa in dollari |
| `--rounds 2` | giri di correzione dopo un collaudo fallito |
| `--no-check` | salta il collaudo finale |
| `--team software` / `--team nordall` | set di ruoli (vedi `teams.py`) |
| `--max-tasks 8` | numero massimo di compiti nel piano |
| `--plan-only` | mostra il piano senza eseguirlo |
| `--tui` | dashboard a riquadri come nel video |
| `--dati ./dati` | attiva il ponte NordaCAD → SISCO per gli agenti |

> **Sicurezza**: i worker eseguono comandi bash reali. Lancia ASTRA in un container, in una VM
> o in una sessione cloud di Claude Code, non sul tuo computer di lavoro. Il repository deve
> essere pulito (nessuna modifica non committata).

## Costi indicativi

Prezzi per milione di token (input / output): Opus 5.5 $4 / $20, Fable 5.2 $8 / $40,
Sonnet 5.5 $2 / $10, Haiku 5.5 $0,10 / $0,50. È una stima, non misurata: una sessione con
12 agenti per qualche decina di minuti può stare fra 15 e 40 $. Per spendere meno usa
`--pool sonnet:6`: Fable costa il doppio di Opus. Ogni revisore in più aggiunge una chiamata
per compito.

## File

| File | Contenuto |
|---|---|
| `orchestrator.py` | ASTRA, Architetto, worker, revisori, Integratore, Collaudatore, memoria, costi, rapporto |
| `teams.py` | modelli, prezzi, ruoli, revisori e collaudo di ogni squadra |
| `dashboard.py` | interfaccia a riquadri (libreria `rich`) |
| `ponte_sisco_nordacad.py` | ponte NordaCAD → SISCO: conversione codici, barre, giacenze, bozza d'ordine |

## Ponte NordaCAD → SISCO

`ponte_sisco_nordacad.py` collega i codici dei profili NordaCAD agli articoli del gestionale SISCO.
**Lavora solo su file**: non si collega a SERVER2019 e non scrive nulla sul gestionale.

File nella cartella dati (`--dati`):

| File | Da dove | Obbligatorio |
|---|---|---|
| `nordacad_conversione_codici.csv` | NordaCAD (tabella di conversione con esito e controllo del peso) | sì |
| `artico_lunghezze.csv` | SISCO, con `SISCO_lunghezze_profili.ps1` (sola lettura) | no: senza, niente barre né descrizioni |
| `giacenze.csv` | esportazione giacenze SISCO (colonne codice + giacenza, nomi flessibili) | no: senza, niente controllo giacenze |

Comandi, anche senza intelligenza artificiale (locali, nessun costo):

```bash
python ponte_sisco_nordacad.py --dati ./dati stato                          # copertura per serie
python ponte_sisco_nordacad.py --dati ./dati converti A58_68 58428 --finitura GR
python ponte_sisco_nordacad.py --dati ./dati cerca 58.428                   # anagrafica SISCO
python ponte_sisco_nordacad.py --dati ./dati distinta C123.csv --finitura GR --lama 4
```

`distinta` legge un CSV di tagli (`serie;codice;lunghezza;quantita`, eventuale `finitura`), raggruppa per
codice SISCO, calcola pezzi, metri, **barre e sfrido** (primo adattamento decrescente, con lo spessore lama),
peso dall'area NordaCAD e **giacenza**, e scrive `C123_BOZZA_SISCO.csv` da controllare e caricare a mano.
Ogni riga ha uno stato: `OK`, `CONTROLLARE` (con nota) o `DA VERIFICARE`. Diventa `DA VERIFICARE` quando
l'abbinamento NordaCAD è RESPINTO, AMBIGUO o NON TROVATO, o quando manca la finitura: il codice non viene
mai indovinato. Ciò che è dedotto è marcato `DEDOTTO`.

**Dentro ASTRA**: con `--dati` gli agenti ricevono gli strumenti `ponte_converti`, `ponte_cerca` e
`ponte_distinta`, e la squadra Nord-All ha il ruolo **materiali**. Esempio:

```bash
python orchestrator.py --repo ../memoria-nordall --team nordall --dati ./dati \
    --goal "Prepara fabbisogno barre e bozza d'ordine SISCO per la commessa C123" --tui
```

## Alternativa senza codice: Claude Code

Lo stesso schema si ottiene anche dentro Claude Code: la sessione principale fa da orchestratore
e lancia **subagent** in parallelo (anche in worktree isolati), ognuno con il proprio compito,
più un subagent "revisore". Basta chiederlo: *"dividi questo lavoro in 4 subagent paralleli in
worktree separati, poi fai rivedere ogni diff a un revisore"*. ASTRA invece è un programma tuo,
che puoi modificare, schedulare e collegare ai tuoi sistemi.

## Applicazione aziendale (Nord-All)

`--team nordall` definisce 9 ruoli (CFO, Commerciale, Ufficio tecnico, Acquisti, Produzione,
Logistica, Qualità/CE, Segreteria, Marketing) con revisori Auditor e Conformità; il "repository"
è una cartella di memoria condivisa sotto git (per esempio sincronizzata con Google Drive), così
ogni modifica degli agenti è tracciata, verificata dall'Auditor e reversibile.

Cosa manca per farlo lavorare davvero sui sistemi aziendali:

- **Connettori**: per leggere email, Drive, calendario o il gestionale servono strumenti MCP o
  API dedicate, aggiunti ai worker in `orchestrator.py` (oggi hanno solo `bash`).
- **Permessi per ruolo**: ogni agente dovrebbe vedere solo i dati del proprio ruolo
  (credenziali separate, non condivise nel prompt).
- **Approvazione umana**: per azioni verso l'esterno (inviare un'offerta, un ordine, un
  pagamento) l'agente prepara la bozza e una persona conferma. Mai invio automatico.
