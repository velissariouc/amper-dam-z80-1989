// Ποιος διαβάζει τα πλήκτρα; Καταγράφει κάθε ανάγνωση της θύρας δεδομένων του τερματικού (4Ah).
const fs = require('fs'), path = require('path'), vm = require('vm');
global.window = globalThis;
const web = path.join(__dirname, '..', 'web');
vm.runInThisContext(fs.readFileSync(path.join(web, 'rom.js'), 'utf8'));
require(path.join(web, 'z80.js'));
const Machine = require(path.join(web, 'machine.js'));
const LocalRTU = require(path.join(web, 'local.js'));
const m = new Machine(new Uint8Array(Buffer.from(window.VERIA_ROM.base64, 'base64')), { nvram: new Uint8Array(0x2000) });
const rtu = new LocalRTU(b => m.ssioA.receive(b));
m.ssioA.onTx = b => rtu.receive(b);
const syms = Object.entries(window.VERIA_ROM.symbols).sort((a, b) => a[1] - b[1]);
const where = pc => { let best = '?'; for (const [n, a] of syms) { if (a <= pc && a < 0x8000) best = `${n}+${(pc - a).toString(16)}`; else if (a > pc) break; } return best; };
const orig = m.portIn.bind(m);
m.portIn = p => {
  const v = orig(p);
  if (p === 0x4A && v) console.log(`t=${(m.cycles / Machine.CLOCK).toFixed(2)}s IN 4Ah = ${JSON.stringify(String.fromCharCode(v))} @ ${where(m.cpu.pc)}`);
  return v;
};
for (let s = 0; s < 40; s++) {
  m.run(Machine.CLOCK); rtu.tick(1);
  if (s === 9) m.sioB.receive([0x32]);
  if (s === 25) m.sioB.receive([0x31]);
  if (s === 32) m.sioB.receive([0x45]);
  if (s === 34) m.sioB.receive([0x38]);
  if (s === 35) m.sioB.receive([0x30]);
  if (s === 36) m.sioB.receive([0x0D]);
}
const S = window.VERIA_ROM.symbols, rw = a => m.mem[a] | (m.mem[a + 1] << 8);
const str = a => { let s = ''; for (let i = 0; i < 24 && m.mem[a + i] !== 0x23; i++) s += String.fromCharCode(m.mem[a + i]); return s; };
console.log('QSETP2 =', rw(S.QSETP2).toString(16), ' EPITH2 =', JSON.stringify(str(S.EPITH2)), ' BUFFER =', JSON.stringify(str(S.BUFFER)), ' MODEs =', JSON.stringify(str(S.MODES || S.MODEs)));
console.log('Τοπικός:', JSON.stringify(rtu.stats), rtu.log.slice(-2));
