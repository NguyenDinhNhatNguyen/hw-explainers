// Spec tests for the pure helpers in lib.js. Run: node tests/unit.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const lib = require('../lib.js');

const MEDIA = path.join(__dirname, '..', 'media');
const uri = rel => 'URI/' + rel;
const opts = {uri, cspSource: 'CSP', hostJs: 'HOST/host.js'};

// ---- webviewHtml: the page must load only from the extension, never the network
const page = `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="connect-src 'none'; form-action 'none'">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=X&display=swap" rel="stylesheet">
<link rel="stylesheet" href="style.css"></head><body><a href="https://github.com/x/y">Source</a>
<script src="js/core.js"></script>
<script src="js/app.js"></script></body></html>`;
{
  const out = lib.webviewHtml(page, opts);
  assert(!/fonts\.g/.test(out), 'Google Fonts links are removed');
  const csp = out.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/g);
  assert.strictEqual(csp.length, 1, 'exactly one CSP tag');
  assert(csp[0].includes("default-src 'none'") && csp[0].includes('script-src CSP') && csp[0].includes("style-src CSP 'unsafe-inline'") && csp[0].includes('connect-src CSP'), 'webview CSP');
  assert(!csp[0].includes("connect-src 'none'"), 'old CSP replaced');
  assert(out.includes('href="URI/style.css"') && out.includes('src="URI/js/core.js"') && out.includes('src="URI/js/app.js"'), 'local files go through the webview URI');
  assert(out.includes('href="https://github.com/x/y"'), 'ordinary links are left alone');
  assert(out.indexOf('src="HOST/host.js"') < out.indexOf('src="URI/js/core.js"'), 'host bridge loads before the app');
}
// the real pages, once scripts/sync.js has copied them
for (const app of ['tpe', 'uvm', 'frc']) {
  const f = path.join(MEDIA, app, 'index.html');
  if (!fs.existsSync(f)) { console.log('skip real page check, run npm run sync first:', app); continue; }
  const out = lib.webviewHtml(fs.readFileSync(f, 'utf8'), opts);
  const tags = out.match(/<(script|link)\b[^>]*>/g);
  for (const t of tags) assert(!/(src|href)="https?:/.test(t), app + ': no network load in ' + t);
  assert.strictEqual((out.match(/<script\b/g) || []).length, (fs.readFileSync(f, 'utf8').match(/<script\b/g) || []).length + 1, app + ': one script added');
}

// ---- payloads: which file goes where
const F = (name, extra) => Object.assign({name, text: name + ' text'}, extra);
{
  const p = lib.tpePayload([F('demo_top.v'), F('timing.rpt'), F('net_funcsim.v'), F('other.txt')]);
  assert.strictEqual(p.report.name, 'timing.rpt', 'first non-HDL file is the report');
  assert.deepStrictEqual(p.hdl.map(f => f.name), ['demo_top.v', 'net_funcsim.v'], 'HDL files ride along');
  assert.strictEqual(lib.tpePayload([F('a.sv')]).report, null, 'HDL only: no report');
}
{
  const p = lib.frcPayload('check', [F('gpio_regs.h'), F('t01.c'), F('soc_map.h')]);
  assert.deepStrictEqual(p, {mode: 'check', slots: {hdr: [F('gpio_regs.h'), F('soc_map.h')], app: [F('t01.c')]}});
  const d = lib.frcPayload('diff', [F('a.h', {group: 'old'}), F('a.h', {group: 'new'}), F('t.c')]);
  assert.deepStrictEqual(Object.keys(d.slots), ['old', 'new', 'app']);
  assert.strictEqual(d.slots.old.length + d.slots.new.length + d.slots.app.length, 3);
  const r = lib.frcPayload('runs', [F('b.log', {mtime: 20}), F('a.log', {mtime: 10})]);
  assert.deepStrictEqual([r.slots.logA[0].name, r.slots.logB[0].name], ['a.log', 'b.log'], 'older log is run A');
  assert.deepStrictEqual(lib.frcPayload('runs', [F('x.log', {mtime: 1})]).slots, {logA: [F('x.log', {mtime: 1})]}, 'one log: run A only');

  // PD Signoff Check: one slot for the checklist, groups A and B for compare
  assert.deepStrictEqual(lib.pscPayload('check', [F('a.rpt'), F('b.sum')]), {mode: 'check', slots: {run: [F('a.rpt'), F('b.sum')]}});
  const pc = lib.pscPayload('compare', [F('x.rpt', {group: 'A'}), F('y.rpt', {group: 'B'})]);
  assert.deepStrictEqual([pc.mode, pc.slots.A.map(f => f.name), pc.slots.B.map(f => f.name)], ['compare', ['x.rpt'], ['y.rpt']]);
  // reports: .gz is unpacked, layout databases and images are skipped
  const zlib = require('zlib');
  assert.strictEqual(lib.reportText('r.summary.gz', zlib.gzipSync('WNS')), 'WNS');
  assert.strictEqual(lib.reportText('r.rpt', Buffer.from('ok')), 'ok');
  assert.strictEqual(lib.reportText('top.gds', Buffer.from('x')), null);
  assert.strictEqual(lib.reportText('top.def.gz', zlib.gzipSync('x')), null);
}
{
  const many = Array.from({length: 5}, (_, i) => F('f' + i + '.sv', {size: 400}));
  assert.strictEqual(lib.capSources(many, 3, 1e9).length, 3, 'file cap');
  assert.strictEqual(lib.capSources(many, 99, 1000).length, 2, 'byte cap');
}

// ---- access findings for the Problems tab, from FW Register Check's own sample SoC
const frc = path.join(MEDIA, 'frc', 'js');
if (fs.existsSync(frc)) {
  for (const f of ['core.js', 'i18n.js', 'samples.js']) require(path.join(frc, f));
  const r = lib.accessDiagnostics(globalThis.FRC, globalThis.TEXT, SAMPLES.app, SAMPLES.old, 'en');
  assert.strictEqual(r.noAccess, false);
  assert.strictEqual(r.items.filter(d => d.severity === 'fix').length, 6, '6 must-fix findings in the sample');
  assert.strictEqual(r.items.filter(d => d.severity === 'review').length, 1, '1 review finding in the sample');
  for (const d of r.items) {
    const line = SAMPLES.app.find(f => f.name === d.file).text.replace(/\r/g, '').split('\n')[d.line - 1];
    assert(d.start >= 0 && d.end > d.start && d.end <= line.length, 'range inside the line: ' + d.file + ':' + d.line);
    assert(d.message.length > 20 && !/(^|: |\()undefined/.test(d.message), 'readable message: ' + d.message);
  }
  const ro = r.items.find(d => d.message.includes('UART_STS_TXE_MSK'));
  assert(ro && ro.file === 't02_uart.c' && ro.line === 22, 'macro named in the message, at the right line');
  assert(/read-only/i.test(ro.message), 'English text');
  assert(/chỉ đọc/.test(lib.accessDiagnostics(globalThis.FRC, globalThis.TEXT, SAMPLES.app, SAMPLES.old, 'vi').items.find(d => d.line === 22).message), 'Vietnamese text');
  const bare = [{name: 'x_regs.h', text: '#define X_CTRL_OFFSET 0x0\n#define X_CTRL_EN_MSK 0x1\n'}];
  assert.strictEqual(lib.accessDiagnostics(globalThis.FRC, globalThis.TEXT, SAMPLES.app, bare, 'en').noAccess, true, 'headers without access types are reported');
} else console.log('skip access findings, run npm run sync first');

console.log('unit tests passed');
