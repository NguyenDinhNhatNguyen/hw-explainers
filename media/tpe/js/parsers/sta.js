// OpenSTA / OpenROAD / Synopsys PrimeTime report_checks or report_timing (beta: slack, ends, clocks only).
(() => {
  const {blank, finish} = TPE.util;
  const numAround = (l, key) => { const m = l.match(new RegExp('(-?\\d+\\.\\d+)\\s+' + key)) || l.match(new RegExp(key + '\\s+(-?\\d+\\.\\d+)')); return m ? +m[1] : null; };
  function parse(text) {
    const s = text.replace(/\r/g, '');
    const chunks = s.split(/(?=^\s*Startpoint:)/m).filter(c => /^\s*Startpoint:/.test(c) && /slack/.test(c));
    const paths = chunks.map(c => {
      const sp = c.match(/Startpoint:\s+(\S+)(?:\s*\(([^)]*)\))?/) || [], ep = c.match(/Endpoint:\s+(\S+)(?:\s*\(([^)]*)\))?/) || [];
      const clk = x => ((x || '').match(/clocked by\s+(\S+)/) || [])[1] || (/input port/.test(x || '') ? '(port)' : '');
      const type = ((c.match(/Path Type:\s+(\w+)/) || [])[1]) || 'max';
      const lines = c.split('\n');
      const lineOf = k => lines.find(l => l.includes(k)) || '';
      const sl = lineOf('slack');
      return finish(blank({tool:'sta', kind:type === 'min' ? 'hold' : 'setup', shallow:true,
        slack:numAround(sl, 'slack \\((?:MET|VIOLATED)[^)]*\\)'), src:sp[1] || '?', dst:ep[1] || '?', srcClk:clk(sp[2]), dstClk:clk(ep[2]), srcPort:/input port/.test(sp[2] || ''), dstPort:/output port/.test(ep[2] || ''),
        arrival:numAround(lineOf('data arrival time'), 'data arrival time'), required:numAround(lineOf('data required time'), 'data required time')}));
    });
    const tool = /PrimeTime|pt_shell/i.test(s) ? 'PrimeTime' : /OpenROAD|OpenSTA/i.test(s) ? 'OpenSTA' : '';
    return {tool:'sta', paths, sum:{design:((s.match(/Design\s*:\s*(\S+)/) || [])[1]) || '', device:'', tool}};
  }
  TPE.parsers.sta = {id:'sta', detect: t => /^\s*Startpoint:/m.test(t) && /slack \((?:MET|VIOLATED)/.test(t), parse};
})();
