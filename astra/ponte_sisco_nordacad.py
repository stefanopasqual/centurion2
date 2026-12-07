#!/usr/bin/env python3
"""Ponte NordaCAD → SISCO, solo su file: non si collega al gestionale e non scrive nulla su SISCO.

Fonti (in una cartella, `--dati`):
  nordacad_conversione_codici.csv  (obbligatoria) tabella di NordaCAD: serie, codice, area, esito, codici gestionale
  artico_lunghezze.csv             (facoltativa)  esportazione SISCO di SISCO_lunghezze_profili.ps1 (sola lettura)
  giacenze.csv                     (facoltativa)  esportazione giacenze: colonne codice + giacenza (nomi flessibili)

Comandi:
  stato     copertura della conversione per serie
  converti  un codice NordaCAD → codici SISCO (con finitura)
  cerca     articoli SISCO per codice o descrizione
  distinta  distinta di taglio NordaCAD → righe SISCO: pezzi, metri, barre, sfrido, peso, giacenza
            → CSV «BOZZA», da controllare e caricare a mano nel gestionale

Regole: nessuna misura inventata. Ciò che è dedotto è marcato DEDOTTO; ciò che manca resta vuoto con una nota.

Esempi:
  python ponte_sisco_nordacad.py stato --dati ./dati
  python ponte_sisco_nordacad.py converti --dati ./dati DIPLUS82 7501 --finitura GR
  python ponte_sisco_nordacad.py distinta --dati ./dati commessa.csv --finitura GR --lama 4 --out bozza.csv
"""
from __future__ import annotations

import argparse
import csv
import io
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

DENSITA_ALLUMINIO = 2.7  # kg/dm³: la stessa usata da NordaCAD per kg_per_m_da_area (area_mm2 × 2,7 / 1000)
ESITI_USABILI = ("ABBINATO", "DUBBIO")


# =========================================================================== lettura file
def _leggi_csv(path: Path) -> list[dict]:
    testo = path.read_text(encoding="utf-8-sig", errors="replace")
    try:
        dialetto = csv.Sniffer().sniff(testo[:4096], delimiters=";,\t")
    except csv.Error:
        dialetto = csv.excel
        dialetto.delimiter = ";"
    righe = list(csv.DictReader(io.StringIO(testo), dialect=dialetto))
    return [{(k or "").strip().lower(): (v or "").strip() for k, v in r.items()} for r in righe]


def _campo(riga: dict, *nomi: str) -> str:
    for n in nomi:
        if riga.get(n):
            return riga[n]
    return ""


def _numero(s: str) -> float | None:
    s = (s or "").strip().replace(" ", "")
    if not s:
        return None
    if "," in s and "." in s:      # 1.234,56
        s = s.replace(".", "").replace(",", ".")
    elif "," in s:
        s = s.replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


def _norm(codice: str) -> str:
    return re.sub(r"\s+", "", codice or "").upper()


