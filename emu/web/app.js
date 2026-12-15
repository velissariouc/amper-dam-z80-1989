// app.js — Συνδέει Κεντρικό (Z80 + κάρτες), τερματικό, εκτυπωτή και ψεύτικο Τοπικό στη σελίδα.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const CLOCK = VeriaMachine.CLOCK;
  const NVKEY = 'veria-nvram-v1';
  const I18N = window.VERIA_I18N;

  // ---------------- γλώσσα σελίδας (ελληνικά / English)
  let lang = (new URLSearchParams(location.search).get('lang')) ||
    (() => { try { return localStorage.getItem('veria-lang'); } catch (e) { return null; } })() ||
    ((navigator.language || 'el').toLowerCase().startsWith('el') ? 'el' : 'en');
  const EN = () => lang === 'en';
  const T = (key, el) => (EN() ? I18N.ui[key] : el);

  // ---------------- μη πτητική μνήμη (EEPROM C000-DFFF) στο localStorage
  function loadNvram() {
    try {
      const s = localStorage.getItem(NVKEY);
      if (s) return Uint8Array.from(atob(s), c => c.charCodeAt(0));
    } catch (e) { /* χωρίς localStorage */ }
    return new Uint8Array(0x2000);
  }
  let nvSaveTimer = 0;
  function saveNvramSoon() {
    clearTimeout(nvSaveTimer);
    nvSaveTimer = setTimeout(() => {
      try { localStorage.setItem(NVKEY, btoa(String.fromCharCode.apply(null, machine.nvram))); } catch (e) { /* αγνόηση */ }
    }, 500);
  }

  const decode = r => Uint8Array.from(atob(r.base64), c => c.charCodeAt(0));
  const roms = { el: decode(window.VERIA_ROM), en: window.VERIA_ROM_EN ? decode(window.VERIA_ROM_EN) : null };
  // Ποια EPROM τρέχει: η αυθεντική ελληνική ή η αγγλική μετάφραση των μηνυμάτων (ίδιος κώδικας)
  // Οι οθόνες ακολουθούν τη γλώσσα της σελίδας. Το κουμπί «Οθόνες» είναι εξαίρεση που θυμάται χωριστά
  // ανά γλώσσα (π.χ. αγγλική σελίδα με τις αυθεντικές ελληνικές οθόνες).
  const screensFor = l => {
    let s = null;
    try { s = localStorage.getItem('veria-screens-' + l); } catch (e) { /* */ }
    s = s || l;
    return roms[s] ? s : 'el';
  };
  let screens = new URLSearchParams(location.search).get('screens') || screensFor(lang);
  if (!roms[screens]) screens = 'el';
  const GREEK_SCREENS = () => screens === 'el';
  const term = new VT100(80, 25);
  let machine, rtu, nvram = loadNvram();
  const act = { tx: 0, rx: 0 };
  const frames = [];

  // ---------------- εκτυπωτής (κείμενο ELOT 927 -> ελληνικά)
  let paper = '';
  function printerByte(b) {
    b &= 0x7F;
    if (b === 0x0D) return;
    if (b === 0x0A) { paper += '\n'; }
    else if (b >= 0x20) paper += (b >= 0x61 && b <= 0x78) ? VT100.ELOT[b - 0x61] : String.fromCharCode(b);
    else return;
    if (paper.length > 40000) paper = paper.slice(-30000);
    printerDirty = true;
  }
  let printerDirty = false;

  // ---------------- καταγραφή πλαισίων γραμμής
  let lineBuf = { dir: '', bytes: [], t: 0 };
  function lineByte(dir, b) {
    const now = performance.now();
    if (lineBuf.dir !== dir || now - lineBuf.t > 60) flushLine();
    if (!lineBuf.bytes.length) lineBuf.dir = dir;
    lineBuf.bytes.push(b); lineBuf.t = now;
  }
  function flushLine() {
    if (!lineBuf.bytes.length) return;
    const s = lineBuf.bytes.map(b => (b >= 0x20 && b < 0x7F) ? String.fromCharCode(b) : '·').join('');
    frames.push((lineBuf.dir === 'tx' ? 'Κ→Τ ' : 'Τ→Κ ') + s);
    if (frames.length > 40) frames.shift();
    lineBuf.bytes = [];
  }

  function powerOn() {
    machine = new VeriaMachine(roms[screens], { nvram, onNvramWrite: saveNvramSoon });
    term.reset();
    machine.sioB.onTx = b => term.write([b]);
    machine.ssioB.onTx = printerByte;
    machine.ssioA.onTx = b => { act.tx = 6; lineByte('tx', b); rtu.receive(b); };
    if (!rtu) buildRTU();
    rtu.send = bytes => { if (!rtu.online) return; act.rx = 6; bytes.forEach(b => lineByte('rx', b)); machine.ssioA.receive(bytes); };
    rtu.resetParser();
  }
  function buildRTU() {
    rtu = new LocalRTU(() => {});
    rtu.hydroSpeed = +$('hydro').value;
    buildGateUI(); buildFaultUI();
  }

  // ---------------- πληκτρολόγιο
  const crt = $('crt');
  crt.addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const bytes = VT100.keyToBytes(e);
    if (bytes) { machine.sioB.receive(bytes); e.preventDefault(); }
  });
  crt.addEventListener('focus', () => { $('focusHint').textContent = T('focusOn', 'πληκτρολόγιο ενεργό'); });
  crt.addEventListener('blur', () => { $('focusHint').textContent = T('focusIdle', 'κάντε κλικ εδώ για πληκτρολόγηση'); });
  crt.addEventListener('click', () => crt.focus());

  // ---------------- κουδούνι (BEL)
  let audio;
  term.onBell = () => {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = 880; o.type = 'square'; g.gain.value = 0.04;
      o.connect(g); g.connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.12);
    } catch (e) { /* χωρίς ήχο */ }
  };

  // ---------------- έλεγχοι σελίδας
  $('btnReset').onclick = () => { powerOn(); crt.focus(); };
  $('btnEeprom').onclick = () => {
    if (!confirm(T('confirmEeprom', 'Να σβηστεί η μη πτητική μνήμη (EEPROM); Ο Κεντρικός θα χρειαστεί ολική επανεκκίνηση (πλήκτρο 2).'))) return;
    nvram = new Uint8Array(0x2000); try { localStorage.removeItem(NVKEY); } catch (e) { /* */ }
    powerOn();
  };
  $('btnAmber').onclick = () => crt.classList.toggle('amber');
  $('hydro').onchange = e => { rtu.hydroSpeed = +e.target.value; };
  $('qIn').oninput = e => { rtu.qIn = +e.target.value; };
  $('qDiv').oninput = e => { rtu.qDiv = +e.target.value; };
  $('btnLine').onclick = e => {
    rtu.online = !rtu.online;
    e.target.classList.toggle('on', rtu.online); e.target.classList.toggle('warn', !rtu.online);
    lineLabel();
  };
  $('btnLocalReset').onclick = () => rtu.restart();

  function buildGateUI() {
    const box = $('gates'); box.innerHTML = '';
    rtu.gates.forEach((g, i) => {
      const d = document.createElement('div'); d.className = 'gate';
      d.innerHTML = `<div>${T('gate', 'Θύρα')} ${i + 1}</div><div class="w" id="gw${i}"></div>
        <button id="ga${i}" title="${T('gateAutoT', 'Επιλογέας αυτόματο/χειροκίνητο (DILSTA)')}"></button><br>
        <button id="gu${i}" title="${T('upT', 'Άνοδος (χειροκίνητα)')}">▲</button><button id="gd${i}" title="${T('downT', 'Κάθοδος (χειροκίνητα)')}">▼</button><br>
        <button id="gf${i}" title="${T('faultT', 'Βλάβη θύρας (FLTSTA)')}">${T('fault', 'βλάβη')}</button>`;
      box.appendChild(d);
      $('ga' + i).onclick = () => { g.auto = !g.auto; };
      $('gu' + i).onclick = () => { if (!g.auto) g.target = Math.min(250, Math.round(g.target) + 10); };
      $('gd' + i).onclick = () => { if (!g.auto) g.target = Math.max(0, Math.round(g.target) - 10); };
      $('gf' + i).onclick = () => { g.fault = !g.fault; };
    });
  }
  const FAULTS = [
    ['v24', 'απουσία +24 V'], ['thermal', 'ασυνέχεια θέσης (θερμικό)'], ['inductive', 'σφάλμα επαγωγικού ανιχνευτή'],
    ['powerRelay', 'μη ενεργοποίηση ρελέ ισχύος'], ['sensAn', 'βλάβη σταθμημέτρου ανάντη'], ['sensKat', 'βλάβη σταθμημέτρου κατάντη'],
    ['haic', 'βλάβη κάρτας A/D (HAIC)'], ['nvram', 'σφάλμα μνήμης non-volatile'], ['generalDown', 'γενική καταβίβαση'],
  ];
  function buildFaultUI() {
    const box = $('faults'); box.innerHTML = '';
    for (const [k, label] of FAULTS) {
      const l = document.createElement('label');
      l.innerHTML = `<input type="checkbox" id="f_${k}"${rtu.err[k] ? ' checked' : ''}> ${T('f_' + k, label)}`;
      box.appendChild(l);
      l.querySelector('input').onchange = e => { rtu.err[k] = e.target.checked; };
    }
  }

  // ---------------- σχέδιο φράγματος
  function drawDam() {
    const W = 410, top = 20, bed = 150;
    const scale = 0.16;                          // px ανά cm
    const yAn = bed - rtu.hAn * scale;           // στάθμη ανάντη (πυθμένας 36,10)
    const yKat = bed - (rtu.hKat - 110) * scale; // κατάντη (πυθμένας 35,00 -> 1,10 m χαμηλότερα)
    const y4200 = bed - 590 * scale, y3855 = bed - 245 * scale;
    let s = `<rect x="0" y="0" width="${W}" height="170" fill="#1a2430"/>`;
    s += `<rect x="0" y="${yAn}" width="170" height="${bed - yAn}" fill="var(--water)" opacity=".85"/>`;
    s += `<rect x="240" y="${Math.min(bed, yKat)}" width="170" height="${Math.max(0, bed - yKat)}" fill="var(--water)" opacity=".6"/>`;
    s += `<line x1="0" x2="170" y1="${y4200}" y2="${y4200}" stroke="#ff5f56" stroke-dasharray="4 3"/><text x="4" y="${y4200 - 3}">${T('top', '42,00 ανώτατη')}</text>`;
    s += `<line x1="0" x2="170" y1="${y3855}" y2="${y3855}" stroke="#ffb347" stroke-dasharray="4 3"/><text x="4" y="${y3855 - 3}">${T('sill', '38,55 αναβαθμός')}</text>`;
    // βάθρα και θύρες (όψη από κατάντη, μικρογραφία)
    s += `<rect x="170" y="${top}" width="70" height="${bed - top}" fill="#5b5f63"/>`;
    rtu.gates.forEach((g, i) => {
      const x = 172 + i * 11.3, gh = 42, lift = g.w * scale;
      const col = g.fault ? '#ff5f56' : g.auto ? '#9fb6c8' : '#e0c070';
      s += `<rect x="${x}" y="${bed - gh - lift}" width="9" height="${gh}" fill="${col}" stroke="#222"/>`;
      if (g.w > 1) s += `<rect x="${x}" y="${bed - lift}" width="9" height="${lift}" fill="#7fc3ff" opacity=".8"/>`;
      if (g.move) s += `<text x="${x + 1}" y="${bed - gh - lift - 3}" style="fill:#3cff6a">${g.move > 0 ? '▲' : '▼'}</text>`;
    });
    s += `<rect x="0" y="${bed}" width="${W}" height="20" fill="#3b3026"/>`;
    s += `<text x="6" y="14">${T('up', 'ανάντη')} ${((rtu.hAn + 3610) / 100).toFixed(2)} m</text>`;
    s += `<text x="300" y="14">${T('down', 'κατάντη')} ${((rtu.hKat + 3500) / 100).toFixed(2)} m</text>`;
    s += `<text x="176" y="14">${rtu.qOut.toFixed(0)} m³/s</text>`;
    $('dam').innerHTML = s;
  }

  function updatePanel() {
    drawDam();
    const p = rtu.p;
    $('state').innerHTML =
      `<span>${T('st_q', 'Παροχή εκροής')}</span><b>${rtu.qOut.toFixed(1)} m³/s · ${T('st_meas', 'μετρούμενη')} ${rtu.qMeas.toFixed(1)} (${T('st_set', 'επιθυμητή')} ${rtu.qSetp})</b>` +
      `<span>${T('st_in', 'Εισροή / υδροληψία')}</span><b>${rtu.qIn} / ${rtu.qDiv} m³/s</b>` +
      `<span>${T('st_par', 'Παράμετροι Κεντρικού')}</span><b>K=${(p.KAPPA / 16).toFixed(2)} · Q_DEAD=${p.Q_DEAD} · SLACK=${p.SLACK} · W_20=${p.W_20} · RUNCON=${p.RUNCON}′</b>` +
      `<span>${T('st_fr', 'Πλαίσια')}</span><b>${T('st_rx', 'λήψη')} ${rtu.stats.rx} · ${T('st_tx', 'αποστολή')} ${rtu.stats.tx} · ${T('st_crc', 'CRC λάθη')} ${rtu.stats.crcErr} · ${T('st_params', 'παράμετροι')} ${rtu.stats.params}` +
      (rtu.stats.rejected ? ` · <span style="color:var(--amber)">${T('st_rej', 'απορρίφθηκαν')} ${rtu.stats.rejected}</span>` : '') + '</b>';
    if (EN() && GREEK_SCREENS()) updateGloss();
    $('nvWarn').hidden = machine.nvram.some(v => v !== 0);
    $('qInV').textContent = rtu.qIn + ' m³/s'; $('qDivV').textContent = rtu.qDiv + ' m³/s';
    rtu.gates.forEach((g, i) => {
      $('gw' + i).textContent = (g.w / 100).toFixed(2).replace('.', ',') + ' m';
      const a = $('ga' + i); a.textContent = g.auto ? T('auto', 'ΑΥΤΟΜΑΤΟ') : T('manual', 'ΧΕΙΡΟΚ.'); a.classList.toggle('on', g.auto);
      $('gf' + i).classList.toggle('warn', g.fault);
      $('gw' + i).parentElement.classList.toggle('fault', g.fault);
    });
    flushLine();
    $('log').textContent = frames.slice(-12).join('\n') + (rtu.log.length ? '\n— ' + rtu.log.slice(-3).join('\n— ') : '');
  }

  // ---------------- κύριος βρόχος
  let last = performance.now(), blink = true, blinkT = 0, panelT = 0, wdSeen = 0, perfT = 0, simAcc = 0;
  function frame(now) {
    const speed = +$('speed').value;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const cycles = Math.round(dt * CLOCK * speed);
    const t0 = performance.now();
    // σε κομμάτια ~10 ms ώστε ο Τοπικός να βλέπει τον χρόνο ομαλά
    const slice = Math.round(CLOCK * 0.01);
    for (let done = 0; done < cycles; done += slice) {
      const c = Math.min(slice, cycles - done);
      machine.run(c);
      rtu.tick(c / CLOCK);
    }
    simAcc += performance.now() - t0;

    blinkT += dt; if (blinkT > 0.5) { blinkT = 0; blink = !blink; term.dirty = true; }
    if (term.dirty) { $('screen').innerHTML = term.html(blink, document.activeElement === crt); term.dirty = false; }
    if (printerDirty) { renderPaper(); printerDirty = false; }

    const wd = machine.watchdog.toggles !== wdSeen; wdSeen = machine.watchdog.toggles;
    $('ledWd').className = 'led ' + (wd ? 'g' : 'r');
    $('ledTx').className = 'led ' + (act.tx-- > 0 ? 'y' : '');
    $('ledRx').className = 'led ' + (act.rx-- > 0 ? 'g' : '');

    panelT += dt; if (panelT > 0.25) { panelT = 0; updatePanel(); }
    perfT += dt;
    if (perfT > 2) { $('perf').textContent = `${T('perf', 'CPU εξομοίωσης')} ${(simAcc / (perfT * 10)).toFixed(0)}%`; perfT = 0; simAcc = 0; }
    requestAnimationFrame(frame);
  }

  // ---------------- εκτυπωτής: στα αγγλικά, μετάφραση κάτω από κάθε γραμμή
  function renderPaper() {
    const p = $('paper');
    if (!EN() || !GREEK_SCREENS()) p.textContent = paper;
    else {
      const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
      p.innerHTML = paper.split('\n').map(l => {
        const tr = l.trim() ? I18N.translateLine(l) : '';
        return esc(l) + (tr ? `\n<span class="tr">        → ${esc(tr)}</span>` : '');
      }).join('\n');
    }
    p.scrollTop = p.scrollHeight;
  }
  // ---------------- «τι λέει η οθόνη»
  let glossLast = '';
  function updateGloss() {
    const found = I18N.findPhrases(term.text());
    const key = found.map(f => f.g).join('|');
    if (key === glossLast) return;
    glossLast = key;
    const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    $('gloss').innerHTML = found.length
      ? found.map(f => `<span class="gr">${esc(f.g)}</span><span>${esc(f.e)}</span>`).join('')
      : `<span></span><span class="muted">${I18N.ui.glossEmpty}</span>`;
  }
  function screensLabel() {
    const b = $('btnScreens');
    b.hidden = !roms.en;
    b.textContent = screens === 'en' ? T('scrEn', 'Οθόνες: αγγλικά') : T('scrEl', 'Οθόνες: ελληνικά (πρωτότυπο)');
    b.title = T('scrT', 'Ποια EPROM τρέχει: η αυθεντική ελληνική ή ο ίδιος κώδικας του 1989 με μεταφρασμένα μόνο τα μηνύματα (επανεκκινεί τον Κεντρικό)');
    b.classList.toggle('on', screens === 'en');
  }
  $('btnScreens').onclick = () => {
    screens = screens === 'en' ? 'el' : 'en';
    try {
      if (screens === lang) localStorage.removeItem('veria-screens-' + lang);     // ίδιο με τη γλώσσα: όχι εξαίρεση
      else localStorage.setItem('veria-screens-' + lang, screens);
    } catch (e) { /* */ }
    paper += '\n';
    powerOn(); applyLang(); crt.focus();
  };
  function lineLabel() {
    const b = $('btnLine');
    b.classList.toggle('on', rtu.online); b.classList.toggle('warn', !rtu.online);
    b.textContent = rtu.online ? T('lineOn', 'γραμμή: συνδεδεμένη') : T('lineOff', 'γραμμή: ΚΟΜΜΕΝΗ');
  }
  function applyLang() {
    document.documentElement.lang = lang;
    document.title = EN() ? 'Dam gate control — Central Computer emulator (AMPER 1989)' : 'Κεντρικός Υπολογιστής θυροφραγμάτων — εξομοιωτής (AMPER 1989)';
    document.querySelectorAll('[data-i18n]').forEach(el => {
      if (el.dataset.el === undefined) el.dataset.el = el.innerHTML;
      el.innerHTML = EN() ? I18N.ui[el.dataset.i18n] : el.dataset.el;
    });
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
      if (el.dataset.elTitle === undefined) el.dataset.elTitle = el.title;
      el.title = EN() ? I18N.ui[el.dataset.i18nTitle] : el.dataset.elTitle;
    });
    $('btnLang').textContent = EN() ? 'ΕΛ' : 'EN';
    $('glossBox').hidden = !(EN() && GREEK_SCREENS()); glossLast = '';
    $('focusHint').textContent = document.activeElement === crt ? T('focusOn', 'πληκτρολόγιο ενεργό') : T('focusIdle', 'κάντε κλικ εδώ για πληκτρολόγηση');
    buildGateUI(); buildFaultUI(); lineLabel(); renderPaper();
    screensLabel();
    if (EN() && GREEK_SCREENS()) updateGloss();
  }
  $('btnLang').onclick = () => {
    lang = EN() ? 'el' : 'en';
    try { localStorage.setItem('veria-lang', lang); } catch (e) { /* */ }
    const want = screensFor(lang);
    if (want !== screens) { screens = want; paper += '\n'; powerOn(); }      // άλλη EPROM: επανεκκίνηση Κεντρικού
    applyLang(); crt.focus();
  };

  buildRTU();
  $('qIn').value = rtu.qIn; $('qDiv').value = rtu.qDiv;
  powerOn();
  applyLang();
  requestAnimationFrame(frame);
  crt.focus();
})();
