#!/usr/bin/env node
// FW Register Check on the command line. Same checks as the web page, no network, no dependencies.
// Exit code: 0 nothing to fix, 1 something to fix, 2 usage or file error.
'use strict';
const fs = require('fs'), path = require('path');
require('./site/js/core.js');
const F = globalThis.FRC;

const USAGE = `usage:
  node cli.js diff  --old <h files|dirs> --new <h files|dirs> [--app <c/h files|dirs>]
  node cli.js check --hdr <h files|dirs> --app <c/h files|dirs>
  node cli.js runs  <run1.log|-> [run2.log] [--re '<regex with (?<step>) and (?<result>)>'] [--pass <word>] [--fail <word>]
Options: --json (machine-readable output), -h/--help, -V/--version. "-" reads a log from stdin.
Folders are read recursively: .h for headers, .c and .h for app code.`;
const SEV = {removed: 'fix', access: 'fix', value: 'review', reset: 'review', text: 'review'};

function fail(msg) { process.stderr.write(msg + '\n'); process.exit(2); }

// Expand files and folders; folders keep only the given extensions.
function read(list, exts) {
  const out = [];
  const walk = p => {
    try {
      if (fs.statSync(p).isDirectory()) for (const n of fs.readdirSync(p).sort()) { const q = path.join(p, n); if (fs.statSync(q).isDirectory() || exts.includes(path.extname(n).toLowerCase())) walk(q); }
      else out.push({name: p, text: fs.readFileSync(p, 'utf8')});
    } catch (e) { fail('cannot read ' + p); }
  };
  list.forEach(walk);
  return out;
}

// Flags that take one value, several values, or none. Anything else is an error.
const ONE = ['re', 'pass', 'fail'], MANY = ['old', 'new', 'hdr', 'app'], NONE = ['json', 'help', 'version'];
const SHORT = {h: 'help', V: 'version'};
function parseArgs(argv) {
  const opt = {_: []};
  let key = '_';
  for (const a of argv) {
    const k = a.startsWith('--') ? a.slice(2) : /^-[hV]$/.test(a) ? SHORT[a[1]] : null;
    if (k === null) {
      if (key !== '_' && ONE.includes(key) && opt[key].length) key = '_';
      (opt[key] = opt[key] || []).push(a);
      continue;
    }
    if (!ONE.includes(k) && !MANY.includes(k) && !NONE.includes(k)) fail('unknown option ' + a + '\n' + USAGE);
    opt[k] = opt[k] || [];
    key = NONE.includes(k) ? '_' : k;
  }
  return opt;
}
const json = obj => console.log(JSON.stringify(obj, (k, v) => typeof v === 'bigint' ? hex(v) : v, 2));

const stdin = () => { try { return fs.readFileSync(0, 'utf8'); } catch (e) { fail('cannot read stdin'); } };
const hex = v => v < 0n ? v.toString() : '0x' + v.toString(16).toUpperCase();
const shown = (e, kind) => !e ? '-' : kind === 'access' ? e.access : kind === 'reset' ? hex(e.reset) : e.value != null ? hex(e.value) : ((e.args || '') + ' ' + e.text).trim();
const cell = rs => rs ? rs.map(r => r.result + (r.detail ? ' ' + r.detail : '')).join(' | ') : '-';

function diff(o) {
  if (!o.old || !o.new) fail(USAGE);
  const a = F.parseHeader(read(o.old, ['.h'])), b = F.parseHeader(read(o.new, ['.h']));
  const d = F.diffHeaders(a, b), app = F.scanC(read(o.app || [], ['.c', '.h'])), u = F.usages(app, d);
  const changes = d.filter(x => x.kind !== 'added'), added = d.filter(x => x.kind === 'added');
  if (!changes.length && !added.length) { o.json ? json({changes: [], added: [], fix: 0, review: 0}) : console.log('No change between the two header sets.'); return 0; }
  let fix = 0, review = 0;
  for (const x of changes) {
    const ls = u.get(x.name) || [];
    SEV[x.kind] === 'fix' ? fix += ls.length : review += ls.length;
  }
  if (o.json) {
    json({changes: changes.map(x => ({name: x.name, kind: x.kind, a: shown(x.a, x.kind), b: shown(x.b, x.kind), uses: (u.get(x.name) || []).map(l => ({file: l.file, line: l.line, text: l.text}))})), added: added.map(x => x.name), fix, review});
    return fix ? 1 : 0;
  }
  for (const x of changes) {
    const ls = u.get(x.name) || [];
    console.log(`${x.name}  ${x.kind}  ${shown(x.a, x.kind)} -> ${shown(x.b, x.kind)}${ls.length ? '' : '  (not used)'}`);
    for (const l of ls) console.log(`   ${l.file}:${l.line}  ${l.text}`);
  }
  if (added.length) console.log('added: ' + added.map(x => x.name).join(', '));
  console.log(`\n${changes.length} macros changed, ${fix} lines to fix, ${review} lines to review.`);
  return fix ? 1 : 0;
}

