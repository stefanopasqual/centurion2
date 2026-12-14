#!/usr/bin/env python3
"""ITALIA ARCADE: open-ended free flight and optional gate race with unarmed jets.

Runs after patch_italia_native.py. It reuses the original Free Flight engine
(controls, cockpit, cameras, audio, aircraft models) and adds only:
a gate course, a countdown timer, score, an end screen and a HUD marker.
"""
from pathlib import Path
import sys

root = Path(sys.argv[1])
p = root / "js" / "volo.js"
s = p.read_text(encoding="utf-8")
if "// ITALIA_ARCADE_BEGIN" in s:
    raise RuntimeError("Italy arcade patch already applied")
if "// ITALIA_NATIVE_BEGIN" not in s:
    raise RuntimeError("Italy native patch must be applied first")


def patch(old, new):
    global s
    if s.count(old) != 1:
        raise RuntimeError("Italy arcade anchor mismatch (%d): %s" % (s.count(old), old[:120]))
    s = s.replace(old, new, 1)


helper = r'''
  // ITALIA_ARCADE_BEGIN
  let italyArcade = false, italyArcadeNext = false;
  const ARC_R = 420;
  const arcadeRace = cfg => cfg?.arcadeMode === "race" && !AEREI[cfg.aereo]?.rotorcraft;
  const arcadeF16View = (active, state) => !!(active && state?.cfg?.aereo === "F16" && state.cam === "cockpit" && state.pl?.vivo && !state.seqCam && !state.cineCam);
  function syncArcadeF16(){
    const C=window.CENTURION_COCKPIT;
    if(!C?.arcadeShell)return;
    const active=arcadeF16View(italyArcade,S);
    if(!active){C.arcadeShell(scene,false);return;}
    const P=S.pl;
    const eye=(P.obj&&C.cameraEye(P.obj,"F16"))||P.pos.clone().add(V3(0,1.2,3.2).applyQuaternion(P.Q));
    if(P.obj)P.obj.visible=false;
    C.arcadeShell(scene,true,eye,P.Q,{kt:P.V*KT,alt:P.pos.y*FT});
    // Wide conventional perspective; no costly multi-camera fisheye pass on mobile.
    camera.fov=camera.aspect>1.5?60:70;camera.updateProjectionMatrix();
  }
  // Montebelluna course flies higher: Monte Grappa (1775 m) is ~20 km from the town.
  const ARC_SITES = { volo: { c: [41.9028, 12.4964], alt: 1500, hdg: 0 }, mont: { c: [45.7767, 12.0436], alt: 2400, hdg: 0 } };
  const italySite = () => ARC_SITES[S && S.cfg && S.cfg.partenza === "mont" ? "mont" : "volo"];
  function arcCourse() {
    const site = italySite(), r = 24000, n = 10, out = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI + 0.9;
      out.push({
        lat: site.c[0] + (r * Math.cos(a)) / 111320,
        lon: site.c[1] + (r * Math.sin(a)) / (111320 * Math.cos(site.c[0] * Math.PI / 180)),
        alt: site.alt + 450 * Math.sin(i * 1.9)
      });
    }
    return out;
  }
  const arcadeAirframes = () => Object.keys(AEREI).filter(k => AEREI[k].rotorcraft || (!AEREI[k].drone && !AEREI[k].nonArmato && k !== "A10"));
  function apriItaliaArcade() { if (attivo()) chiudi(); italyArcadeNext = true; apriItalia(); }
  function italyStart(P) {
    const mont = S.cfg.partenza === "mont";
    if (!italyArcade && !mont) return;   // free flight from Rome keeps the original Italia HD start
    const site = italySite(), s0 = toXZ(site.c[0], site.c[1]);
    // The fictional unarmed rotorcraft must not inherit fixed-wing arcade spawn speed.
    const A = AEREI[S.cfg.aereo];
    if(A?.rotorcraft){
      P.pos = V3(s0.x, Math.max(site.alt,quotaSuolo(s0.x,s0.z)+120), s0.z);
      P.vel = V3(0,0,0);
      P.Q = quatDaAssetto(site.hdg,0,0); P.aTerra=false; P.carrello=true;
      P.rotorSim=null; S.thr=A.collectiveHover; return;
    }
    let hd = site.hdg, v = 250, alt = mont ? 2600 : site.alt;
    if (italyArcade && arcadeRace(S.cfg)) {
      const c0 = arcCourse()[0], g0 = toXZ(c0.lat, c0.lon);
      hd = Math.atan2(g0.x - s0.x, -(g0.z - s0.z)); v = 300; alt = site.alt;
    }
    P.pos = V3(s0.x, alt, s0.z); P.vel = V3(Math.sin(hd), 0, -Math.cos(hd)).multiplyScalar(v);
    P.Q = quatDaAssetto(hd, 0, 0); P.aTerra = false; P.carrello = false; S.thr = italyArcade && !arcadeRace(S.cfg) ? 0.65 : 0.9;
  }
  function arcadeRefresh() {
    const A = S.arc;
    A.rings.forEach((ring, i) => {
      ring.visible = i >= A.i && i <= A.i + 2;
      ring.material.color.set(i === A.i ? 0xffd84d : 0x57ff9a);
      ring.material.opacity = i === A.i ? 0.95 : 0.5;
      A.beams[i].visible = i === A.i;
    });
  }
  // Earth-inspired display grade. No change to scenery data or aircraft state.
  const arcadeNaturalView = (active, state) => !!(active && state?.cfg?.ora === "giorno" && !state.nvg && !state.thermalMode);
  function syncArcadeVisualGrade(){
    renderer?.domElement?.classList.toggle("centurion-arcade-natural", arcadeNaturalView(italyArcade && !!italyScenario,S));
  }
  // Artistic aerial perspective, not weather or visibility modelling.
  let arcadeLandscapeFog = null;
  function renderArcadeLandscape(r, world, eye, active, state){
    if(active) syncArcadeVisualGrade();
    if (!arcadeNaturalView(active,state) || !THREE.Fog) return r.render(world,eye);
    const original = world.fog;
    const fog = arcadeLandscapeFog || (arcadeLandscapeFog = new THREE.Fog(0xc5d7e4,18000,120000));
    if(original?.color) fog.color.copy(original.color);
    else fog.color.set(0xc5d7e4);
    world.fog = fog;
    try { return r.render(world,eye); }
    finally { world.fog = original; }
  }
  function arcadeBuild() {
    syncArcadeVisualGrade();
    if (!italyArcade || !italyScenario) return;
    const P = S.pl;
    // Both arcade modes are unarmed; only the challenge creates gates or a timer.
    P.armi = {}; P.colpi = 0; P.flare = 0; P.chaff = 0;
    if (!arcadeRace(S.cfg)) return;
    const gates = arcCourse().map(c => { const q = toXZ(c.lat, c.lon); return { x: q.x, y: c.alt, z: q.z }; });
    const group = new THREE.Group(); scene.add(group);
    const rings = [], beams = [];
    gates.forEach((g, i) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(ARC_R, 26, 12, 48),
        new THREE.MeshBasicMaterial({ color: 0x57ff9a, transparent: true, opacity: 0.9, depthWrite: false, fog: false }));
      ring.position.set(g.x, g.y, g.z);
      const prev = gates[Math.max(0, i - 1)], nx = gates[Math.min(gates.length - 1, i + 1)];
      ring.lookAt(g.x + (nx.x - prev.x), g.y + (nx.y - prev.y), g.z + (nx.z - prev.z));
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(30, 30, 9000, 8, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xffd84d, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      beam.position.set(g.x, g.y, g.z);
      group.add(ring); group.add(beam); rings.push(ring); beams.push(beam);
    });
    S.arc = { gates, rings, beams, group, i: 0, left: 75, score: 0, N: gates.length, prev: P.pos.clone(), origin: P.pos.clone(), dist: 0 };
    arcadeRefresh();
  }
  function arcadeTick(dt) {
    const A = S && S.arc; if (!A || S.fine || !S.pl.vivo) return;
    const P = S.pl, g = A.gates[A.i]; A.left -= dt;
    const ax = A.prev.x, ay = A.prev.y, az = A.prev.z, bx = P.pos.x, by = P.pos.y, bz = P.pos.z;
    const dx = bx - ax, dy = by - ay, dz = bz - az, L2 = dx * dx + dy * dy + dz * dz;
    let t = L2 > 0 ? ((g.x - ax) * dx + (g.y - ay) * dy + (g.z - az) * dz) / L2 : 0; t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(ax + dx * t - g.x, ay + dy * t - g.y, az + dz * t - g.z);
    A.prev.copy(P.pos); A.dist = Math.hypot(bx - g.x, by - g.y, bz - g.z);
    if (d < ARC_R * 1.1) {
      A.score += 1000 + Math.round(Math.max(0, A.left) * 15); A.left += 16; A.i++;
      if (A.i >= A.N) { arcadeRefresh(); fineMissione("TRAGUARDO", "Tutte le " + A.N + " porte attraversate"); return; }
      arcadeRefresh(); messaggio("PORTA " + A.i + "/" + A.N + " · +16 s", 1.4);
    } else if (A.left <= 0) {
      A.left = 0; fineMissione("TEMPO SCADUTO", "Fermo alla porta " + (A.i + 1) + " di " + A.N);
    }
  }

  // Position-only schematic of the local recreational game area; no navigation targets.
  function arcadeMapPoint(p, origin) {
    const x = (p.x-origin.x)/30000, z = (p.z-origin.z)/30000;
    if (!Number.isFinite(x)||!Number.isFinite(z)) return null;
    return {x:Math.max(-1,Math.min(1,x)),z:Math.max(-1,Math.min(1,z)),outside:Math.abs(x)>1||Math.abs(z)>1};
  }
  function arcadeMiniMap(A, P, g, W, H, sc) {
    const p = arcadeMapPoint(P.pos, A.origin);
    if (!p) return;
    const w = Math.min(120*sc, W*.23, H*.24), x = W-w-12*sc, y = 116*sc;
    if (w < 48 || y+w+12 > H) return;
    const pad = Math.max(9,w*.12), d = w-2*pad, cx = x+w/2, cy = y+w/2;
    g.save(); g.shadowBlur=0; g.fillStyle="rgba(5,18,30,.82)"; g.fillRect(x,y,w,w);
    g.strokeStyle="#779bb5"; g.lineWidth=1; g.strokeRect(x,y,w,w);
    g.strokeStyle="#527088"; g.strokeRect(x+pad,y+pad,d,d);
    g.beginPath(); g.moveTo(cx,y+pad); g.lineTo(cx,y+w-pad); g.moveTo(x+pad,cy); g.lineTo(x+w-pad,cy); g.stroke();
    g.fillStyle="#a6c6d8"; g.beginPath(); g.arc(cx,cy,2.5,0,Math.PI*2); g.fill();
    g.fillStyle=p.outside?"#ffbf57":"#76f7ae";
    g.beginPath(); g.arc(cx+p.x*d/2,cy+p.z*d/2,Math.max(3,3.8*sc),0,Math.PI*2); g.fill();
    g.textAlign="center"; g.font="700 "+Math.max(8,9*sc)+"px Consolas, monospace";
    g.fillStyle="#e0f0ff"; g.fillText("N",cx,y+pad-2);
    g.fillText(p.outside?"FUORI AREA":"POSIZIONE",cx,y+w-2);
    g.restore();
  }
  function arcadeHud() {
    const A = S && S.arc; if (!A || !hud || S.cineHud === false || !S.pl.vivo) return;
    const g = hud, W = hudC.width, H = hudC.height, sc = clamp(Math.min(W, H) / 560, 0.75, 1.6);
    g.save(); g.shadowColor = "rgba(0,0,0,0.85)"; g.shadowBlur = 5; g.textBaseline = "alphabetic";
    g.textAlign = "center"; g.font = "800 " + (34 * sc) + "px Consolas, monospace";
    g.fillStyle = A.left < 10 && ((S.t * 4) | 0) % 2 ? "#ff4d4d" : "#ffd84d";
    g.fillText(A.left.toFixed(1) + " s", W / 2, 100 * sc);
    g.textAlign = "left"; g.font = "700 " + (15 * sc) + "px Consolas, monospace"; g.fillStyle = "#ffd84d";
    g.fillText("PORTA " + Math.min(A.i + 1, A.N) + "/" + A.N + " · " + A.score + " pt", 12, 84 * sc);
    const gt = A.gates[Math.min(A.i, A.N - 1)], v = _v.set(gt.x, gt.y, gt.z).project(camera);
    let sx = (v.x * 0.5 + 0.5) * W, sy = (-v.y * 0.5 + 0.5) * H; const behind = v.z > 1;
    if (behind) { sx = W - sx; sy = H - sy; }
    const mx = 60 * sc, my = 90 * sc, cxx = W / 2, cyy = H / 2;
    const on = !behind && sx > mx && sx < W - mx && sy > my && sy < H - my;
    g.strokeStyle = g.fillStyle = "#ffd84d"; g.lineWidth = 3 * sc;
    if (on) {
      const r = 16 * sc; g.beginPath(); g.moveTo(sx, sy - r); g.lineTo(sx + r, sy); g.lineTo(sx, sy + r); g.lineTo(sx - r, sy); g.closePath(); g.stroke();
      g.textAlign = "center"; g.font = "700 " + (13 * sc) + "px Consolas, monospace"; g.fillText((A.dist / 1000).toFixed(1) + " km", sx, sy + r + 16 * sc);
    } else {
      const dx = sx - cxx, dy = sy - cyy, k = Math.min((W / 2 - mx) / Math.abs(dx || 1e-6), (H / 2 - my) / Math.abs(dy || 1e-6));
      const ex = cxx + dx * k, ey = cyy + dy * k, ang = Math.atan2(dy, dx), r = 18 * sc;
      g.save(); g.translate(ex, ey); g.rotate(ang); g.beginPath(); g.moveTo(r, 0); g.lineTo(-r * 0.7, r * 0.8); g.lineTo(-r * 0.7, -r * 0.8); g.closePath(); g.fill(); g.restore();
      g.textAlign = "center"; g.font = "700 " + (13 * sc) + "px Consolas, monospace"; g.fillText((A.dist / 1000).toFixed(1) + " km", ex, ey + (ey < cyy ? 34 : -26) * sc);
    }
    if(!window.CENTURION_ITALY_MINIMAP)arcadeMiniMap(A, S.pl, g, W, H, sc);
    g.restore();
  }
  function arcadeEnd(titolo, motivo) {
    if (!S || S.fine) return;
    S.fine = true; const volo = S, A = S.arc, won = !!A && titolo === "TRAGUARDO";
    const key = "centurion_italia_arcade_best"; let best = 0;
    try { best = +localStorage.getItem(key) || 0; } catch (e) {}
    const total = A ? A.score + (won ? Math.round(A.left * 50) : 0) : 0;
    if (A && total > best) { best = total; try { localStorage.setItem(key, String(best)); } catch (e) {} }
    setTimeout(() => {
      if (!S || S !== volo) return;
      S.pausa = true; S.menu = true; const m = ov.querySelector("#vl-menu");
      const icon = won ? "🏁" : titolo === "SCHIANTO" ? "💥" : titolo === "EIETTATO" ? "🪂" : "⏱";
      m.innerHTML = '<div class="vl-card"><div class="vl-titolo"><span>' + icon + '</span><div><h2>' + titolo + '</h2><small>' + motivo + '</small></div></div>' +
        (A ? '<table class="vl-tab"><tr><td>Porte attraversate</td><td>' + A.i + ' / ' + A.N + '</td></tr>' +
        '<tr><td>Tempo di corsa</td><td>' + S.t.toFixed(1) + ' s</td></tr>' +
        '<tr><td>Tempo residuo</td><td>' + A.left.toFixed(1) + ' s</td></tr>' +
        '<tr><td><b>Punti</b></td><td><b>' + total + '</b></td></tr>' +
        '<tr><td>Record</td><td>' + best + '</td></tr></table>' : '<table class="vl-tab"><tr><td>Tempo di volo</td><td>' + (S.t / 60).toFixed(1) + ' min</td></tr></table>') +
        '<div class="vl-azioni"><button class="vl-go" id="vl-ancora">' + (A ? 'RIGIOCA' : 'VOLA ANCORA') + ' ▶</button><button class="vl-sec" id="vl-menu-f">Cambia velivolo</button><button class="vl-sec" id="vl-esci3">Esci</button></div></div>';
      m.classList.remove("hidden");
      m.querySelector("#vl-ancora").onclick = () => { m.classList.add("hidden"); avvia(S.cfg); };
      m.querySelector("#vl-menu-f").onclick = () => { distruggiScena(); menuIniziale(); };
      m.querySelector("#vl-esci3").onclick = () => chiudi();
    }, won ? 600 : 2800);
  }
  // ITALIA_ARCADE_END
'''
patch("  // ITALIA_NATIVE_END", helper + "  // ITALIA_NATIVE_END")

