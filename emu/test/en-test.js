// Αγγλική EPROM: ίδια διάταξη με την ελληνική; πώς δείχνουν οι οθόνες;
//   node emu/test/en-test.js [πλήκτρα μετά την εκκίνηση, ένα ανά 4 s]
const fs = require('fs'), path = require('path'), vm = require('vm');
global.window = globalThis;
const web = path.join(__dirname, '..', 'web');
vm.runInThisContext(fs.readFileSync(path.join(web, 'rom.js'), 'utf8'));
vm.runInThisContext(fs.readFileSync(path.join(web, 'rom-en.js'), 'utf8'));
require(path.join(web, 'z80.js'));
const Machine = require(path.join(web, 'machine.js'));
const LocalRTU = require(path.join(web, 'local.js'));
const VT100 = require(path.join(web, 'terminal.js'));

const el = window.VERIA_ROM, en = window.VERIA_ROM_EN;
const diffSyms = Object.keys(el.symbols).filter(k => el.symbols[k] !== en.symbols[k]);
console.log('σύμβολα σε άλλη διεύθυνση:', diffSyms.length ? diffSyms.join(', ') : 'κανένα');

const m = new Machine(new Uint8Array(Buffer.from(en.base64, 'base64')), { nvram: new Uint8Array(0x2000) });
const rtu = new LocalRTU(b => m.ssioA.receive(b));
const vt = new VT100(); let printer = '';
m.ssioA.onTx = b => rtu.receive(b);
m.sioB.onTx = b => vt.write([b]);
m.ssioB.onTx = b => { if (b === 10) printer += '\n'; else if (b >= 32) printer += String.fromCharCode(b); };
const keys = (process.argv[2] || '1').replace(/\\e/g, '\x1b').replace(/\\r/g, '\r');
const shot = t => console.log(`--- ${t} ---\n` + vt.text().split('\n').filter(l => l.trim()).join('\n'));
for (let s = 0; s < 14 + keys.length * 4 + 4; s++) {
  m.run(Machine.CLOCK); rtu.tick(1);
  if (s === 8) shot('οθόνη εκκίνησης');
  if (s === 9) m.sioB.receive([0x32]);
  const k = (s - 14) / 4;
  if (s >= 14 && Number.isInteger(k) && k < keys.length) m.sioB.receive([keys.charCodeAt(k)]);
}
shot('τελευταία οθόνη');
console.log('--- εκτυπωτής ---\n' + printer.split('\n').filter(l => l.trim()).slice(0, 12).join('\n'));
