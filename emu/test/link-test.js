// Δοκιμή Κεντρικός + ψεύτικος Τοπικός:  node emu/test/link-test.js [δευτερόλεπτα] [πλήκτρα μετά την εκκίνηση]
const fs = require('fs'), path = require('path'), vm = require('vm');
global.window = globalThis;
const web = path.join(__dirname, '..', 'web');
vm.runInThisContext(fs.readFileSync(path.join(web, 'rom.js'), 'utf8'));
require(path.join(web, 'z80.js'));
const Machine = require(path.join(web, 'machine.js'));
const LocalRTU = require(path.join(web, 'local.js'));

const m = new Machine(new Uint8Array(Buffer.from(window.VERIA_ROM.base64, 'base64')), { nvram: new Uint8Array(0x2000) });
const rtu = new LocalRTU(bytes => m.ssioA.receive(bytes));
let term = [], printer = [];
m.sioB.onTx = b => term.push(b);
m.ssioA.onTx = b => rtu.receive(b);
m.ssioB.onTx = b => printer.push(b);
const secs = +(process.argv[2] || 40), keys = (process.argv[3] || '').replace(/\\e/g, '\x1b').replace(/\\r/g, '\r');

const ELOT = 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ';
const show = arr => Buffer.from(arr).toString('latin1')
  .replace(/[a-x]/g, c => ELOT[c.charCodeAt(0) - 97])
  .replace(/\x1b\[(\d+);(\d+)f/g, '\n[$1,$2] ').replace(/\x1b[^A-Za-z]*[A-Za-z]/g, '').replace(/[\x00-\x09\x0b-\x1f]/g, '');
for (let s = 0; s < secs; s++) {
  m.run(Machine.CLOCK); rtu.tick(1);
  if (s === 9) m.sioB.receive([0x32]);                     // «2» = ολική επανεκκίνηση
  if (s >= 25 && keys[s - 25] && keys[s - 25] !== '_') m.sioB.receive([keys.charCodeAt(s - 25)]);   // ένα πλήκτρο ανά δευτερόλεπτο
}
console.log('Τοπικός:', JSON.stringify(rtu.stats), '| log:', rtu.log.slice(-6).join(' / '));
const VT100 = require(path.join(web, 'terminal.js'));
const vt = new VT100(); vt.write(term);
console.log('--- οθόνη τερματικού (VT100) ---\n' + vt.text());
console.log('\n--- εκτυπωτής ---\n' + show(printer));
