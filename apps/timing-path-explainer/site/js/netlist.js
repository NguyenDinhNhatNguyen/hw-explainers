// Post-synthesis Verilog netlists: Vivado write_verilog, Genus write_hdl, Innovus saveNetlist, Quartus .vo.
// index(files) lists every cell instance with its line range; find(idx, name, tool) maps a path point to its instance.
(() => {
  const KW = new Set(('module endmodule input output inout wire reg tri supply0 supply1 assign parameter localparam defparam specify endspecify ' +
    'initial always begin end if else case endcase generate endgenerate genvar integer function endfunction task endtask').split(' '));
  const unesc = n => n.startsWith('\\') ? n.slice(1) : n;
  const strip = t => t.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' ')).replace(/\/\/[^\n]*/g, m => ' '.repeat(m.length))
    .replace(/\(\*[\s\S]*?\*\)/g, m => m.replace(/[^\n]/g, ' '));

  function index(files) {
    const cells = new Map(), modules = new Map();   // cells: instance name -> [{file, module, type, line, end}]
    let count = 0;
    for (const f of files) {
      const src = f.text.replace(/\r/g, ''), t = strip(src);
      const nl = []; for (let i = 0; i < t.length; i++) if (t.charCodeAt(i) === 10) nl.push(i);
      const lineAt = pos => { let lo = 0, hi = nl.length; while (lo < hi) { const m = (lo + hi) >> 1; if (nl[m] < pos) lo = m + 1; else hi = m; } return lo + 1; };
      for (const m of t.matchAll(/\bmodule\s+(\\\S+|\w+)/g)) {
        const s = m.index, e = t.indexOf('endmodule', s), body = t.slice(s, e < 0 ? t.length : e), mod = unesc(m[1]);
        const insts = [];
        // TYPE [#(params)] NAME [range] (   — NAME may be an escaped identifier ending at whitespace
        const re = /(?:^|;|\bendgenerate\b|\bbegin\b|\bend\b)\s*([A-Za-z_][\w$]*)\s*(#\s*\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)\s*)?(\\\S+|[A-Za-z_][\w$]*)\s*(\[[^\]]*\]\s*)?\(/g;
        for (const x of body.matchAll(re)) {
          const type = x[1], name = unesc(x[3]);
          if (KW.has(type) || KW.has(name)) continue;
          const at = s + x.index + x[0].indexOf(x[3]);
          const close = t.indexOf(');', at);
          const cell = {file:f.name, module:mod, type, name, line:lineAt(at), end:lineAt(close < 0 ? at : close), start:lineAt(s + x.index + x[0].search(/[A-Za-z_]/))};
          insts.push(cell); count++;
          if (!cells.has(name)) cells.set(name, []);
          cells.get(name).push(cell);
        }
        modules.set(mod, {name:mod, file:f.name, insts});
      }
    }
    return {cells, modules, count, files:files.map(f => f.name)};
  }

  // Instance name of a path point, without the pin.
  function leafOf(name, tool) {
    let n = String(name);
    if (tool === 'quartus') {
      const parts = n.split('|').map(p => p.includes(':') ? p.slice(p.indexOf(':') + 1) : p);
      return {hier:parts.slice(0, -1), leaf:parts[parts.length - 1], full:parts.join('|')};
    }
    if (tool !== 'tempus') n = n.replace(/\/[A-Za-z][A-Za-z0-9_]*(\[\d+\])?$/, '');
    const parts = n.split('/');
    return {hier:parts.slice(0, -1), leaf:parts[parts.length - 1], full:n};
  }

  function find(idx, name, tool) {
    if (!idx) return null;
    const {hier, leaf, full} = leafOf(name, tool);
    // flattened netlists keep the full hierarchical name as one escaped identifier
    let list = idx.cells.get(full) || idx.cells.get(leaf) || (tool === 'quartus' ? [...idx.cells.entries()].filter(([k]) => k.endsWith(full) || k.startsWith(full + '~')).flatMap(([, v]) => v) : null);
    if (!list || !list.length) return null;
    if (list.length === 1 || !hier.length) return list[0];
    // several cells share the name: keep the one in the module instantiated as the last hierarchy level
    const parent = hier[hier.length - 1].replace(/^.*\./, '').replace(/\[[^\]]*\]$/, '');
    const types = new Set([...idx.modules.values()].flatMap(m => m.insts).filter(c => c.name.replace(/\[[^\]]*\]$/, '') === parent).map(c => c.type));
    return list.find(c => types.has(c.module)) || list[0];
  }

  // Netlist files are recognized by name or by being mostly library cells.
  const looksLikeNetlist = (name, text) => /\.(vo|vg|vm|gv)$/i.test(name) || /netlist|post_?synth|funcsim|_synth\b|\.syn\./i.test(name) ||
    /STRUCTURAL_NETLIST|\bFDRE\b|\bLUT[1-6]\s*#|\bDFF\w*X\d\b|cyclone\w*_lcell|sky130_fd_sc_\w+\s+\S+\s*\(/.test(text.slice(0, 200000));

  TPE.netlist = {index, find, looksLikeNetlist};
})();
