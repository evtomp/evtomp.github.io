// Builds a PDF of part of the page in the browser: real, selectable text and vector charts, no libraries.
//
// How: the nodes are laid out in a hidden frame exactly as wide as the printable part of an A4 page, with the page's
// own print styles and the one font that is embedded in the PDF. Every character is then drawn where the browser put
// it, so right-to-left text, wrapping and tables come out as laid out, and this file needs no layout or bidi code.
// Loaded only when someone downloads a PDF.

const PX = 0.75;                                   // PDF points per CSS pixel
const PAGE_W = 595.28, PAGE_H = 841.89, MARGIN = 34; // A4 and 12 mm margins, in points
export const CONTENT_W = Math.round((PAGE_W - 2 * MARGIN) / PX); // 703 px
const CONTENT_H = (PAGE_H - 2 * MARGIN) / PX;      // about 1032 px
const SVGNS = 'http://www.w3.org/2000/svg';
const SKIP = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/; // direction marks and isolates: no glyph
const MIRROR = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', '«': '»', '»': '«' };
// Elements a page break must not cut through.
const ATOMS = 'tr, .tile, .legend, .chart, .lever, .of-row, .explain dl > div, .disclaimer, h1, h2, h3, p, li, .field, .card-head,' +
  ' #chart-card, #wi-chart-card, #of-chart-card';

const n2 = v => +v.toFixed(2);
const hex4 = n => n.toString(16).padStart(4, '0');

// ---------- Font ----------
// Reads what the PDF needs from a TrueType file: metrics, advance widths and the Unicode → glyph map.
export async function loadFont(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`font ${res.status}`);
  const buf = await res.arrayBuffer();
  const v = new DataView(buf);
  const tab = {};
  for (let i = 0, n = v.getUint16(4); i < n; i++) {
    const p = 12 + 16 * i;
    tab[String.fromCharCode(v.getUint8(p), v.getUint8(p + 1), v.getUint8(p + 2), v.getUint8(p + 3))] = v.getUint32(p + 8);
  }
  const upm = v.getUint16(tab.head + 18);
  const nH = v.getUint16(tab.hhea + 34), nG = v.getUint16(tab.maxp + 4);
  const adv = new Uint16Array(nG);
  for (let g = 0; g < nG; g++) adv[g] = v.getUint16(tab.hmtx + 4 * Math.min(g, nH - 1));
  const cmap = new Map();
  for (let i = 0, c = tab.cmap, n = v.getUint16(c + 2); i < n; i++) {
    const off = c + v.getUint32(c + 8 + 8 * i);
    if (v.getUint16(c + 4 + 8 * i) !== 3 || v.getUint16(c + 6 + 8 * i) !== 1 || v.getUint16(off) !== 4) continue;
    const seg2 = v.getUint16(off + 6), ends = off + 14, starts = ends + seg2 + 2, deltas = starts + seg2, ranges = deltas + seg2;
    for (let s = 0; s < seg2; s += 2) {
      const end = v.getUint16(ends + s), start = v.getUint16(starts + s), delta = v.getInt16(deltas + s), ro = v.getUint16(ranges + s);
      for (let ch = start; ch <= end && ch < 0xFFFF; ch++) {
        let g = ro ? v.getUint16(ranges + s + ro + 2 * (ch - start)) : ch;
        if (ro && !g) continue;
        g = (g + delta) & 0xFFFF;
        if (g) cmap.set(ch, g);
      }
    }
    break;
  }
  return {
    buf, upm, adv, cmap,
    bbox: [36, 38, 40, 42].map(o => v.getInt16(tab.head + o)),
    ascent: v.getInt16(tab.hhea + 4), descent: v.getInt16(tab.hhea + 6),
    cap: v.getUint16(tab['OS/2']) >= 2 ? v.getInt16(tab['OS/2'] + 88) : v.getInt16(tab.hhea + 4),
  };
}

