// Quartus Timing Analyzer (TimeQuest): .sta.rpt tables, or the plain-text summary.
(() => {
  const {blank, finish} = TPE.util;
  const cells = l => l.split(';').slice(1, -1).map(x => x.trim());

  function parse(text) {
    const s = text.replace(/\r/g, ''), lines = s.split('\n');
    const val = k => { const m = s.match(new RegExp('^;\\s*' + k + '\\s*;\\s*([^;]+?)\\s*;', 'm')); return m ? m[1] : ''; };
    const sum = {design:val('Revision Name'), device:[val('Device Family'), val('Device Name')].filter(Boolean).join(' '),
      tool:((s.match(/Quartus(?: II| Prime)?[^\n]*?Version\s+[\d.]+/) || [''])[0]).replace(/\s+64-Bit/, ''), fmax:[], corners:[], mpw:null};

    // Fmax per clock (worst over corners)
    for (const m of s.matchAll(/^;\s*([\d.]+) MHz\s*;\s*([\d.]+) MHz\s*;\s*([^;]+?)\s*;/gm)) {
      const c = m[3], f = +m[2], o = sum.fmax.find(x => x.clk === c);
      if (o) o.mhz = Math.min(o.mhz, f); else sum.fmax.push({clk:c, mhz:f});
    }
    // Per-corner setup/hold summaries: "; Slow Model Setup Summary ;" then "; clk ; -4.753 ; -410.986 ;"
    for (let i = 0; i < lines.length; i++) {
      const h = lines[i].match(/^;\s*(.*?)\s*(Setup|Hold|Recovery|Removal|Minimum Pulse Width) Summary\s*;/);
      if (!h) continue;
      for (let j = i + 1; j < Math.min(i + 12, lines.length); j++) {
        const c = cells(lines[j]); if (c.length >= 3 && isFinite(parseFloat(c[1])) && c[0] !== 'Clock')
          sum.corners.push({corner:h[1], check:h[2], clk:c[0], slack:parseFloat(c[1]), tns:parseFloat(c[2])});
        if (/^\s*$/.test(lines[j])) break;
      }
    }
    // Multicorner summary
    const wr = s.match(/^;\s*Worst-case Slack\s*;([^\n]+)/m), tr = s.match(/^;\s*Design-wide TNS\s*;([^\n]+)/m);
    if (wr) { const v = cells(';' + wr[1]).map(parseFloat); sum.wns = v[0]; sum.whs = v[1]; if (isFinite(v[4])) sum.mpw = v[4]; }
    if (tr) sum.tns = parseFloat(cells(';' + tr[1])[0]);
    // Plain-text summary ("Type : ... Setup 'clk'" / "Slack : x" / "TNS : y")
    if (sum.wns == null) {
      let ws = null, wh = null, tn = 0, mp = null;
      for (const m of s.matchAll(/^Type\s*:\s*(.*?)(Setup|Hold|Recovery|Removal|Minimum Pulse Width)[^\n]*\nSlack\s*:\s*(-?[\d.]+)\nTNS\s*:\s*(-?[\d.]+)/gm)) {
        const v = +m[3];
        if (m[2] === 'Setup' || m[2] === 'Recovery') { ws = ws == null ? v : Math.min(ws, v); tn = Math.min(tn, +m[4]); }
        else if (m[2] === 'Minimum Pulse Width') mp = mp == null ? v : Math.min(mp, v);
        else wh = wh == null ? v : Math.min(wh, v);
        sum.corners.push({corner:m[1].trim(), check:m[2], clk:'', slack:v, tns:+m[4]});
      }
      if (ws != null) { sum.wns = ws; sum.whs = wh; sum.tns = tn; sum.mpw = mp; }
    }
    if (sum.mpw == null) { const mp = sum.corners.filter(c => c.check === 'Minimum Pulse Width').map(c => c.slack); if (mp.length) sum.mpw = Math.min(...mp); }

    // Per-path tables; a path seen in several corners keeps its worst slack.
    const best = new Map();
    for (let i = 0; i < lines.length; i++) {
      const h = lines[i].match(/^;\s*(.*?)\s*(Setup|Hold|Recovery|Removal):\s*'([^']+)'\s*;/);
      if (!h) continue;
      let j = i + 1; while (j < lines.length && !/^;\s*Slack\s*;/.test(lines[j])) j++;
      if (j >= lines.length) break;
      const cols = cells(lines[j]), ix = n => cols.indexOf(n);
      for (j = j + 1; j < lines.length; j++) {
        const l = lines[j]; if (l.startsWith('+')) continue; if (!l.startsWith(';')) break;
        const c = cells(l), sl = parseFloat(c[0]); if (!isFinite(sl)) break;
        const g = k => ix(k) >= 0 ? parseFloat(c[ix(k)]) : null;
        const p = finish(blank({tool:'quartus', kind:h[2].toLowerCase(), slack:sl, corner:h[1],
          src:c[ix('From Node')] || '?', dst:c[ix('To Node')] || '?', srcClk:c[ix('Launch Clock')] || h[3], dstClk:c[ix('Latch Clock')] || h[3],
          req:g('Relationship'), skew:g('Clock Skew'), data:g('Data Delay')}));
        const key = p.kind + '|' + p.src + '|' + p.dst, o = best.get(key);
        if (!o || p.slack < o.slack) best.set(key, p);
      }
      i = j;
    }
    return {tool:'quartus', paths:[...best.values()], sum};
  }

  TPE.parsers.quartus = {id:'quartus', detect: t => /TimeQuest|Timing Analyzer|Quartus/i.test(t) && !/Vivado v\./.test(t), parse};
})();