# =========================================================================== ponte
class Ponte:
    def __init__(self, dati: Path):
        self.dati = Path(dati)
        conv = self.dati / "nordacad_conversione_codici.csv"
        if not conv.exists():
            raise FileNotFoundError(f"manca {conv}: è la tabella di conversione di NordaCAD")
        self.conversione = _leggi_csv(conv)
        self.per_codice: dict[str, list[dict]] = defaultdict(list)
        for r in self.conversione:
            self.per_codice[_norm(r.get("codice_nordacad", ""))].append(r)

        self.artico: dict[str, dict] = {}
        art = self.dati / "artico_lunghezze.csv"
        if art.exists():
            for r in _leggi_csv(art):
                if r.get("ar_codart"):
                    self.artico[_norm(r["ar_codart"])] = r

        self.giacenze: dict[str, float] = {}
        gia = self.dati / "giacenze.csv"
        if gia.exists():
            for r in _leggi_csv(gia):
                cod = _campo(r, "codice", "codart", "ar_codart", "articolo", "mm_codart")
                q = _numero(_campo(r, "giacenza", "esistenza", "disponibile", "quantita", "qta", "giac"))
                if cod and q is not None:
                    self.giacenze[_norm(cod)] = self.giacenze.get(_norm(cod), 0.0) + q

    # ------------------------------------------------------------------ fonti
    def fonti(self) -> str:
        return (f"conversione NordaCAD: {len(self.conversione)} righe · "
                f"anagrafica SISCO: {len(self.artico) or 'non caricata'} articoli · "
                f"giacenze: {len(self.giacenze) or 'non caricate'}")

    # ------------------------------------------------------------------ stato
    def stato(self) -> list[dict]:
        per_serie: dict[str, Counter] = defaultdict(Counter)
        for r in self.conversione:
            esito = (r.get("esito") or "").split(":")[0].strip() or "?"
            per_serie[r.get("serie_nordacad", "?")][esito] += 1
        out = []
        for serie, c in sorted(per_serie.items()):
            tot = sum(c.values())
            out.append({"serie": serie, "totale": tot, **dict(c),
                        "usabili_%": round(100 * sum(c[e] for e in ESITI_USABILI) / tot)})
        return out

    # ------------------------------------------------------------------ converti
    def converti(self, codice: str, serie: str = "", finitura: str = "") -> dict:
        """Un codice NordaCAD → codice/i SISCO. Restituisce sempre esito e nota, mai un codice indovinato."""
        cand = self.per_codice.get(_norm(codice), [])
        if serie:
            cand = [r for r in cand if _norm(r.get("serie_nordacad", "")) == _norm(serie)] or cand
        res = {"codice_nordacad": codice, "serie": serie, "finitura": finitura.upper(),
               "codice_sisco": "", "candidati": [], "esito": "", "usabile": False, "nota": "", "kg_m_da_area": None}
        if not cand:
            res.update(esito="NON IN TABELLA", nota="codice assente dalla tabella di conversione di NordaCAD")
            return res
        if len({r.get("serie_nordacad") for r in cand}) > 1:
            res.update(esito="SERIE AMBIGUA", candidati=sorted({r.get("serie_nordacad", "") for r in cand}),
                       nota="lo stesso codice esiste in più serie: indicare la serie")
            return res
        r = cand[0]
        res["serie"] = r.get("serie_nordacad", "")
        esito = r.get("esito", "")
        res["esito"] = esito
        area = _numero(r.get("area_mm2", ""))
        if area:
            res["kg_m_da_area"] = round(area * DENSITA_ALLUMINIO / 1000, 3)
        codici = (r.get("codici_gestionale") or "").split()
        res["candidati"] = codici
        if not esito.upper().startswith(ESITI_USABILI):
            res["nota"] = "abbinamento non affidabile in NordaCAD: verificare a mano"
            return res
        if finitura:
            scelti = [c for c in codici if c.upper().startswith(finitura.upper())]
            if len(scelti) == 1:
                res.update(codice_sisco=scelti[0], usabile=True)
            elif not scelti and len(codici) == 1:
                res.update(codice_sisco=codici[0], usabile=True,
                           nota=f"unico codice SISCO, senza variante di finitura {finitura.upper()}")
            elif not scelti:
                res["nota"] = f"nessun codice SISCO con finitura {finitura.upper()} (disponibili: {' '.join(codici)})"
            else:
                res["nota"] = f"più codici con finitura {finitura.upper()}: {' '.join(scelti)}"
        elif len(codici) == 1:
            res.update(codice_sisco=codici[0], usabile=True)
        else:
            res["nota"] = f"indicare la finitura (prefisso): {' '.join(codici)}"
        if res["usabile"] and esito.upper().startswith("DUBBIO"):
            res["nota"] = "; ".join(x for x in (res["nota"], "abbinamento DUBBIO in NordaCAD: controllare prima di ordinare") if x)
        return res

    # ------------------------------------------------------------------ anagrafica SISCO
    def articolo(self, codice: str) -> dict | None:
        return self.artico.get(_norm(codice))

    def cerca(self, testo: str, limite: int = 20) -> list[dict]:
        t = testo.upper()
        trovati = [r for k, r in self.artico.items() if t in k or t in (r.get("ar_descr") or "").upper()]
        return trovati[:limite]

    def lunghezza_barra_mm(self, codice_sisco: str) -> tuple[float | None, str]:
        a = self.articolo(codice_sisco)
        if not a:
            return None, "articolo non nell'anagrafica SISCO esportata"
        lung = _numero(a.get("ar_lung", ""))
        if not lung:
            return None, "lunghezza barra assente in SISCO (ar_lung)"
        if lung < 100:   # in alcune anagrafiche la lunghezza è in metri
            return lung * 1000, "lunghezza barra in metri convertita in mm (DEDOTTO)"
        return lung, ""

    # ------------------------------------------------------------------ distinta
    @staticmethod
    def leggi_distinta(path: Path) -> list[dict]:
        righe = []
        for i, r in enumerate(_leggi_csv(path), start=2):
            codice = _campo(r, "codice_nordacad", "codice", "profilo", "articolo", "cod")
            lung = _numero(_campo(r, "lunghezza_mm", "lunghezza", "misura", "taglio", "l"))
            qta = _numero(_campo(r, "quantita", "quantità", "qta", "pezzi", "n", "nr")) or 1
            if not codice or not lung:
                continue
            righe.append({"riga": i, "serie": _campo(r, "serie", "serie_nordacad"), "codice": codice,
                          "lunghezza_mm": lung, "quantita": int(round(qta)),
                          "finitura": _campo(r, "finitura", "colore", "fin")})
        return righe

    def distinta(self, righe: list[dict], finitura: str = "", lama_mm: float = 0.0) -> list[dict]:
        """Raggruppa i tagli per codice SISCO, calcola le barre (primo adattamento decrescente) e controlla le giacenze."""
        gruppi: dict[tuple, dict] = {}
        for r in righe:
            fin = r["finitura"] or finitura
            conv = self.converti(r["codice"], r["serie"], fin)
            chiave = (conv["codice_sisco"] or f"?{r['codice']}", conv["serie"], fin.upper())
            g = gruppi.setdefault(chiave, {"conv": conv, "tagli": [], "righe": []})
            g["tagli"] += [r["lunghezza_mm"]] * r["quantita"]
            g["righe"].append(str(r["riga"]))

        uscita = []
        for (cod, serie, fin), g in gruppi.items():
            conv, tagli = g["conv"], sorted(g["tagli"], reverse=True)
            note = [conv["nota"]] if conv["nota"] else []
            metri = sum(tagli) / 1000
            riga = {"codice_sisco": conv["codice_sisco"], "descrizione_sisco": "", "serie": serie,
                    "codice_nordacad": conv["codice_nordacad"], "finitura": fin, "pezzi": len(tagli),
                    "metri": round(metri, 3), "lunghezza_barra_mm": "", "barre": "", "sfrido_mm": "",
                    "peso_kg_da_area": round(metri * conv["kg_m_da_area"], 2) if conv["kg_m_da_area"] else "",
                    "giacenza_sisco": "", "stato": "", "righe_distinta": " ".join(g["righe"]), "note": ""}
            if not conv["usabile"]:
                riga["stato"] = "DA VERIFICARE"
                riga["note"] = "; ".join(note + [f"esito NordaCAD: {conv['esito'] or '-'}"])
                uscita.append(riga)
                continue
            a = self.articolo(cod)
            if a:
                riga["descrizione_sisco"] = a.get("ar_descr", "")
            barra, nota_barra = self.lunghezza_barra_mm(cod)
            if nota_barra:
                note.append(nota_barra)
            if barra:
                barre, sfrido, troppo_lunghi = _barre(tagli, barra, lama_mm)
                riga.update(lunghezza_barra_mm=int(barra), barre=barre, sfrido_mm=int(sfrido))
                if troppo_lunghi:
                    note.append(f"{troppo_lunghi} tagli più lunghi della barra")
            if self.giacenze:
                g_q = self.giacenze.get(_norm(cod))
                riga["giacenza_sisco"] = "" if g_q is None else g_q
                if g_q is None:
                    note.append("codice assente dalle giacenze esportate")
                elif riga["barre"] != "" and g_q < riga["barre"]:
                    note.append(f"giacenza insufficiente: mancano {riga['barre'] - g_q:g} barre (se l'unità SISCO è la barra)")
            riga["stato"] = "OK" if not note else "CONTROLLARE"
            riga["note"] = "; ".join(note)
            uscita.append(riga)
        uscita.sort(key=lambda x: (x["stato"] != "OK", x["serie"], x["codice_sisco"]))
        return uscita


