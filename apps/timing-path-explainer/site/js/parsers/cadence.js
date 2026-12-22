// Cadence Genus (report_timing, ps) and Tempus (report_timing, ns; report_constraint -all_violators).
(() => {
  const {blank, finish, kindOf} = TPE.util;

  // ---- Genus: "Path 1: MET (11 ps) Setup Check with Pin .../CK->D"
  function genus(s) {
    const sum = {design:((s.match(/^\s*Module:\s+(\S+)/m) || [])[1]) || '', device:((s.match(/Operating conditions:\s+(\S+)/) || [])[1]) || '',
      tool:((s.match(/Genus\(TM\)[^\n]*?(\d[\w.-]+)\s*$/m) || [])[0] || 'Genus').replace(/\s+Synthesis Solution\s+/, ' ').trim(), units:'ps'};
    const chunks = s.split(/(?=^Path \d+:)/m).filter(c => /^Path \d+:/.test(c));
    const paths = chunks.map(c => {
      const ns = v => v == null ? null : v / 1000;
      const g = re => { const m = c.match(re); return m ? parseFloat(m[1]) : null; };
      const h = c.match(/^Path \d+:\s*(MET|VIOLATED)\s*\((-?\d+)\s*ps\)\s*(\w+)\s+Check/m) || [];
      const clocks = [...c.matchAll(/^\s*Clock:\s*\(\w\)\s*(\S+)/gm)].map(m => m[1]);
      const edge = c.match(/Clock Edge:\+\s*(-?\d+)\s+(-?\d+)/);
      const st = [];
      for (const l of c.split('\n')) {
        const m = l.match(/^\s+(\S+)\s+(\S+)\s+(\S+)\s+([RF])\s+(\S+)\s+(\d+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(-?\d+)\s+\(/);
        if (!m || m[5] === '(arrival)') continue;
        const d = parseFloat(m[9]);
        st.push({k:'cell', name:m[1], arc:m[3], type:m[5], fo:+m[6], trans:isFinite(+m[8]) ? +m[8] / 1000 : null,
          delay:isFinite(d) ? d / 1000 : 0, at:+m[10] / 1000});
      }
      const comb = st.filter(x => !/->Q|CK->|CK->Q/.test(x.arc) && x.arc !== '-');
      const cellsC = {}; comb.forEach(x => cellsC[x.type] = (cellsC[x.type] || 0) + 1);
      const data = ns(g(/Data Path:-\s*(-?\d+)/));
      return finish(blank({tool:'genus', kind:kindOf(h[3] || 'Setup'), slack:ns(g(/Slack:=\s*(-?\d+)/)) ?? ns(+h[2]),
        src:((c.match(/Startpoint:\s*\(\w\)\s*(\S+)/) || [])[1]) || '?', dst:((c.match(/Endpoint:\s*\(\w\)\s*(\S+)/) || [])[1]) || '?',
        srcClk:clocks[0] || '', dstClk:clocks[1] || clocks[0] || '', req:edge ? (+edge[1] - +edge[2]) / 1000 : null,
        data, logic:data, route:null, split:false, unc:ns(g(/Uncertainty:-\s*(-?\d+)/)), setup:ns(g(/(?:Setup|Hold):-?\+?\s*(-?\d+)/)),
        skew:0, levels:comb.length, cells:{}, cellCount:cellsC, fo:st.length ? Math.max(...st.map(x => x.fo)) : null, steps:st}));
    });
    return {tool:'genus', paths, sum};
  }

  // ---- Tempus: "Path 1: MET Setup Check with Pin ..."
  function tempus(s) {
    const sum = {design:((s.match(/^#\s*Design:\s+(\S+)/m) || [])[1]) || '', device:'', tool:((s.match(/Cadence Tempus\s+(\S+)/) || [])[0]) || 'Tempus', drv:[]};
    const chunks = s.split(/(?=^Path \d+:)/m).filter(c => /^Path \d+:/.test(c));
    const paths = chunks.map(c => {
      const g = re => { const m = c.match(re); return m ? parseFloat(m[1]) : null; };
      const h = c.match(/^Path \d+:\s*(MET|VIOLATED)\s+(\w+)\s+Check/m) || [];
      const ep = c.match(/^Endpoint:\s+(\S+).*?edge of '([^']+)'/m) || [], bp = c.match(/^Beginpoint:\s+(\S+).*?edge of '([^']+)'/m) || [];
      const begin = g(/=\s*Beginpoint Arrival Time\s+(-?[\d.]+)/) ?? 0;
      const st = [];
      for (const l of c.split('\n')) {
        const m = l.match(/^\s+(\S+)\s+(\S+(?: [\^v])?(?: -> \S+ [\^v])?)\s+(\S+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*$/);
        if (!m || m[3] === '-') continue;
        st.push({k:'cell', name:m[1], arc:m[2], type:m[3], delay:+m[4], at:+m[5]});
      }
      const arr = g(/^\s*-?\s*Arrival Time\s+(-?[\d.]+)/m), other = g(/Other End Arrival Time\s+(-?[\d.]+)/);
      const data = arr != null ? +(arr - begin).toFixed(3) : null;
      const comb = st.filter(x => !/CK \S -> Q/.test(x.arc));
      return finish(blank({tool:'tempus', kind:kindOf(h[2] || 'Setup'), slack:g(/Slack Time\s+(-?[\d.]+)/),
        src:bp[1] || '?', dst:ep[1] || '?', srcClk:bp[2] || '', dstClk:ep[2] || '', req:g(/Phase Shift\s+(-?[\d.]+)/),
        data, logic:data, route:null, split:false, unc:g(/Uncertainty\s+(-?[\d.]+)/), setup:g(/[-+]\s*(?:Setup|Hold)\s+(-?[\d.]+)/),
        skew:other != null ? +(other - begin).toFixed(3) : null, levels:comb.length, steps:st,
        view:((c.match(/Analysis View:\s+(\S+)/) || [])[1]) || ''}));
    });
    // report_constraint -all_violators: "Check type : max_transition" blocks
    for (const blk of s.split(/^Check type\s*:\s*/m).slice(1)) {
      const check = blk.split('\n')[0].trim();
      for (const m of blk.matchAll(/^\s+(\S+)\s*\n\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(\S+)\s*$/gm))
        sum.drv.push({check, pin:m[1], req:+m[2], act:+m[3], slack:+m[4]});
    }
    const sec = (name) => { const m = s.match(new RegExp('^' + name + '\\n-+\\n([\\s\\S]*?)(?=\\n\\n\\S|$)', 'm')); return m ? m[1] : ''; };
    if (/No paths found/.test(sec('max_delay/setup'))) sum.setupClean = true;
    if (/No paths found/.test(sec('min_delay/hold'))) sum.holdClean = true;
    return {tool:'tempus', paths, sum};
  }

  TPE.parsers.genus = {id:'genus', detect: t => /Genus\(TM\)|Setup Check with Pin [^\n]*->/.test(t) && /\(\d+ ps\)|Clock Edge:\+/.test(t), parse: t => genus(t.replace(/\r/g, ''))};
  TPE.parsers.tempus = {id:'tempus', detect: t => /Cadence Tempus|Beginpoint Arrival Time|^Check type\s*:/m.test(t), parse: t => tempus(t.replace(/\r/g, ''))};
})();