# --- fast unarmed jets in the Italy aircraft list -------------------------------------------
patch("return italyAirframes.includes(id) && AEREI[id]?.nonArmato === true && !AEREI[id]?.drone;",
      "if (italyArcade) return arcadeAirframes().includes(id);\n    return italyAirframes.includes(id) && AEREI[id]?.nonArmato === true && !AEREI[id]?.drone;")
patch("italyAirframes.find(italyAllowed)", "(italyArcade ? arcadeAirframes() : italyAirframes).find(italyAllowed)")
patch('return {aereo, base:"ITALIA-CIV", nemici:0, sam:false, diff:"recluta",',
      'return {aereo, base:"ITALIA-CIV", nemici:0, sam:false, diff:"recluta", ...(italyArcade ? {arcadeMode: arcadeRace({...cfg,aereo}) ? "race" : "fly"} : {}),')
patch("partenza:cfg.partenza===\"pista\"?\"pista\":\"volo\",",
      "partenza:cfg.partenza===\"mont\"?\"mont\":cfg.partenza===\"pista\"&&!italyArcade?\"pista\":\"volo\",")

# --- entry points / state reset -------------------------------------------------------------
patch("italyScenario = makeItalyScenario(SCENARIO_DEFAULT);",
      "italyArcade = italyArcadeNext; italyArcadeNext = false;\n    italyScenario = makeItalyScenario(SCENARIO_DEFAULT);")
