// Κουδούνι: πόσα BEL γράφει ο Κεντρικός (OUT 4Ah) και πόσα φτάνουν στο τερματικό, πριν και μετά το «A».
//   node emu/test/bell-test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
global.window = globalThis;
const web = path.join(__dirname, '..', 'web');
vm.runInThisContext(fs.readFileSync(path.join(web, 'rom.js'), 'utf8'));
require(path.join(web, 'z80.js'));
const Machine = require(path.join(web, 'machine.js'));
const LocalRTU = require(path.join(web, 'local.js'));
const m = new Machine(new Uint8Array(Buffer.from(window.VERIA_ROM.base64, 'base64')), { nvram: new Uint8Array(0x2000) });
const rtu = new LocalRTU(b => m.ssioA.receive(b));
const S = window.VERIA_ROM.symbols;
let written = 0, heard = 0;
m.ssioA.onTx = b => rtu.receive(b);
m.sioB.onTx = b => { if (b === 7) heard++; };
const out = m.portOut.bind(m);
m.portOut = (p, v) => { if (p === 0x4A && v === 7) written++; out(p, v); };
const belflg = () => m.mem[S.IERBY1] & 1;
// Πόσες φορές τρέχει το CHKBEL και σε ποια κατάσταση (REFSTA bit 0 = επιτρέπεται ανανέωση οθόνης)
const chk = { calls: 0, refOff: 0 };
const step = m.cpu.step.bind(m.cpu);
m.cpu.step = () => { if (m.cpu.pc === S.CHKBEL) { chk.calls++; if (!(m.mem[S.REFSTA] & 1)) chk.refOff++; } return step(); };
const report0 = () => { const r = `CHKBEL κλήσεις ${chk.calls} (με REFSTA.0=0: ${chk.refOff})`; chk.calls = chk.refOff = 0; return r; };
const report = t => { console.log(`${t}: BELFLG=${belflg()} BEL γράφτηκαν ${written}, ακούστηκαν ${heard}, ${report0()}`); written = heard = 0; };
for (let s = 0; s < 95; s++) {
  m.run(Machine.CLOCK); rtu.tick(1);
  if (s === 9) m.sioB.receive([0x32]);
  if (s === 25) m.sioB.receive([0x31]);
  if (s === 38) { report('πριν τη βλάβη (Εποπτεία)'); rtu.gates[2].fault = true; }
  if (s === 52) { report('14 s με βλάβη στη θύρα 3'); m.sioB.receive([0x41]); }
  if (s === 74) { report('22 s μετά το 1ο «A»'); m.sioB.receive([0x41]); }
}
report('20 s μετά το 2ο «A»');
