/* CENTURION 2 — COCKPIT HD (procedural, PBR, live instruments)
   Replaces, in the cockpit/helmet views of Free Flight, the low-detail interior
   embedded in the Sketchfab models (or its absence) with a detailed 3D cockpit:
   instrument panel, glare shield, HUD combiner, live MFDs/standby gauges driven by
   the flight state, UFC, caution lights, side consoles with switches and knobs,
   throttle and stick that move with the pilot inputs, canopy frame, knees.
   Geometry is generated in code: no external assets, mobile budget ~25k triangles.
   Disable at runtime with localStorage.centurion_cockpit_hd="0".
   Loaded after volo.js, cockpit.js and cockpit3d.js. */
window.CENTURION_COCKPIT_HD = (() => {
  "use strict";
  const C = window.CENTURION_COCKPIT;
  if (typeof THREE === "undefined" || !C) return null;
  let enabled = true;
  try { enabled = localStorage.getItem("centurion_cockpit_hd") !== "0"; } catch (e) {}

  // ---------- per-aircraft layouts (metres, eye at origin, -Z forward) ----------
  const US = { panel: 0x1d2024, console: 0x1c1f22, trim: 0x121315, label: "#e8e8e2" };
  const RU = { panel: 0x3c7a7e, console: 0x376f73, trim: 0x22474a, label: "#f2f2ea" };
  const EU = { panel: 0x202328, console: 0x1e2126, trim: 0x131416, label: "#e6e6e0" };
  const BASE = { kind: "fighter", dist: .74, top: -.17, width: .74, height: .33, mfd: 2, mfdSize: .155, stick: "center",
    frame: "windscreen", pal: US, ufc: true, analog: 3, hud: true };
  const P = {
    F16:  { stick: "side", frame: "bubble", top: -.21, dist: .72, mfd: 2, label: "F-16C" },
    F15:  { mfd: 3, label: "F-15E" },
    F2000:{ mfd: 3, pal: EU, label: "EF-2000" },
    F22:  { stick: "side", frame: "bubble", mfd: 3, mfdSize: .17, analog: 0, label: "F-22A" },
    SU35: { mfd: 2, mfdSize: .19, pal: RU, label: "SU-35S" },
    SU57: { mfd: 2, mfdSize: .21, pal: RU, analog: 1, label: "SU-57" },
    EA18: { mfd: 3, label: "EA-18G" },
    F14:  { mfd: 1, analog: 6, label: "F-14" },
    A10:  { mfd: 2, analog: 6, top: -.15, label: "A-10C" },
    C130J:{ kind: "heavy", mfd: 4, width: 1.6, dist: .85, top: -.2, stick: "yoke", hud: true, analog: 0, label: "C-130J" },
    A380: { kind: "heavy", mfd: 6, width: 1.7, dist: .9, top: -.22, stick: "sidestick", hud: false, analog: 0, label: "A380" },
    KC30: { kind: "heavy", mfd: 6, width: 1.6, dist: .9, top: -.22, stick: "sidestick", hud: false, analog: 0, label: "A330 MRTT" },
    E7:   { kind: "heavy", mfd: 5, width: 1.6, dist: .9, top: -.22, stick: "yoke", hud: true, analog: 0, label: "E-7" },
    UH60: { kind: "heli", mfd: 4, width: 1.5, dist: .8, top: -.26, stick: "cyclic", hud: false, analog: 2, frame: "heli", label: "UH-60M" }
  };
  const SKIP = /^(MQ9|GERAN2|UAV|QUAD)/i;
  const INTERIOR = /cockpit|instrument|panel|hud|seat|console|dashboard|mfd|stick|throttle|interior/i, CANOPY = /canopy|glass|windscreen|windshield|vetro|window/i, PILOT = /pilot|helmet|occupant|crew/i;
  const layout = t => (P[t] ? Object.assign({}, BASE, P[t], { pal: P[t].pal || BASE.pal }) : null);

  // ---------- shared textures / materials ----------
  const lin = c => new THREE.Color(c).convertSRGBToLinear();
  const srgb = t => { if (THREE.sRGBEncoding !== undefined) t.encoding = THREE.sRGBEncoding; return t; };
  function canvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
  let grime = null;
  function grimeTex() {
    if (grime) return grime;
    const c = canvas(256, 256), g = c.getContext("2d");
    g.fillStyle = "#b8b8b8"; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) { const v = 150 + Math.random() * 100 | 0; g.fillStyle = `rgba(${v},${v},${v},.35)`; g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 3, 1 + Math.random() * 3); }
    for (let i = 0; i < 40; i++) { g.strokeStyle = "rgba(255,255,255,.18)"; g.lineWidth = .6; g.beginPath(); const x = Math.random() * 256, y = Math.random() * 256; g.moveTo(x, y); g.lineTo(x + (Math.random() - .5) * 60, y + (Math.random() - .5) * 8); g.stroke(); }
    grime = new THREE.CanvasTexture(c); grime.wrapS = grime.wrapT = THREE.RepeatWrapping; grime.repeat.set(3, 3);
    return grime;
  }
  const mats = {};
  function mat(key, color, rough, metal, extra) {
    if (mats[key]) return mats[key];
    const m = new THREE.MeshStandardMaterial(Object.assign({ color: lin(color), roughness: rough, metalness: metal, roughnessMap: grimeTex(), envMapIntensity: .28 }, extra || {}));
    return (mats[key] = m);
  }
  function placard(lines, w, h, pal, cols) {
    const c = canvas(w, h), g = c.getContext("2d");
    g.fillStyle = "#" + new THREE.Color(pal.console).getHexString(); g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(0,0,0,.55)"; g.lineWidth = 3; g.strokeRect(2, 2, w - 4, h - 4);
    g.fillStyle = pal.label; g.font = "600 11px Arial, sans-serif"; g.textAlign = "center";
    const n = cols || 3;
    lines.forEach((t, i) => { const cx = (i % n + .5) * w / n, cy = (Math.floor(i / n) + .25) * (h / Math.ceil(lines.length / n)); g.fillText(t, cx, cy); });
    const t = srgb(new THREE.CanvasTexture(c)); return t;
  }
  function screws(group, pts) {
    const geo = new THREE.CylinderGeometry(.0028, .0028, .002, 8); geo.rotateX(Math.PI / 2);
    const im = new THREE.InstancedMesh(geo, mat("screw", 0x8a8d90, .45, .9), pts.length), o = new THREE.Object3D();
    pts.forEach((p, i) => { o.position.set(p[0], p[1], p[2]); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    group.add(im); return im;
  }

  // ---------- live displays ----------
  class Display {
    constructor(kind, px, accent) {
      this.kind = kind; this.c = canvas(px, px); this.g = this.c.getContext("2d"); this.accent = accent || "#6dff9e";
      this.tex = new THREE.CanvasTexture(this.c); if (THREE.sRGBEncoding !== undefined) this.tex.encoding = THREE.sRGBEncoding;
      this.t = 0;
    }
    draw(d) {
      const g = this.g, W = this.c.width, k = W / 256; g.setTransform(k, 0, 0, k, 0, 0);
      g.fillStyle = "#020805"; g.fillRect(0, 0, 256, 256);
      const A = this.accent; g.strokeStyle = A; g.fillStyle = A; g.lineWidth = 1.6; g.font = "bold 13px monospace"; g.textAlign = "center";
      const f = (v, n = 0) => (Number.isFinite(v) ? v.toFixed(n) : "--");
      if (this.kind === "pfd" || this.kind === "adi") {
        g.save(); g.beginPath(); g.rect(this.kind === "pfd" ? 44 : 0, 0, this.kind === "pfd" ? 168 : 256, 256); g.clip();
        g.translate(128, 128); g.rotate(-d.roll); const py = d.pitch * 180 / Math.PI * 3.2;
        g.fillStyle = "#1f5fb3"; g.fillRect(-300, -600 + py, 600, 600); g.fillStyle = "#7a4b22"; g.fillRect(-300, py, 600, 600);
        g.strokeStyle = "#fff"; g.fillStyle = "#fff"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-300, py); g.lineTo(300, py); g.stroke();
        for (let a = -60; a <= 60; a += 10) { if (!a) continue; const y = py - a * 3.2, w = a % 20 ? 18 : 34; g.beginPath(); g.moveTo(-w, y); g.lineTo(w, y); g.stroke(); g.font = "10px monospace"; g.fillText(Math.abs(a), w + 12, y + 3); }
        g.restore(); g.strokeStyle = "#ffd23a"; g.lineWidth = 3; g.beginPath(); g.moveTo(88, 128); g.lineTo(115, 128); g.lineTo(122, 136); g.moveTo(168, 128); g.lineTo(141, 128); g.lineTo(134, 136); g.stroke();
        if (this.kind === "pfd") {
          g.fillStyle = "#06100a"; g.fillRect(0, 0, 44, 256); g.fillRect(212, 0, 44, 256); g.fillStyle = A; g.strokeStyle = A; g.font = "bold 11px monospace";
          for (let i = -4; i <= 4; i++) { const v = Math.round(d.kt / 10) * 10 + i * 10, y = 128 - (v - d.kt) * 2.4; g.fillText(v, 22, y + 4); const a = Math.round(d.alt / 100) * 100 + i * 100, ya = 128 - (a - d.alt) * .24; g.fillText(a, 234, ya + 4); }
          g.fillStyle = "#000"; g.fillRect(2, 118, 40, 20); g.fillRect(214, 118, 40, 20); g.strokeRect(2, 118, 40, 20); g.strokeRect(214, 118, 40, 20);
          g.fillStyle = "#fff"; g.fillText(f(d.kt), 22, 132); g.fillText(f(d.alt), 234, 132);
          g.fillStyle = A; g.fillText("M " + f(d.mach, 2) + "  G " + f(d.nz, 1), 128, 248); g.fillText(f(d.hdg) + "°", 128, 16);
        }
      } else if (this.kind === "radar") {
        g.strokeStyle = "rgba(109,255,158,.35)"; for (let r = 1; r <= 4; r++) { g.beginPath(); g.arc(128, 236, r * 52, Math.PI * 1.17, Math.PI * 1.83); g.stroke(); }
        for (const a of [-60, -30, 0, 30, 60]) { const t = (a - 90) * Math.PI / 180; g.beginPath(); g.moveTo(128, 236); g.lineTo(128 + Math.cos(t) * 215, 236 + Math.sin(t) * 215); g.stroke(); }
        const s = Math.sin(this.t * 1.6) * 60 * Math.PI / 180 - Math.PI / 2; g.strokeStyle = A; g.lineWidth = 2.5; g.beginPath(); g.moveTo(128, 236); g.lineTo(128 + Math.cos(s) * 215, 236 + Math.sin(s) * 215); g.stroke();
        (d.contacts || []).forEach(c => { const x = 128 + c.x * 200, y = 236 - c.y * 200; if (y < 20 || y > 236 || x < 4 || x > 252) return; g.fillStyle = c.hostile ? "#ff5b4a" : A; g.fillRect(x - 4, y - 4, 8, 8); });
        g.fillStyle = A; g.textAlign = "left"; g.fillText("FCR  RWS", 8, 16); g.textAlign = "right"; g.fillText("40 NM", 248, 16); g.textAlign = "center"; g.fillText(f(d.hdg) + "°", 128, 250);
      } else if (this.kind === "hsd") {
        g.save(); g.translate(128, 132); g.rotate(-d.hdg * Math.PI / 180);
        g.beginPath(); g.arc(0, 0, 100, 0, Math.PI * 2); g.stroke();
        for (let a = 0; a < 360; a += 10) { const t = a * Math.PI / 180, l = a % 30 ? 6 : 12; g.beginPath(); g.moveTo(Math.sin(t) * 100, -Math.cos(t) * 100); g.lineTo(Math.sin(t) * (100 - l), -Math.cos(t) * (100 - l)); g.stroke();
          if (!(a % 30)) { g.save(); g.translate(Math.sin(t) * 80, -Math.cos(t) * 80); g.rotate(t); g.fillText(a === 0 ? "N" : a === 90 ? "E" : a === 180 ? "S" : a === 270 ? "W" : a / 10, 0, 4); g.restore(); } }
        g.restore(); g.fillStyle = "#fff"; g.beginPath(); g.moveTo(128, 120); g.lineTo(120, 142); g.lineTo(136, 142); g.closePath(); g.fill();
        g.fillStyle = A; g.textAlign = "left"; g.fillText("HSD", 8, 16); g.textAlign = "right"; g.fillText(f(d.hdg) + "°", 248, 16);
      } else if (this.kind === "eng") {
        const bars = [["RPM", d.thr * 100, 110], ["FTIT", 520 + d.thr * 380, 1000], ["NOZ", 100 - d.thr * 80, 100], ["FF", d.thr * 26000, 30000]];
        bars.forEach(([n, v, m], i) => { const x = 22 + i * 60; g.strokeRect(x, 40, 30, 160); g.fillStyle = v / m > .92 ? "#ffb23a" : A; g.fillRect(x + 2, 198 - 156 * Math.min(1, v / m), 26, 156 * Math.min(1, v / m)); g.fillStyle = A; g.fillText(n, x + 15, 30); g.fillText(f(v), x + 15, 218); });
        g.fillText("FUEL " + f(d.fuel) + " KG   GEAR " + (d.gear ? "DN" : "UP"), 128, 246);
      } else if (this.kind === "ded") {
        g.fillStyle = "#1a1200"; g.fillRect(0, 0, 256, 256); g.fillStyle = "#ffb43c"; g.textAlign = "left"; g.font = "bold 26px monospace";
        ["STPT  1  AUTO", "ALT " + f(d.alt).padStart(6) + "FT", "SPD " + f(d.kt).padStart(4) + "KT  M" + f(d.mach, 2), "HDG " + f(d.hdg).padStart(3) + "  G " + f(d.nz, 1), "FUEL " + f(d.fuel)].forEach((t, i) => g.fillText(t, 8, 46 + i * 46));
      }
      this.tex.needsUpdate = true;
    }
  }
  function gaugeTex(kind) {
    const c = canvas(256, 256), g = c.getContext("2d"), t = srgb(new THREE.CanvasTexture(c));
    t.__draw = d => {
      g.fillStyle = "#0b0b0b"; g.fillRect(0, 0, 256, 256); g.strokeStyle = "#ddd"; g.fillStyle = "#ddd"; g.lineWidth = 3; g.font = "bold 18px Arial"; g.textAlign = "center";
      const ticks = (n, from, to, lab) => { for (let i = 0; i <= n; i++) { const a = from + (to - from) * i / n; g.beginPath(); g.moveTo(128 + Math.cos(a) * 112, 128 + Math.sin(a) * 112); g.lineTo(128 + Math.cos(a) * (i % 2 ? 100 : 92), 128 + Math.sin(a) * (i % 2 ? 100 : 92)); g.stroke(); if (lab && !(i % 2)) g.fillText(lab(i), 128 + Math.cos(a) * 74, 134 + Math.sin(a) * 74); } };
      const needle = (a, len, w) => { g.save(); g.translate(128, 128); g.rotate(a); g.fillStyle = "#f2f2f2"; g.beginPath(); g.moveTo(-w, 10); g.lineTo(0, -len); g.lineTo(w, 10); g.closePath(); g.fill(); g.restore(); };
      if (kind === "asi") { ticks(16, -Math.PI * 1.25, Math.PI * .25, i => i * 50); g.fillText("KNOTS", 128, 178); needle(-Math.PI * .75 + Math.min(800, d.kt) / 800 * Math.PI * 1.5, 100, 5); }
      else if (kind === "alt") { ticks(20, -Math.PI / 2, Math.PI * 1.5, i => i / 2); g.fillText("ALT", 128, 92); g.font = "bold 22px monospace"; g.fillText(Math.round(d.alt).toString().padStart(5, "0"), 128, 178); needle(((d.alt % 1000) / 1000) * Math.PI * 2, 104, 4); }
      else if (kind === "vvi") { ticks(12, Math.PI * .75, Math.PI * 1.25 + Math.PI, i => Math.abs(i - 6)); g.fillText("VVI", 128, 178); needle(Math.max(-1, Math.min(1, (d.vs || 0) / 6000)) * Math.PI * .8 - Math.PI / 2, 98, 4); }
      else if (kind === "aoa") { g.fillText("AOA", 128, 178); ticks(10, -Math.PI * 1.2, Math.PI * .2, i => i * 4); needle(-Math.PI * .7 + Math.max(0, Math.min(40, d.aoa || 0)) / 40 * Math.PI * 1.4, 96, 4); }
      else if (kind === "fuel") { g.fillText("FUEL", 128, 178); ticks(10, -Math.PI * 1.2, Math.PI * .2, i => i); needle(-Math.PI * .7 + Math.min(1, (d.fuel || 0) / 8000) * Math.PI * 1.4, 96, 4); }
      else { g.save(); g.beginPath(); g.arc(128, 128, 110, 0, Math.PI * 2); g.clip(); g.translate(128, 128); g.rotate(-d.roll); const py = d.pitch * 180 / Math.PI * 2.6;
        g.fillStyle = "#e9e9e9"; g.fillRect(-200, -400 + py, 400, 400); g.fillStyle = "#1a1a1a"; g.fillRect(-200, py, 400, 400); g.restore(); g.strokeStyle = "#ffb000"; g.lineWidth = 5; g.beginPath(); g.moveTo(60, 128); g.lineTo(108, 128); g.moveTo(148, 128); g.lineTo(196, 128); g.stroke(); }
      g.strokeStyle = "#555"; g.lineWidth = 6; g.beginPath(); g.arc(128, 128, 122, 0, Math.PI * 2); g.stroke();
      t.needsUpdate = true;
    };
    return t;
  }

  // ---------- geometry builders ----------
  function roundedPanel(w, h, r, depth, mat_) {
    const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r * 2.2);
    s.quadraticCurveTo(x + w, y + h, x + w - r * 3, y + h); s.lineTo(x + r * 3, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r * 2.2); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: .006, bevelThickness: .006, bevelSegments: 2, curveSegments: 6 });
    g.translate(0, 0, -depth); return new THREE.Mesh(g, mat_);
  }
  function buttonsAround(group, size, depth, pal) {
    const n = 5, pts = [], step = size * .82 / n, geo = new THREE.BoxGeometry(size * .1, size * .07, .008);
    const im = new THREE.InstancedMesh(geo, mat("osb" + pal.trim, pal.trim, .55, .1), n * 4), o = new THREE.Object3D(); let k = 0;
    for (let i = 0; i < n; i++) { const c = -size * .41 + step * (i + .5), e = size / 2 + size * .065;
      for (const [x, y, r] of [[c, e, 0], [c, -e, 0], [-e, c, Math.PI / 2], [e, c, Math.PI / 2]]) { o.position.set(x, y, depth); o.rotation.set(0, 0, r); o.updateMatrix(); im.setMatrixAt(k++, o.matrix); } }
    group.add(im);
  }
  function mfd(kind, size, pal, accent) {
    const grp = new THREE.Group(), bez = size * 1.32;
    const b = roundedPanel(bez, bez, .012, .028, mat("bezel" + pal.trim, pal.trim, .7, .15)); grp.add(b);
    const disp = new Display(kind, 256, accent);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: disp.tex, emissiveIntensity: 1.25, roughness: .18, metalness: 0 }));
    scr.position.z = .0075; grp.add(scr);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ color: 0x223322, transparent: true, opacity: .06, roughness: .08, metalness: .1, envMapIntensity: .2 }));
    glass.position.z = .009; grp.add(glass);
    buttonsAround(grp, bez, .012, pal);
    return { grp, disp };
  }
  function gauge(kind, r, pal) {
    const grp = new THREE.Group();
    const bez = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.18, r * 1.24, .02, 32), mat("gbez" + pal.trim, pal.trim, .6, .3)); bez.rotation.x = Math.PI / 2; grp.add(bez);
    const t = gaugeTex(kind);
    const face = new THREE.Mesh(new THREE.CircleGeometry(r, 32), new THREE.MeshStandardMaterial({ map: t, emissive: 0x332200, emissiveIntensity: .25, roughness: .4 }));
    face.position.z = .0105; grp.add(face);
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(r * .16, r * .16, .016, 16), mat("knob", 0x161616, .5, .2)); knob.rotation.x = Math.PI / 2; knob.position.set(-r * .95, -r * .95, .012); grp.add(knob);
    return { grp, tex: t };
  }
  function lights(group, cols, rows, w, h, z) {
    const geo = new THREE.BoxGeometry(w / cols * .84, h / rows * .72, .006), out = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const on = Math.random() < .12, m = new THREE.MeshStandardMaterial({ color: 0x241a08, emissive: on ? (Math.random() < .3 ? 0xff2a1a : 0xffa21a) : 0x1a1308, emissiveIntensity: on ? 1.4 : .15, roughness: .3 });
      const b = new THREE.Mesh(geo, m); b.position.set(-w / 2 + (c + .5) * w / cols, h / 2 - (r + .5) * h / rows, z); group.add(b); out.push(b);
    }
    return out;
  }
  function console_(side, L, pal) {
    const grp = new THREE.Group(), x = side * (L.kind === "fighter" ? .34 : .62);
    const len = .62, top = new THREE.Mesh(new THREE.BoxGeometry(.2, .03, len), mat("con" + pal.console, pal.console, .82, .12));
    top.position.set(x, -.47, -.28); top.rotation.z = -side * .14; grp.add(top);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(.03, .26, len), mat("trim" + pal.trim, pal.trim, .9, .05)); wall.position.set(x - side * .1, -.6, -.28); grp.add(wall);
    const labels = side < 0 ? ["COMM", "AUDIO", "ECM", "FUEL", "AUX", "EXT LT", "MASTER", "ARM", "ANTI-ICE"] : ["ECS", "OXY", "HMCS", "AVIONICS", "SNSR", "LIGHTS", "INS", "DTE", "TEMP"];
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(.18, len * .92), new THREE.MeshStandardMaterial({ map: placard(labels, 256, 512, pal, 1), roughness: .75, metalness: .1, roughnessMap: grimeTex() }));
    pl.rotation.x = -Math.PI / 2; pl.rotation.y = -side * .14; pl.position.set(x, -.452, -.28); grp.add(pl);
    // knobs and toggles
    const kGeo = new THREE.CylinderGeometry(.0065, .008, .014, 14), tGeo = new THREE.CylinderGeometry(.0016, .0016, .017, 6), bGeo = new THREE.CylinderGeometry(.006, .006, .004, 10);
    const kIm = new THREE.InstancedMesh(kGeo, mat("knob", 0x161616, .5, .2), 18), tIm = new THREE.InstancedMesh(tGeo, mat("chrome", 0xcfd3d6, .22, 1), 24), bIm = new THREE.InstancedMesh(bGeo, mat("screw", 0x8a8d90, .45, .9), 24);
    const o = new THREE.Object3D(); let ki = 0, ti = 0;
    for (let i = 0; i < 9; i++) { const z = -.56 + i * .066, y = -.445 - side * 0 ;
      for (let j = 0; j < 2; j++) { const xx = x - .05 + j * .1; o.position.set(xx, y + .006 - side * (xx - x) * .14, z); o.rotation.set(0, 0, -side * .14); o.updateMatrix(); kIm.setMatrixAt(ki++, o.matrix); }
      for (let j = 0; j < 3 && ti < 24; j++) { const xx = x - .035 + j * .035; o.position.set(xx, y + .002 - side * (xx - x) * .14, z + .022); o.rotation.set((Math.random() < .5 ? .35 : -.35), 0, -side * .14); o.updateMatrix(); tIm.setMatrixAt(ti, o.matrix);
        o.position.y -= .009; o.rotation.set(0, 0, -side * .14); o.updateMatrix(); bIm.setMatrixAt(ti, o.matrix); ti++; } }
    kIm.count = ki; grp.add(kIm, tIm, bIm);
    return grp;
  }
  function throttle(L, pal) {
    const grp = new THREE.Group(), pivot = new THREE.Group(); const x = L.kind === "fighter" ? -.34 : 0, z = L.kind === "fighter" ? -.25 : -.42;
    grp.position.set(x, L.kind === "fighter" ? -.44 : -.42, z);
    const slot = new THREE.Mesh(new THREE.BoxGeometry(.07, .02, .2), mat("trim" + pal.trim, pal.trim, .9, .05)); grp.add(slot);
    pivot.position.set(0, 0, .06); grp.add(pivot);
    const n = L.kind === "fighter" ? 1 : L.kind === "heli" ? 2 : 4;
    for (let i = 0; i < n; i++) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(.018, .13, .018), mat("chrome", 0xcfd3d6, .22, 1)); arm.position.set((i - (n - 1) / 2) * .03, .065, 0); pivot.add(arm);
      const grip = new THREE.Mesh(L.kind === "fighter" ? new THREE.BoxGeometry(.05, .06, .09) : new THREE.CylinderGeometry(.012, .012, .03, 10), mat("grip", 0x121314, .62, .05));
      if (L.kind !== "fighter") grip.rotation.z = Math.PI / 2;
      grip.position.set((i - (n - 1) / 2) * .03 + (L.kind === "fighter" ? .012 : 0), .14, 0); pivot.add(grip);
    }
    if (L.kind === "fighter") { const hat = new THREE.Mesh(new THREE.CylinderGeometry(.006, .006, .01, 8), mat("knob", 0x161616, .5, .2)); hat.position.set(.03, .16, -.02); hat.rotation.z = Math.PI / 2; pivot.add(hat); }
    return { grp, pivot };
  }
  function stick(L, pal) {
    const grp = new THREE.Group(), pivot = new THREE.Group();
    if (L.stick === "side" || L.stick === "sidestick") {
      const x = L.kind === "fighter" ? .34 : -.6; grp.position.set(x, -.43, -.2);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(.1, .03, .24), mat("grip", 0x121314, .62, .05)); arm.position.set(0, -.015, .1); grp.add(arm);
    } else if (L.stick === "yoke") { grp.position.set(-.25, -.42, -.45);
    } else grp.position.set(0, -.8, -.44);
    grp.add(pivot);
    if (L.stick === "yoke") {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(.018, .022, .22, 12), mat("trim" + pal.trim, pal.trim, .7, .2)); col.position.y = -.08; pivot.add(col);
      const hw = new THREE.Mesh(new THREE.TorusGeometry(.11, .014, 10, 28, Math.PI * 1.1), mat("grip", 0x121314, .62, .05)); hw.rotation.z = Math.PI * 1.45; hw.position.y = .06; pivot.add(hw);
      return { grp, pivot };
    }
    const shaftLen = L.stick === "center" || L.stick === "cyclic" ? .27 : .02;
    if (shaftLen > .05) { const boot = new THREE.Mesh(new THREE.ConeGeometry(.06, .08, 16, 1, true), mat("boot", 0x1b1b1b, .95, 0)); boot.position.y = .04; grp.add(boot);
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(.012, .014, shaftLen, 12), mat("chrome", 0xcfd3d6, .22, 1)); sh.position.y = shaftLen / 2; pivot.add(sh); }
    const gr = new THREE.Mesh(new THREE.CylinderGeometry(.022, .026, .12, 16), mat("grip", 0x121314, .62, .05)); gr.position.y = shaftLen + .06; gr.rotation.x = -.18; pivot.add(gr);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(.024, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat("grip", 0x121314, .62, .05)); cap.position.y = shaftLen + .12; cap.rotation.x = -.18; pivot.add(cap);
    const trig = new THREE.Mesh(new THREE.BoxGeometry(.008, .03, .012), mat("chrome", 0xcfd3d6, .22, 1)); trig.position.set(0, shaftLen + .07, -.03); pivot.add(trig);
    const pickle = new THREE.Mesh(new THREE.CylinderGeometry(.007, .007, .008, 10), new THREE.MeshStandardMaterial({ color: 0x990000, roughness: .4 })); pickle.position.set(.012, shaftLen + .125, .005); pickle.rotation.z = .4; pivot.add(pickle);
    return { grp, pivot };
  }
  function canopyFrame(L, pal) {
    const grp = new THREE.Group(), m = mat("frame" + pal.trim, L.frame === "heli" ? 0x2b2e33 : pal.trim, .55, .4);
    const tube = (pts, r) => { const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))); return new THREE.Mesh(new THREE.TubeGeometry(c, 40, r, 8, false), m); };
    if (L.frame === "bubble") {
      grp.add(tube([[-.42, -.36, .18], [-.4, .12, .2], [0, .42, .22], [.4, .12, .2], [.42, -.36, .18]], .022)); // canopy bow behind the pilot (F-16)
      [[-.44, -.38, -.7], [.44, -.38, -.7]].forEach(([x, y, z]) => grp.add(tube([[x, y, z], [x * .98, y + .02, .2]], .012))); // sill rails
      const mir = new THREE.Mesh(new THREE.BoxGeometry(.09, .035, .008), mat("mirror", 0xdfe6ea, .04, 1)); mir.position.set(0, .4, .17); mir.rotation.x = .3; grp.add(mir);
    } else if (L.frame === "heli") {
      grp.add(tube([[0, -.3, -.95], [0, .2, -.9], [0, .55, -.5]], .03));
      grp.add(tube([[-.75, -.35, -.75], [-.7, .25, -.7], [-.4, .6, -.4]], .035), tube([[.75, -.35, -.75], [.7, .25, -.7], [.4, .6, -.4]], .035));
      grp.add(tube([[-.4, .6, -.4], [0, .66, -.35], [.4, .6, -.4]], .03));
    } else {
      const wide = L.kind === "heavy" ? 2.2 : 1;
      const z0 = -L.dist - .1, yb = L.top + .05;
      grp.add(tube([[-.2 * wide, yb, z0], [-.25 * wide, .16, -.5], [-.3 * wide, .34, -.12]], .0095), tube([[.2 * wide, yb, z0], [.25 * wide, .16, -.5], [.3 * wide, .34, -.12]], .0095));
      grp.add(tube([[-.3 * wide, .34, -.12], [0, .42, -.08], [.3 * wide, .34, -.12]], .014));
      if (L.kind === "heavy") grp.add(tube([[0, yb, z0], [0, .3, -.6]], .02));
      [[-.43, -.38, -.75], [.43, -.38, -.75]].forEach(([x, y, z]) => grp.add(tube([[x * (L.kind === "fighter" ? 1 : 1.6), y, z], [x * (L.kind === "fighter" ? 1 : 1.6), y + .02, .2]], .012)));
    }
    return grp;
  }
  function knees(pal) {
    const grp = new THREE.Group(), suit = mat("suit", 0x55593f, .92, 0);
    [-.11, .11].forEach(x => { const th = new THREE.Mesh(new THREE.CapsuleGeometry ? new THREE.CapsuleGeometry(.075, .32, 6, 12) : new THREE.CylinderGeometry(.075, .075, .4, 12), suit);
      th.rotation.x = Math.PI / 2 - .25; th.position.set(x, -.58, -.18); grp.add(th);
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(.06, .05, .4, 12), suit); sh.position.set(x, -.8, -.42); sh.rotation.x = .35; grp.add(sh); });
    const kb = new THREE.Mesh(new THREE.BoxGeometry(.13, .006, .19), new THREE.MeshStandardMaterial({ map: placard(["KNEEBOARD", "BINGO 2.0", "JOKER 3.0", "TACAN 94X", "PUSH 12:40", "LAND 34R"], 256, 384, { console: 0xd8d4c4, label: "#222" }, 1), roughness: .9 }));
    kb.position.set(.11, -.5, -.36); kb.rotation.x = -.25; grp.add(kb);
    return grp;
  }
  function hudUnit(L, pal) {
    const grp = new THREE.Group(); grp.position.set(0, L.top - .005, -L.dist + .07);
    const base = new THREE.Mesh(new THREE.BoxGeometry(.13, .03, .1), mat("glare", 0x09090a, 1, 0)); base.position.y = .0; grp.add(base);
    const glassM = new THREE.MeshStandardMaterial({ color: 0xbff5dc, transparent: true, opacity: .07, roughness: .05, metalness: .05, envMapIntensity: .15, side: THREE.DoubleSide, depthWrite: false });
    [0, .025].forEach((dz, i) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(.15, .15), glassM); p.position.set(0, .085, .0 + dz); p.rotation.x = -.42; grp.add(p); });
    const fr = new THREE.Mesh(new THREE.TorusGeometry(.085, .004, 6, 4), mat("chrome", 0xcfd3d6, .22, 1)); fr.position.set(0, .085, .0); fr.rotation.set(-.42, 0, Math.PI / 4); fr.scale.set(1, .95, 1); grp.add(fr);
    return grp;
  }

  // ---------- assemble ----------
  function build(type) {
    const L = layout(type); if (!L) return null;
    const pal = L.pal, root = new THREE.Group(); root.name = "COCKPIT_HD_" + type; root.userData.layout = L;
    const displays = [], gauges = [], accent = pal === RU ? "#8ff7ff" : "#6dff9e";
    // main panel, tilted back toward the pilot
    const panel = new THREE.Group(); panel.position.set(0, L.top - L.height / 2, -L.dist); panel.rotation.x = -.26; root.add(panel);
    const pm = roundedPanel(L.width, L.height, .03, .05, mat("panel" + pal.panel, pal.panel, .78, .15)); panel.add(pm);
    // glare shield (anti-reflective hood)
    const gs = new THREE.Mesh(new THREE.CylinderGeometry(.11, .11, L.width * 1.0, 24, 1, false, 0, Math.PI), mat("glare", 0x09090a, 1, 0));
    gs.rotation.z = Math.PI / 2; gs.scale.set(.32, 1, 1); gs.position.set(0, L.top - .012, -L.dist - .02); root.add(gs);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(L.width * 1.02, .014, .03), mat("glare", 0x0c0c0d, .98, 0)); lip.position.set(0, L.top - .01, -L.dist + .085); root.add(lip);
    // MFDs
    const kinds = ["pfd", "radar", "hsd", "eng", "pfd", "hsd"], n = L.mfd, s = L.mfdSize * (L.kind === "fighter" ? 1 : .95);
    const gap = Math.min((L.width - .06) / n, s * 1.5);
    for (let i = 0; i < n; i++) {
      const kind = L.kind === "fighter" ? (n === 1 ? "radar" : n === 2 ? ["radar", "hsd"][i] : ["radar", "pfd", "hsd"][i]) : kinds[i];
      const m = mfd(kind, s, pal, accent); const x = (i - (n - 1) / 2) * gap; m.grp.position.set(x, n === 3 && i === 1 && L.kind === "fighter" ? -.035 : -.015, .009); panel.add(m.grp); displays.push(m.disp);
    }
    // UFC / ICP with data entry display
    if (L.ufc && L.kind === "fighter") {
      const u = new THREE.Group(); u.position.set(0, L.height / 2 - .055, .02); panel.add(u);
      const ub = roundedPanel(.17, .08, .008, .02, mat("bezel" + pal.trim, pal.trim, .7, .15)); u.add(ub);
      const ded = new Display("ded", 256); displays.push(ded);
      const dm = new THREE.Mesh(new THREE.PlaneGeometry(.09, .035), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffffff, emissiveMap: ded.tex, emissiveIntensity: 1.1 })); dm.position.set(.03, .012, .008); u.add(dm);
      const kg = new THREE.BoxGeometry(.012, .01, .008), ki = new THREE.InstancedMesh(kg, mat("key", 0xc9c7bd, .55, .05), 12), o = new THREE.Object3D();
      for (let i = 0; i < 12; i++) { o.position.set(-.07 + (i % 3) * .016, .022 - Math.floor(i / 3) * .014, .008); o.updateMatrix(); ki.setMatrixAt(i, o.matrix); } u.add(ki);
      if (n >= 2 && L.mfd === 2) u.position.y = L.height / 2 - .05;
    }
    // standby / analog gauges
    const gk = ["adi", "asi", "alt", "vvi", "aoa", "fuel"];
    for (let i = 0; i < L.analog; i++) {
      const g = gauge(gk[i], .036, pal); const row = L.analog > 3 ? Math.floor(i / 3) : 0, col = L.analog > 3 ? i % 3 : i;
      g.grp.position.set(L.width / 2 - .06 - col * .09 * (L.mfd >= 3 ? .9 : 1) - (L.mfd >= 3 ? 0 : 0), -L.height / 2 + .055 + row * .09, .01);
      if (L.mfd === 1) g.grp.position.x = (col - 1) * .1 + (L.analog > 3 ? (row ? .2 : -.2) : .22), g.grp.position.y = -L.height / 2 + .06 + (L.analog > 3 ? 0 : 0);
      panel.add(g.grp); gauges.push(g.tex);
    }
    // caution / warning panel and master caution
    const lp = new THREE.Group(); lp.position.set(-L.width / 2 + .07, -L.height / 2 + .06, .012); panel.add(lp);
    lights(lp, 3, 4, .09, .08, 0);
    const mc = new THREE.Mesh(new THREE.BoxGeometry(.03, .022, .012), new THREE.MeshStandardMaterial({ color: 0x331d00, emissive: 0xffa200, emissiveIntensity: .25 })); mc.position.set(-L.width / 2 + .05, L.height / 2 - .04, .015); panel.add(mc);
    // screws on the panel frame
    const sp = []; for (let i = 0; i < 10; i++) { const x = -L.width / 2 + .02 + i * (L.width - .04) / 9; sp.push([x, L.height / 2 - .012, .012], [x, -L.height / 2 + .012, .012]); } screws(panel, sp);
    // centre pedestal for heavies/heli
    if (L.kind !== "fighter") { const ped = new THREE.Mesh(new THREE.BoxGeometry(.34, .14, .55), mat("con" + pal.console, pal.console, .82, .12)); ped.position.set(0, -.5, -.38); root.add(ped);
      const pd = mfd("eng", .12, pal, accent); pd.grp.position.set(0, -.425, -.48); pd.grp.rotation.x = -1.1; root.add(pd.grp); displays.push(pd.disp); }
    // HUD
    if (L.hud) root.add(hudUnit(L, pal));
    // consoles, throttle, stick, frame, knees
    root.add(console_(-1, L, pal), console_(1, L, pal));
    const th = throttle(L, pal); root.add(th.grp);
    const st = stick(L, pal); root.add(st.grp);
    root.add(canopyFrame(L, pal));
    if (L.kind === "fighter") root.add(knees(pal));
    // footwell
    const fw = new THREE.Mesh(new THREE.BoxGeometry(L.kind === "fighter" ? .5 : 1.2, .02, .7), mat("trim" + pal.trim, pal.trim, .9, .05)); fw.position.set(0, -1.02, -.55); root.add(fw);
    // cockpit tub: knee panel under the dash, inner side walls and floor, so the world never shows through the gaps
    const tubM = mat("tub" + pal.trim, pal.trim, .95, .02), tw = L.kind === "fighter" ? .5 : 1.25;
    const knee = new THREE.Mesh(new THREE.PlaneGeometry(tw, .55), tubM); knee.position.set(0, L.top - L.height - .26, -L.dist + .02); root.add(knee);
    [-1, 1].forEach(s => { const w = new THREE.Mesh(new THREE.PlaneGeometry(1.2, .7), tubM); w.rotation.y = -s * Math.PI / 2; w.position.set(s * tw / 2, -.8, -.35); root.add(w); });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(tw, 1.3), tubM); floor.rotation.x = -Math.PI / 2; floor.position.set(0, -1.05, -.35); root.add(floor);
    tubM.side = THREE.DoubleSide;
    // soft interior fill so the panel never renders pitch black
    const fill = new THREE.PointLight(0xfff3e0, .35, 1.6, 2); fill.position.set(0, .25, .1); root.add(fill);
    root.userData.parts = { displays, gauges, throttle: th.pivot, stick: st.pivot, stickKind: L.stick, fill, mc };
    root.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.raycast = () => {}; } });
    return root;
  }

  // ---------- runtime ----------
  const cache = {}; let active = null, activeType = null, hookedScene = null, last = 0, step = 0, data = {};
  const qFlip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
  const _v = new THREE.Vector3(), _u = new THREE.Vector3(), _r = new THREE.Vector3();
  function state() { const V = typeof VOLO !== "undefined" ? VOLO : window.VOLO; return V && V.attivo ? { V, S: V.stato, scene: V._int.scene, camera: V._int.camera } : null; }
  function want(st) {
    if (!enabled || !st || !st.S || !st.S.pl) return false;
    const S = st.S, t = S.cfg && S.cfg.aereo;
    return (S.cam === "cockpit" || S.cam === "helmet") && S.pl.vivo && !(S.pl.A && S.pl.A.drone) && !SKIP.test(t || "") && !!layout(t) && !S.thermalMode;
  }
  function attitude(Q) {
    _v.set(0, 0, 1).applyQuaternion(Q); _u.set(0, 1, 0).applyQuaternion(Q); _r.set(-1, 0, 0).applyQuaternion(Q);
    return { pitch: Math.asin(Math.max(-1, Math.min(1, _v.y))), roll: Math.atan2(-_r.y, _u.y) };
  }
  // The cockpit is drawn in its own pass after the world (depth cleared), like the weapon view of
  // first-person games: exterior airframe surfaces close to the eye can never cut through it.
  const hdScene = new THREE.Scene(); hdScene.matrixWorldAutoUpdate !== undefined && (hdScene.matrixWorldAutoUpdate = true);
  const sun = new THREE.DirectionalLight(0xffffff, 1), sky = new THREE.HemisphereLight(0xbfd6ff, 0x3a3328, .6);
  hdScene.add(sun, sun.target, sky);
  function copyLights(scene) {
    let d = null, h = null, a = 0; scene.traverse(o => { if (o.isDirectionalLight && !d && o.visible) d = o; else if (o.isHemisphereLight && !h) h = o; else if (o.isAmbientLight) a += o.intensity; });
    if (d) { sun.color.copy(d.color); sun.intensity = d.intensity * .9; d.updateMatrixWorld(); sun.position.setFromMatrixPosition(d.matrixWorld).sub(new THREE.Vector3().setFromMatrixPosition(d.target.matrixWorld)).normalize().multiplyScalar(50); sun.target.position.set(0, 0, 0); }
    if (h) { sky.color.copy(h.color); sky.groundColor.copy(h.groundColor); sky.intensity = h.intensity * .75 + a * .5; } else sky.intensity = .35 + a * .6;
    hdScene.environment = scene.environment || null;
  }
  function frame() {
    const st = state(); const on = want(st);
    if (!on) { if (active) active.visible = false; return; }
    const S = st.S, t = S.cfg.aereo, renderer = st.V._int.renderer, camera = st.camera;
    if (!renderer || !camera) return;
    if (activeType !== t) { if (active) active.visible = false; active = cache[t] || (cache[t] = build(t)); activeType = t; if (active && active.parent !== hdScene) hdScene.add(active); }
    if (!active) return;
    if (active.parent !== hdScene) hdScene.add(active);
    active.visible = true;
    const P = S.pl;
    let eye = null; try { eye = P.obj ? C.cameraEye(P.obj, t) : null; } catch (e) {}
    // world-space pose, then re-centred on the camera to keep float precision at large coordinates
    const camPos = camera.position.clone();
    active.position.copy(eye || camPos).sub(camPos); active.quaternion.copy(P.Q).multiply(qFlip);
    const parts = active.userData.parts, inp = S.in || {};
    parts.stick.rotation.set((inp.sy || 0) * .22, 0, -(inp.sx || 0) * .22);
    parts.throttle.rotation.x = -(S.thr || 0) * .9 + .35;
    const night = S.cfg.ora === "notte"; parts.fill.intensity = night ? .18 : .35;
    const now = performance.now();
    if (now - last > 100) {
      last = now; const a = attitude(P.Q); copyLights(st.scene);
      Object.assign(data, { kt: P.V * 1.94384, alt: P.pos.y * 3.28084, mach: P.M, nz: P.nz, fuel: P.fuel, gear: !!P.carrello, thr: S.thr || 0, pitch: a.pitch, roll: a.roll,
        vs: P.vel ? P.vel.y * 196.85 : 0, aoa: P.alfa != null ? P.alfa * 57.3 : (P.aoa || 0) * 57.3 });
      _v.set(0, 0, 1).applyQuaternion(P.Q); data.hdg = (Math.atan2(_v.x, -_v.z) * 57.2958 + 360) % 360;
      data.contacts = []; try { (S.nemici || S.ai || []).slice(0, 8).forEach(e => { if (!e || !e.pos) return; const dx = e.pos.x - P.pos.x, dz = e.pos.z - P.pos.z, d = Math.hypot(dx, dz) / 74000, b = Math.atan2(dx, -dz) - data.hdg / 57.2958; data.contacts.push({ x: Math.sin(b) * d, y: Math.cos(b) * d, hostile: true }); }); } catch (e) {}
      const all = parts.displays.concat(parts.gauges.map(g => ({ draw: g.__draw })));
      parts.displays.forEach(d => d.t = now / 1000);
      if (step < 2) all.forEach(x => x.draw(data)); else all[step % all.length].draw(data);
      step++;
      parts.mc.material.emissiveIntensity = data.nz > 7.5 || data.fuel < 600 ? 1.6 : .25;
    }
    // overlay pass with a camera at the origin (same orientation and projection)
    hdCam.fov = camera.fov; hdCam.aspect = camera.aspect; hdCam.near = .03; hdCam.far = 20; hdCam.quaternion.copy(camera.quaternion); hdCam.position.set(0, 0, 0); hdCam.updateProjectionMatrix(); hdCam.updateMatrixWorld(true);
    const ac = renderer.autoClear; renderer.autoClear = false; renderer.clearDepth(); renderer.render(hdScene, hdCam); renderer.autoClear = ac;
  }
  const hdCam = new THREE.PerspectiveCamera(60, 1, .03, 20);
  function hook() {}
  // ---------- pilot eye: computed from the model in its rest pose (the site's value can fall outside the airframe) ----------
  const EYE_FIX = { F22: [0, .24, .35], EA18: [0, .16, .1] }; // fine trim per model, metres (x, y, z) added to the computed eye
  const eyeCache = new WeakMap();
  function restBounds(root) {
    const mdl = root.userData.mdl, q = root.quaternion.clone(), p = root.position.clone(), s = root.scale.clone();
    root.quaternion.identity(); root.position.set(0, 0, 0); root.scale.set(1, 1, 1); root.updateMatrixWorld(true);
    const all = new THREE.Box3().setFromObject(mdl), inner = new THREE.Box3();
    mdl.traverse(o => { if (o.isMesh && INTERIOR.test((o.name || "") + " " + (o.parent && o.parent.name || "")) && !CANOPY.test(o.name || "")) inner.expandByObject(o); });
    root.quaternion.copy(q); root.position.copy(p); root.scale.copy(s); root.updateMatrixWorld(true);
    return { all, inner };
  }
  function topAt(root, z, all) {
    const mdl = root.userData.mdl, q = root.quaternion.clone(), p = root.position.clone(), s = root.scale.clone();
    root.quaternion.identity(); root.position.set(0, 0, 0); root.scale.set(1, 1, 1); root.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(0, all.max.y + 1, z), new THREE.Vector3(0, -1, 0), 0, all.max.y - all.min.y + 2);
    const meshes = []; mdl.traverse(o => { if (o.isMesh && !PILOT.test(o.name || "")) meshes.push(o); });
    let y = null; try { const h = ray.intersectObjects(meshes, false).filter(h => Math.abs(h.point.x) < .3); if (h.length) y = h[0].point.y; } catch (e) {}
    root.quaternion.copy(q); root.position.copy(p); root.scale.copy(s); root.updateMatrixWorld(true);
    return y;
  }
  function eyeFor(root, type) {
    const mdl = root && root.userData && root.userData.mdl; if (!mdl) return null;
    let e = eyeCache.get(mdl); if (e) return e;
    const L = layout(type), { all, inner } = restBounds(root), len = all.max.z - all.min.z;
    e = new THREE.Vector3(0, 0, 0);
    if (!inner.isEmpty() && inner.max.z - inner.min.z < len * .45) {
      // seat reference: rear 40% of the modelled tub, eye ~0.72 m above its floor, never above the canopy line
      e.z = inner.min.z + (inner.max.z - inner.min.z) * .4; e.y = Math.min(inner.min.y + .72 + (L && L.kind === "fighter" ? .2 : .3), all.max.y - .15);
      const top = L && L.kind === "fighter" ? topAt(root, e.z, all) : null;
      if (top !== null) e.y = Math.min(Math.max(e.y, top - .3), top - .18);   // head clear of the coaming, below the canopy
    } else {
      // no usable interior: fixed fraction of the airframe length (fighters ~74% from the tail, transports ~93%)
      const k = L && L.kind === "fighter" ? .74 : L && L.kind === "heli" ? .82 : .93;
      e.z = all.min.z + len * k; e.y = all.min.y + (all.max.y - all.min.y) * (L && L.kind === "heavy" ? .55 : .52);
      const top = topAt(root, e.z, all);
      if (top !== null && L && L.kind === "fighter") e.y = top - .24;      // eye ~24 cm below the canopy apex
      else if (top !== null) e.y = Math.min(e.y, top - .55);              // flight deck: below the roof
    }
    const fx = EYE_FIX[type]; if (fx) e.add(new THREE.Vector3(...fx));
    eyeCache.set(mdl, e); return e;
  }
  const origEye = C.cameraEye;
  C.cameraEye = function (root, type) {
    if (enabled && layout(type) && !SKIP.test(type || "")) { try { const e = eyeFor(root, type); if (e) { root.updateMatrixWorld(true); return root.localToWorld(e.clone()); } } catch (err) {} }
    return origEye.call(C, root, type);
  };
  // hide the low-detail model interior while the HD cockpit is shown; report an interior so the 2D overlay stays off
  const origSetView = C.setView;
  C.setView = function (root, type, inside) {
    const d = origSetView.call(C, root, type, inside);
    const st = state();
    if (inside && enabled && layout(type) && !SKIP.test(type) && !(st && st.S && st.S.pl && st.S.pl.A && st.S.pl.A.drone)) {
      if (d && d.model) d.model.traverse(o => { if (!o.isMesh) return; const nm = (o.name || "") + " " + (o.parent && o.parent.name || "");
        // exterior airframe stays visible (nose, wings, tails seen from the seat); the coarse interior, canopy glass and pilot are replaced
        o.visible = !(INTERIOR.test(nm) || CANOPY.test(nm) || PILOT.test(nm)); });
      C.__hasInterior = true;
      return Object.assign({}, d || {}, { hasInterior: true, hd: true });
    }
    return d;
  };
  const origDraw = C.draw;
  C.draw = function (mode, aircraft, d) {
    try { frame(); } catch (e) { console.warn("COCKPIT_HD", e); }
    if ((mode === "cockpit" || mode === "helmet") && enabled && layout(aircraft) && !SKIP.test(aircraft || "")) return origDraw.call(C, "chase", aircraft, d);
    return origDraw.call(C, mode, aircraft, d);
  };
  return { build, layouts: P, get enabled() { return enabled; }, set enabled(v) { enabled = !!v; try { localStorage.setItem("centurion_cockpit_hd", v ? "1" : "0"); } catch (e) {} },
    get active() { return active && active.visible ? activeType : null; }, eyeFor,
    debugEye(root, type) { const { all, inner } = restBounds(root); const r = v => +v.toFixed(2); const len = all.max.z - all.min.z; const zs = [.1, .3, .5, .6, .7, .74, .8, .9].map(k => [k, topAt(root, all.min.z + len * k, all)]);
      return { all: [all.min.toArray().map(r), all.max.toArray().map(r)], inner: inner.isEmpty() ? null : [inner.min.toArray().map(r), inner.max.toArray().map(r)], topProfile: zs.map(([k, y]) => [k, y === null ? null : r(y)]) }; },
    stats() { const r = {}; for (const t in P) { const g = build(t); let tris = 0, meshes = 0; g.traverse(o => { if (o.isMesh) { meshes++; const n = o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3; tris += n * (o.isInstancedMesh ? o.count : 1); } }); r[t] = { tris: Math.round(tris), meshes }; } return r; } };
})();