patch("italyScenario = null; italyPref = null;\n      throw error;",
      "italyScenario = null; italyPref = null; italyArcade = false;\n      throw error;")
patch("function chiudi() { italyScenario = null; italyPref = null;",
      "function chiudi() { italyScenario = null; italyPref = null; italyArcade = false; italyArcadeNext = false;")
patch("apri, apriItalia, chiudi,", "apri, apriItalia, apriItaliaArcade, chiudi,")
patch("window.CENTURION_ITALIA_NATIVE = {open: () => VOLO.apriItalia()};",
      "window.CENTURION_ITALIA_NATIVE = {open: () => VOLO.apriItalia(), openArcade: () => VOLO.apriItaliaArcade()};")

# --- weapons stay off in every Italy mode ---------------------------------------------------
patch("if(P.A.nonArmato)return; const lista", "if(P.A.nonArmato||italyScenario)return; const lista")
patch("if(S.pl.A.nonArmato){messaggio(\"NESSUN SISTEMA D'ARMA\"", "if(S.pl.A.nonArmato||italyScenario){messaggio(\"NESSUN SISTEMA D'ARMA\"")
patch("if(P.A.nonArmato){messaggio(\"VELIVOLO NON ARMATO\"", "if(P.A.nonArmato||italyScenario){messaggio(\"VELIVOLO NON ARMATO\"")
patch("const fuoco = !P.A.nonArmato && S.in.fuoco", "const fuoco = !P.A.nonArmato && !italyScenario && S.in.fuoco")
patch("ov.classList.toggle(\"vl-unarmed\",!!S.pl.A.nonArmato);", "ov.classList.toggle(\"vl-unarmed\",!!S.pl.A.nonArmato||!!italyScenario);")

