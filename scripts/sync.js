// Copies the four apps' site/ folders from the sibling repos into media/.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const from = {tpe: '../tpe/site', uvm: '../uvm-log-explainer/site', frc: '../fw-register-check/site', psc: '../pd-signoff-check/site'};
for (const [app, rel] of Object.entries(from)) {
  const src = path.join(root, rel), dst = path.join(root, 'media', app);
  if (!fs.existsSync(path.join(src, 'index.html'))) { console.error('missing ' + src); process.exit(2); }
  fs.rmSync(dst, {recursive: true, force: true});
  fs.cpSync(src, dst, {recursive: true});
  console.log(app + ' <- ' + rel);
}
