// Link timing-path points back to RTL source lines.
// index(files) reads Verilog/SystemVerilog/VHDL text; resolve(path, idx) maps each register or
// cell on a path to the signal it came from, with its declaration and assignment lines.
(() => {
  const KW = new Set(('module endmodule input output inout wire reg logic bit integer genvar parameter localparam assign always always_ff always_comb ' +
    'always_latch initial begin end if else case casez casex endcase for while generate endgenerate function endfunction task endtask return ' +
    'posedge negedge or and not default typedef struct enum package import interface modport').split(' '));
  const VHDL_KW = new Set('signal port map entity architecture component begin end process if then else elsif case when others generic of is in out'.split(' '));

  // Blank out comments but keep line numbers and columns.
  function stripComments(t, vhdl) {
    if (vhdl) return t.replace(/--[^\n]*/g, m => ' '.repeat(m.length));
    return t.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' ')).replace(/\/\/[^\n]*/g, m => ' '.repeat(m.length));
  }
  const lineAt = (t, i) => { let n = 1; for (let k = 0; k < i; k++) if (t.charCodeAt(k) === 10) n++; return n; };
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function index(files) {
    const modules = new Map();   // name -> {name, file, start, end, body, bodyOff, insts:[{inst, type, line}]}
    for (const f of files) {
      const vhdl = /\.vhdl?$/i.test(f.name);
      const t = stripComments(f.text.replace(/\r/g, ''), vhdl);
      const lines = f.text.replace(/\r/g, '').split('\n');
      if (!vhdl) {
        for (const m of t.matchAll(/\bmodule\s+(?:automatic\s+)?(\w+)/g)) {
          const s = m.index, e = t.indexOf('endmodule', s), end = e < 0 ? t.length : e;
          modules.set(m[1], {name:m[1], file:f.name, lines, body:t.slice(s, end), off:s, src:t, insts:[]});
        }
      } else {
        for (const m of t.matchAll(/\barchitecture\s+\w+\s+of\s+(\w+)\s+is/gi)) {
          const s = m.index, e = t.slice(s).search(/\bend\s+(?:architecture\b|\w+\s*;)\s*$/im), end = e < 0 ? t.length : s + e;
          const name = m[1];
          const ent = t.search(new RegExp('\\bentity\\s+' + esc(name) + '\\s+is', 'i'));
          modules.set(name, {name, file:f.name, lines, body:t.slice(ent >= 0 && ent < s ? ent : s, end), off:ent >= 0 && ent < s ? ent : s, src:t, insts:[], vhdl:true});
        }
      }
    }
    // instances
    for (const m of modules.values()) {
      const re = m.vhdl ? /(\w+)\s*:\s*(?:entity\s+\w+\.)?(\w+)\s+(?:generic|port)\s+map/gi
                        : /(?:^|[;\s])(\w+)\s*(?:#\s*\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))?\s+(\w+)\s*(?:\[[^\]]*\]\s*)?\(/g;
      for (const x of m.body.matchAll(re)) {
        const [type, inst] = m.vhdl ? [x[2], x[1]] : [x[1], x[2]];
        if (KW.has(type) || KW.has(inst) || VHDL_KW.has(type.toLowerCase())) continue;
        if (!modules.has(type) && !m.vhdl) continue;               // only instances of modules we know
        m.insts.push({inst, type, line:lineAt(m.src, m.off + x.index + x[0].indexOf(m.vhdl ? x[1] : x[1]))});
      }
    }
    const child = new Set([...modules.values()].flatMap(m => m.insts.map(i => i.type)));
    const tops = [...modules.keys()].filter(n => !child.has(n));
    return {modules, tops, files:files.map(f => f.name)};
  }

  // Lines in module m that declare or assign signal s.
  function find(m, s) {
    if (!m) return null;
    const re = new RegExp('\\b' + esc(s) + '\\b', m.vhdl ? 'i' : '');
    const first = lineAt(m.src, m.off), n = m.body.split('\n');
    let decl = null; const asg = [];
    n.forEach((l, i) => {
      if (!re.test(l)) return;
      const ln = first + i;
      const isDecl = m.vhdl ? new RegExp('\\bsignal\\b[^;]*\\b' + esc(s) + '\\b|\\b' + esc(s) + '\\s*:\\s*(in|out|inout|buffer)\\b', 'i').test(l)
                            : /\b(reg|wire|logic|bit|integer|input|output|inout)\b/.test(l) && !/<=|=(?!=)/.test(l.split(s)[0]);
      const isAsg = m.vhdl ? new RegExp('\\b' + esc(s) + '\\b(\\s*\\([^)]*\\))?\\s*<=', 'i').test(l)
                           : new RegExp('(^|[^.\\w])' + esc(s) + '(\\s*\\[[^\\]]*\\])*\\s*(<=|=(?!=))').test(l) || new RegExp('\\bassign\\s+' + esc(s) + '\\b').test(l);
      if (isDecl && decl == null) decl = ln;
      if (isAsg) asg.push(ln);
    });
    return decl == null && !asg.length ? null : {decl, asg};
  }

  // Name of the signal a netlist cell was built from: acc_reg[3] -> acc, sum[3]_i_5 -> sum, baud_tick_reg_i_2 -> baud_tick.
  function baseName(n) {
    let s = String(n).replace(/\\/g, '').replace(/~.*$/, '').replace(/\[[^\]]*\]/g, '');
    let prev;
    do { prev = s; s = s.replace(/_i_\d+$|_i$|__\d+$|_n_\d+$|_(?:rep|replica)(?:_\d+)?$|_carry(?:__\d+)?$|_[fb]ret$|_reg$|_inferred$|_CE$|_bufg$/, ''); } while (s !== prev && s);
    return s;
  }
  const generated = n => /^(g\d+|FE_\w+|n_\d+|U\d+|CTS_\w+|\d)/.test(n);

  // gen_lane[0].u_lane -> u_lane, u_core[2] -> u_core (generate blocks and instance arrays)
  const instOf = p => p.replace(/^.*\./, '').replace(/\[[^\]]*\]$/, '');
  // Split a netlist name into instance hierarchy and leaf, per tool.
  function split(name, tool) {
    let n = String(name);
    if (tool === 'quartus') {
      const parts = n.split('|'), leaf = parts.pop();
      return {hier:parts.map(p => { const [type, inst] = p.includes(':') ? p.split(':') : [null, p]; return {inst:instOf(inst), type}; }), leaf};
    }
    if (tool !== 'tempus') n = n.replace(/\/[A-Za-z][A-Za-z0-9_]*(\[\d+\])?$/, '');   // strip the pin
    const parts = n.split('/'), leaf = parts.pop();
    return {hier:parts.filter(Boolean).map(inst => ({inst:instOf(inst), type:null})), leaf};
  }

  // Walk the instance path from a top module.
  function walk(idx, hier) {
    if (!hier.length) return idx.tops.map(t => idx.modules.get(t));
    if (hier[hier.length - 1].type && idx.modules.has(hier[hier.length - 1].type)) return [idx.modules.get(hier[hier.length - 1].type)];
    for (const top of idx.tops) {
      let m = idx.modules.get(top), ok = true;
      for (const h of hier) {
        // generate scopes that the netlist name keeps but that hold no instance of their own are skipped
        const c = m.insts.find(i => i.inst === h.inst);
        if (!c) { if (/^(gen|g_|genblk)/i.test(h.inst)) continue; ok = false; break; }
        m = idx.modules.get(c.type);
      }
      if (ok && m) return [m];
    }
    const last = hier[hier.length - 1].inst;           // fall back to any instance with that name
    const hits = [...idx.modules.values()].flatMap(m => m.insts.filter(i => i.inst === last)).map(i => idx.modules.get(i.type)).filter(Boolean);
    return [...new Set(hits)];
  }

  function locate(idx, name, tool) {
    const {hier, leaf} = split(name, tool);
    if (!leaf || generated(leaf)) return null;
    const base = baseName(leaf);
    if (!base) return null;
    const mods = walk(idx, hier);
    const tryIn = (ms, s) => { for (const m of ms) { const r = find(m, s); if (r) return {m, s, r}; } return null; };
    let hit = tryIn(mods, base) || tryIn(mods, base.replace(/\d+$/, ''));
    if (!hit && !hier.length && base.includes('_')) {
      // flattened names (Genus): u_mac_acc_q -> try acc_q, q ... inside the module whose instance name is the prefix
      const tok = base.split('_');
      for (let k = 1; k < tok.length && !hit; k++) {
        const s = tok.slice(k).join('_'), prefix = tok.slice(0, k).join('_');
        const inst = [...idx.modules.values()].flatMap(m => m.insts).filter(i => i.inst === prefix || prefix.endsWith('_' + i.inst)).map(i => idx.modules.get(i.type));
        hit = tryIn(inst, s);
      }
      if (!hit) hit = tryIn([...idx.modules.values()], base);
    }
    if (!hit) return null;
    return {signal:hit.s, module:hit.m.name, file:hit.m.file, decl:hit.r.decl, asg:hit.r.asg};
  }

  // Unique signals along a path, in path order, with the role of the first and last.
  function resolve(p, idx) {
    if (!idx || !idx.modules.size) return [];
    const names = [p.src, ...p.steps.filter(s => s.k === 'cell').map(s => s.name), p.dst];
    const out = [], seen = new Set();
    names.forEach((n, i) => {
      const r = locate(idx, n, p.tool);
      if (!r) return;
      const key = r.file + '|' + r.module + '|' + r.signal;
      const role = i === 0 ? 'start' : i === names.length - 1 ? 'end' : 'mid';
      if (seen.has(key)) { const o = out.find(x => x.key === key); if (role === 'end') o.role = o.role === 'start' ? 'start' : 'end'; return; }
      seen.add(key); out.push({key, role, from:n, ...r});
    });
    return out;
  }

  const keyOf = (idx, name, tool) => { const r = locate(idx, name, tool); return r ? r.file + '|' + r.module + '|' + r.signal : null; };
  TPE.rtl = {index, resolve, baseName, keyOf};
})();
