// Keeps the macros' settings ("crMakros." keys) when OOONA empties the site's storage: opening a task signs in through
// /V2/external, which removes every key it doesn't know, and may call localStorage.clear() (the grid extension keeps
// its own "crGrid." keys the same way). Runs in the page before OOONA's code.
(() => {
  'use strict';
  const ours = k => String(k).startsWith('crMakros.');
  const { clear, removeItem } = Storage.prototype;
  Storage.prototype.removeItem = function (key) {
    if (this === window.localStorage && ours(key)) return undefined;
    return removeItem.call(this, key);
  };
  Storage.prototype.clear = function () {
    let keep = [];
    try {
      if (this === window.localStorage) keep = Object.keys(this).filter(ours).map(k => [k, this.getItem(k)]);
    } catch (e) { /* storage blocked */ }
    const out = clear.call(this);
    for (const [k, v] of keep) {
      try { this.setItem(k, v); } catch (e) { /* storage full or blocked */ }
    }
    return out;
  };
})();
