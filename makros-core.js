// OOONA CR-Makros: the text logic of the ported Aegisub macros, without OOONA. makros.js applies it to the project.
//
// A subtitle (OOONA "paragraph") has lines; each line's text is HTML (italics as a <span style>…). The Aegisub
// macros work on one ASS string per subtitle, lines joined by \N. So a subtitle is encoded as one string:
//   - every text node starts with a marker (U+E000 + its number), so the formatting stays where it was;
//   - between two lines LB_LINE, for a <br> LB_BR, for a "\n" inside a text node LB_TEXT (all three act as \N);
// the rules run on that string, and the text of each node is read back from it. Markers and line breaks count as
// punctuation, as the "{", "\" of an ASS tag or \N do for Lua's %p.
(function (root) {
  'use strict';

  const MARK0 = 0xE000, MARK_MAX = 0xE7FF;
  const LB_TEXT = '\uE8FC', LB_BR = '\uE8FD', LB_LINE = '\uE8FE';
  const M = '[\\uE000-\\uE7FF]';                 // a text-node marker
  const LB = '[\\uE8FC-\\uE8FE]';                // \N
  const SPC = ' \\t\\n\\v\\f\\r';                // Lua %s (C locale)
  const SP = `[${SPC}]`;
  const PUNC = '\\x21-\\x2F\\x3A-\\x40\\x5B-\\x60\\x7B-\\x7E\\uE000-\\uE8FF';   // Lua %p (ASCII) + markers + \N
  const SPECIAL = /[\uE000-\uE7FF\uE8FD\uE8FE]/;

  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  // ---------- subtitle <-> string ----------

  function encode(lineHtmls) {
    const lines = [], nodes = [], expect = [];
    let str = '';
    lineHtmls.forEach((html, li) => {
      if (li > 0) { str += LB_LINE; expect.push('L'); }
      const tpl = document.createElement('template');
      tpl.innerHTML = html || '';
      lines.push(tpl);
      const w = document.createTreeWalker(tpl.content, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        if (n.nodeType === 3) {
          if (MARK0 + nodes.length > MARK_MAX) throw new Error('too many text runs');
          str += String.fromCharCode(MARK0 + nodes.length) + n.data.replace(/\n/g, LB_TEXT);
          expect.push(nodes.length);
          nodes.push({ node: n, line: li, old: n.data });
        } else if (n.tagName === 'BR') {
          str += LB_BR;
          expect.push('B');
        }
      }
    });
    return { str, lines, nodes, expect };
  }

  // the new text of each node, read back from the changed string; null when the string no longer has the
  // subtitle's structure (never with the rules below, which only add or remove text around the markers)
  function decode(enc, str) {
    const parts = str.split(/([\uE000-\uE7FF\uE8FD\uE8FE])/);
    let e = 0, cur = null;
    const texts = new Array(enc.nodes.length);
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (i % 2 === 1) {   // a separator
        const want = enc.expect[e++];
        const got = p === LB_LINE ? 'L' : p === LB_BR ? 'B' : p.charCodeAt(0) - MARK0;
        if (want !== got) return null;
        cur = typeof got === 'number' ? got : null;
        if (cur != null) texts[cur] = '';
      } else if (p) {
        if (cur == null) return null;   // text outside any text node
        texts[cur] += p.replace(/\uE8FC/g, '\n');
      }
    }
    if (e !== enc.expect.length) return null;
    return texts;
  }

  // the subtitle's lines as HTML after the change; only the lines whose text changed are re-serialised
  function rebuild(enc, texts) {
    const changed = new Set();
    enc.nodes.forEach((n, k) => {
      if (texts[k] !== n.old) { n.node.data = texts[k]; changed.add(n.line); }
    });
    return enc.lines.map((tpl, li) => (changed.has(li)
      ? [...tpl.content.childNodes].map(c => (c.nodeType === 1 ? c.outerHTML : c.nodeType === 3 ? esc(c.data) : '')).join('')
      : null));
  }

  // what the subtitle says, lines joined by \n (as the ASS text without its tags)
  function plainOf(lineHtmls) {
    return lineHtmls.map(html => {
      const tpl = document.createElement('template');
      tpl.innerHTML = String(html || '').replace(/<br\s*\/?>/gi, '\n');
      return tpl.content.textContent;
    }).join('\n');
  }

  // ---------- CR/Fix Typography (de_DE), cr_typography_deDE.lua 0.0.1 by lachs0r ----------
  // The gsub chain of the script, rule for rule, with Lua's character classes (ASCII, C locale). One fix: the comma
  // and double-space rules also handle chains (the original skipped every second one).

  const TYPO_RULES = [
    [/\.\.\./g, '…'],
    [/'/g, '’'],
    [/!\?/g, '?!'],
    [/!+/g, '!'],
    [new RegExp(`${SP}-${SP}`, 'g'), ' – '],
    [new RegExp(`${SP}(${LB})`, 'g'), '$1'],                               // "%s\\N"
    [new RegExp(`(${LB}(?:${M})*)${SP}`, 'g'), '$1'],                      // "\\N%s"
    // "(%D),([^%s%p])" and "(%S)%s%s(%S)": the character after is only looked at (lookahead), not used up, so a
    // chain is fixed whole ("a,b,c" → "a, b, c"; Lua gave "a, b,c")
    [new RegExp(`([^0-9]),(?=[^${SPC}${PUNC}])`, 'g'), '$1, '],
    [new RegExp(`${SP},([^${PUNC}])`, 'g'), ', $1'],                        // "%s,(%P)"
    [new RegExp(`([^${SPC}])${SP}${SP}(?=[^${SPC}])`, 'g'), '$1 '],
    [new RegExp(`^((?:${M})*) ([^${SPC}])`), '$1$2'],                       // "^ (%S)"
    [new RegExp(`${SP}+((?:${M})*)$`), '$1'],                               // "%s+$"
    [/ô/g, 'ō'], [/Ô/g, 'Ō'], [/û/g, 'ū'], [/Û/g, 'Ū'],
  ];

  // " and the typographic quotes as German „…“. A quote is opening or closing by what stands around it (space or
  // line start before and a letter after: opening; a letter before and a space, a line end or a punctuation mark
  // after: closing), so a
  // quote stays right when its other half is in another subtitle or already typographic („Test" → „Test“).
  // Otherwise (both sides letters or both spaces) it alternates, as in the original. Markers are skipped.
  const QUOTE_SPACE = new RegExp(`[${SPC}\uE8FC-\uE8FE]`);
  function fixQuotes(s) {
    const chars = [...s];
    const near = (i, d) => { for (let j = i + d; j >= 0 && j < chars.length; j += d) if (!/[\uE000-\uE7FF]/.test(chars[j])) return chars[j]; return null; };
    const space = c => c == null || QUOTE_SPACE.test(c);
    let open = false;
    for (let i = 0; i < chars.length; i++) {
      const c = chars[i];
      if (!/["„“”]/.test(c)) continue;
      const before = space(near(i, -1)), after = space(near(i, 1));
      let opening;
      if (before && !after) opening = true;
      else if (!before && (after || /^[.,;:!?…)\]–—-]$/.test(near(i, 1)))) opening = false;   // „…“. „…“, „…“!
      else if (c === '„') opening = true;
      else opening = !open;
      chars[i] = opening ? '„' : '“';
      open = opening;
    }
    return chars.join('');
  }

  function typoString(s) {
    for (const [re, rep] of TYPO_RULES) s = s.replace(re, rep);
    return fixQuotes(s);
  }

  // for tests: an ASS text (\N between lines, no tags), as the Lua script sees it
  function typoAss(text) {
    return typoString(String(text).replace(/\\N/g, LB_LINE)).replace(/\uE8FE/g, '\\N');
  }

  // a free ASS line (the grid's Free text): the same rules on its text, its {tags} untouched (each block stands as one
  // marker, punctuation as for Lua's %p), \N as a line break. The new line, or null when nothing changes
  function typoFree(line) {
    const blocks = [];
    const str = String(line || '').replace(/\{[^}]*\}/g, b => {
      if (MARK0 + blocks.length > MARK_MAX) throw new Error('too many blocks');
      blocks.push(b);
      return String.fromCharCode(MARK0 + blocks.length - 1);
    }).replace(/\\N/g, LB_LINE);
    const out = typoString(str).replace(/\uE8FE/g, '\\N').replace(/[\uE000-\uE7FF]/g, m => blocks[m.charCodeAt(0) - MARK0]);
    return out === line ? null : out;
  }

  // a subtitle's lines (HTML) -> the changed lines (HTML or null = unchanged), or null when nothing changes
  function typoLines(lineHtmls) {
    const enc = encode(lineHtmls);
    const out = typoString(enc.str);
    if (out === enc.str) return null;
    const texts = decode(enc, out);
    if (!texts) throw new Error('structure');
    const lines = rebuild(enc, texts);
    return lines.some(l => l != null) ? lines : null;
  }

  // ---------- Micha/Ellipsis bei Lücke, Micha_ellipse.lua 1.2 ----------

  // the sentence does not end (no . ? ! : … , possibly followed by " or “; nor ~ or ♪)
  function endsIncomplete(plain) {
    const t = plain.replace(new RegExp(`${SP}+$`), '');
    if (/~$/.test(t) || /♪$/.test(t)) return false;
    return !/[.?!:…]["“]?$/.test(t);
  }

  // the lines with " …" at the end of the last text, or null
  function ellipsisLines(lineHtmls) {
    if (!lineHtmls.length) return null;
    const enc = encode(lineHtmls);
    const last = lineHtmls.length - 1;
    const mine = enc.nodes.map((n, k) => k).filter(k => enc.nodes[k].line === last && enc.nodes[k].old.trim());
    if (!mine.length) return null;
    const k = mine[mine.length - 1];
    const texts = enc.nodes.map(n => n.old);
    texts[k] = texts[k].replace(/[ \t]+$/, '') + ' …';
    return rebuild(enc, texts);
  }

  // ---------- Lange einzeilige Zeilen, Micha_lange_Zeile.lua 1.2 ----------
  // A subtitle on one row (one non-empty line, no <br>) with `limit` characters or more, spaces not counted (Lua:
  // %s+ removed, unicode.len) unless `spaces`. Returns { count, text } or null. The script wrote a note in the Effect
  // column; here the subtitles are listed instead (makros.js), the project is not changed.
  function longSingle(lineHtmls, limit, spaces) {
    const rows = plainOf(lineHtmls).split('\n').filter(r => r.trim());
    if (rows.length !== 1) return null;
    const text = rows[0].trim();
    const count = [...(spaces ? text : text.replace(new RegExp(`${SP}+`, 'g'), ''))].length;
    return count >= limit ? { count, text } : null;
  }

  // ---------- Set Styles: the CR DE styles (Style_Vorlage_Winter_2024.ass) as OOONA can hold them ----------
  // OOONA has no styles. The grid's Export ASS derives the style from the subtitle: fully italic = "Internal", at the
  // top = "Top", Font 2 = "Flashback", track 3 (no FO) = "Overlap". So a style is set as those properties, plus the
  // style's text colour (Export ASS writes no colour tag when it is the style's own). OOONA has no outline colour per
  // subtitle. Narrator: italic and its colour (Export ASS gives Internal with a colour tag).
  const assColor = c => {   // &HAABBGGRR -> #RRGGBB, null for white (the default: no colour)
    const m = /&H([0-9A-F]{2})?([0-9A-F]{2})([0-9A-F]{2})([0-9A-F]{2})&?/i.exec(c);
    if (!m) return null;
    const hex = ('#' + m[4] + m[3] + m[2]).toUpperCase();
    return hex === '#FFFFFF' ? null : hex;
  };
  const STYLES = [
    ['Default', '&H00FFFFFF', 'main', false, false],
    ['Internal', '&H00FFFFFF', 'main', true, false],
    ['Top', '&H00FFFFFF', 'main', false, true],
    ['Top Internal', '&H00FFFFFF', 'main', true, true],
    ['Overlap', '&H00F3EDE3', 'overlap', false, false],
    ['Overlap Internal', '&H00F3EDE3', 'overlap', true, false],
    ['Overlap Top', '&H00F3EDE3', 'overlap', false, true],
    ['Flashback', '&H00F7ECEB', 'flashback', false, false],
    ['Flashback Internal', '&H00F7ECEB', 'flashback', true, false],
    ['Flashback Top', '&H00F7ECEB', 'flashback', false, true],
    ['Narrator', '&H00F2F2F9', 'main', true, false,
      'Arial Bold,23,&H00F2F2F9,&H000000FF,&H00000050,&H00000050,-1,-1,0,0,100,100,0,0,1,2.5,0,2,0,0,20,1',
      ['\\3c&H000050&', '\\4c&H000050&']],
    // Top with FO; on track 2 when it overlaps a line of track 1 (not a style of the template)
    ['Forced', '&H00FFFFFF', 'main', false, true, null, [], true],
  ].map(([name, c1, family, italic, top, own, tags, fo]) =>
    ({ name, color: assColor(c1), family, italic, top, own: own || null, tags: tags || [], fo: !!fo }));
  // the template's style for signs: "Forced" in ASS. In OOONA its lines have the look of Top (`topDef`) under this name,
  // so they come out as TypePlaceholder again; `own` (black, no border) only reads a pasted line whose style is not given
  const PLACEHOLDER = { name: 'TypePlaceholder',
    top: 'Arial Bold,23,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,2.5,0,8,0,0,20,1',
    own: 'Arial Bold,19,&H00000000,&H000000FF,&H00FFFFFF,&H00FFFFFF,0,0,0,0,100,100,0,0,1,0,0,8,10,10,20,1' };
  // the definition of Top in the grid's template (the German one's when it has none)
  const topDef = template => (/^Style:[ \t]*Top[ \t]*,(.*)$/mi.exec(String(template || '')) || [])[1]?.trim() || PLACEHOLDER.top;
  // every tag a style of the template puts in the ASS column (taken out again when another style is set)
  const STYLE_TAGS = [...new Set(STYLES.flatMap(st => st.tags))];
  // `own`: a style the grid's Export ASS cannot derive from OOONA; it goes in the ASS column as the subtitle's own style
  // (its definition from Style_Vorlage_Winter_2024.ass: outline &H00000050, the red-brown)

  // OOONA line text: italic as <i>, <em> or a font-style (the grid's readFormat)
  const isItalicEl = el => el.tagName === 'I' || el.tagName === 'EM' || (el.style && el.style.fontStyle === 'italic');
  // true: every visible letter in italics; false: not; null: no text
  function lineItalic(html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = html || '';
    let any = false, all = true;
    (function walk(node, it) {
      node.childNodes.forEach(n => {
        if (n.nodeType === 3) { if (n.data.trim()) { any = true; if (!it) all = false; } }
        else if (n.nodeType === 1) walk(n, it || isItalicEl(n));
      });
    })(tpl.content, false);
    return any ? all : null;
  }
  // the line's italics taken out (bold, colour… kept), then with `on` the whole line in italics as OOONA writes it
  function setLineItalic(html, on) {
    const tpl = document.createElement('template');
    tpl.innerHTML = html || '';
    for (const el of [...tpl.content.querySelectorAll('*')]) {
      if (el.tagName === 'I' || el.tagName === 'EM') { el.replaceWith(...el.childNodes); continue; }
      if (!el.style || !el.style.fontStyle) continue;
      el.style.fontStyle = '';
      if (!el.style.length) el.removeAttribute('style');
      if (el.tagName === 'SPAN' && !el.attributes.length) el.replaceWith(...el.childNodes);
    }
    const out = [...tpl.content.childNodes].map(n => (n.nodeType === 1 ? n.outerHTML : n.nodeType === 3 ? esc(n.data) : '')).join('');
    return on && out ? `<span style="font-style:italic">${out}</span>` : out;
  }
  // OOONA's 11 screen rows; is the block in the upper third (the grid's screenZone, \an 7-9)?
  const SCREEN_LINES = 11;
  function isTop(vAlign, startLine, nLines) {
    if (vAlign === 'Top') return true;
    if (vAlign === 'Bottom' || vAlign === 'Middle') return false;
    return (startLine || SCREEN_LINES) + (nLines - 1) / 2 < SCREEN_LINES / 3 + 0.5;
  }

  // ---------- the grid extension's ASS column (its format, read and written the same way) ----------
  // "{L<layer>[@a-b][;S=style][;M=l,r,v][;T=s,e]}main{+L…}extra…{ooona:style=name,def}{ooona:…}{ooona:<fp>}".
  // A style the grid cannot derive from OOONA (Narrator) is set as the line's own style S=, with its definition, so
  // that Export ASS writes exactly that style (and its outline colour shows in the grid's ASS view and typeset bar).
  const ASS_LINE_SPLIT = /\{\+L(\d{1,2})((?:[@;][^{}]*)?)\}/;
  function assLineOpts(s) {
    const o = { win: null, style: null, margins: null, toff: null };
    for (const part of String(s || '').split(';')) {
      let m;
      if ((m = part.match(/^@(-?\d*)-(-?\d*)$/))) {
        if (m[1] || m[2]) o.win = { a: m[1] ? Number(m[1]) : null, b: m[2] ? Number(m[2]) : null };
      } else if ((m = part.match(/^S=(.+)$/))) o.style = m[1].trim();
      else if ((m = part.match(/^M=(\d+),(\d+),(\d+)$/))) o.margins = [Number(m[1]), Number(m[2]), Number(m[3])];
      else if ((m = part.match(/^T=(-?\d+),(-?\d+)$/))) o.toff = [Number(m[1]), Number(m[2])];
    }
    return o;
  }
  const assLineOptsText = o => (o.win ? `@${o.win.a ?? ''}-${o.win.b ?? ''}` : '') + (o.style ? `;S=${o.style}` : '') +
    (o.margins ? `;M=${o.margins.join(',')}` : '') + (o.toff ? `;T=${o.toff.join(',')}` : '');
  function splitAssColumn(raw) {
    let s = String(raw || '').trim();
    let fp = null, at = null, m;
    const styles = new Map(), other = [];
    while ((m = s.match(/\{ooona:([^{}]*)\}\s*$/))) {
      const v = m[1];
      let x;
      if (/^[0-9a-f]{8}$/.test(v)) fp = fp || v;
      else if ((x = v.match(/^at=(-?\d+)-(-?\d+)$/))) at = { s: Number(x[1]), e: Number(x[2]) };
      else if ((x = v.match(/^style=([^,]+),(.*)$/))) styles.set(x[1].trim(), x[2]);
      else other.unshift(v);
      s = s.slice(0, m.index).trim();
    }
    const parts = s.split(new RegExp(ASS_LINE_SPLIT.source));
    let main = parts[0].trim(), layer = 0, opts = assLineOpts('');
    const lm = main.match(/^\{L(\d{1,2})((?:[@;][^{}]*)?)\}/);
    if (lm) { layer = Number(lm[1]); opts = assLineOpts(lm[2]); main = main.slice(lm[0].length).trim(); }
    const extras = [];
    for (let i = 1; i < parts.length; i += 3) {
      extras.push(Object.assign({ layer: Number(parts[i]) }, assLineOpts(parts[i + 1]), { text: parts[i + 2].trim() }));
    }
    return Object.assign({ fp, at, styles: new Map([...styles].reverse()), other, layer }, opts, { main, extras });
  }
  function assStylesUsed(c) {
    const used = new Set();
    for (const l of [c, ...c.extras]) {
      if (l.style) used.add(l.style);
      for (const m of String(l === c ? c.main : l.text).matchAll(/\\r([^\\}]+)/g)) used.add(m[1].trim());
    }
    return used;
  }
  function joinAssColumn(c) {
    const extras = c.extras || [];
    const own = assLineOptsText(c);
    let s = (c.layer || own ? `{L${c.layer || 0}${own}}` : '') + (c.main || '') +
      extras.map(e => `{+L${e.layer}${assLineOptsText(e)}}${e.text}`).join('');
    if (!s) return '';
    const used = assStylesUsed(Object.assign({}, c, { extras }));
    for (const [name, def] of c.styles || []) if (used.has(name)) s += `{ooona:style=${name},${def}}`;
    for (const v of c.other || []) s += `{ooona:${v}}`;
    if (c.at && (c.win || extras.some(e => e.win))) s += `{ooona:at=${c.at.s}-${c.at.e}}`;
    return s + (c.fp ? `{ooona:${c.fp}}` : '');
  }
  // the column with the subtitle's own style set (name + its Style definition) or, with null, taken away when it is one
  // of `ours` (a style of this template; another one, e.g. an imported sign's, stays)
  // A style's tags (Narrator: \3c, \4c, its outline and shadow colours, which OOONA cannot hold) go in the line's
  // leading {block}; every tag of the template's styles is taken out first, so another style removes them. Other tags
  // (typesetting: \pos, an own \3c of another value…) stay; with tags to add, an own \3c / \4c is replaced.
  function assSetStyle(raw, name, def, ours, tags) {
    const before = String(raw || '');
    const c = splitAssColumn(raw);
    if (name) {
      c.style = name;
      c.styles.set(name, def);
    } else if (c.style && ours.has(c.style)) c.style = null;
    let main = String(c.main || '').replace(/\{([^{}]*)\}/g, (m, b) => {
      if (!b) return m;
      let x = b;
      for (const t of STYLE_TAGS) x = x.split(t).join('');
      return x ? '{' + x + '}' : '';
    });
    if (tags && tags.length) {
      const lead = main.match(/^\{([^{}]*)\}/);
      if (lead) {
        const kept = lead[1].replace(/\\[34]c&H[0-9A-Fa-f]+&/g, '');
        main = '{' + kept + tags.join('') + '}' + main.slice(lead[0].length);
      } else main = '{' + tags.join('') + '}' + main;
    }
    c.main = main;
    const after = joinAssColumn(c);
    return after === joinAssColumn(splitAssColumn(before)) ? before : after;
  }
  // The \an Export ASS gives a subtitle for its place in OOONA (the grid's screenZone; a block justified left / right in
  // the centre column: that column's)
  function zoneAn(vAlign, startLine, n, align, just) {
    let row = 0;
    if (vAlign === 'Top') row = 6;
    else if (vAlign === 'Middle') row = 3;
    else if (vAlign !== 'Bottom') {
      const centre = (startLine || SCREEN_LINES) + (n - 1) / 2;
      row = centre < SCREEN_LINES / 3 + 0.5 ? 6 : centre <= SCREEN_LINES * 2 / 3 + 0.5 ? 3 : 0;
    }
    const col = align === 'Left' ? 1 : align === 'Right' ? 3 : n >= 2 && just === 'Left' ? 1 : n >= 2 && just === 'Right' ? 3 : 2;
    return row + col;
  }
  // \pos and \move count from the \an point: a line placed by them whose \an is not written in the column (Import ASS
  // leaves it out when OOONA's place gives the same) gets it written, before that place changes. Others: as they are.
  function assPinAn(raw, an) {
    const c = splitAssColumn(raw), main = String(c.main || '');
    if (!/\\(?:pos|move)\(/.test(main) || /\\an?\d/.test(main)) return String(raw || '');
    c.main = main[0] === '{' ? '{\\an' + an + main.slice(1) : '{\\an' + an + '}' + main;
    return joinAssColumn(c);
  }


  // ---------- keys: the same combo names as the grid extension ("Ctrl+Shift+v", "Ctrl+Digit3", "F2"…) ----------
  function keyCombo(e) {
    if (e.metaKey || e.isComposing) return null;
    let k;
    if (/^Digit/.test(e.code) || (/^Numpad/.test(e.code) && (e.key.length === 1 || e.code === 'NumpadEnter'))) k = e.code;
    else if (e.key === ' ') k = 'Space';
    else if (e.key === '+') k = 'Plus';
    else if (e.key && e.key.length === 1) k = e.key.toLowerCase();
    else k = e.key;
    if (!k || /^(Control|Alt|AltGraph|Shift|Meta|OS|CapsLock|NumLock|Dead|Unidentified|Process)$/.test(k)) return null;
    return (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + k;
  }
  const KEY_NAMES = { Space: 'Leertaste', Enter: 'Enter', Plus: '+', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑',
    ArrowDown: '↓', PageUp: 'Bild ↑', PageDown: 'Bild ↓', Home: 'Pos1', End: 'Ende', Delete: 'Entf',
    Backspace: 'Rück', Insert: 'Einfg', Escape: 'Esc', Tab: 'Tab' };
  const PAD_NAMES = { Decimal: ',', Add: '+', Subtract: '-', Multiply: '*', Divide: '/', Enter: 'Enter' };
  const MOD_NAMES = { Ctrl: 'Strg', Alt: 'Alt', Shift: 'Umschalt' };
  function keyLabel(combo) {
    const parts = String(combo).split('+'), k = parts.pop();
    const name = KEY_NAMES[k] || (k.startsWith('Digit') ? k.slice(5) :
      k.startsWith('Numpad') ? 'Num ' + (PAD_NAMES[k.slice(6)] || k.slice(6)) : k.length === 1 ? k.toUpperCase() : k);
    return parts.map(m => MOD_NAMES[m] || m).concat(name).join('+');
  }
  // OOONA's hotkey notation ("ctrl+shift+v", "alt+-", "f2"), as a combo (the grid's ooonaCombo)
  const OOONA_KEY_NAMES = { enter: 'Enter', space: 'Space', left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp',
    down: 'ArrowDown', pageup: 'PageUp', pagedown: 'PageDown', home: 'Home', end: 'End', delete: 'Delete', del: 'Delete',
    backspace: 'Backspace', escape: 'Escape', esc: 'Escape', tab: 'Tab', insert: 'Insert', ins: 'Insert',
    add: 'NumpadAdd', numpadadd: 'NumpadAdd', subtract: 'NumpadSubtract', numpadsubtract: 'NumpadSubtract',
    multiply: 'NumpadMultiply', numpadmultiply: 'NumpadMultiply', divide: 'NumpadDivide', numpaddivide: 'NumpadDivide',
    decimal: 'NumpadDecimal', numpaddecimal: 'NumpadDecimal' };
  // a modifier as written in English or German (Ctrl / Strg, Shift / Umschalt…), or null
  const MOD_WORDS = { ctrl: 'ctrl', control: 'ctrl', strg: 'ctrl', steuerung: 'ctrl', alt: 'alt', option: 'alt',
    shift: 'shift', umschalt: 'shift', 'umsch': 'shift' };
  const modOf = t => MOD_WORDS[String(t).trim().toLowerCase()] || null;
  // the search for a key: in English or German, the modifiers in any order, + or spaces between them. Without a key
  // yet ("strg+alt+"): every key with these modifiers.
  function keyMatch(query, combos) {
    let q = String(query || '').trim().toLowerCase();
    if (!q) return false;
    const plus = q === '+' || /\+\s*\+$/.test(q);
    if (plus) q = q.replace(/\+$/, '');
    const toks = q.split(/[+\s]+/).filter(Boolean), mods = new Set(), rest = [];
    for (const t of toks) { const m = modOf(t); if (m) mods.add(m); else rest.push(t); }
    const key = plus ? 'plus' : rest.join('');
    return combos.some(c => {
      const parts = String(c).split('+'), k = parts.pop();
      const have = new Set(parts.map(modOf));
      if ([...mods].some(m => !have.has(m))) return false;
      if (!key) return mods.size > 0;
      const label = keyLabel(k).toLowerCase().replace(/\s+/g, '');
      return have.size === mods.size && [k.toLowerCase(), k.toLowerCase().replace(/^(digit|numpad)/, ''), label].includes(key);
    });
  }
  function ooonaCombo(hotkey) {
    const parts = String(hotkey).split('+');
    let tok = parts.pop();
    if (tok === '' && parts[parts.length - 1] === '') { parts.pop(); tok = 'Plus'; }
    const mods = new Set(parts.map(x => modOf(x) || x.trim().toLowerCase()));
    const t = tok.trim().toLowerCase();
    const k = OOONA_KEY_NAMES[t] || (/^numpad\d$/.test(t) ? 'Numpad' + t.slice(6) : /^f\d{1,2}$/.test(t) ? t.toUpperCase() :
      /^\d$/.test(t) ? 'Digit' + t : tok === 'Plus' ? 'Plus' : t.length === 1 ? t : null);
    if (!k) return null;
    return (mods.has('ctrl') ? 'Ctrl+' : '') + (mods.has('alt') ? 'Alt+' : '') + (mods.has('shift') ? 'Shift+' : '') + k;
  }
  // a key that types (a character, Space, Enter, Delete, arrows…): never taken from a text being edited
  const typingCombo = combo => !/^(Ctrl|Alt)\+/.test(combo) && !/^(Shift\+)?F\d{1,2}$/.test(combo);
  // the grid extension's keys as shipped (its Settings can change them: crGrid.prefs.keys), to show clashes
  const GRID_KEYS = [
    ['prevLine', 'Previous subtitle', ['z']], ['nextLine', 'Next subtitle', ['x']], ['commit', 'Commit', ['g', 'Enter']],
    ['playLine', 'Play the subtitle', ['s', 'r', 'Space']], ['playToggle', 'Play / stop', ['b']], ['stop', 'Stop', ['h']],
    ['scrollBack', 'Timeline left', ['a']], ['scrollFwd', 'Timeline right', ['f']],
    ['deleteLines', 'Delete the selected subtitles', ['Delete', 'Ctrl+Delete']], ['playBefore', 'Play 500 ms before', ['q']],
    ['playAfter', 'Play 500 ms after', ['w']], ['playBegin', 'Play the first 500 ms', ['e']], ['playEnd', 'Play the last 500 ms', ['d']],
    ['playToEnd', 'Play from the start', ['t']], ['playPause', 'Play / pause', []], ['leadIn', 'Lead-in', ['c']],
    ['leadOut', 'Lead-out', ['v']], ['setStart', 'Start on the frame shown', ['Ctrl+Digit3', 'Alt+Digit3']],
    ['setEnd', 'End on the frame shown', ['Ctrl+Digit4', 'Alt+Digit4']], ['snapShot', 'Snap to the shot', ['Ctrl+Digit5', 'Alt+Digit5']],
    ['shiftTo', 'Shift times to the frame shown', ['Ctrl+Digit6']], ['dialogueDashes', 'Dialogue dashes', ['Alt+Digit6', 'Alt+NumpadSubtract']],
    ['italic', 'Italics', ['Ctrl+i']], ['findReplace', 'Find / replace', ['Ctrl+h']], ['tpp', 'TPP', ['Ctrl+Digit7']],
    ['shiftTimes', 'Shift times…', ['Ctrl+Digit8']], ['insertBefore', 'Insert before', ['Shift+F2']], ['insertAfter', 'Insert after', ['F2']],
    ['chain', 'Chaining', ['NumpadDecimal']], ['gridScript', 'Grid / script', ['Ctrl+Space']],
    ['frameBack', 'Previous frame', ['ArrowLeft']], ['frameFwd', 'Next frame', ['ArrowRight']],
    ['shotBack', 'Previous shot change', ['Shift+ArrowLeft']], ['shotFwd', 'Next shot change', ['Shift+ArrowRight']],
    ['tenBack', '10 frames back', ['Alt+ArrowLeft']], ['tenFwd', '10 frames forward', ['Alt+ArrowRight']],
    ['lineStart', 'First frame of the subtitle', ['Ctrl+ArrowLeft']], ['lineEnd', 'Last frame of the subtitle', ['Ctrl+ArrowRight']],
  ];
  // combo -> label of the grid action holding it (own = crGrid.prefs.keys)
  function gridKeyMap(own) {
    const out = new Map();
    for (const [id, label, keys] of GRID_KEYS) {
      const k = own && Array.isArray(own[id]) ? own[id] : keys;
      for (const c of k) if (!out.has(c)) out.set(c, label);
    }
    return out;
  }

  // ---------- clipboard: subtitles as ASS lines (Aegisub's copy / paste) ----------
  const normText = t => String(t || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trim();
  const EVENT = /^(Dialogue|Comment):/;
  // ASS lines (as Aegisub copies them) or a whole ASS file: true; any other text: false
  function isAssText(t) {
    const lines = normText(t).split('\n').filter(l => l.trim());
    if (!lines.some(l => EVENT.test(l))) return false;
    return /^\[Events\]/m.test(normText(t)) || lines.every(l => EVENT.test(l));
  }
  // the Dialogue / Comment lines of an ASS text
  const eventLines = t => normText(t).split('\n').filter(l => EVENT.test(l));
  // the lines of an export for the clipboard: no "ooona;src" lines, no "ooona;…" in the Effect field
  const clipLines = t => eventLines(t).map(l => {
    const f = l.split(',');
    if (!/^ooona(;|$)/.test(f[8] || '')) return l;
    if (/^ooona;src/.test(f[8])) return null;
    f[8] = '';
    return f.join(',');
  }).filter(l => l !== null);
  const EVENTS_FORMAT = 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text';
  // an ASS file the grid's Import ASS reads: the template's head (styles) and the lines; its times count from the
  // video's first frame (Aegisub's), told by the "OOONA Media Start" line as in a file of Export ASS
  function assDoc(text, template) {
    let doc = normText(text);
    if (!/^\[Events\]/m.test(doc)) {
      doc = String(template || '').replace(/\{title\}/g, 'Clipboard').replace(/\s+$/, '') + '\n\n[Events]\n' + EVENTS_FORMAT + '\n' +
        eventLines(doc).join('\n');
    }
    if (!/^OOONA Media Start:/m.test(doc)) doc = doc.replace(/^\[Script Info\][^\n]*$/m, '$&\nOOONA Media Start: 0');
    return doc + '\n';
  }
  // the plan's subtitles moved by d frames (Import ASS's items: { o, column, sf, ef })
  function shiftItems(items, d, fps, rebase) {
    if (!d) return items;
    const sec = f => Math.round(f / fps * 1e6) / 1e6;
    return items.map(it => {
      const sf = it.sf + d, ef = it.ef + d;
      return Object.assign({}, it, { sf, ef, column: it.column && rebase ? rebase(it.column, sf, ef) : it.column,
        o: Object.assign({}, it.o, { start: sec(sf), end: sec(ef) }) });
    });
  }
  // OOONA's rows for n lines: bottom = the last rows, top / custom keep their first row (inside the screen)
  function rowsFor(vAlign, startLine, n) {
    if (vAlign === 'Bottom' || !startLine) return SCREEN_LINES - n + 1;
    return Math.max(1, Math.min(Number(startLine) || 1, SCREEN_LINES - n + 1));
  }


  // ---------- subtitles as styled letters (for the macros that move text between lines) ----------
  // Each letter keeps the elements around it (italic span…), so the new lines are written with the same formatting.
  // A line is an array of { ch, fmt } (fmt: the outer to inner elements, emptied); a <br> starts a new line.
  function runsOf(lineHtmls) {
    const lines = [];
    for (const html of lineHtmls) {
      const tpl = document.createElement('template');
      tpl.innerHTML = String(html || '');
      let cur = [];
      const walk = (node, fmt) => {
        for (const n of node.childNodes) {
          if (n.nodeType === 3) for (const ch of n.data) cur.push({ ch, fmt });
          else if (n.nodeType === 1 && n.tagName === 'BR') { lines.push(cur); cur = []; }
          else if (n.nodeType === 1) walk(n, fmt.concat(n.cloneNode(false)));
        }
      };
      walk(tpl.content, []);
      lines.push(cur);
    }
    return lines;
  }
  const fmtKey = fmt => fmt.map(e => e.outerHTML).join('');
  // a line of letters as HTML: runs of the same formatting wrapped in copies of their elements
  function htmlOf(chars) {
    let out = '', k = 0;
    while (k < chars.length) {
      const key = fmtKey(chars[k].fmt);
      let text = '';
      while (k < chars.length && fmtKey(chars[k].fmt) === key) text += chars[k++].ch;
      const fmt = chars[k - 1].fmt;
      if (!fmt.length) { out += esc(text); continue; }
      const top = fmt[0].cloneNode(false);
      let inner = top;
      for (const e of fmt.slice(1)) { const c = e.cloneNode(false); inner.appendChild(c); inner = c; }
      inner.appendChild(document.createTextNode(text));
      out += top.outerHTML;
    }
    return out;
  }
  const isWs = ch => /\s/.test(ch);
  // the words of lines of letters: [{ chars, sep (the letter of the space after it, for its formatting) }]
  function wordsOfLine(line) {
    const words = [];
    let cur = null;
    for (const c of line) {
      if (isWs(c.ch)) { if (cur) { cur.sep = cur.sep || c; cur = null; } continue; }
      if (!cur) { cur = { chars: [], sep: null }; words.push(cur); }
      cur.chars.push(c);
    }
    return words;
  }
  const wordText = w => w.chars.map(c => c.ch).join('');
  // words back to a line of letters, one space between them: formatted as the space that followed the word, else
  // with the formatting both words share ("wirklich" in italics moved before "nicht": the space is not italic)
  function lineOfWords(words) {
    const out = [];
    words.forEach((w, k) => {
      if (k) {
        const prev = words[k - 1];
        let fmt = prev.sep && prev.sep.fmt;
        if (!fmt) {
          const x = prev.chars[prev.chars.length - 1].fmt, y = w.chars[0].fmt;
          let n = 0;
          while (n < x.length && n < y.length && x[n].outerHTML === y[n].outerHTML) n++;
          fmt = x.slice(0, n);
        }
        out.push({ ch: ' ', fmt });
      }
      out.push(...w.chars);
    });
    return out;
  }
  const sameLines = (a, b) => a.length === b.length && a.every((x, k) => x === b[k]);

  // ---------- CR/Automatic Line Breaks, cr_linebreak.lua 3.1.1 (lachs0r, Shadet) ----------
  // The script's decision, word by word, with its magic numbers. measure(text): the width of a text in the style
  // (Aegisub's text_extents); frameW: the width the limits are taken from (Aegisub: the video's; here the script's
  // PlayResX, the space the style's font size is in). Returns the words of each new line.
  const LB_PUNCT = /[.,?:!…„“”]/;
  function autobreakWords(words, measure, frameW) {
    const minW = frameW * 0.3, idealW = frameW * 0.5, maxW = frameW * 0.9, bias = 1.25;
    const len = w => [...w].length;
    const total = measure(words.join(' '));
    if (!(total > idealW)) return [words.slice()];
    let remain = Math.floor(total / maxW + 0.5);
    const subLines = [];
    let cur = [], prevLen = 0, prevPunct = false;
    words.forEach((w, i) => {
      const curW = measure(cur.join(' ') + ' ' + w);
      const remainW = measure(words.slice(i).join(' '));
      const nextW = remainW / remain;
      const ncr = nextW / curW;
      const cnr = (curW * bias) / nextW;
      const punct = LB_PUNCT.test(w), upper = /[A-Z]/.test(w), brace = w.includes('{');
      if (!brace &&
          (!(punct && len(w) > 3 && curW < idealW * bias && nextW < minW) || nextW < minW) &&
          (!(nextW > idealW && curW < idealW) || len(w) < 4) &&
          !(prevLen < 4 && !prevPunct && curW * bias < idealW && nextW > minW) &&
          (curW > minW || len(w) < 5) &&
          (curW > nextW * bias || (curW > nextW / bias && len(w) < 4) || cnr > 1.25 ||
            (prevPunct && ncr < 1.5 && ncr > 0.5 && nextW * bias < maxW)) &&
          (nextW > minW / 2.5 && (curW > minW || len(w) < 5)) &&
          !(prevLen < 4 && upper && curW < idealW) &&
          ((ncr > 0.45 && ncr < 1.5 && (cnr > 1.25 || len(w) < 4) && nextW > minW / 2) || nextW > minW / 2.5) &&
          !(nextW > idealW && punct && !(curW * bias > maxW)) &&
          !(ncr < 1.1 && ncr > 0.9 && len(w) < 4 && !prevPunct && nextW * bias > maxW) &&
          !(punct && curW * bias < idealW)) {
        subLines.push(cur);
        cur = [];
        remain--;
      }
      cur.push(w);
      if (!brace) { prevLen = len(w); prevPunct = punct; }
      if (i === words.length - 1) subLines.push(cur);
    });
    return subLines;
  }
  // a subtitle's lines (HTML) broken again: the new lines' HTML, or null when they stay as they are
  function autobreakLines(lineHtmls, measure, frameW) {
    const lines = runsOf(lineHtmls);
    const words = [];
    for (const l of lines) words.push(...wordsOfLine(l));
    if (!words.length) return null;
    const plan = autobreakWords(words.map(wordText), measure, frameW);
    let k = 0;
    const out = plan.filter(ws => ws.length).map(ws => htmlOf(lineOfWords(words.slice(k, k += ws.length))));
    return sameLines(out, lineHtmls) ? null : out;
  }
  // CR/Shift Line Break (Left / Right): the first line break moved by one word (left: the last word of the first line
  // goes down; right: the first word of the second line goes up), when a word stays on both sides. null: unchanged.
  function shiftBreakLines(lineHtmls, dir) {
    const lines = runsOf(lineHtmls);
    if (lines.length < 2) return null;
    const a = wordsOfLine(lines[0]), b = wordsOfLine(lines[1]);
    if (dir < 0 ? a.length < 2 : b.length < 2) return null;
    if (dir < 0) b.unshift(a.pop()); else a.push(b.shift());
    const out = [htmlOf(lineOfWords(a)), htmlOf(lineOfWords(b)), ...lines.slice(2).map(htmlOf)];
    return sameLines(out, lineHtmls) ? null : out;
  }
  // Dialogue dashes "- " before each line (OOONA's own Add dialogue dashes puts "-" without the space). A dash without
  // its space ("-Text") gets one; when every line already has "- ", they are taken away (a toggle). null: unchanged
  function dashLines(lineHtmls) {
    const lines = runsOf(lineHtmls);
    const startOf = l => { let k = 0; while (k < l.length && /\s/.test(l[k].ch)) k++; return k; };
    const used = lines.filter(l => startOf(l) < l.length);
    if (!used.length) return null;
    const hasDash = l => { const k = startOf(l); return /^[-–—]$/.test(l[k].ch) && k + 1 < l.length && l[k + 1].ch === ' '; };
    const remove = used.every(hasDash);
    for (const l of used) {
      const k = startOf(l);
      if (remove) { l.splice(0, k + 2); continue; }
      if (/^[-–—]$/.test(l[k].ch)) {
        if (!(k + 1 < l.length && /\s/.test(l[k + 1].ch))) l.splice(k + 1, 0, { ch: ' ', fmt: l[k].fmt });
        l.splice(0, k);
        continue;
      }
      l.splice(0, k, { ch: '-', fmt: l[k].fmt }, { ch: ' ', fmt: l[k].fmt });
    }
    const out = lines.map(htmlOf);
    return out.every((x, i) => x === lineHtmls[i]) ? null : out;
  }
  // Remove line break: the subtitle on one line (its words joined by one space, formatting kept). null: unchanged
  function unbreakLines(lineHtmls) {
    const lines = runsOf(lineHtmls);
    if (lines.length < 2) return null;
    const words = [];
    for (const l of lines) words.push(...wordsOfLine(l));
    if (!words.length) return null;
    return [htmlOf(lineOfWords(words))];
  }
  // Shadet/Make S-Stutter (M-Make_stutter.lua 0.1): the first letter, a hyphen, then the text ("H-Hallo"). Fixed: the
  // first letter, not the first byte (Ä, Ü…) nor a dialogue dash, quote or space before it ("- H-Hallo", "„H-Hallo").
  function stutterLines(lineHtmls) {
    const lines = runsOf(lineHtmls);
    for (let li = 0; li < lines.length; li++) {
      const k = lines[li].findIndex(c => /[\p{L}\p{N}]/u.test(c.ch));
      if (k < 0) continue;
      const c = lines[li][k];
      lines[li].splice(k, 0, { ch: c.ch, fmt: c.fmt }, { ch: '-', fmt: c.fmt });
      return lines.map(htmlOf);
    }
    return null;
  }
  // a Style line's look for measuring: { font (CSS), scaleX, spacing }; "Arial Bold" as Arial in bold
  function styleLook(styleLine) {
    const f = String(styleLine || '').replace(/^Style:\s*/i, '').split(',');
    let name = (f[1] || 'Arial').trim(), bold = f[7] && f[7].trim() !== '0', italic = f[8] && f[8].trim() !== '0';
    const m = name.match(/^(.*?)\s+(Bold|Black|Heavy)$/i);
    if (m) { name = m[1]; bold = true; }
    return { font: `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${Number(f[2]) || 23}px "${name}"`,
      scaleX: (Number(f[11]) || 100) / 100, spacing: Number(f[13]) || 0 };
  }

  // ---------- an ASS line as coloured HTML (as Aegisub's edit box: tags, their values, \N \h, notes, text) ----------
  // classes: ab = braces, backslash, ( , ); at = tag name; av = number or &H…&; ax = other tag text; an = a note
  // ({text without a backslash}); ae = \N \n \h; text unmarked
  function assHighlight(line) {
    const out = [];
    const span = (cls, t) => out.push(cls ? `<span class="${cls}">${esc(t)}</span>` : esc(t));
    const block = b => {
      if (!b.includes('\\')) { span('an', b); return; }
      // tag names as libass reads them (the longest first); what follows is the value (\fnVerdana bold: "Verdana bold")
      const re = /(\\)(\d?(?:xbord|ybord|xshad|yshad|iclip|alpha|blur|bord|shad|clip|fade|fscx|fscy|fsp|fax|fay|frx|fry|frz|move|pos|org|fad|pbo|an|be|fn|fs|fr|fe|kf|ko|[KkqrpbiusactN]))|(\\)|([(),])|(&H[0-9A-Fa-f]*&?|-?\d+(?:\.\d+)?)|([^\\(),&\d-]+|[&\d-])/g;
      let m;
      while ((m = re.exec(b))) {
        if (m[1]) { span('ab', '\\'); span('at', m[2]); }
        else if (m[3]) span('ab', '\\');   // a backslash without a known tag yet (being typed: "\", "\f")
        else if (m[4]) span('ab', m[4]);
        else if (m[5]) span('av', m[5]);
        else span('ax', m[6]);
      }
    };
    const s = String(line || '');
    let i = 0;
    while (i < s.length) {
      const o = s.indexOf('{', i);
      const text = o < 0 ? s.slice(i) : s.slice(i, o);
      for (const part of text.split(/(\\[Nnh])/)) if (part) span(/^\\[Nnh]$/.test(part) ? 'ae' : '', part);
      if (o < 0) break;
      const c = s.indexOf('}', o + 1);
      if (c < 0) { span('ab', '{'); block(s.slice(o + 1)); break; }
      span('ab', '{'); block(s.slice(o + 1, c)); span('ab', '}');
      i = c + 1;
    }
    return out.join('');
  }

  // ---------- Tagworks (tagworks.lua 0.1, shadet): \t transforms, for the whole line or letter by letter ----------
  // o: { type: 'in'|'out'|'custom', duration, start, end, letter (bool), letterDur, alpha: 'FF-00'|'00-FF'|'custom'|'none',
  //      alphaFrom, alphaTo, tagsFrom, tagsTo } (ms); lineMs: the line's length. Returns the new ASS text.
  // As the script, with three fixes: custom alpha ended on the start tags plus the end alpha (end_tags = start_tags ..),
  // a line with tags not at its start became empty, and a line of one letter divided by zero. Times are cut to whole
  // milliseconds as Lua's %d does.
  // the letters Tagworks gives a transform each: the text without {blocks}, \N, \n, \h
  const twLetters = text => [...String(text || '').replace(/\{[^}]*\}/g, '').replace(/\\[nNh]/g, '')].length;
  // a length per letter for a span (ms) and n letters: each letter fades over a third of the span, the starts spread
  // over the rest; when that puts them closer than a frame, they start one frame apart and each fades over what is
  // left (unless that is under a frame: then the third stays, and the letters share frames)
  function twAutoLetterDur(span, n, frameMs) {
    if (!(span > 0)) return 0;
    if (n <= 1) return Math.round(span);
    let l = span / 3;
    if ((span - l) / (n - 1) < frameMs) {
      const tight = span - frameMs * (n - 1);
      if (tight >= frameMs) l = tight;
    }
    return Math.round(l);
  }
  function tagworks(text, lineMs, o) {
    text = String(text || '');
    let startTags = String(o.tagsFrom || ''), endTags = String(o.tagsTo || '');
    if (o.alpha === 'FF-00') { startTags += '\\alpha&HFF&'; endTags += '\\alpha&H00&'; }
    else if (o.alpha === '00-FF') { startTags += '\\alpha&H00&'; endTags += '\\alpha&HFF&'; }
    else if (o.alpha === 'custom') { startTags += `\\alpha&H${o.alphaFrom}&`; endTags += `\\alpha&H${o.alphaTo}&`; }
    const d = v => Math.trunc(Number(v) || 0);
    const dur = Number(o.duration) || 0, ldur = Number(o.letterDur) || 0;
    if (!o.letter) {
      let s = Number(o.start) || 0, e = Number(o.end) || 0;
      if (o.type === 'in') { s = 0; e = dur; }
      if (o.type === 'out') { s = lineMs - dur; e = s + dur; }
      const block = `{${startTags}\\t(${d(s)},${d(e)},${endTags})}`;
      if (text[0] === '{' && text.indexOf('}') > 0) {
        const k = text.indexOf('}') + 1;
        return text.slice(0, k) + block + text.slice(k);
      }
      return block + text;
    }
    // the letters: the text without {blocks}, \N, \n, \h
    const chars = [...text.replace(/\{[^}]*\}/g, '').replace(/\\[nNh]/g, '')];
    const all = [...text];
    let td = dur - ldur, step, ls = 0;
    if (o.type === 'out') ls = lineMs - (td + ldur);
    if (o.type === 'custom') { ls = Number(o.start) || 0; td = (Number(o.end) || 0) - ls - ldur; }
    step = chars.length > 1 ? td / (chars.length - 1) : 0;
    let le = ls + ldur;
    if (le === 0) le = 1;   // a \t ending at 0 would last to the line's end
    let out = '', skip = false, inTag = false, skipped = 0;
    for (let i = 0; i < all.length; i++) {
      const c = all[i];
      if (c === '{') { skip = true; inTag = true; }
      else if (i < all.length - 1 && !inTag && c === '\\' && /[hNn]/.test(all[i + 1])) skip = true;
      if (skip) {
        if (c === '}') { skip = false; inTag = false; }
        else if (i > 0 && !inTag && all[i - 1] === '\\') skip = false;
        skipped++;
        out += c;
        continue;
      }
      out += `{${startTags}\\t(${d(ls)},${d(le)},${endTags})}` + chars[i - skipped];
      ls += step;
      le = ls + ldur;
    }
    return out;
  }

  // ---------- a free line (the grid's ASS column) and OOONA's text ----------
  // OOONA's text as Import ASS makes it: \h a non-breaking space, \N a new row, \n a space; rows trimmed at their ends
  // (spaces, tabs and \h: ASS's layout, not text), blank rows dropped. Italics from \i (\r: upright).
  const FT_EDGE = /^[ \t\u00a0]$/;
  function ftNoTransforms(block) {
    let out = '', i = 0;
    for (;;) {
      const s = block.indexOf('\\t(', i);
      if (s < 0) return out + block.slice(i);
      out += block.slice(i, s);
      let depth = 0, j = s + 2;
      for (; j < block.length; j++) {
        if (block[j] === '(') depth++;
        else if (block[j] === ')' && --depth === 0) break;
      }
      if (j >= block.length) return out;
      i = j + 1;
    }
  }
  // the line as elements: tag blocks, and letters ({ src, ch, italic, hidden: in a drawing })
  function ftParse(main) {
    const s = String(main || ''), els = [];
    let i = 0, italic = false, drawing = false;
    while (i < s.length) {
      if (s[i] === '{') {
        const e = s.indexOf('}', i + 1);
        const end = e < 0 ? s.length : e + 1;
        for (const raw of ftNoTransforms(s.slice(i + 1, e < 0 ? s.length : e)).split('\\').slice(1)) {
          const t = raw.trim();
          let m;
          if ((m = t.match(/^i(\d*)(?![a-z])/))) italic = m[1] !== '' && Number(m[1]) !== 0;
          else if ((m = t.match(/^p(\d+)/))) drawing = Number(m[1]) > 0;
          else if (/^r/.test(t)) italic = false;
        }
        els.push({ src: s.slice(i, end), tag: true });
        i = end;
        continue;
      }
      let src = s[i], ch = s[i];
      if (s[i] === '\\' && /[Nnh]/.test(s[i + 1] || '')) {
        src = s.slice(i, i + 2);
        ch = s[i + 1] === 'N' ? '\n' : s[i + 1] === 'n' ? ' ' : '\u00a0';
      } else if (s.codePointAt(i) > 0xffff) src = ch = s.slice(i, i + 2);
      els.push({ src, ch, italic, hidden: drawing });
      i += src.length;
    }
    return els;
  }
  // the visible text: [{ ch, els, italic }], one '\n' between rows; that '\n' holds what lies between the two rows
  // (the end of the first, the breaks and blank rows, the start of the next), tags aside
  function ftVisible(main) {
    const els = ftParse(main);
    const rows = [[]];
    els.forEach((e, k) => {
      if (e.tag || e.hidden) return;
      if (e.ch === '\n') rows.push([]);
      else rows[rows.length - 1].push(k);
    });
    const kept = [];
    for (const r of rows) {
      let a = 0, b = r.length;
      while (a < b && FT_EDGE.test(els[r[a]].ch)) a++;
      while (b > a && FT_EDGE.test(els[r[b - 1]].ch)) b--;
      if (a < b) kept.push(r.slice(a, b));
    }
    const vis = [];
    kept.forEach((r, n) => {
      if (n) {
        const own = [];
        for (let k = kept[n - 1][kept[n - 1].length - 1] + 1; k < r[0]; k++) if (!els[k].tag && !els[k].hidden) own.push(k);
        vis.push({ ch: '\n', els: own });
      }
      for (const k of r) vis.push({ ch: els[k].ch, els: [k], italic: els[k].italic });
    });
    return { els, vis };
  }
  // the free line's text as OOONA would have it (rows joined with '\n')
  function freeTextOf(main) {
    return ftVisible(main).vis.map(v => v.ch).join('');
  }
  const ftEsc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  // the free line as OOONA's lines (HTML, italics as OOONA writes them)
  function freeRowsHtml(main) {
    const rows = [[]];
    for (const v of ftVisible(main).vis) {
      if (v.ch === '\n') { rows.push([]); continue; }
      const row = rows[rows.length - 1], last = row[row.length - 1];
      if (last && last.i === v.italic) last.t += v.ch;
      else row.push({ t: v.ch, i: v.italic });
    }
    return rows.filter(r => r.length)
      .map(r => r.map(x => (x.i ? `<span style="font-style:italic">${ftEsc(x.t)}</span>` : ftEsc(x.t))).join(''));
  }
  // OOONA's lines (HTML) as text: each trimmed at its ends, empty ones dropped, joined with '\n'
  function ooonaTextOf(htmlLines) {
    const t = typeof document !== 'undefined' ? document.createElement('template') : null;
    const plain = h => {
      const s = String(h || '').replace(/<br\s*\/?>/gi, ' ');
      if (t) { t.innerHTML = s; return t.content.textContent; }
      return s.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, '\u00a0').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    };
    return htmlLines.map(h => plain(h).replace(/^[ \t\u00a0]+|[ \t\u00a0]+$/g, '')).filter(Boolean).join('\n');
  }
  // a line's HTML without spaces / non-breaking spaces at its two ends (\h of the ASS layout); '' when nothing is left
  function trimEdgeHtml(html) {
    let s = String(html || ''), prev;
    const sp = '(?:[ \\t\\u00a0]|&nbsp;|&#160;)+';
    const lead = new RegExp('^((?:<[^>]*>)*)' + sp), tail = new RegExp(sp + '((?:<[^>]*>)*)$');
    do { prev = s; s = s.replace(lead, '$1').replace(tail, '$1'); } while (s !== prev);
    return s.replace(/<[^>]*>/g, '') ? s : '';
  }
  // words, single spaces and signs, line breaks: what the comparison takes as one piece
  const ftWordCh = ch => /[\p{L}\p{N}\p{M}]/u.test(ch);
  function ftTokens(chars) {
    const out = [];
    for (let k = 0; k < chars.length; k++) {
      const last = out[out.length - 1];
      if (last && ftWordCh(chars[k]) && ftWordCh(chars[k - 1])) { last.text += chars[k]; last.to = k + 1; }
      else out.push({ text: chars[k], from: k, to: k + 1 });
    }
    return out;
  }
  // the pieces both have, in order (longest common subsequence): for each old piece kept or not, and what is put in
  // before old piece k (ins[k], k = n: at the end)
  function ftDiff(a, b) {
    const n = a.length, m = b.length;
    if ((n + 1) * (m + 1) > 4e6) return null;
    const w = m + 1, L = new Uint16Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        L[i * w + j] = a[i] === b[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
      }
    }
    const keep = new Array(n).fill(false), ins = Array.from({ length: n + 1 }, () => []);
    let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a[i] === b[j]) { keep[i] = true; i++; j++; }
      else if (i < n && (j >= m || L[(i + 1) * w + j] >= L[i * w + j + 1])) i++;
      else { ins[i].push(b[j]); j++; }
    }
    return { keep, ins };
  }
  // OOONA's text (rows joined with '\n') into the free line: only what changed is changed; the tags, the \h of the
  // layout and the empty rows stay where they are. { main } (null: nothing changed) or { error }
  function freeSync(main, text) {
    const { els, vis } = ftVisible(main);
    const old = vis.map(v => v.ch);
    const want = [...String(text || '')];
    if (old.join('') === want.join('')) return { main: null };
    const ta = ftTokens(old), tb = ftTokens(want);
    const d = ftDiff(ta.map(t => t.text), tb.map(t => t.text));
    if (!d) return { error: 'zu lang zum Vergleichen' };
    const toAss = s => s.replace(/\n/g, '\\N').replace(/\u00a0/g, '\\h').replace(/\{/g, '(').replace(/\}/g, ')');
    const n = ta.length;
    // each old piece: its first and last element; what goes before it / after it
    const first = [], lastEl = [], before = new Map(), after = new Map();
    ta.forEach((t, k) => {
      const ks = [];
      for (let v = t.from; v < t.to; v++) ks.push(...vis[v].els);
      first[k] = Math.min(...ks);
      lastEl[k] = Math.max(...ks);
    });
    const tokOfEl = new Map();
    ta.forEach((t, k) => { for (let v = t.from; v < t.to; v++) for (const e of vis[v].els) tokOfEl.set(e, k); });
    let tail = '';
    for (let k = 0; k <= n; k++) {
      if (!d.ins[k].length) continue;
      const s = toAss(d.ins[k].join(''));
      if (!n) { tail += s; continue; }
      // typed at the end of what comes before (its formatting), at the start of a row before its first piece
      if (k === 0 || (k < n && ta[k - 1].text === '\n')) before.set(first[k], (before.get(first[k]) || '') + s);
      else after.set(lastEl[k - 1], (after.get(lastEl[k - 1]) || '') + s);
    }
    let out = '';
    els.forEach((e, k) => {
      if (before.has(k)) out += before.get(k);
      if (e.tag || !tokOfEl.has(k) || d.keep[tokOfEl.get(k)]) out += e.src;
      if (after.has(k)) out += after.get(k);
    });
    return { main: out + tail };
  }

  // ---------- capitals (signs) ----------
  // the lines in capitals (HTML, or null = unchanged), the formatting kept; null when nothing changes. ß becomes SS
  function upperLines(lineHtmls) {
    const enc = encode(lineHtmls);
    const lines = rebuild(enc, enc.nodes.map(n => n.old.toUpperCase()));
    return lines.some(l => l != null) ? lines : null;
  }

  // ---------- gradient by character (lyger.GradientByChar 1.3.1): the tags of each {block} reached step by step, letter
  // by letter, from the block before. Added blocks are marked {*…}, which "remove" takes out again.
  const GRAD = { c: 'color', '2c': 'color', '3c': 'color', '4c': 'color', alpha: 'alpha', '1a': 'alpha', '2a': 'alpha', '3a': 'alpha', '4a': 'alpha',
    frx: 'angle', fry: 'angle', frz: 'angle', fscx: 'number', fscy: 'number', fax: 'number', fay: 'number', fs: 'number', fsp: 'number',
    bord: 'number', shad: 'number', xbord: 'number', ybord: 'number', xshad: 'number', yshad: 'number', blur: 'number', be: 'number' };
  const GRAD_TAG = /\\(?:(alpha|[1-4]a|[1-4]?c)(&H[0-9a-fA-F]+&?)?|(fscx|fscy|fax|fay|frx|fry|frz|fr|fsp|fs|xbord|ybord|xshad|yshad|bord|shad|blur|be)(-?[\d.]+)?(?![a-zA-Z(])|(r)([^\\}]*))/g;
  const hexOf = (v, n) => String(v || '').replace(/[&Hh]/g, '').padStart(n, '0').slice(-n);
  const num2 = (v, d = 2) => String(Number(Number(v).toFixed(d)) || 0);
  // base: the style's values by tag name (c, 3c, 4c, fs, bord …); styleOf(name): those of a \r style
  function gradState(block, state, base, styleOf) {
    const seen = {};
    for (const m of ftNoTransforms(block).matchAll(GRAD_TAG)) {
      if (m[5]) {   // \r: back to the style
        const st = m[6].trim() ? styleOf && styleOf(m[6].trim()) : null;
        for (const k of Object.keys(state)) delete state[k];
        for (const k of Object.keys(seen)) delete seen[k];
        if (st) Object.assign(state, st);
        continue;
      }
      let k = m[1] || m[3], v = m[1] ? m[2] : m[4];
      if (k === '1c') k = 'c';
      if (k === 'fr') k = 'frz';
      if (v === undefined) v = base[k];
      if (v === undefined) continue;
      if (k === 'alpha') for (const a of ['1a', '2a', '3a', '4a']) { delete state[a]; delete seen[a]; }
      state[k] = seen[k] = v;
    }
    return seen;
  }
  function gradStep(kind, f, a, b) {
    if (kind === 'color' || kind === 'alpha') {
      const n = kind === 'color' ? 6 : 2, x = hexOf(a, n), y = hexOf(b, n);
      let out = '';
      for (let i = 0; i < n; i += 2) {
        out += Math.round(parseInt(x.slice(i, i + 2), 16) * (1 - f) + parseInt(y.slice(i, i + 2), 16) * f).toString(16).padStart(2, '0');
      }
      return `&H${out.toUpperCase()}&`;
    }
    let s = Number(a), e = Number(b);
    if (kind === 'angle') {   // the short way round
      s = ((s % 360) + 360) % 360; e = ((e % 360) + 360) % 360;
      if (Math.abs(e - s) > 180) s += e > s ? 360 : -360;
    }
    const v = s + (e - s) * f;
    return num2(kind === 'angle' && v < 0 ? v + 360 : v);
  }
  const ungradient = text => String(text || '').replace(/\{\*\\[^{}]*\}/g, '');
  const graphemes = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  const splitChars = s => (graphemes ? [...graphemes.segment(s)].map(x => x.segment) : [...s]);
  function gradientChars(text, base, styleOf) {
    let s = ungradient(text);
    if (!s.startsWith('{')) s = '{}' + s;
    // (notes {like this} are no step of it: they stay with the text before them)
    const parts = [];
    for (const m of s.matchAll(/(\{[^{}]*\})([^{}]*)/g)) {
      if (parts.length && !/\\/.test(m[1])) parts[parts.length - 1].text += m[1] + m[2]; else parts.push({ tag: m[1], text: m[2] });
    }
    if (parts.length < 2) return { error: 'nur ein Tag-Block' };
    if (/\\p[1-9]/.test(s)) return { error: 'eine Zeichnung (\\p)' };
    const now = {};
    gradState(parts[0].tag, now, base, styleOf);
    let steps = 0;
    for (let i = 1; i < parts.length; i++) {
      const from = Object.assign({}, now), to = gradState(parts[i].tag, now, base, styleOf);
      const shown = {};
      const chars = [];
      for (const bit of parts[i - 1].text.split(/(\{[^{}]*\}|\\[Nnh])/)) {
        if (/^(\{|\\[Nnh]$)/.test(bit)) chars.push({ s: bit, skip: true, note: bit[0] === '{' }); else if (bit) chars.push(...splitChars(bit).map(c => ({ s: c, skip: /^\s+$/.test(c) })));
      }
      const total = chars.filter(c => !c.note).length;
      let k = 0, out = '';
      for (const c of chars) {
        if (c.note) { out += c.s; continue; }
        const f = k++ / total;
        if (!f || c.skip) { out += c.s; continue; }
        let tags = '';
        for (const t of Object.keys(to)) {
          const a = from[t] !== undefined ? from[t] : /^[1-4]a$/.test(t) && from.alpha !== undefined ? from.alpha : base[t];
          const kind = GRAD[t];
          if (a === undefined || gradStep(kind, 0, a, a) === gradStep(kind, 0, to[t], to[t])) continue;
          const v = gradStep(kind, f, a, to[t]);
          if (v !== (shown[t] === undefined ? gradStep(kind, 0, a, a) : shown[t])) { tags += '\\' + t + v; shown[t] = v; }
        }
        if (tags) { steps++; out += `{*${tags}}` + c.s; } else out += c.s;
      }
      parts[i - 1].text = out;
    }
    const res = parts.map(p => p.tag + p.text).join('').replace(/^\{\}/, '');
    return steps ? { text: res, steps } : { error: 'kein Unterschied zwischen den Tag-Blöcken' };
  }

  // ---------- perspective: a quad on the picture <-> \frx \fry \frz \fscx \fscy \fax \org \pos ----------
  // As the renderer (libass, VSFilter) draws a line: its block, sheared (\fax, every row from its own top), turned around
  // \org by \frz, \frx, \fry, then seen from a camera `dist` in front of \org. dist is 312.5 pixels of the video's own
  // size (no LayoutRes in the template), so in script units it depends on the video's height.
  const perspDist = (resY, videoH) => 312.5 * (videoH > 0 ? resY / videoH : 1);
  const RAD = Math.PI / 180;
  // a point of the block (from \org, before turning) on the picture
  function perspPoint(t, x, y) {
    const sx = Math.sin(t.frx * RAD), cx = Math.cos(t.frx * RAD), sy = Math.sin(t.fry * RAD), cy = Math.cos(t.fry * RAD);
    const sz = Math.sin(t.frz * RAD), cz = Math.cos(t.frz * RAD);
    const x2 = x * cz + y * sz, y2 = -x * sz + y * cz;
    const z = t.dist + x2 * sy - y2 * sx * cy;
    return { x: t.org.x + (x2 * cy + y2 * sx * sy) * t.dist / z, y: t.org.y + y2 * cx * t.dist / z, z };
  }
  // the corners (top left, top right, bottom right, bottom left) of a line's block; t: { w, h (at 100 %), rows, an, pos, org, … }
  function perspQuad(t, box) {
    const W = t.w * t.fscx / 100, H = t.h * t.fscy / 100, k = (t.fax || 0) * (t.fscx / t.fscy), rowH = H / (t.rows || 1);
    const ky = (t.fay || 0) * (t.fscy / t.fscx);
    const col = (t.an - 1) % 3, row = Math.floor((t.an - 1) / 3);
    const left = t.pos.x - t.org.x - W * col / 2, top = t.pos.y - t.org.y - H * (2 - row) / 2;
    // (one shear for the whole block: the rows' own ones have the same mean)
    const at = (u, v) => perspPoint(t, left + u * W + k * (t.rows > 1 ? rowH / 2 : v * H), top + v * H + ky * u * W);
    const b = box || [0, 0, 1, 1];
    return [at(b[0], b[1]), at(b[2], b[1]), at(b[2], b[3]), at(b[0], b[3])];
  }
  // unit square -> quad: [a, b, c, d, e, f, g, h] with x = (a u + b v + c) / (g u + h v + 1); null: no such plane
  function quadMap(q) {
    const [p0, p1, p2, p3] = q;
    const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dx3 = p0.x - p1.x + p2.x - p3.x;
    const dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, dy3 = p0.y - p1.y + p2.y - p3.y;
    const det = dx1 * dy2 - dx2 * dy1;
    if (Math.abs(det) < 1e-9) return null;
    const g = (dx3 * dy2 - dx2 * dy3) / det, k = (dx1 * dy3 - dx3 * dy1) / det;
    return [p1.x - p0.x + g * p1.x, p3.x - p0.x + k * p3.x, p0.x, p1.y - p0.y + g * p1.y, p3.y - p0.y + k * p3.y, p0.y, g, k];
  }
  const quadAt = (m, u, v) => { const w = m[6] * u + m[7] * v + 1; return { x: (m[0] * u + m[1] * v + m[2]) / w, y: (m[3] * u + m[4] * v + m[5]) / w, w }; };
  // a point of the picture -> its place in the quad's own (u, v)
  function quadInv(m, p) {
    const a = m[0] - m[6] * p.x, b = m[1] - m[7] * p.x, c = p.x - m[2], d = m[3] - m[6] * p.y, e = m[4] - m[7] * p.y, f = p.y - m[5];
    const det = a * e - b * d;
    return Math.abs(det) < 1e-12 ? null : { u: (c * e - b * f) / det, v: (a * f - c * d) / det };
  }
  // corners in order (clockwise on the picture), no corner inside or on the others' triangle
  function quadOk(q) {
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
      if (!((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) > 1)) return false;
    }
    return true;
  }
  // The \org: 'center' (the middle of the quad), 'keep' (the line's own), or 'nofax' (one for which the block is a
  // rectangle: no \fax; the nearest to the middle, null when there is none)
  function perspOrg(q, mode, keep, dist) {
    const m = quadMap(q), mid = quadAt(m, 0.5, 0.5);
    if (mode === 'keep') return keep;
    if (mode !== 'nofax') return mid;
    // the directions of the two sides end in the points U and V of the picture (at infinity: a direction): a right angle
    // seen from the camera means (U - O)(V - O) + dist² = 0, a circle around their middle
    const U = { x: m[0], y: m[3], w: m[6] }, V = { x: m[1], y: m[4], w: m[7] };
    const A = U.w * V.w, lu = Math.hypot(U.x, U.y), lv = Math.hypot(V.x, V.y);
    const B = { x: U.x * V.w + V.x * U.w, y: U.y * V.w + V.y * U.w }, D = U.x * V.x + U.y * V.y;
    // A |O|² - B·O + D + A dist² = 0, O counted from the middle (numbers stay small)
    const a = A, bx = B.x - 2 * A * mid.x, by = B.y - 2 * A * mid.y;
    const c = A * (mid.x ** 2 + mid.y ** 2 + dist * dist) - B.x * mid.x - B.y * mid.y + D;
    const bl = Math.hypot(bx, by);
    if (Math.abs(c) < 1e-9 * lu * lv) return mid;
    if (bl < 1e-12) return null;
    // the nearest point is on the line from the middle along B: a s² - bl s + c = 0
    const disc = bl * bl - 4 * a * c;
    if (disc < 0) return null;
    const s = 2 * c / (bl + Math.sqrt(disc));
    return { x: mid.x + bx / bl * s, y: mid.y + by / bl * s };
  }
  // the tags that put a block of w x h (at 100 %) with alignment an on the quad; null: not possible
  function perspSolve(q, o) {
    if (!quadOk(q)) return null;
    const m = quadMap(q);
    if (!m) return null;
    let org = perspOrg(q, o.mode, o.org, o.dist), mode = o.mode;
    if (!org) { org = perspOrg(q, 'center'); mode = 'center'; }
    const at = quadInv(m, org);
    if (!at) return null;
    const w0 = m[6] * at.u + m[7] * at.v + 1;
    if (w0 <= 1e-6) return null;   // \org beyond the plane's horizon
    const d = o.dist, v3 = (x, y, w) => [(x - w * org.x) / w0, (y - w * org.y) / w0, d * w / w0];
    const u = v3(m[0], m[3], m[6]), v = v3(m[1], m[4], m[7]);
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], mul = (a, k) => a.map(x => x * k), sub = (a, b) => a.map((x, i) => x - b[i]);
    const W = Math.sqrt(dot(u, u)), ex = mul(u, 1 / W), sh = dot(v, ex), ev = sub(v, mul(ex, sh)), H = Math.sqrt(dot(ev, ev));
    if (!(W > 0) || !(H > 0)) return null;
    const ey = mul(ev, 1 / H);
    const frz = Math.atan2(-ex[1], ey[1]), cz = Math.cos(frz), sz = Math.sin(frz);
    const gx = ex.map((x, i) => cz * x + sz * ey[i]), gy = ex.map((x, i) => -sz * x + cz * ey[i]);
    const fry = Math.atan2(gx[2], gx[0]), frx = Math.atan2(gy[0] * Math.sin(fry) - gy[2] * Math.cos(fry), gy[1]);
    const fscx = W / o.w * 100, fscy = H / o.h * 100, rows = o.rows || 1;
    const col = (o.an - 1) % 3, row = Math.floor((o.an - 1) / 3);
    // several rows: each sheared from its own top, so the block stands where the rows' middles are
    const left = -at.u * W - at.v * sh + (rows > 1 ? sh / 2 - sh / rows / 2 : 0), top = -at.v * H;
    return { org, mode, frx: frx / RAD, fry: fry / RAD, frz: frz / RAD, fscx, fscy, fax: sh / H * (fscy / fscx), dist: d,
      pos: { x: org.x + left + W * col / 2, y: org.y + top + H * (2 - row) / 2 }, w: o.w, h: o.h, rows, an: o.an };
  }
  // ---------- a line's own perspective: read from its tags, and written back ----------
  // the leading blocks as one, and the rest
  function leadOf(line) {
    const s = String(line || '').trim();
    if (s[0] === '\\' && !/[{}]/.test(s)) return { lead: s, rest: '' };
    let lead = '', i = 0, m;
    while ((m = s.slice(i).match(/^\{(\\[^{}]*|)\}\s*/)) && (i + m[0].length === s.length || m[0].endsWith('}'))) { lead += m[1]; i += m[0].length; }
    return { lead, rest: s.slice(i) };
  }
  // st: the style ({ size, font, bold, italic, scaleX, spacing }); info: the line's { an, marginL, marginR, marginV };
  // view: { resX, resY, dist }; measure(text, font, size, bold, italic): a text's width
  function perspRead(line, st, info, view, measure) {
    const { lead, rest } = leadOf(line), own = ftNoTransforms(lead);
    if (/\\move\(/.test(own)) return { error: 'Die Zeile hat eine Bewegung (\\move): Perspektive geht nur mit fester Position.' };
    if ([...lead.matchAll(/\\t\((?:[^()]|\([^()]*\))*\)/g)].some(m => /\\(?:fr|fsc|fa[xy]|fs)/.test(m[0]))) return { error: 'Die Zeile hat \\t-Übergänge auf Drehung oder Größe.' };
    if (/\{[^{}]*\\(?:fr[xyz\d-]|fsc|fa[xy]|org|pos|move|r)/.test(rest)) return { error: 'Drehung, Größe oder \\r mitten im Text: geht hier nicht (einen Verlauf zuerst entfernen).' };
    const last = (re, d) => { const a = [...own.matchAll(re)]; return a.length ? Number(a[a.length - 1][1]) : d; };
    const xy = re => { const m = own.match(re); return m ? { x: Number(m[1]), y: Number(m[2]) } : null; };
    const t = { an: Number((own.match(/\\an(\d)/) || [])[1]) || info.an || 2, frx: last(/\\frx(-?[\d.]+)/g, 0), fry: last(/\\fry(-?[\d.]+)/g, 0),
      frz: last(/\\frz?(-?[\d.]+)/g, 0), fscx: last(/\\fscx([\d.]+)/g, st.scaleX || 100), fscy: last(/\\fscy([\d.]+)/g, 100),
      fax: last(/\\fax(-?[\d.]+)/g, 0), fay: last(/\\fay(-?[\d.]+)/g, 0), dist: view.dist, rows: 1 };
    const p = last(/\\p(\d+)/g, 0);
    if (p > 0) {
      if (!/^\s*m[\smnl\d.-]*$/i.test(rest)) return { error: 'Nur gerade Zeichnungen (m, n, l) gehen hier.' };
      const n = (rest.match(/-?[\d.]+/g) || []).map(Number), k = 2 ** (p - 1);
      const xs = n.filter((v, i) => i % 2 === 0), ys = n.filter((v, i) => i % 2 === 1);
      if (Math.min(...xs) !== 0 || Math.min(...ys) !== 0) return { error: 'Die Zeichnung beginnt nicht bei 0,0.' };
      t.w = Math.max(...xs) / k; t.h = Math.max(...ys) / k;
    } else {
      const text = rest || String(info.body || '');
      const s = { font: st.font, size: st.size || 20, bold: !!st.bold, italic: !!st.italic, sp: st.spacing || 0 };
      const set = b => {
        b = ftNoTransforms(b);
        const g = re => { const a = [...b.matchAll(re)]; return a.length ? a[a.length - 1][1] : null; };
        let v;
        if ((v = g(/\\fn([^\\}]*)/g)) !== null) s.font = v.trim() || st.font;
        if ((v = g(/\\fs(?![a-z])([\d.]+)/g)) !== null) s.size = Number(v) || st.size;
        if ((v = g(/\\b(\d+)/g)) !== null) s.bold = v !== '0';
        if ((v = g(/\\i(\d)/g)) !== null) s.italic = v !== '0';
        if ((v = g(/\\fsp(-?[\d.]+)/g)) !== null) s.sp = Number(v);
      };
      set(lead);
      const rows = [{ w: 0, h: 0 }];
      for (const bit of text.split(/(\{[^{}]*\}|\\N)/)) {
        if (!bit) continue;
        if (bit === '\\N') { rows.push({ w: 0, h: 0 }); continue; }
        if (bit[0] === '{') { set(bit); continue; }
        const x = bit.replace(/\\h/g, '\u00a0').replace(/\\n/g, ' '), r = rows[rows.length - 1];
        r.w += measure(x, s.font, s.size, s.bold, s.italic) + s.sp * [...x].length;
        r.h = Math.max(r.h, s.size);
      }
      t.rows = rows.length;
      t.w = Math.max(...rows.map(r => r.w));
      t.h = rows.reduce((a, r) => a + (r.h || s.size / 2), 0);
    }
    if (!(t.w > 0) || !(t.h > 0) || !(t.fscx > 0) || !(t.fscy > 0)) return { error: 'Die Zeile hat keinen Text.' };
    const col = (t.an - 1) % 3, row = Math.floor((t.an - 1) / 3);
    const mg = (a, b) => (info[a] ? info[a] : st[a] || b);
    t.pos = xy(/\\pos\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)/) || { x: col === 0 ? mg('marginL', 20) : col === 2 ? view.resX - mg('marginR', 20) : view.resX / 2,
      y: row === 2 ? mg('marginV', 20) : row === 1 ? view.resY / 2 : view.resY - mg('marginV', 20) };
    t.hasOrg = xy(/\\org\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)/);
    t.org = t.hasOrg || t.pos;
    return { t };
  }
  const PERSP_TAGS = /\\(?:fr[xyz]?-?[\d.]+|fsc[xy][\d.]+|fa[xy]-?[\d.]+|(?:org|pos)\([^)]*\))/g;
  // the line with the tags of t (null: without rotation, shear, scale and \org)
  function perspWrite(line, t) {
    const { lead, rest } = leadOf(line);
    const keep = t ? PERSP_TAGS : /\\(?:fr[xyz]?-?[\d.]+|fsc[xy][\d.]+|fa[xy]-?[\d.]+|org\([^)]*\))/g;
    let out = '', i = 0, cut = -1;
    for (const m of lead.matchAll(/\\t\((?:[^()]|\([^()]*\))*\)/g)) {
      out += lead.slice(i, m.index).replace(keep, '');
      if (cut < 0) cut = out.length;
      out += m[0];
      i = m.index + m[0].length;
    }
    out += lead.slice(i).replace(keep, '');
    if (cut < 0) cut = out.length;
    let add = '';
    if (t) {
      const n = num2, turned = ['frx', 'fry', 'frz'].some(k => n(t[k]) !== '0');
      add = `\\pos(${n(t.pos.x)},${n(t.pos.y)})` + (turned && (n(t.org.x) !== n(t.pos.x) || n(t.org.y) !== n(t.pos.y)) ? `\\org(${n(t.org.x)},${n(t.org.y)})` : '') +
        ['frz', 'frx', 'fry'].filter(k => n(t[k]) !== '0').map(k => '\\' + k + n(t[k])).join('') +
        `\\fscx${n(t.fscx)}\\fscy${n(t.fscy)}` + (n(t.fax, 4) !== '0' ? `\\fax${n(t.fax, 4)}` : '');
    }
    out = out.slice(0, cut) + add + out.slice(cut);
    return (out ? '{' + out + '}' : '') + rest;
  }

  const api = { gradientChars, ungradient, perspDist, perspQuad, quadMap, quadAt, quadInv, quadOk, perspOrg, perspSolve, perspRead, perspWrite, clipLines, keyMatch, upperLines, freeTextOf, freeRowsHtml, ooonaTextOf, trimEdgeHtml, freeSync, dashLines, unbreakLines, typoFree, assHighlight, autobreakWords, autobreakLines, shiftBreakLines, stutterLines, styleLook, runsOf, tagworks, twLetters, twAutoLetterDur, keyCombo, keyLabel, ooonaCombo, typingCombo, GRID_KEYS, gridKeyMap, normText, isAssText, eventLines, assDoc,
    shiftItems, rowsFor, typoAss, typoString, typoLines, endsIncomplete, ellipsisLines, longSingle, plainOf, encode, decode,
    STYLES, PLACEHOLDER, topDef, assColor, lineItalic, setLineItalic, isTop, SCREEN_LINES, splitAssColumn, joinAssColumn, assSetStyle, zoneAn, assPinAn };
  root.CRMakrosCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