# --- menu texts -----------------------------------------------------------------------------
patch('<h4>Partenza</h4>', '${italyArcade ? `<h4>Modalità</h4><div class="vl-opts">${opt("arcadeMode", [["fly", "Volo libero"], ["race", "Porte a tempo"]])}</div>` : ""}<h4>Partenza</h4>')
patch("ov.classList.toggle(\"vl-italia\", !!italyScenario);",
      "ov.classList.toggle(\"vl-italia\", !!italyScenario); ov.classList.toggle(\"vl-arcade\", italyArcade);")
patch("${italyScenario ? \"ITALIA HD\" : \"FREE FLIGHT\"}",
      "${italyArcade ? \"ITALIA ARCADE\" : italyScenario ? \"ITALIA HD\" : \"FREE FLIGHT\"}")
patch("\"Volo libero · comandi e viste originali · scenario non armato\"",
      "(italyArcade ? \"Volo libero immersivo · sfida a tempo per jet · volo elicotteri senza armi\" : \"Volo libero · comandi e viste originali · scenario non armato\")")
patch(", [\"pista\", italyScenario ? \"Pista immaginaria\" : \"Sulla pista di Taccola\"]",
      ", ...(italyScenario ? [[\"mont\", \"In volo · Montebelluna\"]] : []), ...(italyArcade ? [] : [[\"pista\", italyScenario ? \"Pista immaginaria\" : \"Sulla pista di Taccola\"]])")
