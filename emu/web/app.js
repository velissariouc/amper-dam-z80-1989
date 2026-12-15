// app.js — Συνδέει Κεντρικό (Z80 + κάρτες), τερματικό, εκτυπωτή και ψεύτικο Τοπικό στη σελίδα.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const CLOCK = VeriaMachine.CLOCK;
  const NVKEY = 'veria-nvram-v1';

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

  const rom = Uint8Array.from(atob(window.VERIA_ROM.base64), c => c.charCodeAt(0));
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
    machine = new VeriaMachine(rom, { nvram, onNvramWrite: saveNvramSoon });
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
  crt.addEventListener('focus', () => { $('focusHint').textContent = 'πληκτρολόγιο ενεργό'; });
  crt.addEventListener('blur', () => { $('focusHint').textContent = 'κάντε κλικ εδώ για πληκτρολόγηση'; });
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
    if (!confirm('Να σβηστεί η μη πτητική μνήμη (EEPROM); Ο Κεντρικός θα χρειαστεί ολική επανεκκίνηση (πλήκτρο 2).')) return;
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
    e.target.textContent = rtu.online ? 'γραμμή: συνδεδεμένη' : 'γραμμή: ΚΟΜΜΕΝΗ';
  };
  $('btnLocalReset').onclick = () => rtu.restart();

  function buildGateUI() {
    const box = $('gates'); box.innerHTML = '';
    rtu.gates.forEach((g, i) => {
      const d = document.createElement('div'); d.className = 'gate';
      d.innerHTML = `<div>Θύρα ${i + 1}</div><div class="w" id="gw${i}"></div>
        <button id="ga${i}" title="Επιλογέας αυτόματο/χειροκίνητο (DILSTA)"></button><br>
        <button id="gu${i}" title="Άνοδος (χειροκίνητα)">▲</button><button id="gd${i}" title="Κάθοδος (χειροκίνητα)">▼</button><br>
        <button id="gf${i}" title="Βλάβη θύρας (FLTSTA)">βλάβη</button>`;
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
      l.innerHTML = `<input type="checkbox" id="f_${k}"> ${label}`;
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
    s += `<line x1="0" x2="170" y1="${y4200}" y2="${y4200}" stroke="#ff5f56" stroke-dasharray="4 3"/><text x="4" y="${y4200 - 3}">42,00 ανώτατη</text>`;
    s += `<line x1="0" x2="170" y1="${y3855}" y2="${y3855}" stroke="#ffb347" stroke-dasharray="4 3"/><text x="4" y="${y3855 - 3}">38,55 αναβαθμός</text>`;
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
    s += `<text x="6" y="14">ανάντη ${((rtu.hAn + 3610) / 100).toFixed(2)} m</text>`;
    s += `<text x="300" y="14">κατάντη ${((rtu.hKat + 3500) / 100).toFixed(2)} m</text>`;
    s += `<text x="176" y="14">${rtu.qOut.toFixed(0)} m³/s</text>`;
    $('dam').innerHTML = s;
  }

  function updatePanel() {
    drawDam();
    const p = rtu.p;
    $('state').innerHTML =
      `<span>Παροχή εκροής</span><b>${rtu.qOut.toFixed(1)} m³/s · μετρούμενη ${rtu.qMeas.toFixed(1)} (επιθυμητή ${rtu.qSetp})</b>` +
      `<span>Εισροή / υδροληψία</span><b>${rtu.qIn} / ${rtu.qDiv} m³/s</b>` +
      `<span>Παράμετροι Κεντρικού</span><b>K=${(p.KAPPA / 16).toFixed(2)} · Q_DEAD=${p.Q_DEAD} · SLACK=${p.SLACK} · W_20=${p.W_20} · RUNCON=${p.RUNCON}′</b>` +
      `<span>Πλαίσια</span><b>λήψη ${rtu.stats.rx} · αποστολή ${rtu.stats.tx} · CRC λάθη ${rtu.stats.crcErr} · παράμετροι ${rtu.stats.params}` +
      (rtu.stats.rejected ? ` · <span style="color:var(--amber)">απορρίφθηκαν ${rtu.stats.rejected}</span>` : '') + '</b>';
    $('nvWarn').hidden = machine.nvram.some(v => v !== 0);
    $('qInV').textContent = rtu.qIn + ' m³/s'; $('qDivV').textContent = rtu.qDiv + ' m³/s';
    rtu.gates.forEach((g, i) => {
      $('gw' + i).textContent = (g.w / 100).toFixed(2).replace('.', ',') + ' m';
      const a = $('ga' + i); a.textContent = g.auto ? 'ΑΥΤΟΜΑΤΟ' : 'ΧΕΙΡΟΚ.'; a.classList.toggle('on', g.auto);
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
    if (printerDirty) { const p = $('paper'); p.textContent = paper; p.scrollTop = p.scrollHeight; printerDirty = false; }

    const wd = machine.watchdog.toggles !== wdSeen; wdSeen = machine.watchdog.toggles;
    $('ledWd').className = 'led ' + (wd ? 'g' : 'r');
    $('ledTx').className = 'led ' + (act.tx-- > 0 ? 'y' : '');
    $('ledRx').className = 'led ' + (act.rx-- > 0 ? 'g' : '');

    panelT += dt; if (panelT > 0.25) { panelT = 0; updatePanel(); }
    perfT += dt;
    if (perfT > 2) { $('perf').textContent = `CPU εξομοίωσης ${(simAcc / (perfT * 10)).toFixed(0)}%`; perfT = 0; simAcc = 0; }
    requestAnimationFrame(frame);
  }

  buildRTU();
  $('qIn').value = rtu.qIn; $('qDiv').value = rtu.qDiv;
  powerOn();
  requestAnimationFrame(frame);
  crt.focus();
})();
