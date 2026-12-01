#!/usr/bin/env python3
"""Italy HD uses the native unarmed recreational Free Flight controls and cameras."""
from pathlib import Path
import sys
import re

root = Path(sys.argv[1])
p = root / "js" / "volo.js"
s = p.read_text(encoding="utf-8")
if "// ITALIA_NATIVE_BEGIN" in s:
    raise RuntimeError("Italy native patch already applied")

def patch(old, new):
    global s
    if s.count(old) != 1:
        raise RuntimeError("Italy native anchor mismatch: " + old[:120])
    s = s.replace(old, new, 1)

# A temporary flight scene never replaces or saves APP.sc.
if re.search(r"\bAPP\.sc\s*=(?!=)", s):
    raise RuntimeError("Unexpected scenario write in Free Flight")
s = re.sub(r"\bAPP\.sc\b", "flightScenario()", s)

helper = '''
  // ITALIA_NATIVE_BEGIN
  let italyScenario = null, italyPref = null;
  const italyAirframes = ["A380", "C130J", "MH6"];
  function italyAllowed(id) {
    return italyAirframes.includes(id) && AEREI[id]?.nonArmato === true && !AEREI[id]?.drone;
  }
  function italyConfig(cfg) {
    if (!italyScenario) return cfg;
    const aereo = italyAllowed(cfg.aereo) ? cfg.aereo : italyAirframes.find(italyAllowed);
    if (!aereo) throw new Error("Nessun velivolo ricreativo non armato disponibile");
    return {aereo, base:"ITALIA-CIV", nemici:0, sam:false, diff:"recluta",
      partenza:cfg.partenza==="pista"?"pista":"volo",
      ora:cfg.ora==="notte"?"notte":"giorno",
      comandi:cfg.comandi==="tilt"?"tilt":"touch", inverti:!!cfg.inverti, audio:cfg.audio!==false};
  }
  function makeItalyScenario(original) {
    const sc = JSON.parse(JSON.stringify(original));
    const centro = [41.9028, 12.4964];
    sc.meta = {...sc.meta, nome:"ITALIA HD - Volo libero", note:"Scenario ricreativo non armato; pista immaginaria, terreno online."};
    sc.mappa = {...sc.mappa, centro, zoom:7, tile_default:"sat",
      nazioni:[], fir_boundary:[], bullseye:{nome:"Panorama",lat:42.0,lon:12.4964}};
    sc.mappa.sectional = {...sc.mappa.sectional, attivo:false};
    sc.mappa.griglia = {...sc.mappa.griglia, attivo:false};
    for (const k of ["target","sam","aar","orbite","gate","cap_box","formazioni","inject","agenda","droni"])
      sc[k] = [];
    sc.basi = [{id:"ITALIA-CIV", nome:"Pista immaginaria", lato:"BLUE",lat:41.78,lon:12.42}];
    sc.piani = {BLUE:null,RED:null};
    sc.tipi = {};
    delete sc.znpp;
    delete sc.lezione;
    sc.meteo = {...sc.meteo, vento_kt:0, temporali_costa:false};
    // shortcut: approximate country-sized game projection and coarse base tiles; upgrade only with a tested geographic renderer.
    // The existing bounded terrain streamer adds detail near the camera.
    sc.mappa5 = {id:"italia-civil", nome:"Italia HD", centro, lato_m:1650000,
      area_km2:2722500, quotaInizioM:4000, hasMonuments:false};
    return sc;
  }
  function flightScenario() { return italyScenario || APP.sc; }
  function apriItalia() {
    if (attivo()) chiudi();
    italyScenario = makeItalyScenario(SCENARIO_DEFAULT);
    try {
      italyPref = italyConfig({...pref(), partenza:"volo"});
      apri();
      if (!attivo()) { italyScenario = null; italyPref = null; }
    } catch (error) {
      italyScenario = null; italyPref = null;
      throw error;
    }
  }
  // ITALIA_NATIVE_END
'''
patch('const PREF_KEY = "centurion_volo_pref";', 'const PREF_KEY = "centurion_volo_pref";\n' + helper)
patch('function salvaPref(p) {', 'function salvaPref(p) { if (italyScenario) { italyPref = italyConfig(p); return; }')
patch('const p = pref(); const m = ov.querySelector("#vl-menu");',
      'const p = italyConfig(italyPref || pref()); const m = ov.querySelector("#vl-menu"); ov.classList.toggle("vl-italia", !!italyScenario);')
patch('Object.keys(AEREI).map(k => [k, AEREI[k].nome])',
      'Object.keys(AEREI).filter(k => !italyScenario || italyAllowed(k)).map(k => [k, AEREI[k].nome])')
patch('<h2>FREE FLIGHT</h2><small>Volo libero sulla carta reale della missione · fisica e armi realistiche</small>',
      '<h2>${italyScenario ? "ITALIA HD" : "FREE FLIGHT"}</h2><small>${italyScenario ? "Volo libero · comandi e viste originali · scenario non armato" : "Volo libero sulla carta reale della missione · fisica e armi realistiche"}</small>')
patch('["volo", "In volo · 20.000 ft"], ["pista", "Sulla pista di Taccola"]',
      '["volo", italyScenario ? "In volo · Roma" : "In volo · 20.000 ft"], ["pista", italyScenario ? "Pista immaginaria" : "Sulla pista di Taccola"]')
