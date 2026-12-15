// local.js — Ψεύτικος «Τοπικός Υπολογιστής» (PLC στο φράγμα)
//
// Ο κώδικας του πραγματικού Τοπικού δεν σώζεται. Εδώ υλοποιείται η πλευρά του Τοπικού στο
// πρωτόκολλο που ορίζουν τα CRX.MAC / CTX.MAC του Κεντρικού, και ένα απλό υδραυλικό μοντέλο.
//
// Πλαίσιο (και προς τις δύο κατευθύνσεις):
//   κεφαλίδα: DLE('<')  διεύθυνση('3')  εντολή  CRC-8            (όλα τα '<' μετά το πρώτο στέλνονται διπλά)
//   σώμα    : πλήθος  δεδομένα…  '*'  CRC-16(MS, LS)
//   εντολή Κεντρικού: 0x40 | ACK(bit2: έλαβα σωστά τα δεδομένα σου) | DBF(bit3: ακολουθεί σώμα)
//   εντολή Τοπικού  : 'L' = ACK (έλαβα το σώμα σου), 'H' = NAK (στείλε το σώμα)
//   σώμα Τοπικού    : 18 bytes = Q_REAL Q_SETP W1..W6 H_AN(LS,MS) H_KAT(LS,MS) DILSTA FLTSTA ERBY1..4
//   σώμα Κεντρικού  : εγγραφές [κωδικός, LS, MS] με κωδικούς '@'..'J' (παράμετροι)
(function (root) {
  'use strict';
  const DLE = 0x3C, ADDR = 0x33, ACK = 0x4C, NAK = 0x48, ENDCHR = 0x2A;

  // Ακριβής μεταφορά του CALCR8 (κεφαλίδα)
  function crc8(crc, byte) {
    let a = crc & 0xFF, c = byte & 0xFF;
    for (let i = 0; i < 8; i++) {
      const carry = c >> 7; c = (c << 1) & 0xFF;
      a = (a >> 1) | (carry << 7);           // RRA: το carry μπαίνει στο bit 7
      if (a & 1) a ^= 0x90;
    }
    return a & 0xFE;
  }
  // Ακριβής μεταφορά του CALC16 (σώμα). crc = {d: MS, e: LS}
  function crc16(crc, byte) {
    let c = byte & 0xFF, e = crc.e, d = crc.d;
    for (let i = 0; i < 8; i++) {
      if (d & 0x80) { d ^= 0x08; e ^= 0x10; c ^= 0x80; }
      const c7 = c >> 7; c = ((c << 1) | c7) & 0xFF;            // RLC C
      const e7 = e >> 7; e = ((e << 1) | c7) & 0xFF;            // RL E
      d = ((d << 1) | e7) & 0xFF;                               // RL D
    }
    return { d, e };
  }

  const PARAMS = { 0x40: 'KAPPA', 0x41: 'Q_DEAD', 0x42: 'MAXBUF', 0x43: 'H_KMAX', 0x44: 'OFFANA', 0x45: 'SLACK',
    0x46: 'CNT_ME', 0x47: 'RUNCON', 0x48: 'W_20', 0x49: 'QSETP2', 0x4A: 'FLTSTA' };

  class LocalRTU {
    constructor(send) {
      this.send = send;                    // function(bytes[]) -> στη γραμμή προς τον Κεντρικό
      this.online = true;                  // διακοπή γραμμής (για δοκιμή)
      this.log = [];                       // ιστορικό πλαισίων για την οθόνη
      this.stats = { rx: 0, tx: 0, crcErr: 0, params: 0 };
      // ---- παράμετροι που ορίζει ο Κεντρικός (αρχικές τιμές όπως στο RAM.MAC)
      this.p = { KAPPA: 192, Q_DEAD: 1, MAXBUF: 60, H_KMAX: 400, OFFANA: 110, SLACK: 3, CNT_ME: 33, RUNCON: 2, W_20: 10, QSETP2: 50, FLTSTA: 0 };
      // ---- φυσική κατάσταση
      this.hAn = 270;                      // στάθμη ανάντη, cm πάνω από 36,10 m  (38,80 m)
      this.hKat = 120;                     // στάθμη κατάντη, cm πάνω από 35,00 m
      this.qIn = 60;                       // εισροή από ΥΗΣ Ασωμάτων, m³/s
      this.qDiv = 10;                      // υδροληψία προς Μακροχώρι, m³/s
      this.gates = [0, 1, 2, 3, 4, 5].map(() => ({ w: 40, target: 40, auto: true, fault: false, move: 0 }));
      this.qSetp = 50;
      this.err = { v24: false, thermal: false, inductive: false, powerRelay: false, sensKat: false, sensAn: false, haic: false, nvram: false, generalDown: false };
      this.restartPulse = 0;               // ERBY2 bit7 για λίγους κύκλους μετά από «επανεκκίνηση Τοπικού»
      this.controlTimer = 0; this.avg = [];
      this.hydroSpeed = 1;
      this.resetParser();
      this.bodyOk = false;                 // έλαβα σωστά το τελευταίο σώμα του Κεντρικού
    }

    resetParser() { this.st = 'idle'; this.buf = []; this.pendingDle = false; }

    // ------------------------------------------------ υδραυλικό μοντέλο
    // Το νερό ρέει με τη «φυσική» σταθερά K_TRUE. Ο Τοπικός όμως *υπολογίζει* την παροχή με τη
    // σταθερά K που του έστειλε ο Κεντρικός (KAPPA/16): αυτή αναφέρει (Q_REAL) και με αυτή ελέγχει.
    //
    // Η ροή εξαρτάται από τη ΔΙΑΦΟΡΑ στάθμης: Δh = ανάντη − max(κατάντη, κατώφλι). Τα δύο σταθμήμετρα έχουν
    // διαφορετικό μηδέν (ανάντη από 36,10 m, κατάντη από 35,00 m)· γι' αυτό υπάρχει η παράμετρος OFFANA
    // («διαφορά στάθμης πυθμένων», 110 cm), που τα φέρνει στο ίδιο επίπεδο αναφοράς. Αν Δh ≤ 0 δεν περνά νερό.
    head(offana) {
      const down = Math.max(0, this.hKat - offana);              // κατάντη στο μηδέν του ανάντη (cm)
      return Math.max(0, this.hAn - down) / 100;                 // m
    }
    gateFlow(g, K = LocalRTU.K_TRUE, offana = 110) {
      const w = Math.min(g.w, Math.max(0, this.hAn)) / 100;      // άνοιγμα πάνω από την επιφάνεια δεν μετρά
      return K * w * Math.sqrt(this.head(offana));
    }
    get qOut() { return this.gates.reduce((s, g) => s + this.gateFlow(g), 0); }                                  // φυσική
    get qMeas() { return this.gates.reduce((s, g) => s + this.gateFlow(g, this.p.KAPPA / 16, this.p.OFFANA), 0); } // μετρούμενη

    tick(dt) {                                   // dt σε δευτερόλεπτα (χρόνος μηχανής)
      const sdt = dt * this.hydroSpeed;
      const klish = 3594;                        // m³ ανά cm στάθμης (παράμετρος KLISH)
      // σε μικρά βήματα (≤ 5 s), για να μην «υπερπηδά» η στάθμη την ισορροπία όταν η ταχύτητα είναι μεγάλη
      for (let left = sdt; left > 0; left -= 5) {
        const h = Math.min(5, left), q = this.qOut;
        const div = this.hAn > 0 ? this.qDiv : 0;   // με άδεια λίμνη δεν παίρνει νερό ούτε η υδροληψία
        this.hAn += (this.qIn - q - div) * h / klish;
        this.hAn = Math.max(0, Math.min(700, this.hAn));
        const target = 60 + 18 * Math.sqrt(q);   // στάθμη κατάντη από την παροχή (απλή καμπύλη)
        this.hKat += (target - this.hKat) * Math.min(1, h / 60);
      }
      // κίνηση θυρών: 1 cm/s (χρόνος μηχανής)
      for (const g of this.gates) {
        g.move = 0;
        if (g.fault || this.err.v24 || this.err.powerRelay) continue;
        const want = this.err.generalDown ? 0 : g.target;
        const d = want - g.w;
        if (Math.abs(d) > 0.5) { const s = Math.sign(d) * Math.min(Math.abs(d), sdt * 1); g.w += s; g.move = Math.sign(d); }
      }
      // αυτόματος έλεγχος (ανακατασκευή): μέσος όρος CNT_ME δειγμάτων, κάθε RUNCON λεπτά
      this.avg.push(this.qMeas); if (this.avg.length > Math.max(1, this.p.CNT_ME)) this.avg.shift();
      this.controlTimer -= sdt;
      if (this.controlTimer <= 0) {
        this.controlTimer = Math.max(5, this.p.RUNCON * 60) / (this.hydroSpeed > 1 ? 1 : 12);   // ×12 πιο γρήγορα για επίδειξη
        this.control();
      }
      if (this.restartPulse > 0) this.restartPulse -= dt;
    }

    control() {
      const autos = this.gates.filter(g => g.auto && !g.fault);
      if (!autos.length) return;
      const qAvg = this.avg.reduce((s, v) => s + v, 0) / this.avg.length;
      if (Math.abs(qAvg - this.qSetp) <= this.p.Q_DEAD) return;
      const manualQ = this.gates.filter(g => !(g.auto && !g.fault)).reduce((s, g) => s + this.gateFlow(g, this.p.KAPPA / 16, this.p.OFFANA), 0);
      const K = this.p.KAPPA / 16, h = Math.max(0.01, this.head(this.p.OFFANA));
      let w = Math.max(0, (this.qSetp - manualQ) / autos.length / (K * Math.sqrt(h)) * 100);
      w = Math.min(250, Math.round(w / this.p.SLACK) * this.p.SLACK);
      for (const g of autos) g.target = w;             // ίδιο άνοιγμα (διαφορά ≤ W_20)
    }

    // ------------------------------------------------ 18 bytes προς τον Κεντρικό
    dataBlock() {
      const lo = v => v & 0xFF, hi = v => (v >> 8) & 0xFF;
      const hAn = Math.round(this.hAn), hKat = Math.round(this.hKat);
      let dil = 0, flt = 0, e1 = 0, e2 = 0, e3 = 0, e4 = 0;
      this.gates.forEach((g, i) => {
        if (g.auto) dil |= 1 << (i + 1);
        if (!g.fault) flt |= 1 << (i + 1);                  // FLTSTA: 1 = θύρα εντάξει, 0 = βλάβη (REFRES.MAC: FLT)
        if (g.w <= 0.5) e3 |= 1 << i;                       // κάτω τερματικός
        if (g.w >= 249.5) e4 |= 1 << i;                     // άνω τερματικός
        if (g.w > 200) e1 |= 0x40;                          // άνοιγμα > 2 m
      });
      if (this.err.nvram) e1 |= 0x01;
      if (this.err.v24) e1 |= 0x02;
      if (this.err.thermal) e1 |= 0x04;
      if (this.err.inductive) e1 |= 0x08;
      if (this.err.powerRelay) e1 |= 0x10;
      if (hAn >= 590) e1 |= 0x80;                           // φλοτεροδιακόπτης υπερχείλισης (42,00 m)
      if (this.err.sensKat) e2 |= 0x01;
      if (this.err.sensAn) e2 |= 0x02;
      if (hAn + 3610 < hKat + 3500) e2 |= 0x04;             // ανάντη < κατάντη
      if (this.err.haic) e2 |= 0x08;
      if (this.qMeas + 0.5 < this.qSetp && this.gates.every(g => !g.auto || g.w >= 249.5)) e2 |= 0x40;
      if (this.restartPulse > 0) e2 |= 0x80;
      if (this.err.generalDown) e3 |= 0x40;
      return [Math.min(255, Math.round(this.qMeas)), Math.min(255, Math.round(this.qSetp)),
        ...this.gates.map(g => Math.round(g.w) & 0xFF),
        lo(hAn), hi(hAn), lo(hKat), hi(hKat), dil, flt, e1, e2, e3, e4];
    }

    // ------------------------------------------------ λήψη από τον Κεντρικό (byte-byte)
    receive(b) {
      if (!this.online) return;
      // αφαίρεση διπλών DLE (εκτός από το πρώτο DLE της κεφαλίδας)
      if (this.st !== 'idle') {
        if (b === DLE) {
          if (!this.pendingDle) { this.pendingDle = true; return; }
          this.pendingDle = false;
        } else if (this.pendingDle) {                       // μοναχικό DLE μέσα στο πλαίσιο = νέα αρχή
          this.pendingDle = false; this.resetParser(); this.st = 'add'; this.hcrc = crc8(0, DLE);
        }
      }
      switch (this.st) {
        case 'idle': if (b === DLE) { this.st = 'add'; this.hcrc = crc8(0, DLE); } return;
        case 'add': if (b !== ADDR) { this.resetParser(); return; } this.hcrc = crc8(this.hcrc, b); this.st = 'cmd'; return;
        case 'cmd': this.cmd = b; this.hcrc = crc8(this.hcrc, b); this.st = 'hcrc'; return;
        case 'hcrc':
          if (b !== this.hcrc) { this.stats.crcErr++; this.note('κεφαλίδα: λάθος CRC'); this.resetParser(); return; }
          this.stats.rx++;
          this.onHeader(this.cmd);
          return;
        case 'nob': this.nob = b; this.bcrc = crc16({ d: 0, e: 0 }, b); this.body = []; this.st = b ? 'dat' : 'end'; return;
        case 'dat': this.body.push(b); this.bcrc = crc16(this.bcrc, b); if (this.body.length >= this.nob) this.st = 'end'; return;
        case 'end': if (b !== ENDCHR) { this.resetParser(); return; } this.bcrc = crc16(this.bcrc, b); this.st = 'c1'; return;
        case 'c1': this.bcrc = crc16(this.bcrc, b); this.st = 'c2'; return;
        case 'c2':
          this.bcrc = crc16(this.bcrc, b);
          if (this.bcrc.d || this.bcrc.e) { this.stats.crcErr++; this.note('σώμα: λάθος CRC-16'); }
          else { this.bodyOk = true; this.applyItems(this.body); }
          this.resetParser();
          return;
      }
    }

    onHeader(cmd) {
      const dbf = !!(cmd & 0x08);
      // ACK αν ο Κεντρικός ξαναστέλνει κεφαλίδα για σώμα που ήδη πήραμε, αλλιώς NAK για να το στείλει
      const reply = dbf ? (this.bodyOk ? ACK : NAK) : ACK;
      if (reply === ACK) this.bodyOk = false;
      const expectBody = dbf && reply === NAK;
      this.resetParser();
      if (expectBody) this.st = 'nob';
      this.reply(reply);
    }

    reply(cmd) {
      const out = [];
      const put = (v, stuff) => { out.push(v); if (stuff && v === DLE) out.push(v); };
      let c = crc8(0, DLE); put(DLE, false);
      c = crc8(c, ADDR); put(ADDR, true);
      c = crc8(c, cmd); put(cmd, true);
      put(c, true);
      const data = this.dataBlock();
      let k = crc16({ d: 0, e: 0 }, data.length); put(data.length, true);
      for (const v of data) { k = crc16(k, v); put(v, true); }
      k = crc16(k, ENDCHR); put(ENDCHR, true);
      k = crc16(crc16(k, 0), 0);                       // «επαυξημένο» CRC, όπως το CHKEND του Κεντρικού
      put(k.d, true); put(k.e, true);
      this.stats.tx++;
      this.send(out);
    }

    applyItems(body) {
      for (let i = 0; i + 2 < body.length; i += 3) {
        const name = PARAMS[body[i]], val = body[i + 1] | ((body[i + 2] & 0x7F) << 8);
        if (!name) continue;
        const r = LocalRTU.LIMITS[name];
        if (r && (val < r[0] || val > r[1])) {         // π.χ. μηδενικά από άδεια EEPROM του Κεντρικού
          this.stats.rejected = (this.stats.rejected || 0) + 1;
          this.note(`απορρίφθηκε ${name} = ${val} (όρια ${r[0]}–${r[1]})`);
          continue;
        }
        this.p[name] = val; this.stats.params++;
        if (name === 'QSETP2') { this.qSetp = val; this.controlTimer = 0; }
        if (name === 'FLTSTA') for (const g of this.gates) g.fault = false;     // αναγνώριση σφαλμάτων
        this.note(`παράμετρος ${name} = ${val}`);
      }
    }

    note(s) { this.log.push(s); if (this.log.length > 50) this.log.shift(); }
    restart() { this.restartPulse = 3; this.bodyOk = false; this.note('επανεκκίνηση Τοπικού'); }
  }

  LocalRTU.crc8 = crc8; LocalRTU.crc16 = crc16;
  LocalRTU.K_TRUE = 12;          // «φυσική» σταθερά παροχής θύρας (K = 192/16, η αρχική τιμή του Κεντρικού)
  // Όρια παραμέτρων: KAPPA, Q_DEAD, SLACK, W_20 όπως τα ελέγχει το PARAME.MAC. Τα υπόλοιπα κατά το πλήθος ψηφίων.
  LocalRTU.LIMITS = { KAPPA: [176, 208], Q_DEAD: [0, 5], SLACK: [1, 6], W_20: [1, 29], MAXBUF: [1, 99],
    H_KMAX: [1, 999], OFFANA: [1, 999], CNT_ME: [1, 99], RUNCON: [1, 9] };
  root.LocalRTU = LocalRTU;
  if (typeof module !== 'undefined') module.exports = LocalRTU;
})(typeof window !== 'undefined' ? window : globalThis);
