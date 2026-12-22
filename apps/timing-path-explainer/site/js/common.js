// Shared helpers. Every parser returns { tool, paths, sum } where each path has this shape:
// { tool, kind:'setup'|'hold'|'recovery'|'removal', min, slack, src, dst, srcClk, dstClk,
//   req, data, logic, route, split, skew, unc, setup, levels, cells:{TYPE:n}, fo,
//   steps:[{k:'cell'|'net', type, arc, delay, at, name, loc, fo, trans}] }   (all times in ns)
window.TPE = window.TPE || {parsers:{}};
TPE.util = (() => {
  const num = (re, t) => { const m = t.match(re); return m ? parseFloat(m[1]) : null; };
  const kindOf = s => /hold/i.test(s) ? 'hold' : /removal/i.test(s) ? 'removal' : /recovery/i.test(s) ? 'recovery' : 'setup';
  const blank = o => Object.assign({tool:'', kind:'setup', min:false, slack:null, src:'?', dst:'?', srcClk:'', dstClk:'',
    req:null, data:null, logic:null, route:null, split:false, skew:null, unc:null, setup:null, levels:null, cells:{}, fo:null, steps:[]}, o);
  const finish = p => { p.min = p.kind === 'hold' || p.kind === 'removal'; return p; };

  // Register group: drop the pin and bus indices so related bits group together.
  const regGroup = n => String(n).replace(/\/[A-Z][A-Z0-9_]*$/, '').replace(/\[\d+\]/g, '[*]');

  // Module that a cell belongs to. Generated glue cells (g123, FE_*) get "parent/*".
  function moduleOf(name, tool) {
    let inst = String(name);
    if (tool === 'quartus') return inst.includes('|') ? inst.slice(0, inst.lastIndexOf('|')) : inst;
    if (tool !== 'tempus') inst = inst.replace(/\/[^/]+$/, '');          // strip the pin
    const i = inst.lastIndexOf('/'), parent = i >= 0 ? inst.slice(0, i) : '', last = inst.slice(i + 1);
    if (tool === 'vivado') return parent || '(top)';
    if (/^(g\d+|FE_|n_\d|U\d+$)/.test(last)) return (parent || '') + '/*';
    const base = last.replace(/(__\d+)+$/, '').replace(/_g\d+$/, '').replace(/_\d+_\d+$/, '').replace(/_reg(\[\d+\])*$/, '');
    return (parent ? parent + '/' : '') + base;
  }
  const OPS = {lt:'compare <', gt:'compare >', le:'compare ≤', ge:'compare ≥', eq:'compare =', add:'add', sub:'subtract', sll:'shift left', srl:'shift right', sra:'shift right arith', mul:'multiply'};
  function prettyModule(m) {
    let s = String(m).replace(/^soc\//, '').replace(/_u_/g, '/').replace(/\bu_/g, '');
    if (s === '*' || s.endsWith('/*')) {
      const par = String(m).slice(0, -2), last = par.split('/').pop();
      s = s.slice(0, -2);
      return /(^|_)u_/.test(last) ? s : (s || 'top') + ' (flattened logic)';
    }
    let tag = '';
    const fa = s.match(/^(.*?)final_adder[_/](.*?)(?:_shannon_mux_\d+)?$/);
    if (fa) { s = fa[1] + fa[2]; tag = 'adder'; }
    const op = s.match(/_(lt|gt|le|ge|eq|add|sub|sll|srl|sra|mul)(?:_\d+)*$/);
    if (op) { s = s.slice(0, op.index); tag = OPS[op[1]]; }
    return tag ? s + ' (' + tag + ')' : s;
  }
  // Delay per module over the whole path, largest first.
  function byModule(p) {
    const m = new Map();
    for (const s of p.steps) {
      if (s.k !== 'cell' || !s.delay) continue;
      const k = prettyModule(moduleOf(s.name, p.tool)), o = m.get(k) || {m:k, d:0, n:0};
      o.d += s.delay; o.n++; m.set(k, o);
    }
    for (const s of p.steps) if (s.k === 'net') { const o = m.get('routing') || {m:'routing', d:0, n:0}; o.d += s.delay; o.n++; m.set('routing', o); }
    return [...m.values()].sort((a, b) => b.d - a.d);
  }
  const count = (steps, re) => { const c = steps.filter(s => s.k === 'cell' && re.test(s.type || '')); return {n:c.length, d:c.reduce((a, s) => a + (s.delay || 0), 0)}; };
  // Longest run of consecutive cells whose type matches re.
  function run(steps, re) {
    let best = {n:0, d:0}, cur = {n:0, d:0};
    for (const s of steps) {
      if (s.k !== 'cell') continue;
      if (re.test(s.type || '')) { cur.n++; cur.d += s.delay || 0; if (cur.n > best.n) best = {...cur}; }
      else cur = {n:0, d:0};
    }
    return best;
  }
  // Paths grouped by start and end register group.
  function hotspots(paths) {
    const pick = paths.filter(p => p.slack != null && p.slack < 0 && !p.min);
    const base = pick.length ? pick : paths.filter(p => !p.min).slice(0, 20);
    const count = f => { const m = new Map(); base.forEach(p => { const k = f(p); m.set(k, (m.get(k) || 0) + 1); });
      return [...m.entries()].sort((a, b) => b[1] - a[1]); };
    return {failing: !!pick.length, total: base.length, src: count(p => regGroup(p.src)), dst: count(p => regGroup(p.dst))};
  }
  return {num, kindOf, blank, finish, regGroup, moduleOf, prettyModule, byModule, count, run, hotspots};
})();
