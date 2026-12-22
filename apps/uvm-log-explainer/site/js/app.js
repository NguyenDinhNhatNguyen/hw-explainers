// UI: simulator tabs, input, summary, failure groups and the three-pane viewer.
// Log and source text only ever reach the page through text nodes, never as HTML.
(() => {
  const $ = id => document.getElementById(id);
  const store = {
    get: k => { try { return localStorage.getItem('ule-' + k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem('ule-' + k, v); } catch (e) {} },
  };
  const ROWS = 3, BITS = 32, CAP = 200, AROUND = 40;
  const TOOLS = [
    {id:'questa', name:'Questa / ModelSim', cmd:'vsim -c -sv_seed random <top> \\\n  +UVM_TESTNAME=<test> \\\n  -do "run -all; quit" | tee run.log'},
    {id:'other', name:'VCS / Xcelium', cmd:'# VCS\n./simv +UVM_TESTNAME=<test> -l run.log\n# Xcelium\nxrun -uvm <files> +UVM_TESTNAME=<test> -l run.log'},
    {id:'more', key:'otherT'},
  ];
  const DEMOS = [['uart_rx_bug', 'sUart', ''], ['spi_slave_bug', 'sSpi', ''], ['debouncer_bug', 'sDeb', ''], ['uart_rx_pass', 'sPass', 'good']];

  let lang = store.get('lang') || ((navigator.language || '').startsWith('vi') ? 'vi' : 'en');
  let theme = store.get('theme') || 'auto', tab = store.get('tab');
  if (!TEXT[lang]) lang = 'vi';
  if (!TOOLS.some(t => t.id === tab)) tab = 'questa';
  let res = null, demo = null, sources = [], view = null;

  const T = () => TEXT[lang];
  // 29 421: a dot or comma could read as a decimal point
  const num = n => n.toLocaleString('en-US').replace(/,/g, '\u00a0');
  const ns = t => t == null ? T().noTime : num(t) + ' ns';

  function h(tag, attrs = {}, ...kids) {
    const e = tag === 'svg' || tag === 'path' ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (k === 'onclick') e.onclick = v; else if (v != null) e.setAttribute(k, v);
    e.append(...kids.filter(k => k != null && k !== ''));
    return e;
  }
  function copy(text, btn) {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(() => { const old = btn.textContent; btn.textContent = T().copied; setTimeout(() => { btn.textContent = old; }, 1200); }, () => {});
  }
  const mailto = subject => `mailto:${MAIL}?subject=${encodeURIComponent('[UVM Log Explainer] ' + subject)}`;
  const place = g => g.file ? g.file + (g.line ? ':' + g.line : '') : '';
  const sourceOf = g => sources.find(f => f.name.toLowerCase() === g.file.toLowerCase());
  const runInfo = () => [res.sim, res.seed && T().seed + ' ' + res.seed].filter(Boolean).join(', ');
  const span = g => g.count > 1 ? T().span(ns(g.first), ns(g.last)) : T().once(ns(g.first));

  // ---------- input card ----------
  function drawTabs() {
    const L = T(), tool = TOOLS.find(t => t.id === tab);
    $('tabs').replaceChildren(...TOOLS.map(t => h('button', {role:'tab', 'aria-selected':t.id === tab, 'aria-controls':'panel', onclick:() => { tab = t.id; store.set('tab', tab); drawTabs(); }}, t.name || L[t.key])));
    const left = tool.cmd
      ? h('div', {}, h('div', {class:'cmdhead'}, h('b', {}, L.runHow), h('button', {onclick:e => copy(tool.cmd, e.currentTarget)}, L.copy)), h('pre', {}, tool.cmd))
      : h('div', {}, h('b', {}, L.otherT), h('p', {}, L.otherD), h('a', {class:'btn', href:mailto(L.reqBtn)}, L.reqBtn));
    $('panel').replaceChildren(left, h('div', {}, h('b', {}, L.samples), ' ', h('span', {class:'small'}, L.sampleNote),
      h('div', {class:'sbtns'}, ...DEMOS.map(([k, label, dot]) => h('button', {'aria-pressed':demo === k, onclick:() => loadDemo(k)}, h('i', {class:'dot ' + dot}), L[label], h('span', {class:'rtag'}, '+SV')))),
      h('span', {class:'small'}, L.accepts)));
  }
  function loadDemo(k) { demo = k; sources = SAMPLES[k].src; $('src').value = SAMPLES[k].log; analyze(); }
  function analyze() {
    const text = $('src').value;
    res = text.trim() ? parseLog(text) : null;
    drawTabs(); render();
  }

  // ---------- results ----------
  function setVerdict(cls, title, sub, chips = []) {
    $('verdict').className = 'verdict card ' + cls;
    $('verdict').replaceChildren(h('div', {class:'vt'}, title), h('div', {class:'vs'}, ...sub), chips.length ? h('div', {class:'chips'}, ...chips) : '');
  }

  function render() {
    const L = T(), r = res;
    const list = r ? [...r.groups, ...($('warn').checked ? r.warnGroups : [])].sort((a, b) => a.lineNo - b.lineNo) : [];
    $('srcClear').hidden = !sources.length;
    $('srcInfo').textContent = sources.length && r ? L.srcInfo(num(sources.length), num(r.groups.filter(sourceOf).length), num(r.groups.length)) : L.srcHint;
    for (const id of ['figs', 'notes', 'hot', 'out']) $(id).replaceChildren();
    $('hot').hidden = $('legend').hidden = $('foot').hidden = !list.length;
    $('note').textContent = r ? [demo ? L.from(SAMPLES[demo].from) : '', runInfo()].filter(Boolean).join(' ') : '';
    $('msg').textContent = r ? L.read(num(r.lines.length), num(r.groups.length)) : '';
    if (!r) return setVerdict('', L.begin, []);
    if (r.status === 'unknown') return setVerdict('warn', L.vUnknown, [L.vUnknownSub]);
    if (r.status === 'cut') setVerdict('warn', L.vCut, [L.vCutSub]);
    if (r.status === 'pass') setVerdict('good', r.test ? L.vPassT(r.test) : L.vPass, [L.vPassSub]);
    if (r.status === 'fail') {
      const first = r.groups[0], causes = new Map();
      r.groups.forEach(g => new Set(explain(g).map(x => x.key)).forEach(k => causes.set(k, (causes.get(k) || 0) + 1)));
      setVerdict('bad', r.test ? L.vFailT(r.test) : L.vFail, first ? [L.vFirst(ns(first.first)) + ' ', h('code', {}, place(first) || first.comp)] : [],
        [...[...causes].map(([k, n]) => h('span', {class:'chip'}, L.L[k], h('b', {}, n))), h('button', {onclick:e => copy(summary(), e.currentTarget)}, L.copySum)]);
    }

    const fig = (label, value, cls = '') => h('div', {class:'fg ' + cls}, h('span', {}, label), h('b', {}, value)), state = n => n ? 'bad' : 'good';
    $('figs').append(fig(L.fErr, num(r.errors), state(r.errors)), fig(L.fAssert, num(r.assertions), state(r.assertions)), fig(L.fFatal, num(r.fatals), state(r.fatals)), fig(L.fWarn, num(r.warnings)));
    if (r.groups.length) $('figs').append(fig(L.fFirst, ns(r.groups[0].first)));
    if (r.end) $('figs').append(fig(L.fEnd, ns(r.end)));

    const notes = [];
    if (r.status === 'fail' && !r.finished) notes.push(L.nCut);
    if (r.printed < r.errors) notes.push(L.nPart(num(r.printed), num(r.errors)));
    if (!r.unitKnown && r.end) notes.push(L.nUnit);
    $('notes').append(...notes.map(n => h('li', {}, n)));
    if (!list.length) return;
    $('hot').append(top(L.hotComp, list, g => g.comp), top(L.hotFile, list, place));
    $('out').append(...list.map(card));
  }

  function top(title, list, by) {
    const m = new Map();
    list.forEach(g => by(g) && m.set(by(g), (m.get(by(g)) || 0) + g.count));
    return h('div', {}, h('h2', {}, title), h('ol', {}, ...[...m].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => h('li', {}, h('code', {}, k), ' ', h('span', {}, num(n) + ' ' + T().times)))));
  }

  function bitTable(pairs) {
    const L = T();
    const row = (label, value, own, other) => h('tr', {}, h('th', {scope:'row'}, label + ' ', h('b', {}, value)), ...[...own].map((c, i) => h('td', other && c !== other[i] ? {class:'x'} : {}, c)));
    return h('div', {class:'scroll'}, h('table', {class:'bits'}, ...pairs.map(p => h('tbody', {}, row(L.exp, p.exp, p.expBits), row(L.act, p.act, p.actBits, p.expBits)))));
  }

  function hitTable(g) {
    const L = T(), named = g.pairs.some(p => p.name);
    const row = (x, p) => h('tr', {}, ...[num(x.lineNo), ns(x.time), ...(named ? [p.name || ''] : []), p.exp || '', p.act || ''].map(v => h('td', {}, v)));
    return h('details', {}, h('summary', {}, L.all(num(g.count))),
      h('div', {class:'tbl', tabindex:'0'}, h('table', {class:'hits'}, h('tr', {}, ...L.tab.filter((_, i) => i !== 2 || named).map(c => h('th', {scope:'col'}, c))),
        ...g.hits.slice(0, CAP).flatMap(x => (x.pairs.length ? x.pairs : [{}]).map(p => row(x, p))))),
      g.hits.length > CAP ? h('p', {class:'small'}, L.more(CAP, num(g.hits.length))) : null);
  }

  function card(g) {
    const L = T();
    const ticks = [...new Set(g.times.map(t => (t / res.end * 996 + 2).toFixed(1)))].map(x => `M${x} 4V20`).join('');
    const bits = g.pairs.filter(p => p.expBits && p.expBits.length > 1 && p.expBits.length <= BITS).slice(0, ROWS);
    const hint = x => h('li', {class:x.key}, h('b', {}, L.L[x.key], x.name ? ': ' : '', x.name ? h('code', {}, x.name) : null), typeof L.H[x.key] === 'function' ? L.H[x.key](x.arg) : L.H[x.key]);
    return h('article', {class:'group card' + (g.sev === 'WARNING' ? ' warn' : '')},
      h('div', {class:'cnt'}, h('b', {}, num(g.count) + '×'), h('span', {class:'small'}, g.kind === 'assert' ? 'Error' : 'UVM_' + g.sev)),
      h('div', {},
        h('code', {class:'gmsg'}, g.msg), h('span', {class:'small'}, g.comp),
        h('div', {class:'rchips'}, h('button', {class:'rchip', onclick:() => openView(g)}, h('i', {}, L.openBtn), [place(g), L.logLine + ' ' + num(g.lineNo)].filter(Boolean).join(' · '))),
        res.end && g.times.length ? h('svg', {class:'time', viewBox:'0 0 1000 24', preserveAspectRatio:'none', role:'img', 'aria-label':span(g)}, h('path', {d:ticks, 'vector-effect':'non-scaling-stroke'})) : null,
        h('span', {class:'small'}, span(g)),
        bits.length ? bitTable(bits) : null,
        g.count > 1 || g.pairs.length ? hitTable(g) : null),
      h('ul', {class:'hints'}, ...explain(g).map(hint)));
  }

  // Plain text for a bug report.
  function summary() {
    const L = T(), r = res;
    const group = (g, i) => `${i + 1}. ${num(g.count)}x ${g.msg}\n   ${[place(g), g.comp, span(g)].filter(Boolean).join(', ')}\n   ${explain(g).map(x => L.L[x.key] + (x.name ? ` (${x.name})` : '')).join(', ')}`;
    return [`${r.test || 'UVM test'}: ${num(r.errors)} UVM_ERROR, ${num(r.fatals)} UVM_FATAL. ${L.fAssert}: ${num(r.assertions)}`, runInfo(), ...r.groups.map(group)].filter(Boolean).join('\n');
  }

  // ---------- viewer: occurrences, source, log ----------
  function openView(g) {
    const f = sourceOf(g);
    view = {g, sel:0, file:f && f.name};
    drawView(); $('viewer').showModal(); center();
  }
  const codeLines = (lines, from, mark) => lines.map((l, i) => h('div', {class:'ln ' + (mark(from + i) || '')}, h('span', {}, from + i), h('code', {}, l)));
  function center() {
    for (const box of [$('vCode'), $('vLog')]) { const el = box.querySelector('.sel'); box.scrollTop = el ? Math.max(0, el.offsetTop - box.clientHeight / 3) : 0; box.scrollLeft = 0; }
  }
  function drawView() {
    const L = T(), {g, sel} = view, hit = g.hits[sel], own = sourceOf(g), file = sources.find(x => x.name === view.file);
    $('vTitle').textContent = g.msg;
    $('vSub').textContent = [g.comp, place(g)].filter(Boolean).join(' · ');
    $('vHits').replaceChildren(...g.hits.slice(0, CAP).map((x, i) => h('li', {}, h('button', {'aria-current':i === sel, onclick:() => pick(i)}, h('b', {}, ns(x.time)),
      ...x.pairs.slice(0, 3).map(p => h('code', {}, `${p.name ? p.name + ' ' : ''}${p.exp} → ${p.act}`)), h('span', {class:'small'}, L.logLine + ' ' + num(x.lineNo))))));
    $('vFiles').replaceChildren(...sources.map(f => h('button', {'aria-pressed':f === file, onclick:() => { view.file = f.name; drawView(); center(); }}, f.name)));
    $('vCode').replaceChildren(...(file ? codeLines(file.text.replace(/\r/g, '').split('\n'), 1, n => file === own && n === g.line && 'sel')
      : [h('p', {class:'small'}, g.file ? L.noSrc(g.file) : L.noFile)]));
    Object.assign($('vCode').dataset, {file: file ? file.name : '', line: file === own ? g.line : 1});
    const at = new Set(g.hits.map(x => x.lineNo)), from = Math.max(1, hit.lineNo - AROUND);
    $('vLog').replaceChildren(...codeLines(res.lines.slice(from - 1, hit.lineNo + AROUND), from, n => n === hit.lineNo ? 'sel' : at.has(n) && 'near'));
  }
  function pick(i) { view.sel = i; drawView(); center(); $('vHits').children[i].firstChild.focus(); }
  $('vHits').onkeydown = e => {
    const d = {ArrowDown:1, ArrowUp:-1}[e.key];
    if (!d) return;
    e.preventDefault();
    if ($('vHits').children[view.sel + d]) pick(view.sel + d);
  };
  $('vClose').onclick = () => $('viewer').close();

  // ---------- files, language, theme ----------
  const isSource = f => /\.(sv|svh|v|vh)$/i.test(f.name);
  async function readFiles(files) {
    const log = [...files].find(f => !isSource(f));
    try {
      const add = await Promise.all([...files].filter(isSource).map(async f => ({name:f.name, text:await f.text()})));
      const text = log && await log.text();
      if (log) { if (demo) sources = []; demo = null; $('src').value = text; }
      sources = [...sources.filter(o => !add.some(n => n.name === o.name)), ...add];
      if (log) analyze(); else render();
    } catch (e) { $('msg').textContent = T().badFile; }
  }
  // VS Code extension (vscode/ in hw-explainers) sends files from the editor here.
  window.hostLoad = list => readFiles(list.map(f => new File([f.text], f.name)));
  for (const [btn, input] of [['open', 'file'], ['srcOpen', 'srcFile']]) {
    $(btn).onclick = () => $(input).click();
    $(input).onchange = async e => { await readFiles(e.target.files); e.target.value = ''; };
  }
  $('src').addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); $('go').click(); } });
  $('go').onclick = () => { if (demo && $('src').value !== SAMPLES[demo].log) { demo = null; sources = []; } analyze(); };
  $('clear').onclick = () => { $('src').value = ''; demo = null; sources = []; analyze(); $('src').focus(); };
  $('srcClear').onclick = () => { sources = []; render(); };
  $('warn').onchange = render;
  const drop = $('drop');
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { drop.classList.remove('over'); if (e.dataTransfer.files.length) { e.preventDefault(); readFiles(e.dataTransfer.files); } };

  function applyLang() {
    const L = T();
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-t]').forEach(e => { e.textContent = L[e.dataset.t]; });
    $('lvi').setAttribute('aria-pressed', lang === 'vi'); $('len').setAttribute('aria-pressed', lang === 'en');
    $('themes').setAttribute('aria-label', L.thLabel);
    $('themes').querySelectorAll('button').forEach(b => { b.title = L[b.dataset.th]; b.setAttribute('aria-label', L[b.dataset.th]); });
    $('mailAddr').textContent = MAIL; $('mailLink').href = mailto(L.help);
    drawTabs(); render();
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
