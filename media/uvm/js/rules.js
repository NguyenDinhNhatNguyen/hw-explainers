// explain(group): likely causes as [{key, name, arg}], first one is the main cause.
// name is the signal the hint is about; the wording for each key lives in i18n.js.
(() => {
  const same = list => list.every(x => x === list[0]);

  function signal(name, pairs) {
    const exp = pairs.map(p => p.exp), act = pairs.map(p => p.act), out = [];
    const add = (key, arg = '') => out.push({key, name, arg});
    if (act.some(v => /[xz]/i.test(v.replace(/^0x/i, '')))) { add('unknown'); return out; }
    guess(pairs).forEach(k => add(k));                          // bit patterns: patterns.js
    if (exp.every(v => v === '1') && act.every(v => v === '0')) add('never');
    else if (exp.every(v => v === '0') && act.every(v => v === '1')) add('extra');
    else if (pairs.length >= 3 && [...exp, ...act].every(v => /^(0|-?[1-9]\d*)$/.test(v))) {
      const d = pairs.map(p => p.act - p.exp);
      if (same(d) && Math.abs(d[0]) === 1) add('offset', d[0] > 0 ? '+1' : '-1');   // only off by one points at a counter
    }
    if (pairs.length >= 3 && same(act) && new Set(exp).size >= 3) add('frozen', act[0]);
    return out;
  }

  globalThis.explain = g => {
    const out = g.kind === 'assert' ? [{key:'assert', name:'', arg:''}] : [];
    for (const n of new Set(g.pairs.map(p => p.name))) out.push(...signal(n, g.pairs.filter(p => p.name === n)));
    return out.length ? out : [{key:'gen', name:'', arg:''}];
  };
})();
