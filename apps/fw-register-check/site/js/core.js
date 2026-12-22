// Text-level readers for C register headers, firmware C files and board logs.
// No compiler: macros are evaluated only when their value is plain integer arithmetic.
(function () {
  'use strict';
  const ACCESS = /\b(RW1C|W1C|W0C|W1S|R2C|RC|ROC|RO|WO|RWI|RW)\b/i;
  const READ_ONLY = new Set(['RO', 'RC', 'R2C', 'ROC']);
  const READ_CLEARS = new Set(['RC', 'R2C', 'ROC']);
  const CLEAR_ON_WRITE = new Set(['W1C', 'W0C', 'RW1C']);
  const REG_SUFFIX = /_(OFFSET|OFS|ADDR|REG)$/;
  const FIELD_SUFFIX = /_(MSK|MASK|Msk|BIT|BM)$/;

  // ---------- integer expressions with BigInt ----------
  function evalExpr(src, lookup) {
    const toks = src.match(/0[xX][0-9a-fA-F]+[uUlL]*|0[bB][01]+[uUlL]*|\d+[uUlL]*|[A-Za-z_]\w*|<<|>>|\S/g) || [];
    let i = 0;
    const peek = () => toks[i], next = () => toks[i++];
    const num = t => {
      t = t.replace(/[uUlL]+$/, '');
      return /^0[0-7]+$/.test(t) ? BigInt('0o' + t.slice(1)) : BigInt(t);
    };
    const levels = [['|'], ['^'], ['&'], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
    const bin = (a, op, b) => {
      switch (op) {
        case '|': return a | b; case '^': return a ^ b; case '&': return a & b;
        case '<<': return a << b; case '>>': return a >> b;
        case '+': return a + b; case '-': return a - b; case '*': return a * b;
        case '/': if (!b) throw 0; return a / b;
        case '%': if (!b) throw 0; return a % b;
      }
    };
    function level(n) {
      if (n === levels.length) return unary();
      let v = level(n + 1);
      while (levels[n].includes(peek())) v = bin(v, next(), level(n + 1));
      return v;
    }
    function unary() {
      const t = next();
      if (t === undefined) throw 0;
      if (t === '-') return -unary();
      if (t === '+') return unary();
      // shortcut: ~ wraps to 32 bits unless the value is already wider, enough for 32-bit SoCs
      if (t === '~') { const v = unary(); return ~v & (v >> 32n ? 0xFFFFFFFFFFFFFFFFn : 0xFFFFFFFFn); }
      if (t === '(') { const v = level(0); if (next() !== ')') throw 0; return v; }
      if (/^\d/.test(t)) return num(t);
      if (/^[A-Za-z_]/.test(t)) { const v = lookup(t); if (v === null || v === undefined) throw 0; return v; }
      throw 0;
    }
    try {
      const v = level(0);
      return i === toks.length ? v : null;
    } catch (e) { return null; }
  }

  // ---------- headers ----------
  // files: one text, or [{name, text}]. Returns Map name -> {name, file, line, text, value, access, reset, args}.
  function parseHeader(input, file) {
    const files = typeof input === 'string' ? [{ name: file || 'header.h', text: input }] : input;
    const map = new Map();
    for (const f of files) {
      const lines = f.text.split(/\r?\n/);
      for (let n = 0; n < lines.length; n++) {
        const start = n;
        let l = lines[n];
        while (/\\\s*$/.test(l) && n + 1 < lines.length) l = l.replace(/\\\s*$/, ' ') + lines[++n];
        const m = /^\s*#\s*define\s+([A-Za-z_]\w*)(\([^)]*\))?(.*)$/.exec(l);
        if (!m) continue;
        let body = m[3], comment = '';
        const c = body.search(/\/\*|\/\//);
        if (c >= 0) { comment = body.slice(c).replace(/^\/\*|\*\/\s*$|^\/\//g, ''); body = body.slice(0, c); }
        body = body.trim();
        if (!body && !m[2]) continue; // include guards and flags
        const acc = ACCESS.exec(comment), rst = /reset\s*[:=]?\s*(0x[0-9a-f]+|\d+)/i.exec(comment);
        map.set(m[1], {
          name: m[1], file: f.name, line: start + 1, text: body, args: m[2] || null, comment: comment.trim(),
          access: acc ? acc[1].toUpperCase() : null, reset: rst ? BigInt(rst[1]) : null, value: undefined,
        });
      }
    }
    const busy = new Set();
    const value = name => {
      const e = map.get(name);
      if (!e || e.args) return null;
      if (e.value !== undefined) return e.value;
      if (busy.has(name)) return null;
      busy.add(name);
      e.value = evalExpr(e.text, value);
      busy.delete(name);
      return e.value;
    };
    for (const e of map.values()) e.args ? (e.value = null) : value(e.name);
    return map;
  }

  // -> [{name, kind: removed|added|value|access|reset|text, a, b}]
  function diffHeaders(a, b) {
    const out = [], norm = e => (e.args || '') + e.text.replace(/\s+/g, '');
    for (const [name, x] of a) {
      const y = b.get(name);
      if (!y) { out.push({ name, kind: 'removed', a: x, b: null }); continue; }
      let kind = null;
      if (x.value !== null && y.value !== null) { if (x.value !== y.value) kind = 'value'; }
      else if (norm(x) !== norm(y)) kind = 'text';
      if (!kind && x.access && y.access && x.access !== y.access) kind = 'access';
      if (!kind && x.reset !== null && y.reset !== null && x.reset !== y.reset) kind = 'reset';
      if (kind) out.push({ name, kind, a: x, b: y });
    }
    for (const [name, y] of b) if (!a.has(name)) out.push({ name, kind: 'added', a: null, b: y });
    return out;
  }

  // ---------- C files ----------
  // Blank comments, strings and char literals with spaces, keeping line breaks and offsets.
  function blank(text) {
    let out = '', i = 0;
    const keep = s => s.replace(/[^\n]/g, ' ');
    while (i < text.length) {
      const two = text.substr(i, 2), ch = text[i];
      let j;
      if (two === '/*') { j = text.indexOf('*/', i + 2); j = j < 0 ? text.length : j + 2; }
      else if (two === '//') { j = text.indexOf('\n', i); if (j < 0) j = text.length; }
      else if (ch === '"' || ch === "'") {
        j = i + 1;
        while (j < text.length && text[j] !== ch && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
        j++;
        if (text[i - 1] !== undefined && /\w/.test(text[i - 1]) && ch === "'") { out += ch; i++; continue; }
      } else { out += ch; i++; continue; }
      out += keep(text.slice(i, j)); i = j;
    }
    return out;
  }

  function scanC(files) {
    return files.map(f => {
      const clean = blank(f.text), lineStart = [0];
      for (let k = 0; k < clean.length; k++) if (clean[k] === '\n') lineStart.push(k + 1);
      const lineOf = pos => { let lo = 0, hi = lineStart.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; lineStart[mid] <= pos ? lo = mid : hi = mid - 1; } return lo + 1; };
      const defines = new Set();
      let code = clean.replace(/^[ \t]*#[^\n]*(\\\n[^\n]*)*/gm, s => {
        const m = /#\s*define\s+([A-Za-z_]\w*)/.exec(s);
        if (m) defines.add(m[1]);
        return s.replace(/[^\n]/g, ' ');
      });
      // Names the file declares itself also count as defined: enum constants and uppercase tables or constants.
      for (const e of code.matchAll(/\benum\b[^{;]*\{([^}]*)\}/g)) for (const part of e[1].split(',')) { const n = /^\s*([A-Za-z_]\w*)/.exec(part); if (n) defines.add(n[1]); }
      for (const d of code.matchAll(/\b([A-Za-z_]\w*)[\s*]+([A-Z][A-Z0-9_]*)\s*(?:\[|=(?!=))/g)) if (!/^(return|case|sizeof|else|do|goto)$/.test(d[1])) defines.add(d[2]);
      const statements = [];
      const re = /[^;{}]+/g;
      let m;
      while ((m = re.exec(code))) {
        const lead = m[0].search(/\S/);
        if (lead < 0) continue;
        statements.push({ text: m[0], pos: m.index + lead, line: lineOf(m.index + lead) });
      }
      return { name: f.name, text: f.text, lines: f.text.split(/\r?\n/), clean, defines, statements, lineOf };
    });
  }

  function idents(file, filter) {
    const out = [], re = /\b[A-Za-z_]\w*\b/g;
    let m;
    while ((m = re.exec(file.clean))) if (filter(m[0])) out.push({ name: m[0], file: file.name, line: file.lineOf(m.index) });
    return out;
  }

  // -> Map changed name -> [{file, line, text}]
  function usages(app, diff) {
    const changed = new Set(diff.filter(d => d.kind !== 'added').map(d => d.name)), map = new Map();
    for (const f of app) for (const u of idents(f, n => changed.has(n))) {
      if (!map.has(u.name)) map.set(u.name, []);
      map.get(u.name).push({ file: u.file, line: u.line, text: f.lines[u.line - 1].trim() });
    }
    return map;
  }

  // ---------- access rules ----------
  function regOf(id, hdr) {
    if (REG_SUFFIX.test(id) && hdr.has(id)) return id.replace(REG_SUFFIX, '');
    if (hdr.has(id + '_OFFSET')) return id; // FW_REG_READ(BASE, REG) style
    return null;
  }

  // Split "a, b(c, d), e" at top-level commas.
  function splitArgs(s) {
    const out = []; let depth = 0, cur = '';
    for (const ch of s) {
      if (ch === ',' && !depth) { out.push(cur); cur = ''; continue; }
      if (ch === '(') depth++; else if (ch === ')') depth--;
      cur += ch;
    }
    out.push(cur);
    return out;
  }
  const flat = s => { let p; do { p = s; s = s.replace(/\b\w+\s*\([^()]*\)/g, ' @ ').replace(/\([^()]*\)/g, m => m.replace(/[()]/g, ' ')); } while (s !== p); return s; };
  const regIn = (s, hdr) => { for (const id of flat(s).match(/\b[A-Za-z_]\w*\b/g) || []) { const r = regOf(id, hdr); if (r) return r; } return null; };

  // Find accessor calls in one statement: [{reg, kind: read|write, compound, value}]
  function accesses(st, hdr) {
    const out = [], s = st.text, re = /\b([A-Za-z_]\w*)\s*\(/g;
    let m;
    while ((m = re.exec(s))) {
      let depth = 0, j = m.index + m[0].length - 1;
      for (; j < s.length; j++) { if (s[j] === '(') depth++; else if (s[j] === ')' && !--depth) break; }
      const inner = s.slice(m.index + m[0].length, j), args = splitArgs(inner);
      const at = args.findIndex(a => regIn(a, hdr));
      if (at < 0) continue;
      const reg = regIn(args[at], hdr), name = m[1];
      if (/write|wr\d*$|^out/i.test(name) && args.length > 1) {
        const value = args.filter((_, k) => k !== at).join(',');
        out.push({ reg, kind: 'write', compound: !!regIn(value, hdr) && regIn(value, hdr) === reg, value });
      } else if (/read|rd\d*$|^in\d/i.test(name)) {
        out.push({ reg, kind: 'read' });
      } else if (args.length === 1) {
        const after = /^\s*(\|=|&=|\^=|=(?!=))/.exec(s.slice(j + 1));
        if (after) {
          const compound = after[1] !== '=', value = s.slice(j + 1 + after[0].length);
          out.push({ reg, kind: 'write', compound, value });
          if (compound) out.push({ reg, kind: 'read', implicit: true });
        } else out.push({ reg, kind: 'read' });
      }
    }
    return out;
  }

  const fieldsOf = (reg, hdr) => [...hdr.values()].filter(e => e.name.startsWith(reg + '_') && FIELD_SUFFIX.test(e.name) && e.access);
  const regAccess = (reg, hdr) => (hdr.get(reg + '_OFFSET') || hdr.get(reg) || {}).access || null;

  // -> [{rule, severity: fix|review, file, line, reg, field, text}]
  function checkAccess(app, hdr) {
    const out = [], prefixes = new Set([...hdr.keys()].map(n => n.split('_')[0]).filter(p => p.length > 1));
    const add = (f, st, rule, severity, info) => out.push(Object.assign({ rule, severity, file: f.name, line: st.line, text: f.lines.slice(st.line - 1, f.lineOf(st.pos + st.text.trim().length - 1)).join('\n').trim() }, info));
    const localDefs = new Set(app.flatMap(f => [...f.defines]));
    for (const f of app) {
      for (const st of f.statements) {
        for (const a of accesses(st, hdr)) {
          const acc = regAccess(a.reg, hdr), fields = fieldsOf(a.reg, hdr);
          if (a.kind === 'write') {
            const named = (a.value.match(/\b[A-Za-z_]\w*\b/g) || []).map(n => hdr.get(n)).filter(e => e && e.access && !regOf(e.name, hdr));
            const ro = named.find(e => READ_ONLY.has(e.access));
            if (ro) add(f, st, 'ro-write', 'fix', { reg: a.reg, field: ro.name, access: ro.access });
            else if (!named.length && READ_ONLY.has(acc) && !fields.some(e => !READ_ONLY.has(e.access)))
              add(f, st, 'ro-write', 'fix', { reg: a.reg, access: acc });
            const w1c = fields.find(e => CLEAR_ON_WRITE.has(e.access)) || (CLEAR_ON_WRITE.has(acc) ? { name: a.reg + '_OFFSET', access: acc } : null);
            if (a.compound && w1c) add(f, st, 'rmw-w1c', 'fix', { reg: a.reg, field: w1c.name, access: w1c.access });
          } else {
            if (acc === 'WO') add(f, st, 'wo-read', 'fix', { reg: a.reg, access: acc });
            const rc = READ_CLEARS.has(acc) ? { name: a.reg + '_OFFSET', access: acc } : fields.find(e => READ_CLEARS.has(e.access));
            if (rc && !a.implicit) add(f, st, 'read-clears', 'review', { reg: a.reg, field: rc.name, access: rc.access });
          }
        }
      }
      const seen = new Set();
      for (const u of idents(f, n => /^[A-Z][A-Z0-9_]*$/.test(n) && prefixes.has(n.split('_')[0]) && !hdr.has(n) && !localDefs.has(n))) {
        if (seen.has(u.name + u.line)) continue;
        seen.add(u.name + u.line);
        out.push({ rule: 'unknown', severity: 'fix', file: f.name, line: u.line, name: u.name, text: f.lines[u.line - 1].trim() });
      }
    }
    return out.sort((x, y) => x.file.localeCompare(y.file) || x.line - y.line);
  }

  // ---------- board logs ----------
  const BUILTIN = [
    /^\s*\[FW\]\s+TEST\s+(?<step>\S+)\s+(?<result>PASS|FAIL|SKIP)\b\s*(?<detail>.*)$/i,
    /^\s*\[(?<app>[\w-]+)\]\s*step\s+(?<step>[\w.]+)\s*[:-]?\s*(?<result>PASS|FAIL|SKIP)\b\s*(?<detail>.*)$/i,
    /^\s*(?<step>[A-Za-z]\w*\.\w+)\s*[:-]?\s*(?<result>PASS|FAIL|SKIP)\b\s*(?<detail>.*)$/i,
  ];
  // opt: {re, pass, fail} with named groups step, result and optional app, detail.
  function parseRuns(text, opt) {
    const res = opt && opt.re ? [new RegExp(opt.re, 'i')] : BUILTIN, map = new Map();
    const norm = r => {
      if (opt && opt.re) { if (r === opt.pass) return 'PASS'; if (r === opt.fail) return 'FAIL'; }
      r = r.toUpperCase();
      return r === 'OK' ? 'PASS' : r === 'ERROR' ? 'FAIL' : r;
    };
    text.split(/\r?\n/).forEach((l, n) => {
      // UART captures: drop ANSI colour and a leading [hh:mm:ss.mmm] or [  12.345678] stamp. shortcut: only bracketed stamps, use --re for others
      l = l.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
      if (!(opt && opt.re)) l = l.replace(/^\s*\[\s*\d[\d:.]*\]\s*/, '');
      for (const re of res) {
        const m = re.exec(l);
        if (!m) continue;
        const g = m.groups, step = g.app ? g.app + '.' + g.step : g.step;
        if (!map.has(step)) map.set(step, []);
        map.get(step).push({ result: norm(g.result), detail: (g.detail || '').trim(), line: n + 1 });
        break;
      }
    });
    return map;
  }

  const worst = rs => rs.some(r => r.result === 'FAIL') ? 'FAIL' : rs.some(r => r.result === 'PASS') ? 'PASS' : rs[0].result;
  // -> [{step, state: fixed|broke|still|same|changed|gone|new, a, b}]
  function compareRuns(A, B) {
    const out = [];
    for (const [step, a] of A) {
      const b = B.get(step);
      if (!b) { out.push({ step, state: 'gone', a, b: null }); continue; }
      const x = worst(a), y = worst(b);
      const state = x === y ? (x === 'FAIL' ? 'still' : 'same') : x === 'FAIL' && y === 'PASS' ? 'fixed' : x === 'PASS' && y === 'FAIL' ? 'broke' : 'changed';
      out.push({ step, state, a, b });
    }
    for (const [step, b] of B) if (!A.has(step)) out.push({ step, state: 'new', a: null, b });
    return out;
  }

  globalThis.FRC = { evalExpr, parseHeader, diffHeaders, scanC, usages, checkAccess, parseRuns, compareRuns, worst };
})();
