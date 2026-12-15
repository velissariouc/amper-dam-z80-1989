// Ποιες παραμέτρους στέλνει ο Κεντρικός μετά από ολική (2) ή μερική (1) επανεκκίνηση;
//   node emu/test/params-test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
global.window = globalThis;
const web = path.join(__dirname, '..', 'web');
vm.runInThisContext(fs.readFileSync(path.join(web, 'rom.js'), 'utf8'));
require(path.join(web, 'z80.js'));
const Machine = require(path.join(web, 'machine.js'));
const LocalRTU = require(path.join(web, 'local.js'));
const rom = new Uint8Array(Buffer.from(window.VERIA_ROM.base64, 'base64'));

function boot(nvram, key, secs = 30) {
  const m = new Machine(rom, { nvram });
  const rtu = new LocalRTU(b => m.ssioA.receive(b));
  m.ssioA.onTx = b => rtu.receive(b);
  for (let s = 0; s < secs; s++) { m.run(Machine.CLOCK); rtu.tick(1); if (s === 9) m.sioB.receive([key.charCodeAt(0)]); }
  const S = window.VERIA_ROM.symbols, rw = a => m.mem[a] | (m.mem[a + 1] << 8);
  return { qMeas: +rtu.qMeas.toFixed(1), rejected: rtu.stats.rejected || 0, p: rtu.p, kappaRam: rw(S.KAPPA), nv: Array.from(nvram.slice(0, 16)).map(v => v.toString(16).padStart(2, '0')).join(' ') };
}
const nv = new Uint8Array(0x2000);
console.log('κενή EEPROM, πλήκτρο 1:', JSON.stringify(boot(new Uint8Array(0x2000), '1')));
console.log('κενή EEPROM, πλήκτρο 2:', JSON.stringify(boot(nv, '2')));
console.log('μετά, πλήκτρο 1      :', JSON.stringify(boot(nv, '1')));
