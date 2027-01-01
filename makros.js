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
  // new texts for a subtitle's lines (null: unchanged); with another number of lines, the lines are made again (each
  // keeps the font and alignment of the line at its place, or of the last one) and the rows follow the position
  function setLineTexts(p, newHtml) {
    const old = val(p, 'lines');
    if (newHtml.length === old.size) return withLines(p, newHtml);
    const last = old.size - 1;
    const src = newHtml.map((t, k) => { const l = old.get(Math.min(k, last)); return { text: t, align: val(l, 'align'), font: val(l, 'font'), index: 1 }; });
    p = p.set('lines', linesFrom(p, src));
    const lines = val(p, 'lines');
    const first = C.rowsFor(String(val(p, 'vAlign') || 'Bottom'), Number(val(p, 'startLine')) || 0, lines.size);
    if (Number(val(p, 'startLine')) !== first) p = p.set('startLine', first);
    return p.set('lines', lines.map((l, i) => (Number(val(l, 'index')) === first + i ? l : l.set('index', first + i))));
  }

  // ---------- the macros: (subtitles, only) -> [{ index, before, after, lines }] ----------
  const MACROS = [
    {
      id: 'typo', name: 'Typographie',
      desc: '... → …, \' → ’, "…" → „…“, !? → ?!, !! → !, " - " → " – ", Leerzeichen bei Kommas, doppelte Leerzeichen, ô/û → ō/ū',
      run(subs, only) {
        const out = [];
        for (const s of subs) {
          if (only && !only.has(s.index)) continue;
          let lines, free;
          try { lines = C.typoLines(s.html); free = typoFreeChange(s.p, lines); } catch (e) { out.push({ index: s.index, before: s.plain, error: true }); continue; }
          if (lines || free) {
            out.push(Object.assign({ index: s.index, id: s.id, before: s.plain, lines,
              after: lines ? C.plainOf(s.html.map((h, k) => lines[k] ?? h)) : s.plain }, free));
          }
        }
        return out;
      },
    },
    {
      id: 'ellipsis', name: 'Ellipse bei Lücke',
      desc: 'Hängt " …" an, wenn der Satz nicht endet (kein . ? ! : … ~ ♪) und bis zum nächsten Untertitel derselben Spur eine Lücke über der eingestellten Mindestlücke folgt. FO-Untertitel (Schilder, Credits …) bleiben unberührt.',
      // Aegisub: any gap (> 0 ms). With CR's 2-frame minimum gap between chained subtitles every unfinished sentence
      // got one, so only a gap of more than `minGap` frames counts (set in the dialog, kept)
      option: { key: 'minGap', label: 'Nur bei Lücken über', unit: 'Frames', dflt: 2, min: 0, max: 999 },
      run(subs, only, minGap) {
        // Aegisub: the next line of the file; OOONA: the next subtitle of the same track in time, FO left out whatever
        // its font (the script's excluded styles TypePlaceholder, Credits… are FO here)
        const cand = subs.filter(s => !s.forced);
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
    // cr_linebreak.lua 3.1.1 and M-Make_stutter.lua 0.1: on the selected subtitles only (as in Aegisub)
    {
      id: 'linebreak', name: 'Automatische Zeilenumbrüche', selOnly: true, direct: true,
      desc: 'Bricht die ausgewählten Untertitel neu um (Breite gemessen mit Schrift und Auflösung der Stilvorlage). Ein Untertitel, der in eine Zeile passt, wird einzeilig.',
      run(subs, only) {
        const m = lineMeasure();
        return linesMacro(subs, only, s => C.autobreakLines(s.html, m.measure, m.resX));
      },
    },
    {
      id: 'shiftL', name: 'Umbruch nach links', selOnly: true, direct: true,
      desc: 'Das letzte Wort der ersten Zeile rückt in die zweite.',
      run: (subs, only) => linesMacro(subs, only, s => C.shiftBreakLines(s.html, -1)),
    },
    {
      id: 'shiftR', name: 'Umbruch nach rechts', selOnly: true, direct: true,
      desc: 'Das erste Wort der zweiten Zeile rückt in die erste.',
      run: (subs, only) => linesMacro(subs, only, s => C.shiftBreakLines(s.html, 1)),
    },
    {
      id: 'dashes', name: 'Dialogstriche', selOnly: true, direct: true,
      desc: '„- “ vor jede Zeile der ausgewählten Untertitel (mit Leerzeichen; „-Text“ wird zu „- Text“). Haben schon alle Zeilen einen, werden sie entfernt.',
      run: (subs, only) => linesMacro(subs, only, s => C.dashLines(s.html)),
    },
    {
      id: 'unbreak', name: 'Umbruch entfernen', selOnly: true, direct: true,
      desc: 'Macht die ausgewählten Untertitel einzeilig (Wörter mit einem Leerzeichen verbunden, Kursiv bleibt).',
      run: (subs, only) => linesMacro(subs, only, s => C.unbreakLines(s.html)),
    },
    {
      id: 'stutter', name: 'Stottern (S-Stottern)', selOnly: true, direct: true,
      desc: 'Verdoppelt den ersten Buchstaben mit Bindestrich („H-Hallo“), auch nach „- “ oder „„“.',
      run: (subs, only) => linesMacro(subs, only, s => C.stutterLines(s.html)),
    },
    {
      id: 'upper', name: 'Großbuchstaben (FO)', selOnly: true, direct: true,
      desc: 'Schreibt die ausgewählten FO-Untertitel (Schilder) in Großbuchstaben, nur den OOONA-Text: der Free text bleibt, wie er ist. Andere Untertitel auch.',
      // the free line keeps its letters (typesetting may need them) and still counts as up to date (fingerprint renewed)
      run(subs, only) {
        const out = [];
        for (const s of subs) {
          if (!s.forced || (only && !only.has(s.index))) continue;
          let lines, free;
          try { lines = C.upperLines(s.html); free = typoFreeChange(s.p, lines, () => null); } catch (e) { out.push({ index: s.index, before: s.plain, error: true }); continue; }
          if (lines || free) {
            out.push(Object.assign({ index: s.index, id: s.id, before: s.plain, lines,
              after: lines ? C.plainOf(s.html.map((h, k) => lines[k] ?? h)) : s.plain }, free));
          }
        }
        return out;
      },
    },
    {
      id: 'freeIn', name: 'OOONA-Text → Free text', selOnly: true,
      desc: 'Überträgt nur die Textänderungen aus OOONA in den Free text. Tags, \\h-Einrückungen und Leerzeilen bleiben, wo sie sind.',
      run: (subs, only) => freeMacro(subs, only, 'in'),
    },
    {
      id: 'freeOut', name: 'Free text → OOONA-Text', selOnly: true,
      desc: 'Schreibt den Text des Free texts in OOONA (Kursiv aus \\i1; \\h am Zeilenrand und Leerzeilen nicht).',
      run: (subs, only) => freeMacro(subs, only, 'out'),
    },
  ];
  // the two directions between a free line and OOONA's text; the fingerprint renewed (the grid shows it up to date)
  function freeMacro(subs, only, dir) {
    const key = assKeyOf(table().props.project);
    const out = [];
    if (!key) return out;
    for (const s of subs) {
      if (only && !only.has(s.index)) continue;
      const raw = String(val(val(s.p, 'fields'), key) || '');
      const col = raw ? C.splitAssColumn(raw) : null;
      if (!col || !isFreeMain(col.main)) continue;
      const html = arr(val(s.p, 'lines')).slice().sort((a, b) => (Number(val(a, 'index')) || 0) - (Number(val(b, 'index')) || 0))
        .map(l => String(val(l, 'text') || ''));
      if (dir === 'in') {
        const r = C.freeSync(col.main, C.ooonaTextOf(html));
        if (r.error) { out.push({ index: s.index, before: s.plain, error: true }); continue; }
        const fp = fingerprint(val(s.p, 'lines'));
        if (r.main == null && fp === col.fp) continue;
        out.push({ index: s.index, id: s.id, before: s.plain, col: C.joinAssColumn(Object.assign({}, col, { main: r.main == null ? col.main : r.main, fp })),
          colKey: key, freeBefore: col.main, freeAfter: r.main });
      } else {
        const rows = C.freeRowsHtml(col.main);
        if (!rows.length) continue;
        const same = rows.length === html.length && rows.every((r, k) => r === html[k]);
        const p2 = same ? s.p : setLineTexts(s.p, rows);
        const fp = fingerprint(val(p2, 'lines'));
        if (same && fp === col.fp) continue;
        out.push(Object.assign({ index: s.index, id: s.id, before: s.plain, col: C.joinAssColumn(Object.assign({}, col, { fp })), colKey: key },
          same ? {} : { lines: rows, after: C.plainOf(rows) }));
      }
    }
    return out;
  }
  // a macro that gives each selected subtitle new lines (the whole list; their number may change)
  function linesMacro(subs, only, fn) {
    const out = [];
    for (const s of subs) {
      if (only && !only.has(s.index)) continue;
      let lines;
      try { lines = fn(s); } catch (e) { out.push({ index: s.index, before: s.plain, error: true }); continue; }
      if (lines) out.push({ index: s.index, id: s.id, before: s.plain, lines, after: C.plainOf(lines) });
    }
    return out;
  }
  // the width of a text in the template's Default style (Aegisub's text_extents), and the script's width: the
  // line-break limits are taken from it (Aegisub: from the video's width; the font size is in PlayResX's space)
  let measureCache = null;
  function lineMeasure() {
    const core = gridCore();
    let tpl = '';
    try { tpl = core && typeof core.assTemplateText === 'function' ? String(core.assTemplateText() || '') : ''; } catch (e) { /* */ }
    if (measureCache && measureCache.tpl === tpl) return measureCache;
    const st = (tpl.match(/^Style:\s*Default,.*$/mi) || [])[0] ||
      'Style: Default,Arial Bold,23,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,2.5,0,2,20,20,20,1';
    const resX = Number((tpl.match(/^PlayResX:\s*(\d+)/mi) || [])[1]) || 640;
    const look = C.styleLook(st), ctx = document.createElement('canvas').getContext('2d');
    ctx.font = look.font;
    const measure = t => ctx.measureText(t).width * look.scaleX + look.spacing * [...t].length;
    return (measureCache = { tpl, measure, resX });
  }

  // Typographie on a subtitle's Free text (the grid's free line in the ASS column): { col, freeBefore, freeAfter } or
  // null. A free line that matched OOONA's text keeps matching it (the fingerprint of the corrected text); one already
  // out of date stays shown so
  function typoFreeChange(p, lines, fn = C.typoFree) {
    const key = assKeyOf(table().props.project);
    const raw = key ? String(val(val(p, 'fields'), key) || '') : '';
    if (!raw) return null;
    const col = C.splitAssColumn(raw);
    if (!isFreeMain(col.main)) return null;
    const main = fn(col.main);
    const oldFp = fingerprint(val(p, 'lines'));
    const newFp = lines ? fingerprint(val(withLines(p, lines), 'lines')) : oldFp;
    const fp = col.fp && col.fp === oldFp ? newFp : col.fp;
    if (main == null && fp === col.fp) return null;
    return { col: C.joinAssColumn(Object.assign({}, col, { main: main == null ? col.main : main, fp })), colKey: key,
      freeBefore: col.main, freeAfter: main == null ? null : main };
  }

  function compute(macro, onlySel) {
    const c = table();
    if (!c) return { error: 'Die Untertitelliste von OOONA wurde nicht gefunden (Tabellen-Panel ausgeblendet?).' };
    const fps = projectFps(c.props.project);
    const subs = arr(c.props.project.getIn(['subtitles', 'paragraphs'])).map(p => info(p, fps));
    return { changes: macro.run(subs, onlySel || macro.selOnly ? selected(c.props) : null, macro.option ? optionValue(macro) : undefined) };
  }

  // the changes as one OOONA action, on the project as it is now (by subtitle id)
  function apply(changes) {
    const c = table();
    if (!c) return 0;
    ensureWorkMode();
    const want = new Map(changes.filter(x => x.lines || x.col != null).map(x => [x.id, x]));
    const now = new Date().toISOString();
    let n = 0;
    const next = c.props.project.getIn(['subtitles', 'paragraphs']).map(p => {
      const x = want.get(String(val(p, 'id') || ''));
      if (!x) return p;
      n++;
      if (x.lines) p = setLineTexts(p, x.lines);
      if (x.col != null) {
        const fields = val(p, 'fields');
        p = fields ? p.set('fields', fields.set(x.colKey, x.col)) : p.set('fields', p.toMap().clear().set(x.colKey, x.col));
      }
      return p.set('lastUpdateTime', now);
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
#crx-makros .menu .row{display:flex;gap:4px;align-items:center}
#crx-makros .menu .row button{flex:1 1 auto;width:auto;text-align:center;white-space:nowrap}
#crx-makros .menu .row .rl{flex:0 0 74px;color:#aab;font-size:12px}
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
#crx-makros .keys{display:none;position:absolute;bottom:30px;left:0;width:560px;max-width:92vw;max-height:78vh;flex-direction:column;
  background:#23272bf2;border:1px solid #4a5056;border-radius:6px;box-shadow:0 4px 20px #000b;padding:6px 8px 8px}
#crx-makros .keys.on{display:flex}
#crx-makros .keys .hd{display:flex;align-items:center;gap:6px;margin-bottom:4px}
#crx-makros .keys .hd b{flex:1;color:#fff;font-weight:600}
#crx-makros .keys .hd button{padding:0 7px}
#crx-makros .keys .d{color:#9aa;font-size:12px;margin-bottom:6px}
#crx-makros .keys .tbl{overflow:auto;flex:1;border:1px solid #3a3f44;border-radius:4px}
#crx-makros .keys table{border-collapse:collapse;width:100%}
#crx-makros .keys td{border-bottom:1px solid #33383d;padding:3px 6px;vertical-align:middle}
#crx-makros .keys td.l{width:45%}
#crx-makros .keys tr.sec td{color:#778;font-size:11px;text-transform:uppercase;letter-spacing:.05em;padding-top:8px}
#crx-makros .keys .kc{display:inline-flex;align-items:center;gap:4px;margin:1px 4px 1px 0;padding:1px 6px;border:1px solid #555c63;
  border-radius:3px;background:#15181b;font-size:12px}
#crx-makros .keys .kc i{font-style:normal;color:#888;cursor:pointer}
#crx-makros .keys .kc i:hover{color:#ff8a80}
#crx-makros .keys .kc.oo{border-color:#e0a23e;color:#f3c27a}
#crx-makros .keys .kc.gr{border-color:#d9534f;color:#ff8a80}
#crx-makros .keys .ka{padding:0 7px;font-size:12px}
#crx-makros .keys .ka.wait{background:#13616b;border-color:#3ec1d3}
#crx-makros .keys .ka.taken{background:#5c1f1f;border-color:#d9534f}
#crx-makros .keys .ks{margin:0 0 6px;padding:3px 6px;background:#1b1e21;color:#e8e8e8;border:1px solid #555c63;border-radius:4px;font:inherit}
#crx-makros .keys tr.ref td{color:#9aa}
#crx-makros .keys tr.ref .kc{border-style:dashed}
#crx-makros .keys .none{color:#778;font-style:italic}
#crx-makros .keys .leg{color:#9aa;font-size:11px;margin-top:6px}
#crx-makros .keys .leg span{margin-right:12px}
#crx-makros .keys .leg .lo{color:#f3c27a}
#crx-makros .keys .leg .lg{color:#ff8a80}
#crx-makros .toast{position:absolute;bottom:34px;left:0;white-space:nowrap;background:#23272bf2;border:1px solid #4a5056;border-radius:5px;
  padding:4px 10px;color:#9d9;pointer-events:none;opacity:0;transition:opacity .2s}
#crx-makros .toast.on{opacity:1}
#crx-makros .toast.bad{color:#e0a23e}
#crx-makros .pov{display:none;position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(440px,92vw);
  background:#23272b;border:1px solid #4a5056;border-radius:6px;box-shadow:0 6px 30px #000c;padding:12px 14px}
#crx-makros .pov.on{display:block}
#crx-makros .pov h3{margin:0 0 4px;font-size:15px;color:#fff}
#crx-makros .pov .d{color:#9aa;font-size:12px;margin-bottom:8px}
#crx-makros .pov label{display:block;margin:3px 0}
#crx-makros .pov .bar{display:flex;gap:8px;justify-content:flex-end;margin-top:10px}
#crx-makros .pov .ok{background:#13616b;border-color:#3ec1d3}
#crx-makros .tw{display:none;position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(620px,94vw);max-height:86vh;overflow:auto;
  background:#23272b;border:1px solid #4a5056;border-radius:6px;box-shadow:0 6px 30px #000c;padding:12px 14px}
#crx-makros .tw.on{display:block}
#crx-makros .tw h3{margin:0 0 4px;font-size:15px;color:#fff}
#crx-makros .tw .d{color:#9aa;font-size:12px;margin:8px 0 4px}
#crx-makros .tw .r{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;margin:3px 0}
#crx-makros .tw .r span{display:inline-flex;gap:5px;align-items:center}
#crx-makros .tw input[type=number],#crx-makros .tw input[type=text],#crx-makros .tw select{background:#15181b;color:#e8e8e8;border:1px solid #4a5056;
  border-radius:3px;padding:2px 5px;font:inherit}
#crx-makros .tw input[type=number]{width:5.5em}
#crx-makros .tw input.hx{width:3em}
#crx-makros .tw input.tg{width:15em;font-family:Consolas,monospace}
#crx-makros .tw .prev{margin-top:8px;border:1px solid #3a3f44;border-radius:4px;padding:6px;max-height:9em;overflow:auto;font:12px Consolas,monospace;word-break:break-all}
#crx-makros .tw .prev .n{color:#9aa;font-family:"Segoe UI",sans-serif}
#crx-makros .tw .prev .new{color:#9d9;margin-bottom:4px}
#crx-makros .ass,#crx-xfree .hl{color:#e8e8e8}
#crx-makros .dlg .fl{color:#9aa;font-size:11px;margin-top:3px}
#crx-makros .dlg .ass{font:12px Consolas,monospace;word-break:break-all}
#crx-makros .ass .ab,#crx-xfree .ab{color:#ff6ec7}
#crx-makros .ass .at,#crx-xfree .at{color:#7fd7ff;font-weight:bold}
#crx-makros .ass .av,#crx-xfree .av{color:#b5e08c}
#crx-makros .ass .ax,#crx-xfree .ax{color:#d7c58a}
#crx-makros .ass .an,#crx-xfree .an{color:#8a949c;font-style:italic}
#crx-makros .ass .ae,#crx-xfree .ae{color:#8a949c}
#crx-makros .tw .prev .old{color:#e0a23e}
#crx-makros .tw .bar{display:flex;gap:8px;justify-content:flex-end;margin-top:10px}
#crx-makros .tw .hint{margin-top:6px;font-size:12px;color:#9aa}
#crx-makros .tw .hint.bad{color:#e0a23e}
#crx-makros .tw .ok{background:#13616b;border-color:#3ec1d3}
</style>
<div class="menu"></div><div class="toast"></div>
<div class="keys"><div class="hd"><b>Tastenkürzel</b><button class="rst" title="Alle Tasten auf den Standard zurücksetzen">Standard</button><button class="x" title="Schließen">✕</button></div>
<div class="d">+ klicken, dann die Taste drücken (Esc: abbrechen). Die Tasten wirken, solange eine Aufgabe offen ist; beim Schreiben im
Untertiteltext nur Tasten mit Strg oder Alt und F-Tasten. Strg+C / Strg+X wirken dort nur, wenn kein Text markiert ist,
Strg+V nur, wenn ASS-Zeilen in der Zwischenablage sind.</div>
<input class="ks" type="search" spellcheck="false" placeholder="Suchen: Funktion oder Taste (z. B. merge, Strg+M, Alt+6) – auch in OOONA und der Grid-Erweiterung">
<div class="tbl"></div>
<div class="leg"><span class="lo">■ ersetzt eine OOONA-Taste</span><span class="lg">■ auch in der Grid-Erweiterung belegt (beide reagieren)</span></div></div>
<div class="tw"><h3>Tagworks</h3>
<div class="d">Übergangsart und Dauer in ms (Start / Ende nur bei „custom“)</div>
<div class="r"><span>Art <select data-o="type"><option>in</option><option>out</option><option>custom</option></select></span>
<span>Dauer <input type="number" data-o="duration" step="1"></span>
<span class="cust">Start <input type="number" data-o="start" step="1"> Ende <input type="number" data-o="end" step="1"></span></div>
<div class="r"><label><input type="checkbox" data-o="letter"> Buchstabe für Buchstabe</label>
<span>Dauer je Buchstabe <input type="number" data-o="letterDur" step="1">
<label title="Aus der Dauer und der Zahl der Buchstaben jeder Zeile berechnet"><input type="checkbox" data-o="letterAuto"> automatisch</label></span></div>
<div class="d">Alpha (Von / Bis nur bei „custom“)</div>
<div class="r"><span>Alpha <select data-o="alpha"><option>FF-00</option><option>00-FF</option><option>custom</option><option>none</option></select></span>
<span class="acust">Von <input type="text" class="hx" data-o="alphaFrom"> Bis <input type="text" class="hx" data-o="alphaTo"></span></div>
<div class="d">Tags des Übergangs</div>
<div class="r"><span>Von <input type="text" class="tg" data-o="tagsFrom" placeholder="\\fscx120\\blur3"></span>
<span>Bis <input type="text" class="tg" data-o="tagsTo" placeholder="\\fscx100\\blur0"></span></div>
<div class="hint"></div><div class="prev"></div>
<div class="bar"><button class="cancel">Abbrechen</button><button class="ok">Transform</button></div></div>
<div class="pov"><h3>Einfügen und überschreiben</h3><div class="d"></div>
<label><input type="checkbox" data-f="text"> Text (mit Kursiv und Zeilen)</label>
<label><input type="checkbox" data-f="start"> Startzeit</label>
<label><input type="checkbox" data-f="end"> Endzeit</label>
<label><input type="checkbox" data-f="place"> Position, Spur und FO (Style)</label>
<label><input type="checkbox" data-f="speaker"> Sprecher</label>
<label><input type="checkbox" data-f="ass"> ASS-Spalte (Typeset-Tags, eigener Style)</label>
<div class="bar"><button class="cancel">Abbrechen</button><button class="ok">Überschreiben (1× Undo)</button></div></div>
<button class="main" title="Aegisub-Makros (OOONA CR-Makros)">Makros</button><button class="upd"></button>
<div class="dlg"><h3></h3><div class="d"></div><div class="opt"></div><div class="list"></div>
<div class="bar"><span class="msg"></span><button class="cancel">Abbrechen</button><button class="ok">Anwenden (1× Undo)</button></div></div>
<div class="sty"><div class="hd"><b>Set Styles</b><button class="x" title="Schließen">✕</button></div>
<div class="tg"></div><div class="grid"></div><div class="res"></div></div>
<div class="chk"><div class="hd"><b>Lange einzeilige Zeilen</b><button class="x" title="Schließen">✕</button></div>
<div class="set"><label>ab <input type="number" class="lim" min="1" max="200" step="1"> Zeichen</label>
<label><input type="checkbox" class="spc"> Leerzeichen mitzählen</label>
<label><input type="checkbox" class="sgn"> FO (Schilder, Credits …) auslassen</label></div>
<div class="nav"><span class="cnt"></span><button class="prev" title="Voriger Fund">▲</button><button class="next" title="Nächster Fund">▼</button>
<button class="all" title="Alle Funde in OOONA auswählen">Alle auswählen</button></div><div class="rows"></div></div>`;
  const menu = ui.querySelector('.menu'), dlg = ui.querySelector('.dlg');
  const mBtn = id => { const m = MACROS.find(x => x.id === id); return `<button data-m="${m.id}" title="${h(m.desc)}">${h(m.name)}…</button>`; };
  const mDlg = (id, label) => { const m = MACROS.find(x => x.id === id); return `<button data-m="${m.id}" title="${h(m.name)}: ${h(m.desc)}">${label}</button>`; };
  const mRun = (id, label) => { const m = MACROS.find(x => x.id === id); return `<button data-run="${m.id}" title="${h(m.name)}: ${h(m.desc)}">${label}</button>`; };
  const aRun = (id, label, title) => `<button data-a="${id}" title="${h(title)}">${label}</button>`;
  menu.innerHTML = '<div class="sec">Text</div>' + mBtn('typo') + mBtn('ellipsis') + mBtn('stutter') +
    '<div class="row">' + mRun('dashes', 'Dialogstriche „- “ an / aus') + '</div>' +
    '<div class="row"><span class="rl">Free text</span>' + mDlg('freeIn', 'OOONA → Free text…') + mDlg('freeOut', 'Free text → OOONA…') + '</div>' +
    `<label><input type="checkbox" class="only"${prefs.onlySel ? ' checked' : ''}> Typographie / Ellipse nur auf ausgewählte</label>` +
    '<div class="sec">Zeilenumbruch (ausgewählte)</div>' +
    '<div class="row">' + mBtn('linebreak').replace('Automatische Zeilenumbrüche…', 'Automatisch…') +
    mRun('shiftL', '← Wort') + mRun('shiftR', 'Wort →') + mRun('unbreak', 'Entfernen') + '</div>' +
    '<div class="sec">Zeilen und Timing</div>' +
    '<div class="row">' + aRun('line:dup', 'Duplizieren', 'Die ausgewählten Untertitel mit denselben Zeiten noch einmal einfügen') +
    aRun('line:merge', 'Zusammenführen', 'Die ausgewählten Untertitel zu einem: vom ersten Start bis zum letzten Ende, die Zeilen untereinander') + '</div>' +
    '<div class="row">' + aRun('line:atVideo', 'Am Videobild auswählen', 'Den Untertitel auswählen, der am Videobild läuft (die übrige Auswahl wird aufgehoben)') + '</div>' +
    '<div class="row"><span class="rl">1 Bild</span>' + aRun('shift:selBack', '◀ früher', 'Die ausgewählten Untertitel 1 Bild früher') +
    aRun('shift:selFwd', 'später ▶', 'Die ausgewählten Untertitel 1 Bild später') + '</div>' +
    '<div class="row"><span class="rl">ab Auswahl</span>' + aRun('shift:restBack', '◀ früher', 'Die ausgewählten und alle folgenden Untertitel 1 Bild früher') +
    aRun('shift:restFwd', 'später ▶', 'Die ausgewählten und alle folgenden Untertitel 1 Bild später') + '</div>' +
    '<div class="sec">Typeset</div>' +
    '<div class="row"><span class="rl">Verlauf</span>' + aRun('type:gradient', 'Setzen', 'Verlauf pro Zeichen: Farbe, Drehung, Größe … gleiten Buchstabe für Buchstabe von einem Tag-Block des Free text zum nächsten') +
    aRun('type:ungradient', 'Entfernen', 'Den Verlauf wieder herausnehmen; die eigenen Tags bleiben') + '</div>' +
    '<div class="row">' + aRun('type:persp', 'Perspektive im Video', 'Den Untertitel im Player auf ein Viereck ziehen (nur in der ASS-Ansicht der Grid-Erweiterung)') + '</div>' +
    '<button data-tw="1" title="\\t-Übergänge (Einblenden, Ausblenden, Buchstabe für Buchstabe); das Ergebnis kommt als Free text in die ASS-Spalte">Tagworks…</button>' +
    '<div class="sec">Fenster</div>' +
    '<button data-s="1" title="Den ausgewählten Untertiteln einen Style der CR-DE-Vorlage geben (Farbe, Position, Kursiv)">Set Styles…</button>' +
    '<button data-p="long" title="Einzeilige Untertitel mit vielen Zeichen auflisten (ändert das Projekt nicht)">Lange einzeilige Zeilen</button>' +
    '<div class="sec">Einstellungen</div>' +
    '<button data-keys="1" title="Makros, Styles und Kopieren / Einfügen auf eigene Tasten legen">Tastenkürzel…</button>' +
    `<label title="Das Tag-Feld der Grid-Erweiterung (Typeset) mehrzeilig und farbig: lange Zeilen umbrechen, bis zu einer Höhe mit Scrollbalken"><input type="checkbox" class="xfree"${prefs.extFree !== false ? ' checked' : ''}> Erweiterter Free text</label>`;
  const only = menu.querySelector('.only');
  menu.querySelector('.xfree').addEventListener('change', e => { prefs.extFree = e.target.checked; savePrefs(); xfSync(true); });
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
    pending = r.changes ? r.changes.filter(x => x.lines || x.col != null) : null;
    const bad = r.changes ? r.changes.filter(x => x.error) : [];
    if (r.error) { list.innerHTML = ''; msg.textContent = r.error; ok.disabled = true; }
    else {
      list.innerHTML = '<table>' + r.changes.map(x => `<tr data-i="${x.index}"><td class="n">${x.index}</td><td>` +
        (x.error ? '<span class="old">Übersprungen (Formatierung nicht lesbar): </span>' + show(x.before)
          : (x.lines ? `<div class="old">${show(x.before)}</div><div class="new">${show(x.after)}</div>` : '') +
            (x.freeAfter != null ? `<div class="fl">Free text</div><div class="old ass">${C.assHighlight(x.freeBefore)}</div><div class="new ass">${C.assHighlight(x.freeAfter)}</div>`
              : x.col != null ? '<div class="fl">Free text bleibt aktuell (Fingerabdruck erneuert)</div>' : '')) + '</td></tr>').join('') + '</table>';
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
    const br = e.target.closest('[data-run]');
    if (br) { ui.classList.remove('open'); runDirect(MACROS.find(m => m.id === br.dataset.run)); }
    const ba = e.target.closest('[data-a]');
    if (ba) { ui.classList.remove('open'); actionById.get(ba.dataset.a).run(); }
    if (e.target.closest('[data-p="long"]')) { ui.classList.remove('open'); openCheck(); }
    if (e.target.closest('[data-s]')) { ui.classList.remove('open'); openStyles(); }
    if (e.target.closest('[data-keys]')) { ui.classList.remove('open'); openKeys(); }
    if (e.target.closest('[data-tw]')) openTagworks();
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
      if (LONG.signs && s.forced) continue;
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
  // FO: on for a sign style (its font and place stay when it was FO), off for every other one, which makes the subtitle
  // dialogue again: that style's font and row (centred), track 1 (3: Overlap). \pos and other tags stay.
  const isFo = p => arr(val(p, 'tags')).map(String).includes('Forced');
  // `own`: { name, def }, the style's own one in the ASS column, or null
  function styleEdit(p, st, others, own) {
    let q = p;
    const wasFo = isFo(p);
    const lines0 = val(p, 'lines');
    let lines = lines0.map(l => {
      const t = String(val(l, 'text') || ''), it = C.lineItalic(t);
      if (it === null || it === st.italic) return l;
      return l.set('text', C.setLineItalic(t, st.italic));
    });
    const font = st.family === 'flashback' ? 2 : 1;
    lines = lines.map(l => (Number(val(l, 'font')) === font ? l : l.set('font', font)));
    const n = lines.size;
    // a sign's own place goes: FO taken off, or "Forced" (top centre)
    const place = wasFo || st.fo;
    if (place) lines = lines.map(l => (String(val(l, 'align') || 'Center') === 'Center' ? l : l.set('align', 'Center')));
    if (place || (C.isTop(String(val(p, 'vAlign') || 'Bottom'), Number(val(p, 'startLine')) || 0, n) !== st.top)) {
      const first = st.top ? 1 : C.SCREEN_LINES - n + 1;
      lines = lines.map((l, k) => (Number(val(l, 'index')) === first + k ? l : l.set('index', first + k)));
      if (val(p, 'vAlign') !== (st.top ? 'Top' : 'Bottom')) q = q.set('vAlign', st.top ? 'Top' : 'Bottom');
      if (Number(val(p, 'startLine')) !== first) q = q.set('startLine', first);
    }
    if (arr(lines).some((l, k) => l !== lines0.get(k))) q = q.set('lines', lines);
    const track = Number(val(p, 'track')) || 1;
    // CR: FO on track 2 only while a line of track 1 is on screen, else on track 1
    const want = st.family === 'overlap' ? 3 : st.fo ? (others(p) ? 2 : 1) : wasFo || track === 3 ? 1 : track;
    if (track !== want) q = q.set('track', want);
    if (wasFo !== st.fo) {
      const tags = val(p, 'tags') || lines0.clear();
      q = q.set('tags', st.fo ? tags.push('Forced') : tags.filter(t => String(t) !== 'Forced'));
    }
    const color = val(p, 'color') ? String(val(p, 'color')).toUpperCase() : null;
    if (color !== st.color) q = q.set('color', st.color);
    // Narrator, Forced: an own style in the grid's ASS column (Export ASS: Style Narrator, TypePlaceholder); another
    // style of the template takes it away again. Without the ASS column (the grid never used in the project): skipped.
    if (assKey) {
      const fields = val(q, 'fields'), raw = String(val(fields, assKey) || '');
      // a line placed by \pos stays where it is when its place in OOONA, which gives its \an, changes
      const anOf = x => C.zoneAn(String(val(x, 'vAlign') || 'Bottom'), Number(val(x, 'startLine')) || 0, n,
        String(val(arr(val(x, 'lines'))[0], 'align') || 'Center'), String(val(x, 'justification') || ''));
      const next = C.assSetStyle(anOf(p) === anOf(q) ? raw : C.assPinAn(raw, anOf(p)), own ? own.name : null, own && own.def, STYLE_NAMES, st.tags);
      if (next !== raw) q = fields ? q.set('fields', fields.set(assKey, next)) : q.set('fields', q.toMap().clear().set(assKey, next));
    }
    return q;
  }
  const forcedDef = () => { const core = gridCore(); return C.topDef(core ? core.assTemplateText() : ''); };
  const STYLE_NAMES = new Set(C.STYLES.map(s => s.name).concat(C.PLACEHOLDER.name));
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
    `${st.family === 'overlap' ? ', Spur 3' : ''}${st.fo ? ', FO, bei Überlappung mit Spur 1 auf Spur 2' : ', kein FO'}, Farbe ${st.color || 'weiß'}">` +
    `<span class="sw" style="background:${st.color || '#FFFFFF'}"></span><span class="nm">${h(st.name)}</span>` +
    `<span class="bd">${[st.italic && 'K', st.top && '↑', st.family === 'flashback' && 'F2', st.family === 'overlap' && 'S3', st.fo && 'FO'].filter(Boolean).join(' ')}</span></button>`).join('');
  // the subtitles it acts on: the selection (FO: how many of them are FO now)
  function styleTargets() {
    const c = table();
    if (!c) return null;
    const want = selected(c.props);
    const all = arr(c.props.project.getIn(['subtitles', 'paragraphs'])).filter(p => want.has(val(p, 'index'))).map(p => info(p, 24));
    return { subs: all, fo: all.filter(s => s.forced).length };
  }
  function updateStyles() {
    if (!sty.classList.contains('on')) return;
    const t = styleTargets();
    sty.querySelector('.tg').textContent = !t ? 'Die Untertitelliste von OOONA wurde nicht gefunden.'
      : `Für ${t.subs.length} ausgewählte${t.subs.length === 1 ? 'n' : ''} Untertitel` + (t.fo ? ` (davon ${t.fo} FO)` : '');
  }
  function openStyles() { styRes.textContent = ''; sty.classList.add('on'); updateStyles(); }
  setInterval(updateStyles, 500);
  sty.querySelector('.x').addEventListener('click', () => sty.classList.remove('on'));
  sty.querySelector('.grid').addEventListener('click', e => {
    const b = e.target.closest('[data-k]');
    if (!b) return;
    const r = applyStyle(C.STYLES[Number(b.dataset.k)]);
    styRes.textContent = r.msg;
    styRes.classList.toggle('bad', !!r.bad);
  });
  // a style on the selection (the panel's buttons and the shortcuts): { msg, bad }
  function applyStyle(st) {
    const t = styleTargets(), c = table();
    if (!t || !c || !t.subs.length) return { msg: 'Keine Untertitel ausgewählt.', bad: true };
    ensureWorkMode();
    const own = st.fo ? { name: C.PLACEHOLDER.name, def: forcedDef() } : st.own ? { name: st.name, def: st.own } : null;
    assKey = own ? ensureAssColumn(c) : assKeyOf(c.props.project);
    const want = new Set(t.subs.map(s => s.index)), now = new Date().toISOString();
    // is a line of track 1 on screen with p? (of the selected ones: those already put there)
    const talk = arr(c.props.project.getIn(['subtitles', 'paragraphs'])).filter(x => !want.has(val(x, 'index')) && (Number(val(x, 'track')) || 1) === 1);
    const others = p => talk.some(x => Number(val(x, 'start')) < Number(val(p, 'end')) - 1e-6 && Number(val(p, 'start')) < Number(val(x, 'end')) - 1e-6);
    let n = 0;
    const next = c.props.project.getIn(['subtitles', 'paragraphs']).map(p => {
      if (!want.has(val(p, 'index'))) return p;
      const q = styleEdit(p, st, others, own);
      if ((Number(val(q, 'track')) || 1) === 1) talk.push(q);
      if (q === p) return p;
      n++;
      return q.set('lastUpdateTime', now);
    });
    if (n) {
      const a = document.activeElement;
      if (a && a !== document.body && !ui.contains(a)) a.blur();   // OOONA's editor would write its old text back
      c.props.fire('ACTIONS/SET_PARAGRAPHS', {}, undefined, { paragraphs: next });
    }
    return { msg: (n ? `„${st.name}“ auf ${n} Untertitel gesetzt${t.fo && !st.fo ? `, bei ${t.fo} FO entfernt` : ''} (1× Undo).` : `Alle hatten schon „${st.name}“.`) +
      (own && !assKey ? ' Die ASS-Spalte ließ sich nicht anlegen: der eigene Style fehlt im Export.' : ''), bad: !!(own && !assKey) };
  }


  // ---------- toast: a short message next to the button (shortcuts have no panel to answer in) ----------
  const toastEl = ui.querySelector('.toast');
  let toastTimer = 0;
  function toast(msg, bad) {
    if (!ui.isConnected) return;
    toastEl.textContent = msg;
    toastEl.classList.toggle('bad', !!bad);
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('on'), bad ? 4000 : 2500);
  }

  // ---------- copy / cut / paste of subtitles, as Aegisub's (ASS lines in the clipboard) ----------
  // Through the grid extension's own Export ASS / Import ASS (window.__crGrid.core): the lines carry its styles, and a
  // copy pasted back in OOONA comes back exactly (the "ooona;src" lines, kept here, not in the clipboard).
  const CLIP = 'crMakros.clip';
  const gridCore = () => { const g = window.__crGrid; return g && g.core && typeof g.core.buildAss === 'function' ? g.core : null; };
  const NO_GRID = 'Kopieren / Einfügen braucht die Grid-Erweiterung (ihren ASS-Export und -Import).';
  function selectedParas(c) {
    const want = selected(c.props);
    return arr(c.props.project.getIn(['subtitles', 'paragraphs'])).filter(p => want.has(val(p, 'index')));
  }
  async function writeClipboard(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* no focus: the old way */ }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }
  // the selected subtitles as ASS: { clean (the clipboard: what Aegisub takes, notes and remarks included), full (with the src lines), n }
  function copyText(c) {
    const core = gridCore();
    if (!core) return { error: NO_GRID };
    const paras = selectedParas(c);
    if (!paras.length) return { error: 'Keine Untertitel ausgewählt.' };
    const project = c.props.project;
    const part = project.setIn(['subtitles', 'paragraphs'], project.getIn(['subtitles', 'paragraphs']).clear().push(...paras));
    const tpl = core.assTemplateText();
    const full = core.buildAss(part, tpl, null, { src: core.srcCached(part), fromVideo: true }).text;
    // with the {notes} of the annotations and the "Remarks: …" comment lines, without the grid's own marks
    const clean = C.clipLines(core.buildAss(part, tpl, null, { fromVideo: true }).text).join('\r\n');
    return { clean, full, n: paras.length };
  }
  async function copyLines(cut) {
    const c = table();
    if (!c) return toast('Die Untertitelliste von OOONA wurde nicht gefunden.', true);
    let r;
    try { r = copyText(c); } catch (e) { console.warn('[cr-makros] copy', e); r = { error: 'Kopieren fehlgeschlagen: ' + (e.message || e) }; }
    if (r.error) return toast(r.error, true);
    try { localStorage.setItem(CLIP, JSON.stringify({ clean: C.normText(r.clean), full: r.full, at: Date.now() })); } catch (e) { /* too big */ }
    if (!(await writeClipboard(r.clean + '\r\n'))) return toast('Die Zwischenablage ließ sich nicht beschreiben.', true);
    if (cut) {
      ensureWorkMode();
      const a = document.activeElement;
      if (a && a !== document.body && !ui.contains(a)) a.blur();
      table().props.fire('ACTIONS/DELETE_PARAGRAPH', null);
    }
    toast(`${r.n} Untertitel ${cut ? 'ausgeschnitten' : 'kopiert'}.`);
  }
  // the ASS to import for a clipboard text: the exact copy when it is the last one made here, else the text itself
  function pasteSource(text) {
    const core = gridCore();
    if (!core) return { error: NO_GRID };
    if (!C.isAssText(text)) return { error: 'In der Zwischenablage sind keine ASS-Zeilen (Dialogue: …).' };
    let kept = null;
    try { kept = JSON.parse(localStorage.getItem(CLIP)); } catch (e) { kept = null; }
    let doc = kept && kept.clean === C.normText(text) ? kept.full : C.assDoc(text, core.assTemplateText());
    // the template's own styles (Narrator, TypePlaceholder) defined, else Import ASS reads such a line as Default
    for (const st of C.STYLES.filter(x => x.own).concat(C.PLACEHOLDER)) {
      if (new RegExp('^Style:\\s*' + st.name + '\\s*,', 'mi').test(doc)) continue;
      const at = [...doc.matchAll(/^Style:.*$/gm)].pop();
      if (at) doc = doc.slice(0, at.index + at[0].length) + '\nStyle: ' + st.name + ',' + st.own + doc.slice(at.index + at[0].length);
    }
    const fps = core.state && core.state.rules && core.state.rules.fps;
    if (!fps) return { error: 'Die Bildrate des Projekts ist (noch) nicht bekannt.' };
    const plan = core.impPlan(doc, fps, false);
    if (!plan.items.length) return { error: 'Keine Zeilen zum Einfügen.' };
    for (const it of plan.items) { trimItemLines(it.o); ownStyle(it); }
    return { core, plan, fps };
  }
  // the \h of an ASS line's layout (padding at the start or end of a row) is not OOONA's text: taken off the ends of
  // its lines, rows of nothing else dropped (the free line keeps them). The fingerprint stays the same (it folds spaces).
  function trimItemLines(o) {
    if (!o || !Array.isArray(o.lines) || !o.lines.length) return;
    const lines = o.lines.map(l => Object.assign({}, l, { text: C.trimEdgeHtml(l.text) })).filter(l => l.text);
    if (!lines.length) return;
    if (lines.length !== o.lines.length) {
      const first = C.rowsFor(String(o.vAlign || 'Bottom'), Number(o.startLine) || 0, lines.length);
      o.startLine = first;
      lines.forEach((l, k) => { l.index = first + k; });
    }
    o.lines = lines;
  }
  // a line of a style of the template the grid's Import ASS has no place for (Narrator, TypePlaceholder): what Set
  // Styles gives it, its own style (as the copied file defines it, if it does) and tags in the ASS column, its colour,
  // FO for a sign (an exact copy made here has them already)
  function ownStyle(it) {
    const name = String((it.g && it.g.main && it.g.main.style) || '').trim().toLowerCase();
    if (!(it.g && it.g.srcOk) && name === C.PLACEHOLDER.name.toLowerCase()) return forcedStyle(it);
    const st = !(it.g && it.g.srcOk) && name && C.STYLES.find(x => x.own && x.name.toLowerCase() === name);
    if (!st) return;
    const def = C.splitAssColumn(it.column || '').styles.get(st.name) || st.own;
    it.column = C.assSetStyle(it.column || '', st.name, def, STYLE_NAMES, st.tags);
    it.o.color = st.color;
  }
  // a pasted TypePlaceholder line: "Forced" (FO, Font 1, top centre, white): the style's name kept in the ASS column, with
  // the look of Top. Its tags stay.
  function forcedStyle(it) {
    const o = it.o;
    // its own \an with a \pos: Import ASS left it to OOONA's place, which becomes top centre here
    const an = (String(it.g.main.text || '').match(/\\an(\d)/) || [])[1];
    it.column = C.assSetStyle(an && an !== '8' ? C.assPinAn(it.column || '', an) : it.column || '', C.PLACEHOLDER.name, forcedDef(), STYLE_NAMES, []);
    if (!it.forced) {
      it.forced = o.forced = true;
      o.tags = ['Forced'].concat(o.tags || []);
    }
    o.color = null;
    o.vAlign = 'Top';
    o.startLine = 1;
    o.lines = (o.lines || []).map((l, k) => Object.assign({}, l, { font: 1, align: 'Center', index: k + 1 }));
    it.toForced = true;
  }
  // their track: 2 when a line of track 1 (the project's or a pasted one) is on screen, else 1
  function forcedTracks(project, plan, fps) {
    if (!plan.items.some(it => it.toForced)) return;
    const shift = mediaShift(project, plan, fps), fr = s => Math.round((Number(s) || 0) * fps);
    const one = arr(project.getIn(['subtitles', 'paragraphs'])).filter(p => (Number(val(p, 'track')) || 1) === 1)
      .map(p => ({ s: fr(val(p, 'start')), e: fr(val(p, 'end')) }));
    const at = it => ({ s: it.sf + shift, e: it.ef + shift });
    for (const it of plan.items) if (!it.toForced && (it.o.track ? Number(it.o.track) === 1 : !it.forced)) one.push(at(it));
    for (const it of plan.items) {
      if (!it.toForced) continue;
      const a = at(it);
      it.o.track = one.some(x => x.s < a.e && a.s < x.e) ? 2 : 1;
      if (it.o.track === 1) one.push(a);
    }
  }
  // Import ASS adds the media start to the times of a file that counts from the video (fromVideo): as it does
  function mediaShift(project, plan, fps) {
    const ms = Number(project.getIn(['settings', 'mediaStartTimecode'])) || 0;
    const startFrames = ms > 0 ? Math.round(ms * fps) : 0;
    return startFrames && (plan.fromVideo || plan.items.some(it => it.sf < startFrames)) ? startFrames : 0;
  }
  // the frame the video shows, in OOONA's time (its start timecode added, as the grid does)
  function videoFrameNow(fps) {
    const v = document.querySelector('.video-js video') || document.querySelector('video');
    if (!v) return null;
    const tc = Number(window.startTC);
    return Math.floor((v.currentTime + (Number.isFinite(tc) ? tc : 0)) * fps + 0.01);
  }
  // Aegisub's Paste (the copied times) or, mode 'video', with the first line on the frame the video shows. One Undo;
  // the pasted subtitles are selected.
  function pasteLines(text, mode) {
    const c = table();
    if (!c) return toast('Die Untertitelliste von OOONA wurde nicht gefunden.', true);
    const src = pasteSource(text);
    if (src.error) return toast(src.error, true);
    const { core, plan, fps } = src;
    if (mode === 'video') {
      const f = videoFrameNow(fps);
      if (f === null) return toast('Kein Video gefunden.', true);
      const first = Math.min(...plan.items.map(it => it.sf));
      plan.items = C.shiftItems(plan.items, f - mediaShift(c.props.project, plan, fps) - first, fps, core.assRebase);
    }
    applyPlan(c, src, mode);
  }
  // the plan of the grid's Import ASS added to the project; the new subtitles selected. One Undo.
  function applyPlan(c, src, mode) {
    const { core, plan, fps } = src;
    ensureWorkMode();
    forcedTracks(c.props.project, plan, fps);
    const before = new Set(arr(c.props.project.getIn(['subtitles', 'paragraphs'])).map(p => String(val(p, 'id'))));
    let res;
    try { res = core.impApply(plan, 'add', 'all'); } catch (e) { console.warn('[cr-makros] paste', e); res = { error: e.message || String(e) }; }
    if (!res || res.error) return toast((mode === 'dup' ? 'Duplizieren' : 'Einfügen') + ' fehlgeschlagen: ' + ((res && res.error) || '?'), true);
    const over = res.overlaps && res.overlaps.length;
    if (mode === 'dup') toast(`${res.count} Untertitel dupliziert, gleiche Zeiten (1× Undo).`);
    else {
      toast(`${res.count} Untertitel eingefügt${mode === 'video' ? ' (am Videobild)' : ''} (1× Undo).` +
        (over ? ' Achtung: Überschneidungen auf Spur 1.' : ''), !!over);
    }
    // the new ones selected, as Aegisub does
    setTimeout(() => {
      const t = table();
      if (!t) return;
      const fresh = arr(t.props.project.getIn(['subtitles', 'paragraphs'])).filter(p => !before.has(String(val(p, 'id')))).map(p => val(p, 'index'));
      if (!fresh.length) return;
      select(fresh[0]);
      if (fresh.length > 1 && typeof table().props.addParagraphToSelection === 'function') {
        for (const i of fresh) table().props.addParagraphToSelection(i, true, false, fresh[0]);
      }
    }, 50);
  }

  // Aegisub's Paste Over: the copied lines' fields chosen in a dialog, written onto the subtitles from the first
  // selected one down (one copied line each, in the list's order). One Undo.
  const pov = ui.querySelector('.pov');
  let povPending = null;
  const POV_DEFAULT = { text: true, start: false, end: false, place: false, speaker: false, ass: false };
  function pasteOver(text) {
    const c = table();
    if (!c) return toast('Die Untertitelliste von OOONA wurde nicht gefunden.', true);
    const src = pasteSource(text);
    if (src.error) return toast(src.error, true);
    const list = c.props.project.getIn(['subtitles', 'paragraphs']);
    const sel = [...selected(c.props)].sort((a, b) => a - b);
    const from = list.findIndex(p => val(p, 'index') === sel[0]);
    if (from < 0) return toast('Keine Untertitel ausgewählt.', true);
    const total = src.plan.items.length, n = Math.min(total, list.size - from);
    povPending = Object.assign(src, { from, n });
    const last = val(list.get(from + n - 1), 'index');
    pov.querySelector('.d').textContent = `${total} kopierte Zeile${total === 1 ? '' : 'n'} → Untertitel ${sel[0]}${n > 1 ? '–' + last : ''}` +
      (n < total ? ` (${total - n} passen nicht mehr hin)` : '') + '.';
    const want = Object.assign({}, POV_DEFAULT, prefs.pasteOver);
    pov.querySelectorAll('[data-f]').forEach(b => { b.checked = !!want[b.dataset.f]; });
    pov.classList.add('on');
    pov.querySelector('.ok').focus();
  }
  // a paragraph's lines from Import ASS's plain lines ({ text, font, index, align }), on its own line record
  function linesFrom(p, src) {
    const lines0 = val(p, 'lines'), tpl = lines0.first();
    const t = document.createElement('template');
    return lines0.clear().push(...src.map(l => {
      t.innerHTML = String(l.text || '');
      const plain = t.content.textContent;
      return tpl.merge({ index: Number(l.index) || 1, text: String(l.text || ''), align: l.align || 'Center', font: Number(l.font) || 1,
        textLength: [...plain].length, textLengthNoSpaces: [...plain].filter(ch => !/\s/.test(ch)).length,
        wordCount: plain.trim() ? plain.trim().split(/\s+/).length : 0 });
    }));
  }
  // one paragraph with the chosen fields of a copied line (it: Import ASS's item, times already in OOONA's)
  function overwrite(p, it, want, key) {
    const o = it.o;
    if (want.text) p = p.set('lines', linesFrom(p, o.lines));
    if (want.start) p = p.set('start', o.start);
    if (want.end) p = p.set('end', o.end);
    if (want.start || want.end) p = p.set('duration', Math.round((Number(val(p, 'end')) - Number(val(p, 'start'))) * 1e6) / 1e6);
    if (want.place) {
      p = p.set('vAlign', o.vAlign || 'Bottom').set('startLine', o.startLine).set('track', o.track || 1);
      if (o.justification) p = p.set('justification', o.justification);
      const tags = val(p, 'tags'), have = arr(tags).map(String);
      const forced = (o.tags || []).map(String).includes('Forced');
      if (forced !== have.includes('Forced') && tags && typeof tags.clear === 'function') {
        p = p.set('tags', tags.clear().push(...(forced ? have.concat('Forced') : have.filter(x => x !== 'Forced'))));
      }
    }
    // the rows follow the position and the number of lines
    const lines = val(p, 'lines');
    const first = C.rowsFor(String(val(p, 'vAlign') || 'Bottom'), Number(val(p, 'startLine')) || 0, lines.size);
    if (Number(val(p, 'startLine')) !== first) p = p.set('startLine', first);
    p = p.set('lines', lines.map((l, i) => (Number(val(l, 'index')) === first + i ? l : l.set('index', first + i))));
    if (want.speaker || (want.ass && key)) {
      let fields = val(p, 'fields');
      const put = (f, v) => {
        if (!fields) { if (!v) return; fields = p.toMap().clear(); }
        fields = v ? fields.set(f, v) : fields.delete(f);
      };
      if (want.speaker) put('speaker', (o.fields && o.fields.speaker) || null);
      if (want.ass && key) put(key, it.column || null);
      p = p.set('fields', fields && fields.size ? fields : null);
    }
    return p;
  }
  function runPasteOver() {
    const job = povPending;
    if (!job) return;
    const want = {};
    pov.querySelectorAll('[data-f]').forEach(b => { want[b.dataset.f] = b.checked; });
    prefs.pasteOver = want;
    savePrefs();
    pov.classList.remove('on');
    povPending = null;
    if (!Object.values(want).some(Boolean)) return toast('Nichts ausgewählt: nichts geändert.', true);
    const c = table();
    if (!c) return;
    const { core, plan, fps, from, n } = job;
    const items = C.shiftItems(plan.items, mediaShift(c.props.project, plan, fps), fps, core.assRebase);
    const key = want.ass ? ensureAssColumn(c) : null;
    const now = new Date().toISOString();
    ensureWorkMode();
    let list = table().props.project.getIn(['subtitles', 'paragraphs']);
    for (let k = 0; k < n; k++) list = list.set(from + k, overwrite(list.get(from + k), items[k], want, key).set('lastUpdateTime', now));
    const a = document.activeElement;
    if (a && a !== document.body && !ui.contains(a)) a.blur();
    table().props.fire('ACTIONS/SET_PARAGRAPHS', {}, undefined, { paragraphs: list });
    toast(`${n} Untertitel überschrieben (1× Undo).` + (want.ass && !key ? ' Die ASS-Spalte fehlt: ohne sie.' : ''), !!(want.ass && !key));
  }
  pov.querySelector('.cancel').addEventListener('click', () => { pov.classList.remove('on'); povPending = null; });
  pov.querySelector('.ok').addEventListener('click', runPasteOver);
  pov.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape') { pov.classList.remove('on'); povPending = null; }
    else if (e.key === 'Enter') { e.preventDefault(); runPasteOver(); }
  });


  // ---------- Tagworks: its result as the grid's "Free text" (the whole ASS line in the ASS column) ----------
  // The line it starts from: the free line the subtitle has, else the grid's own start of one (Free text button):
  // the column's leading tags and OOONA's text as Export ASS writes it. The free line gets the fingerprint of OOONA's
  // text (the grid shows it out of date when OOONA's text changes later). OOONA's text, the DFXP and the checks stay.
  const tw = ui.querySelector('.tw');
  const TW_DEFAULT = { type: 'in', duration: 0, start: 0, end: 0, letter: true, letterDur: 0, letterAuto: true, alpha: 'FF-00', alphaFrom: '00',
    alphaTo: '00', tagsFrom: '', tagsTo: '' };
  // FNV-1a of OOONA's plain text, as the grid's ooonaFingerprint
  function fingerprint(lines) {
    const t = document.createElement('template');
    const text = arr(lines).slice().sort((a, b) => (Number(val(a, 'index')) || 0) - (Number(val(b, 'index')) || 0))
      .map(l => { t.innerHTML = String(val(l, 'text') || '').replace(/<br\s*\/?>/gi, ' '); return t.content.textContent; })
      .join(' ').replace(/\s+/g, ' ').trim();
    let x = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) { x ^= text.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0; }
    return x.toString(16).padStart(8, '0');
  }
  const isFreeMain = s => !!s && !/^(\{[^{}]*\}\s*)+$/.test(s) && !(s[0] === '\\' && !/[{}]/.test(s));
  // the selected subtitles with the line each starts from: [{ p, index, ms, from, free, col }]
  function twTargets() {
    const core = gridCore();
    if (!core) return { error: 'Tagworks braucht die Grid-Erweiterung (ihre ASS-Spalte und ihren ASS-Export).' };
    const c = table();
    if (!c) return { error: 'Die Untertitelliste von OOONA wurde nicht gefunden.' };
    const paras = selectedParas(c);
    if (!paras.length) return { error: 'Keine Untertitel ausgewählt.' };
    const project = c.props.project, key = assKeyOf(project);
    const part = project.setIn(['subtitles', 'paragraphs'], project.getIn(['subtitles', 'paragraphs']).clear().push(...paras));
    const built = core.buildAss(part, core.assTemplateText(), null, {});
    return { list: paras.map(p => {
      const index = val(p, 'index'), col = C.splitAssColumn(key ? String(val(val(p, 'fields'), key) || '') : '');
      const free = isFreeMain(col.main);
      let lead = free ? '' : String(col.main || '');
      if (lead && lead[0] === '\\') lead = '{' + lead + '}';
      const inf = built.info && built.info.get(index);
      const from = free ? col.main : lead + ((inf && inf.body) || '');
      const ms = Math.round(((Number(val(p, 'end')) || 0) - (Number(val(p, 'start')) || 0)) * 1000);
      return { p, index, ms, from, free, col };
    }) };
  }
  function twRead() {
    const o = {};
    tw.querySelectorAll('[data-o]').forEach(el => {
      const k = el.dataset.o;
      o[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Math.round(Number(el.value) || 0) : el.value.trim();
    });
    return o;
  }
  // letter by letter: how far apart the letters start, against the length of a frame (a step under one frame shows
  // several letters at once; no length per letter: each one appears at once, without a fade)
  const frameMs = () => { const core = gridCore(); return 1000 / ((core && core.state && core.state.rules && core.state.rules.fps) || 24000 / 1001); };
  // the settings for one subtitle: with "automatisch", its own length per letter (from its number of letters)
  function twFor(o, t) {
    if (!o.letter || !o.letterAuto || !t || !t.from) return o;
    const span = o.type === 'custom' ? o.end - o.start : o.duration;
    return Object.assign({}, o, { letterDur: C.twAutoLetterDur(span, C.twLetters(t.from), frameMs()) });
  }
  function twHint(o, t) {
    const el = tw.querySelector('.hint');
    el.textContent = '';
    el.classList.remove('bad');
    const inp = tw.querySelector('[data-o="letterDur"]');
    inp.disabled = !!o.letterAuto;
    if (!o.letter || !t) return;
    o = twFor(o, t);
    if (o.letterAuto) inp.value = o.letterDur;
    const letters = C.twLetters(t.from), frame = frameMs();
    const span = o.type === 'custom' ? o.end - o.start : o.duration;
    const step = letters > 1 ? (span - o.letterDur) / (letters - 1) : 0;
    const msgs = [`#${t.index}: ${letters} Buchstaben, alle ${Math.round(step)} ms einer, je ${o.letterDur} ms Überblendung (ein Bild = ${Math.round(frame)} ms)`];
    if (o.letterAuto) msgs.push('jede Zeile bekommt ihren eigenen Wert');
    let bad = false;
    if (letters > 1 && step < frame) {
      bad = true;
      msgs.push(`also ${Math.round(frame / Math.max(step, 0.001))} pro Bild: sie erscheinen fast gleichzeitig. Für einen pro Bild: Dauer ≥ ${Math.ceil(frame * letters)} ms`);
    }
    if (o.letterDur <= 0) { bad = true; msgs.push('Dauer je Buchstabe 0: jeder Buchstabe erscheint ohne Überblendung'); }
    if (span < o.letterDur) { bad = true; msgs.push('die Dauer ist kürzer als die Dauer je Buchstabe'); }
    el.textContent = msgs.join(' · ');
    el.classList.toggle('bad', bad);
  }
  function twPreview() {
    const o = twRead(), r = twTargets(), box = tw.querySelector('.prev'), ok = tw.querySelector('.ok');
    tw.querySelector('.cust').style.opacity = o.type === 'custom' ? 1 : .45;
    tw.querySelector('.acust').style.opacity = o.alpha === 'custom' ? 1 : .45;
    if (r.error) { box.innerHTML = `<div class="old">${h(r.error)}</div>`; ok.disabled = true; return; }
    const n = r.list.filter(t => t.from).length;
    twHint(o, r.list.find(t => t.from));
    box.innerHTML = r.list.slice(0, 3).map(t => `<div class="n">#${t.index} (${t.ms} ms)${t.free ? ' – Free text' : ''}</div>` +
      (t.from ? `<div class="new ass">${C.assHighlight(C.tagworks(t.from, t.ms, twFor(o, t)))}</div>` : '<div class="old">ohne Text: übersprungen</div>')).join('') +
      (r.list.length > 3 ? `<div class="n">… und ${r.list.length - 3} weitere</div>` : '');
    ok.disabled = !n;
    ok.textContent = `Transform (${n} Untertitel, 1× Undo)`;
  }
  function openTagworks() {
    ui.classList.remove('open');
    const o = Object.assign({}, TW_DEFAULT, prefs.tagworks);
    tw.querySelectorAll('[data-o]').forEach(el => {
      const v = o[el.dataset.o];
      if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
    });
    tw.classList.add('on');
    twPreview();
    tw.querySelector('[data-o="duration"]').focus();
  }
  function runTagworks() {
    const o = twRead();
    prefs.tagworks = o;
    savePrefs();
    const r = twTargets();
    if (r.error) return toast(r.error, true);
    const c = table();
    ensureWorkMode();
    const key = ensureAssColumn(c);
    if (!key) return toast('Die ASS-Spalte ließ sich nicht anlegen.', true);
    const want = new Map(r.list.filter(t => t.from).map(t => [t.index, t]));
    const now = new Date().toISOString();
    let n = 0;
    const next = table().props.project.getIn(['subtitles', 'paragraphs']).map(p => {
      const t = want.get(val(p, 'index'));
      if (!t) return p;
      const col = Object.assign({}, t.col, { main: C.tagworks(t.from, t.ms, twFor(o, t)), fp: t.free && t.col.fp ? t.col.fp : fingerprint(val(p, 'lines')) });
      const v = C.joinAssColumn(col), fields = val(p, 'fields');
      n++;
      return (fields ? p.set('fields', fields.set(key, v)) : p.set('fields', p.toMap().clear().set(key, v))).set('lastUpdateTime', now);
    });
    tw.classList.remove('on');
    if (!n) return toast('Nichts zu ändern.', true);
    const a = document.activeElement;
    if (a && a !== document.body && !ui.contains(a)) a.blur();
    table().props.fire('ACTIONS/SET_PARAGRAPHS', {}, undefined, { paragraphs: next });
    toast(`Tagworks auf ${n} Untertitel angewendet (Free text, 1× Undo).`);
  }
  tw.addEventListener('input', twPreview);
  tw.addEventListener('change', twPreview);
  tw.querySelector('.cancel').addEventListener('click', () => tw.classList.remove('on'));
  tw.querySelector('.ok').addEventListener('click', runTagworks);
  tw.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape') tw.classList.remove('on');
    else if (e.key === 'Enter' && e.target.tagName !== 'SELECT') { e.preventDefault(); if (!tw.querySelector('.ok').disabled) runTagworks(); }
  });

  // ---------- gradient by character: on the line of each selected subtitle (Free text in the ASS column) ----------
  const GRAD_STYLE = s => (s ? { c: s.c1, '3c': s.c3, '4c': s.c4, '2c': '&H0000FF&', alpha: '&H00&', '1a': '&H' + alphaOf(s.c1) + '&', '2a': '&H00&',
    '3a': '&H' + alphaOf(s.c3) + '&', '4a': '&H' + alphaOf(s.c4) + '&', fscx: s.scaleX || 100, fscy: 100, fax: 0, fay: 0, frx: 0, fry: 0, frz: 0, fs: s.size, fsp: s.spacing || 0,
    bord: s.bord, shad: s.shad, xbord: s.bord, ybord: s.bord, xshad: s.shad, yshad: s.shad, blur: 0, be: 0 } : null);
  const alphaOf = c => { const x = String(c || '').replace(/[&H]/gi, ''); return x.length > 6 ? x.slice(-8, -6).padStart(2, '0') : '00'; };
  function runGradient(remove) {
    const r = twTargets();
    if (r.error) return toast(r.error.replace('Tagworks', 'Der Verlauf'), true);
    const core = gridCore(), c0 = table(), project = c0.props.project, key = assKeyOf(project);
    const part = project.setIn(['subtitles', 'paragraphs'], project.getIn(['subtitles', 'paragraphs']).clear().push(...r.list.map(t => t.p)));
    const built = core.buildAss(part, core.assTemplateText(), null, {});
    const want = new Map(), why = [];
    for (const t of r.list) {
      if (!t.from) continue;
      if (remove) {
        const line = C.ungradient(t.from);
        if (t.free && line !== t.from) want.set(t.index, { t, line }); else why.push('kein Verlauf vorhanden');
        continue;
      }
      const inf = built.info && built.info.get(t.index), styles = built.styleMap;
      const g = C.gradientChars(t.from, GRAD_STYLE((inf && styles.get(inf.styleName)) || {}), n => GRAD_STYLE(styles.get(n)));
      if (g.error) why.push(g.error); else if (g.text !== t.from) want.set(t.index, { t, line: g.text }); else why.push('der Verlauf ist schon da');
    }
    if (!want.size) return toast((remove ? 'Nichts zu entfernen' : 'Kein Verlauf gesetzt') + (why.length ? `: ${why[0]}.` : '.') +
      (!remove && why[0] === 'nur ein Tag-Block' ? ' Die Zeile braucht einen Start- und einen Zielwert, z. B. {\\c&HFF0000&}Tex{\\c&H0000FF&}t (im Free text).' : ''), true);
    ensureWorkMode();
    const now = new Date().toISOString();
    const next = table().props.project.getIn(['subtitles', 'paragraphs']).map(p => {
      const w = want.get(val(p, 'index'));
      if (!w) return p;
      const col = Object.assign({}, w.t.col, { main: w.line, fp: w.t.free && w.t.col.fp ? w.t.col.fp : fingerprint(val(p, 'lines')) });
      return p.set('fields', val(p, 'fields').set(key, C.joinAssColumn(col))).set('lastUpdateTime', now);
    });
    const a = document.activeElement;
    if (a && a !== document.body && !ui.contains(a)) a.blur();
    table().props.fire('ACTIONS/SET_PARAGRAPHS', {}, undefined, { paragraphs: next });
    toast(`Verlauf ${remove ? 'von' : 'auf'} ${want.size} Untertitel${want.size === 1 ? '' : 'n'} ${remove ? 'entfernt' : 'gesetzt'} (1× Undo).` +
      (why.length ? ` ${why.length} übersprungen: ${why[0]}.` : ''));
  }

  // ---------- perspective on the video (Aegisub's "Rotate and shear subtitles to make them fit a given quad") ----------
  // A tool of our own next to the grid's (its strip in the player, ASS mode). The line is the one in the grid's tag field
  // (the subtitle's own, or the extra line chosen there): a drag types into that field, so the grid draws the picture
  // while dragging and writes the line when the field is left (one Undo per drag).
  const PX = { on: false, index: null, line: null, q: null, t: null, outer: null, box: null, drag: null, error: '', note: '', key: '', btn: null, bar: null, svg: null, raf: 0, sent: 0, kept: new Map() };
  const PX_ICON = d => `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const PX_CSS = `#crx-pbar{position:absolute;left:36px;z-index:8;display:flex;gap:2px;align-items:center;padding:2px;background:rgba(20,24,27,.85);border:1px solid #3a3f44;border-radius:4px;