function check(o) {
  if (!o.hdr || !o.app) fail(USAGE);
  const hdr = F.parseHeader(read(o.hdr, ['.h'])), found = F.checkAccess(F.scanC(read(o.app, ['.c', '.h'])), hdr);
  const fix = found.filter(f => f.severity === 'fix').length;
  if (o.json) { json({findings: found, fix, review: found.length - fix}); return fix ? 1 : 0; }
  if (![...hdr.values()].some(e => e.access)) console.log('note: no access type found in header comments (such as /* RO */), only unknown macros are checked.');
  for (const f of found) console.log(`${f.file}:${f.line}  ${f.rule}  ${f.severity}  ${[f.reg, f.field || f.name, f.access].filter(Boolean).join(' ')}\n   ${f.text.replace(/\n\s*/g, ' ')}`);
  console.log(`\n${fix} to fix, ${found.length - fix} to review.`);
  return fix ? 1 : 0;
}

function runs(o) {
  const logs = o._.slice(1);
  if (!logs.length || logs.length > 2) fail(USAGE);
  let opt = null;
  if ((o.pass || o.fail) && !o.re) fail('--pass and --fail need --re');
  if (o.re) {
    const src = o.re.join(' ');
    try { new RegExp(src); } catch (e) { fail('bad --re pattern: ' + e.message); }
    if (!/\(\?<step>/.test(src) || !/\(\?<result>/.test(src)) fail('--re needs the groups (?<step>...) and (?<result>...)');
    opt = {re: src, pass: (o.pass || [])[0], fail: (o.fail || [])[0]};
  }
  const [A, B] = logs.map(p => F.parseRuns(p === '-' ? stdin() : read([p], [])[0].text, opt));
  if (!A.size) { if (o.json) { json({steps: []}); return 1; } console.log('No step result lines found. Use --re for another log format.'); return 1; }
  if (!B) {
    const st = [...A].map(([step, rs]) => [step, rs, F.worst(rs)]), fails = st.filter(x => x[2] === 'FAIL');
    if (o.json) { json({steps: st.map(([step, results, state]) => ({step, state, results}))}); return fails.length ? 1 : 0; }
    for (const [step, rs] of fails) console.log(`${step}  ${cell(rs)}  (line ${rs.map(r => r.line).join(', ')})`);
    console.log(`\n${fails.length} of ${st.length} steps fail, ${st.filter(x => x[2] === 'PASS').length} pass, ${st.filter(x => x[2] === 'SKIP').length} skipped.`);
    return fails.length ? 1 : 0;
  }
  const cmp = F.compareRuns(A, B), n = s => cmp.filter(x => x.state === s).length;
  if (o.json) { json({steps: cmp}); return n('broke') ? 1 : 0; }
  for (const x of cmp.filter(x => x.state !== 'same')) console.log(`${x.step}  ${x.state}  [${cell(x.a)}] -> [${cell(x.b)}]`);
  console.log(`\n${n('broke')} broke, ${n('fixed')} fixed, ${n('still')} still fail, ${n('changed')} changed, ${n('new')} new, ${n('gone')} gone, ${n('same')} unchanged.`);
  return n('broke') ? 1 : 0;
}

const o = parseArgs(process.argv.slice(2)), cmd = {diff, check, runs}[o._[0]];
if (o.help) { console.log(USAGE); process.exit(0); }
if (o.version) { console.log(require('./package.json').version); process.exit(0); }
if (!cmd) fail(USAGE);
process.exit(cmd(o));
