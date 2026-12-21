// parseLog(text): turns a UVM simulation log into {status, counts, groups of identical failures}.
// shortcut: the whole log is kept in memory, switch to streaming if logs reach hundreds of MB.
(() => {
  const ENTRY = /^#?\s*UVM_(INFO|WARNING|ERROR|FATAL)\s+(?:(.+?)\((\d+)\)\s+)?@\s*([\d.]+)\s*([munpf]?s)?\s*:\s+(\S+)\s+\[([^\]]*)\]\s?(.*)$/;
  const TOTAL = /^#?\s*UVM_(WARNING|ERROR|FATAL)\s*:\s*(\d+)\s*$/;
  const TOOL = /^#?\s*\*\* (Error|Fatal)(?: \([^)]*\))?:\s*(.*)$/;
  const XM = /^xmsim: \*([EF]),ASRTST \((.+),(\d+)\): \(time ([\d.]+) ([MUNPF]?S)\) (Assertion (\S+) has failed.*?)\s*$/;
  const VCS = /^"(.+)", (\d+): (\S+): started at \S+ failed at ([\d.]+)([munpf]?s)/;
  const NS = {s:1e9, ms:1e6, us:1e3, ns:1, ps:1e-3, fs:1e-6};
  const VALUE = String.raw`(?:0b[01xz_]+|0x[0-9a-fxz_]+|\d*'[hbd][0-9a-fxz_]+|-?\d+)(?!\w)`;
  const FIRST = new RegExp(String.raw`(?<![\w.#'])` + VALUE, 'i');
  const FIELD = new RegExp(String.raw`(\w+)=(${VALUE})`, 'gi');
  const REF = new RegExp(String.raw`\bref=(${VALUE})\s+act=(${VALUE})`, 'i');
  const base = f => (f || '').split(/[\\/]/).pop();
  const round = n => +n.toFixed(6);

  // Bit string of a hex or binary literal; null for decimals, whose width is unknown.
  function bits(v) {
    const m = v.replace(/_/g, '').match(/^(?:0x|\d*'(h))([0-9a-fxz]+)$|^(?:0b|\d*'b)([01xz]+)$/i);
    if (!m) return null;
    if (m[3]) return m[3].toLowerCase();
    return [...m[2].toLowerCase()].map(c => /[xz]/.test(c) ? c.repeat(4) : parseInt(c, 16).toString(2).padStart(4, '0')).join('');
  }
  function pair(name, exp, act, time) {
    let e = bits(exp), a = bits(act);
    if (e && a) { const w = Math.max(e.length, a.length); e = e.padStart(w, '0'); a = a.padStart(w, '0'); } else e = a = null;
    return {name, exp, act, expBits:e, actBits:a, time};
  }
  // Expected/actual values that differ in one message.
  function pairsOf(msg, time) {
    const r = msg.match(REF);
    if (r) return [pair('', r[1], r[2], time)];
    const m = msg.match(/EXPECTED(.*?)ACTUAL(.*)$/i);
    if (!m) return [];
    const [exp, act] = [m[1], m[2]].map(s => new Map([...s.matchAll(FIELD)].map(x => [x[1], x[2]])));
    const out = [...exp].filter(([k, v]) => act.has(k) && act.get(k) !== v).map(([k, v]) => pair(k, v, act.get(k), time));
    if (out.length) return out;
    const e = m[1].match(FIRST), a = m[2].match(FIRST);
    return e && a && e[0] !== a[0] ? [pair('', e[0], a[0], time)] : [];
  }
  const shape = s => s.replace(/0b[01xz_]+|0x[0-9a-fxz_]+|\d*'[hbd][0-9a-fxz_]+|-?\b\d+/gi, '#');

  // One assertion or simulator error, from Questa, Xcelium or VCS. The next line may hold the details.
  function toolError(l, next = '') {
    let m = l.match(TOOL);
    if (m) {
      const t = next.match(/Time:\s*([\d.]+)\s*([munpf]?s)/), f = next.match(/File:\s*(.+?)\s+Line:\s*(\d+)/);
      return {sev:m[1].toUpperCase(), msg:m[2], comp:(next.match(/Scope:\s*(\S+)/) || [])[1] || '', file:base(f && f[1]), line:f ? +f[2] : null, time:t ? round(+t[1] * NS[t[2]]) : null};
    }
    if ((m = l.match(XM))) return {sev:m[1] === 'F' ? 'FATAL' : 'ERROR', msg:m[6], comp:m[7], file:base(m[2]), line:+m[3], time:round(+m[4] * NS[m[5].toLowerCase()])};
    if ((m = l.match(VCS))) {
      const why = (next.match(/^\s*(Offending .*?)\s*$/) || [])[1] || 'assertion failed';
      return {sev:'ERROR', msg:m[3].split('.').pop() + ': ' + why, comp:m[3], file:base(m[1]), line:+m[2], time:round(+m[4] * NS[m[5]])};
    }
    return null;
  }

  // Nanoseconds per "@ N" unit: the last UVM time and the $finish time are the same moment.
  function unitNs(lines) {
    const i = lines.findLastIndex(l => /\$finish/.test(l));
    // Questa and VCS print "Time:" just after $finish, Xcelium prints "at time" just before it
    const t = i >= 0 && (lines.slice(i + 1, i + 3).join('\n').match(/Time:\s*([\d.]+)\s*([munpf]?s)/) || (lines[i - 1] || '').match(/at time ([\d.]+) ([MUNPF]?S)/));
    const last = i >= 0 && lines.slice(0, i).findLast(l => ENTRY.test(l));
    const at = last && +last.match(ENTRY)[4];
    if (!t || !at) return null;
    const p = Math.log10(+t[1] * NS[t[2].toLowerCase()] / at);
    return Math.abs(p - Math.round(p)) < 1e-3 ? 10 ** Math.round(p) : null;
  }

  globalThis.parseLog = text => {
    const lines = text.replace(/\r/g, '').split('\n'), groups = new Map(), warnings = new Map(), total = {};
    const known = unitNs(lines), unit = known || 1e-3;
    let test = '', seen = false, printed = 0, assertions = 0, fatals = 0, end = 0, prev = null;
    const add = (key, e, pairs, into = groups) => {
      let g = into.get(key);
      if (!g) into.set(key, g = {...e, count:0, first:e.time, pairs:[], times:[], hits:[]});
      g.count++; g.last = e.time; g.pairs.push(...pairs); g.hits.push({lineNo:e.lineNo, time:e.time, pairs});
      if (e.time != null) g.times.push(e.time);
    };
    lines.forEach((l, i) => {
      let m = l.match(ENTRY);
      if (m) {
        const [, sev, file, line, at, u, comp, id, msg] = m;
        const e = {kind:'uvm', sev, id, comp, file:base(file), line:line ? +line : null, msg, time:round(+at * (u ? NS[u] : unit)), lineNo:i + 1};
        seen = true; end = Math.max(end, e.time);
        if (id === 'RNTST') test = (msg.match(/Running test (\w\S*?)\.*$/) || [])[1] || test;
        if (sev !== 'INFO') {
          if (sev === 'FATAL') fatals++; else if (sev === 'ERROR') printed++;
          let p = pairsOf(msg, e.time);
          // some scoreboards print the values on the line before the error
          if (!p.length && prev && prev.time === e.time && prev.comp === comp) p = pairsOf(prev.msg, e.time);
          add([sev, id, comp, e.file, line, shape(msg)].join('|'), e, p, sev === 'WARNING' ? warnings : groups);
        }
        prev = e;
      } else if ((m = l.match(TOTAL))) { total[m[1]] = +m[2]; seen = true; }
      else if ((m = toolError(l, lines[i + 1]))) {
        assertions++; end = Math.max(end, m.time || 0);
        add(['tool', m.comp, shape(m.msg)].join('|'), {kind:'assert', id:'', ...m, lineNo:i + 1}, []);
      }
    });
    const errors = Math.max(total.ERROR || 0, printed);
    fatals = Math.max(total.FATAL || 0, fatals);
    const finished = total.ERROR != null;
    const status = errors + fatals + assertions ? 'fail' : !seen ? 'unknown' : finished ? 'pass' : 'cut';
    const find = re => (text.match(re) || [])[1] || '';
    const vcs = find(/^Compiler version ([^;\s]+)/m), xm = find(/^TOOL:\s+xrun\S*\s+([^\s:]+)/m);
    const sim = vcs ? 'VCS ' + vcs : xm ? 'Xcelium ' + xm : [find(/^#?\s*(?:\/\/\s*)?(Questa\S* Sim\S*|ModelSim\b.*?)\s*$/m), find(/^#?\s*\/\/\s*Version (\S+)/m)].filter(Boolean).join(' ');
    return {status, finished, test, sim, seed:find(/^SVSEED .*: (\d+)/m) || find(/(?:-sv_seed\s+|\+ntb_random_seed=)(\S+)/), errors, printed, fatals, assertions, warnings:total.WARNING || 0, warnGroups:[...warnings.values()], end, unitKnown:!!known, lines, groups:[...groups.values()]};
  };
})();
