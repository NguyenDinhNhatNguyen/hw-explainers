// Opens the three hardware explainers in VS Code webviews and puts FW Register Check findings in Problems.
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const lib = require('./lib.js');

const APPS = {tpe: 'Timing Path Explainer', uvm: 'UVM Log Explainer', frc: 'FW Register Check', psc: 'PD Signoff Check'};
const SKIP = '**/{node_modules,.git}/**';
const dec = new TextDecoder();
const lang = () => (vscode.env.language || '').startsWith('vi') ? 'vi' : 'en';
const rel = uri => vscode.workspace.asRelativePath(uri, false);

async function readOne(uri, name) {
  const [bytes, st] = await Promise.all([vscode.workspace.fs.readFile(uri), vscode.workspace.fs.stat(uri)]);
  return {name: name || path.basename(uri.fsPath), text: dec.decode(bytes), uri, mtime: st.mtime, size: st.size};
}
// Right-clicked files, or the active editor; a selected folder brings its files that match glob.
async function picked(uri, uris, glob) {
  const list = uris && uris.length ? uris : uri ? [uri] : vscode.window.activeTextEditor ? [vscode.window.activeTextEditor.document.uri] : [];
  const out = [];
  for (const u of list) {
    const st = await vscode.workspace.fs.stat(u);
    if (st.type & vscode.FileType.Directory) out.push(...await vscode.workspace.findFiles(new vscode.RelativePattern(u, glob), SKIP));
    else out.push(u);
  }
  return out;
}
const plain = payload => JSON.parse(JSON.stringify(payload, (k, v) => (k === 'uri' ? undefined : v)));

