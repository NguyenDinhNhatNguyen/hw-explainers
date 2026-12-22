// Bridge between VS Code and an app page. Loaded only inside the extension's webview.
(() => {
  const vscode = acquireVsCodeApi();
  const open = box => vscode.postMessage({type: 'open', file: box.dataset.file, line: +box.dataset.line || 1});
  window.vscodeHost = true;
  window.addEventListener('message', e => {
    const m = e.data;
    if (m && m.type === 'load' && window.hostLoad) window.hostLoad(m.payload);
    if (m && m.type === 'peek') vscode.postMessage({type: 'peek', id: m.id, text: document.body.innerText});
  });
  window.addEventListener('error', e => vscode.postMessage({type: 'error', message: String(e.message)}));
  window.addEventListener('unhandledrejection', e => vscode.postMessage({type: 'error', message: String(e.reason)}));
  // A line number in a source pane opens that line in the editor.
  document.addEventListener('click', e => {
    const n = e.target.closest && e.target.closest('.ln > span'), box = n && n.closest('[data-file]');
    if (box && box.dataset.file) vscode.postMessage({type: 'open', file: box.dataset.file, line: +n.textContent});
  });
  window.addEventListener('DOMContentLoaded', () => {
    const st = document.createElement('style');
    st.textContent = '[data-file] .ln > span{cursor:pointer;text-decoration:underline dotted}';
    document.head.append(st);
    // Keyboard route: a button in the viewer header opens the marked line of the first source pane shown.
    const close = document.getElementById('vClose');
    if (close) {
      const b = document.createElement('button');
      const label = () => { b.textContent = document.documentElement.lang === 'vi' ? 'Mở trong editor' : 'Open in editor'; };
      b.onclick = () => { const box = [...document.querySelectorAll('[data-file]')].find(x => x.dataset.file && x.offsetParent); if (box) open(box); };
      label(); new MutationObserver(label).observe(document.documentElement, {attributes: true, attributeFilter: ['lang']});
      close.before(b);
    }
    vscode.postMessage({type: 'ready'});
  });
})();