// ---------- Snapshot ----------
// Copies nodes for the PDF while the page still holds its current values: fields become plain boxes with their text.
export function snapshot(nodes) {
  return nodes.map(node => {
    const copy = node.cloneNode(true);
    const from = node.querySelectorAll('input, select'), to = copy.querySelectorAll('input, select');
    to.forEach((el, i) => {
      const src = from[i];
      if (src.type === 'radio') { el.toggleAttribute('checked', src.checked); return; }
      const box = document.createElement('span');
      if (src.type === 'checkbox') {
        box.className = 'pdf-switch' + (src.checked ? ' on' : '');
        box.append(document.createElement('i'));
      } else {
        box.className = 'pdf-field' + (src.getAttribute('aria-invalid') === 'true' ? ' bad' : '');
        box.textContent = src.tagName === 'SELECT' ? (src.selectedOptions[0] || {}).textContent || '' : src.value;
      }
      el.replaceWith(box);
    });
    copy.querySelectorAll('.sr-only').forEach(el => el.remove());
    return copy;
  });
}

// The page's styles, with its print rules applied as if printing.
function pageCss() {
  const out = [];
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) {
      if (rule.media && rule.media.mediaText === 'print') for (const r of rule.cssRules) out.push(r.cssText);
      else out.unshift(rule.cssText);
    }
  }
  return out.join('\n') + `
    html, body, body * { font-family: PdfSans !important; font-synthesis: none !important; } /* one font, no faux bold: widths match the PDF */
    body { margin: 0; background: #fff; }
    .wrap { width: ${CONTENT_W}px; }
    .pdf-field { display: flex; align-items: center; min-width: 0; height: 32px; padding: 0 12px; overflow: hidden; white-space: nowrap;
      border: 1px solid var(--field-border); border-radius: 8px; background: var(--surface); color: var(--text); font-size: .875rem; }
    .pdf-field.bad { border-color: var(--danger); }
    .pdf-switch { position: relative; flex: none; width: 44px; height: 24px; border-radius: 12px; background: var(--field-border); }
    .pdf-switch.on { background: var(--accent); }
    .pdf-switch i { position: absolute; top: 3px; inset-inline-start: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; }
    .pdf-switch.on i { inset-inline-start: 23px; }`;
}

// ---------- Drawing ----------
function rgb(s) {
  const m = s && s.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  const a = p.length > 3 ? p[3] : 1;
  if (a < 0.02) return null;
  return p.slice(0, 3).map(c => n2((a * c + (1 - a) * 255) / 255)).join(' '); // blended over white paper
}

function roundRect(x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  if (!r) return `${n2(x)} ${n2(y)} ${n2(w)} ${n2(h)} re`;
  const k = r * 0.4477, X = x + w, Y = y + h, p = (...a) => a.map(n2).join(' ');
  return `${p(x + r, y)} m ${p(X - r, y)} l ${p(X - k, y, X, y + k, X, y + r)} c ${p(X, Y - r)} l ${p(X, Y - k, X - k, Y, X - r, Y)} c ` +
    `${p(x + r, Y)} l ${p(x + k, Y, x, Y - k, x, Y - r)} c ${p(x, y + r)} l ${p(x, y + k, x + k, y, x + r, y)} c h`;
}

// SVG path data (absolute M L H V Q C Z, as the charts write it) to PDF path operators.
function svgPath(d, X, Y) {
  const t = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g) || [];
  const out = [];
  let i = 0, cmd = '', x = 0, y = 0, x0 = 0, y0 = 0;
  const num = () => parseFloat(t[i++]);
  const pt = (a, b) => `${n2(X(a))} ${n2(Y(b))}`;
  while (i < t.length) {
    if (/[A-Za-z]/.test(t[i])) cmd = t[i++];
    if (cmd === 'M') { x = x0 = num(); y = y0 = num(); out.push(`${pt(x, y)} m`); cmd = 'L'; }
    else if (cmd === 'L') { x = num(); y = num(); out.push(`${pt(x, y)} l`); }
    else if (cmd === 'H') { x = num(); out.push(`${pt(x, y)} l`); }
    else if (cmd === 'V') { y = num(); out.push(`${pt(x, y)} l`); }
    else if (cmd === 'Q') {
      const qx = num(), qy = num(), ex = num(), ey = num();
      out.push(`${pt(x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y))} ${pt(ex + 2 / 3 * (qx - ex), ey + 2 / 3 * (qy - ey))} ${pt(ex, ey)} c`);
      x = ex; y = ey;
    } else if (cmd === 'C') {
      const a = [num(), num(), num(), num(), num(), num()];
      out.push(`${pt(a[0], a[1])} ${pt(a[2], a[3])} ${pt(a[4], a[5])} c`);
      x = a[4]; y = a[5];
    } else if (cmd === 'Z' || cmd === 'z') { out.push('h'); x = x0; y = y0; cmd = ''; }
    else i++;
  }
  return out.join(' ');
}

