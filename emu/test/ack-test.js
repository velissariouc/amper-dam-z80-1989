// «A» στην Εποπτεία: σταματά το κουδούνι, FLTSTA = 01111110b («όλες εντάξει») προς τον Τοπικό, εκτύπωση.
//   node emu/test/ack-test.js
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
const vt = new VT100(); let bells = 0, printer = '', mark = 0;
vt.onBell = () => bells++;
m.ssioA.onTx = b => rtu.receive(b);
m.sioB.onTx = b => vt.write([b]);
m.ssioB.onTx = b => { b &= 0x7F; if (b === 10) printer += '\n'; else if (b >= 32) printer += b >= 0x61 && b <= 0x78 ? VT100.ELOT[b - 0x61] : String.fromCharCode(b); };
const blinking = () => [1, 2, 3, 4, 5, 6].filter(n => (vt.cells[5][11 + (n - 1) * 6] || {}).a & 2);
for (let s = 0; s < 70; s++) {
  m.run(Machine.CLOCK); rtu.tick(1);
  if (s === 9) m.sioB.receive([0x32]);
  if (s === 25) m.sioB.receive([0x31]);
  if (s === 35) { rtu.gates[2].fault = true; bells = 0; }
  if (s === 45) console.log(`βλάβη θύρας 3: αναβοσβήνουν ${JSON.stringify(blinking())}, κουδούνια σε 10 s: ${bells}`);
  if (s === 46) { m.sioB.receive([0x41]); bells = 0; mark = printer.length; }
  if (s > 46 && s < 52) console.log(s, 'PC', m.cpu.pc.toString(16), 'iff', m.cpu.iff1, 'printer+', printer.length - mark, 'lost', m.ssioB.txLost || 0, 'inService', JSON.stringify(m.inService));                       // «A»
}
console.log(`μετά το «A»: αναβοσβήνουν ${JSON.stringify(blinking())}, κουδούνια σε 24 s: ${bells}`);
console.log('Τοπικός:', rtu.log.filter(l => /FLTSTA/.test(l)).join(' / '));
console.log('εκτυπωτής (τελευταίες):\n' + printer.slice(mark));