patch("const carico = () => { const A = AEREI[p.aereo]||AEREI.F16;",
      "const carico = () => { const A = AEREI[p.aereo]||AEREI.F16;\n      if (italyArcade) { m.querySelector(\"#vl-carico\").textContent = A.nome + \" · SENZA ARMI · \" + A.gmax + \" G · spinta/peso \" + (A.Tab / (A.m * G)).toFixed(2); return; }")
patch("function istruzioniHtml() {",
      "function istruzioniHtml() {\n    if (italyArcade) return '<div class=\"vl-help\"><h4>Arcade · volo libero e sfide</h4><p>Volo libero: esplora senza cronometro, porte o punti. In modalità Porte a tempo: Attraversa le porte nell\\'ordine: la porta gialla è la prossima, ogni porta dà punti e +16 s. Il rombo giallo e la freccia ti indicano dove andare. Se il tempo finisce o ti schianti, la corsa termina. Comandi originali: frecce/WASD cloche · Q/E pedaliera · R/F manetta · V visuale · P/Esc pausa. Su mobile cloche e manetta originali.</p></div>';")

# --- visual-only F16 cockpit, after the existing camera update ------------------------------
patch("function aggiornaCamera(dt) {",
      "function aggiornaCamera(dt) { if (S && S.cineCam) syncArcadeF16();")