font:11px "Segoe UI",Tahoma,sans-serif;color:#e8c64a;max-width:calc(100% - 44px)}
#crx-pbar button{min-width:26px;height:26px;padding:0 5px;display:flex;align-items:center;justify-content:center;gap:4px;background:#2b3035;color:#d8d8d8;border:1px solid #4a5056;border-radius:3px;cursor:pointer;font:inherit;white-space:nowrap}
#crx-pbar button:hover{border-color:#3ec1d3}#crx-pbar button.on{background:#13616b;border-color:#3ec1d3;color:#fff}#crx-pbar button:disabled{opacity:.4;cursor:default}
#crx-pbar span{padding:0 4px;text-shadow:0 1px 2px #000}#crx-pbar span:empty{display:none}
#crx-psvg{position:absolute;z-index:6;overflow:visible;pointer-events:none}
#cr-ts-strip button.crx-on{background:#13616b!important;border-color:#3ec1d3!important;color:#fff!important}`;
  const PX_MODES = { nofax: ['Org: ohne Schrägung', '\\org so, dass keine Schrägung (\\fax) nötig ist: am genauesten, auch bei mehreren Zeilen. Geht das nicht, die Mitte'],
    center: ['Org: Mitte', '\\org in der Mitte des Vierecks'], keep: ['Org: behalten', '\\org bleibt, wo er ist'] };
  const pxPrefs = () => Object.assign({ outer: false, lock: false, grid: false, mode: 'nofax' }, prefs.persp);
  function pxDoc() {
    if (document.querySelector('#cr-ts-strip')) return document;
    const w = window.documentPictureInPicture && window.documentPictureInPicture.window;
    return w && !w.closed && w.document.querySelector('#cr-ts-strip') ? w.document : null;
  }
  const pxField = () => document.querySelector('#cr-quick .tsrow input.tstags');
  const pxReady = () => !!(document.body.classList.contains('cr-ts-on') && gridCore() && pxDoc() && pxField());
  const pxMeasure = (() => {
    const ctx = document.createElement('canvas').getContext('2d'), em = new Map();
    return (text, font, size, bold, italic) => {
      // (the browser knows the family, not "Arial Bold"; a font this PC lacks is drawn as Arial, as the grid does)
      const nm = String(font || 'Arial').replace(/"/g, '').match(/^(.+?)((?: (?:Bold|Italic))*)$/i);
      const css = `${italic || /italic/i.test(nm[2]) ? 'italic ' : ''}${bold || /bold/i.test(nm[2]) ? 'bold ' : ''}`, fam = `"${nm[1]}", Arial`, k = css + fam;
      ctx.font = `${css}100px ${fam}`;
      if (!em.has(k)) { const m = ctx.measureText('Hg'), r = (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) / 100; em.set(k, r > 0.5 && r < 3 ? r : 1); }
      return ctx.measureText(text).width / 100 * size / em.get(k);
    };
  })();
  // the picture in the player (letterboxed), in the page's pixels
  function pxPicture(doc) {
    const v = doc.querySelector('.video-js video') || doc.querySelector('video');
    const r = v && v.getBoundingClientRect();
    if (!r || !r.width || !r.height) return null;
    const ar = v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9;
    let w = r.width, hh = r.height;
    if (w / hh > ar) w = hh * ar; else hh = w / ar;
    return { v, x: r.left + (r.width - w) / 2, y: r.top + (r.height - hh) / 2, w, h: hh };
  }
  // the line in the field -> its tags and its quad (the one just dragged as long as the line is the one it gave)
  function pxRead(pic) {
    const c = table(), core = gridCore(), f = pxField();
    if (!c || !core || !f) return;
    const index = c.props.currentParagraphIndex, project = c.props.project, line = f.value.trim();
    const p = arr(project.getIn(['subtitles', 'paragraphs'])).find(x => val(x, 'index') === index);
    const sig = [line, pic.v.videoHeight].join('|');
    if (PX.sig === sig && PX.p === p) return;
    PX.p = p; PX.sig = sig;
    if (PX.line === line && PX.q) return;
    PX.error = ''; PX.q = PX.t = null; PX.line = line;
    if (!p) { PX.error = 'Kein Untertitel ausgewählt.'; return; }
    const part = project.setIn(['subtitles', 'paragraphs'], project.getIn(['subtitles', 'paragraphs']).clear().push(p));
    const b = core.buildAss(part, core.assTemplateText(), null, {}), col = C.splitAssColumn(String(val(val(p, 'fields'), assKeyOf(project)) || ''));
    let inf = (b.info && b.info.get(index)) || {};
    const k = line === String(col.main || '').trim() ? -1 : col.extras.findIndex(x => x.text.trim() === line);
    if (k >= 0 && inf.extras && inf.extras[k]) inf = inf.extras[k];
    PX.view = { resX: b.resX || 640, resY: b.resY || 360, dist: C.perspDist(b.resY || 360, pic.v.videoHeight) };
    const r = C.perspRead(line, b.styleMap.get(inf.styleName) || {}, inf, PX.view, pxMeasure);
    if (r.error) { PX.error = r.error; return; }
    PX.t = r.t;
    PX.q = C.perspQuad(r.t);
    if (!C.quadOk(PX.q)) { PX.error = 'Die Zeile ist so gedreht, dass kein Viereck mehr bleibt: erst zurücksetzen.'; PX.q = null; return; }
    pxOuter();
  }
  // the surrounding plane: the one the line had, else the line with a margin that stays in front of the horizon
  function pxOuter() {
    PX.outer = null;
    if (!PX.q || !pxPrefs().outer) return;
    const m = C.quadMap(PX.q);
    if (!PX.box) {
      // (inside the picture when it can be, so that its corners can be reached)
      const inPic = z => z.x > 4 && z.y > 4 && z.x < PX.view.resX - 4 && z.y < PX.view.resY - 4;
      for (const inside of [true, false]) {
        for (let e = 0.35; !PX.box && e > 0.01; e /= 1.6) {
          const q = [[-e, -e], [1 + e, -e], [1 + e, 1 + e], [-e, 1 + e]].map(([u, v]) => C.quadAt(m, u, v));
          if (q.every(z => z.w > 0.3 * pxNear(m) && (!inside || inPic(z))) && C.quadOk(q)) { const s = 1 + 2 * e; PX.box = [e / s, e / s, (1 + e) / s, (1 + e) / s]; }
        }
      }
    }
    PX.outer = PX.box && pxAround(PX.q, PX.box);
  }
  // the plane whose part `box` is the quad q; null: it would go past the horizon
  function pxAround(q, b) {
    const m = C.quadMap(q), W = b[2] - b[0], H = b[3] - b[1];
    const o = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => C.quadAt(m, (u - b[0]) / W, (v - b[1]) / H));
    return o.every(z => z.w > 0.05 * pxNear(m)) && C.quadOk(o) ? o : null;
  }
  // how near to the horizon the quad itself comes (its corners' smallest w)
  const pxNear = m => Math.min(1, 1 + m[6], 1 + m[7], 1 + m[6] + m[7]);
  const pxPart = (outer, b) => { const m = C.quadMap(outer); return [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([u, v]) => C.quadAt(m, u, v)); };
  function pxSolve(q) {
    const mode = pxPrefs().mode, t = PX.t;
    let s = C.perspSolve(q, Object.assign({}, t, { mode, org: PX.keepOrg || t.org }));
    // \org far off the picture: its rounding would show
    if (s && mode === 'nofax' && Math.hypot(s.org.x - PX.view.resX / 2, s.org.y - PX.view.resY / 2) > 5 * PX.view.resX) s = C.perspSolve(q, Object.assign({}, t, { mode: 'center' }));
    return s && s.fscx < 5000 && s.fscy < 5000 && s.fscx > 0.5 && s.fscy > 0.5 ? s : null;
  }
  // types the quad's tags into the grid's field; done: written
  function pxPut(q, done) {
    const s = pxSolve(q), f = pxField();
    if (!s || !f) return false;
    const line = C.perspWrite(PX.line, s);
    PX.q = q; PX.line = line; PX.t = s; PX.sig = ''; PX.p = null;
    PX.note = s.rows > 1 && Math.abs(s.fax) > 0.01 ? 'Mehrere Zeilen mit Schrägung: jede Zeile wird für sich geschrägt, der Rand stimmt nicht genau.' : '';
    pxSend(line, done);
    return true;
  }
  function pxSend(line, done) {
    const f = pxField();
    f.value = line;
    f.dispatchEvent(new Event('input'));
    PX.sent = performance.now();
    if (done) f.dispatchEvent(new FocusEvent('blur'));
  }
  const pxCopy = q => q.map(p => ({ x: p.x, y: p.y }));
  // a corner (which: 'in' / 'out', k) or the whole ('in' / 'out', -1) moved to where the mouse is
  function pxMove(d, pt) {
    const o = pxPrefs(), dx = pt.x - d.from.x, dy = pt.y - d.from.y;
    const shift = (q, k) => pxCopy(q).map((p, i) => (k < 0 || i === k ? { x: p.x + dx, y: p.y + dy } : p));
    if (d.k < 0) {
      if (!pxPut(shift(d.q, -1))) return;
      if (d.outer) PX.outer = shift(d.outer, -1);
      return;
    }
    // with the plane shown: its corners (or, locked, the text's) give the perspective, the other quad's only the place and
    // size within it
    const free = !d.outer || (d.which === 'out') !== o.lock;
    if (free) {
      const q = shift(d.which === 'out' ? d.outer : d.q, d.k);
      if (!C.quadOk(q)) return;
      if (d.which === 'out') { if (pxPut(pxPart(q, d.box))) PX.outer = q; return; }
      const around = d.outer && pxAround(q, d.box);
      if (d.outer && !around) return;
      if (pxPut(q)) PX.outer = around || null;
      return;
    }
    const ref = d.which === 'out' ? d.q : d.outer, m = C.quadMap(ref), at = C.quadInv(m, { x: d.start[d.k].x + dx, y: d.start[d.k].y + dy });
    if (!at || !(C.quadAt(m, at.u, at.v).w > 0.05 * pxNear(m))) return;
    const left = d.k === 0 || d.k === 3, top = d.k < 2;
    const b = d.which === 'out' ? [-d.box[0] / (d.box[2] - d.box[0]), -d.box[1] / (d.box[3] - d.box[1]), (1 - d.box[0]) / (d.box[2] - d.box[0]), (1 - d.box[1]) / (d.box[3] - d.box[1])] : d.box.slice();
    b[left ? 0 : 2] = at.u; b[top ? 1 : 3] = at.v;
    if (b[2] - b[0] < 0.01 || b[3] - b[1] < 0.01) return;
    const q = pxPart(ref, b);
    if (!C.quadOk(q)) return;
    if (d.which === 'in') { if (pxPut(q)) PX.box = b; return; }
    const W = b[2] - b[0], H = b[3] - b[1];
    PX.outer = q;
    PX.box = [-b[0] / W, -b[1] / H, (1 - b[0]) / W, (1 - b[1]) / H];
  }
  function pxDraw(pic) {
    const o = pxPrefs(), S = p => `${(p.x / PX.view.resX * pic.w).toFixed(1)},${(p.y / PX.view.resY * pic.h).toFixed(1)}`;
    let s = '';
    const line = (a, b, css) => `<path d="M${S(a)}L${S(b)}" ${css}/>`;
    if (PX.q && o.grid) {
      const ref = PX.outer || PX.q, m = C.quadMap(ref), n = 8, css = 'stroke="#3ec1d3" stroke-opacity=".55" stroke-width="1"';
      for (let i = 1; i < n; i++) s += line(C.quadAt(m, i / n, 0), C.quadAt(m, i / n, 1), css) + line(C.quadAt(m, 0, i / n), C.quadAt(m, 1, i / n), css);
    }
    const quad = (q, which, color, dash) => {
      const d = `M${q.map(S).join('L')}Z`;
      s += `<path d="${d}" fill="none" stroke="#000" stroke-width="3.5" stroke-opacity=".6"/>` +
        `<path d="${d}" fill="#fff" fill-opacity="0" stroke="${color}" stroke-width="1.5"${dash ? ' stroke-dasharray="6 4"' : ''} data-w="${which}" data-k="-1" style="pointer-events:all;cursor:move"/>`;
    };
    const dots = (q, which, color) => q.forEach((p, k) => {
      const [x, y] = S(p).split(',');
      s += `<circle cx="${x}" cy="${y}" r="11" fill="#fff" fill-opacity="0" data-w="${which}" data-k="${k}" style="pointer-events:all;cursor:grab"/>` +
        `<circle cx="${x}" cy="${y}" r="5" fill="${color}" stroke="#000"/>`;
    });
    if (PX.outer) quad(PX.outer, 'out', '#ff5050', true);
    if (PX.q) quad(PX.q, 'in', '#ffd75e', false);
    if (PX.outer) dots(PX.outer, 'out', '#ff5050');
    if (PX.q) dots(PX.q, 'in', '#ffd75e');
    PX.svg.innerHTML = s;
  }
  function pxFrame() {
    if (!PX.on) return;
    PX.raf = requestAnimationFrame(pxFrame);
    const doc = pxReady() && pxDoc(), strip = doc && doc.querySelector('#cr-ts-strip'), c = table();
    const other = strip && strip.querySelector('button.on[data-tool]:not([data-tool="std"])');
    // a tool is for the subtitle it was picked on, as the grid's own
    if (!strip || !c || other || c.props.currentParagraphIndex !== PX.index) return pxStop();
    const pic = pxPicture(doc);
    if (!pic) return;
    if (PX.drag) { if (performance.now() - PX.sent > 400 && PX.drag.moved) pxSend(PX.line, false); }   // held still: the grid would write
    else if (doc.activeElement !== pxField()) pxRead(pic); else if (PX.line !== pxField().value.trim()) pxRead(pic);
    const host = pic.v.parentElement;
    if (PX.svg.parentNode !== host) { host.append(PX.svg, PX.bar); }
    const key = [JSON.stringify([PX.q, PX.outer, pxPrefs()]), PX.error, PX.note, pic.x, pic.y, pic.w, pic.h, pic.v.videoHeight].join('|');
    if (key === PX.key) return;
    PX.key = key;
    const hr = host.getBoundingClientRect();
    Object.assign(PX.svg.style, { left: pic.x - hr.left + 'px', top: pic.y - hr.top + 'px', width: pic.w + 'px', height: pic.h + 'px' });
    PX.bar.style.top = strip.offsetTop + PX.btn.offsetTop + 'px';
    pxDraw(pic);
    const o = pxPrefs(), b = k => PX.bar.querySelector(`[data-p="${k}"]`);
    b('outer').classList.toggle('on', o.outer);
    b('lock').classList.toggle('on', o.lock); b('lock').disabled = !o.outer;
    b('grid').classList.toggle('on', o.grid);
    b('mode').textContent = PX_MODES[o.mode][0]; b('mode').title = PX_MODES[o.mode][1] + '. Klick: nächste Art';
    PX.bar.querySelector('span').textContent = PX.error || PX.note;
  }
  function pxStart() {
    if (!pxReady()) return toast('Perspektive: erst im Player auf ASS umschalten (Grid-Erweiterung, Knopf OOONA | ASS).', true);
    const c = table();
    if (!c || c.props.currentParagraphIndex == null) return toast('Kein Untertitel ausgewählt.', true);
    const doc = pxDoc(), std = doc.querySelector('#cr-ts-strip [data-tool="std"]');
    pxButton();
    if (std) std.click();   // the grid's own handles off
    if (!PX.svg || PX.svg.ownerDocument !== doc) pxBuild(doc);
    Object.assign(PX, { on: true, index: c.props.currentParagraphIndex, q: null, line: null, box: null, outer: null, sig: '', p: null, key: '', error: '', note: '', drag: null, keepOrg: null });
    PX.btn.classList.add('crx-on');
    cancelAnimationFrame(PX.raf);
    PX.raf = requestAnimationFrame(pxFrame);
  }
  function pxStop() {
    if (PX.drag && PX.drag.moved && pxField()) pxSend(PX.line, true);
    PX.on = false; PX.drag = null;
    cancelAnimationFrame(PX.raf);
    if (PX.svg) { PX.svg.remove(); PX.bar.remove(); }
    if (PX.btn) PX.btn.classList.remove('crx-on');
  }
  const pxToggle = () => (PX.on ? pxStop() : pxStart());
  function pxBuild(doc) {
    PX.svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    PX.svg.id = 'crx-psvg';
    PX.bar = doc.createElement('div');
    PX.bar.id = 'crx-pbar';
    PX.bar.innerHTML = `<button data-p="outer" title="Umgebende Ebene zeigen: ein größeres Viereck um den Text, z. B. das ganze Schild. Seine Ecken geben die Perspektive vor, der Text lässt sich darin verschieben">${PX_ICON('<path d="M2 4l12-2v12L2 12z" stroke-dasharray="2 2"/><path d="M5 6.300l6-1v5.200l-6-.8z"/>')}</button>` +
      `<button data-p="lock" title="Umgekehrt: Die Ecken des Textes geben die Perspektive vor, die Ebene lässt sich nur darin vergrößern">${PX_ICON('<rect x="4" y="7.500" width="8" height="6"/><path d="M5.500 7.500V5a2.500 2.500 0 015 0v2.500"/>')}</button>` +
      `<button data-p="grid" title="Raster in der Ebene zeigen">${PX_ICON('<path d="M2 5.500h12M2 10.500h12M5.500 2v12M10.500 2v12"/>')}</button>` +
      '<button data-p="mode"></button><button data-p="reset" title="Drehung, Schrägung und Skalierung entfernen">Zurücksetzen</button><span></span>';
    for (const el of [PX.svg, PX.bar]) for (const ev of ['mousedown', 'click', 'dblclick']) el.addEventListener(ev, e => { e.stopPropagation(); if (ev === 'mousedown') e.preventDefault(); });
    PX.bar.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      const k = b.dataset.p, o = pxPrefs();
      if (k === 'reset') {
        if (PX.line !== null && PX.line !== C.perspWrite(PX.line, null)) { const line = C.perspWrite(PX.line, null); PX.line = null; PX.q = null; PX.box = null; PX.keepOrg = null; PX.note = ''; pxSend(line, true); }
        return;
      }
      if (k === 'mode') o.mode = { nofax: 'center', center: 'keep', keep: 'nofax' }[o.mode]; else o[k] = !o[k];
      prefs.persp = o;
      savePrefs();
      if (k === 'outer') { PX.box = null; pxOuter(); }
      if (k === 'mode') { PX.keepOrg = PX.t && PX.t.org; if (PX.q && PX.t && ['frx', 'fry', 'fax'].some(x => Math.abs(PX.t[x]) > 0.001)) pxPut(PX.q, true); }
    });
    const point = e => { const pic = pxPicture(PX.svg.ownerDocument); return { x: (e.clientX - pic.x) / pic.w * PX.view.resX, y: (e.clientY - pic.y) / pic.h * PX.view.resY }; };
    PX.svg.addEventListener('pointerdown', e => {
      const el = e.target.closest('[data-w]');
      if (!el || e.button !== 0 || !PX.q) return;
      e.preventDefault(); e.stopPropagation();
      const a = document.activeElement;
      if (a && a !== document.body) a.blur();
      ensureWorkMode();
      const which = el.dataset.w, k = Number(el.dataset.k);
      PX.svg.setPointerCapture(e.pointerId);
      PX.keepOrg = PX.t.org;
      PX.drag = { which, k, from: point(e), q: pxCopy(PX.q), outer: PX.outer && pxCopy(PX.outer), box: PX.box && PX.box.slice(), start: pxCopy(which === 'out' ? PX.outer : PX.q), moved: false };
    });
    PX.svg.addEventListener('pointermove', e => {
      const d = PX.drag;
      if (!d) return;
      const pt = point(e);
      if (!d.moved && Math.hypot(pt.x - d.from.x, pt.y - d.from.y) < 0.5) return;
      d.moved = true;
      pxMove(d, pt);
    });
    const up = () => { const d = PX.drag; PX.drag = null; if (d && d.moved && pxField()) pxSend(PX.line, true); };
    PX.svg.addEventListener('pointerup', up);
    PX.svg.addEventListener('pointercancel', up);
  }
  // our button under the grid's tools; the grid may build its player again
  function pxButton() {
    const doc = pxDoc(), strip = doc && doc.querySelector('#cr-ts-strip');
    if (!strip || (PX.btn && PX.btn.parentNode === strip)) return;
    if (PX.btn) PX.btn.remove();
    if (!doc.getElementById('crx-pcss')) { const st = doc.createElement('style'); st.id = 'crx-pcss'; st.textContent = PX_CSS; doc.head.append(st); }
    PX.btn = doc.createElement('button');
    PX.btn.type = 'button';
    PX.btn.title = 'Perspektive (CR-Makros): den Untertitel drehen und verzerren, bis er auf ein Viereck im Bild passt';
    PX.btn.innerHTML = PX_ICON('<path d="M4 3l8 1.500L14 13 2 12z"/><path d="M4 3h.01M12 4.500h.01M14 13h.01M2 12h.01" stroke-width="3"/>');
    PX.btn.addEventListener('click', e => { e.stopPropagation(); pxToggle(); });
    strip.append(PX.btn);
    if (PX.on) PX.btn.classList.add('crx-on');
  }
  setInterval(() => { try { pxButton(); } catch (e) { /* */ } }, 1000);

  function macroAction(id) {
    const m = MACROS.find(x => x.id === id);
    return { id: 'macro:' + m.id, label: m.name + (m.direct ? '' : '…'), keys: [], run: () => (m.direct ? runDirect(m) : openDialog(m)) };
  }

  // ---------- lines and timing ----------
  // Duplicate: the selected subtitles once more, same times, with all they hold (the copy without the clipboard:
  // the grid's Export ASS with its src lines, then its Import ASS). The copies are selected. One Undo.
  function duplicateLines() {
    const c = table();
    if (!c) return toast('Die Untertitelliste von OOONA wurde nicht gefunden.', true);
    let r;
    try { r = copyText(c); } catch (e) { r = { error: 'Duplizieren fehlgeschlagen: ' + (e.message || e) }; }
    if (r.error) return toast(r.error, true);
    const core = gridCore(), fps = core.state && core.state.rules && core.state.rules.fps;
    if (!fps) return toast('Die Bildrate des Projekts ist (noch) nicht bekannt.', true);
    const plan = core.impPlan(r.full, fps, false);
    if (!plan.items.length) return toast('Nichts zu duplizieren.', true);
    applyPlan(c, { core, plan, fps }, 'dup');
  }
  // Merge (Aegisub's Join): the selected subtitles as one, from the first start to the last end; their lines one under
  // the other (each keeps its font and italics), the first one's track, position, speaker, tags and ASS column. The
  // others are taken out, the list numbered again. One Undo.
  function mergeLines() {
    const c = table();
    if (!c) return toast('Die Untertitelliste von OOONA wurde nicht gefunden.', true);
    const parts = selectedParas(c).sort((a, b) => (Number(val(a, 'start')) || 0) - (Number(val(b, 'start')) || 0) || val(a, 'index') - val(b, 'index'));
    if (parts.length < 2) return toast('Zum Zusammenführen mindestens zwei Untertitel auswählen.', true);
    const rows = [];
    for (const p of parts) {
      for (const l of arr(val(p, 'lines')).slice().sort((a, b) => (Number(val(a, 'index')) || 0) - (Number(val(b, 'index')) || 0))) {
        const text = String(val(l, 'text') || '');
        if (text.replace(/<[^>]*>/g, '').trim()) rows.push({ text, align: val(l, 'align'), font: val(l, 'font'), index: 1 });
      }
    }
    if (rows.length > 11) return toast(`Nicht zusammengeführt: es wären ${rows.length} Zeilen (OOONA hat 11).`, true);
    const base = parts[0];
    const key = assKeyOf(c.props.project);
    const lost = parts.slice(1).some(p => key && String(val(val(p, 'fields'), key) || '').trim());
    let m = base.set('lines', linesFrom(base, rows.length ? rows : [{ text: '', index: 1 }]));
    const lines = val(m, 'lines');
    const first = C.rowsFor(String(val(m, 'vAlign') || 'Bottom'), Number(val(m, 'startLine')) || 0, lines.size);
    m = m.set('startLine', first).set('lines', lines.map((l, i) => l.set('index', first + i)));
    const st = Math.min(...parts.map(p => Number(val(p, 'start')) || 0)), en = Math.max(...parts.map(p => Number(val(p, 'end')) || 0));
    m = m.set('start', st).set('end', en).set('duration', Math.round((en - st) * 1e6) / 1e6).set('lastUpdateTime', new Date().toISOString());
    const drop = new Set(parts.slice(1).map(p => String(val(p, 'id'))));
    const baseId = String(val(base, 'id'));
    ensureWorkMode();
    const list = c.props.project.getIn(['subtitles', 'paragraphs']);
    const kept = arr(list).filter(p => !drop.has(String(val(p, 'id')))).map(p => (String(val(p, 'id')) === baseId ? m : p))
      .map((p, i) => (val(p, 'index') === i + 1 ? p : p.set('index', i + 1)));
    const a = document.activeElement;
    if (a && a !== document.body && !ui.contains(a)) a.blur();
    c.props.fire('ACTIONS/SET_PARAGRAPHS', {}, undefined, { paragraphs: list.clear().push(...kept) });
    const at = kept.findIndex(p => String(val(p, 'id')) === baseId) + 1;
    setTimeout(() => select(at), 50);
    toast(`${parts.length} Untertitel zusammengeführt (1× Undo).` + (lost ? ' ASS-Spalte nur vom ersten übernommen.' : ''), lost);
  }
  // Select the subtitle on the frame the video shows (track 1 first), the rest of the selection dropped
  function selectAtVideo() {
    const c = table();
    if (!c) return toast('Die Untertitelliste von OOONA wurde nicht gefunden.', true);
    const fps = projectFps(c.props.project);
    const f = videoFrameNow(fps);
    if (f === null) return toast('Kein Video gefunden.', true);
    const on = arr(c.props.project.getIn(['subtitles', 'paragraphs'])).map(p => info(p, fps)).filter(s => s.sf <= f && f < s.ef)
      .sort((a, b) => a.track - b.track || a.index - b.index);
    if (!on.length) return toast('Am Videobild läuft kein Untertitel.', true);
    select(on[0].index);
  }
  // 1 frame earlier (d = -1) or later (1): the selected subtitles, or (rest) the selected and all after the first of
  // them. Refused when one would start before 0, or come closer than 2 frames to (or over) a subtitle of its track that
  // does not move (a gap already under 2 frames may stay, not shrink).
  function shiftFrames(d, rest) {
    const c = table();
    if (!c) return toast('Die Untertitelliste von OOONA wurde nicht gefunden.', true);
    const fps = projectFps(c.props.project), fx = Math.round(fps * 1000) / 1000;
    const sel = selected(c.props);
    const subs = arr(c.props.project.getIn(['subtitles', 'paragraphs'])).map(p => info(p, fps));
    const chosen = subs.filter(s => sel.has(s.index));
    if (!chosen.length) return toast('Keine Untertitel ausgewählt.', true);
    const from = Math.min(...chosen.map(s => s.index));
    const moving = new Set((rest ? subs.filter(s => s.index >= from) : chosen).map(s => s.index));
    const what = rest ? 'Auswahl und folgende' : 'Auswahl';
    for (const s of subs) {
      if (!moving.has(s.index)) continue;
      if (s.sf + d < 0) return toast(`Nicht verschoben: #${s.index} finge vor 0 an.`, true);
      for (const q of subs) {
        if (moving.has(q.index) || q.track !== s.track) continue;
        const gap0 = d < 0 ? s.sf - q.ef : q.sf - s.ef;          // the gap on the side it moves to
        if (d < 0 ? q.sf >= s.sf : q.sf <= s.sf) continue;      // q is not on that side
        const gap1 = gap0 - 1;
        if (gap0 >= 0 && gap1 < Math.min(2, gap0)) return toast(`Nicht verschoben: #${s.index} käme #${q.index} zu nah (unter 2 Bildern Lücke).`, true);
        if (gap0 >= 0 && gap1 < 0) return toast(`Nicht verschoben: #${s.index} würde #${q.index} überlappen.`, true);
      }
    }
    ensureWorkMode();
    const t = sec => Math.round(sec * 1e6) / 1e6, dt = d / fx, now = new Date().toISOString();
    const next = c.props.project.getIn(['subtitles', 'paragraphs']).map(p => {
      if (!moving.has(val(p, 'index'))) return p;
      const st = t((Number(val(p, 'start')) || 0) + dt), en = t((Number(val(p, 'end')) || 0) + dt);
      return p.set('start', st).set('end', en).set('duration', t(en - st)).set('lastUpdateTime', now);
    });
    const a = document.activeElement;
    if (a && a !== document.body && !ui.contains(a)) a.blur();
    c.props.fire('ACTIONS/SET_PARAGRAPHS', {}, undefined, { paragraphs: next });
    toast(`${what}: ${moving.size} Untertitel 1 Bild ${d < 0 ? 'früher' : 'später'} (1× Undo).`);
  }

  // a macro by its key: applied to the selected subtitles at once (one Undo step), without the preview
  function runDirect(m) {
    const r = compute(m, true);
    if (r.error) { toast(r.error, true); return; }
    const ch = r.changes.filter(x => x.lines || x.col != null), bad = r.changes.length - ch.length;
    const n = ch.length ? apply(ch) : 0;
    toast(`${m.name}: ${n ? n + ' Untertitel geändert' : 'nichts zu ändern'}` + (bad ? `, ${bad} übersprungen` : '') + '.', !n);
  }
  // ---------- shortcuts ----------
  // Every action of the extension on keys of one's own (prefs.keys: id -> combos; nothing stored = the defaults)
  const keysEl = ui.querySelector('.keys'), keysTbl = keysEl.querySelector('.tbl');
  const ACTIONS = [
    { sec: 'Zeilen (wie Aegisub)' },
    { id: 'copy', label: 'Kopieren', keys: ['Ctrl+c'], clip: true, run: () => copyLines(false) },
    { id: 'cut', label: 'Ausschneiden', keys: ['Ctrl+x'], clip: true, run: () => copyLines(true) },
    { id: 'paste', label: 'Einfügen (mit den kopierten Zeiten)', keys: ['Ctrl+v'], paste: 'paste' },
    { id: 'pasteOver', label: 'Einfügen und überschreiben…', keys: ['Ctrl+Shift+v'], paste: 'over' },
    { id: 'pasteVideo', label: 'Einfügen am Videobild', keys: ['Ctrl+Shift+f'], paste: 'video' },
    { id: 'line:dup', label: 'Duplizieren', keys: [], run: duplicateLines },
    { id: 'line:merge', label: 'Zusammenführen (ausgewählte zu einem)', keys: [], run: mergeLines },
    { sec: 'Text' },
    ...['typo', 'ellipsis', 'stutter', 'dashes', 'upper', 'freeIn', 'freeOut'].map(macroAction),
    { sec: 'Zeilenumbruch (ausgewählte)' },
    ...['linebreak', 'shiftL', 'shiftR', 'unbreak'].map(macroAction),
    { sec: 'Timing und Auswahl' },
    { id: 'line:atVideo', label: 'Untertitel am Videobild auswählen', keys: [], run: selectAtVideo },
    { id: 'shift:selBack', label: 'Auswahl 1 Bild früher', keys: [], run: () => shiftFrames(-1, false) },
    { id: 'shift:selFwd', label: 'Auswahl 1 Bild später', keys: [], run: () => shiftFrames(1, false) },
    { id: 'shift:restBack', label: 'Auswahl und alle folgenden 1 Bild früher', keys: [], run: () => shiftFrames(-1, true) },
    { id: 'shift:restFwd', label: 'Auswahl und alle folgenden 1 Bild später', keys: [], run: () => shiftFrames(1, true) },
    { sec: 'Styles (auf die ausgewählten Untertitel)' },
    ...C.STYLES.map(st => ({ id: 'style:' + st.name, label: st.name, keys: [], run: () => { const r = applyStyle(st); toast(r.msg, r.bad); } })),
    { sec: 'Typeset und Fenster' },
    { id: 'macro:tagworks', label: 'Tagworks…', keys: [], run: openTagworks },
    { id: 'type:gradient', label: 'Verlauf pro Zeichen setzen', keys: [], run: () => runGradient(false) },
    { id: 'type:ungradient', label: 'Verlauf pro Zeichen entfernen', keys: [], run: () => runGradient(true) },
    { id: 'type:persp', label: 'Perspektive im Video ein / aus', keys: [], run: pxToggle },
    { id: 'panel:styles', label: 'Set Styles öffnen / schließen', keys: [], run: () => (sty.classList.contains('on') ? sty.classList.remove('on') : openStyles()) },
    { id: 'panel:long', label: 'Lange einzeilige Zeilen öffnen / schließen', keys: [], run: () => (chk.classList.contains('on') ? closeCheck() : openCheck()) },
    { id: 'panel:keys', label: 'Tastenkürzel öffnen / schließen', keys: [], run: () => (keysEl.classList.contains('on') ? keysEl.classList.remove('on') : openKeys()) },
  ];
  const ACTION_LIST = ACTIONS.filter(a => a.id);
  const actionById = new Map(ACTION_LIST.map(a => [a.id, a]));
  const actionKeys = id => (prefs.keys && Array.isArray(prefs.keys[id]) ? prefs.keys[id] : actionById.get(id).keys);
  function setActionKeys(id, keys) {
    const def = actionById.get(id).keys;
    prefs.keys = Object.assign({}, prefs.keys);
    if (keys.length === def.length && keys.every((k, i) => k === def[i])) delete prefs.keys[id];
    else prefs.keys[id] = keys;
    if (!Object.keys(prefs.keys).length) delete prefs.keys;
    savePrefs();
  }
  function keyMap() {
    const m = new Map();
    for (const a of ACTION_LIST) for (const k of actionKeys(a.id)) if (!m.has(k)) m.set(k, a.id);
    return m;
  }
  // OOONA's own hotkeys (its Settings > Hotkeys) and the grid's, to show which ones a key replaces or shares
  function ooonaKeys() {
    const out = new Map();
    let list = null;
    try { list = store().getState().getIn(['AppProject', 'Configuration', 'configuration', 'hotkeys']); } catch (e) { /* */ }
    for (const x of arr(list)) {
      const combo = val(x, 'hotkey') && C.ooonaCombo(String(val(x, 'hotkey')));
      if (combo) out.set(combo, String(val(x, 'description') || val(x, 'key')));
    }
    return out;
  }
  // OOONA's hotkey list as it is (to look up, bound or not): [{ label, combos }]
  function ooonaList() {
    let list = null;
    try { list = store().getState().getIn(['AppProject', 'Configuration', 'configuration', 'hotkeys']); } catch (e) { /* */ }
    return arr(list).map(x => {
      const combo = val(x, 'hotkey') && C.ooonaCombo(String(val(x, 'hotkey')));
      return { label: String(val(x, 'description') || val(x, 'key') || ''), combos: combo ? [combo] : [] };
    }).filter(x => x.label);
  }
  // the grid's keys by action: [{ label, combos }]
  function gridList() {
    if (!window.__crGrid) return [];
    let own = null;
    try { own = (JSON.parse(localStorage.getItem('crGrid.prefs')) || {}).keys; } catch (e) { own = null; }
    return C.GRID_KEYS.map(([id, label, keys]) => ({ label, combos: own && Array.isArray(own[id]) ? own[id] : keys }));
  }
  // the search: words of a label, or a key ("strg+m", "Alt+6", "ctrl+shift+v", "strg+alt")
  function ksMatch(q, label, combos) {
    if (!q) return true;
    const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
    const text = String(label).toLowerCase();
    if (words.every(w => text.includes(w))) return true;
    return C.keyMatch(q, combos);
  }
  function gridKeys() {
    if (!window.__crGrid) return new Map();
    let own = null;
    try { own = (JSON.parse(localStorage.getItem('crGrid.prefs')) || {}).keys; } catch (e) { own = null; }
    return C.gridKeyMap(own);
  }

  let capture = null, taken = null;   // the action waiting for its key; a key refused (another action holds it)
  const keySearch = keysEl.querySelector('.ks');
  keySearch.addEventListener('input', () => renderKeys());
  keySearch.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { keySearch.value = ''; renderKeys(); } });
  function renderKeys() {
    const oo = ooonaKeys(), gr = gridKeys(), q = keySearch.value.trim();
    // with a search: only the matching actions, their sections kept
    const shown = [];
    let sec = null;
    for (const a of ACTIONS) {
      if (a.sec) { sec = a; continue; }
      if (!ksMatch(q, a.label, actionKeys(a.id))) continue;
      if (sec) { shown.push(sec); sec = null; }
      shown.push(a);
    }
    const ref = (title, list) => {
      const hits = list.filter(x => ksMatch(q, x.label, x.combos));
      if (!hits.length) return '';
      return `<tr class="sec"><td colspan="2">${h(title)}</td></tr>` + hits.map(x => `<tr class="ref"><td class="l">${h(x.label)}</td><td>` +
        (x.combos.length ? x.combos.map(k => `<span class="kc">${h(C.keyLabel(k))}</span>`).join('') : '<span class="none">keine Taste</span>') + '</td></tr>').join('');
    };
    const refs = q ? ref('In OOONA (nur zum Nachschlagen; ändern in OOONAs Settings → Hotkeys)', ooonaList()) +
      ref('In der Grid-Erweiterung (nur zum Nachschlagen; ändern in ihren Einstellungen)', gridList()) : '';
    if (q && !shown.length && !refs) { keysTbl.innerHTML = '<div class="none" style="padding:8px">Nichts gefunden.</div>'; return; }
    keysTbl.innerHTML = '<table>' + shown.map(a => {
      if (a.sec) return `<tr class="sec"><td colspan="2">${h(a.sec)}</td></tr>`;
      const chips = actionKeys(a.id).map(k => {
        const o = oo.get(k), g = gr.get(k);
        const tip = [o && 'Ersetzt in OOONA: ' + o, g && 'Auch in der Grid-Erweiterung belegt: ' + g].filter(Boolean).join(' · ');
        return `<span class="kc${g ? ' gr' : o ? ' oo' : ''}" data-k="${h(k)}"${tip ? ` title="${h(tip)}"` : ''}>${h(C.keyLabel(k))}<i data-del="1" title="Entfernen">✕</i></span>`;
      }).join('');
      const wait = capture === a.id, refused = wait && taken;
      const label = refused ? `${C.keyLabel(taken.combo)} hat schon: ${actionById.get(taken.owner).label}` : wait ? 'Taste drücken…' : '+';
      return `<tr data-a="${h(a.id)}"><td class="l">${h(a.label)}</td><td>${chips}<button class="ka${wait ? ' wait' : ''}${refused ? ' taken' : ''}">${h(label)}</button></td></tr>`;
    }).join('') + refs + '</table>';
    const w = keysTbl.querySelector('.ka.wait');
    if (w) w.focus({ preventScroll: true });
  }
  function openKeys() { capture = null; taken = null; renderKeys(); keysEl.classList.add('on'); }
  keysEl.querySelector('.x').addEventListener('click', () => { capture = null; keysEl.classList.remove('on'); });
  keysEl.querySelector('.rst').addEventListener('click', () => {
    if (!confirm('Alle Tastenkürzel der CR-Makros auf den Standard zurücksetzen?')) return;
    delete prefs.keys; savePrefs(); capture = null; renderKeys();
  });
  keysTbl.addEventListener('click', e => {
    const tr = e.target.closest('tr[data-a]');
    if (!tr) return;
    const id = tr.dataset.a;
    if (e.target.closest('[data-del]')) {
      const k = e.target.closest('.kc').dataset.k;
      setActionKeys(id, actionKeys(id).filter(x => x !== k));
      renderKeys();
    } else if (e.target.closest('.ka')) {
      capture = capture === id ? null : id;
      taken = null;
      renderKeys();
    }
  });
  // the key pressed while + waits: given to that action (Esc: none); one another action holds is refused
  function captureKey(e) {
    const combo = C.keyCombo(e);
    if (!combo) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const id = capture;
    if (combo !== 'Escape') {
      const owner = ACTION_LIST.find(a => a.id !== id && actionKeys(a.id).includes(combo));
      if (owner) { taken = { combo, owner: owner.id }; renderKeys(); return; }
      if (!actionKeys(id).includes(combo)) setActionKeys(id, actionKeys(id).concat(combo));
    }
    capture = null;
    taken = null;
    renderKeys();
  }

  // Where a key is taken: a project open, not in a field (OOONA's, the grid's, ours); in the subtitle text only keys
  // that do not type. Copy / cut leave a marked text to the browser; paste takes only ASS lines.
  const isField = t => !!t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
  const textSelected = () => { const s = window.getSelection(); return !!s && !s.isCollapsed && String(s).length > 0; };
  let pasteArm = null;   // { mode, until, editing }: the paste key was pressed; the browser's paste event brings the text
  function onKey(e) {
    if (capture) { captureKey(e); return; }
    const combo = C.keyCombo(e);
    if (!combo) return;
    const id = keyMap().get(combo), a = id && actionById.get(id);
    if (!a || !document.querySelector(LIST)) return;
    const t = e.target;
    if (isField(t) || (t && t.closest && t.closest('#crx-makros'))) return;
    const editing = !!(t && t.isContentEditable);
    if (editing && C.typingCombo(combo)) return;
    if (a.clip && textSelected()) return;
    if (a.paste) {
      if (/^Ctrl\+(Shift\+)?v$/.test(combo)) {
        // the browser's own paste brings the text (nothing asked); OOONA's and the grid's keys stay out of it
        e.stopImmediatePropagation();
        const arm = pasteArm = { mode: a.paste, until: performance.now() + 1000, editing };
        setTimeout(() => { if (pasteArm === arm) readAndPaste(arm.mode, arm.editing); }, 250);
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) readAndPaste(a.paste, false);
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    try { a.run(); } catch (err) { console.warn('[cr-makros] ' + id, err); toast('Fehler: ' + (err.message || err), true); }
  }
  // no paste event came (nothing focused that takes one): the clipboard read directly (Chrome may ask once)
  async function readAndPaste(mode, editing) {
    pasteArm = null;
    let text = '';
    try { text = await navigator.clipboard.readText(); } catch (e) {
      if (!editing) toast('Die Zwischenablage ließ sich nicht lesen (Berechtigung für die Seite?).', true);
      return;
    }
    if (editing && !C.isAssText(text)) return;   // ordinary text in the editor: the browser has pasted it
    runPaste(mode, text);
  }
  function runPaste(mode, text) {
    try {
      if (mode === 'over') pasteOver(text);
      else pasteLines(text, mode);
    } catch (err) { console.warn('[cr-makros] paste', err); toast('Einfügen fehlgeschlagen: ' + (err.message || err), true); }
  }
  // the browser's paste after the paste key: ASS lines become subtitles, any other text goes where it goes
  function onPaste(e) {
    const arm = pasteArm;
    if (!arm || performance.now() > arm.until) return;
    pasteArm = null;
    if (isField(e.target)) return;
    const text = (e.clipboardData && e.clipboardData.getData('text/plain')) || '';
    if (!C.isAssText(text)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    runPaste(arm.mode, text);
  }
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('paste', onPaste, true);

  // the button only while a project's subtitle list is open
  const place = () => {
    const there = !!document.querySelector(LIST);
    if (there && !ui.isConnected) document.body.appendChild(ui);
    else if (!there && ui.isConnected && !dlg.classList.contains('on') && !chk.classList.contains('on') && !sty.classList.contains('on') && !keysEl.classList.contains('on') && !pov.classList.contains('on') && !tw.classList.contains('on')) ui.remove();
  };
  setInterval(place, 1000);
  place();


  // ---------- extended free text: while the grid's tag field (input.tstags, one row) has the focus, it opens as a
  // pop-up over it, wrapped and coloured (up to 9 rows, then a scroll bar); nothing under it moves. The grid's field
  // keeps the focus and every key (its saving, preview, Enter and the controls that act at the cursor work as before);
  // the pop-up only shows its text, cursor and selection, and turns clicks and drags into the field's cursor and
  // selection. Out of the field: the grid's own field, as it was. The grid's code is not changed.
  const xf = document.createElement('div');
  xf.id = 'crx-xfree';
  xf.innerHTML = `<style>
#crx-xfree{position:fixed;z-index:2147482000;display:none;background:#1b1e21;border:1px solid #555c63;border-radius:3px;box-sizing:border-box;cursor:text;box-shadow:0 6px 18px #000a}
#crx-xfree.foc{border-color:#7fd7ff}
#crx-xfree.free{border-color:#d9a520}
#crx-xfree .box{position:relative;max-height:calc(9 * 1.4em + 6px);overflow:auto;font:13px/1.4 Consolas,monospace}
#crx-xfree .hl,#crx-xfree .sel{margin:0;padding:3px 6px;white-space:pre-wrap;word-break:break-all;overflow-wrap:anywhere;box-sizing:border-box;min-height:22px}
#crx-xfree .sel{position:absolute;inset:0;color:transparent;user-select:none}
#crx-xfree .sel mark{background:#3a6ea5;color:transparent}
#crx-xfree .sel i{display:inline-block;width:0;height:1.25em;margin-right:-1px;border-left:1.5px solid #fff;vertical-align:text-bottom;animation:crxb 1s steps(1) infinite}
@keyframes crxb{50%{border-color:transparent}}
#crx-xfree .ph{color:#6b7378;font-style:italic}
</style><div class="box"><div class="hl"></div><div class="sel"></div></div>`;
  const xfBox = xf.querySelector('.box'), xfHl = xf.querySelector('.hl'), xfSel = xf.querySelector('.sel');
  let xfInput = null, xfShown = { v: null, a: -1, b: -1, foc: null, ph: null }, xfDrag = null;
  const xfField = () => {
    const el = document.querySelector('#cr-quick .tsrow input.tstags');
    if (!el || !el.isConnected) return null;
    const r = el.getBoundingClientRect();
    return r.width > 20 && r.height > 5 ? { el, r } : null;
  };
  function xfRelease() {
    if (xfInput) xfInput.style.opacity = '';
    xfInput = null;
    xf.style.display = 'none';
  }
  // the shown text, cursor and selection, again when they changed
  function xfPaint(f) {
    const v = f.value, foc = document.activeElement === f;
    const a = foc ? f.selectionStart : -1, b = foc ? f.selectionEnd : -1;
    if (v === xfShown.v && a === xfShown.a && b === xfShown.b && foc === xfShown.foc && f.placeholder === xfShown.ph) return false;
    const vChanged = v !== xfShown.v || f.placeholder !== xfShown.ph;
    xfShown = { v, a, b, foc, ph: f.placeholder };
    if (vChanged) xfHl.innerHTML = v ? C.assHighlight(v) : `<span class="ph">${h(f.placeholder || '')}</span>`;
    const e = t => h(t);
    xfSel.innerHTML = !foc ? e(v) : a === b ? e(v.slice(0, a)) + '<i></i>' + e(v.slice(a))
      : e(v.slice(0, a)) + '<mark>' + e(v.slice(a, b)) + '</mark>' + e(v.slice(b));
    xf.classList.toggle('foc', foc);
    // the cursor kept in sight
    const mark = foc && (xfSel.querySelector('i') || xfSel.querySelector('mark'));
    if (mark) {
      const br = xfBox.getBoundingClientRect(), mr = mark.getBoundingClientRect();
      if (mr.top < br.top) xfBox.scrollTop -= br.top - mr.top + 2;
      else if (mr.bottom > br.bottom) xfBox.scrollTop += mr.bottom - br.bottom + 2;
    }
    return true;
  }
  function xfSync() {
    const f = prefs.extFree !== false ? xfField() : null;
    // open while the field has the focus (or a drag started in the pop-up goes on)
    if (!f || (document.activeElement !== f.el && xfDrag === null)) { if (xfInput) xfRelease(); return; }
    if (xfInput !== f.el) { xfRelease(); xfInput = f.el; xfShown = { v: null }; }
    if (!xf.isConnected) document.body.appendChild(xf);
    const el = f.el;
    el.style.opacity = '0';   // still focusable (it takes the keys); the layer shows it
    xf.style.display = 'block';
    xf.classList.toggle('free', el.classList.contains('free'));
    xf.style.width = f.r.width + 'px';
    xfPaint(el);
    xf.style.left = f.r.left + 'px';
    xf.style.top = f.r.top + 'px';
    xf.style.minHeight = f.r.height + 'px';
  }
  const xfTick = () => { try { xfSync(); } catch (e) { /* */ } };
  (function frame() { xfTick(); requestAnimationFrame(frame); })();
  // also on typing and cursor moves, and now and then (a background tab gets few frames)
  for (const ev of ['input', 'keydown', 'keyup', 'selectionchange', 'focusin', 'focusout']) document.addEventListener(ev, () => setTimeout(xfTick, 0), true);
  setInterval(xfTick, 250);
  // a point of the layer -> the offset in the text
  function xfOffset(x, y) {
    const pos = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
    if (!pos || !xfSel.contains(pos.startContainer)) {
      const r = xfSel.getBoundingClientRect();
      return y < r.top ? 0 : xfInput.value.length;
    }
    let n = 0;
    const w = document.createTreeWalker(xfSel, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      if (t === pos.startContainer) return n + pos.startOffset;
      n += t.data.length;
    }
    return xfInput.value.length;
  }
  const xfSelect = (a, b) => {
    const f = xfInput;
    if (!f) return;
    if (document.activeElement !== f) f.focus({ preventScroll: true });
    f.setSelectionRange(Math.min(a, b), Math.max(a, b), b < a ? 'backward' : 'forward');
  };
  xf.addEventListener('mousedown', e => {
    if (!xfInput || e.button !== 0) return;
    const br = xfBox.getBoundingClientRect();
    if (e.clientX > br.left + xfBox.clientWidth) return;   // the scroll bar
    e.preventDefault();   // the focus goes to the grid's field, not here
    const o = xfOffset(e.clientX, e.clientY);
    if (e.detail === 2) {   // a word
      const v = xfInput.value;
      let a = o, b = o;
      while (a > 0 && /[^\s\\{}(),]/.test(v[a - 1])) a--;
      while (b < v.length && /[^\s\\{}(),]/.test(v[b])) b++;
      xfSelect(a, b);
      return;
    }
    if (e.detail >= 3) { xfSelect(0, xfInput.value.length); return; }
    const anchor = e.shiftKey && document.activeElement === xfInput
      ? (xfInput.selectionDirection === 'backward' ? xfInput.selectionEnd : xfInput.selectionStart) : o;
    xfDrag = anchor;
    xfSelect(anchor, o);
  });
  window.addEventListener('mousemove', e => { if (xfDrag !== null) xfSelect(xfDrag, xfOffset(e.clientX, e.clientY)); });
  window.addEventListener('mouseup', () => { xfDrag = null; });

  // ---------- right click on a row of the grid's list (#cr-grid tr[data-i]): the line functions. Shift+right click:
  // the browser's own menu. The grid has no menu of its own there; it is not changed.
  const cm = document.createElement('div');
  cm.id = 'crx-ctx';
  cm.innerHTML = `<style>
#crx-ctx{position:fixed;z-index:2147483001;display:none;min-width:250px;background:#23272b;border:1px solid #4a5056;border-radius:5px;
  padding:4px 0;box-shadow:0 6px 20px #000c;font:13px "Segoe UI",Tahoma,sans-serif;color:#e8e8e8;user-select:none}
#crx-ctx .it{display:flex;gap:16px;padding:4px 12px;cursor:default;white-space:nowrap}
#crx-ctx .it span{flex:1}
#crx-ctx .it kbd{font:inherit;color:#9aa}
#crx-ctx .it:hover{background:#13616b}
#crx-ctx .it.dis{color:#6b7378}
#crx-ctx .it.dis:hover{background:none}
#crx-ctx hr{border:0;border-top:1px solid #3a3f44;margin:4px 0}
</style><div class="list"></div>`;
  const cmList = cm.querySelector('.list');
  // OOONA's own key for capitals: Alt+Shift+U as shipped, which its list may call "Text to Lowercase"
  const ooonaUpper = () => {
    const list = ooonaList().filter(x => x.combos.length && /case/i.test(x.label));
    return list.find(x => /upper\s*-?case/i.test(x.label)) || list.find(x => x.combos.includes('Alt+Shift+u'));
  };
  const CTX = [
    { a: 'copy', label: 'Kopieren' }, { a: 'cut', label: 'Ausschneiden' }, { a: 'paste', label: 'Einfügen' },
    { a: 'pasteOver', label: 'Einfügen und überschreiben…' }, { a: 'pasteVideo', label: 'Einfügen am Videobild' }, '-',
    { a: 'line:dup', label: 'Duplizieren' }, { a: 'line:merge', label: 'Zusammenführen', min: 2 }, '-',
    { a: 'macro:upper', label: 'Großbuchstaben (FO)', fo: true, oo: ooonaUpper },
    { a: 'macro:freeIn', label: 'OOONA-Text → Free text…' }, { a: 'macro:freeOut', label: 'Free text → OOONA-Text…' }, '-',
    { a: 'shift:selBack', label: '1 Bild früher' }, { a: 'shift:selFwd', label: '1 Bild später' }, '-',
    { a: 'delete', label: 'Löschen' },
  ];
  const cmClose = () => { cm.style.display = 'none'; };
  // sel: the subtitles it acts on (fo: an entry shown only when one of them is FO)
  function cmOpen(x, y, sel) {
    const c = table(), n = c ? selected(c.props).size : 0, grid = !!gridCore();
    const fo = !!c && arr(c.props.project.getIn(['subtitles', 'paragraphs'])).some(p => sel.has(val(p, 'index')) && arr(val(p, 'tags')).map(String).includes('Forced'));
    cmList.innerHTML = CTX.filter(it => !it.fo || fo).map(it => {
      if (it === '-') return '<hr>';
      let why = '';
      if (!c) why = 'Die Untertitelliste von OOONA wurde nicht gefunden.';
      else if (it.min && n < it.min) why = `Mindestens ${it.min} Untertitel auswählen.`;
      else if (!grid && /^(copy|cut|paste|pasteOver|pasteVideo|line:dup)$/.test(it.a)) why = NO_GRID;
      const k = it.a !== 'delete' && actionById.has(it.a) ? actionKeys(it.a)[0] : null;
      // no key of its own: OOONA's key for the same thing, named as OOONA's
      const oo = !k && it.oo && it.oo();
      return `<div class="it${why ? ' dis' : ''}" data-a="${h(it.a)}"${why ? ` title="${h(why)}"` : ''}><span>${h(it.label)}</span>` +
        `<kbd${oo ? ` title="${h(`Wie ${C.keyLabel(oo.combos[0])} in OOONA („${oo.label}“), aber nur auf FO-Zeilen`)}"` : ''}>${k ? h(C.keyLabel(k)) : oo ? 'OOONA: ' + h(C.keyLabel(oo.combos[0])) : ''}</kbd></div>`;
    }).join('');
    if (!cm.isConnected) document.body.appendChild(cm);
    cm.style.display = 'block';
    const w = cm.offsetWidth, hh = cm.offsetHeight;
    cm.style.left = Math.max(4, Math.min(x, innerWidth - w - 4)) + 'px';
    cm.style.top = Math.max(4, Math.min(y, innerHeight - hh - 4)) + 'px';
  }
  document.addEventListener('contextmenu', e => {
    if (e.shiftKey) return;
    const row = e.target.closest && e.target.closest('#cr-grid tr[data-i]');
    if (!row || isField(e.target) || e.target.isContentEditable) return;
    e.preventDefault();
    e.stopPropagation();
    const i = Number(row.dataset.i), c = table();
    let sel = c ? selected(c.props) : new Set();
    if (c && !sel.has(i)) { select(i); sel = new Set([i]); }   // the row clicked, unless it is in the selection
    setTimeout(() => cmOpen(e.clientX, e.clientY, sel), 0);
  }, true);
  cm.addEventListener('mousedown', e => e.preventDefault());   // the focus stays (and OOONA's list keeps its selection)
  cm.addEventListener('click', e => {
    const it = e.target.closest('.it');
    if (!it || it.classList.contains('dis')) return;
    cmClose();
    const id = it.dataset.a;
    if (id === 'delete') { const c = table(); if (c) c.props.fire('ACTIONS/DELETE_PARAGRAPH', null); return; }
    const a = actionById.get(id);
    try {
      if (a.paste) readAndPaste(a.paste, false);
      else a.run();
    } catch (err) { console.warn('[cr-makros] ' + id, err); toast('Fehler: ' + (err.message || err), true); }
  });
  document.addEventListener('mousedown', e => { if (cm.style.display !== 'none' && !cm.contains(e.target)) cmClose(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && cm.style.display !== 'none') { cmClose(); e.stopPropagation(); } }, true);
  window.addEventListener('blur', cmClose);
  window.addEventListener('resize', cmClose);

  // ---------- a range marked in the filtered grid: only the rows shown ----------
  // Shift+click, a drag and Shift+arrows give OOONA a range (first, last), and OOONA, which knows nothing of the grid's
  // filter, selects the hidden rows in between too: they are taken out again right after, so every function (ours, the
  // grid's buttons, OOONA's Delete) gets what is seen. OOONA's Ctrl + add toggles one subtitle.
  function ooonaSel(c) {   // from its store: up to date at once, unlike the list's props
    let par = null, cur = null;
    try {
      const app = store().getState().get('AppProject');
      par = val(app, 'Paragraphs');
      cur = val(val(val(app, 'Project'), 'present'), 'currentParagraphIndex');
    } catch (e) { par = null; }
    if (!par) return { list: c.props.multipleSubSelection ? arr(c.props.selectedParagraphsIndexes) : [], cur: c.props.currentParagraphIndex };
    return { list: val(par, 'multipleSubSelection') ? arr(val(par, 'selectedParagraphsIndexes')) : [], cur: cur != null ? cur : c.props.currentParagraphIndex };
  }
  function dropHiddenRows() {
    const c = table();
    if (!c || typeof c.props.addParagraphToSelection !== 'function') return;
    const hidden = new Set([...document.querySelectorAll('#cr-grid tr[data-i]')].filter(r => r.hidden).map(r => Number(r.dataset.i)));
    if (!hidden.size) return;
    const { list, cur } = ooonaSel(c);
    const out = list.filter(i => hidden.has(i)), keep = list.filter(i => !hidden.has(i));
    if (!out.length || !keep.length) return;
    const last = keep.includes(cur) ? cur : keep[keep.length - 1];
    const toggle = i => table().props.addParagraphToSelection(i, true, false, last);
    if (out.length > keep.length && typeof c.props.fire === 'function') {
      // many hidden ones: quicker to start the list again with those shown, the current one last
      c.props.fire('UPDATE_MULTIPLE_SUB_SELECTION', false);
      for (const i of keep) if (i !== last) toggle(i);
      toggle(last);
      const have = new Set(ooonaSel(table()).list);   // (whatever OOONA kept of the old list)
      for (const i of have) if (hidden.has(i)) toggle(i);
      for (const i of keep) if (!have.has(i)) toggle(i);
    } else for (const i of out) toggle(i);
    // the current subtitle is the last one toggled: back to the one it was
    if (ooonaSel(table()).cur !== last) { toggle(last); toggle(last); }
  }
  let marking = null;   // the mouse down on a row of the grid: { i, range }
  const gridRow = t => t && t.closest && t.closest('#cr-grid tr[data-i]');
  window.addEventListener('mousedown', e => {
    const row = e.button === 0 && gridRow(e.target);
    marking = row ? { i: row.dataset.i, range: e.shiftKey, add: (e.ctrlKey || e.metaKey) && !e.shiftKey } : null;
  }, true);
  window.addEventListener('mouseover', e => {
    if (!marking || marking.range || marking.add || !(e.buttons & 1)) return;
    const row = gridRow(e.target);
    if (row && row.dataset.i !== marking.i) marking.range = true;
  }, true);
  window.addEventListener('mouseup', () => {
    if (marking && marking.range) setTimeout(dropHiddenRows, 0);
    marking = null;
  }, true);
  window.addEventListener('keydown', e => {
    if (e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && /^(Arrow(Up|Down)|Page(Up|Down)|Home|End)$/.test(e.key) &&
      e.target.closest && e.target.closest('#cr-grid') && !isField(e.target)) setTimeout(dropHiddenRows, 0);
  }, true);

  // ---------- OOONA's light theme (its lamp button, or the grid's Light theme box): our panels follow it ----------
  // The light CSS is made from the dark one: each rule repeated under html.crx-light with its colours swapped, so a
  // colour added later follows. On an accent (teal, the brown Makros button) the text stays white.
  const LT_BG = { '#2b3035': '#e2e6e9', '#23272b': '#f6f7f8', '#23272bf2': '#f6f7f8f2', '#15181b': '#ffffff', '#1b1e21': '#ffffff',
    '#2c3238': '#e6ecf0', '#3a6ea5': '#b3d4fc' };
  const LT_LINE = { '#4a5056': '#b2bac0', '#555c63': '#b2bac0', '#3a3f44': '#c3c9ce', '#33383d': '#e1e4e7', '#30353a': '#e1e4e7',
    '#3ec1d3': '#1e9fb2', '#7fd7ff': '#1e88c7', '#d9a520': '#b8860b', '#fff': '#1d2125', '#0009': '#0003', '#000c': '#0003',
    '#000b': '#0003', '#000a': '#0003' };
  const LT_TEXT = { '#ddd': '#1d2125', '#e8e8e8': '#1d2125', '#fff': '#1d2125', '#9aa': '#5b676e', '#aab': '#4c565d', '#778': '#6b757c',
    '#678': '#5f7383', '#c99': '#a33a3a', '#9d9': '#1c7536', '#e0a23e': '#a35f00', '#f3c27a': '#8a5a00', '#ff8a80': '#c42424',
    '#8b8': '#1c7536', '#8a9': '#4f6b5f', '#888': '#777777', '#6b7378': '#7a858b', '#ff6ec7': '#c2187f', '#7fd7ff': '#0868a0',
    '#b5e08c': '#3d7a12', '#d7c58a': '#8a6d00', '#8a949c': '#6b757c' };
  const LT_RE = /#[0-9a-fA-F]{3,8}\b/g;
  const ltSwap = (v, t) => v.replace(LT_RE, c => t[c.toLowerCase()] || c);
  function lightCss(src) {
    const out = [];
    for (const [, sel, body] of src.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const sels = sel.split(',').map(x => x.trim()).filter(x => /^#crx-/.test(x));
      if (!sels.length) continue;
      const decls = body.split(';').map(d => d.trim()).filter(d => d.includes(':')).map(d => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]);
      const bg = decls.find(([k]) => k === 'background' || k === 'background-color');
      const bgc = bg && (bg[1].match(LT_RE) || [])[0];
      const accent = !!bgc && !LT_BG[bgc.toLowerCase()];
      const kept = [];
      for (const [k, v] of decls) {
        if (!v.match(LT_RE)) continue;
        let nv;
        if (k === 'background' || k === 'background-color') nv = ltSwap(v, LT_BG);
        else if (k.startsWith('border') || k === 'box-shadow' || k === 'outline') nv = ltSwap(v, LT_LINE);
        else if (k === 'color') nv = accent ? v : ltSwap(v, LT_TEXT);
        else continue;
        kept.push(`${k}:${nv}`);
      }
      if (accent && !decls.some(([k]) => k === 'color')) kept.push('color:#fff');
      if (kept.length) out.push(`${sels.map(x => 'html.crx-light ' + x).join(',')}{${kept.join(';')}}`);
    }
    return out.join('\n');
  }
  const lightStyle = document.createElement('style');
  lightStyle.textContent = [ui, xf, cm].map(el => lightCss(el.querySelector('style').textContent)).join('\n');
  ui.appendChild(lightStyle);
  const ooonaLight = () => !!document.querySelector('.root-container.light-theme') || document.documentElement.classList.contains('cr-light');
  function followTheme() { document.documentElement.classList.toggle('crx-light', ooonaLight()); }
  followTheme();
  setInterval(followTheme, 500);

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
