// Ελέγχει πόσα κουτάκια θυρών αναβοσβήνουν στην Εποπτεία (FLTSTA: 1 = εντάξει, 0 = βλάβη).
//   node emu/test/fault-test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
global.window = globalThis;
const web = path.join(__dirname, '..', 'web');
vm.runInThisContext(fs.readFileSync(path.join(web, 'rom.js'), 'utf8'));
require(path.join(web, 'z80.js'));
const Machine = require(path.join(web, 'machine.js'));
const LocalRTU = require(path.join(web, 'local.js'));
const VT100 = require(path.join(web, 'terminal.js'));
const m = new Machine(new Uint8Array(Buffer.from(window.VERIA_ROM.base64, 'base64')), { nvram: new Uint8Array(0x2000) });
const rtu = new LocalRTU(b => m.ssioA.receive(b));
const vt = new VT100();
m.ssioA.onTx = b => rtu.receive(b);
m.sioB.onTx = b => vt.write([b]);
const blinking = () => [1, 2, 3, 4, 5, 6].filter(n => (vt.cells[5][11 + (n - 1) * 6] || {}).a & 2);
for (let s = 0; s < 60; s++) {
  m.run(Machine.CLOCK); rtu.tick(1);
  if (s === 9) m.sioB.receive([0x32]);
  if (s === 25) m.sioB.receive([0x31]);
  if (s === 40) { console.log('χωρίς βλάβες, αναβοσβήνουν:', JSON.stringify(blinking())); rtu.gates[2].fault = true; }
}
console.log('βλάβη στη θύρα 3, αναβοσβήνουν:', JSON.stringify(blinking()));