patch("function distruggiScena() {",
      "function distruggiScena() { renderer?.domElement?.classList.remove(\"centurion-arcade-natural\"); if (scene && window.CENTURION_COCKPIT) CENTURION_COCKPIT.disposeArcadeShell(scene);")
patch("if (!cameraSequenza(dt)) aggiornaCameraBase(dt); scossaCamera(dt);",
      "if (!cameraSequenza(dt)) aggiornaCameraBase(dt); scossaCamera(dt); syncArcadeF16();")
patch("hasInterior:!!(p.obj && CENTURION_COCKPIT.inspect(p.obj,S.cfg.aereo)?.hasInterior)",
      "hasInterior:arcadeF16View(italyArcade,S)||!!(p.obj && CENTURION_COCKPIT.inspect(p.obj,S.cfg.aereo)?.hasInterior)")
# Normal 3D render only; retain the existing separate thermal path.
patch("}else renderer.render(scene,camera);",
      "}else renderArcadeLandscape(renderer,scene,camera,italyArcade && !!italyScenario,S);")
# --- spawn, per-frame update, HUD, end screen -----------------------------------------------
patch("P.M = 0; P.agl = 0; P.qbar = 0;", "if (italyScenario) italyStart(P);\n    P.M = 0; P.agl = 0; P.qbar = 0;")
patch("creaGiocatore(); creaNemici(cfg.nemici || 0);", "creaGiocatore(); creaNemici(cfg.nemici || 0); arcadeBuild();")
patch("S.t += dtR;", "S.t += dtR; arcadeTick(dtR);")
patch("function disegnaHud() {", "function disegnaHud() { disegnaHudBase(); arcadeHud(); }\n  function disegnaHudBase() {")
patch("function fineMissione(titolo, motivo) {", "function fineMissione(titolo, motivo) {\n    if (S && italyArcade && !S.fine) return arcadeEnd(titolo, motivo);")
patch("messaggio(cfg.ora === \"notte\" ? \"NOTTE · NVG: tasto N\" : italyScenario ? \"VOLO LIBERO · ROMA\"",
      "messaggio(cfg.ora === \"notte\" ? \"NOTTE · NVG: tasto N\" : italyArcade ? (arcadeRace(cfg) ? \"VIA! ATTRAVERSA LE PORTE\" : \"VOLO LIBERO · ARCADE\") : italyScenario ? (cfg.partenza === \"mont\" ? \"VOLO LIBERO · MONTEBELLUNA\" : \"VOLO LIBERO · ROMA\")")

