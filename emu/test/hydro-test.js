// Υδραυλικά του ψεύτικου Τοπικού: η ανάντη δεν πρέπει να πέφτει κάτω από την κατάντη.
// Σενάριο: εισροή 60, υδροληψία 10, επιθυμητή 99 (ανέφικτη) για 6 ώρες, ταχύτητα ×60.
//   node emu/test/hydro-test.js
const path = require('path');
const LocalRTU = require(path.join(__dirname, '..', 'web', 'local.js'));
const rtu = new LocalRTU(() => {});
rtu.hydroSpeed = 60; rtu.qSetp = 99;
let worst = Infinity;
for (let t = 0; t <= 360; t++) {                        // 360 s πραγματικού = 6 ώρες νερού
  for (let k = 0; k < 100; k++) rtu.tick(0.01);
  const up = 36.10 + rtu.hAn / 100, down = 35.00 + rtu.hKat / 100;
  worst = Math.min(worst, up - down);
  if (t % 60 === 0) console.log(`${t / 60} h: ανάντη ${up.toFixed(2)} κατάντη ${down.toFixed(2)} Q=${rtu.qOut.toFixed(1)} άνοιγμα ${(rtu.gates[0].w / 100).toFixed(2)} m`);
}
console.log(`μικρότερη διαφορά ανάντη − κατάντη: ${worst.toFixed(2)} m  ${worst >= 0 ? 'OK' : 'ΛΑΘΟΣ'}`);
