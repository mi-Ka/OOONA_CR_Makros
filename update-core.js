// Updates, shared by the background worker (update-worker.js: is there a newer version?) and the update page
// (update.js: download, check, write into the extension's folder). A release (tools/publish.py) is update.json on the
// repository's branch: the version, the git tag holding its files, every file's SHA-256, and an ECDSA P-256 signature
// of all that. Each file is then read from the tag and must match its SHA-256. Nothing is offered or written unless
// the signature matches the public key in update-config.js.
(() => {
  'use strict';
  const C = self.CR_MAKROS_UPDATE || {};
  const manifest = chrome.runtime.getManifest();
  const enabled = /^[\w.-]+\/[\w.-]+$/.test(C.repo || '') && C.repo !== 'OWNER/REPO';
  const raw = (ref, path) => `https://raw.githubusercontent.com/${C.repo}/${encodeURIComponent(ref)}/` +
    path.split('/').map(encodeURIComponent).join('/');
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  const SAFE_PATH = /^[A-Za-z0-9_\-.]+(\/[A-Za-z0-9_\-.]+)*$/;

  // 0.10.0 > 0.9.3
  function newer(a, b) {
    const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      const d = (x[i] || 0) - (y[i] || 0);
      if (d) return d > 0;
    }
    return false;
  }
  // what is signed: the same text tools/publish.py builds
  const signedText = d => `CRMAKROS1|${d.version}|${d.ref}|` +
    Object.keys(d.files).sort().map(p => `${p}:${d.files[p]}`).join('\n');

  let keyP = null;
  const publicKey = () => keyP || (keyP = crypto.subtle.importKey('spki', b64(C.publicKey),
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']));

  async function info() {
    if (!enabled) throw new Error('no repository set (update-config.js)');
    const r = await fetch(raw(C.branch || 'main', 'update.json') + '?t=' + Date.now(), { cache: 'no-store', credentials: 'omit' });
    if (!r.ok) throw new Error('update.json: HTTP ' + r.status);
    let d;
    try { d = JSON.parse(await r.text()); } catch (e) { throw new Error('update.json: not readable'); }
    if (!d || !/^\d+(\.\d+){1,3}$/.test(d.version) || typeof d.ref !== 'string' || !/^[\w.\-/]+$/.test(d.ref) ||
        !d.files || typeof d.files !== 'object' || typeof d.sig !== 'string' ||
        !Object.entries(d.files).every(([p, h]) => SAFE_PATH.test(p) && !p.split('/').includes('..') && /^[0-9a-f]{64}$/.test(h))) {
      throw new Error('update.json: unexpected content');
    }
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await publicKey(), b64(d.sig),
      new TextEncoder().encode(signedText(d)));
    if (!ok) throw new Error('signature');
    return { version: d.version, ref: d.ref, files: d.files, newer: newer(d.version, manifest.version) };
  }

  // one file of the release, checked against its signed SHA-256
  async function file(rel, path) {
    const r = await fetch(raw(rel.ref, path), { cache: 'no-store', credentials: 'omit' });
    if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
    const data = new Uint8Array(await r.arrayBuffer());
    if (hex(await crypto.subtle.digest('SHA-256', data)) !== rel.files[path]) throw new Error(`${path}: checksum`);
    return data;
  }

  self.crMakrosUpdate = { enabled, repo: C.repo, current: manifest.version, info, file, newer };
})();