# Rotorcraft instructions must be chosen before the generic Italy and fighter help.
patch("function istruzioniHtml() {",
      '''function istruzioniHtml(aircraft) {
    if(AEREI[aircraft || S?.cfg?.aereo]?.rotorcraft) return '<div class="vl-help"><h4>ELICOTTERO · comandi di gioco</h4><p><b>Ciclico:</b> joystick a sinistra, avanti/indietro e laterale. <b>Collettivo:</b> cursore separato 0–100%, mantiene il valore al rilascio. <b>Pedaliera:</b> imbardata sinistra/destra, ritorna al centro. Su tastiera: WASD/frecce, Q/E, R/F; gamepad: stick, dorsali, grilletti. V: visuale; P/Esc: pausa. In Italia Arcade gli elicotteri volano in modalità libera non armata.</p></div>';''')
patch('<div>${istruzioniHtml()}</div></div>', '<div id="vl-istruzioni">${istruzioniHtml(p.aereo)}</div></div>')
patch('const carico = () => { const A = AEREI[p.aereo]||AEREI.F16;',
      '''const carico = () => { const A = AEREI[p.aereo]||AEREI.F16;
      const help=m.querySelector("#vl-istruzioni");if(help)help.innerHTML=istruzioniHtml(p.aereo);
      const touch=m.querySelector('[data-k="comandi"][data-v="touch"]');if(touch)touch.textContent=A.rotorcraft?"Ciclico touch":"Cloche touch";
      if(italyArcade){
        const race=m.querySelector('[data-k="arcadeMode"][data-v="race"]'),fly=m.querySelector('[data-k="arcadeMode"][data-v="fly"]');
        if(race)race.disabled=!!A.rotorcraft;
        if(A.rotorcraft&&p.arcadeMode==="race"){p.arcadeMode="fly";salvaPref(p);if(race)race.classList.remove("on");if(fly)fly.classList.add("on");}
        if(A.rotorcraft){m.querySelector("#vl-carico").textContent=A.nome+" · VOLO LIBERO NON ARMATO · ciclico, collettivo e pedaliera";return;}
      }''')
# Neutral daylight color balance, applied only to the 3D canvas, not HUD or menus.
index = root / "index.html"
html = index.read_text(encoding="utf-8")
style = """<style id="arcade-natural-style">
#volo.vl-arcade #vl-canvas.centurion-arcade-natural{filter:contrast(1.05) saturate(.94) brightness(1.04)}
</style>"""
if html.count("</head>") != 1 or 'id="arcade-natural-style"' in html:
    raise RuntimeError("Arcade natural grade: unexpected index.html")
index.write_text(html.replace("</head>", style + "</head>", 1), encoding="utf-8")
p.write_text(s, encoding="utf-8")
print("PASS: Italia Arcade free flight + optional gate race; original controls and cameras, scoped natural daylight grade")
