// Δοκιμή εκκίνησης χωρίς browser:  node emu/test/boot-test.js [δευτερόλεπτα] [πλήκτρα]
const fs = require('fs'), path = require('path'), vm = require('vm');
global.window = globalThis;
const web = path.join(__dirname, '..', 'web');
vm.runInThisContext(fs.readFileSync(path.join(web, 'rom.js'), 'utf8'));
require(path.join(web, 'z80.js'));
const Machine = require(path.join(web, 'machine.js'));

const rom = Buffer.from(window.VERIA_ROM.base64, 'base64');
const m = new Machine(new Uint8Array(rom), { nvram: new Uint8Array(0x2000) });
const secs = +(process.argv[2] || 12);
const keys = process.argv[3] || '';
let term = [], line = [], printer = [];
m.sioB.onTx = b => term.push(b);
m.ssioA.onTx = b => line.push(b);
m.ssioB.onTx = b => printer.push(b);

const show = arr => Buffer.from(arr).toString('latin1').replace(/\x1b/g, '␛').replace(/[\x00-\x09\x0b-\x1f]/g, c => '^' + String.fromCharCode(64 + c.charCodeAt(0)));
const t0 = Date.now();
for (let s = 0; s < secs; s++) {
  m.run(Machine.CLOCK);
  if (keys && s === 9) m.sioB.receive([...keys].map(c => c.charCodeAt(0)));
}
console.log(`προσομοίωση ${secs} s σε ${(Date.now() - t0) / 1000} s, PC=${m.cpu.pc.toString(16)}, watchdog εναλλαγές=${m.watchdog.toggles}`);
console.log('άγνωστες θύρες:', [...m.unknownPorts].join(', ') || '-');
console.log('--- τερματικό (' + term.length + ' bytes) ---\n' + show(term).slice(-3000));
console.log('--- γραμμή προς Τοπικό (' + line.length + ' bytes) ---\n' + show(line).slice(0, 400));
console.log('--- εκτυπωτής (' + printer.length + ' bytes) ---\n' + show(printer).slice(0, 600));
