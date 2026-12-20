// OOONA CR-Makros: Aegisub macros for OOONA Transcribe, next to the "Aegisub-style grid" extension (it does not need
// it, and does not touch it). A "Makros" button at the bottom left opens the menu; each macro first shows what it
// would change, and "Anwenden" makes it one OOONA action (one Undo), as the grid's own edits do.
// It reads OOONA's subtitle list (React props: project, select, fire) and writes with OOONA's own action
// ACTIONS/SET_PARAGRAPHS. If OOONA's internals change and the list is not found, the macros say so and do nothing.
(function () {
  'use strict';
  if (window.__crMakros) return;
  window.__crMakros = true;
  const C = window.CRMakrosCore;
  const LIST = '.react-grid-item.table .subtitles-table.ReactVirtualized__Table';
  const PREFS = 'crMakros.prefs';

  // ---------- OOONA internals ----------
  const fiberOf = el => {
    const k = el && Object.keys(el).find(x => x.startsWith('__reactFiber') || x.startsWith('__reactInternalInstance'));
    return k ? el[k] : null;
  };
  const val = (o, k) => (o == null ? undefined : typeof o.get === 'function' ? o.get(k) : o[k]);
  const arr = o => (o == null ? [] : typeof o.toArray === 'function' ? o.toArray() : Array.isArray(o) ? o : []);

  function store() {
    for (let f = fiberOf(document.querySelector('.react-grid-layout')); f; f = f.return) {
      const p = f.memoizedProps;
      if (p && p.store && typeof p.store.getState === 'function') return p.store;
    }
    return null;
  }
  function liveProject() {
    try {
      const s = store();
      return (s && val(val(val(s.getState().get('AppProject'), 'Project'), 'present'), 'project')) || null;
    } catch (e) { return null; }
  }
  // the subtitle list's component (the one holding the project being edited)
  function table() {
    const live = liveProject();
    let first = null;
    for (const el of document.querySelectorAll(LIST)) {
      let f = fiberOf(el);
      for (let i = 0; f && i < 25; i++, f = f.return) {
        const n = f.stateNode;
        if (n && n.props && n.props.project && typeof n.props.select === 'function') {
          if (!live || n.props.project === live) return n;
          if (!first) first = n;
          break;
        }
      }
    }
    return first;
  }
  // Review mode -> Work mode (OOONA ignores edits otherwise), as the grid does
  function ensureWorkMode() {
    let mode;
    try { mode = store().getState().getIn(['AppProject', 'Configuration', 'configuration', 'editMode']); } catch (e) { /* */ }
    if (mode !== false) return;
    const btn = document.querySelector('.toggle-edit-mode button');
    for (let f = fiberOf(btn), d = 0; f && d < 12; f = f.return, d++) {
      const p = f.memoizedProps;
      if (p && typeof p.toggleEditMode === 'function') { if (!p.disabled) p.toggleEditMode(true); return; }
    }
  }
  function selected(props) {
    return new Set(props.multipleSubSelection ? arr(props.selectedParagraphsIndexes) : [props.currentParagraphIndex]);
  }
  function select(i) {
    const c = table();
    if (!c) return;
    if (c.props.multipleSubSelection && typeof c.props.fire === 'function') c.props.fire('UPDATE_MULTIPLE_SUB_SELECTION', false);
    c.props.select(i);
  }

  // a paragraph as the macros see it
  // the project's frame rate: NTSC rates are stored rounded (23.976), OOONA computes with 24000/1001 (as the grid)
  function projectFps(project) {
    const raw = Number(val(val(project, 'settings'), 'fps')) || 23.976;
    const ntsc = [24, 30, 60].find(n => Math.abs(raw - n * 1000 / 1001) < 0.01);
    return ntsc ? ntsc * 1000 / 1001 : raw;
  }
  // a time (seconds) as a frame number, as OOONA and the grid count them
  const frameOf = (t, fps) => Math.max(0, Math.round(t * (Math.round(fps * 1000) / 1000)));

  function info(p, fps) {
    const lines = arr(val(p, 'lines'));
    const html = lines.map(l => String(val(l, 'text') || ''));
    const start = Number(val(p, 'start')) || 0, end = Number(val(p, 'end')) || 0;
    return {
      p, index: val(p, 'index'), id: String(val(p, 'id') || ''), html,
      start, end, sf: frameOf(start, fps), ef: frameOf(end, fps),
      track: Number(val(p, 'track')) || 1,
      forced: arr(val(p, 'tags')).map(String).includes('Forced'),
      font2: lines.some(l => Number(val(l, 'font')) === 2),
      plain: C.plainOf(html),
    };
  }
  const withLines = (p, newHtml) => p.set('lines', val(p, 'lines').map((l, k) => (newHtml[k] == null ? l : l.set('text', newHtml[k]))));

  // ---------- the macros: (subtitles, only) -> [{ index, before, after, lines }] ----------
  const MACROS = [
    {
      id: 'typo', name: 'Typographie',
      desc: '... → …, \' → ’, "…" → „…“, !? → ?!, !! → !, " - " → " – ", Leerzeichen bei Kommas, doppelte Leerzeichen, ô/û → ō/ū',
      run(subs, only) {
        const out = [];
        for (const s of subs) {
          if (only && !only.has(s.index)) continue;
          let lines;
          try { lines = C.typoLines(s.html); } catch (e) { out.push({ index: s.index, before: s.plain, error: true }); continue; }
          if (lines) out.push({ index: s.index, id: s.id, before: s.plain, lines, after: C.plainOf(s.html.map((h, k) => lines[k] ?? h)) });
        }
        return out;
      },
    },
    {
      id: 'ellipsis', name: 'Ellipse bei Lücke',
      desc: 'Hängt " …" an, wenn der Satz nicht endet (kein . ? ! : … ~ ♪) und bis zum nächsten Untertitel derselben Spur eine Lücke über der eingestellten Mindestlücke folgt. Schilder (FO + Font 2) bleiben unberührt.',
      // Aegisub: any gap (> 0 ms). With CR's 2-frame minimum gap between chained subtitles every unfinished sentence
      // got one, so only a gap of more than `minGap` frames counts (set in the dialog, kept)
      option: { key: 'minGap', label: 'Nur bei Lücken über', unit: 'Frames', dflt: 2, min: 0, max: 999 },
      run(subs, only, minGap) {
        // Aegisub: the next line of the file; OOONA: the next subtitle of the same track in time, signs left out
        // (the script's excluded styles TypePlaceholder, Credits… are the signs)
        const cand = subs.filter(s => !(s.forced && s.font2));
        const byTrack = new Map();
        for (const s of cand) (byTrack.get(s.track) || byTrack.set(s.track, []).get(s.track)).push(s);
        const out = [];
        for (const list of byTrack.values()) {
          list.sort((a, b) => a.start - b.start || a.index - b.index);
          for (let k = 0; k < list.length - 1; k++) {
            const s = list[k], next = list[k + 1];
            if (only && !only.has(s.index)) continue;
            if (!(next.sf - s.ef > minGap)) continue;
            if (!C.endsIncomplete(s.plain) || /\s…\s*$/.test(s.plain)) continue;
            const lines = C.ellipsisLines(s.html);
            if (lines) out.push({ index: s.index, id: s.id, before: s.plain, lines, after: C.plainOf(s.html.map((h, k2) => lines[k2] ?? h)) });
          }
        }
        return out.sort((a, b) => a.index - b.index);
      },
    },
  ];

  function compute(macro, onlySel) {
    const c = table();
    if (!c) return { error: 'Die Untertitelliste von OOONA wurde nicht gefunden (Tabellen-Panel ausgeblendet?).' };
    const fps = projectFps(c.props.project);
    const subs = arr(c.props.project.getIn(['subtitles', 'paragraphs'])).map(p => info(p, fps));
    return { changes: macro.run(subs, onlySel ? selected(c.props) : null, macro.option ? optionValue(macro) : undefined) };
  }

  // the changes as one OOONA action, on the project as it is now (by subtitle id)
  function apply(changes) {
    const c = table();
    if (!c) return 0;
    ensureWorkMode();
    const want = new Map(changes.filter(x => x.lines).map(x => [x.id, x]));
    const now = new Date().toISOString();
    let n = 0;
    const next = c.props.project.getIn(['subtitles', 'paragraphs']).map(p => {
      const x = want.get(String(val(p, 'id') || ''));
      if (!x) return p;
      n++;
      return withLines(p, x.lines).set('lastUpdateTime', now);
    });
    if (!n) return 0;
    const a = document.activeElement;
    if (a && a !== document.body && !ui.contains(a)) a.blur();   // OOONA's editor would write its old text back
    c.props.fire('ACTIONS/SET_PARAGRAPHS', {}, undefined, { paragraphs: next });
    return n;
  }

  // ---------- UI ----------
  const prefs = (() => { try { return JSON.parse(localStorage.getItem(PREFS)) || {}; } catch (e) { return {}; } })();
  const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch (e) { /* */ } };
  const h = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const show = t => h(t).replace(/\n/g, '<span class="lb">⏎</span>');
  // a macro's setting (the ellipsis' minimum gap), as saved, else its default
  function optionValue(m) {
    const o = m.option, v = Number((prefs.opts || {})[m.id + '.' + o.key]);
    return Number.isFinite(v) ? Math.min(o.max, Math.max(o.min, Math.round(v))) : o.dflt;
  }

  const ui = document.createElement('div');
  ui.id = 'crx-makros';
  ui.innerHTML = `<style>
#crx-makros{position:fixed;left:8px;bottom:8px;z-index:2147483000;font:13px "Segoe UI",Tahoma,sans-serif;color:#ddd}
#crx-makros button{background:#2b3035;color:#e8e8e8;border:1px solid #555c63;border-radius:4px;padding:3px 10px;font:inherit;cursor:pointer}
#crx-makros button:hover{border-color:#e0a23e}
#crx-makros .main{background:#5a3d0c;border-color:#e0a23e;opacity:.85}
#crx-makros .upd{display:none;margin-left:6px;background:#13616b;border-color:#3ec1d3}
#crx-makros .upd.on{display:inline-block}
#crx-makros .menu{display:none;position:absolute;bottom:30px;left:0;background:#23272b;border:1px solid #4a5056;border-radius:5px;
  padding:6px;min-width:300px;box-shadow:0 4px 16px #0009}
#crx-makros.open .menu{display:block}
#crx-makros .menu button{display:block;width:100%;text-align:left;margin:2px 0}
#crx-makros .menu label{display:block;margin:6px 2px 2px;color:#aab}
#crx-makros .dlg{display:none;position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(760px,92vw);max-height:80vh;
  flex-direction:column;background:#23272b;border:1px solid #4a5056;border-radius:6px;box-shadow:0 6px 30px #000c;padding:12px 14px}
#crx-makros .dlg.on{display:flex}
#crx-makros .dlg h3{margin:0 0 4px;font-size:15px;color:#fff}
#crx-makros .dlg .d{color:#9aa;font-size:12px;margin-bottom:8px}
#crx-makros .dlg .opt{margin-bottom:8px}
#crx-makros .dlg .opt input{width:4.5em;background:#15181b;color:#e8e8e8;border:1px solid #4a5056;border-radius:3px;padding:2px 5px;font:inherit}
#crx-makros .dlg .list{overflow:auto;flex:1;border:1px solid #3a3f44;border-radius:4px}
#crx-makros .dlg table{border-collapse:collapse;width:100%}
#crx-makros .dlg td{border-bottom:1px solid #33383d;padding:3px 6px;vertical-align:top}
#crx-makros .dlg tr{cursor:pointer}
#crx-makros .dlg tr:hover td{background:#2c3238}
#crx-makros .dlg td.n{color:#9aa;text-align:right;width:3em}
#crx-makros .dlg .old{color:#c99}
#crx-makros .dlg .new{color:#9d9}
#crx-makros .dlg .lb{color:#678;font-size:11px;margin:0 2px}
#crx-makros .dlg .bar{display:flex;gap:8px;justify-content:flex-end;margin-top:10px;align-items:center}
#crx-makros .dlg .bar .msg{flex:1;color:#9aa}
#crx-makros .dlg .ok{background:#13616b;border-color:#3ec1d3}
#crx-makros .menu .sec{margin:8px 2px 2px;color:#778;font-size:11px;text-transform:uppercase;letter-spacing:.05em}
#crx-makros .chk{display:none;position:fixed;box-sizing:border-box;width:420px;height:340px;min-width:260px;min-height:160px;resize:both;overflow:hidden;
  flex-direction:column;background:#23272bf2;border:1px solid #4a5056;border-radius:6px;box-shadow:0 4px 20px #000b}
#crx-makros .chk.on{display:flex}
#crx-makros .chk .hd{display:flex;align-items:center;gap:6px;padding:5px 8px;background:#2b3035;border-bottom:1px solid #3a3f44;cursor:move;user-select:none}
#crx-makros .chk .hd b{flex:1;color:#fff;font-weight:600}
#crx-makros .chk .hd button{padding:0 7px}
#crx-makros .chk .set{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;padding:5px 8px;color:#aab;font-size:12px}
#crx-makros .chk .set input[type=number]{width:3.8em;background:#15181b;color:#e8e8e8;border:1px solid #4a5056;border-radius:3px;padding:1px 4px;font:inherit}
#crx-makros .chk .nav{display:flex;gap:4px;align-items:center;padding:0 8px 5px}
#crx-makros .chk .nav .cnt{flex:1;color:#9aa;font-size:12px}
#crx-makros .chk .rows{flex:1;overflow:auto;border-top:1px solid #3a3f44}
#crx-makros .chk .row{display:flex;gap:8px;padding:3px 8px;border-bottom:1px solid #30353a;cursor:pointer}
#crx-makros .chk .row:hover{background:#2c3238}
#crx-makros .chk .row.cur{background:#13616b}
#crx-makros .chk .row .n{color:#9aa;min-width:2.6em;text-align:right}
#crx-makros .chk .row .c{color:#e0a23e;min-width:2em;text-align:right}
#crx-makros .chk .row .t{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#crx-makros .chk .none{padding:10px;color:#8b8}
#crx-makros .sty{display:none;position:absolute;bottom:30px;left:0;width:330px;background:#23272bf2;border:1px solid #4a5056;
  border-radius:6px;box-shadow:0 4px 20px #000b;padding:6px 8px 8px}
#crx-makros .sty.on{display:block}
#crx-makros .sty .hd{display:flex;align-items:center;margin-bottom:4px}
#crx-makros .sty .hd b{flex:1;color:#fff;font-weight:600}
#crx-makros .sty .hd button{padding:0 7px}
#crx-makros .sty .tg{color:#9aa;font-size:12px;margin-bottom:6px}
#crx-makros .sty .grid{display:grid;grid-template-columns:1fr 1fr;gap:4px}
#crx-makros .sty .grid button{display:flex;align-items:center;gap:6px;text-align:left;padding:3px 6px}
#crx-makros .sty .sw{width:12px;height:12px;border-radius:2px;border:2px solid #000;flex:none}
#crx-makros .sty .nm{flex:1}
#crx-makros .sty .bd{color:#8a9;font-size:11px}
#crx-makros .sty .res{margin-top:6px;color:#9d9;font-size:12px;min-height:1.2em}
#crx-makros .sty .res.bad{color:#e0a23e}
</style>
<div class="menu"></div>
<button class="main" title="Aegisub-Makros (OOONA CR-Makros)">Makros</button><button class="upd"></button>
<div class="dlg"><h3></h3><div class="d"></div><div class="opt"></div><div class="list"></div>
<div class="bar"><span class="msg"></span><button class="cancel">Abbrechen</button><button class="ok">Anwenden (1× Undo)</button></div></div>
<div class="sty"><div class="hd"><b>Set Styles</b><button class="x" title="Schließen">✕</button></div>
<div class="tg"></div><div class="grid"></div><div class="res"></div></div>
<div class="chk"><div class="hd"><b>Lange einzeilige Zeilen</b><button class="x" title="Schließen">✕</button></div>
<div class="set"><label>ab <input type="number" class="lim" min="1" max="200" step="1"> Zeichen</label>
<label><input type="checkbox" class="spc"> Leerzeichen mitzählen</label>
<label><input type="checkbox" class="sgn"> Schilder (FO + Font 2) auslassen</label></div>
<div class="nav"><span class="cnt"></span><button class="prev" title="Voriger Fund">▲</button><button class="next" title="Nächster Fund">▼</button>
<button class="all" title="Alle Funde in OOONA auswählen">Alle auswählen</button></div><div class="rows"></div></div>`;
  const menu = ui.querySelector('.menu'), dlg = ui.querySelector('.dlg');
  menu.innerHTML = MACROS.map(m => `<button data-m="${m.id}" title="${h(m.desc)}">${h(m.name)}</button>`).join('') +
    `<label><input type="checkbox" class="only"${prefs.onlySel ? ' checked' : ''}> Nur ausgewählte Untertitel</label>` +
    '<button data-s="1" title="Den ausgewählten Untertiteln einen Style der CR-DE-Vorlage geben (Farbe, Position, Kursiv)">Set Styles…</button>' +
    '<div class="sec">Prüfen</div>' +
    '<button data-p="long" title="Einzeilige Untertitel mit vielen Zeichen auflisten (ändert das Projekt nicht)">Lange einzeilige Zeilen</button>';
  const only = menu.querySelector('.only');
  only.addEventListener('change', () => { prefs.onlySel = only.checked; savePrefs(); });

  ui.querySelector('.main').addEventListener('click', () => ui.classList.toggle('open'));
  document.addEventListener('mousedown', e => { if (!ui.contains(e.target)) ui.classList.remove('open'); }, true);

  let pending = null, current = null;
  function openDialog(macro) {
    ui.classList.remove('open');
    current = macro;
    dlg.querySelector('h3').textContent = macro.name;
    dlg.querySelector('.d').textContent = macro.desc;
    const opt = dlg.querySelector('.opt'), o = macro.option;
    opt.hidden = !o;
    opt.innerHTML = o ? `<label>${h(o.label)} <input type="number" min="${o.min}" max="${o.max}" step="1" value="${optionValue(macro)}"> ${h(o.unit)}</label>` : '';
    refresh();
    dlg.classList.add('on');
    const inp = opt.querySelector('input');
    if (inp) inp.focus();
  }
  // the preview, computed again (on opening and when the setting changes)
  function refresh() {
    const macro = current;
    if (!macro) return;
    const r = compute(macro, only.checked);
    const ok = dlg.querySelector('.ok'), msg = dlg.querySelector('.msg'), list = dlg.querySelector('.list');
    pending = r.changes ? r.changes.filter(x => x.lines) : null;
    const bad = r.changes ? r.changes.filter(x => x.error) : [];
    if (r.error) { list.innerHTML = ''; msg.textContent = r.error; ok.disabled = true; }
    else {
      list.innerHTML = '<table>' + r.changes.map(x => `<tr data-i="${x.index}"><td class="n">${x.index}</td><td>` +
        (x.error ? '<span class="old">Übersprungen (Formatierung nicht lesbar): </span>' + show(x.before)
          : `<div class="old">${show(x.before)}</div><div class="new">${show(x.after)}</div>`) + '</td></tr>').join('') + '</table>';
      msg.textContent = pending.length ? `${pending.length} Untertitel werden geändert.` + (bad.length ? ` ${bad.length} übersprungen.` : '')
        : 'Nichts zu ändern.';
      ok.disabled = !pending.length;
    }
  }
  const optInput = e => {
    if (!current || !current.option || e.target.tagName !== 'INPUT') return;
    const o = current.option, v = Number(e.target.value);
    if (e.target.value === '' || !Number.isFinite(v)) return;
    prefs.opts = Object.assign({}, prefs.opts, { [current.id + '.' + o.key]: Math.min(o.max, Math.max(o.min, Math.round(v))) });
    savePrefs();
    refresh();
  };
  dlg.querySelector('.opt').addEventListener('input', optInput);
  // keys typed in the field are not OOONA's or the grid's hotkeys (Enter: applies)
  dlg.querySelector('.opt').addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); dlg.querySelector('.ok').click(); }
    else if (e.key === 'Escape') close();
  });
  menu.addEventListener('click', e => {
    const b = e.target.closest('[data-m]');
    if (b) openDialog(MACROS.find(m => m.id === b.dataset.m));
    if (e.target.closest('[data-p="long"]')) { ui.classList.remove('open'); openCheck(); }
    if (e.target.closest('[data-s]')) { ui.classList.remove('open'); openStyles(); }
  });
  dlg.querySelector('.list').addEventListener('click', e => {
    const tr = e.target.closest('tr[data-i]');
    if (tr) select(Number(tr.dataset.i));
  });
  const close = () => { dlg.classList.remove('on'); pending = null; current = null; };
  dlg.querySelector('.cancel').addEventListener('click', close);
  dlg.querySelector('.ok').addEventListener('click', () => {
    if (!pending) return;
    const n = apply(pending);
    close();
    if (!n) alert('OOONA CR-Makros: nichts geändert (die Untertitelliste wurde nicht gefunden).');
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && dlg.classList.contains('on')) close(); }, true);

  // ---------- check list: long single-row subtitles (Micha_lange_Zeile.lua), the project is not changed ----------
  const chk = ui.querySelector('.chk'), chkRows = chk.querySelector('.rows');
  const lim = chk.querySelector('.lim'), spc = chk.querySelector('.spc'), sgn = chk.querySelector('.sgn');
  const LONG = Object.assign({ limit: 36, spaces: false, signs: true, x: null, y: null, w: 420, h: 340 }, prefs.long);
  const saveLong = () => { prefs.long = LONG; savePrefs(); };
  lim.value = LONG.limit; spc.checked = LONG.spaces; sgn.checked = LONG.signs;
  let found = [], seen = { list: null, key: '', cur: undefined };

  function findLong() {
    const c = table();
    if (!c) return null;
    const out = [];
    for (const p of arr(c.props.project.getIn(['subtitles', 'paragraphs']))) {
      const s = info(p, 24);
      if (LONG.signs && s.forced && s.font2) continue;
      const r = C.longSingle(s.html, LONG.limit, LONG.spaces);
      if (r) out.push({ index: s.index, count: r.count, text: r.text });
    }
    return out.sort((a, b) => a.index - b.index);
  }
  // the list, again when the project, the settings or the current subtitle changed (every half second while open)
  function updateCheck(force) {
    if (!chk.classList.contains('on')) return;
    const c = table();
    const list = c && c.props.project.getIn(['subtitles', 'paragraphs']);
    const key = [LONG.limit, LONG.spaces, LONG.signs].join('|');
    const cur = c ? c.props.currentParagraphIndex : undefined;
    if (!force && list === seen.list && key === seen.key && cur === seen.cur) return;
    const rebuild = force || list !== seen.list || key !== seen.key;
    seen = { list, key, cur };
    if (rebuild) {
      const r = findLong();
      if (!r) { found = []; chkRows.innerHTML = '<div class="none">Die Untertitelliste von OOONA wurde nicht gefunden.</div>'; }
      else {
        found = r;
        const top = chkRows.scrollTop;
        chkRows.innerHTML = found.length ? found.map(f => `<div class="row" data-i="${f.index}"><span class="n">${f.index}</span>` +
          `<span class="c" title="Zeichen${LONG.spaces ? '' : ' ohne Leerzeichen'}">${f.count}</span><span class="t" title="${h(f.text)}">${h(f.text)}</span></div>`).join('')
          : '<div class="none">Keine einzeilige Zeile mit ' + LONG.limit + ' Zeichen oder mehr. ✓</div>';
        chkRows.scrollTop = top;
      }
      chk.querySelector('.cnt').textContent = `${found.length} Fund${found.length === 1 ? '' : 'e'}`;
    }
    chkRows.querySelectorAll('.row').forEach(r => r.classList.toggle('cur', Number(r.dataset.i) === cur));
  }
  function placeCheck() {
    const w = Math.min(LONG.w, innerWidth - 20), hh = Math.min(LONG.h, innerHeight - 20);
    const x = LONG.x == null ? innerWidth - w - 24 : Math.min(Math.max(0, LONG.x), innerWidth - 60);
    const y = LONG.y == null ? 70 : Math.min(Math.max(0, LONG.y), innerHeight - 40);
    Object.assign(chk.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: hh + 'px' });
  }
  function openCheck() {
    placeCheck();
    chk.classList.add('on');
    updateCheck(true);
  }
  const closeCheck = () => chk.classList.remove('on');
  setInterval(() => updateCheck(false), 500);

  // a click: the subtitle in OOONA (video, timeline, grid follow); ▲ ▼: previous / next from the current subtitle
  chkRows.addEventListener('click', e => {
    const r = e.target.closest('.row');
    if (r) select(Number(r.dataset.i));
  });
  function step(dir) {
    if (!found.length) return;
    const c = table(), cur = c ? c.props.currentParagraphIndex : -1;
    let f = dir > 0 ? found.find(x => x.index > cur) : [...found].reverse().find(x => x.index < cur);
    if (!f) f = dir > 0 ? found[0] : found[found.length - 1];   // round the end
    select(f.index);
    const row = chkRows.querySelector(`.row[data-i="${f.index}"]`);
    if (row) row.scrollIntoView({ block: 'nearest' });
  }
  chk.querySelector('.prev').addEventListener('click', () => step(-1));
  chk.querySelector('.next').addEventListener('click', () => step(1));
  // every finding selected in OOONA (as Ctrl + click on each), e.g. to see them all in the grid
  chk.querySelector('.all').addEventListener('click', () => {
    if (!found.length) return;
    select(found[0].index);
    const c = table();
    if (!c || typeof c.props.addParagraphToSelection !== 'function' || found.length < 2) return;
    for (const f of found) table().props.addParagraphToSelection(f.index, true, false, found[0].index);
  });
  chk.querySelector('.x').addEventListener('click', closeCheck);
  lim.addEventListener('input', () => {
    const v = Math.round(Number(lim.value));
    if (lim.value === '' || !Number.isFinite(v) || v < 1) return;
    LONG.limit = Math.min(200, v); saveLong(); updateCheck(true);
  });
  spc.addEventListener('change', () => { LONG.spaces = spc.checked; saveLong(); updateCheck(true); });
  sgn.addEventListener('change', () => { LONG.signs = sgn.checked; saveLong(); updateCheck(true); });
  // keys typed in the panel's fields are not OOONA's or the grid's hotkeys
  chk.querySelector('.set').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') closeCheck(); });

  // moved by its title bar, resized by its corner; both kept
  chk.querySelector('.hd').addEventListener('mousedown', e => {
    if (e.button !== 0 || e.target.closest('button')) return;
    e.preventDefault();
    const r = chk.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const move = ev => {
      chk.style.left = Math.min(Math.max(0, ev.clientX - dx), innerWidth - 60) + 'px';
      chk.style.top = Math.min(Math.max(0, ev.clientY - dy), innerHeight - 30) + 'px';
    };
    const up = () => {
      removeEventListener('mousemove', move, true); removeEventListener('mouseup', up, true);
      LONG.x = parseInt(chk.style.left, 10); LONG.y = parseInt(chk.style.top, 10); saveLong();
    };
    addEventListener('mousemove', move, true); addEventListener('mouseup', up, true);
  });
  new ResizeObserver(() => {
    if (!chk.classList.contains('on')) return;
    const w = chk.offsetWidth, hh = chk.offsetHeight;
    if (w && hh && (w !== LONG.w || hh !== LONG.h)) { LONG.w = w; LONG.h = hh; saveLong(); }
  }).observe(chk);

  // ---------- Set Styles: a style of the CR DE template on the selected subtitles ----------
  // As the grid's Export ASS reads them back: italics (fully italic = Internal), top (zone 7-9 = Top), Font 2 =
  // Flashback, track 3 = Overlap, and the style's text colour. Only what differs changes: italics already partial
  // stay when the style is not italic (they are inline tags in ASS), a custom position low on the screen stays.
  function styleEdit(p, st) {
    let q = p;
    const lines0 = val(p, 'lines');
    let lines = lines0.map(l => {
      const t = String(val(l, 'text') || ''), it = C.lineItalic(t);
      if (it === null || it === st.italic) return l;
      return l.set('text', C.setLineItalic(t, st.italic));
    });
    const font = st.family === 'flashback' ? 2 : 1;
    lines = lines.map(l => (Number(val(l, 'font')) === font ? l : l.set('font', font)));
    const n = lines.size;
    if (C.isTop(String(val(p, 'vAlign') || 'Bottom'), Number(val(p, 'startLine')) || 0, n) !== st.top) {
      const first = st.top ? 1 : C.SCREEN_LINES - n + 1;
      lines = lines.map((l, k) => l.set('index', first + k));
      q = q.set('vAlign', st.top ? 'Top' : 'Bottom').set('startLine', first);
    }
    if (arr(lines).some((l, k) => l !== lines0.get(k))) q = q.set('lines', lines);
    const track = Number(val(p, 'track')) || 1;
    if (st.family === 'overlap' && track !== 3) q = q.set('track', 3);
    else if (st.family !== 'overlap' && track === 3) q = q.set('track', 1);
    const color = val(p, 'color') ? String(val(p, 'color')).toUpperCase() : null;
    if (color !== st.color) q = q.set('color', st.color);
    // Narrator: its own style in the grid's ASS column (Export ASS: Style Narrator, with its outline colour); another
    // style of the template takes it away again. Without the ASS column (the grid never used in the project): skipped.
    if (assKey) {
      const fields = val(q, 'fields'), raw = String(val(fields, assKey) || '');
      const next = C.assSetStyle(raw, st.own ? st.name : null, st.own, STYLE_NAMES, st.tags);
      if (next !== raw) q = fields ? q.set('fields', fields.set(assKey, next)) : q.set('fields', q.toMap().clear().set(assKey, next));
    }
    return q;
  }
  const STYLE_NAMES = new Set(C.STYLES.map(s => s.name));
  // the ASS column added to the project when it has none, as the grid does the first time it writes typesetting
  // (OOONA's own settings action, as Project Settings > Apply); returns its key or null
  function ensureAssColumn(c) {
    const project = c.props.project;
    const have = assKeyOf(project);
    if (have) return have;
    if (typeof c.props.dispatch !== 'function') return null;
    const settings = project.get('settings'), cols = settings.get('columns');
    const para = arr(project.getIn(['subtitles', 'paragraphs']))[0];
    const list = cols && typeof cols.push === 'function' ? cols : project.getIn(['subtitles', 'paragraphs']).clear();
    const blank = list.size ? list.first().clear() : para && para.toMap().clear();
    if (!blank) return null;
    const col = blank.set('color', 'none').set('name', 'ASS').set('size', 0).set('style', 'Regular').set('type', 'text');
    c.props.dispatch({ type: 'ACTIONS/APP_PROJECT/PROJECT_UPDATE_SETTINGS', settings: settings.set('columns', list.push(col)),
      prevSettings: settings, projectId: project.get('id') });
    return assKeyOf(table().props.project) || 'aSS';
  }
  let assKey = null;
  // the field key of the project's "ASS" column (the grid's: the column name with a lower-case first letter), or null
  function assKeyOf(project) {
    const col = arr(project.getIn(['settings', 'columns'])).find(c => String(val(c, 'name') || '').trim().toLowerCase() === 'ass');
    if (!col) return null;
    const name = String(val(col, 'name')).trim();
    return name.charAt(0).toLowerCase() + name.slice(1);
  }
  const sty = ui.querySelector('.sty'), styRes = sty.querySelector('.res');
  sty.querySelector('.grid').innerHTML = C.STYLES.map((st, k) => `<button data-k="${k}" title="${h(st.name)}: ` +
    `${st.italic ? 'kursiv' : 'nicht kursiv'}, ${st.top ? 'oben' : 'unten'}${st.family === 'flashback' ? ', Font 2' : ''}` +
    `${st.family === 'overlap' ? ', Spur 3' : ''}, Farbe ${st.color || 'weiß'}">` +
    `<span class="sw" style="background:${st.color || '#FFFFFF'}"></span><span class="nm">${h(st.name)}</span>` +
    `<span class="bd">${[st.italic && 'K', st.top && '↑', st.family === 'flashback' && 'F2', st.family === 'overlap' && 'S3'].filter(Boolean).join(' ')}</span></button>`).join('');
  // the subtitles it acts on: the selection, signs (FO + Font 2) left out
  function styleTargets() {
    const c = table();
    if (!c) return null;
    const want = selected(c.props);
    const all = arr(c.props.project.getIn(['subtitles', 'paragraphs'])).filter(p => want.has(val(p, 'index'))).map(p => info(p, 24));
    return { subs: all.filter(s => !(s.forced && s.font2)), signs: all.filter(s => s.forced && s.font2).length };
  }
  function updateStyles() {
    if (!sty.classList.contains('on')) return;
    const t = styleTargets();
    sty.querySelector('.tg').textContent = !t ? 'Die Untertitelliste von OOONA wurde nicht gefunden.'
      : `Für ${t.subs.length} ausgewählte${t.subs.length === 1 ? 'n' : ''} Untertitel` + (t.signs ? ` (${t.signs} Schild${t.signs === 1 ? '' : 'er'} übersprungen)` : '');
  }
  function openStyles() { styRes.textContent = ''; sty.classList.add('on'); updateStyles(); }
  setInterval(updateStyles, 500);
  sty.querySelector('.x').addEventListener('click', () => sty.classList.remove('on'));
  sty.querySelector('.grid').addEventListener('click', e => {
    const b = e.target.closest('[data-k]');
    if (!b) return;
    const st = C.STYLES[Number(b.dataset.k)], t = styleTargets(), c = table();
    styRes.classList.remove('bad');
    if (!t || !c || !t.subs.length) { styRes.textContent = 'Keine Untertitel ausgewählt.'; styRes.classList.add('bad'); return; }
    ensureWorkMode();
    assKey = st.own ? ensureAssColumn(c) : assKeyOf(c.props.project);
    const want = new Set(t.subs.map(s => s.index)), now = new Date().toISOString();
    let n = 0;
    const next = c.props.project.getIn(['subtitles', 'paragraphs']).map(p => {
      if (!want.has(val(p, 'index'))) return p;
      const q = styleEdit(p, st);
      if (q === p) return p;
      n++;
      return q.set('lastUpdateTime', now);
    });
    if (n) {
      const a = document.activeElement;
      if (a && a !== document.body && !ui.contains(a)) a.blur();   // OOONA's editor would write its old text back
      c.props.fire('ACTIONS/SET_PARAGRAPHS', {}, undefined, { paragraphs: next });
    }
    styRes.textContent = (n ? `„${st.name}“ auf ${n} Untertitel gesetzt (1× Undo).` : `Alle hatten schon „${st.name}“.`) +
      (st.own && !assKey ? ' Die ASS-Spalte ließ sich nicht anlegen: nur Kursiv und Textfarbe gesetzt.' : '');
    styRes.classList.toggle('bad', !!(st.own && !assKey));
  });

  // the button only while a project's subtitle list is open
  const place = () => {
    const there = !!document.querySelector(LIST);
    if (there && !ui.isConnected) document.body.appendChild(ui);
    else if (!there && ui.isConnected && !dlg.classList.contains('on') && !chk.classList.contains('on') && !sty.classList.contains('on')) ui.remove();
  };
  setInterval(place, 1000);
  place();

  // updates (bridge.js → update-worker.js): a newer signed version on GitHub shows "Update x.y.z" next to "Makros"
  const upd = ui.querySelector('.upd');
  const ask = what => new Promise(resolve => {
    const id = 'crm' + Math.random().toString(36).slice(2);
    const on = e => {
      if (e.source !== window || !e.data || e.data.crMakrosUpdateReply !== id) return;
      window.removeEventListener('message', on);
      resolve(e.data);
    };
    window.addEventListener('message', on);
    window.postMessage({ crMakrosUpdate: what, id }, location.origin);
    setTimeout(() => { window.removeEventListener('message', on); resolve({ error: 'timeout' }); }, 20000);
  });
  const checkUpdate = () => ask('check').then(r => {
    if (r && r.newer) {
      upd.textContent = 'Update ' + r.version;
      upd.title = `Neue Version der CR-Makros: ${r.version} (installiert: ${r.current})`;
      upd.classList.add('on');
    } else upd.classList.remove('on');
  });
  upd.addEventListener('click', () => ask('open'));
  setTimeout(checkUpdate, 5000);
  setInterval(checkUpdate, 60 * 60 * 1000);
})();
