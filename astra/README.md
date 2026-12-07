# ASTRA — squadra di agenti Claude coordinata da un orchestratore

Una ricostruzione funzionante dell'architettura del Reel, ampliata: un orchestratore (**ASTRA**)
che divide il lavoro fra molti agenti Claude in parallelo, con revisori, integratore, collaudatore,
memoria condivisa e **costo in dollari** sempre visibile (dashboard con `--tui`).

## La squadra

| Agente | Modello | Cosa fa |
|---|---|---|
| **ASTRA** | Sonnet 5.5* | scompone l'obiettivo in compiti, li assegna, ripianifica se il collaudo fallisce |
| **Architetto** | Sonnet 5.5* | rivede il piano: conflitti fra compiti, dipendenze, istruzioni vaghe, test mancanti |
| **Worker** (pool) | Sonnet (profilo economico) | eseguono i compiti in parallelo, ognuno nel proprio git worktree, con `bash` e `memoria` |
| **Auditor** | Sonnet 5.5* | approva o respinge ogni compito (correttezza, test, perimetro) |
| **Sicurezza** / **Conformità** | Sonnet 5.5* | secondo revisore, in parallelo all'Auditor (squadra software / aziendale) |
| **Integratore** | Sonnet 5.5* | unisce i lavori approvati e risolve da solo i conflitti di merge |
| **Collaudatore** | Sonnet 5.5* | verifica il risultato integrato (test, build, coerenza fra le parti) |

## Profili di costo (`--profilo`)

| Profilo | Modelli | Worker | Budget predefinito | Quando |
|---|---|---|---|---|
| **economico** (predefinito) | tutto **Sonnet 5.5** | 8 | 10 $ | uso normale: costa poco e lavora tanto |
| bilanciato | Opus 5.5 + Fable 5.2, come nel Reel | 6 | 30 $ | lavori difficili |
| massimo | Fable 5.2 + Opus 5.5 | 6 | 80 $ | solo quando la qualità conta più del costo |

Nel profilo economico tutti i 14 agenti sono Sonnet (2 $ / 10 $ per milione di token: metà di Opus, un
quinto di Fable). Lo sforzo di ragionamento è **alto solo per il piano** (ASTRA e Architetto: un buon piano
evita lavoro sprecato) e **medio** per worker, revisori, Integratore e Collaudatore. In cambio ogni agente
può lavorare più a lungo (60 turni), il piano può avere fino a 12 compiti e i giri di correzione sono 3.
`--pool`, `--budget`, `--max-tasks` e `--rounds` scavalcano i valori del profilo.

\* nel profilo economico; Opus nel profilo bilanciato.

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
    --tui            # profilo economico: tutto Sonnet, 8 worker, max 10 $
```

Opzioni utili:

| Opzione | Significato |
|---|---|
| `--profilo economico` | `economico` (predefinito), `bilanciato`, `massimo` |
| `--pool sonnet:8` | composizione dei worker (`opus`, `fable`, `sonnet`, `haiku`) |
| `--budget 10` | tetto di spesa in dollari |
| `--rounds 3` | giri di correzione dopo un collaudo fallito |
| `--no-check` | salta il collaudo finale |
| `--team software` / `--team nordall` | set di ruoli (vedi `teams.py`) |
| `--max-tasks 12` | numero massimo di compiti nel piano |
| `--plan-only` | mostra il piano senza eseguirlo |
| `--tui` | dashboard a riquadri come nel video |
| `--dati ./dati` | attiva il ponte NordaCAD → SISCO per gli agenti |

> **Sicurezza**: i worker eseguono comandi bash reali. Lancia ASTRA in un container, in una VM
> o in una sessione cloud di Claude Code, non sul tuo computer di lavoro. Il repository deve
> essere pulito (nessuna modifica non committata).

## Costi indicativi

Prezzi per milione di token (input / output): Sonnet 5.5 $2 / $10, Opus 5.5 $4 / $20, Fable 5.2 $8 / $40.
Nella stessa simulazione il profilo economico è costato meno della metà del bilanciato, a parità di token.
Nella realtà il risparmio dovrebbe essere maggiore, perché lo sforzo medio produce meno token: è una stima,
da misurare sulla prima sessione vera. `--budget` resta il limite sicuro: al tetto, ASTRA si ferma.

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
