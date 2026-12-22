// Vivado: report_timing / report_timing_summary text.
(() => {
  const {num, kindOf, blank, finish} = TPE.util;
  const SLACK = /^[ \t]*Slack(?:[ \t]*\([A-Za-z]+\))?[ \t]*:[ \t]*(?:-?[\d.]+ns|inf)/m;
  const DASH = /^[ \t]*-{10,}(?:[ \t]+-{5,})?[ \t]*$/m;
  const LOC = /^(?:[A-Z][A-Z0-9]*_X\d+Y\d+|[A-Z]{1,2}\d{1,2})$/;

  // Steps of the data-path section: cells and nets with delays.
  function steps(seg) {
    const out = [], lines = seg.split('\n');
    for (let i = 0; i < lines.length; i++) {
      let l = lines[i];
      if (/\(\w+\)\s*$/.test(l) && i + 1 < lines.length && /^\s+-?[\d.]+\s+[\d.]+/.test(lines[i + 1])) l += ' ' + lines[++i].trim();
      const t = l.trim(); if (!t) continue;
      let loc = '', rest = t;
      const f = t.split(/\s+/)[0];
      if (LOC.test(f)) { loc = f; rest = t.slice(f.length).trim(); }
      let m = rest.match(/^net \(fo=(\d+)[^)]*\)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(\S+)/);
      if (m) { out.push({k:'net', type:'net', fo:+m[1], delay:+m[2], at:+m[3], name:m[4], loc}); continue; }
      m = rest.match(/^([A-Za-z]\w*)\s+\(([^)]+)\)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+[rf]\s+(\S+)/);
      if (m) out.push({k:'cell', type:m[1], arc:m[2], delay:+m[3], at:+m[4], name:m[5], loc});
    }
    return out;
  }

  function parsePaths(text) {
    const chunks = text.split(new RegExp('(?=' + SLACK.source + ')', 'm')).filter(c => SLACK.test(c.split('\n')[0]));
    return chunks.map(c => {
      const sm = c.match(/Slack[ \t]*(?:\(([A-Za-z]+)\))?[ \t]*:[ \t]*(-?[\d.]+|inf)/i);
      const part = (a, b) => { const i = c.indexOf(a); if (i < 0) return ''; const e = c.indexOf(b, i); return c.slice(i, e > i ? e : undefined); };
      const srcT = part('Source:', 'Destination:'), dstT = part('Destination:', 'Path Group:');
      const name = x => (x.match(/:\s+(\S+)/) || [])[1] || '?';
      const clk = x => (x.match(/clocked by\s+(\S+)/) || x.match(/against (?:rising|falling)-edge clock\s+(\S+)/) || [])[1] || (/port/.test(x) ? '(port)' : '');
      const dp = c.match(/Data Path Delay:\s+([\d.]+)ns\s*\(logic\s+([\d.]+)ns.*?route\s+([\d.]+)ns/);
      const lv = c.match(/Logic Levels:\s+(\d+)[ \t]*(?:\(([^)\n]*)\))?/);
      const cells = {};
      if (lv && lv[2]) lv[2].trim().split(/\s+/).forEach(x => { const [k, v] = x.split('='); if (v) cells[k] = +v; });
      const segs = c.split(DASH), data = segs.length >= 4 ? segs[2] : (segs[1] || '');
      const st = steps(data);
      const fos = st.filter(s => s.k === 'net').map(s => s.fo);
      const su = (segs[3] || '').match(/\((?:Setup|Hold|Recov|Remov)\w*\)\s+(-?[\d.]+)/);
      const type = ((c.match(/Path Type:\s+(.+)/) || [])[1] || '').trim();
      return finish(blank({tool:'vivado', kind:kindOf(type.split(/\s/)[0]),
        slack: sm && sm[2].toLowerCase() !== 'inf' ? parseFloat(sm[2]) : null,
        src:name(srcT), dst:name(dstT), srcClk:clk(srcT), dstClk:clk(dstT),
        srcPort:/input port/.test(srcT), dstPort:/output port/.test(dstT),
        req:num(/Requirement:\s+(-?[\d.]+)ns/, c), data:dp ? +dp[1] : null, logic:dp ? +dp[2] : null, route:dp ? +dp[3] : null, split:!!dp,
        levels:lv ? +lv[1] : null, cells, skew:num(/Clock Path Skew:\s+(-?[\d.]+)ns/, c), unc:num(/Clock Uncertainty:\s+([\d.]+)ns/, c),
        setup:su ? Math.abs(+su[1]) : null, fo:fos.length ? Math.max(...fos) : null, steps:st}));
    });
  }

  function summary(text) {
    const m = text.match(/WNS\(ns\)[^\n]*\n[^\n]*\n\s*([^\n]+)/);
    const head = k => ((text.match(new RegExp('^\\|\\s*' + k + '\\s*:\\s*(.+)$', 'm')) || [])[1] || '').trim();
    const out = {design:head('Design'), device:head('Device'), tool:head('Tool Version').split(/\s+\(/)[0]};
    if (m) { const v = m[1].trim().split(/\s+/).map(Number);
      if (v.length >= 8 && v.every(isFinite)) Object.assign(out, {wns:v[0], tns:v[1], failEp:v[2], totEp:v[3], whs:v[4], ths:v[5], holdFailEp:v[6]}); }
    return out;
  }

  TPE.parsers.vivado = {
    id:'vivado',
    detect: t => SLACK.test(t) || /Vivado v\./.test(t),
    parse: text => { const t = text.replace(/\r/g, ''); return {tool:'vivado', paths:parsePaths(t), sum:summary(t)}; }
  };
})();
