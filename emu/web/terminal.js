// terminal.js — Τερματικό VT100 με ελληνικά ELOT 927 (80×25), όπως το τερματικό του Κεντρικού.
//
// Ό,τι χρειάζεται το πρόγραμμα: ESC[l;cf / ESC[l;cH, ESC[2J, ESC[K, ESC[nM, ESC[m (0,1,5,7,22,25,27),
// ESC 7 / ESC 8, ESC ( x / ESC ) x, SO/SI (γραφικά DEC για πλαίσια), BEL, CR, LF, BS.
// Στο G0 οι κωδικοί a..x (61h-78h) εμφανίζονται ως ελληνικά κεφαλαία (ELOT 927).
(function (root) {
  'use strict';
  const ELOT = 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ';                     // a..x
  const DEC = { '`': '◆', a: '▒', f: '°', g: '±', j: '┘', k: '┐', l: '┌', m: '└', n: '┼', o: '⎺', p: '⎻',
    q: '─', r: '⎼', s: '⎽', t: '├', u: '┤', v: '┴', w: '┬', x: '│', y: '≤', z: '≥', '~': '·' };

  class Terminal {
    constructor(cols = 80, rows = 25) {
      this.cols = cols; this.rows = rows;
      this.onBell = null; this.dirty = true;
      this.reset();
    }
    reset() {
      this.cells = Array.from({ length: this.rows }, () => this.blankRow());
      this.x = 0; this.y = 0; this.attr = 0; this.saved = { x: 0, y: 0, attr: 0 };
      this.g = ['B', 'B']; this.gl = 0; this.state = 0; this.params = ''; this.inter = ''; this.dirty = true;
    }
    blankRow() { return Array.from({ length: this.cols }, () => ({ ch: ' ', a: 0 })); }

    glyph(code) {
      const set = this.g[this.gl];
      const ch = String.fromCharCode(code);
      if (set === '0') return DEC[ch] || ch;
      if (code >= 0x61 && code <= 0x78) return ELOT[code - 0x61];   // ELOT 927
      return ch;
    }
    put(code) {
      if (this.x >= this.cols) { this.x = 0; this.lf(); }
      this.cells[this.y][this.x] = { ch: this.glyph(code), a: this.attr };
      this.x++;
      this.dirty = true;
    }
    lf() { if (this.y < this.rows - 1) this.y++; else { this.cells.shift(); this.cells.push(this.blankRow()); } this.dirty = true; }

    write(bytes) { for (const b of bytes) this.feed(b & 0x7F); }
    feed(b) {
      // Οι χαρακτήρες ελέγχου εκτελούνται και μέσα σε ακολουθία ESC (όπως στο VT100)
      if (b < 0x20) {
        switch (b) {
          case 0x07: if (this.onBell) this.onBell(); return;
          case 0x08: if (this.x > 0) this.x--; return;
          case 0x09: this.x = Math.min(this.cols - 1, (this.x + 8) & ~7); return;
          case 0x0A: case 0x0B: case 0x0C: this.lf(); return;
          case 0x0D: this.x = 0; return;
          case 0x0E: this.gl = 1; return;      // SO
          case 0x0F: this.gl = 0; return;      // SI
          case 0x18: case 0x1A: this.state = 0; return;
          case 0x1B: this.state = 1; this.params = ''; this.inter = ''; return;
          default: return;
        }
      }
      if (b === 0x7F) return;
      const ch = String.fromCharCode(b);
      switch (this.state) {
        case 0: this.put(b); return;
        case 1:                                 // μετά το ESC
          if (ch === '[') { this.state = 2; return; }
          if (ch === '(' || ch === ')') { this.inter = ch; this.state = 3; return; }
          if (ch === '7') { this.saved = { x: this.x, y: this.y, attr: this.attr }; }
          else if (ch === '8') { ({ x: this.x, y: this.y, attr: this.attr } = this.saved); }
          else if (ch === 'c') this.reset();
          this.state = 0; return;
        case 3: this.g[this.inter === '(' ? 0 : 1] = ch; this.state = 0; return;
        case 2:                                 // CSI
          if ((b >= 0x30 && b <= 0x3F)) { this.params += ch; return; }
          this.csi(ch); this.state = 0; return;
      }
    }
    csi(fin) {
      const p = this.params.replace(/^\?/, '').split(';').map(v => (v === '' ? NaN : +v));
      const n = (i, d) => (isNaN(p[i]) || p[i] === 0 ? d : p[i]);
      switch (fin) {
        case 'H': case 'f': this.y = Math.min(this.rows - 1, n(0, 1) - 1); this.x = Math.min(this.cols - 1, n(1, 1) - 1); break;
        case 'A': this.y = Math.max(0, this.y - n(0, 1)); break;
        case 'B': this.y = Math.min(this.rows - 1, this.y + n(0, 1)); break;
        case 'C': this.x = Math.min(this.cols - 1, this.x + n(0, 1)); break;
        case 'D': this.x = Math.max(0, this.x - n(0, 1)); break;
        case 'J': {
          const m = isNaN(p[0]) ? 0 : p[0];
          if (m === 2) this.cells = this.cells.map(() => this.blankRow());
          else if (m === 0) { this.clearLine(this.x, this.cols); for (let y = this.y + 1; y < this.rows; y++) this.cells[y] = this.blankRow(); }
          else { this.clearLine(0, this.x + 1); for (let y = 0; y < this.y; y++) this.cells[y] = this.blankRow(); }
          break;
        }
        case 'K': {
          const m = isNaN(p[0]) ? 0 : p[0];
          if (m === 0) this.clearLine(this.x, this.cols); else if (m === 1) this.clearLine(0, this.x + 1); else this.clearLine(0, this.cols);
          break;
        }
        case 'M': for (let i = 0; i < n(0, 1); i++) { this.cells.splice(this.y, 1); this.cells.push(this.blankRow()); } break;
        case 'L': for (let i = 0; i < n(0, 1); i++) { this.cells.splice(this.y, 0, this.blankRow()); this.cells.pop(); } break;
        case 'm':
          for (const v of (this.params === '' ? [0] : p)) {
            const c = isNaN(v) ? 0 : v;
            if (c === 0) this.attr = 0; else if (c === 1) this.attr |= 1; else if (c === 4) this.attr |= 8;
            else if (c === 5) this.attr |= 2; else if (c === 7) this.attr |= 4;
            else if (c === 22) this.attr &= ~1; else if (c === 24) this.attr &= ~8;
            else if (c === 25) this.attr &= ~2; else if (c === 27) this.attr &= ~4;
          }
          break;
        case 's': this.saved = { x: this.x, y: this.y, attr: this.attr }; break;
        case 'u': ({ x: this.x, y: this.y, attr: this.attr } = this.saved); break;
      }
      this.dirty = true;
    }
    clearLine(from, to) { for (let x = from; x < to; x++) this.cells[this.y][x] = { ch: ' ', a: 0 }; }

    // HTML για προβολή (γραμμές με span ανά ομάδα ίδιων ιδιοτήτων)
    html(blinkOn = true, showCursor = true) {
      const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
      return this.cells.map((row, y) => {
        let out = '', run = '', cur = -1;
        const cls = a => [a & 1 ? 'b' : '', a & 4 ? 'r' : '', a & 8 ? 'u' : '', a & 16 ? 'h' : '', a & 32 ? 'c' : ''].filter(Boolean).join(' ');
        const flush = () => { if (run) out += cur ? `<span class="${cls(cur)}">${esc(run)}</span>` : esc(run); run = ''; };
        row.forEach((c, x) => {
          let a = c.a;
          if ((a & 2) && !blinkOn) a = (a & ~2) | 16;     // κρυφό στο σβήσιμο του blink
          if (showCursor && x === this.x && y === this.y) a |= 32;
          if (a !== cur) { flush(); cur = a; }
          run += c.ch;
        });
        flush();
        return out;
      }).join('\n');
    }
    text() { return this.cells.map(r => r.map(c => c.ch).join('')).join('\n'); }
  }

  // Πληκτρολόγιο: ελληνικά -> κωδικοί ELOT 927, λατινικά -> κεφαλαία (όπως με CAPS LOCK)
  Terminal.keyToBytes = function (e) {
    const k = e.key;
    const map = { Enter: [13], Escape: [27], Backspace: [8], Tab: [9], ArrowUp: [27, 91, 65], ArrowDown: [27, 91, 66],
      ArrowRight: [27, 91, 67], ArrowLeft: [27, 91, 68], Delete: [127] };
    if (map[k]) return map[k];
    if (k.length !== 1) return null;
    const up = k.toUpperCase();
    const gi = ELOT.indexOf(up.normalize('NFD').replace(/[̀-ͯ]/g, '').replace('Σ', 'Σ'));
    if (gi >= 0 && /[α-ωΑ-Ωάέήίόύώϊϋΐΰς]/.test(k)) return [0x61 + gi];
    if (up === 'Σ' || k === 'ς') return [0x61 + ELOT.indexOf('Σ')];
    const c = up.charCodeAt(0);
    return c < 128 ? [c] : null;
  };
  Terminal.ELOT = ELOT;
  root.VT100 = Terminal;
  if (typeof module !== 'undefined') module.exports = Terminal;
})(typeof window !== 'undefined' ? window : globalThis);
