// UI: three modes (header change, access check, board logs), result cards and the three-pane viewer.
// File text only ever reaches the page through text nodes, never as HTML.
(() => {
  const $ = id => document.getElementById(id);
  const store = {
    get: k => { try { return localStorage.getItem('frc-' + k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem('frc-' + k, v); } catch (e) {} },
  };
  const F = globalThis.FRC, CHIPS = 12, CAP = 300;
  const MODES = {diff: ['old', 'new', 'app'], check: ['hdr', 'app'], runs: ['logA', 'logB']};
  const SINGLE = new Set(['logA', 'logB']);
  const KIND_SEV = {removed: 'fix', access: 'fix', value: 'review', reset: 'review', text: 'review'};
  const RULES = ['ro-write', 'rmw-w1c', 'wo-read', 'unknown', 'read-clears'];
  const STATES = ['broke', 'still', 'changed', 'fixed', 'new', 'gone', 'same'];

  let lang = store.get('lang') || ((navigator.language || '').startsWith('vi') ? 'vi' : 'en');
  let theme = store.get('theme') || 'auto', mode = store.get('mode');
  if (!TEXT[lang]) lang = 'vi';
  if (!MODES[mode]) mode = 'diff';
  const files = {old: [], new: [], app: [], hdr: [], logA: [], logB: []}, pasted = {}, pasteOpen = new Set();
  let res = null, demo = false, view = null;

  const T = () => TEXT[lang];
  const num = n => n.toLocaleString('en-US').replace(/,/g, '\u00a0');
  const hex = v => v < 0n ? v.toString() : '0x' + v.toString(16).toUpperCase();

  function h(tag, attrs = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (k.startsWith('on')) e[k] = v; else if (v != null) e.setAttribute(k, v);
    e.append(...kids.flat().filter(k => k != null && k !== ''));
    return e;
  }
  function copy(text, btn) {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(() => { const old = btn.textContent; btn.textContent = T().copied; setTimeout(() => { btn.textContent = old; }, 1200); }, () => {});
  }
  const mailto = subject => `mailto:${MAIL}?subject=${encodeURIComponent('[FW Register Check] ' + subject)}`;
  const ext = {old: 'h', new: 'h', hdr: 'h', app: 'c', logA: 'log', logB: 'log'};
  const inputs = s => [...files[s], ...((pasted[s] || '').trim() ? [{name: 'pasted.' + ext[s], text: pasted[s]}] : [])];

  // ---------- input card ----------
  function drawTabs() {
    const L = T();
    $('tabs').replaceChildren(...Object.keys(MODES).map(m => h('button', {role: 'tab', 'aria-selected': m === mode, 'aria-controls': 'panel', onclick: () => { mode = m; store.set('mode', m); drawInput(); analyze(); }}, L.M[m])));
    $('panel').replaceChildren(
      h('div', {}, h('p', {style: 'margin:0'}, L.MD[mode]), h('details', {class: 'fmt'}, h('summary', {}, L.fmt), h('pre', {}, L.fmtList[mode].join('\n')))),
      h('div', {}, h('b', {}, L.samples), h('div', {class: 'sbtns'}, h('button', {'aria-pressed': demo, onclick: loadDemo}, h('i', {class: 'dot'}), L.sampleBtn)), h('span', {class: 'small'}, L.sampleNote)));
  }
  function drawInput() {
    const L = T();
    drawTabs();
    $('rerow').hidden = mode !== 'runs';
    $('slots').replaceChildren(...MODES[mode].map(s => {
      const pick = h('input', {type: 'file', multiple: SINGLE.has(s) ? null : '', hidden: '', accept: s === 'app' ? '.c,.h' : SINGLE.has(s) ? '.log,.txt,text/plain' : '.h', onchange: async e => { await addFiles(s, e.target.files); e.target.value = ''; }});
      const ta = h('textarea', {id: 'ta-' + s, spellcheck: 'false', autocomplete: 'off', 'aria-label': L.S[s] + ', ' + L.paste, oninput: e => { pasted[s] = e.target.value; }});
      ta.value = pasted[s] || '';
      const slot = h('div', {class: 'slot'},
        h('div', {class: 'slothead'}, h('b', {}, L.S[s]), h('button', {onclick: () => pick.click()}, L.open)), pick,
        h('ul', {class: 'flist'}, ...files[s].map(f => h('li', {}, f.name, h('button', {'aria-label': L.remove + ' ' + f.name, title: L.remove, onclick: () => { files[s] = files[s].filter(x => x !== f); demo = false; drawInput(); analyze(); }}, '×')))),
        ...(files[s].length && !pasteOpen.has(s) && !(pasted[s] || '').trim()
          ? [h('button', {class: 'pastebtn', onclick: () => { pasteOpen.add(s); drawInput(); $('ta-' + s).focus(); }}, L.pasteBtn)]
          : [h('label', {class: 'small', for: 'ta-' + s}, L.paste), ta]),
        h('span', {class: 'small'}, L.SH[s]));
      slot.ondragover = e => { e.preventDefault(); slot.classList.add('over'); };
      slot.ondragleave = () => slot.classList.remove('over');
      slot.ondrop = e => { slot.classList.remove('over'); if (e.dataTransfer.files.length) { e.preventDefault(); addFiles(s, e.dataTransfer.files); } };
      return slot;
    }));
  }
  async function addFiles(s, list) {
    try {
      const add = await Promise.all([...list].map(async f => ({name: f.name, text: await f.text()})));
      if (demo) { for (const k in files) files[k] = []; demo = false; }
      files[s] = SINGLE.has(s) ? add.slice(-1) : [...files[s].filter(o => !add.some(n => n.name === o.name)), ...add];
      drawInput(); analyze();
    } catch (e) { $('msg').textContent = T().badFile; }
  }
  // VS Code extension (vscode/ in hw-explainers) sends files from the editor here.
  window.hostLoad = p => { mode = p.mode; for (const k in files) files[k] = p.slots[k] || []; for (const k in pasted) pasted[k] = ''; pasteOpen.clear(); demo = false; drawInput(); analyze(); };
  function loadDemo() {
    Object.assign(files, {old: SAMPLES.old, new: SAMPLES.new, app: SAMPLES.app, hdr: SAMPLES.old, logA: SAMPLES.logA, logB: SAMPLES.logB});
    for (const k in pasted) pasted[k] = '';
    pasteOpen.clear(); demo = true; drawInput(); analyze();
  }

  // ---------- analysis ----------
  function logOpt() {
    const src = $('re').value.trim();
    if (!src) return null;
    try { new RegExp(src); } catch (e) { return false; }
    return /\(\?<step>/.test(src) && /\(\?<result>/.test(src) ? {re: src} : false;
  }
  function analyze() {
    const all = MODES[mode].flatMap(inputs);
    res = {mode, files: all.length, lines: all.reduce((n, f) => n + f.text.split('\n').length, 0)};
    if (mode === 'diff') {
      if (!inputs('old').length || !inputs('new').length) res.need = true;
      else {
        res.a = F.parseHeader(inputs('old')); res.b = F.parseHeader(inputs('new'));
        res.d = F.diffHeaders(res.a, res.b); res.app = F.scanC(inputs('app')); res.u = F.usages(res.app, res.d);
      }
    } else if (mode === 'check') {
      if (!inputs('hdr').length || !inputs('app').length) res.need = true;
      else { res.hdr = F.parseHeader(inputs('hdr')); res.app = F.scanC(inputs('app')); res.found = F.checkAccess(res.app, res.hdr); }
    } else {
      const opt = logOpt(), text = s => inputs(s).map(f => f.text).join('\n');
      res.reBad = opt === false;
      if (!inputs('logA').length) res.need = true;
      else { res.A = F.parseRuns(text('logA'), opt || null); res.B = inputs('logB').length ? F.parseRuns(text('logB'), opt || null) : null; }
    }
    if (!all.length) res = null;
    render();
  }

  // ---------- results ----------
  function setVerdict(cls, title, sub, chips = []) {
    $('verdict').className = 'verdict card ' + cls;
    $('verdict').replaceChildren(h('div', {class: 'vt'}, title), h('div', {class: 'vs'}, sub), chips.length ? h('div', {class: 'chips'}, ...chips) : '');
  }
  const fig = (label, value, cls = '') => h('div', {class: 'fg ' + cls}, h('span', {}, label), h('b', {}, num(value)));
  const copyBtn = () => h('button', {onclick: e => copy(summary(), e.currentTarget)}, T().copySum);
  const card = (cls, count, sub, main, hints) => h('article', {class: 'group card ' + cls}, h('div', {class: 'cnt'}, h('b', {}, count), h('span', {class: 'small'}, sub)), h('div', {}, main), h('ul', {class: 'hints'}, hints));
  const locChips = (items, title, sub, hdrOf) => h('div', {class: 'rchips'},
    ...items.slice(0, CHIPS).map((x, i) => h('button', {class: 'rchip', onclick: () => openView(title, sub, items, i, hdrOf)}, h('i', {}, T().openBtn), x.file + ':' + x.line + (x.tag ? ' ' + x.tag : ''))),
    items.length > CHIPS ? h('span', {class: 'small'}, '+' + num(items.length - CHIPS)) : null);

  function render() {
    const L = T();
    for (const id of ['figs', 'notes', 'out']) $(id).replaceChildren();
    $('note').textContent = demo ? L.fromSample : '';
    $('msg').textContent = res ? L.read(num(res.files), num(res.lines)) : '';
    $('foot').hidden = !res || res.need;
    if (!res) return setVerdict('', L.begin, '');
    if (res.need) return setVerdict('warn', L.need[mode], '');
    if (mode === 'diff') renderDiff(); else if (mode === 'check') renderCheck(); else renderRuns();
  }

  const shown = (e, kind) => !e ? '—' : kind === 'access' ? e.access : kind === 'reset' ? hex(e.reset) : e.value != null ? hex(e.value) : (e.args || '') + ' ' + e.text;
  function renderDiff() {
    const L = T(), {d, u, a, b} = res, changes = d.filter(x => x.kind !== 'added'), added = d.filter(x => x.kind === 'added');
    const lines = x => u.get(x.name) || [], count = sev => changes.filter(x => KIND_SEV[x.kind] === sev).reduce((n, x) => n + lines(x).length, 0);
    const fixL = count('fix'), revL = count('review'), used = changes.filter(x => lines(x).length);
    if (!changes.length) setVerdict('good', L.dSame, added.length ? L.addedList + ' ' + num(added.length) : '');
    else setVerdict(fixL ? 'bad' : 'warn', fixL ? L.dFix(num(fixL)) : L.dReview(num(changes.length)), L.dSub(num(changes.length), num(fixL + revL)), [copyBtn()]);
    $('figs').append(fig(L.fRemoved, changes.filter(x => x.kind === 'removed').length, 'bad'), fig(L.fValue, changes.filter(x => x.kind === 'value' || x.kind === 'text').length),
      fig(L.fAccess, changes.filter(x => x.kind === 'access' || x.kind === 'reset').length), fig(L.fAdded, added.length), fig(L.fFixL, fixL, fixL ? 'bad' : 'good'), fig(L.fRevL, revL));
    const hdrOf = () => x => res.b.get(x.macro) || res.a.get(x.macro);
    used.sort((x, y) => (KIND_SEV[x.kind] === 'fix' ? 0 : 1) - (KIND_SEV[y.kind] === 'fix' ? 0 : 1) || lines(y).length - lines(x).length);
    $('out').append(...used.map(x => {
      const sev = KIND_SEV[x.kind], items = lines(x).map(l => Object.assign({macro: x.name}, l)), def = x.b || x.a;
      return card(sev === 'fix' ? '' : 'review', num(items.length), L.unit(num(items.length), 'lines'),
        [h('code', {class: 'gmsg'}, x.name, h('span', {class: 'kind ' + (sev === 'fix' ? '' : 'review')}, L.K[x.kind])),
          h('span', {class: 'chg'}, h('del', {}, shown(x.a, x.kind)), ' → ', h('ins', {}, shown(x.b, x.kind))),
          h('span', {class: 'small'}, def.file + ':' + def.line), locChips(items, x.name, L.K[x.kind], hdrOf())],
        [h('li', {class: sev === 'fix' ? '' : 'gen'}, h('b', {}, sev === 'fix' ? L.fix : L.review), L.KH[x.kind])]);
    }));
    const rest = changes.filter(x => !lines(x).length);
    if (rest.length) $('out').append(h('div', {class: 'card', style: 'padding:14px 18px'}, h('details', {style: 'margin:0'}, h('summary', {}, L.unused(num(rest.length))),
      h('ul', {class: 'notes', style: 'list-style:none'}, ...rest.map(x => h('li', {style: 'background:var(--soft);border-left-color:var(--rule)'}, h('code', {}, x.name), h('span', {class: 'kind ' + (KIND_SEV[x.kind] === 'fix' ? '' : 'review')}, L.K[x.kind]), ' ', h('span', {class: 'small'}, shown(x.a, x.kind) + ' → ' + shown(x.b, x.kind))))))));
    if (added.length) $('out').append(h('p', {class: 'small added'}, L.addedList + ' ', ...added.flatMap((x, i) => [i ? ', ' : '', h('code', {}, x.name)])));
  }

  function renderCheck() {
    const L = T(), {found, hdr, app} = res, fix = found.filter(f => f.severity === 'fix').length, rev = found.length - fix;
    const regs = [...hdr.keys()].filter(n => /_OFFSET$/.test(n)).length;
    if (!found.length) setVerdict('good', L.cNone, L.cSub(num(app.length), num(regs)));
    else setVerdict(fix ? 'bad' : 'warn', fix ? L.cFix(num(fix)) : L.cReview(num(rev)), L.cSub(num(app.length), num(regs)), [...RULES.filter(r => found.some(f => f.rule === r)).map(r => h('span', {class: 'chip'}, L.R[r], h('b', {}, found.filter(f => f.rule === r).length))), copyBtn()]);
    if (![...hdr.values()].some(e => e.access)) $('notes').append(h('li', {}, L.nNoAccess));
    const hdrOf = x => hdr.get(x.macro);
    for (const r of RULES) {
      const list = found.filter(f => f.rule === r);
      if (!list.length) continue;
      const items = list.map(f => Object.assign({tag: (f.field || f.name || f.reg) + (f.access ? ' (' + f.access + ')' : ''), macro: f.field || f.name || (f.reg + '_OFFSET')}, f)), sev = list[0].severity;
      $('out').append(card(sev === 'fix' ? '' : 'review', num(list.length) + '×', sev === 'fix' ? L.fix : L.review,
        [h('b', {class: 'gmsg'}, L.R[r]), locChips(items, L.R[r], '', hdrOf)],
        [h('li', {class: sev === 'fix' ? '' : 'gen'}, L.RH[r])]));
    }
  }

  const cell = rs => rs ? rs.map(r => r.result + (r.detail ? ' ' + r.detail : '')).join(' | ') : '—';
  const rcls = rs => rs ? 'r-' + F.worst(rs) : '';
  function renderRuns() {
    const L = T(), {A, B} = res;
    if (res.reBad) $('notes').append(h('li', {}, L.reBad));
    if (!A.size && !(B && B.size)) return setVerdict('warn', L.rNone, L.rNoneSub);
    if (!B) {
      const st = [...A].map(([step, rs]) => ({step, rs, r: F.worst(rs)})), n = k => st.filter(x => x.r === k).length;
      setVerdict(n('FAIL') ? 'bad' : 'good', n('FAIL') ? L.rFailOne(num(n('FAIL')), num(st.length)) : L.rPassOne(num(st.length)), L.rOneSub(num(n('PASS')), num(n('SKIP'))), n('FAIL') ? [copyBtn()] : []);
      $('figs').append(fig(L.ST.fail, n('FAIL'), n('FAIL') ? 'bad' : 'good'), fig(L.ST.pass, n('PASS')), fig(L.ST.skip, n('SKIP')));
      const row = x => h('tr', {}, h('td', {}, h('code', {}, x.step)), h('td', {class: rcls(x.rs)}, x.rs.map(r => r.result).join(', ')), h('td', {}, x.rs.map(r => r.detail).filter(Boolean).join(' | ')), h('td', {}, x.rs.map(r => r.line).join(', ')));
      const table = list => h('div', {class: 'tbl', tabindex: '0'}, h('table', {class: 'hits'}, h('tr', {}, ...L.tabOne.map(c => h('th', {scope: 'col'}, c))), ...list.slice(0, CAP).map(row)));
      const fails = st.filter(x => x.r === 'FAIL');
      if (fails.length) $('out').append(card('', num(fails.length), L.unit(num(fails.length), 'steps'), [h('b', {class: 'gmsg'}, L.ST.fail), table(fails)], []));
      $('out').append(h('div', {class: 'card', style: 'padding:14px 18px'}, h('details', {style: 'margin:0'}, h('summary', {}, L.allSteps(num(st.length))), table(st))));
      return;
    }
    const cmp = F.compareRuns(A, B), n = s => cmp.filter(x => x.state === s).length;
    setVerdict(n('broke') ? 'bad' : 'good', n('broke') ? L.rBroke(num(n('broke'))) : L.rNoBroke, L.rSub(num(n('fixed')), num(n('still'))), [copyBtn()]);
    $('figs').append(...STATES.filter(n).map(s => fig(L.ST[s], n(s), s === 'broke' && n(s) ? 'bad' : s === 'fixed' && n(s) ? 'good' : '')));
    for (const s of STATES) {
      const list = cmp.filter(x => x.state === s);
      if (!list.length) continue;
      const table = h('div', {class: 'tbl', tabindex: '0'}, h('table', {class: 'hits'}, h('tr', {}, ...L.tabRun.map(c => h('th', {scope: 'col'}, c))),
        ...list.slice(0, CAP).map(x => h('tr', {}, h('td', {}, h('code', {}, x.step)), h('td', {class: rcls(x.a)}, cell(x.a)), h('td', {class: rcls(x.b)}, cell(x.b))))));
      const cls = s === 'broke' ? '' : s === 'still' ? 'review' : s === 'fixed' ? 'good' : 'plain';
      $('out').append(s === 'same'
        ? h('div', {class: 'card', style: 'padding:14px 18px'}, h('details', {style: 'margin:0'}, h('summary', {}, L.ST.same + ' (' + num(list.length) + ')'), table))
        : card(cls, num(list.length), L.unit(num(list.length), 'steps'), [h('b', {class: 'gmsg'}, L.ST[s]), table], [h('li', {class: s === 'broke' ? '' : 'gen'}, L.STH[s])]));
    }
  }

  // Plain text for a bug report or a weekly note.
  function summary() {
    const L = T(), r = res, out = [];
    if (mode === 'diff') {
      for (const x of r.d.filter(x => x.kind !== 'added')) {
        const ls = r.u.get(x.name) || [];
        if (!ls.length) continue;
        out.push(`${x.name}: ${L.K[x.kind]} (${shown(x.a, x.kind)} -> ${shown(x.b, x.kind)})`, ...ls.map(l => `   ${l.file}:${l.line}  ${l.text}`));
      }
    } else if (mode === 'check') {
      for (const f of r.found) out.push(`${f.file}:${f.line}  ${L.R[f.rule]}${f.reg ? ` (${f.reg}${f.access ? ', ' + f.access : ''})` : f.name ? ` (${f.name})` : ''}`);
    } else if (r.B) {
      for (const x of F.compareRuns(r.A, r.B).filter(x => x.state !== 'same')) out.push(`${x.step}: ${L.ST[x.state]}  [${cell(x.a)}] -> [${cell(x.b)}]`);
    } else {
      for (const [step, rs] of r.A) if (F.worst(rs) === 'FAIL') out.push(`${step}: ${cell(rs)}`);
    }
    return [$('verdict').querySelector('.vt').textContent, ...out].join('\n');
  }

  // ---------- viewer: places, C code, header ----------
  function openView(title, sub, items, sel, hdrOf) {
    view = {title, sub, items, sel, hdrOf, cfile: null, hfile: null};
    drawView(); $('viewer').showModal(); center();
  }
  const codeLines = (text, sel) => text.replace(/\r/g, '').split('\n').map((l, i) => h('div', {class: 'ln' + (i + 1 === sel ? ' sel' : '')}, h('span', {}, i + 1), h('code', {}, l)));
  function center() {
    for (const box of [$('vCode'), $('vHdr')]) { const el = box.querySelector('.sel'); box.scrollTop = el ? Math.max(0, el.offsetTop - box.clientHeight / 3) : 0; box.scrollLeft = 0; }
  }
  function drawView() {
    const L = T(), x = view.items[view.sel], def = view.hdrOf(x);
    const cfiles = res.app, hfiles = mode === 'diff' ? [...inputs('new'), ...inputs('old').map(f => ({name: f.name, text: f.text, old: true}))] : inputs('hdr');
    const cf = cfiles.find(f => f.name === (view.cfile || x.file)) || cfiles[0];
    const hf = view.hfile ? hfiles.find(f => f === view.hfile) : def && hfiles.find(f => f.name === def.file && (mode !== 'diff' || !!f.old === !res.b.get(x.macro)));
    $('vTitle').textContent = view.title; $('vSub').textContent = view.sub;
    $('vHits').replaceChildren(...view.items.slice(0, CAP).map((y, i) => h('li', {}, h('button', {'aria-current': i === view.sel, onclick: () => pick(i)}, h('b', {}, y.file + ':' + y.line), y.tag ? h('code', {}, y.tag) : null, h('span', {class: 'small'}, (y.text || '').slice(0, 80))))));
    $('vFiles').replaceChildren(...cfiles.map(f => h('button', {'aria-pressed': f === cf, onclick: () => { view.cfile = f.name; drawView(); center(); }}, f.name)));
    $('vCode').replaceChildren(...codeLines(cf.text, cf.name === x.file ? x.line : 0));
    Object.assign($('vCode').dataset, {file: cf.name, line: cf.name === x.file ? x.line : 1});
    $('vHfiles').replaceChildren(...hfiles.map(f => h('button', {'aria-pressed': f === hf, onclick: () => { view.hfile = f; drawView(); center(); }}, (f.old ? '(old) ' : '') + f.name)));
    Object.assign($('vHdr').dataset, {file: hf ? hf.name : '', line: hf && def && def.file === hf.name ? def.line : 1});
    $('vHdr').replaceChildren(...(hf ? codeLines(hf.text, def && def.file === hf.name ? def.line : 0) : [h('p', {class: 'small'}, L.noHdr(x.macro))]));
  }
  function pick(i) { view.sel = i; view.cfile = null; view.hfile = null; drawView(); center(); $('vHits').children[i].firstChild.focus(); }
  $('vHits').onkeydown = e => {
    const d = {ArrowDown: 1, ArrowUp: -1}[e.key];
    if (!d) return;
    e.preventDefault();
    if (view.items[view.sel + d]) pick(view.sel + d);
  };
  $('vClose').onclick = () => $('viewer').close();

  // ---------- controls, language, theme ----------
  document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && e.target.closest && e.target.closest('.input')) { e.preventDefault(); $('go').click(); } });
  $('re').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); analyze(); } });
  $('go').onclick = analyze;
  $('clear').onclick = () => { for (const k in files) files[k] = []; for (const k in pasted) pasted[k] = ''; pasteOpen.clear(); demo = false; drawInput(); analyze(); };

  function applyLang() {
    const L = T();
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-t]').forEach(e => { e.textContent = L[e.dataset.t]; });
    $('lvi').setAttribute('aria-pressed', lang === 'vi'); $('len').setAttribute('aria-pressed', lang === 'en');
    $('themes').setAttribute('aria-label', L.thLabel);
    $('themes').querySelectorAll('button').forEach(b => { b.title = L[b.dataset.th]; b.setAttribute('aria-label', L[b.dataset.th]); });
    $('mailAddr').textContent = MAIL; $('mailLink').href = mailto(L.help);
    drawInput(); render();
  }
  function applyTheme() {
    if (theme === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme;
    $('themes').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.th === theme));
  }
  for (const [id, l] of [['lvi', 'vi'], ['len', 'en']]) $(id).onclick = () => { lang = l; store.set('lang', l); applyLang(); };
  $('themes').querySelectorAll('button').forEach(b => { b.onclick = () => { theme = b.dataset.th; store.set('theme', theme); applyTheme(); }; });
  $('helpBtn').onclick = e => { const box = $('helpBox'); box.hidden = !box.hidden; e.currentTarget.setAttribute('aria-expanded', !box.hidden); };
  $('mailCopy').onclick = e => copy(MAIL, e.currentTarget);
  applyTheme(); applyLang();
})();
