// Runs inside VS Code. Checks Problems and that each command loads its app with the files.
const assert = require('assert');
const path = require('path');
const vscode = require('vscode');

const until = async (fn, ms = 20000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) return v; await new Promise(r => setTimeout(r, 200)); } };

exports.run = async () => {
  const ext = vscode.extensions.all.find(e => e.packageJSON.name === 'hw-explainers');
  const api = await ext.activate();
  const ws = vscode.workspace.workspaceFolders[0].uri, f = p => vscode.Uri.joinPath(ws, p);

  // Problems: the sample SoC has 6 must-fix findings and 1 to review.
  await vscode.commands.executeCommand('hwx.frc.problems');
  const all = vscode.languages.getDiagnostics().flatMap(([, ds]) => ds.filter(d => d.source === 'FW Register Check'));
  const err = all.filter(d => d.severity === vscode.DiagnosticSeverity.Error).length, warn = all.filter(d => d.severity === vscode.DiagnosticSeverity.Warning).length;
  console.log(`problems: ${err} errors, ${warn} warnings`);
  assert.deepStrictEqual([err, warn], [6, 1]);

  // Each command opens its app and the app shows a result for the files it was sent.
  const cases = [
    ['hwx.frc.check', 'frc', [f('app/t01_gpio.c'), f('app/t02_uart.c'), f('app/t03_timer.c'), f('regs')], /6 places must be fixed|6 chỗ phải sửa/],
    ['hwx.frc.runs', 'frc', [f('logs/build_a.log'), f('logs/build_b.log')], /broke|hỏng/],
    ['hwx.uvm.explain', 'uvm', [f('uvm/uvm.log')], /UVM_ERROR|lỗi/i],
    ['hwx.tpe.explain', 'tpe', [f('timing.rpt')], /demo_top|slack/i],
    ['hwx.psc.check', 'psc', [f('pd/A')], /6 checks fail|6 mục chưa đạt/],
    ['hwx.psc.compare', 'psc', [f('pd/A'), f('pd/B')], /9 checks better|9 mục tốt lên/],
  ];
  for (const [id, app, uris, expect] of cases) {
    await vscode.commands.executeCommand(id, uris[0], uris);
    const p = api.panels.get(app);
    const text = await until(async () => { const t = await p.peek(); return expect.test(t) && t; });
    console.log(`${id}: ${text ? 'ok' : 'NOT SHOWN'}; errors: ${p.errors.length}`);
    assert(text, id + ' shows a result');
    assert.deepStrictEqual(p.errors, [], id + ' page errors');
  }
  void path;
};
