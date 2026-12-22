// Pure helpers, kept free of the vscode module so Node tests can load them.

// Rewrites an app page so a VS Code webview can show it: local files through the
// webview URI, no network fonts, a CSP for the webview, and the host bridge first.
function webviewHtml(html, {uri, cspSource, hostJs}) {
  const csp = `default-src 'none'; script-src ${cspSource}; style-src ${cspSource} 'unsafe-inline'; img-src ${cspSource} data:; font-src ${cspSource}; connect-src ${cspSource}`;
  let first = true;
  return html
    .replace(/<link\b[^>]*fonts\.g(?:oogleapis|static)\.com[^>]*>/g, '')
    .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, `<meta http-equiv="Content-Security-Policy" content="${csp}">`)
    .replace(/<(script|link)\b[^>]*>/g, tag => tag.replace(/\b(src|href)="(?![a-z]+:|#|\/\/)([^"]+)"/, (_, a, rel) => `${a}="${uri(rel)}"`))
    .replace(/<script\b/, m => first ? (first = false, `<script src="${hostJs}"></script>\n${m}`) : m);
}

const HDL = /\.(s?v|vh|svh|vhdl?|vo|vg|vm|gv)$/i;  // same list as Timing Path Explainer's app.js
function tpePayload(files) {
  return {report: files.find(f => !HDL.test(f.name)) || null, hdl: files.filter(f => HDL.test(f.name))};
}

function frcPayload(mode, files) {
  const by = test => files.filter(f => test(f.name.toLowerCase(), f));
  if (mode === 'check') return {mode, slots: {hdr: by(n => n.endsWith('.h')), app: by(n => n.endsWith('.c'))}};
  if (mode === 'diff') return {mode, slots: {old: by((n, f) => f.group === 'old'), new: by((n, f) => f.group === 'new'), app: by(n => n.endsWith('.c'))}};
  const logs = [...files].sort((a, b) => a.mtime - b.mtime).slice(-2);
  return {mode: 'runs', slots: logs.length > 1 ? {logA: [logs[0]], logB: [logs[1]]} : {logA: logs}};
}

function capSources(files, maxFiles, maxBytes) {
  const out = [];
  let bytes = 0;
  for (const f of files) {
    if (out.length >= maxFiles || bytes + f.size > maxBytes) break;
    out.push(f); bytes += f.size;
  }
  return out;
}

// FW Register Check access findings as Problems entries (1-based line, 0-based columns).
function accessDiagnostics(FRC, TEXT, cFiles, hFiles, lang) {
  const L = TEXT[lang] || TEXT.en, hdr = FRC.parseHeader(hFiles);
  const items = FRC.checkAccess(FRC.scanC(cFiles), hdr).map(f => {
    const macro = f.field || f.name || f.reg;
    const line = cFiles.find(c => c.name === f.file).text.replace(/\r/g, '').split('\n')[f.line - 1];
    const at = line.indexOf(macro), start = at >= 0 ? at : line.length - line.trimStart().length;
    return {file: f.file, line: f.line, start, end: at >= 0 ? at + macro.length : line.trimEnd().length, severity: f.severity,
      message: `${L.R[f.rule]}: ${macro}${f.access ? ` (${f.access})` : ''}. ${L.RH[f.rule]}`};
  });
  return {items, noAccess: ![...hdr.values()].some(e => e.access)};
}

function pscPayload(mode, files) {
  if (mode === 'check') return {mode, slots: {run: files}};
  return {mode: 'compare', slots: {A: files.filter(f => f.group === 'A'), B: files.filter(f => f.group === 'B')}};
}
// Same skip list as the PD Signoff Check page (site/js/app.js); .gz reports are unpacked.
const PD_SKIP = /\.(gif|png|jpe?g|svg|gds|gds2|oas|oasis|def|lef|db|enc|dat|bin|pdf|spef|sdf|v|vg)(\.gz)?$/i;
function reportText(name, bytes) {
  if (PD_SKIP.test(name)) return null;
  return (/\.gz$/i.test(name) ? require('zlib').gunzipSync(bytes) : Buffer.from(bytes)).toString('utf8');
}
module.exports = {webviewHtml, tpePayload, frcPayload, pscPayload, reportText, capSources, accessDiagnostics, HDL};