function collect(doc, win, font) {
  const ops = [];   // { y0, y1, s }: PDF operators in page pixels; y0 = -Infinity marks clipping that every page needs
  const used = new Map([[font.cmap.get(32) || 0, ' ']]);
  const add = (y0, y1, s) => ops.push({ y0, y1, s });
  const base = (top, h) => top + h * font.ascent / (font.ascent - font.descent);

  // ▲ ▼ ← → ✓ ✕ are not in the font: drawn as shapes in the box the browser gave the character.
  function symbol(ch, r, size, col) {
    const cx = r.left + r.width / 2, cy = base(r.top, r.height) - size * 0.33, s = size * 0.3, p = (...a) => a.map(n2).join(' ');
    let path = null, stroke = null;
    if (ch === '▲') path = `${p(cx, cy - s)} m ${p(cx + s, cy + s * 0.75)} l ${p(cx - s, cy + s * 0.75)} l h f`;
    else if (ch === '▼') path = `${p(cx, cy + s)} m ${p(cx + s, cy - s * 0.75)} l ${p(cx - s, cy - s * 0.75)} l h f`;
    else if (ch === '→' || ch === '←') {
      const dir = ch === '→' ? 1 : -1, a = cx - dir * s * 1.3, b = cx + dir * s * 1.3;
      stroke = `${p(a, cy)} m ${p(b, cy)} l ${p(b - dir * s * 0.7, cy - s * 0.6)} m ${p(b, cy)} l ${p(b - dir * s * 0.7, cy + s * 0.6)} l S`;
    } else if (ch === '✓') stroke = `${p(cx - s, cy)} m ${p(cx - s * 0.3, cy + s * 0.7)} l ${p(cx + s, cy - s * 0.8)} l S`;
    else if (ch === '✕') stroke = `${p(cx - s * 0.7, cy - s * 0.7)} m ${p(cx + s * 0.7, cy + s * 0.7)} l ${p(cx + s * 0.7, cy - s * 0.7)} m ${p(cx - s * 0.7, cy + s * 0.7)} l S`;
    if (path) add(r.top, r.bottom, `${col} rg ${path}`);
    if (stroke) add(r.top, r.bottom, `${col} RG ${n2(size * 0.08)} w [] 0 d 1 J ${stroke} 0 J`);
  }

  // chars: [{ ch, r }] in reading order, r in page pixels. Neighbouring characters the browser drew side by side
  // become one run, written left to right; a run that reads right to left is reversed, with its brackets mirrored.
  function textRuns(chars, size, col, bold) {
    const runs = [];
    let run = null;
    chars.forEach((c, i) => {
      const g = font.cmap.get(c.ch.charCodeAt(0));
      if (!g) { run = null; symbol(c.ch, c.r, size, col); return; }
      const r = c.r;
      if (run && Math.abs(r.top - run.top) < 0.6) {
        const ltr = Math.abs(r.left - run.right) < 0.75, rtl = Math.abs(r.right - run.left) < 0.75;
        if (!run.dir && (ltr || rtl)) run.dir = ltr ? 1 : -1;
        if ((run.dir === 1 && ltr) || (run.dir === -1 && rtl)) {
          run.items.push({ ch: c.ch, g, i });
          run.left = Math.min(run.left, r.left); run.right = Math.max(run.right, r.right);
          return;
        }
      }
      run = { top: r.top, h: r.height, left: r.left, right: r.right, dir: 0, items: [{ ch: c.ch, g, i }] };
      runs.push(run);
    });
    // A bracket on its own still mirrors if it reads right to left: it then sits left of the character before it.
    const rtlAt = i => (i > 0 && chars[i].r.right <= chars[i - 1].r.left + 0.75) || (i === 0 && chars[1] && chars[1].r.right <= chars[0].r.left + 0.75);
    for (const run of runs) {
      let items = run.items;
      if (run.dir === -1) items = items.slice().reverse();
      const glyphs = items.map(it => {
        const m = MIRROR[it.ch];
        const ch = m && (run.dir === -1 || (!run.dir && rtlAt(it.i))) ? m : it.ch;
        const g = font.cmap.get(ch.charCodeAt(0)) || it.g;
        if (!used.has(g)) used.set(g, ch);
        return g;
      });
      const w = glyphs.reduce((a, g) => a + font.adv[g], 0) * size / font.upm;
      const tc = (run.right - run.left - w) / glyphs.length; // match the browser's width exactly
      add(run.top, run.top + run.h, `BT /F1 ${n2(size)} Tf ${Math.abs(tc) > 0.01 ? n2(tc) : 0} Tc ${col} rg ` +
        (bold ? `2 Tr ${n2(size * 0.035)} w ${col} RG ` : '0 Tr ') +
        `1 0 0 -1 ${n2(run.left)} ${n2(base(run.top, run.h))} Tm <${glyphs.map(hex4).join('')}> Tj ET`);
    }
  }

  function text(node, cs) {
    const s = node.data;
    if (!s.trim()) return;
    const range = doc.createRange();
    const chars = [];
    for (let i = 0; i < s.length; i++) {
      if (SKIP.test(s[i])) continue;
      range.setStart(node, i); range.setEnd(node, i + 1);
      const r = range.getClientRects()[0];
      if (r && r.width > 0.01) chars.push({ ch: /\s/.test(s[i]) ? ' ' : s[i], r });
    }
    if (chars.length) textRuns(chars, parseFloat(cs.fontSize), rgb(cs.color) || '0 0 0', parseInt(cs.fontWeight, 10) >= 600);
  }

  function box(el, cs, r) {
    const rad = parseFloat(cs.borderTopLeftRadius) || 0;
    const bg = rgb(cs.backgroundColor);
    if (bg) add(r.top, r.bottom, `${bg} rg ${roundRect(r.left, r.top, r.width, r.height, rad)} f`);
    const sides = ['Top', 'Right', 'Bottom', 'Left'].map(k => {
      const w = parseFloat(cs[`border${k}Width`]) || 0, st = cs[`border${k}Style`];
      return { w, c: w && st !== 'none' && st !== 'hidden' ? rgb(cs[`border${k}Color`]) : null, dashed: st === 'dashed' };
    });
    if (sides.every(s => s.c && s.w === sides[0].w && s.c === sides[0].c && !s.dashed)) {
      const w = sides[0].w;
      add(r.top, r.bottom, `${sides[0].c} RG ${n2(w)} w [] 0 d ${roundRect(r.left + w / 2, r.top + w / 2, r.width - w, r.height - w, rad - w / 2)} S`);
    } else {
      sides.forEach((s, i) => {
        if (!s.c) return;
        const [x, y, w, h] = [[r.left, r.top, r.width, s.w], [r.right - s.w, r.top, s.w, r.height],
          [r.left, r.bottom - s.w, r.width, s.w], [r.left, r.top, s.w, r.height]][i];
        if (s.dashed) {
          const horiz = i % 2 === 0, m = s.w / 2;
          const line = horiz ? `${n2(x)} ${n2(y + m)} m ${n2(x + w)} ${n2(y + m)} l` : `${n2(x + m)} ${n2(y)} m ${n2(x + m)} ${n2(y + h)} l`;
          add(r.top, r.bottom, `${s.c} RG ${n2(s.w)} w [${n2(s.w * 2)} ${n2(s.w)}] 0 d ${line} S [] 0 d`);
        } else add(r.top, r.bottom, `${s.c} rg ${n2(x)} ${n2(y)} ${n2(w)} ${n2(h)} re f`);
      });
    }
    // An inset ring drawn with box-shadow (the highlighted scenario cards) adds to the border.
    const ring = cs.boxShadow.match(/(rgba?\([^)]*\)) 0px 0px 0px ([\d.]+)px inset/);
    if (ring && rgb(ring[1])) {
      const w = parseFloat(ring[2]), b = sides[0].w;
      add(r.top, r.bottom, `${rgb(ring[1])} RG ${n2(w)} w [] 0 d ${roundRect(r.left + b + w / 2, r.top + b + w / 2, r.width - 2 * b - w, r.height - 2 * b - w, rad - b - w / 2)} S`);
    }
  }

  function svg(el) {
    const b = el.getBoundingClientRect(), vb = el.viewBox.baseVal;
    if (!vb || !vb.width || !b.width) return;
    const k = b.width / vb.width;
    const X = x => b.left + (x - vb.x) * k, Y = y => b.top + (y - vb.y) * k;
    for (const e of el.querySelectorAll('line, path, rect, circle, text')) {
      const cs = win.getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const tag = e.tagName.toLowerCase();
      if (tag === 'text') {
        const chars = [], s = e.textContent;
        for (let i = 0; i < s.length; i++) {
          if (SKIP.test(s[i])) continue;
          let x;
          try { x = e.getExtentOfChar(i); } catch { continue; }
          if (x.width > 0.01) chars.push({ ch: s[i] === ' ' ? ' ' : s[i], r: { left: X(x.x), right: X(x.x + x.width), top: Y(x.y), height: x.height * k, bottom: Y(x.y + x.height) } });
        }
        if (chars.length) textRuns(chars, parseFloat(cs.fontSize) * k, rgb(cs.fill) || '0 0 0', parseInt(cs.fontWeight, 10) >= 600);
        continue;
      }
      const a = n => parseFloat(e.getAttribute(n)) || 0;
      let path;
      if (tag === 'line') path = `${n2(X(a('x1')))} ${n2(Y(a('y1')))} m ${n2(X(a('x2')))} ${n2(Y(a('y2')))} l`;
      else if (tag === 'path') path = svgPath(e.getAttribute('d') || '', X, Y);
      else if (tag === 'rect') path = roundRect(X(a('x')), Y(a('y')), a('width') * k, a('height') * k, a('rx') * k);
      else path = roundRect(X(a('cx') - a('r')), Y(a('cy') - a('r')), 2 * a('r') * k, 2 * a('r') * k, a('r') * k);
      const fill = tag === 'line' ? null : rgb(cs.fill), stroke = rgb(cs.stroke);
      const sw = (parseFloat(cs.strokeWidth) || 1) * k;
      const dash = cs.strokeDasharray && cs.strokeDasharray !== 'none' ? cs.strokeDasharray.split(/[\s,]+/).map(v => n2(parseFloat(v) * k)).join(' ') : '';
      if (!fill && !stroke) continue;
      const bb = e.getBBox();
      add(Y(bb.y) - sw, Y(bb.y + bb.height) + sw, (fill ? `${fill} rg ` : '') + (stroke ? `${stroke} RG ${n2(sw)} w [${dash}] 0 d 1 j ` : '') +
        `${path} ${fill && stroke ? 'B' : fill ? 'f' : 'S'}`);
    }
  }

  (function walk(el) {
    const cs = win.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    if (el.namespaceURI === SVGNS) { svg(el); return; }
    const r = el.getBoundingClientRect();
    if (r.width && r.height) box(el, cs, r);
    const clip = cs.overflowX !== 'visible' && r.width && r.height;
    if (clip) add(-Infinity, Infinity, `q ${roundRect(r.left, r.top, r.width, r.height, parseFloat(cs.borderTopLeftRadius) || 0)} W n`);
    for (const n of el.childNodes) {
      if (n.nodeType === 3) text(n, cs);
      else if (n.nodeType === 1) walk(n);
    }
    if (clip) add(-Infinity, Infinity, 'Q');
  })(doc.body);
  return { ops, used };
}

