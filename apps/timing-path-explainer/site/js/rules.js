// Rules: each returns [key, ...args]; the text for a key lives in i18n.js. The first hint is the main cause.
(() => {
  const {count, byModule} = TPE.util;
  const pct = x => Math.round(x * 100) + '%';
  const SITE = /^SLICE_X(\d+)Y(\d+)$/;

  function vivado(p, h, lp, rp) {
    const nets = p.steps.filter(s => s.k === 'net').sort((a, b) => b.delay - a.delay);
    const first = p.steps.find(s => s.k === 'cell');
    if (first && /^RAMB/.test(first.type) && first.delay >= 1.0) h.push(['bramOut', first.delay.toFixed(3)]);
    const dsp = Object.keys(p.cells).some(k => /^DSP/.test(k));
    if (dsp && lp >= 0.5) h.push(['dsp']);
    const carry = (p.cells.CARRY4 || 0) + (p.cells.CARRY8 || 0);
    if (carry >= 6) h.push(['carry', carry]);
    if (p.levels != null && p.levels >= 6 && lp >= 0.45) h.push(['levels', p.levels, pct(lp)]);
    const ln = nets[0];
    if (ln && p.data && ln.delay >= 1.0 && ln.delay / p.data >= 0.4) h.push(['longNet', ln.name, ln.delay.toFixed(3), ln.fo, pct(ln.delay / p.data)]);
    else if (p.fo != null && p.fo >= 100) h.push(['fanout', p.fo]);
    if (/\/(ADDR\w*|DI\w*|WE\w*)(\[\d+\])?$/.test(p.dst) && rp >= 0.6) h.push(['bramIn']);
    else if (rp >= 0.6 && !(ln && ln.delay / p.data >= 0.4)) h.push(['route', pct(rp)]);
    // placement spread between consecutive slices
    const locs = p.steps.filter(s => s.k === 'cell' && SITE.test(s.loc)).map(s => s.loc.match(SITE).slice(1).map(Number).concat([s.loc]));
    let far = null;
    for (let i = 1; i < locs.length; i++) { const d = Math.abs(locs[i][0] - locs[i - 1][0]) + Math.abs(locs[i][1] - locs[i - 1][1]); if (!far || d > far.d) far = {d, a:locs[i - 1][2], b:locs[i][2]}; }
    if (far && far.d >= 40) h.push(['spread', far.a, far.b, far.d]);
  }

  function asic(p, h) {
    const add = count(p.steps, /^ADD[FH]/);
    if (add.n >= 8) h.push(['ripple', add.n, add.d.toFixed(2)]);
    const hi = p.steps.filter(s => s.k === 'cell' && s.fo >= 16).sort((a, b) => b.fo - a.fo)[0];
    if (hi) h.push(['hiFo', hi.name, hi.fo, hi.type]);
    const slow = p.steps.filter(s => s.trans != null && s.trans >= 0.3).sort((a, b) => b.trans - a.trans)[0];
    if (slow) h.push(['slowTrans', slow.name, slow.trans.toFixed(3), slow.type]);
    const bufs = p.steps.filter(s => /FE_OFC/.test(s.name)).length;
    if (bufs >= 3) h.push(['bufs', bufs]);
    if (p.levels != null && p.levels >= 30) h.push(['deep', p.levels]);
  }

  function hot(p, h) {
    if (!p.steps.length || !p.data) return;
    const m = byModule(p).filter(x => x.m !== 'routing')[0];
    if (m && m.d / p.data >= 0.4) h.push(['hot', m.m, m.d.toFixed(2), pct(m.d / p.data)]);
  }

  function hints(p) {
    const h = [];
    const lp = p.data && p.logic != null ? p.logic / p.data : 0, rp = p.data && p.route != null ? p.route / p.data : 0;
    if (!(p.slack != null && p.slack < 0)) {
      if (p.min || p.slack == null || !p.req) return h;
      if (p.tool === 'vivado' && p.slack < 0.4 * p.req && (rp >= 0.8 || (p.fo || 0) >= 100)) h.push(['watch', pct(rp), p.fo]);
      if ((p.tool === 'genus' || p.tool === 'tempus') && p.slack < 0.05 * p.req) { h.push(['tight', p.slack.toFixed(3), (p.slack / p.req * 100).toFixed(1) + '%']); hot(p, h); asic(p, h); }
      return h;
    }
    if (p.kind === 'hold') return [['hold']];
    if (p.kind === 'removal') return [['removal']];
    if (p.tool === 'quartus' && p.kind === 'setup' && p.req != null && Math.abs(p.req - 1) < 1e-6 && p.srcClk === p.dstClk) return [['nosdc', p.srcClk]];
    if (p.kind === 'recovery') h.push(['reset', p.fo]);
    if (p.srcClk && p.dstClk && p.srcClk !== p.dstClk && p.srcClk !== '(port)' && p.dstClk !== '(port)') h.push(['cdc', p.srcClk, p.dstClk]);
    if (p.srcPort || p.dstPort) h.push(['io']);
    if (p.tool === 'vivado') vivado(p, h, lp, rp);
    if (p.tool === 'genus' || p.tool === 'tempus') { asic(p, h); hot(p, h); }
    if (p.skew != null && Math.abs(p.skew) >= 0.3) h.push(['skew', p.skew]);
    if (p.tool === 'quartus') h.push(['qgen']);
    if (!h.length) h.push(['gen']);
    return h;
  }
  TPE.rules = {hints};
})();
