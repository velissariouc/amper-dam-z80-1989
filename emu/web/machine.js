// machine.js — Το ερμάριο του Κεντρικού Υπολογιστή (AMPER, 1988-89)
//
//   Κάρτα CPU   : Z80 3,6864 MHz, CTC 40-43h, PIO 44-47h, SIO 48-4Bh
//                  SIO A (48/49) = κονσόλα αποσφαλμάτωσης, SIO B (4A/4B) = τερματικό VT100
//   Κάρτα SAFETY: CTC 20-23h, SIO 24-27h, PIO 28-2Bh
//                  SIO A (24/25) = γραμμή προς Τοπικό (1200 8E1), SIO B (26/27) = εκτυπωτής
//   Μνήμη       : EPROM 0000-7FFF, RAM 8000-BFFF, μη πτητική (EEPROM) C000-DFFF
(function (root) {
  'use strict';
  const Z80 = root.Z80 || (typeof require !== 'undefined' ? require('./z80.js') : null);
  const CLOCK = 3686400;

  // ------------------------------------------------------------------ CTC
  class CTCChannel {
    constructor(ctc, n) { this.ctc = ctc; this.n = n; this.ctrl = 0; this.tc = 256; this.running = false; this.expectTC = false; this.acc = 0; }
    write(v) {
      if (this.expectTC) { this.tc = v || 256; this.expectTC = false; this.running = true; this.acc = 0; this.ctc.changed(); return; }
      if (v & 1) {                                  // λέξη ελέγχου
        this.ctrl = v;
        if (v & 2) this.running = false;            // software reset
        if (v & 4) this.expectTC = true;
        this.ctc.changed();
      } else if (this.n === 0) this.ctc.vector = v & 0xF8;   // διάνυσμα (μόνο κανάλι 0)
    }
    get prescale() { return (this.ctrl & 0x20) ? 256 : 16; }
    get counterMode() { return !!(this.ctrl & 0x40); }
    get period() { return this.prescale * this.tc; }     // κύκλοι CPU ανά μηδενισμό (timer mode)
    tick(c) {
      if (!this.running || this.counterMode) return;
      this.acc += c;
      const per = this.period;
      while (this.acc >= per) { this.acc -= per; if (this.ctrl & 0x80) this.ctc.pending[this.n] = true; }
    }
  }
  class CTC {
    constructor(name) { this.name = name; this.vector = 0; this.ch = [0, 1, 2, 3].map(n => new CTCChannel(this, n)); this.pending = [false, false, false, false]; this.listeners = []; }
    write(n, v) { this.ch[n].write(v); }
    read(n) { return 0; }
    tick(c) { for (const ch of this.ch) ch.tick(c); }
    changed() { for (const f of this.listeners) f(); }
  }

  // ------------------------------------------------------------------ SIO
  class SIOChannel {
    constructor(name, clockSrc) {
      this.name = name; this.clockSrc = clockSrc;          // κανάλι CTC που δίνει το ρολόι baud
      this.wr = new Uint8Array(8); this.ptr = 0;
      this.rxFifo = []; this.rxQueue = []; this.rxTimer = 0; this.overrun = false;
      this.txBusy = 0; this.txByte = null; this.txBuf = null; this.onTx = null; this.allSent = true;
    }
    // κύκλοι CPU ανά χαρακτήρα, από το CTC (x16) και το WR4 (parity, stop bits)
    charCycles() {
      const ch = this.clockSrc;
      const per = ch && ch.running ? ch.period : 16 * 3;
      const bitCycles = per * ((this.wr[4] & 0xC0) === 0x40 ? 16 : (this.wr[4] & 0xC0) === 0x80 ? 32 : (this.wr[4] & 0xC0) === 0xC0 ? 64 : 1);
      const stop = ((this.wr[4] >> 2) & 3) === 3 ? 2 : 1;
      const bits = 1 + 8 + (this.wr[4] & 1 ? 1 : 0) + stop;
      return bitCycles * bits;
    }
    get baud() { return Math.round(CLOCK / (this.charCycles() / (1 + 8 + (this.wr[4] & 1 ? 1 : 0) + (((this.wr[4] >> 2) & 3) === 3 ? 2 : 1)))); }
    writeCtrl(v) {
      if (this.ptr === 0) {
        this.ptr = v & 7;
        const cmd = (v >> 3) & 7;
        if (cmd === 3) { this.rxFifo = []; this.overrun = false; this.wr.fill(0); this.ptr = 0; }   // channel reset
        if (cmd === 6) this.overrun = false;                                                         // error reset
        this.wr[0] = v;
      } else { this.wr[this.ptr] = v; this.ptr = 0; }
    }
    readCtrl() {
      const p = this.ptr; this.ptr = 0;
      if (p === 1) return (this.allSent ? 1 : 0) | (this.overrun ? 0x20 : 0);
      if (p === 2) return 0;
      // RR0: b0 Rx available, b2 Tx empty, b3 DCD, b5 CTS
      return (this.rxFifo.length ? 1 : 0) | (this.txBuf !== null ? 0 : 4) | 0x08 | 0x20;
    }
    // Όπως στο Z80 SIO: buffer 1 χαρακτήρα + shift register. Το RR0 bit 2 (Tx empty) αφορά τον buffer.
    // Εγγραφή με γεμάτο buffer σβήνει τον χαρακτήρα που περίμενε (όπως στο πραγματικό chip).
    writeData(v) {
      this.allSent = false;
      if (this.txBusy > 0) { if (this.txBuf !== null) this.txLost = (this.txLost || 0) + 1; this.txBuf = v; return; }
      this.txByte = v; this.txBusy = this.charCycles();
    }
    readData() { return this.rxFifo.length ? this.rxFifo.shift() : 0; }
    // από έξω (τερματικό, Τοπικός): χαρακτήρες στη γραμμή, παραδίδονται με ρυθμό baud
    receive(bytes) { for (const b of bytes) this.rxQueue.push(b & 0xFF); }
    tick(c) {
      if (this.txBusy > 0) {
        this.txBusy -= c;
        if (this.txBusy <= 0) {
          const b = this.txByte; this.txByte = null; this.txBusy = 0;
          if (this.onTx) this.onTx(b);
          if (this.txBuf !== null) { this.txByte = this.txBuf; this.txBuf = null; this.txBusy = this.charCycles(); }
          else this.allSent = true;
        }
      }
      if (this.rxQueue.length) {
        this.rxTimer -= c;
        if (this.rxTimer <= 0) {
          const b = this.rxQueue.shift();
          if ((this.wr[3] & 1) || this.wr[3] === 0) {      // receiver enable (ή πριν την αρχικοποίηση)
            if (this.rxFifo.length >= 3) this.overrun = true; else this.rxFifo.push(b);
          }
          this.rxTimer = this.charCycles();
        }
      } else if (this.rxTimer > 0) this.rxTimer = Math.max(0, this.rxTimer - c);
    }
  }

  // ------------------------------------------------------------------ Machine
  class Machine {
    constructor(romBytes, opts = {}) {
      this.mem = new Uint8Array(0x10000);
      this.mem.set(romBytes.subarray(0, Math.min(romBytes.length, 0x8000)));
      for (let a = romBytes.length; a < 0x8000; a++) this.mem[a] = 0xFF;
      this.nvram = opts.nvram || null;                    // Uint8Array(0x2000) για C000-DFFF
      if (this.nvram) this.mem.set(this.nvram, 0xC000);
      this.onNvramWrite = opts.onNvramWrite || null;

      this.ctc = new CTC('CPU'); this.sctc = new CTC('SAFETY');
      this.sioA = new SIOChannel('console', this.ctc.ch[0]);
      this.sioB = new SIOChannel('terminal', this.ctc.ch[1]);
      this.ssioA = new SIOChannel('line', this.sctc.ch[0]);
      this.ssioB = new SIOChannel('printer', this.sctc.ch[1]);
      this.pio = { a: 0, b: 0, sa: 0, sb: 0 };
      this.watchdog = { toggles: 0, last: 0 };
      this.inService = [];                                 // κανάλια CTC σε εξυπηρέτηση (daisy chain)
      this.unknownPorts = new Set();
      this.cpu = new Z80({
        read: a => this.mem[a],
        write: (a, v) => {
          if (a < 0x8000) return;                          // EPROM
          this.mem[a] = v;
          if (a >= 0xC000 && a < 0xE000 && this.nvram) { this.nvram[a - 0xC000] = v; if (this.onNvramWrite) this.onNvramWrite(); }
        },
        in: p => this.portIn(p & 0xFF),
        out: (p, v) => this.portOut(p & 0xFF, v),
        reti: () => { this.inService.sort((x, y) => x - y); this.inService.shift(); },
      });
      this.cycles = 0;
    }

    portIn(p) {
      switch (p) {
        case 0x48: return this.sioA.readData(); case 0x49: return this.sioA.readCtrl();
        case 0x4A: return this.sioB.readData(); case 0x4B: return this.sioB.readCtrl();
        case 0x24: return this.ssioA.readData(); case 0x25: return this.ssioA.readCtrl();
        case 0x26: return this.ssioB.readData(); case 0x27: return this.ssioB.readCtrl();
        case 0x40: case 0x41: case 0x42: case 0x43: return this.ctc.read(p & 3);
        case 0x20: case 0x21: case 0x22: case 0x23: return this.sctc.read(p & 3);
        case 0x44: return this.pio.a; case 0x46: return this.pio.b;
        case 0x28: return this.pio.sa; case 0x2A: return this.pio.sb;
        default: this.unknownPorts.add('in ' + p.toString(16)); return 0xFF;
      }
    }
    portOut(p, v) {
      switch (p) {
        case 0x48: this.sioA.writeData(v); return; case 0x49: this.sioA.writeCtrl(v); return;
        case 0x4A: this.sioB.writeData(v); return; case 0x4B: this.sioB.writeCtrl(v); return;
        case 0x24: this.ssioA.writeData(v); return; case 0x25: this.ssioA.writeCtrl(v); return;
        case 0x26: this.ssioB.writeData(v); return; case 0x27: this.ssioB.writeCtrl(v); return;
        case 0x40: case 0x41: case 0x42: case 0x43: this.ctc.write(p & 3, v); return;
        case 0x20: case 0x21: case 0x22: case 0x23: this.sctc.write(p & 3, v); return;
        case 0x46:                                          // PIO B: watchdog (bit 5 εναλλάσσεται)
          if ((v ^ this.pio.b) & 0x20) { this.watchdog.toggles++; this.watchdog.last = this.cycles; }
          this.pio.b = v; return;
        case 0x44: this.pio.a = v; return; case 0x28: this.pio.sa = v; return; case 0x2A: this.pio.sb = v; return;
        case 0x45: case 0x47: case 0x29: case 0x2B: return;   // λέξεις ελέγχου PIO
        default: this.unknownPorts.add('out ' + p.toString(16));
      }
    }

    // Διακοπές της CTC της κάρτας CPU (κανάλι 0 = υψηλότερη προτεραιότητα)
    checkInterrupts() {
      const pend = this.ctc.pending;
      for (let n = 0; n < 4; n++) {
        if (!pend[n]) continue;
        if (this.inService.some(s => s <= n)) return;      // υψηλότερη ή ίδια σε εξυπηρέτηση
        if (this.cpu.interrupt(this.ctc.vector | (n << 1))) { pend[n] = false; this.inService.push(n); }
        return;
      }
    }

    run(cycles) {
      const end = this.cycles + cycles;
      const cpu = this.cpu;
      while (this.cycles < end) {
        const c = cpu.step();
        this.cycles += c;
        this.ctc.tick(c); this.sctc.tick(c);
        this.sioA.tick(c); this.sioB.tick(c); this.ssioA.tick(c); this.ssioB.tick(c);
        if (cpu.iff1) this.checkInterrupts();
      }
    }
  }

  Machine.CLOCK = CLOCK;
  root.VeriaMachine = Machine;
  if (typeof module !== 'undefined') module.exports = Machine;
})(typeof window !== 'undefined' ? window : globalThis);