function activate(ctx) {
  const media = vscode.Uri.joinPath(ctx.extensionUri, 'media');
  const panels = new Map();

  function show(app, payload, files) {
    const old = panels.get(app);
    if (old) old.panel.dispose();
    const base = vscode.Uri.joinPath(media, app);
    const panel = vscode.window.createWebviewPanel('hwx.' + app, APPS[app], vscode.ViewColumn.Beside, {enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media]});
    const w = panel.webview;
    w.html = lib.webviewHtml(fs.readFileSync(vscode.Uri.joinPath(base, 'index.html').fsPath, 'utf8'), {
      uri: r => w.asWebviewUri(vscode.Uri.joinPath(base, r)).toString(), cspSource: w.cspSource,
      hostJs: w.asWebviewUri(vscode.Uri.joinPath(media, 'host.js')).toString()});
    const byName = new Map(files.map(f => [f.name, f.uri]));
    const entry = {panel, errors: [], waiting: new Map()};
    let ready;
    entry.ready = new Promise(r => { ready = r; });
    // The page's "Open in editor" button and line numbers post {type: 'open', file, line}.
    entry.open = async (file, line) => {
      const target = byName.get(file) || (await vscode.workspace.findFiles('**/' + path.basename(String(file)), SKIP, 1))[0];
      if (!target) return void vscode.window.showWarningMessage(`${file}: ${lang() === 'vi' ? 'không thấy trong workspace' : 'not found in the workspace'}`);
      const pos = new vscode.Position(Math.max(0, (line | 0) - 1), 0);
      return vscode.window.showTextDocument(target, {viewColumn: vscode.ViewColumn.One, selection: new vscode.Range(pos, pos)});
    };
    entry.peek = () => new Promise(r => { const id = Math.random(); entry.waiting.set(id, r); w.postMessage({type: 'peek', id}); });
    w.onDidReceiveMessage(async m => {
      if (m.type === 'ready') { if (payload) w.postMessage({type: 'load', payload: plain(payload)}); ready(); }
      if (m.type === 'error') { entry.errors.push(m.message); console.error(`[${APPS[app]}] ${m.message}`); }
      if (m.type === 'peek' && entry.waiting.has(m.id)) { entry.waiting.get(m.id)(m.text); entry.waiting.delete(m.id); }
      if (m.type === 'open') await entry.open(m.file, m.line);
    }, null, ctx.subscriptions);
    panel.onDidDispose(() => { if (panels.get(app) === entry) panels.delete(app); }, null, ctx.subscriptions);
    panels.set(app, entry);
    return entry.ready;
  }

  const cmd = (id, fn) => ctx.subscriptions.push(vscode.commands.registerCommand(id, fn));
  const readAll = (uris, named) => Promise.all(uris.map(u => readOne(u, named ? rel(u) : undefined)));
  const cfg = () => vscode.workspace.getConfiguration('fwRegisterCheck');

  cmd('hwx.tpe.explain', async (uri, uris) => {
    const files = await readAll(await picked(uri, uris, '**/*.{rpt,txt,log,timing,v,sv,vh,svh,vhd,vhdl,vo,vg,vm,gv}'));
    return show('tpe', files.length ? lib.tpePayload(files) : null, files);
  });
  cmd('hwx.uvm.explain', async (uri, uris) => {
    let files = await readAll(await picked(uri, uris, '**/*.{log,sv,svh,v,vh}'));
    if (files.length && !files.some(f => /\.(sv|svh|v|vh)$/i.test(f.name))) {
      // The log names its source files; send the workspace's sources so the viewer can show them.
      const found = await vscode.workspace.findFiles('**/*.{sv,svh,v,vh}', SKIP, 2000);
      const sized = await Promise.all(found.map(async u => ({uri: u, size: (await vscode.workspace.fs.stat(u)).size})));
      files = [...files, ...await readAll(lib.capSources(sized, 300, 5e6).map(x => x.uri))];
    }
    return show('uvm', files.length ? files : null, files);
  });
  cmd('hwx.frc.check', async (uri, uris) => {
    let files = await readAll(await picked(uri, uris, '**/*.{c,h}'), true);
    if (files.length && !files.some(f => f.name.endsWith('.h'))) files = [...files, ...await readAll(await vscode.workspace.findFiles(cfg().get('headers'), SKIP, 500), true)];
    return show('frc', lib.frcPayload('check', files), files);
  });
  cmd('hwx.frc.diff', async (uri, uris) => {
    const vi = lang() === 'vi', ask = async label => (await vscode.window.showOpenDialog({canSelectFolders: true, canSelectFiles: false, openLabel: label}) || [])[0];
    const oldDir = await ask(vi ? 'Thư mục header cũ' : 'Old header folder');
    const newDir = oldDir && await ask(vi ? 'Thư mục header mới' : 'New header folder');
    if (!newDir) return;
    const group = async (dir, g) => (await readAll(await vscode.workspace.findFiles(new vscode.RelativePattern(dir, '**/*.h'), SKIP), true)).map(f => Object.assign(f, {group: g}));
    const sel = (await readAll(await picked(uri, uris, '**/*.c'), true)).filter(f => f.name.endsWith('.c'));
    const app = sel.length ? sel : await readAll(await vscode.workspace.findFiles(cfg().get('sources'), SKIP, 2000), true);
    const files = [...await group(oldDir, 'old'), ...await group(newDir, 'new'), ...app];
    return show('frc', lib.frcPayload('diff', files), files);
  });
  cmd('hwx.frc.runs', async (uri, uris) => {
    const files = await readAll(await picked(uri, uris, '**/*.log'));
    return show('frc', lib.frcPayload('runs', files), files);
  });

  // ---- PD Signoff Check: report folders; shortcut: reads at most 3000 files per run, raise it for huge run folders.
  async function reports(uris, group) {
    const out = [];
    for (const u of uris) {
      const st = await vscode.workspace.fs.stat(u);
      if (st.size > 30e6) continue;
      const text = lib.reportText(u.fsPath, await vscode.workspace.fs.readFile(u));
      if (text != null) out.push({name: rel(u), text, uri: u, group});
    }
    return out;
  }
  cmd('hwx.psc.check', async (uri, uris) => {
    const files = await reports(await picked(uri, uris, '**/*'));
    return show('psc', files.length ? lib.pscPayload('check', files) : null, files);
  });
  cmd('hwx.psc.compare', async (uri, uris) => {
    let dirs = uris && uris.length === 2 ? uris : [];
    if (!dirs.length) {
      const vi = lang() === 'vi', ask = async label => (await vscode.window.showOpenDialog({canSelectFolders: true, canSelectFiles: false, openLabel: label}) || [])[0];
      const a = await ask(vi ? 'Thư mục lần chạy A' : 'Run A folder'), b = a && await ask(vi ? 'Thư mục lần chạy B' : 'Run B folder');
      if (!b) return;
      dirs = [a, b];
    }
    const list = d => vscode.workspace.findFiles(new vscode.RelativePattern(d, '**/*'), SKIP, 3000);
    const files = [...await reports(await list(dirs[0]), 'A'), ...await reports(await list(dirs[1]), 'B')];
    return show('psc', lib.pscPayload('compare', files), files);
  });

  // ---- Problems: FW Register Check access rules on the workspace's C files
  require(path.join(media.fsPath, 'frc/js/core.js'));
  require(path.join(media.fsPath, 'frc/js/i18n.js'));
  const problems = vscode.languages.createDiagnosticCollection('fw-register-check');
  ctx.subscriptions.push(problems);
  let told = false;
  // force: the Refresh command checks once even when automatic checking is off.
  async function refresh(force) {
    problems.clear();
    if (force !== true && !cfg().get('problems')) return 0;
    // shortcut: rereads every matching file on each save, fine for test-app folders; cache by uri if it gets slow.
    const [h, c, allH] = await Promise.all([vscode.workspace.findFiles(cfg().get('headers'), SKIP, 500), vscode.workspace.findFiles(cfg().get('sources'), SKIP, 2000), vscode.workspace.findFiles('**/*.h', SKIP, 2000)]);
    if (!h.length || !c.length) return 0;
    // Other headers (drivers, ref models) go in with the C files so their #defines count as known macros.
    const regs = new Set(h.map(u => u.toString())), other = allH.filter(u => !regs.has(u.toString()));
    const [hf, cf] = await Promise.all([readAll(h, true), readAll([...c, ...other], true)]);
    const r = lib.accessDiagnostics(globalThis.FRC, globalThis.TEXT, cf, hf, lang());
    if (r.noAccess && !told) { told = true; vscode.window.showInformationMessage(globalThis.TEXT[lang()].nNoAccess); }
    const by = new Map();
    for (const d of r.items) {
      const x = new vscode.Diagnostic(new vscode.Range(d.line - 1, d.start, d.line - 1, d.end), d.message, d.severity === 'fix' ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Information);
      x.source = 'FW Register Check';
      by.set(d.file, [...(by.get(d.file) || []), x]);
    }
    for (const [name, list] of by) problems.set(cf.find(f => f.name === name).uri, list);
    return r.items.length;
  }
  cmd('hwx.frc.problems', () => refresh(true));
  ctx.subscriptions.push(vscode.workspace.onDidSaveTextDocument(d => { if (/\.[ch]$/i.test(d.fileName)) refresh(); }));
  ctx.subscriptions.push(vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('fwRegisterCheck')) refresh(); }));
  refresh();

  return {panels};  // used by tests/e2e
}

module.exports = {activate, deactivate() {}};
