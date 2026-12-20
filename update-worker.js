// The extension's background worker: answers the page (through bridge.js) about updates.
// 'check': is a newer signed version published? (asked at most every 30 minutes) 'open': opens update.html.
importScripts('update-config.js', 'update-core.js');

let last = null;   // { at, result }
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || !msg.crMakrosUpdate) return false;
  if (msg.crMakrosUpdate === 'check') {
    if (!self.crMakrosUpdate.enabled) { reply({ off: true }); return false; }
    if (last && Date.now() - last.at < 30 * 60 * 1000) { reply(last.result); return false; }
    self.crMakrosUpdate.info().then(
      d => ({ current: self.crMakrosUpdate.current, version: d.version, newer: d.newer }),
      e => ({ error: String(e && e.message || e) }))
      .then(result => { last = { at: Date.now(), result }; reply(result); });
    return true;
  }
  if (msg.crMakrosUpdate === 'open') {
    chrome.tabs.create({ url: chrome.runtime.getURL('update.html') }).then(() => reply({ ok: true }),
      e => reply({ error: String(e && e.message || e) }));
    return true;
  }
  return false;
});
