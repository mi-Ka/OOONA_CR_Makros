// Between the page (makros.js runs in OOONA's page, which cannot reach the extension) and the background worker:
// a window message { crMakrosUpdate: 'check' | 'open', id } is passed on, the answer comes back as
// { crMakrosUpdateReply: id, ... }. Runs in the extension's isolated world; only messages of this window are taken.
window.addEventListener('message', e => {
  const m = e.data;
  if (e.source !== window || !m || (m.crMakrosUpdate !== 'check' && m.crMakrosUpdate !== 'open')) return;
  chrome.runtime.sendMessage({ crMakrosUpdate: m.crMakrosUpdate })
    .then(r => r, err => ({ error: String(err && err.message || err) }))
    .then(r => window.postMessage(Object.assign({}, r, { crMakrosUpdateReply: m.id }), location.origin));
});