// Page breaks: as much as fits, but never through a row, a tile, a chart or a line of text. A table that goes on
// to the next page gets its header again there.
function paginate(doc) {
  const rect = el => el.getBoundingClientRect();
  const atoms = [...doc.querySelectorAll(ATOMS)].map(el => {
    const r = rect(el);
    let bottom = r.bottom;
    // A heading stays with the start of what follows it.
    if (/^(H2|H3)$/.test(el.tagName) || el.classList.contains('card-head')) {
      const next = el.nextElementSibling;
      if (next) bottom = Math.max(bottom, Math.min(rect(next).bottom, rect(next).top + 60));
    }
    return { top: r.top, bottom };
  }).filter(a => a.bottom > a.top);
  const heads = [...doc.querySelectorAll('table')].filter(t => t.tHead && rect(t).height)
    .map(t => ({ top: rect(t.tHead).top, bottom: rect(t.tHead).bottom, end: rect(t).bottom }));
  const end = rect(doc.querySelector('.wrap')).bottom;
  const pages = [];
  for (let y0 = 0; y0 < end - 1;) {
    const head = heads.find(h => h.bottom <= y0 + 0.5 && y0 < h.end - 1) || null;
    const room = CONTENT_H - (head ? head.bottom - head.top : 0);
    let y1 = y0 + room;
    if (y1 >= end) y1 = end;
    else {
      for (let moved = true; moved;) {
        moved = false;
        for (const a of atoms) if (a.top < y1 - 0.5 && a.bottom > y1 + 0.5 && a.top > y0 + 1) { y1 = a.top; moved = true; }
      }
      if (y1 < y0 + 40) y1 = y0 + room; // something taller than a page: cut it
    }
    pages.push({ y0, y1, head });
    y0 = y1;
  }
  return pages;
}