def _barre(tagli: list[float], barra: float, lama: float) -> tuple[int, float, int]:
    """Primo adattamento decrescente. Restituisce (barre, sfrido totale mm, tagli più lunghi della barra)."""
    residui: list[float] = []
    troppo = 0
    for t in sorted(tagli, reverse=True):
        if t > barra:
            troppo += 1
            continue
        for i, r in enumerate(residui):
            if r >= t + lama:
                residui[i] = r - t - lama
                break
        else:
            residui.append(barra - t - lama)
    return len(residui), sum(max(r, 0) for r in residui), troppo


def scrivi_bozza(righe: list[dict], out: Path) -> None:
    if not righe:
        out.write_text("nessuna riga\n", encoding="utf-8-sig")
        return
    with out.open("w", newline="", encoding="utf-8-sig") as f:
        f.write("# BOZZA generata dal ponte NordaCAD-SISCO: NON caricata sul gestionale, da controllare\n")
        w = csv.DictWriter(f, fieldnames=list(righe[0]), delimiter=";")
        w.writeheader()
        w.writerows(righe)


# =========================================================================== riga di comando
def _tabella(righe: list[dict], colonne: list[str]) -> str:
    if not righe:
        return "(nessuna riga)"
    larg = {c: max(len(c), *(len(str(r.get(c, ""))) for r in righe)) for c in colonne}
    testa = "  ".join(c.ljust(larg[c]) for c in colonne)
    return "\n".join([testa, "-" * len(testa)] + ["  ".join(str(r.get(c, "")).ljust(larg[c]) for c in colonne) for r in righe])


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description="Ponte NordaCAD → SISCO (solo file, nessuna scrittura sul gestionale)")
    ap.add_argument("--dati", type=Path, required=True, help="cartella con i CSV di NordaCAD e le esportazioni SISCO")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("stato")
    c = sub.add_parser("converti")
    c.add_argument("serie_o_codice")
    c.add_argument("codice", nargs="?")
    c.add_argument("--finitura", default="")
    s = sub.add_parser("cerca")
    s.add_argument("testo")
    d = sub.add_parser("distinta")
    d.add_argument("file", type=Path)
    d.add_argument("--finitura", default="", help="prefisso di finitura SISCO, es. GR, BB, EV")
    d.add_argument("--lama", type=float, default=0.0, help="spessore lama in mm (default 0: impostarlo)")
    d.add_argument("--out", type=Path)
    a = ap.parse_args(argv)

    p = Ponte(a.dati)
    print(p.fonti() + "\n")
    if a.cmd == "stato":
        st = p.stato()
        cols = ["serie", "totale", "ABBINATO", "DUBBIO", "AMBIGUO", "RESPINTO", "NON TROVATO", "usabili_%"]
        print(_tabella(st, cols))
    elif a.cmd == "converti":
        serie, codice = (a.serie_o_codice, a.codice) if a.codice else ("", a.serie_o_codice)
        r = p.converti(codice, serie, a.finitura)
        for k, v in r.items():
            print(f"{k:<16} {v}")
    elif a.cmd == "cerca":
        print(_tabella(p.cerca(a.testo), ["ar_codart", "ar_descr", "ar_unmis", "ar_lung", "ar_pesonet"]))
    elif a.cmd == "distinta":
        righe = p.distinta(p.leggi_distinta(a.file), a.finitura, a.lama)
        if a.lama == 0:
            print("ATTENZIONE: spessore lama = 0 mm. Impostarlo con --lama per un calcolo barre realistico.\n")
        print(_tabella(righe, ["stato", "codice_sisco", "serie", "codice_nordacad", "pezzi", "metri", "barre",
                               "sfrido_mm", "peso_kg_da_area", "giacenza_sisco", "note"]))
        out = a.out or a.file.with_name(a.file.stem + "_BOZZA_SISCO.csv")
        scrivi_bozza(righe, out)
        ok = sum(1 for r in righe if r["stato"] == "OK")
        print(f"\n{ok}/{len(righe)} righe pronte. Bozza scritta in {out} (nulla è stato caricato su SISCO).")


if __name__ == "__main__":
    main(sys.argv[1:])
