// Spec tests for core.js, written from the plan before the code. Run: node tests/run.js
const assert = require('assert');
const zlib = require('zlib');
require('../site/js/core.js');
require('../site/js/samples.js');
const P = globalThis.PSC, S = globalThis.SAMPLES;
const by = (r, key) => r.items.find(i => i.key === key);

(async () => {
  // ---- detect: by content, not by file name
  const kinds = Object.fromEntries(S.A.map(f => [f.name, P.detect(f.text)]));
  assert.deepStrictEqual(kinds, {
    'pnr/soc_top_postRoute.summary': 'timeDesign', 'pnr/soc_top_postRoute_hold.summary': 'timeDesign',
    'pnr/drc.rpt': 'verifyDrc', 'pnr/connectivity.rpt': 'connectivity', 'pnr/antenna.rpt': 'antenna', 'pnr/power.rpt': 'power',
    'sta/setup.rpt': 'tempus', 'sta/hold.rpt': 'tempus', 'pv/drc/result.sum': 'pvDrc', 'pv/ant/result.sum': 'pvAnt',
    'pv/lvs/soc_top.lvsrpt.cls': 'lvs', 'ir/VDD.main.rpt': 'irMain', 'ir/VDD.layerbased_ir.rpt': 'irLayer'});
  assert.strictEqual(P.detect('hello world\n'), null, 'unknown text');

  // ---- checklist, run A (before ECO)
  const a = P.checklist([...S.A, {name: 'notes.txt', text: 'todo'}]);
  assert.deepStrictEqual(a.unknown, ['notes.txt']);
  const st = Object.fromEntries(a.items.map(i => [i.key, i.status]));
  assert.deepStrictEqual(st, {
    'setup@postRoute': 'fail', 'hold@postRoute': 'pass', 'drv@postRoute': 'fail', 'density@postRoute': 'info',
    'drc': 'fail', 'conn': 'review', 'antenna': 'pass', 'power': 'info', 'sta-setup': 'fail', 'sta-hold': 'pass',
    'pv-drc': 'fail', 'pv-ant': 'fail', 'lvs': 'pass', 'ir@VDD': 'pass', 'ir-layer': 'info'});
  const setup = by(a, 'setup@postRoute');
  assert.deepStrictEqual([setup.data.wns, setup.data.tns, setup.data.viol, setup.data.all], [-0.031, -0.212, 12, 6120]);
  assert.deepStrictEqual(setup.data.groups.map(g => g.name), ['all', 'reg2reg', 'reg2cgate', 'default']);
  assert.strictEqual(setup.file, 'pnr/soc_top_postRoute.summary');
  assert(/WNS/.test(S.A[0].text.split('\n')[setup.line - 1]), 'line points at the WNS row');
  assert.deepStrictEqual(by(a, 'drv@postRoute').data.bad, [{name: 'max_tran', nets: 2, terms: 4, worst: -0.087}]);
  assert.strictEqual(by(a, 'density@postRoute').data.density, 78.512);
  assert.deepStrictEqual(by(a, 'drc').data, {total: 2, types: {SPACING: 2}});
  assert.deepStrictEqual(by(a, 'conn').data.problems, 2);
  assert.deepStrictEqual(by(a, 'sta-setup').data, {met: 1, violated: 2, worst: -0.031});
  assert.deepStrictEqual(by(a, 'pv-drc').data, {total: 7, checks: 4, rules: [{rule: 'VIA2.STACK.1', count: 5, line: by(a, 'pv-drc').data.rules[0].line}, {rule: 'VIA3.STACK.1', count: 2, line: by(a, 'pv-drc').data.rules[1].line}]});
  assert.strictEqual(by(a, 'pv-ant').data.total, 3);
  assert.strictEqual(by(a, 'lvs').data.result, 'MATCH');
  assert.deepStrictEqual(by(a, 'lvs').data.notes, ['ERC Results: Empty', 'Extraction Clean', 'Cells Have Been Blackboxed']);
  const ir = by(a, 'ir@VDD').data;
  assert.deepStrictEqual([ir.voltage, ir.threshold, ir.min, ir.violations], [0.9, 0.855, 0.893, 0]);
  assert(Math.abs(ir.drop - 0.007) < 1e-9 && Math.abs(ir.limit - 0.045) < 1e-9, 'drop = voltage - min, limit = voltage - threshold');
  assert.strictEqual(by(a, 'ir-layer').data.worst.layer, 'metal1_conn');
  assert(Math.abs(by(a, 'power').data.total - 4.612) < 1e-6 && by(a, 'power').data.unit === 'mW');
  for (const i of a.items) assert(i.line >= 1, 'every item points at a line: ' + i.key);

  // ---- run B (after ECO): nothing left to fix
  const b = P.checklist(S.B);
  assert.deepStrictEqual(b.items.filter(i => i.status === 'fail' || i.status === 'review').map(i => i.key), []);
  assert.strictEqual(by(b, 'drc').status, 'pass', '"No DRC violations were found"');
  assert.strictEqual(by(b, 'conn').status, 'pass', '"Found no problems or warnings."');

  // ---- edge cases
  assert.strictEqual(by(P.checklist([{name: 'x.cls', text: S.fail.lvs}]), 'lvs').status, 'fail', 'LVS MISMATCH');
  assert.strictEqual(by(P.checklist([{name: 'x.rpt', text: S.fail.ir}]), 'ir@VDD').status, 'fail', 'IR violations');
  const tiny = S.A[0].text.replace(/-0\.031/g, '-0.000').replace(/-0\.212/g, '-0.000').replace(/\|   12    \|   12    \|/, '|    1    |    1    |');
  assert.strictEqual(by(P.checklist([{name: 's', text: tiny}]), 'setup@postRoute').status, 'review', 'WNS -0.000 is a tiny negative, not a clean pass');
  const antBad = S.A.find(f => f.name === 'pnr/antenna.rpt').text.replace('No Violations Found\n', 'something we have not seen\n');
  assert.strictEqual(by(P.checklist([{name: 'a', text: antBad}]), 'antenna').status, 'unknown', 'unseen antenna wording: unknown, not a guess');
  const sig = S.A.find(f => f.name === 'pnr/connectivity.rpt').text.replace('Net VSS: dangling', 'Net n_42: dangling');
  assert.strictEqual(by(P.checklist([{name: 'c', text: sig}]), 'conn').status, 'fail', 'a signal net problem is a fail');

  // Tempus hold paths print '  Slack Time' without the '=' (seen in a real report)
  const holdNoEq = S.A.find(f => f.name === 'sta/hold.rpt').text.replace(/= Slack Time/g, '  Slack Time');
  assert.strictEqual(by(P.checklist([{name: 'h', text: holdNoEq}]), 'sta-hold').data.worst, 0.015, 'slack read without =');

  // ---- two files of the same check get separate keys
  const two = P.checklist([S.A[6], {name: 'sta2/setup.rpt', text: S.A[6].text}]);
  assert.deepStrictEqual(two.items.map(i => i.key), ['sta-setup', 'sta-setup#2']);

  // ---- compare A with B
  const rows = Object.fromEntries(P.compare(a.items, b.items).map(r => [r.key, r.change]));
  assert.strictEqual(rows['setup@postRoute'], 'better');
  assert.strictEqual(rows['pv-drc'], 'better');
  assert.strictEqual(rows['conn'], 'better');
  assert.strictEqual(rows['hold@postRoute'], 'worse', 'smaller hold WNS is worse even when both pass');
  assert.strictEqual(rows['lvs'], 'same');
  assert.strictEqual(rows['power'], 'changed', 'power has no better direction');
  // a slack that shrinks but still passes is 'worse' by value, yet not a status regression
  const full = Object.fromEntries(P.compare(a.items, b.items).map(r => [r.key, r]));
  assert.strictEqual(full['hold@postRoute'].change, 'worse');
  assert.strictEqual(full['hold@postRoute'].regressed, false, 'pass to pass is no regression');
  assert.strictEqual(P.compare(b.items, a.items).find(r => r.key === 'setup@postRoute').regressed, true, 'pass to fail regresses');
  const gone = Object.fromEntries(P.compare(a.items, b.items.filter(i => i.key !== 'lvs')).map(r => [r.key, r.change]));
  assert.strictEqual(gone.lvs, 'gone');

  // ---- gzip, as Innovus writes .tarpt.gz and .summary.gz
  const text = await P.gunzip(new Uint8Array(zlib.gzipSync(S.A[0].text)));
  assert.strictEqual(text, S.A[0].text);

  console.log('all tests passed');
})().catch(e => { console.error(e); process.exit(1); });
