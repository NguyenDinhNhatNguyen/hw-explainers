// Starts a real VS Code with the extension on a folder holding FW Register Check's sample SoC.
const fs = require('fs');
const os = require('os');
const path = require('path');
const {runTests} = require('@vscode/test-electron');

const root = path.join(__dirname, '..', '..');
const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'hwx-e2e-'));
// Both apps' sample files set globalThis.SAMPLES, so read each into its own object.
const load = f => { const g = {}; new Function('globalThis', fs.readFileSync(path.join(root, f), 'utf8'))(g); return g.SAMPLES; };
const SAMPLES = load('media/frc/js/samples.js'), UVM = load('media/uvm/js/samples.js'), PD = load('media/psc/js/samples.js');
const write = (dir, files) => { fs.mkdirSync(path.join(ws, dir), {recursive: true}); for (const f of files) fs.writeFileSync(path.join(ws, dir, f.name), f.text); };
write('regs', SAMPLES.old);
write('regs_v2', SAMPLES.new.map(f => ({name: f.name.replace('_regs.h', '_v2.h'), text: f.text})));  // keep the Problems glob on v1 only
write('app', SAMPLES.app);
// A driver header outside *_regs.h that defines a UART_ macro: using it is not a missing register macro.
write('drv', [{name: 'uart_drv.h', text: '#define UART_DRV_OK 0\n'}, {name: 'uart_drv.c', text: '#include "uart_drv.h"\nint uart_drv_ok(void) { return UART_DRV_OK; }\n'}]);
write('logs', [SAMPLES.logA[0], SAMPLES.logB[0]]);
write('uvm', [{name: 'uvm.log', text: Object.values(UVM)[0].log}, ...Object.values(UVM)[0].src]);
fs.copyFileSync(path.join(root, 'media/tpe/samples/vivado-demo.txt'), path.join(ws, 'timing.rpt'));
for (const run of ['A', 'B']) for (const f of PD[run]) write(path.join('pd', run, path.dirname(f.name)), [{name: path.basename(f.name), text: f.text}]);

// Short paths: VS Code fails to start on Windows when its folder path is very long.
const short = path.join(os.tmpdir(), 'hwx-vscode');
runTests({extensionDevelopmentPath: root, extensionTestsPath: path.join(__dirname, 'suite.js'), cachePath: short,
  launchArgs: [ws, '--disable-extensions', '--user-data-dir', path.join(short, 'user'), '--extensions-dir', path.join(short, 'ext')]})
  .then(() => fs.rmSync(ws, {recursive: true, force: true}))
  .catch(e => { console.error(e); process.exit(1); });
