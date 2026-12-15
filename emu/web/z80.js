// z80.js — Πυρήνας Zilog Z80 για τον εξομοιωτή του Κεντρικού (VERIA)
// Γραμμένος για το έργο αυτό. Υποστηρίζει όλες τις τεκμηριωμένες εντολές (και τις βασικές
// μη τεκμηριωμένες: IXH/IXL/IYH/IYL, SLL), IM 0/1/2, NMI, HALT, και αναφέρει τα RETI.
//
// Χρήση:  const cpu = new Z80({ read(a), write(a,v), in(port), out(port,v), reti() });
//         cpu.step()  -> εκτελεί μία εντολή, επιστρέφει κύκλους T
//         cpu.interrupt(vectorByte) -> αίτηση INT (επιστρέφει true αν έγινε δεκτή)
(function (root) {
  'use strict';

  const FS = 0x80, FZ = 0x40, F5 = 0x20, FH = 0x10, F3 = 0x08, FPV = 0x04, FN = 0x02, FC = 0x01;

  // Προϋπολογισμένοι πίνακες σημαιών
  const SZ = new Uint8Array(256), SZP = new Uint8Array(256), PARITY = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    let p = 0; for (let b = 0; b < 8; b++) if (i & (1 << b)) p++;
    PARITY[i] = (p & 1) ? 0 : FPV;
    SZ[i] = (i ? (i & FS) : FZ) | (i & (F5 | F3));
    SZP[i] = SZ[i] | PARITY[i];
  }

  // Κύκλοι βασικών εντολών (χωρίς πρόθεμα)
  const CYC = [
    4,10,7,6,4,4,7,4,4,11,7,6,4,4,7,4, 8,10,7,6,4,4,7,4,12,11,7,6,4,4,7,4,
    7,10,16,6,4,4,7,4,7,11,16,6,4,4,7,4, 7,10,13,6,11,11,10,4,7,11,13,6,4,4,7,4,
    4,4,4,4,4,4,7,4,4,4,4,4,4,4,7,4, 4,4,4,4,4,4,7,4,4,4,4,4,4,4,7,4,
    4,4,4,4,4,4,7,4,4,4,4,4,4,4,7,4, 7,7,7,7,7,7,4,7,4,4,4,4,4,4,7,4,
    4,4,4,4,4,4,7,4,4,4,4,4,4,4,7,4, 4,4,4,4,4,4,7,4,4,4,4,4,4,4,7,4,
    4,4,4,4,4,4,7,4,4,4,4,4,4,4,7,4, 4,4,4,4,4,4,7,4,4,4,4,4,4,4,7,4,
    5,10,10,10,10,11,7,11,5,10,10,0,10,17,7,11, 5,10,10,11,10,11,7,11,5,4,10,11,10,0,7,11,
    5,10,10,19,10,11,7,11,5,4,10,4,10,0,7,11, 5,10,10,4,10,11,7,11,5,6,10,4,10,0,7,11];

  class Z80 {
    constructor(bus) {
      this.bus = bus;
      this.reset();
    }

    reset() {
      this.a = 0xFF; this.f = 0xFF; this.b = 0; this.c = 0; this.d = 0; this.e = 0; this.h = 0; this.l = 0;
      this.a_ = 0; this.f_ = 0; this.b_ = 0; this.c_ = 0; this.d_ = 0; this.e_ = 0; this.h_ = 0; this.l_ = 0;
      this.ix = 0xFFFF; this.iy = 0xFFFF; this.sp = 0xFFFF; this.pc = 0; this.i = 0; this.r = 0;
      this.iff1 = 0; this.iff2 = 0; this.im = 0; this.halted = false; this.eiDelay = false;
      this.cycles = 0;
    }

    // ---------- βοηθητικά μνήμης ----------
    rb(a) { return this.bus.read(a & 0xFFFF); }
    wb(a, v) { this.bus.write(a & 0xFFFF, v & 0xFF); }
    rw(a) { return this.rb(a) | (this.rb(a + 1) << 8); }
    ww(a, v) { this.wb(a, v); this.wb(a + 1, v >> 8); }
    fetch() { const v = this.rb(this.pc); this.pc = (this.pc + 1) & 0xFFFF; return v; }
    fetchw() { const v = this.rw(this.pc); this.pc = (this.pc + 2) & 0xFFFF; return v; }
    push(v) { this.sp = (this.sp - 2) & 0xFFFF; this.ww(this.sp, v); }
    pop() { const v = this.rw(this.sp); this.sp = (this.sp + 2) & 0xFFFF; return v; }
    incR() { this.r = (this.r & 0x80) | ((this.r + 1) & 0x7F); }

    get bc() { return (this.b << 8) | this.c; } set bc(v) { this.b = (v >> 8) & 0xFF; this.c = v & 0xFF; }
    get de() { return (this.d << 8) | this.e; } set de(v) { this.d = (v >> 8) & 0xFF; this.e = v & 0xFF; }
    get hl() { return (this.h << 8) | this.l; } set hl(v) { this.h = (v >> 8) & 0xFF; this.l = v & 0xFF; }
    get af() { return (this.a << 8) | this.f; } set af(v) { this.a = (v >> 8) & 0xFF; this.f = v & 0xFF; }

    // ---------- ALU 8 bit ----------
    add8(v, carry) {
      const c = carry ? (this.f & FC) : 0, r = this.a + v + c;
      this.f = SZ[r & 0xFF] | ((r >> 8) & FC) | ((this.a ^ v ^ r) & FH) |
        ((((this.a ^ ~v) & (this.a ^ r)) & 0x80) ? FPV : 0);
      this.a = r & 0xFF;
    }
    sub8(v, carry, store = true) {
      const c = carry ? (this.f & FC) : 0, r = this.a - v - c;
      const f = (SZ[r & 0xFF] & ~(F5 | F3)) | ((r >> 8) & FC) | FN | ((this.a ^ v ^ r) & FH) |
        ((((this.a ^ v) & (this.a ^ r)) & 0x80) ? FPV : 0);
      if (store) { this.a = r & 0xFF; this.f = f | (this.a & (F5 | F3)); }
      else this.f = f | (v & (F5 | F3));            // CP: F5/F3 από τον τελεστέο
    }
    and8(v) { this.a &= v; this.f = SZP[this.a] | FH; }
    xor8(v) { this.a = (this.a ^ v) & 0xFF; this.f = SZP[this.a]; }
    or8(v) { this.a = (this.a | v) & 0xFF; this.f = SZP[this.a]; }
    alu(op, v) {
      switch (op) {
        case 0: this.add8(v, false); break; case 1: this.add8(v, true); break;
        case 2: this.sub8(v, false); break; case 3: this.sub8(v, true); break;
        case 4: this.and8(v); break; case 5: this.xor8(v); break;
        case 6: this.or8(v); break; case 7: this.sub8(v, false, false); break;
      }
    }
    inc8(v) {
      const r = (v + 1) & 0xFF;
      this.f = (this.f & FC) | SZ[r] | (r === 0x80 ? FPV : 0) | ((r & 0x0F) === 0 ? FH : 0);
      return r;
    }
    dec8(v) {
      const r = (v - 1) & 0xFF;
      this.f = (this.f & FC) | SZ[r] | FN | (r === 0x7F ? FPV : 0) | ((r & 0x0F) === 0x0F ? FH : 0);
      return r;
    }
    // ---------- ALU 16 bit ----------
    add16(a, b) {
      const r = a + b;
      this.f = (this.f & (FS | FZ | FPV)) | ((r >> 16) & FC) | (((a ^ b ^ r) >> 8) & FH) | ((r >> 8) & (F5 | F3));
      return r & 0xFFFF;
    }
    adc16(v) {
      const hl = this.hl, c = this.f & FC, r = hl + v + c;
      this.f = ((r >> 8) & (FS | F5 | F3)) | ((r & 0xFFFF) ? 0 : FZ) | ((r >> 16) & FC) |
        (((hl ^ v ^ r) >> 8) & FH) | ((((hl ^ ~v) & (hl ^ r)) & 0x8000) ? FPV : 0);
      this.hl = r & 0xFFFF;
    }
    sbc16(v) {
      const hl = this.hl, c = this.f & FC, r = hl - v - c;
      this.f = ((r >> 8) & (FS | F5 | F3)) | ((r & 0xFFFF) ? 0 : FZ) | ((r >> 16) & FC) | FN |
        (((hl ^ v ^ r) >> 8) & FH) | ((((hl ^ v) & (hl ^ r)) & 0x8000) ? FPV : 0);
      this.hl = r & 0xFFFF;
    }
    // ---------- περιστροφές / ολισθήσεις (CB) ----------
    rot(op, v) {
      let r, c;
      switch (op) {
        case 0: c = v >> 7; r = ((v << 1) | c) & 0xFF; break;                 // RLC
        case 1: c = v & 1; r = ((v >> 1) | (c << 7)) & 0xFF; break;          // RRC
        case 2: c = v >> 7; r = ((v << 1) | (this.f & FC)) & 0xFF; break;    // RL
        case 3: c = v & 1; r = ((v >> 1) | ((this.f & FC) << 7)) & 0xFF; break; // RR
        case 4: c = v >> 7; r = (v << 1) & 0xFF; break;                       // SLA
        case 5: c = v & 1; r = ((v >> 1) | (v & 0x80)) & 0xFF; break;        // SRA
        case 6: c = v >> 7; r = ((v << 1) | 1) & 0xFF; break;                 // SLL (μη τεκμ.)
        default: c = v & 1; r = v >> 1; break;                                 // SRL
      }
      this.f = SZP[r] | c;
      return r;
    }

    cond(cc) {
      switch (cc) {
        case 0: return !(this.f & FZ); case 1: return !!(this.f & FZ);
        case 2: return !(this.f & FC); case 3: return !!(this.f & FC);
        case 4: return !(this.f & FPV); case 5: return !!(this.f & FPV);
        case 6: return !(this.f & FS); default: return !!(this.f & FS);
      }
    }

    // Καταχωρητές κατά δείκτη 0..7 = B C D E H L (HL) A. Με πρόθεμα DD/FD το H/L γίνεται IXH/IXL.
    getR(i, xy) {
      switch (i) {
        case 0: return this.b; case 1: return this.c; case 2: return this.d; case 3: return this.e;
        case 4: return xy ? (this[xy] >> 8) : this.h;
        case 5: return xy ? (this[xy] & 0xFF) : this.l;
        case 7: return this.a;
      }
      throw new Error('getR 6');
    }
    setR(i, v, xy) {
      v &= 0xFF;
      switch (i) {
        case 0: this.b = v; break; case 1: this.c = v; break; case 2: this.d = v; break; case 3: this.e = v; break;
        case 4: if (xy) this[xy] = (this[xy] & 0xFF) | (v << 8); else this.h = v; break;
        case 5: if (xy) this[xy] = (this[xy] & 0xFF00) | v; else this.l = v; break;
        case 7: this.a = v; break;
        default: throw new Error('setR 6');
      }
    }
    getRP(i, xy) { switch (i) { case 0: return this.bc; case 1: return this.de; case 2: return xy ? this[xy] : this.hl; default: return this.sp; } }
    setRP(i, v, xy) { v &= 0xFFFF; switch (i) { case 0: this.bc = v; break; case 1: this.de = v; break; case 2: if (xy) this[xy] = v; else this.hl = v; break; default: this.sp = v; } }
    getRP2(i, xy) { return i === 3 ? this.af : this.getRP(i, xy); }
    setRP2(i, v, xy) { if (i === 3) this.af = v & 0xFFFF; else this.setRP(i, v, xy); }

    // ---------- αιτήσεις διακοπών ----------
    // vector: byte που βάζει η περιφερειακή στον δίαυλο (IM2). Επιστρέφει true αν έγινε δεκτή.
    interrupt(vector) {
      if (!this.iff1 || this.eiDelay) return false;
      if (this.halted) { this.halted = false; this.pc = (this.pc + 1) & 0xFFFF; }
      this.iff1 = this.iff2 = 0; this.incR();
      if (this.im === 2) { this.push(this.pc); this.pc = this.rw((this.i << 8) | (vector & 0xFE)); this.cycles += 19; }
      else if (this.im === 1) { this.push(this.pc); this.pc = 0x38; this.cycles += 13; }
      else { this.push(this.pc); this.pc = vector & 0x38; this.cycles += 13; }   // IM0: υποθέτουμε RST
      return true;
    }
    nmi() {
      if (this.halted) { this.halted = false; this.pc = (this.pc + 1) & 0xFFFF; }
      this.iff2 = this.iff1; this.iff1 = 0; this.push(this.pc); this.pc = 0x66; this.cycles += 11;
    }

    // ---------- εκτέλεση μίας εντολής ----------
    step() {
      this.eiDelay = false;
      if (this.halted) { this.incR(); this.cycles += 4; return 4; }
      const start = this.cycles;
      this.incR();
      const op = this.fetch();
      this.exec(op, null);
      return this.cycles - start;
    }

    exec(op, xy) {
      // xy: null, 'ix' ή 'iy' (πρόθεμα DD/FD)
      let t = CYC[op];
      const x = op >> 6, y = (op >> 3) & 7, z = op & 7, p = y >> 1, q = y & 1;
      const idx = () => {                      // διεύθυνση (HL) ή (IX+d)
        if (!xy) return this.hl;
        const d = this.fetch(); t += 8; return (this[xy] + ((d << 24) >> 24)) & 0xFFFF;
      };

      if (x === 1) {                           // LD r,r'  /  HALT
        if (op === 0x76) { this.halted = true; this.pc = (this.pc - 1) & 0xFFFF; this.cycles += 4; return; }
        if (z === 6) this.setR(y, this.rb(idx()), null);
        else if (y === 6) this.wb(idx(), this.getR(z, null));
        else this.setR(y, this.getR(z, xy), xy);
        this.cycles += t; return;
      }
      if (x === 2) {                           // ALU A,r
        this.alu(y, z === 6 ? this.rb(idx()) : this.getR(z, xy));
        this.cycles += t; return;
      }

      switch (op) {
        case 0x00: break;                                                        // NOP
        case 0x01: case 0x11: case 0x21: case 0x31: this.setRP(p, this.fetchw(), xy); break;
        case 0x02: this.wb(this.bc, this.a); break;
        case 0x12: this.wb(this.de, this.a); break;
        case 0x22: this.ww(this.fetchw(), this.getRP(2, xy)); break;
        case 0x32: this.wb(this.fetchw(), this.a); break;
        case 0x0A: this.a = this.rb(this.bc); break;
        case 0x1A: this.a = this.rb(this.de); break;
        case 0x2A: this.setRP(2, this.rw(this.fetchw()), xy); break;
        case 0x3A: this.a = this.rb(this.fetchw()); break;
        case 0x03: case 0x13: case 0x23: case 0x33: this.setRP(p, this.getRP(p, xy) + 1, xy); break;
        case 0x0B: case 0x1B: case 0x2B: case 0x3B: this.setRP(p, this.getRP(p, xy) - 1, xy); break;
        case 0x09: case 0x19: case 0x29: case 0x39: this.setRP(2, this.add16(this.getRP(2, xy), this.getRP(p, xy)), xy); break;
        case 0x04: case 0x0C: case 0x14: case 0x1C: case 0x24: case 0x2C: case 0x3C:
          this.setR(y, this.inc8(this.getR(y, xy)), xy); break;
        case 0x05: case 0x0D: case 0x15: case 0x1D: case 0x25: case 0x2D: case 0x3D:
          this.setR(y, this.dec8(this.getR(y, xy)), xy); break;
        case 0x34: { const a = idx(); t += xy ? -4 : 0; this.wb(a, this.inc8(this.rb(a))); break; }
        case 0x35: { const a = idx(); t += xy ? -4 : 0; this.wb(a, this.dec8(this.rb(a))); break; }
        case 0x06: case 0x0E: case 0x16: case 0x1E: case 0x26: case 0x2E: case 0x3E:
          this.setR(y, this.fetch(), xy); break;
        case 0x36: { const a = idx(); t += xy ? -3 : 0; this.wb(a, this.fetch()); break; }
        case 0x07: { const c = this.a >> 7; this.a = ((this.a << 1) | c) & 0xFF; this.f = (this.f & (FS | FZ | FPV)) | (this.a & (F5 | F3)) | c; break; }
        case 0x0F: { const c = this.a & 1; this.a = (this.a >> 1) | (c << 7); this.f = (this.f & (FS | FZ | FPV)) | (this.a & (F5 | F3)) | c; break; }
        case 0x17: { const c = this.a >> 7; this.a = ((this.a << 1) | (this.f & FC)) & 0xFF; this.f = (this.f & (FS | FZ | FPV)) | (this.a & (F5 | F3)) | c; break; }
        case 0x1F: { const c = this.a & 1; this.a = (this.a >> 1) | ((this.f & FC) << 7); this.f = (this.f & (FS | FZ | FPV)) | (this.a & (F5 | F3)) | c; break; }
        case 0x08: { let v = this.a; this.a = this.a_; this.a_ = v; v = this.f; this.f = this.f_; this.f_ = v; break; }
        case 0x10: { const d = this.fetch(); this.b = (this.b - 1) & 0xFF; if (this.b) { this.pc = (this.pc + ((d << 24) >> 24)) & 0xFFFF; t = 13; } break; }
        case 0x18: { const d = this.fetch(); this.pc = (this.pc + ((d << 24) >> 24)) & 0xFFFF; break; }
        case 0x20: case 0x28: case 0x30: case 0x38: {
          const d = this.fetch();
          if (this.cond(y - 4)) { this.pc = (this.pc + ((d << 24) >> 24)) & 0xFFFF; t = 12; }
          break;
        }
        case 0x27: {                                                             // DAA
          let a = this.a, corr = 0, c = this.f & FC;
          if ((this.f & FH) || (a & 0x0F) > 9) corr |= 0x06;
          if (c || a > 0x99) { corr |= 0x60; c = FC; }
          const n = this.f & FN;
          const r = n ? (a - corr) & 0xFF : (a + corr) & 0xFF;
          const h = n ? ((this.f & FH) && (a & 0x0F) < 6 ? FH : 0) : ((a & 0x0F) > 9 ? FH : 0);
          this.a = r; this.f = SZP[r] | n | c | h; break;
        }
        case 0x2F: this.a ^= 0xFF; this.f = (this.f & (FS | FZ | FPV | FC)) | FH | FN | (this.a & (F5 | F3)); break;
        case 0x37: this.f = (this.f & (FS | FZ | FPV)) | FC | (this.a & (F5 | F3)); break;
        case 0x3F: { const c = this.f & FC; this.f = (this.f & (FS | FZ | FPV)) | (c ? FH : FC) | (this.a & (F5 | F3)); break; }

        // ---- x = 3 ----
        case 0xC0: case 0xC8: case 0xD0: case 0xD8: case 0xE0: case 0xE8: case 0xF0: case 0xF8:
          if (this.cond(y)) { this.pc = this.pop(); t = 11; } break;
        case 0xC1: case 0xD1: case 0xE1: case 0xF1: this.setRP2(p, this.pop(), xy); break;
        case 0xC9: this.pc = this.pop(); break;
        case 0xD9: {                                                              // EXX
          let v;
          v = this.b; this.b = this.b_; this.b_ = v; v = this.c; this.c = this.c_; this.c_ = v;
          v = this.d; this.d = this.d_; this.d_ = v; v = this.e; this.e = this.e_; this.e_ = v;
          v = this.h; this.h = this.h_; this.h_ = v; v = this.l; this.l = this.l_; this.l_ = v; break;
        }
        case 0xE9: this.pc = this.getRP(2, xy); break;
        case 0xF9: this.sp = this.getRP(2, xy); break;
        case 0xC2: case 0xCA: case 0xD2: case 0xDA: case 0xE2: case 0xEA: case 0xF2: case 0xFA: {
          const a = this.fetchw(); if (this.cond(y)) this.pc = a; break;
        }
        case 0xC3: this.pc = this.fetchw(); break;
        case 0xD3: this.bus.out(this.fetch(), this.a); break;                     // OUT (n),A
        case 0xDB: this.a = this.bus.in(this.fetch()) & 0xFF; break;               // IN A,(n)
        case 0xE3: { const v = this.rw(this.sp); this.ww(this.sp, this.getRP(2, xy)); this.setRP(2, v, xy); break; }
        case 0xEB: { const v = this.de; this.de = this.hl; this.hl = v; break; }
        case 0xF3: this.iff1 = this.iff2 = 0; break;                              // DI
        case 0xFB: this.iff1 = this.iff2 = 1; this.eiDelay = true; break;          // EI
        case 0xC4: case 0xCC: case 0xD4: case 0xDC: case 0xE4: case 0xEC: case 0xF4: case 0xFC: {
          const a = this.fetchw(); if (this.cond(y)) { this.push(this.pc); this.pc = a; t = 17; } break;
        }
        case 0xC5: case 0xD5: case 0xE5: case 0xF5: this.push(this.getRP2(p, xy)); break;
        case 0xCD: { const a = this.fetchw(); this.push(this.pc); this.pc = a; break; }
        case 0xC6: case 0xCE: case 0xD6: case 0xDE: case 0xE6: case 0xEE: case 0xF6: case 0xFE:
          this.alu(y, this.fetch()); break;
        case 0xC7: case 0xCF: case 0xD7: case 0xDF: case 0xE7: case 0xEF: case 0xF7: case 0xFF:
          this.push(this.pc); this.pc = y * 8; break;
        case 0xCB: this.execCB(xy); return;
        case 0xED: this.execED(); return;
        case 0xDD: case 0xFD: {
          this.incR();
          const next = this.fetch();
          this.cycles += 4;
          this.exec(next, op === 0xDD ? 'ix' : 'iy');
          return;
        }
        default: throw new Error('opcode ' + op.toString(16));
      }
      this.cycles += t;
    }

    execCB(xy) {
      let addr, op, t;
      if (xy) {                                  // DD CB d op
        const d = this.fetch(); op = this.fetch();
        addr = (this[xy] + ((d << 24) >> 24)) & 0xFFFF; t = 19;
      } else { this.incR(); op = this.fetch(); t = 8; }
      const x = op >> 6, y = (op >> 3) & 7, z = op & 7;
      const useMem = xy || z === 6;
      if (!xy && z === 6) { addr = this.hl; t = 15; }
      let v = useMem ? this.rb(addr) : this.getR(z, null);
      if (x === 1) {                             // BIT
        const r = v & (1 << y);
        this.f = (this.f & FC) | FH | (r ? (r & FS) : (FZ | FPV)) | ((useMem ? (addr >> 8) : v) & (F5 | F3));
        if (useMem) t = xy ? 16 : 12;
        this.cycles += t; return;
      }
      if (x === 0) v = this.rot(y, v);
      else if (x === 2) v &= ~(1 << y);
      else v |= (1 << y);
      if (useMem) { this.wb(addr, v); if (xy && z !== 6) this.setR(z, v, null); t = xy ? 19 : 15; }
      else this.setR(z, v, null);
      this.cycles += t;
    }

    execED() {
      this.incR();
      const op = this.fetch();
      const x = op >> 6, y = (op >> 3) & 7, z = op & 7, p = y >> 1, q = y & 1;
      let t = 8;
      if (x === 1) {
        switch (z) {
          case 0: { const v = this.bus.in(this.c) & 0xFF; if (y !== 6) this.setR(y, v, null); this.f = (this.f & FC) | SZP[v]; t = 12; break; }  // IN r,(C)
          case 1: this.bus.out(this.c, y === 6 ? 0 : this.getR(y, null)); t = 12; break;     // OUT (C),r
          case 2: if (q) this.adc16(this.getRP(p, null)); else this.sbc16(this.getRP(p, null)); t = 15; break;
          case 3: { const a = this.fetchw(); if (q) this.setRP(p, this.rw(a), null); else this.ww(a, this.getRP(p, null)); t = 20; break; }
          case 4: { const v = this.a; this.a = 0; this.sub8(v, false); break; }              // NEG
          case 5:                                                                             // RETN / RETI
            this.pc = this.pop(); this.iff1 = this.iff2; t = 14;
            if (y === 1 && this.bus.reti) this.bus.reti();
            break;
          case 6: this.im = [0, 0, 1, 2, 0, 0, 1, 2][y]; break;
          case 7:
            switch (y) {
              case 0: this.i = this.a; t = 9; break;                                          // LD I,A
              case 1: this.r = this.a; t = 9; break;                                          // LD R,A
              case 2: this.a = this.i; this.f = (this.f & FC) | SZ[this.a] | (this.iff2 ? FPV : 0); t = 9; break;
              case 3: this.a = this.r; this.f = (this.f & FC) | SZ[this.a] | (this.iff2 ? FPV : 0); t = 9; break;
              case 4: {                                                                       // RRD
                const m = this.rb(this.hl);
                this.wb(this.hl, ((this.a << 4) | (m >> 4)) & 0xFF);
                this.a = (this.a & 0xF0) | (m & 0x0F); this.f = (this.f & FC) | SZP[this.a]; t = 18; break;
              }
              case 5: {                                                                       // RLD
                const m = this.rb(this.hl);
                this.wb(this.hl, ((m << 4) | (this.a & 0x0F)) & 0xFF);
                this.a = (this.a & 0xF0) | (m >> 4); this.f = (this.f & FC) | SZP[this.a]; t = 18; break;
              }
              default: break;
            }
            break;
        }
        this.cycles += t; return;
      }
      if (x === 2 && z <= 3 && y >= 4) {                       // μπλοκ εντολές
        const inc = (y & 1) ? -1 : 1, rep = y >= 6;
        t = 16;
        switch (z) {
          case 0: {                                             // LDI/LDD/LDIR/LDDR
            const v = this.rb(this.hl); this.wb(this.de, v);
            this.hl = (this.hl + inc) & 0xFFFF; this.de = (this.de + inc) & 0xFFFF; this.bc = (this.bc - 1) & 0xFFFF;
            const n = (v + this.a) & 0xFF;
            this.f = (this.f & (FS | FZ | FC)) | (this.bc ? FPV : 0) | (n & F3) | ((n << 4) & F5);
            if (rep && this.bc) { this.pc = (this.pc - 2) & 0xFFFF; t = 21; }
            break;
          }
          case 1: {                                             // CPI/CPD/CPIR/CPDR
            const v = this.rb(this.hl), r = (this.a - v) & 0xFF;
            this.hl = (this.hl + inc) & 0xFFFF; this.bc = (this.bc - 1) & 0xFFFF;
            const h = (this.a ^ v ^ r) & FH, n = (r - (h ? 1 : 0)) & 0xFF;
            this.f = (this.f & FC) | (SZ[r] & ~(F5 | F3)) | h | FN | (this.bc ? FPV : 0) | (n & F3) | ((n << 4) & F5);
            if (rep && this.bc && r !== 0) { this.pc = (this.pc - 2) & 0xFFFF; t = 21; }
            break;
          }
          case 2: {                                             // INI/IND/INIR/INDR
            const v = this.bus.in(this.c) & 0xFF; this.wb(this.hl, v);
            this.hl = (this.hl + inc) & 0xFFFF; this.b = (this.b - 1) & 0xFF;
            this.f = SZ[this.b] | FN;
            if (rep && this.b) { this.pc = (this.pc - 2) & 0xFFFF; t = 21; }
            break;
          }
          case 3: {                                             // OUTI/OUTD/OTIR/OTDR
            const v = this.rb(this.hl); this.b = (this.b - 1) & 0xFF; this.bus.out(this.c, v);
            this.hl = (this.hl + inc) & 0xFFFF;
            this.f = SZ[this.b] | FN;
            if (rep && this.b) { this.pc = (this.pc - 2) & 0xFFFF; t = 21; }
            break;
          }
        }
        this.cycles += t; return;
      }
      this.cycles += t;                                          // άκυρες ED = NOP
    }
  }

  root.Z80 = Z80;
  if (typeof module !== 'undefined') module.exports = Z80;
})(typeof window !== 'undefined' ? window : globalThis);
