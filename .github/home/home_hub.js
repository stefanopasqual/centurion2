/* CENTURION 2 — four-entry landing screen, advanced features available through TRAINER only. */
(() => {
  'use strict';
  const q = s => document.querySelector(s);
  let panel, toggle, installed = false;

  // Stemmi dei quattro ingressi: toppe circolari nello stesso stile (colore del ruolo, simbolo bianco)
  const JET = 'M0-19L3-9V-4L16 7V10L3 6L2 13L7 17V19L0 17.5L-7 19V17L-2 13L-3 6L-16 10V7L-3-4V-9Z';
  const toppa = (base, luce, simbolo) => '<svg class="home-emblema" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' +
    '<circle cx="32" cy="32" r="30" fill="' + base + '"/>' +
    '<path d="M32 2a30 30 0 0 1 0 60z" fill="#000" fill-opacity=".14"/>' +
    '<circle cx="32" cy="32" r="29" fill="none" stroke="' + luce + '" stroke-width="2.4"/>' +
    '<circle cx="32" cy="32" r="24.5" fill="#0b1220" fill-opacity=".62" stroke="' + luce + '" stroke-opacity=".5"/>' +
    simbolo + '</svg>';
  const EMBLEMI = {
    TRAINER: toppa('#b8860b', '#f7d774',
      '<path d="M32 18 51 26.5 32 35 13 26.5Z" fill="#f4f8ff"/>' +
      '<path d="M21 31.5V39c2.8 3.2 6.8 4.8 11 4.8s8.2-1.6 11-4.8v-7.5L32 36.5Z" fill="#f4f8ff" fill-opacity=".85"/>' +
      '<path d="M48 28v10" stroke="#f7d774" stroke-width="2" stroke-linecap="round"/><circle cx="48" cy="40.5" r="2.6" fill="#f7d774"/>'),
    BLUE: toppa('#1f6fc4', '#8cc4ff',
      '<g fill="#f4f8ff"><path d="' + JET + '" transform="translate(32 25) scale(.5)"/>' +
      '<path d="' + JET + '" transform="translate(20.5 37) scale(.4)"/><path d="' + JET + '" transform="translate(43.5 37) scale(.4)"/></g>'),
    RED: toppa('#c0392b', '#ff9a8c',
      '<path d="M32 14.5 46 19.5V31c0 9.2-6 15.6-14 18.5C24 46.6 18 40.2 18 31V19.5Z" fill="#f4f8ff"/>' +
      '<path d="M32 23 33.8 28.5H39.6L34.9 31.9 36.7 37.5 32 34.1 27.3 37.5 29.1 31.9 24.4 28.5H30.2Z" fill="#c0392b"/>'),
    VOLO: toppa('#138a7e', '#7fe0d0',
      '<path d="M15 48C21 44 25 40 28.5 35.5" fill="none" stroke="#f4f8ff" stroke-opacity=".75" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="1 4.2"/>' +
      '<path d="' + JET + '" transform="translate(36 27) rotate(40) scale(.62)" fill="#f4f8ff"/>'),
    COMANDANTE: toppa('#4b6584', '#c9dcee',
      '<path d="M17 23 26 19 38 23 47 19V41L38 45 26 41 17 45Z" fill="#f4f8ff"/>' +
      '<path d="M26 19V41M38 23V45" stroke="#4b6584" stroke-width="1.4"/>' +
      '<path d="M20 39C24 34 28 37 31.5 33" fill="none" stroke="#4b6584" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="1.5 2.6"/>' +
      '<path d="M36 21.5c-3.6 0-6.4 2.8-6.4 6.3 0 4.6 6.4 10.2 6.4 10.2s6.4-5.6 6.4-10.2c0-3.5-2.8-6.3-6.4-6.3Z" fill="#e74c3c"/><circle cx="36" cy="27.8" r="2.2" fill="#f4f8ff"/>')
  };
  function emblemi(root) {   // sostituisce le emoji dei ruoli (anche nella scelta delle postazioni in rete)
    if (!root) return;
    root.querySelectorAll('.role-btn').forEach(b => {
      const ruolo = b.dataset.role || b.dataset.sm || (b.id === 'cmd-home' ? 'COMANDANTE' : ''), big = b.querySelector('.big');
      if (big && EMBLEMI[ruolo] && !big.querySelector('svg')) big.innerHTML = EMBLEMI[ruolo];
    });
  }

  function syncRole() {
    const trainer = !!(q('#role-badge') && q('#role-badge').textContent.trim() === 'TRAINER');
    document.body.classList.toggle('centurion-is-trainer', trainer);
    if (!trainer) close();
  }
  function close() {
    if (!panel) return;
    panel.classList.remove('is-open');
    panel.setAttribute('aria-hidden', 'true');
    if (toggle) toggle.setAttribute('aria-expanded', 'false');
  }
  function open() {
    if (!panel || !document.body.classList.contains('centurion-is-trainer')) return;
    panel.classList.add('is-open');
    panel.setAttribute('aria-hidden', 'false');
    if (toggle) toggle.setAttribute('aria-expanded', 'true');
  }
  function moveCadet() {
    const button = q('#btn-cadet-splash'), dest = q('#centurion-trainer-actions');
    if (button && dest && button.parentElement !== dest) dest.insertBefore(button, dest.firstChild);
  }
  function init() {
    if (installed) return;
    const splash = q('#splash'), app = q('#app');
    const roles = q('#splash .splash-roles.unica'), flight = q('#btn-volo-splash');
    const links = q('#splash .splash-links'), modes = q('#splash .splash-modo');
    const multi = q('#splash-multi'), controls = q('#topbar .top-right');
    if (!splash || !app || !roles || !flight || !links || !modes || !multi || !controls) {
      console.error('CENTURION HOME: required markup missing'); return;
    }
    installed = true;
    // Keep the two recreational entries adjacent on desktop and mobile.
    roles.insertBefore(flight, roles.firstChild);
    // stesso aspetto degli altri tre ingressi: stemma, titolo, descrizione
    flight.classList.add('home-card');
    flight.innerHTML = '<span class="big">' + EMBLEMI.VOLO + '</span><b>VOLO LIBERO</b><small>Pilota tu: Typhoon, F‑16, F‑22, Su‑57 e altri velivoli</small>';
    flight.title = 'Pilota direttamente un caccia';
    const arcade = document.createElement('button');
    arcade.type = 'button';
    arcade.id = 'btn-heli-arcade';
    arcade.className = 'home-card';
    arcade.innerHTML = '<span class="big">' + toppa('#77579c','#d7bdff','<path d="M16 21H48M32 21V27M19 31H39L48 38H35L32 44H20" fill="none" stroke="#f4f8ff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>') + '</span><b>ELICOTTERI ARCADE</b><small>Black Hawk e Little Bird · minigioco a simboli</small>';
    arcade.addEventListener('click', () => {
      if (window.CENTURION_HELI_ARCADE) window.CENTURION_HELI_ARCADE.openHome();
      else window.alert('Arcade non ancora caricato.');
    });
    flight.insertAdjacentElement('afterend', arcade);
    const italy = document.createElement('button');
    italy.type = 'button';
    italy.id = 'btn-italia-hd';
    italy.className = 'home-card';
    italy.innerHTML = '<span class="big">' + toppa('#197a69','#9ee4b4','<path d="M17 37L26 23L32 32L39 18L48 39Z" fill="#f4f8ff"/><path d="M16 45H48" stroke="#f4f8ff" stroke-width="2" stroke-linecap="round"/>') + '</span><b>ITALIA HD</b><small>Volo libero originale · velivoli non armati · Roma e tutta Italia</small>';
    italy.addEventListener('click', () => {
      if(window.CENTURION_ITALIA_HD) window.CENTURION_ITALIA_HD.openFlight();
      else window.alert('Italia HD non ancora caricata.');
    });
    flight.insertAdjacentElement('afterend', italy);
    const italyArcade = document.createElement('button');
    italyArcade.type = 'button';
    italyArcade.id = 'btn-italia-arcade';
    italyArcade.className = 'home-card';
    italyArcade.innerHTML = '<span class="big">' + toppa('#b0472a','#ffd84d','<circle cx="32" cy="32" r="13" fill="none" stroke="#f4f8ff" stroke-width="4"/><path d="M13 32H20M44 32H51M32 13V20M32 44V51" stroke="#f4f8ff" stroke-width="3" stroke-linecap="round"/>') + '</span><b>ITALIA ARCADE</b><small>Volo libero jet ed elicotteri · porte a tempo solo jet · senza armi</small>';
    italyArcade.addEventListener('click', () => {
      if(window.CENTURION_ITALIA_HD) window.CENTURION_ITALIA_HD.openArcade();
      else window.alert('Italia Arcade non ancora caricata.');
    });
    italy.insertAdjacentElement('afterend', italyArcade);
    emblemi(roles);
    // COMANDANTE ha la classe role-btn e app.js gli assegna il clic dei ruoli (setRuolo senza ruolo → errore in UI.briefing):
    // in fase di cattura, prima che il clic arrivi al riquadro, quel gestore si toglie e resta solo l'apertura dell'editor
    roles.addEventListener('click', event => { const c = event.target.closest('#cmd-home'); if (c && c.onclick) c.onclick = null; }, true);
    // ingressi aggiunti da altri moduli (es. COMANDANTE) e scelta delle postazioni in rete: stesso stemma, stesso stile
    new MutationObserver(() => emblemi(roles)).observe(roles, {childList:true});
    new MutationObserver(() => emblemi(multi)).observe(multi, {childList:true, subtree:true});
    const sub = q('#splash .splash-sub');
    if (sub) sub.textContent = 'Seleziona Volo libero, Elicotteri Arcade, Italia HD, Missioni storiche, AI Flight Academy, Hangar o un ruolo.';

    toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.id = 'centurion-trainer-tools';
    toggle.className = 'centurion-trainer-tools';
    toggle.textContent = '⚙ FUNZIONI TRAINER';
    toggle.setAttribute('aria-label', 'Apri le funzioni Trainer');
    toggle.setAttribute('aria-controls', 'centurion-trainer-panel');
    toggle.setAttribute('aria-expanded', 'false');
    controls.insertBefore(toggle, controls.firstChild);

    panel = document.createElement('section');
    panel.id = 'centurion-trainer-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Funzioni Trainer');
    panel.setAttribute('aria-hidden', 'true');
    panel.innerHTML = [
      '<div class="centurion-hub-head"><strong>FUNZIONI TRAINER</strong><button type="button" id="centurion-hub-close" aria-label="Chiudi">✕</button></div>',
      '<p>Missioni, demo, istruzioni, hangar, installazione e impostazioni della sessione.</p>',
      '<h3>Strumenti e formazione</h3><div id="centurion-trainer-actions"></div>',
      '<h3>Postazioni e collegamento</h3><div id="centurion-trainer-network"></div>'
    ].join('');
    app.appendChild(panel);
    q('#centurion-trainer-actions').appendChild(links);
    const historical = document.createElement('button');
    historical.type = 'button';
    historical.className = 'home-card';
    historical.id = 'btn-historical-operations';
    historical.innerHTML = '<span class="big">' + EMBLEMI.COMANDANTE + '</span><b>MISSIONI STORICHE</b><small>10 sfide 3D e sala operativa</small>';
    const historicalAllowed=()=>!window.CENTURION_ACCESSO || window.CENTURION_ACCESSO.livello===1;
    if(!historicalAllowed())historical.querySelector('small').textContent='Accesso Costruttori richiesto';
    historical.addEventListener('click', () => {
      if (historicalAllowed()) location.assign('historical-operations/index.html');
      else window.alert('Missioni storiche: scegli il livello Costruttori con Cambia accesso.');
    });
    roles.appendChild(historical);
    const academy = document.createElement('button');
    academy.type = 'button';
    academy.id = 'btn-ai-academy';
    academy.className = 'home-card';
    academy.innerHTML = '<span class="big">' + EMBLEMI.TRAINER + '</span><b>AI FLIGHT ACADEMY</b><small>Laboratorio IA didattico · apprendimento per rinforzo</small>';
    academy.addEventListener('click', () => location.assign('ai-academy/index.html'));
    roles.appendChild(academy);
    const net = q('#centurion-trainer-network');
    net.appendChild(modes);
    net.appendChild(multi);
    moveCadet();

    // Keep all existing onclick bindings: the original DOM nodes are moved, never cloned.
    toggle.addEventListener('click', () =>
      panel.classList.contains('is-open') ? close() : open()
    );
    q('#centurion-hub-close').addEventListener('click', close);
    panel.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (button && !button.classList.contains('modo-btn') && button.id !== 'centurion-hub-close') close();
    });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
    q('.role-btn.trainer')?.addEventListener('click', () => {
      syncRole(); setTimeout(open, 100);
    });
    const badge = q('#role-badge');
    if (badge) new MutationObserver(syncRole).observe(badge, {characterData:true, childList:true, attributes:true});
    const home = q('#splash .splash-box');
    if (home) new MutationObserver(moveCadet).observe(home, {childList:true, subtree:false});
    syncRole();
    // CADET adds its entry on DOMContentLoaded using a deferred task.
    setTimeout(moveCadet, 0);
    console.info('CENTURION HOME: Trainer / Blue / Red / Volo libero; utilities in Trainer');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();