// ---------- PDF file ----------
async function deflate(bytes) {
  if (typeof CompressionStream !== 'function') return null;
  const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
async function stream(dict, data) {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const z = await deflate(bytes);
  return z ? { dict: `${dict} /Filter /FlateDecode /Length ${z.length}`, data: z } : { dict: `${dict} /Length ${bytes.length}`, data: bytes };
}
const utf16 = s => 'FEFF' + [...s].map(c => {
  const u = c.codePointAt(0);
  return u > 0xFFFF ? hex4(0xD800 + ((u - 0x10000) >> 10)) + hex4(0xDC00 + ((u - 0x10000) & 0x3FF)) : hex4(u);
}).join('').toUpperCase();

function file(objs, root, info) {
  const enc = new TextEncoder(), parts = [], offs = [];
  let len = 0;
  const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  put('%PDF-1.7\n%\u00e2\u00e3\n');
  objs.forEach((o, i) => {
    offs.push(len);
    put(`${i + 1} 0 obj\n`);
    if (typeof o === 'string') put(o);
    else { put(`<< ${o.dict} >>\nstream\n`); put(o.data); put('\nendstream'); }
    put('\nendobj\n');
  });
  const xref = len;
  put(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  put(`trailer\n<< /Size ${objs.length + 1} /Root ${root} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

// ---------- Entry point ----------
// nodes: from snapshot(). Returns the PDF as a Blob.
export async function makePdf({ nodes, font, title, lang, dir }) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = `position:fixed;top:0;left:${-CONTENT_W - 200}px;width:${CONTENT_W}px;height:400px;border:0;visibility:hidden;pointer-events:none`;
  document.body.append(frame);
  try {
    const doc = frame.contentDocument, win = frame.contentWindow;
    doc.open();
    doc.write(`<!DOCTYPE html><html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"></head><body><div class="wrap"></div></body></html>`);
    doc.close();
    const style = doc.createElement('style');
    style.textContent = pageCss();
    doc.head.append(style);
    // One face for every weight: bold text keeps the regular widths, and is drawn thicker in the PDF.
    const face = new win.FontFace('PdfSans', font.buf.slice(0), { weight: '1 1000' });
    await face.load();
    doc.fonts.add(face);
    doc.querySelector('.wrap').append(...nodes.map(n => doc.adoptNode(n)));
    await doc.fonts.ready;

    const { ops, used } = collect(doc, win, font);
    const pages = paginate(doc);

    const objs = [];
    const add = o => { objs.push(o); return objs.length; };
    const reserve = () => add(null);
    const catalog = reserve(), pagesObj = reserve(), fontObj = reserve();
    const kids = [];
    const band = (y0, y1) => ops.filter(o => o.y0 === -Infinity || (o.y1 > y0 && o.y0 < y1)).map(o => o.s).join('\n');
    for (const [i, p] of pages.entries()) {
      const hh = p.head ? p.head.bottom - p.head.top : 0;
      let s = `q ${PX} 0 0 ${-PX} ${MARGIN} ${n2(PAGE_H - MARGIN)} cm\n`;
      if (p.head) s += `q 0 0 ${CONTENT_W} ${n2(hh)} re W n 1 0 0 1 0 ${n2(-p.head.top)} cm\n${band(p.head.top, p.head.bottom)}\nQ\n`;
      s += `q 0 ${n2(hh)} ${CONTENT_W} ${n2(p.y1 - p.y0)} re W n 1 0 0 1 0 ${n2(hh - p.y0)} cm\n${band(p.y0, p.y1)}\nQ\n`;
      // Page number, centred under the content.
      const label = `${i + 1} / ${pages.length}`, size = 9;
      const gs = [...label].map(c => font.cmap.get(c.charCodeAt(0)) || 0);
      gs.forEach((g, j) => { if (!used.has(g)) used.set(g, label[j]); });
      const w = gs.reduce((a, g) => a + font.adv[g], 0) * size / font.upm;
      s += `BT /F1 ${size} Tf 0 Tc 0 Tr 0.4 0.4 0.4 rg 1 0 0 -1 ${n2((CONTENT_W - w) / 2)} ${n2(CONTENT_H + 24)} Tm <${gs.map(hex4).join('')}> Tj ET\nQ`;
      const contents = add(await stream('', s));
      kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${fontObj} 0 R >> >> /Contents ${contents} 0 R >>`));
    }

    // The font: the whole (already small) file, the widths of the glyphs used, and their Unicode text for copy and search.
    const k = 1000 / font.upm, sc = v => Math.round(v * k);
    const gids = [...used.keys()].sort((a, b) => a - b);
    const bf = gids.map(g => `<${hex4(g)}> <${utf16(used.get(g)).slice(4)}>`);
    let cmap = '/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def ' +
      '/CMapName /Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange\n';
    for (let i = 0; i < bf.length; i += 100) cmap += `${bf.slice(i, i + 100).length} beginbfchar\n${bf.slice(i, i + 100).join('\n')}\nendbfchar\n`;
    cmap += 'endcmap CMapName currentdict /CMap defineresource pop end end';
    const name = 'NotoSansHebrew-Regular';
    const fontFile = add(await stream(`/Length1 ${font.buf.byteLength}`, new Uint8Array(font.buf)));
    const desc = add(`<< /Type /FontDescriptor /FontName /${name} /Flags 32 /FontBBox [${font.bbox.map(sc).join(' ')}] /ItalicAngle 0 ` +
      `/Ascent ${sc(font.ascent)} /Descent ${sc(font.descent)} /CapHeight ${sc(font.cap)} /StemV 80 /FontFile2 ${fontFile} 0 R >>`);
    const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> ` +
      `/FontDescriptor ${desc} 0 R /CIDToGIDMap /Identity /DW ${sc(font.adv[0])} /W [${gids.map(g => `${g} [${sc(font.adv[g])}]`).join(' ')}] >>`);
    const toUni = add(await stream('', cmap));
    objs[fontObj - 1] = `<< /Type /Font /Subtype /Type0 /BaseFont /${name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${toUni} 0 R >>`;
    objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map(n => `${n} 0 R`).join(' ')}] /Count ${kids.length} >>`;
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R /Lang (${lang}) /ViewerPreferences << /DisplayDocTitle true >> >>`;
    const d = new Date(), z = x => String(x).padStart(2, '0');
    const info = add(`<< /Title <${utf16(title)}> /Producer (www.utnet.info) /CreationDate (D:${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}) >>`);
    return file(objs, catalog, info);
  } finally {
    frame.remove();
  }
}