patch('const carico = () => {',
      '''if (italyScenario) {
      m.querySelectorAll('[data-k="nemici"], [data-k="sam"], [data-k="diff"]').forEach(b => {
        b.disabled = true;
        b.hidden = true;
      });
      m.querySelectorAll("h4").forEach(h => {
        if (["Avversari","Difficoltà"].includes(h.textContent)) { h.hidden = true; if(h.nextElementSibling) h.nextElementSibling.hidden = true; }
      });
    }
    const carico = () => {''')
patch('function istruzioniHtml() {', '''function istruzioniHtml() {
    if (italyScenario) return '<div class="vl-help"><h4>Comandi originali · volo ricreativo</h4><p>Frecce/WASD: cloche · Q/E: pedaliera · R/F o +/−: manetta · V: cambia visuale · G: carrello · P/Esc: pausa · L: giorno/notte · N: visione notturna. Su mobile cloche, manetta e pulsanti originali; gamepad supportato.</p></div>';''')
patch('function avvia(cfg) {', 'function avvia(cfg) {\n    cfg = italyConfig(cfg);')
patch('function creaNemici(n) {', 'function creaNemici(n) {\n    if (italyScenario) return;')
patch('function bersagliTerra(root) {', 'function bersagliTerra(root) {\n    if (italyScenario) { S.terra = []; return; }')
patch('function chiudi() {', 'function chiudi() { italyScenario = null; italyPref = null;')
patch('apri, chiudi, AEREI, ARMI,', 'apri, apriItalia, chiudi, AEREI, ARMI,')
patch('const lat0 = TERRA.lat0, lon0 = TERRA.lon0, z = flightScenario().mappa5 ? 11 : 10;',
      'const lat0 = TERRA.lat0, lon0 = TERRA.lon0, z = italyScenario ? 7 : flightScenario().mappa5 ? 11 : 10;')
patch('const SEG = flightScenario().mappa5 ? (CENTURION_TERRAIN.profile.mobile ? 64 : 112) : CENTURION_TERRAIN.profile.segmentBase;',
      'const SEG = italyScenario ? (mobile() ? 16 : 24) : flightScenario().mappa5 ? (CENTURION_TERRAIN.profile.mobile ? 64 : 112) : CENTURION_TERRAIN.profile.segmentBase;')
patch('const toXZ = (lat, lon) => ({ x: (lon - TERRA.lon0) * mLon(), z: -(lat - TERRA.lat0) * M_LAT });',
      '''const toXZ = (lat, lon) => {
    if (!italyScenario) return { x: (lon - TERRA.lon0) * mLon(), z: -(lat - TERRA.lat0) * M_LAT };
    const a = VISTA3D.lonLatToTile(TERRA.lon0, TERRA.lat0, 7);
    const b = VISTA3D.lonLatToTile(lon, lat, 7);
    const m = 40075016.686 * Math.cos(TERRA.lat0 * D2R) / a.n;
    return {x:(b.x-a.x)*m,z:(b.y-a.y)*m};
  };''')
# Unarmed recreational flight: hide combat HUD text and weapon buttons (the aircraft carry no weapons).
patch('"FIGHTS ON · LOCK e FUOCO"', 'italyScenario ? "VOLO LIBERO · ROMA" : "FIGHTS ON · LOCK e FUOCO"')
patch('g.fillText(S.arma === "GUN" ?', 'if (!italyScenario) g.fillText(S.arma === "GUN" ?')
patch('g.fillText(`FLR ${P.flare}  CHF ${P.chaff}`,', 'if (!italyScenario) g.fillText(`FLR ${P.flare}  CHF ${P.chaff}`,')
patch('if (!tch) g.fillText(Object.keys(P.armi)', 'if (!tch && !italyScenario) g.fillText(Object.keys(P.armi)')
patch('g.fillText(`BANDIT ${viviN} · KILL',
      'g.fillText(italyScenario ? (TERRA.caricate < TERRA.totale ? `terreno ${TERRA.caricate}/${TERRA.totale}` : "") : `BANDIT ${viviN} · KILL')
patch('<button class="vl-sec" id="vl-ondata">', '<button class="vl-sec" id="vl-ondata" ${italyScenario ? "hidden disabled" : ""}>')
# Hide any combat-only pause button even when a theme overrides the hidden attribute.
css = root / "index.html"
html = css.read_text(encoding="utf-8")
if 'id="italia-native-style"' in html:
    raise RuntimeError("Italy style already applied")
if html.count("</head>") != 1:
    raise RuntimeError("Missing HTML head")
html = html.replace("</head>", '<style id="italia-native-style">#volo.vl-italia [hidden],#volo.vl-italia #vl-ondata,#volo.vl-italia #vl-fuoco,#volo.vl-italia #vl-lock,#volo.vl-italia #vl-arma,#volo.vl-italia #vl-flare{display:none!important}</style>\n</head>', 1)
s += '\nwindow.CENTURION_ITALIA_NATIVE = {open: () => VOLO.apriItalia()};\n'
css.write_text(html, encoding="utf-8")
p.write_text(s, encoding="utf-8")
print("PASS: native Italy entry; original controls, aircraft and cameras; no saved scenario mutation")
