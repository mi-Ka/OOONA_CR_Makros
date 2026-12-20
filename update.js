// The update page (opened from the "Update" button next to "Makros"): reads the signed release, writes the changed
// files into the extension's folder (chosen once; Chrome keeps the access with "Allow on every visit"), then restarts
// the extension. Nothing is written unless every file matches its signed checksum and the folder is the one Chrome
// loaded the extension from. Built like the grid extension's updater.
(() => {
  'use strict';
  const U = self.crMakrosUpdate;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const status = (text, cls) => { $('status').className = cls || ''; $('status').innerHTML = text; };
  const repoLink = () => (U.enabled ? ` <a style="color:#e0a23e" href="https://github.com/${esc(U.repo)}" target="_blank" rel="noopener">GitHub</a>` : '');

  // the folder handle, kept in this extension's IndexedDB
  function db() {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open('crmakros-update', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  async function kv(key, value) {
    const d = await db();
    return new Promise((resolve, reject) => {
      const tx = d.transaction('kv', value === undefined ? 'readonly' : 'readwrite');
      const r = value === undefined ? tx.objectStore('kv').get(key) : tx.objectStore('kv').put(value, key);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  async function readFile(dir, path) {
    try {
      const parts = path.split('/');
      let d = dir;
      for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p);
      return new Uint8Array(await (await (await d.getFileHandle(parts[parts.length - 1])).getFile()).arrayBuffer());
    } catch (e) { return null; }
  }
  async function writeFile(dir, path, data) {
    const parts = path.split('/');
    let d = dir;
    for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
    const w = await (await d.getFileHandle(parts[parts.length - 1], { create: true })).createWritable();
    await w.write(data);
    await w.close();
  }
  const same = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);

  // the folder is the one Chrome runs: its manifest.json and makros.js are byte for byte the running extension's
  async function isLoadedFolder(dir) {
    for (const path of ['manifest.json', 'makros.js']) {
      const running = new Uint8Array(await (await fetch(chrome.runtime.getURL(path), { cache: 'no-store' })).arrayBuffer());
      if (!same(running, await readFile(dir, path))) return false;
    }
    return true;
  }
  // the folder, with write access (asked in the click: Chrome needs a gesture for it)
  async function folder() {
    let dir = null;
    try { dir = await kv('dir'); } catch (e) { dir = null; }
    if (dir && (await dir.queryPermission({ mode: 'readwrite' })) !== 'granted' &&
        (await dir.requestPermission({ mode: 'readwrite' })) !== 'granted') dir = null;
    if (!dir || !(await isLoadedFolder(dir))) {
      if (typeof window.showDirectoryPicker !== 'function') throw new Error('nopicker');
      try { dir = await window.showDirectoryPicker({ id: 'crmakros', mode: 'readwrite' }); } catch (e) { throw new Error('denied'); }
      if (!(await isLoadedFolder(dir))) throw new Error('wrongfolder');
      try { await kv('dir', dir); } catch (e) { /* not kept: asked again next time */ }
    }
    return dir;
  }

  let release = null;
  async function start() {
    if (!U.enabled) { $('ver').textContent = 'Updates sind nicht eingerichtet (kein Repository in update-config.js).'; return; }
    $('ver').textContent = 'Suche nach einer neuen Version…';
    try { release = await U.info(); } catch (e) {
      $('ver').textContent = '';
      status(esc(`Keine neue Version gefunden (${e.message || e}).`) + repoLink(), 'err');
      return;
    }
    if (!release.newer) { $('ver').innerHTML = `Installierte Version: <b>${esc(U.current)}</b>. Die Makros sind aktuell.`; return; }
    $('ver').innerHTML = `Installiert: <b>${esc(U.current)}</b> · neu: <b>${esc(release.version)}</b>`;
    let known = null;
    try { known = await kv('dir'); } catch (e) { known = null; }
    $('hint').hidden = !!known;
    $('go').hidden = false;
  }

  $('go').addEventListener('click', async () => {
    $('go').disabled = true;
    status('');
    const bar = $('bar');
    try {
      const dir = await folder();
      bar.style.display = 'block';
      // every file first (all checked), then written: a failed download changes nothing
      const paths = Object.keys(release.files);
      const got = [];
      for (let k = 0; k < paths.length; k++) {
        status(esc(`Lade ${k + 1} / ${paths.length}…`));
        bar.value = (k + 1) / paths.length / 2;
        got.push({ path: paths[k], data: await U.file(release, paths[k]) });
      }
      const mf = got.find(f => f.path === 'manifest.json');
      if (!mf) throw new Error('keine manifest.json');
      const m = JSON.parse(new TextDecoder().decode(mf.data));
      if (m.version !== release.version || m.name !== chrome.runtime.getManifest().name) throw new Error('andere Erweiterung');
      got.sort((a, b) => (a.path === 'manifest.json') - (b.path === 'manifest.json'));   // manifest.json last
      let changed = 0;
      for (let k = 0; k < got.length; k++) {
        status(esc(`Schreibe ${k + 1} / ${got.length}…`));
        bar.value = 0.5 + (k + 1) / got.length / 2;
        if (same(await readFile(dir, got[k].path), got[k].data)) continue;
        await writeFile(dir, got[k].path, got[k].data);
        changed++;
      }
      bar.style.display = 'none';
      status(esc(`Version ${release.version} installiert (${changed} Datei(en) geändert).`) +
        '<br>' + esc('Jetzt „Erweiterung neu starten“ und danach die OOONA-Seite neu laden (F5).'), 'ok');
      $('restart').hidden = false;
    } catch (e) {
      bar.style.display = 'none';
      const msg = String(e && e.message || e);
      const text = msg === 'wrongfolder' ? 'Dieser Ordner ist nicht der, aus dem Chrome die Erweiterung lädt: den auf ihrer Karte in chrome://extensions angegebenen wählen.'
        : msg === 'denied' ? 'Zugriff auf den Ordner verweigert: nichts geändert.'
        : msg === 'nopicker' ? 'Dieser Browser kann nicht in den Ordner schreiben: die Dateien von GitHub herunterladen.'
        : `Fehlgeschlagen: ${msg}. Nichts geändert (oder nur gleiche Dateien). Später erneut versuchen.`;
      status(esc(text) + repoLink(), 'err');
      $('go').disabled = false;
    }
  });
  $('restart').addEventListener('click', () => chrome.runtime.reload());
  start();
})();
