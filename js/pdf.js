/*
 * js/pdf.js: documents for the phone app, a port of the PC pdf_fill.py (all A4, Helvetica).
 * Vendor libs (load before this file): jsPDF 4.2.1 (vendor/jspdf.umd.min.js),
 * jspdf-autotable 5.0.9 (vendor/jspdf.plugin.autotable.min.js), pdf-lib 1.17.1 (vendor/pdf-lib.min.js).
 *
 * Classic script: sets globalThis.PDF. Every builder is async and returns a Blob (application/pdf).
 * Canvas-style helpers take reportlab coordinates (y up from the page bottom) so the numbers match
 * pdf_fill.py; the flowing documents (agreement, return note, receipt, GRN, statement, voucher, profit)
 * use a small flow engine with top-down y and autotable for the tables.
 * jsPDF's standard fonts are WinAnsi: text goes through W(), which maps "—", "•", curly quotes etc.
 * to their WinAnsi bytes ("·" and "×" are Latin-1 already) and anything else outside WinAnsi to "?".
 */
(function () {
  'use strict';
  const G = globalThis;
  const PAGE_W = 595.2755905511812, PAGE_H = 841.8897637795277;
  const M = 45, HEADER_H = 120;
  const BRAND = [0.827, 0.114, 0.141];   // #D31D24
  const HEADER = [0.04, 0.04, 0.05];     // near-black header band
  const WHITE = [1, 1, 1];
  const GRID = [0.82, 0.82, 0.82], LABEL_BG = [0.95, 0.96, 0.97];
  const WARRANTY_KM = '20,000';
  const LINE = '____________________________';
  const LHF = 11 / 8.5;                  // table cell leading / font size (reportlab _CELL)
  const LOGO = './img/logo_invoice.jpg', AV_LOGO = './img/autovillage.png', PDI_TEMPLATE = './templates/PDI.pdf';

  // ---------------------------------------------------------------- assets
  let loader = async (path) => {
    const r = await fetch(path);
    if (!r.ok) throw new Error(`Could not load ${path} (${r.status})`);
    return new Uint8Array(await r.arrayBuffer());
  };
  const cache = new Map();
  function asset(path) {
    if (!cache.has(path)) cache.set(path, loader(path).catch((e) => { cache.delete(path); throw e; }));
    return cache.get(path);
  }
  async function logo() {
    try { return await asset(LOGO); } catch (e) { return null; }   // falls back to the text logo
  }
  async function avLogo() {
    try { return await asset(AV_LOGO); } catch (e) { return null; }   // falls back to text
  }

  // ---------------------------------------------------------------- values
  const v = (x) => (x === null || x === undefined) ? '' : String(x).trim();
  const join = (parts, sep = ', ') => parts.map(v).filter(Boolean).join(sep);
  const num = (x) => { const n = Number(x || 0); return Number.isFinite(n) ? n : 0; };
  function money(n, dp = 0) {
    const x = Number(n ?? 0);
    if (!Number.isFinite(x)) return String(n);
    return x.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }
  const cents = (n) => money(n, 2);
  function qty(q) {
    if (q === null || q === undefined || q === '') return '';
    const n = Number(q);
    return Number.isFinite(n) ? String(n) : v(q);
  }
  const lineAmount = (price, total) => num(price) === 0 ? 'FREE' : money(total);
  const safe = (s) => String(s ?? '').replace(/[^\p{L}\p{N}]/gu, '_');
  const slug = (s) => safe(s).split('_').filter(Boolean).join('_') || 'vendor';
  const suffix = (copy) => copy === 'whatsapp' ? '_WhatsApp' : '';
  const esc = (s) => v(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad = (n) => String(n).padStart(2, '0');
  function toDate(x) {
    if (!x) return null;
    if (x instanceof Date) return x;
    const m = String(x).match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
    return m ? new Date(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) : null;
  }
  const dmy = (d) => `${pad(d.getDate())} ${MON[d.getMonth()]} ${d.getFullYear()}`;
  const dmyhm = (d) => `${dmy(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  function dateStr(s) {   // '2026-12-14' -> '14 Dec 2026' (anything else as given)
    const m = v(s).slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? dmy(new Date(+m[1], m[2] - 1, +m[3])) : v(s);
  }
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const branch = (st) => v(st.branch_name) || 'Prestige Bikes — Ehaliyagoda Branch';
  const legal = (st) => v(st.legal_name) || 'Auto Village';
  const legalLine = (st) => `Authorised by ${legal(st)}`;
  function contact(st) {
    const phone = v(st.branch_phone);
    return join([st.branch_address, phone ? `Tel: ${phone}` : ''], ' · ');
  }
  const waNote = (no) => `Computer-generated copy of ${no} — no signature required.`;
  const agreementNo = (inv) => v(inv).replace('EHL-', 'EHL-AGR-');
  const vehicleTitle = (b) => join([b.brand, b.model], ' ') + (v(b.year) ? ` (${v(b.year)})` : '');

  // amount in words (port of _lkr_words)
  const ONES = ('zero one two three four five six seven eight nine ten eleven twelve thirteen ' +
    'fourteen fifteen sixteen seventeen eighteen nineteen').split(' ');
  const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
  function words(n) {
    if (n < 20) return ONES[n];
    if (n < 100) return TENS[Math.floor(n / 10) - 2] + (n % 10 ? '-' + ONES[n % 10] : '');
    if (n < 1000) return ONES[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' ' + words(n % 100) : '');
    for (const [size, name] of [[1e9, 'billion'], [1e6, 'million'], [1000, 'thousand']]) {
      if (n >= size) return words(Math.floor(n / size)) + ' ' + name + (n % size ? ' ' + words(n % size) : '');
    }
  }
  function lkrWords(n) {
    const total = Math.round(num(n) * 100), abs = Math.abs(total);
    const rupees = Math.floor(abs / 100), c = abs % 100;
    let s = (total < 0 ? 'minus ' : '') + words(rupees) + (rupees === 1 ? ' rupee' : ' rupees');
    if (c) s += ` and ${pad(c)} cents`;
    return s[0].toUpperCase() + s.slice(1) + ' only';
  }

  // ---------------------------------------------------------------- WinAnsi text
  const WIN = {
    0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87,
    0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91,
    0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98,
    0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
  };
  // Exact Helvetica / Helvetica-Bold widths (Adobe core-font metrics, /1000) for bytes 32-126, 160-255 and the
  // WinAnsi 0x80-0x9F bytes above: jsPDF's built-in tables are rounded to 10 units, so long runs measured short
  // and a bold piece after normal text could swallow the space between them.
  const AFM_CODES = [...Array(95).keys()].map((i) => i + 32).concat([...Array(96).keys()].map((i) => i + 160));
  const afm = (list, extra) => { const t = { fof: 1000 }; list.split(',').forEach((w, i) => { t[AFM_CODES[i]] = +w; }); return Object.assign(t, extra); };
  const AFM = {
    normal: afm('278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500', {128:278,130:278,131:278,132:278,133:278,134:278,135:278,136:278,137:278,138:278,139:278,140:278,142:278,145:278,146:278,147:278,148:278,149:278,150:278,151:278,152:278,153:278,154:278,155:278,156:278,158:278,159:278}),
    bold: afm('278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556', {128:278,130:278,131:278,132:278,133:278,134:278,135:278,136:278,137:278,138:278,139:278,140:278,142:278,145:278,146:278,147:278,148:278,149:278,150:278,151:278,152:278,153:278,154:278,155:278,156:278,158:278,159:278}),
  };
  function W(s, keepNL) {
    let t = String(s ?? '');
    t = keepNL ? t.replace(/\r\n?/g, '\n').replace(/\t/g, ' ') : t.replace(/[\r\n\t]+/g, ' ');
    return t.replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, '')
      .replace(/[^\x00-\xff]/gu, (ch) => { const b = WIN[ch.codePointAt(0)]; return b ? String.fromCharCode(b) : '?'; });
  }

  function newDoc(title, st) {
    const doc = new G.jspdf.jsPDF({ unit: 'pt', format: [PAGE_W, PAGE_H], compress: true });
    // exact widths for every byte W() can emit (incl. WinAnsi 0x80-0x9F)
    for (const style of ['normal', 'bold', 'italic', 'bolditalic']) {
      const u = doc.internal.getFont('helvetica', style).metadata?.Unicode;
      if (u) u.widths = Object.assign({}, AFM[style.startsWith('bold') ? 'bold' : 'normal']);   // oblique = upright widths
      // jsPDF measures with kerning but draws without it: measured runs came out short (pieces overlapped)
      if (u && u.kerning) u.kerning = {};
    }
    doc.setLineHeightFactor(LHF);
    doc.setProperties({ title: W(title), author: W(legal(st)), creator: 'Ehaliyagoda POS' });
    return doc;
  }
  const blob = (doc) => doc.output('blob');

  // ---------------------------------------------------------------- canvas helpers (reportlab y)
  const c255 = (c) => (Array.isArray(c) ? c : [c, c, c]).map((x) => Math.round(x * 255));
  function fill(doc, c) { const [r, g, b] = c255(c); doc.setFillColor(r, g, b); doc.setTextColor(r, g, b); }
  function stroke(doc, c, w = 1) { const [r, g, b] = c255(c); doc.setDrawColor(r, g, b); doc.setLineWidth(w); }
  function font(doc, style, size) { doc.setFont('helvetica', style); doc.setFontSize(size); }
  const width = (doc, s, style, size) => { font(doc, style, size); return doc.getStringUnitWidth(W(s)) * size; };
  function fit(doc, s, size, maxW, style = 'normal', min = 6) {   // shrink until it fits (_fit_size)
    let z = size;
    while (maxW && z > min && width(doc, s, style, z) > maxW) z -= 0.5;
    return z;
  }
  function str(doc, s, x, y, align) { doc.text(W(s), x, PAGE_H - y, align ? { align } : undefined); }
  function rect(doc, x, y, w, h) { doc.rect(x, PAGE_H - y - h, w, h, 'F'); }
  function line(doc, x1, y1, x2, y2) { doc.line(x1, PAGE_H - y1, x2, PAGE_H - y2); }
  // simpleSplit (jsPDF's splitTextToSize drops the WinAnsi bytes 0x80-0x9F, e.g. the em dash)
  function split(doc, s, style, size, w) {
    return layout(doc, [{ t: v(s).replace(/[\r\n\t]+/g, ' '), b: style === 'bold', i: false, size }], w)
      .map((ln) => ln.pcs.map((p) => p.t).join(''));
  }

  function pbLogo(doc, img) {   // returns the logo's top-down vertical centre
    if (img) {
      try {
        const p = doc.getImageProperties(img);
        const k = Math.min(170 / p.width, 33 / p.height), w = p.width * k, h = p.height * k;
        doc.addImage(img, 'JPEG', M, 58 - h, w, h, 'logo');   // anchored bottom-left at y = PAGE_H - 58
        return 58 - h / 2;
      } catch (e) { /* text fallback below */ }
    }
    fill(doc, WHITE); font(doc, 'bold', 20); str(doc, 'PRESTIGE BIKES', M, PAGE_H - 50);
    return 43;
  }

  // Invoice / agreement header: Prestige Bikes logo left, Auto Village logo right, branch lines under the left logo.
  function brandHeader(doc, st, img, av) {
    fill(doc, HEADER);
    rect(doc, 0, PAGE_H - HEADER_H, PAGE_W, HEADER_H);
    const mid = pbLogo(doc, img);
    let drawn = false;
    if (av) {
      try {
        const p = doc.getImageProperties(av);
        const k = Math.min(200 / p.width, 24 / p.height), w = p.width * k, h = p.height * k;
        doc.addImage(av, 'PNG', PAGE_W - M - w, mid - h / 2, w, h, 'avlogo');
        drawn = true;
      } catch (e) { drawn = false; }
    }
    if (!drawn) {
      fill(doc, [0.11, 0.64, 0.58]); font(doc, 'bold', 18);
      doc.text(W('AUTO VILLAGE'), PAGE_W - M, mid + 6, { align: 'right' });
    }
    const lw = PAGE_W - 2 * M;
    let y = PAGE_H - 77;
    for (const [style, size, grey, text] of [['bold', 11, 1.0, branch(st)], ['normal', 8.5, 0.85, legalLine(st)],
      ['normal', 8, 0.75, contact(st)]]) {
      if (!text) continue;
      fill(doc, grey);
      font(doc, style, fit(doc, text, size, lw, style));
      str(doc, text, M, y);
      y -= 13.5;
    }
  }

  function header(doc, st, title, right, img) {
    fill(doc, HEADER);
    rect(doc, 0, PAGE_H - HEADER_H, PAGE_W, HEADER_H);
    pbLogo(doc, img);
    const lw = PAGE_W / 2 + 25 - M;
    let y = PAGE_H - 77;
    for (const [style, size, grey, text] of [['bold', 11, 1.0, branch(st)], ['normal', 8.5, 0.85, legalLine(st)],
      ['normal', 8, 0.75, contact(st)]]) {
      if (!text) continue;
      fill(doc, grey);
      font(doc, style, fit(doc, text, size, lw, style));
      str(doc, text, M, y);
      y -= 13.5;
    }
    const rx = PAGE_W - M;
    fill(doc, WHITE);
    font(doc, 'bold', fit(doc, title, 24, 210, 'bold'));
    str(doc, title, rx, PAGE_H - 52, 'right');
    right.forEach((ln, i) => {
      font(doc, 'normal', fit(doc, ln, 9.5, 190));
      str(doc, ln, rx, PAGE_H - 74 - i * 14, 'right');
    });
  }

  function party(doc, x, y, label, name, lines, w) {
    fill(doc, 0.45); font(doc, 'bold', 8); str(doc, label, x, y);
    y -= 16;
    fill(doc, 0.1);
    for (const part of split(doc, v(name) || '-', 'bold', 11, w).slice(0, 2)) { str(doc, part, x, y); y -= 14; }
    for (const ln of lines) {
      for (const part of split(doc, ln, 'normal', 9, w).slice(0, 2)) { str(doc, part, x, y); y -= 12; }
    }
    return y;
  }

  function titleBlock(doc, x, y, title, lines) {   // big document title + number/date, top-aligned with a party block
    fill(doc, 0.1); font(doc, 'bold', 22); str(doc, title, x, y - 14);
    y -= 32;
    lines.forEach(([label, value]) => {
      fill(doc, 0.45); font(doc, 'bold', 8); str(doc, label, x, y);
      fill(doc, 0.1); font(doc, 'bold', 10); str(doc, value, x + 52, y);
      y -= 14;
    });
    return y;
  }

  function parties(doc, st, label, customer, y) {
    const w = PAGE_W / 2 - M - 15, phone = v(st.branch_phone), c = customer || {};
    const seller = [legalLine(st), v(st.branch_address), phone && 'Tel: ' + phone].filter(Boolean);
    const buyer = [v(c.address), v(c.phone) && 'Tel: ' + v(c.phone), v(c.nic) && 'NIC: ' + v(c.nic)].filter(Boolean);
    const y1 = party(doc, M, y, 'FROM', branch(st), seller, w);
    const y2 = party(doc, PAGE_W / 2 + 10, y, label, c.name, buyer, w);
    return Math.min(y1, y2);
  }

  function band(doc, y, left, right, color = BRAND) {
    fill(doc, color); rect(doc, M, y, PAGE_W - 2 * M, 22);
    fill(doc, WHITE); font(doc, 'bold', 9);
    str(doc, left, M + 8, y + 7);
    str(doc, right, PAGE_W - M - 8, y + 7, 'right');
  }

  function vehicleTable(doc, y, left, right, rows, color = BRAND) {
    band(doc, y, left, right, color);
    y -= 4;
    rows.forEach(([desc, amt], i) => {
      const ry = y - 16 - i * 16, style = i === 0 ? 'bold' : 'normal', size = i === 0 ? 9.5 : 8.5;
      fill(doc, i === 0 ? 0.1 : 0.35);
      font(doc, style, fit(doc, desc, size, PAGE_W - 2 * M - 120, style));
      str(doc, desc, M + 8, ry);
      if (amt) { fill(doc, 0.1); font(doc, style, size); str(doc, amt, PAGE_W - M - 8, ry, 'right'); }
    });
    const bottom = y - 16 - rows.length * 16 - 4;
    stroke(doc, 0.85); line(doc, M, bottom, PAGE_W - M, bottom);
    return bottom;
  }

  function signatures(doc, st) {
    const sy = 130;
    stroke(doc, 0.6);
    line(doc, M, sy, M + 190, sy);
    line(doc, PAGE_W - M - 190, sy, PAGE_W - M, sy);
    fill(doc, 0.4); font(doc, 'normal', 8);
    str(doc, 'Customer Signature', M, sy - 12);
    str(doc, 'Authorised Signature & Stamp', PAGE_W - M - 190, sy - 12);
    const who = `For ${branch(st)}`;
    font(doc, 'normal', fit(doc, who, 7, 190));
    str(doc, who, PAGE_W - M - 190, sy - 23);
  }

  function waBox(doc, no) {
    const y = 110;
    fill(doc, 0.95); rect(doc, M, y, PAGE_W - 2 * M, 30);
    fill(doc, 0.3); font(doc, 'italic', 9);
    str(doc, waNote(no), PAGE_W / 2, y + 11, 'center');
  }

  function footerBand(doc, text, color) {
    fill(doc, color); rect(doc, 0, 0, PAGE_W, 26);
    fill(doc, WHITE); font(doc, 'normal', fit(doc, text, 7.5, PAGE_W - 30));
    str(doc, text, PAGE_W / 2, 9, 'center');
  }

  // ---------------------------------------------------------------- INVOICE
  const GOODS_ROW = 16;
  const LAST_FLOOR = 320;   // lowest table bottom that still leaves room for totals, payment and signatures
  const PAGE_FLOOR = 50;    // lowest goods row on a page that continues (keeps clear of the footer band)

  function goodsRows(doc, y, goods, nextPage) {
    const rows = goods.map((g) => {
      let desc = join([g.code, g.name], ' · ') + ` × ${qty(g.qty)}`;
      if (num(g.unit_price) && qty(g.qty) !== '1') desc += `  @ ${money(g.unit_price)}`;
      return [desc, lineAmount(g.unit_price, g.line_total)];
    });
    fill(doc, 0.45); font(doc, 'bold', 8); str(doc, 'ACCESSORIES', M + 8, y - 14);
    y -= 18;
    let i = 0;
    for (;;) {
      const rest = rows.length - i;
      const fitsAll = y - rest * GOODS_ROW - 6 >= LAST_FLOOR;
      const take = fitsAll ? rest : Math.min(rest - 1, Math.floor((y - PAGE_FLOOR) / GOODS_ROW));
      for (const [desc, amt] of rows.slice(i, i + take)) {
        y -= GOODS_ROW;
        fill(doc, 0.1);
        font(doc, 'normal', fit(doc, desc, 9, PAGE_W - 2 * M - 120));
        str(doc, desc, M + 8, y);
        font(doc, amt === 'FREE' ? 'bold' : 'normal', 9);
        str(doc, amt, PAGE_W - M - 8, y, 'right');
      }
      i += take;
      if (fitsAll) break;
      fill(doc, 0.45); font(doc, 'italic', 8);
      str(doc, 'Continued on next page', PAGE_W - M - 8, y - 16, 'right');
      y = nextPage();
    }
    y -= 6;
    stroke(doc, 0.85); line(doc, M, y, PAGE_W - M, y);
    return y;
  }

  async function invoice({ order, customer, bike, goods, settings, copy = 'print' }) {
    const st = settings || {}, b = bike || {}, img = await logo();
    goods = goods || [];
    const no = v(order.invoice_no);
    const issued = toDate(order.date_issued) || new Date();
    const foot = 'DMT registration & insurance required before leaving showroom · ' +
      'Warranty per Vehicle Sale Agreement · Thank you for your business';
    const doc = newDoc(`Invoice ${no}`, st), av = await avLogo();
    brandHeader(doc, st, img, av);
    let page = 1;
    const nextPage = () => {
      footerBand(doc, foot, BRAND);
      doc.addPage();
      page += 1;
      brandHeader(doc, st, img, av);
      fill(doc, 0.1); font(doc, 'bold', 10);
      str(doc, `INVOICE ${no} · ${dmy(issued)} · Page ${page} (continued)`, M, PAGE_H - HEADER_H - 24);
      const top = PAGE_H - HEADER_H - 50;
      band(doc, top, 'DESCRIPTION (continued)', 'AMOUNT (LKR)');
      return top - 4;
    };

    const top = PAGE_H - HEADER_H - 28, c = customer || {}, pw = PAGE_W / 2 - M - 15;
    const buyer = [v(c.address), v(c.phone) && 'Tel: ' + v(c.phone), v(c.nic) && 'NIC: ' + v(c.nic)].filter(Boolean);
    const y = Math.min(titleBlock(doc, M, top, 'INVOICE', [['No.', no], ['Date', dmy(issued)]]),
      party(doc, PAGE_W / 2 + 10, top, 'BILL TO', c.name, buyer, pw)) - 18;
    const odo = order.odometer_at_delivery || b.odometer || 0;
    let ty = vehicleTable(doc, y, 'DESCRIPTION', 'AMOUNT (LKR)', [
      [vehicleTitle(b), money(order.gross_amount)],
      [`Chassis / VIN: ${v(b.chassis_no)}`, ''],
      [`Engine No: ${v(b.engine_no)}`, ''],
      [`Colour: ${v(b.color) || '-'}    Odometer: ${money(odo)} km`, ''],
    ]);
    if (goods.length) ty = goodsRows(doc, ty, goods, nextPage);
    ty -= 22;

    const totalRow = (label, value, bold = false, color = 0.1) => {
      font(doc, bold ? 'bold' : 'normal', bold ? 11 : 9.5);
      fill(doc, color);
      str(doc, label, PAGE_W - M - 110, ty, 'right');
      str(doc, value, PAGE_W - M - 8, ty, 'right');
      ty -= 18;
    };
    const rule = () => { stroke(doc, 0.85); line(doc, PAGE_W - M - 240, ty + 12, PAGE_W - M, ty + 12); ty -= 4; };
    totalRow('Gross Price', money(order.gross_amount));
    totalRow('Discount', '- ' + money(order.discount_amount || 0));
    rule();
    let paid = order.net_amount;
    if (goods.length) {
      const acc = goods.reduce((a, g) => a + num(g.line_total), 0);
      paid = num(order.net_amount) + acc;
      totalRow('Bike (net)', money(order.net_amount));
      totalRow('Accessories', money(acc));
      rule();
      totalRow('TOTAL (LKR)', money(paid), true, BRAND);
    } else {
      totalRow('NET AMOUNT (LKR)', money(order.net_amount), true, BRAND);
    }

    const py = ty - 16;
    fill(doc, 0.45); font(doc, 'bold', 8); str(doc, 'PAYMENT', M, py);
    fill(doc, 0.1); font(doc, 'normal', 10);
    str(doc, `${v(order.payment_method) || 'Cash'} · LKR ${money(paid)}`, M, py - 14);

    if (copy === 'whatsapp') waBox(doc, no); else signatures(doc, st);
    footerBand(doc, foot, BRAND);
    return blob(doc);
  }

  // ---------------------------------------------------------------- RESERVATION
  async function reservation({ res, customer, bike, settings }) {
    const st = settings || {}, b = bike || {}, img = await logo();
    const no = v(res.reservation_no);
    const issued = toDate(res.date_created) || new Date();
    const doc = newDoc(`Reservation ${no}`, st);
    header(doc, st, 'ADVANCE RECEIPT', ['Reservation / Partial Invoice', no, dmy(issued)], img);

    const y = parties(doc, st, 'RESERVED FOR', customer, PAGE_H - HEADER_H - 28) - 18;
    let ty = vehicleTable(doc, y, 'RESERVED VEHICLE', 'PRICE (LKR)', [
      [vehicleTitle(b), money(res.gross_amount)],
      [`Chassis / VIN: ${v(b.chassis_no)}`, ''],
      [`Engine No: ${v(b.engine_no)}`, ''],
      [`Colour: ${v(b.color) || '-'}`, ''],
    ], HEADER) - 22;

    const row = (label, value, bold = false, color = 0.1) => {
      font(doc, bold ? 'bold' : 'normal', bold ? 11 : 9.5);
      fill(doc, color);
      str(doc, label, PAGE_W - M - 130, ty, 'right');
      str(doc, value, PAGE_W - M - 8, ty, 'right');
      ty -= 18;
    };
    const balance = res.balance_amount || 0;
    row('Gross Price', money(res.gross_amount));
    row('Discount', '- ' + money(res.discount_amount || 0));
    row('Net Vehicle Price', money(res.net_amount));
    stroke(doc, 0.85); line(doc, PAGE_W - M - 250, ty + 12, PAGE_W - M, ty + 12);
    ty -= 4;
    row('Paid To Date', '- ' + money(num(res.net_amount) - num(balance)), false, [0.09, 0.5, 0.18]);
    row('BALANCE DUE', money(balance), true, BRAND);

    const py = ty - 16;
    fill(doc, 0.45); font(doc, 'bold', 8); str(doc, 'ADVANCE PAID VIA', M, py);
    fill(doc, 0.1); font(doc, 'normal', 10); str(doc, v(res.payment_method) || 'Cash', M, py - 14);

    const noteY = py - 50;
    const note = 'VEHICLE RESERVED — held against the advance above. Balance payable on delivery; ' +
      'this is not a final invoice.';
    fill(doc, [0.97, 0.93, 0.86]); rect(doc, M, noteY - 6, PAGE_W - 2 * M, 30);
    fill(doc, [0.6, 0.42, 0.05]);
    font(doc, 'bold', fit(doc, note, 8.5, PAGE_W - 2 * M - 20, 'bold'));
    str(doc, note, M + 10, noteY + 8);

    signatures(doc, st);
    footerBand(doc, 'Advance is adjusted against the final invoice on delivery · ' +
      'Reservation subject to showroom terms · Thank you', HEADER);
    return blob(doc);
  }

  // ---------------------------------------------------------------- PRE-ORDER (bike ordered from Head Office)
  async function preorder({ order, customer, settings }) {
    const st = settings || {}, o = order || {}, img = await logo();
    const no = v(o.order_no), adv = o.advance || null;
    const doc = newDoc(`Pre-order ${no}`, st);
    header(doc, st, 'PRE-ORDER RECEIPT', ['Bike ordered from Head Office', no, dmy(toDate(o.date) || new Date())], img);

    const y = parties(doc, st, 'ORDERED FOR', customer, PAGE_H - HEADER_H - 28) - 18;
    const rows = [];
    for (const l of o.lines || []) {
      if (v(l.chassis_no)) {
        rows.push([join([l.brand, l.model], ' ') || v(l.chassis_no), l.sales_price ? money(l.sales_price) : '']);
        rows.push([join([`Chassis / VIN: ${v(l.chassis_no)}`, v(l.color) && `Colour: ${v(l.color)}`], ' · '), '']);
      } else {
        rows.push([`${qty(l.qty) || 1} x ${join([l.brand, l.model], ' ')}`, '']);
        rows.push([`Colour: ${v(l.color) || 'any'}`, '']);
      }
    }
    let ty = vehicleTable(doc, y, 'REQUESTED VEHICLE(S)', 'PRICE (LKR)', rows.slice(0, 24), HEADER) - 22;

    font(doc, 'bold', 11); fill(doc, BRAND);
    str(doc, 'ADVANCE PAID', PAGE_W - M - 130, ty, 'right');
    str(doc, money(adv ? adv.amount : 0), PAGE_W - M - 8, ty, 'right');
    if (adv) {
      fill(doc, 0.45); font(doc, 'bold', 8); str(doc, 'ADVANCE PAID VIA', M, ty);
      fill(doc, 0.1); font(doc, 'normal', 10); str(doc, join([adv.method || 'Cash', adv.reference], ' · '), M, ty - 14);
    }
    ty -= 34;
    if (v(o.notes)) {
      fill(doc, 0.35); font(doc, 'normal', 9);
      for (const part of split(doc, `Notes: ${v(o.notes)}`, 'normal', 9, PAGE_W - 2 * M).slice(0, 3)) { str(doc, part, M, ty); ty -= 12; }
      ty -= 6;
    }

    const noteY = Math.max(ty - 20, 170);
    const note = 'Bike ordered from Head Office; advance is adjusted on delivery.';
    fill(doc, [0.97, 0.93, 0.86]); rect(doc, M, noteY - 6, PAGE_W - 2 * M, 30);
    fill(doc, [0.6, 0.42, 0.05]);
    font(doc, 'bold', fit(doc, note, 8.5, PAGE_W - 2 * M - 20, 'bold'));
    str(doc, note, M + 10, noteY + 8);

    signatures(doc, st);
    footerBand(doc, 'Pre-order receipt · not an invoice · the bike is reserved for you when it arrives from Head Office',
      HEADER);
    return blob(doc);
  }

  // ---------------------------------------------------------------- LEASING PROFORMA (port of HO fill_leasing_invoice)
  // One-off, not stored. params: {leasing_company, applicant, down_payment, term_months, price, notes, ref?}
  async function leasing({ bike, params, settings }) {
    const st = settings || {}, b = bike || {}, p = params || {}, img = await logo();
    const now = new Date();
    const ref = v(p.ref) || `EHL-LEASE-${ymd(now).replace(/-/g, '')}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const price = num(p.price) || num(b.sales_price), down = Math.max(num(p.down_payment), 0);
    const finance = Math.max(price - down, 0), term = v(p.term_months);
    const doc = newDoc(`Leasing Proforma ${ref}`, st);
    header(doc, st, 'LEASING INVOICE', ['Proforma for Leasing Facility', ref, dmy(now)], img);

    const w = PAGE_W / 2 - M - 15, phone = v(st.branch_phone);
    const top = PAGE_H - HEADER_H - 28;
    const y1 = party(doc, M, top, 'FROM (DEALER)', branch(st),
      [legalLine(st), v(st.branch_address), phone && 'Tel: ' + phone].filter(Boolean), w);
    const y2 = party(doc, PAGE_W / 2 + 10, top, 'TO (LEASING COMPANY)', v(p.leasing_company) || 'Leasing Company',
      [`Applicant: ${v(p.applicant) || '—'}`], w);
    let ty = vehicleTable(doc, Math.min(y1, y2) - 18, 'VEHICLE DESCRIPTION', 'PRICE (LKR)', [
      [vehicleTitle(b), money(price)],
      [`Chassis / VIN: ${v(b.chassis_no)}`, ''],
      [`Engine No: ${v(b.engine_no)}`, ''],
      [`Colour: ${v(b.color) || '-'}`, ''],
    ], HEADER) - 22;

    const row = (label, value, bold = false, color = 0.1) => {
      font(doc, bold ? 'bold' : 'normal', bold ? 11 : 9.5);
      fill(doc, color);
      str(doc, label, PAGE_W - M - 150, ty, 'right');
      str(doc, value, PAGE_W - M - 8, ty, 'right');
      ty -= 18;
    };
    row('Total Vehicle Price', money(price));
    row('Customer Down Payment', '- ' + money(down), false, [0.09, 0.5, 0.18]);
    stroke(doc, 0.85); line(doc, PAGE_W - M - 260, ty + 12, PAGE_W - M, ty + 12);
    ty -= 4;
    row('AMOUNT TO FINANCE', money(finance), true, BRAND);
    if (term) row('Proposed Lease Term', `${term} months`);

    const noteY = ty - 26, bw = PAGE_W - 2 * M - 20;
    fill(doc, [0.90, 0.94, 1.0]); rect(doc, M, noteY - 10, PAGE_W - 2 * M, 44);
    fill(doc, [0.15, 0.30, 0.6]);
    const l1 = 'PROFORMA INVOICE — issued solely to facilitate a leasing application before purchase.';
    font(doc, 'bold', fit(doc, l1, 8.5, bw, 'bold')); str(doc, l1, M + 10, noteY + 18);
    const l2 = 'This is NOT a sale, tax invoice, or delivery order. The vehicle is not allocated until the lease is';
    const l3 = `approved and a final invoice is issued by ${branch(st)}. Prices valid for 7 days.`;
    font(doc, 'normal', fit(doc, l2, 8, bw)); str(doc, l2, M + 10, noteY + 5);
    font(doc, 'normal', fit(doc, l3, 8, bw)); str(doc, l3, M + 10, noteY - 6);

    if (v(p.notes)) {
      fill(doc, 0.45); font(doc, 'bold', 8); str(doc, 'NOTES', M, noteY - 30);
      fill(doc, 0.1); font(doc, 'normal', 9);
      split(doc, v(p.notes), 'normal', 9, PAGE_W - 2 * M).slice(0, 3).forEach((ln, i) => str(doc, ln, M, noteY - 44 - i * 12));
    }

    const sy = 130;
    stroke(doc, 0.6);
    line(doc, M, sy, M + 190, sy);
    line(doc, PAGE_W - M - 190, sy, PAGE_W - M, sy);
    fill(doc, 0.4); font(doc, 'normal', 8);
    str(doc, 'Leasing Company Officer', M, sy - 12);
    str(doc, 'Authorised Signature & Stamp', PAGE_W - M - 190, sy - 12);
    const who = `For ${branch(st)}`;
    font(doc, 'normal', fit(doc, who, 7, 190));
    str(doc, who, PAGE_W - M - 190, sy - 23);
    footerBand(doc, `Proforma for leasing facilitation only · Subject to lease approval · ${branch(st)}`, HEADER);
    return blob(doc);
  }

  // ---------------------------------------------------------------- rich text (tiny reportlab markup subset)
  // <b> <i> <font color="#rrggbb" size="n"> <br/> and &amp; &lt; &gt; &nbsp;
  const STYLE = {
    body: { size: 9, leading: 12, after: 4 },
    bullet: { size: 9, leading: 12, after: 3, indent: 12, bullet: '•', bulletIndent: 2 },
    h2: { size: 10.5, leading: 14, before: 8, after: 4, b: true, color: [0.1, 0.1, 0.12] },
    title: { size: 15, leading: 19, b: true, align: 'center' },
    sub: { size: 9.5, leading: 13, align: 'center', color: [0.35, 0.35, 0.35], after: 10 },
    note: { size: 9, leading: 12, after: 4, i: true, align: 'center', color: [0.3, 0.3, 0.3] },
    cell: { size: 8.5, leading: 11 },
  };
  const unent = (s) => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const hex = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(h); return m ? [0, 2, 4].map((i) => parseInt(m[1].substr(i, 2), 16) / 255) : null; };
  const plain = (markup) => unent(markup.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]*>/g, ''));

  function parse(markup, base) {
    const runs = [], stack = [{ b: !!base.b, i: !!base.i, color: base.color || [0, 0, 0], size: base.size }];
    const re = /<(\/?)(b|i|font|br)\b([^>]*)>/g;
    let last = 0, m;
    const push = (t) => { if (t) runs.push(Object.assign({ t: unent(t.replace(/[\r\n\t]+/g, ' ')) }, stack[stack.length - 1])); };
    while ((m = re.exec(markup))) {
      push(markup.slice(last, m.index));
      last = re.lastIndex;
      const top = stack[stack.length - 1];
      if (m[2] === 'br') runs.push({ br: true });
      else if (m[1]) { if (stack.length > 1) stack.pop(); }
      else if (m[2] === 'b') stack.push(Object.assign({}, top, { b: true }));
      else if (m[2] === 'i') stack.push(Object.assign({}, top, { i: true }));
      else {
        const col = /color="([^"]+)"/.exec(m[3]), size = /size="([\d.]+)"/.exec(m[3]);
        stack.push(Object.assign({}, top, col && hex(col[1]) ? { color: hex(col[1]) } : {}, size ? { size: +size[1] } : {}));
      }
    }
    push(markup.slice(last));
    return runs;
  }
  const runStyle = (r) => r.b ? (r.i ? 'bolditalic' : 'bold') : (r.i ? 'italic' : 'normal');

  function layout(doc, runs, w) {   // greedy word wrap at spaces -> [{pcs:[{t, st, x}], w}]
    const toks = [];
    for (const r of runs) {
      if (r.br) { toks.push({ br: true }); continue; }
      for (const part of r.t.split(/( +)/)) {
        if (!part) continue;
        if (part[0] === ' ') toks.push({ sp: width(doc, part, runStyle(r), r.size) });
        else toks.push({ t: part, st: r, w: width(doc, part, runStyle(r), r.size) });
      }
    }
    const lines = [];
    let ln = [], x = 0, space = 0;
    const flush = () => { lines.push({ pcs: ln, w: x }); ln = []; x = 0; space = 0; };
    for (let i = 0; i < toks.length;) {
      const k = toks[i];
      if (k.br) { flush(); i++; continue; }
      if (k.sp !== undefined) { if (ln.length) space += k.sp; i++; continue; }
      const word = [];
      while (i < toks.length && toks[i].t !== undefined) word.push(toks[i++]);
      const ww = word.reduce((a, t) => a + t.w, 0);
      if (ln.length && x + space + ww > w + 0.01) flush();
      const gap = ln.length ? space : 0;
      x += gap;
      space = 0;
      for (const t of word) {
        const last = ln[ln.length - 1];
        // same run: extend the previous piece so each line is one text op per style (clean text extraction)
        if (last && last.st === t.st) last.t += (t === word[0] && gap ? ' ' : '') + t.t;
        else ln.push({ t: t.t, st: t.st, x });
        x += t.w;
      }
    }
    if (ln.length || !lines.length) flush();
    return lines;
  }

  function drawLine(doc, ln, x, base, w, align) {   // base = top-down baseline y
    const off = align === 'center' ? (w - ln.w) / 2 : align === 'right' ? w - ln.w : 0;
    for (const p of ln.pcs) {
      font(doc, runStyle(p.st), p.st.size);
      fill(doc, p.st.color);
      doc.text(W(p.t), x + off + p.x, base);
    }
  }

  // ---------------------------------------------------------------- flowing documents
  const X = M + 6, FW = PAGE_W - 2 * M - 12, TOP = 42, BOT = PAGE_H - 58;   // reportlab frame incl. 6pt padding
  const TW = 505;   // table width: autotable rejects the exact 505.28 (float rounding); 0.28pt narrower than the PC

  function flow(doc) {
    const f = { y: HEADER_H + 6, atTop: false, prev: 0 };   // page 1: top margin 36 + padding 6 + spacer (HEADER_H - 36)
    f.newPage = () => { doc.addPage(); f.y = TOP; f.atTop = true; };
    f.space = (h) => { f.y = Math.min(f.y + h, BOT); f.atTop = false; f.prev = 0; };

    f.paraLines = (markup, s) => layout(doc, parse(markup, s), FW - (s.indent || 0));
    f.paraHeight = (markup, s) => (s.before || 0) + f.paraLines(markup, s).length * s.leading + (s.after || 0);
    f.para = (markup, s = STYLE.body) => {
      // reportlab overlaps spacing: spaceBefore only adds what exceeds the previous spaceAfter
      if (!f.atTop) f.y += Math.max((s.before || 0) - f.prev, 0);
      const ind = s.indent || 0, lines = f.paraLines(markup, s);
      // reportlab allowOrphans=0: never leave a paragraph's first line alone at the bottom of a page
      if (!f.atTop && lines.length > 1 && Math.floor((BOT + 0.01 - f.y) / s.leading) === 1) f.newPage();
      lines.forEach((ln, i) => {
        if (f.y + s.leading > BOT + 0.01) f.newPage();
        const base = f.y + s.size;
        if (i === 0 && s.bullet) {
          drawLine(doc, { pcs: [{ t: s.bullet, st: { size: s.size, color: [0, 0, 0] }, x: 0 }], w: 0 }, X + s.bulletIndent, base, 0);
        }
        drawLine(doc, ln, X + ind, base, FW - ind, s.align);
        f.y += s.leading;
      });
      f.y += s.after || 0;
      f.atTop = false; f.prev = s.after || 0;
    };

    // two-column signature block (_sig_table): no left padding, rows after the first get 13pt top padding
    const cw = (PAGE_W - 2 * M) / 2;
    const sigLayout = (rows) => rows.map((r, i) => {
      const cells = r.map((mk) => layout(doc, parse(mk, STYLE.cell), cw - 6));
      const h = Math.max(...cells.map((c) => c.length)) * 11;
      return { cells, h, top: i ? 13 : 3 };
    });
    f.sigHeight = (rows) => sigLayout(rows).reduce((a, r) => a + r.top + r.h + 3, 0);
    f.sig = (rows) => {
      for (const r of sigLayout(rows)) {
        if (f.y + r.top + r.h + 3 > BOT + 0.01) f.newPage();
        const bottom = f.y + r.top + r.h;
        r.cells.forEach((lines, c) => {
          const top = bottom - lines.length * 11;   // VALIGN BOTTOM
          lines.forEach((ln, i) => drawLine(doc, ln, M + c * cw, top + 8.5 + i * 11, cw - 6));
        });
        f.y = bottom + 3;
      }
      f.atTop = false; f.prev = 0;
    };

    // KeepTogether: items = [['para', markup, style] | ['space', h] | ['sig', rows]]
    f.keep = (items) => {
      const h = items.reduce((a, [k, x, s]) => a + (k === 'para' ? f.paraHeight(x, s || STYLE.body) : k === 'space' ? x : f.sigHeight(x)), 0);
      if (!f.atTop && f.y + h > BOT) f.newPage();
      for (const [k, x, s] of items) {
        if (k === 'para') f.para(x, s || STYLE.body); else if (k === 'space') f.space(x); else f.sig(x);
      }
    };

    f.table = (opts) => {
      const styles = Object.assign({
        font: 'helvetica', fontStyle: 'normal', fontSize: 8.5, textColor: 0, lineColor: c255(GRID), lineWidth: 0.5,
        cellPadding: { top: 3, right: 6, bottom: 3, left: 6 }, valign: 'middle', overflow: 'linebreak', minCellHeight: 0,
      }, opts.styles || {});
      G.autoTable(doc, Object.assign({}, opts, {
        startY: f.y, theme: 'plain', margin: { top: TOP, bottom: PAGE_H - BOT, left: M, right: M },
        rowPageBreak: 'avoid', showHead: 'everyPage', tableWidth: TW, styles,
        headStyles: Object.assign({ fontStyle: 'bold', fillColor: c255(LABEL_BG) }, opts.headStyles || {}),
        willDrawCell: (d) => { if (d.cell.raw && d.cell.raw.rich !== undefined) d.cell.text = []; },
        didDrawCell: (d) => { if (d.cell.raw && d.cell.raw.rich !== undefined) richCell(doc, d.cell); },
      }));
      f.y = doc.lastAutoTable.finalY;
      f.atTop = false; f.prev = 0;
    };
    return f;
  }

  function richCell(doc, cell) {
    const r = cell.raw, size = cell.styles.fontSize, leading = size * LHF;
    const pl = cell.padding('left'), pr = cell.padding('right'), w = cell.width - pl - pr;
    const tc = cell.styles.textColor;
    const base = { size, b: cell.styles.fontStyle === 'bold', color: Array.isArray(tc) ? tc.map((x) => x / 255) : [0, 0, 0] };
    const lines = layout(doc, parse(r.rich, base), w);
    const top = cell.y + (cell.height - lines.length * leading) / 2;
    lines.forEach((ln, i) => drawLine(doc, ln, cell.x + pl, top + size + i * leading, w, cell.styles.halign));
  }

  // table cells
  const P = (text, styles) => ({ content: W(v(text), true), styles: styles || {} });
  const RICH = (markup, styles) => ({ content: W(plain(markup), true), rich: markup, styles: styles || {} });
  const BOLD = (text, styles) => P(text, Object.assign({ fontStyle: 'bold' }, styles));
  const RED = c255(BRAND);
  function signedText(n, fmt = money) {   // negatives keep their minus sign (and print red)
    let x = num(n);
    if (Math.abs(x) < 0.005) x = 0;
    return fmt(x);
  }
  const signedMarkup = (n, fmt) => { const t = signedText(n, fmt); return t.startsWith('-') ? `<font color="#D31D24">${t}</font>` : t; };
  function AMT(n, bold) {
    const t = signedText(n);
    return { content: t, styles: { halign: 'right', fontStyle: bold ? 'bold' : 'normal', fontSize: bold ? 9 : 8.5, textColor: t.startsWith('-') ? RED : 0 } };
  }

  function kvTable(f, rows, labelW = 150) {
    f.table({
      body: rows.map(([k, val]) => [BOLD(k, { fillColor: c255(LABEL_BG) }),
        val && typeof val === 'object' ? val : P(v(val) || '—')]),
      columnStyles: { 0: { cellWidth: labelW }, 1: { cellWidth: TW - labelW } },
      styles: { cellPadding: { top: 3.5, right: 6, bottom: 3.5, left: 6 } },
    });
  }

  function finish(doc, st, extraFooter) {
    const n = doc.getNumberOfPages(), footer = `${branch(st)} · Authorised by ${legal(st)}`;
    for (let p = 1; p <= n; p++) {
      doc.setPage(p);
      stroke(doc, 0.8); line(doc, M, 40, PAGE_W - M, 40);
      fill(doc, 0.4); font(doc, 'normal', 7.5);
      str(doc, `${footer} · Page ${p} of ${n}`, PAGE_W / 2, 28, 'center');
      if (extraFooter) { font(doc, 'italic', 7.5); str(doc, extraFooter, PAGE_W / 2, 17, 'center'); }
    }
    return blob(doc);
  }

  async function flowDoc(st, title, right, build, extraFooter = '') {   // right = null: two-logo brand header
    const img = await logo(), doc = newDoc(title, st);
    if (right) header(doc, st, title, right, img); else brandHeader(doc, st, img, await avLogo());
    build(flow(doc), doc);
    return finish(doc, st, extraFooter);
  }

  const sig4 = (h1, h2) => [[h1, h2], [`Signature: ${LINE}`, `Signature: ${LINE}`],
    [`Name: ${LINE}`, `Name: ${LINE}`], [`Date: ${LINE}`, `Date: ${LINE}`]];
  const receivedBy = (label) => [[`<b>${esc(label)}</b>`, ''], [`Signature: ${LINE}`, ''],
    [`Name: ${LINE}`, ''], [`Date: ${LINE}`, '']];

  // ---------------------------------------------------------------- AGREEMENT (wording: AGREEMENT_DRAFT.md)
  async function agreement({ order, customer, bike, settings, copy = 'print' }) {
    const st = settings || {}, b = bike || {}, c = customer || {}, wa = copy === 'whatsapp';
    const inv = v(order.invoice_no), agr = agreementNo(inv);
    const d = toDate(order.date_issued) || new Date();
    const br = branch(st), lg = legal(st), ho = v(st.ho_address);
    const odo = order.odometer_at_delivery || b.odometer || 0;
    const authorised = `${esc(br)} · Authorised by ${esc(lg)}`;
    const bullets = (f, items) => items.forEach((t) => f.para(t, STYLE.bullet));

    return flowDoc(st, 'SALE AGREEMENT', null, (f) => {
      f.para('VEHICLE SALE AGREEMENT &amp; LIMITED WARRANTY', STYLE.title);
      f.para(authorised, STYLE.sub);
      kvTable(f, [
        ['Registered Business', `${lg}, trading as Prestige Bikes` + (ho ? `, ${ho}` : '')],
        ['Original Importer & Warranty Provider', 'Prestige Bikes (Head Office)'],
        ['Selling Branch', join([br, st.branch_address, st.branch_phone])],
        ['Agreement No.', agr],
        ['Invoice No.', inv],
        ['Date of Sale', dmy(d)],
        ['Buyer Name', c.name],
        ['NIC No.', c.nic],
        ['Address', c.address],
        ['Phone (WhatsApp)', c.phone],
      ], 175);
      f.space(8);
      f.para(`This agreement is issued by ${esc(br)}, authorised by ${esc(lg)} (trading as ` +
        'Prestige Bikes), the Original Importer. The Selling Branch hereby agrees to sell, ' +
        'and the Buyer agrees to purchase, the brand-new imported vehicle described below, ' +
        'under the terms, conditions and warranty exclusions set out in this agreement.');

      f.para('1. Vehicle Details', STYLE.h2);
      kvTable(f, [
        ['Make / Model', join([b.brand, b.model], ' ')],
        ['Colour', b.color],
        ['Year of Manufacture', b.year],
        ['Chassis / VIN No.', b.chassis_no],
        ['Engine No.', b.engine_no],
        ['Odometer at Delivery', `${money(odo)} km`],
        ['Country of Origin', 'India (imported under Prestige Bikes)'],
        ['Sale Price', `LKR ${money(order.net_amount)}`],
      ]);

      f.para(`2. Limited Warranty — 1 Year / ${WARRANTY_KM} km`, STYLE.h2);
      f.para('Prestige Bikes (Head Office), as Original Importer, provides a limited warranty for ' +
        `<b>1 year (12 months)</b> from the date of sale <b>or ${WARRANTY_KM} kilometres</b>, ` +
        'whichever occurs first. The warranty covers only major structural manufacturing ' +
        'defects in the engine block and transmission unit, subject to clause 3. Warranty ' +
        'claims may be lodged through the Ehaliyagoda Branch or directly with Head Office.');

      f.para('3. Events That Void the Warranty', STYLE.h2);
      f.para('The Buyer agrees that this warranty becomes null and void if any of the following occur:');
      bullets(f, [
        '<b>Unauthorised service:</b> the vehicle is serviced, modified or repaired anywhere other ' +
        'than an authorised Prestige Bikes service facility (including the Ehaliyagoda Branch, if ' +
        'authorised) or the official manufacturer-branded service centre network.',
        '<b>Missed maintenance:</b> any scheduled service is delayed by more than 100 km or 7 days ' +
        "beyond the manufacturer's recommended interval.",
        '<b>Modifications:</b> aftermarket electrical accessories (horns, lights, alarms, trackers, ' +
        'etc.) or any mechanical or structural alteration is installed or performed.',
        '<b>Commercial misuse &amp; abuse:</b> the vehicle is used for rental, courier or ' +
        'delivery-app work, racing, stunt riding, off-roading, or is overloaded beyond the ' +
        "manufacturer's weight limits, or is ridden on after a fault or warning indicator appears.",
        '<b>Fuel &amp; lubricants:</b> damage caused by contaminated fuel, wrong octane, or ' +
        "wrong/unauthorised engine oil grades is the Buyer's responsibility.",
      ]);
      f.space(3);
      f.para('<b>Wear-and-tear items are never covered:</b> tyres, tubes, brake pads/shoes, clutch ' +
        'plates, spark plugs, drive chains/sprockets, filters, fluids, bulbs, fuses, control ' +
        'cables, rubber parts and the battery.');

      f.para('4. Claims Procedure', STYLE.h2);
      f.para('For a suspected manufacturing defect the Buyer must bring the vehicle, at their own ' +
        'expense, to the Ehaliyagoda Branch or an authorised Prestige Bikes facility. Prestige ' +
        'Bikes Head Office has the sole and final technical right to decide whether a failure is ' +
        'a manufacturing defect, normal wear-and-tear, or caused by user negligence.');

      f.para('5. New &amp; Imported Status', STYLE.h2);
      f.para('The Buyer acknowledges the vehicle is brand-new and imported from India under the ' +
        'Prestige Bikes name, and confirms they inspected it visually and functionally on ' +
        'delivery and accept its condition. The Seller is not liable for cosmetic marks ' +
        '(scratches, dents, paint chips) found after delivery.');

      f.para('6. Payment, Registration &amp; Delivery', STYLE.h2);
      bullets(f, [
        '<b>Payment:</b> cash, bank transfer, or an approved leasing company Delivery Order (DO). ' +
        'The vehicle is released only after full payment or leasing funds clear. Prices may change ' +
        'with government taxes, duties and registration fees until the final invoice is issued.',
        '<b>Registration &amp; insurance:</b> DMT registration and valid insurance must be in place ' +
        'before the vehicle leaves the showroom. Neither the Branch nor Head Office is liable for ' +
        'DMT plate delays.',
        '<b>Risk:</b> all risk of damage, accident and theft passes to the Buyer once the vehicle ' +
        'leaves the showroom.',
      ]);
      f.para('7. Responsibilities of the Branch and Head Office', STYLE.h2);
      f.para('Questions about the retail price, delivery date, accessories and registration paperwork ' +
        "are between the Buyer and the Selling Branch. Head Office's liability as importer is " +
        'limited to repairing or replacing verified manufacturing defects under clauses 2 and 3.');

      // Clause 8 travels with the signatures so they never sit alone on a page.
      const tail = [
        ['para', '8. Copies of This Agreement', STYLE.h2],
        ['para', 'The original of this agreement is the printed copy signed by the Buyer and the Selling ' +
          "Branch at delivery. An electronic copy is also sent to the Buyer's WhatsApp number " +
          'above; that copy is computer-generated, carries the same agreement number, and is ' +
          'valid without a signature as a true copy of the signed original.'],
        ['para', `<b>Verification:</b> Agreement ${esc(agr)} · Chassis ${esc(b.chassis_no)} · Issued ${dmyhm(d)}`],
        ['space', 8],
      ];
      if (wa) {
        tail.push(['para', `This is a computer-generated copy of agreement ${esc(agr)} and requires no ` +
          `signature.<br/>${authorised}.`, STYLE.note]);
      } else {
        tail.push(['sig', [
          [`<b>For ${esc(br)} (authorised by ${esc(lg)})</b>`, '<b>Buyer</b>'],
          [`Signature &amp; stamp: ${LINE}`, `Signature: ${LINE}`],
          [`Name: ${LINE}`, `Name: ${esc(c.name)}`],
          [`Date: ${LINE}`, `Date: ${LINE}`],
        ]], ['space', 10], ['para', authorised, STYLE.note]);
      }
      f.keep(tail);
    }, wa ? waNote(agr) : '');
  }

  // ---------------------------------------------------------------- RETURN NOTE
  async function returnNote({ note, bikes, settings }) {
    const st = settings || {}, no = v(note.note_no), d = toDate(note.date_created) || new Date();
    bikes = bikes || [];
    return flowDoc(st, 'RETURN NOTE', [no, dmy(d)], (f) => {
      f.para('RETURN NOTE — BIKES RETURNED TO HEAD OFFICE', STYLE.title);
      f.para(`${esc(no)} · ${dmy(d)} · ${bikes.length} bike(s)`, STYLE.sub);
      if (v(note.notes)) { f.para(`<b>Notes:</b> ${esc(note.notes)}`); f.space(4); }
      let total = 0;
      const body = bikes.map((b, i) => {
        total += num(b.cost_price);
        return [P(String(i + 1)), P(join([b.brand, b.model], ' ')), P(b.chassis_no), P(b.engine_no),
          P(v(b.color) || '—'), P(money(b.cost_price || 0), { halign: 'right' })];
      });
      const tot = { fillColor: c255(LABEL_BG) };
      body.push([P('', tot), Object.assign(BOLD('TOTAL COST', tot), { colSpan: 4 }),
        P(money(total), Object.assign({ halign: 'right', fontStyle: 'bold', fontSize: 9 }, tot))]);
      f.table({
        head: [['#', 'Brand / Model', 'Chassis No.', 'Engine No.', 'Colour', { content: 'Cost (LKR)', styles: { halign: 'right' } }]],
        body,
        columnStyles: { 0: { cellWidth: 22 }, 1: { cellWidth: 140 }, 2: { cellWidth: 120 }, 3: { cellWidth: 100 }, 4: { cellWidth: 58 }, 5: { cellWidth: 65 } },
      });
      f.space(40);
      f.keep([['sig', sig4('<b>Handed over by (Branch)</b>', '<b>Received by (Head Office)</b>')]]);
    });
  }

  // ---------------------------------------------------------------- goods documents
  function goodsTable(f, head, widths, rows, total) {
    const n = head.length, tot = { fillColor: c255(LABEL_BG), fontStyle: 'bold', fontSize: 10, halign: 'right' };
    const columnStyles = {};
    widths.forEach((w, i) => { columnStyles[i] = { cellWidth: w, halign: i >= n - 3 ? 'right' : 'left' }; });
    f.table({
      head: [head.map((h, i) => ({ content: h, styles: { halign: i >= n - 3 ? 'right' : 'left' } }))],
      body: rows.concat([[{ content: 'TOTAL (LKR)', colSpan: n - 1, styles: tot }, { content: money(total), styles: tot }]]),
      columnStyles,
      styles: { cellPadding: { top: 4, right: 6, bottom: 4, left: 6 } },
    });
  }

  async function receipt({ sale, lines, settings, copy = 'print' }) {
    const st = settings || {}, wa = copy === 'whatsapp';
    lines = lines || [];
    const no = v(sale.receipt_no), d = toDate(sale.date_created) || new Date();
    const voided = toDate(sale.voided_at);
    const total = lines.reduce((a, l) => a + num(l.line_total), 0);
    const method = v(sale.payment_method) || 'Cash';
    return flowDoc(st, voided ? 'RECEIPT — VOID' : 'RECEIPT', [no, dmy(d)], (f) => {
      const info = [['Date', dmyhm(d)], ['Customer', v(sale.customer_name) || 'Walk-in customer']];
      if (v(sale.customer_phone)) info.push(['Phone', sale.customer_phone]);
      info.push(['Payment', method]);
      if (voided) {
        f.para(`<font color="#D31D24" size="14"><b>VOID</b></font> &nbsp; Cancelled ${dmyhm(voided)}` +
          (v(sale.voided_by) ? ` by ${esc(sale.voided_by)}` : '') +
          ` · Reason: ${esc(sale.void_reason)} · Stock returned, not a valid receipt.`);
        f.space(10);
      }
      kvTable(f, info, 110);
      f.space(12);
      goodsTable(f, ['Item', 'Qty', 'Unit price', 'Amount'], [290, 50, 80, TW - 420],
        lines.map((l) => [RICH(`<font color="#777777">${esc(l.code)}</font>&nbsp;&nbsp;${esc(l.name)}`),
          qty(l.qty), money(l.unit_price), lineAmount(l.unit_price, l.line_total)]), total);
      f.space(8);
      f.para(`<b>Paid by ${esc(method)} · LKR ${money(total)}</b>`);
      f.space(24);
      if (wa) f.para(esc(waNote(no)), STYLE.note);
      else f.keep([['sig', receivedBy('Received by')]]);
    });
  }

  async function grn({ purchase, lines, vendor, settings }) {
    const st = settings || {}, vd = vendor || {};
    lines = lines || [];
    const no = v(purchase.grn_no), d = toDate(purchase.date_created) || new Date();
    const total = lines.reduce((a, l) => a + num(l.line_total), 0);
    return flowDoc(st, 'GOODS RECEIVED NOTE', [no, dmy(d)], (f) => {
      const info = [['Supplier', vd.name], ['Supplier phone', vd.phone], ['Supplier bill no.', purchase.supplier_bill_no],
        ['Payment', purchase.payment], ['Date received', dmyhm(d)]];
      if (v(purchase.notes)) info.push(['Notes', purchase.notes]);
      kvTable(f, info, 110);
      f.space(12);
      goodsTable(f, ['Code', 'Item', 'Qty', 'Unit cost', 'Amount'], [80, 215, 50, 75, TW - 420],
        lines.map((l) => [P(l.code), P(l.name), qty(l.qty), money(l.unit_cost), money(l.line_total)]), total);
      f.space(36);
      f.keep([['sig', receivedBy('Received by (Branch)')]]);
    });
  }

  // ---------------------------------------------------------------- money documents
  function numTable(f, head, widths, rows, foot, nnum) {
    const n = head.length, bg = c255(LABEL_BG);
    const columnStyles = {};
    widths.forEach((w, i) => { columnStyles[i] = { cellWidth: w }; });
    // a foot row's first cell (its label) spans the blank cells after it
    const footRows = foot.map((r) => {
      let end = r.findIndex((x, i) => i > 0 && x !== '');
      if (end < 0) end = n;
      const out = [Object.assign({}, r[0], { colSpan: end, styles: Object.assign({}, r[0].styles, { fillColor: bg }) })];
      for (let i = end; i < n; i++) {
        const x = r[i] === '' ? { content: '' } : r[i];
        out.push(Object.assign({}, x, { styles: Object.assign({}, x.styles, { fillColor: bg }) }));
      }
      return out;
    });
    f.table({
      head: [head.map((h, i) => ({ content: h, styles: { halign: i >= n - nnum ? 'right' : 'left' } }))],
      body: rows.concat(footRows),
      columnStyles,
      styles: { cellPadding: { top: 3.5, right: 4, bottom: 3.5, left: 4 } },
    });
  }
  const RB = (text) => BOLD(text, { halign: 'right', fontSize: 9 });   // _CELL_RB

  async function statement({ vendor, data, settings }) {
    const st = settings || {}, vd = vendor || {}, dt = data || {};
    const today = ymd(new Date());
    const entries = dt.entries || [];
    const frm = v(dt.from) || (entries.length ? v(entries[0].date) : today);
    const to = v(dt.to) || today;
    const name = v(vd.name), ho = !!vd.is_ho, period = `${dateStr(frm)} to ${dateStr(to)}`;
    return flowDoc(st, 'STATEMENT', [period], (f) => {
      f.para(ho ? 'SETTLEMENT STATEMENT — HEAD OFFICE' : 'SUPPLIER STATEMENT', STYLE.title);
      f.para(`${esc(name)} · ${period}`, STYLE.sub);
      kvTable(f, [[ho ? 'Head Office' : 'Supplier', name], ['Phone', vd.phone], ['Address', vd.address], ['Period', period]], 110);
      f.space(12);
      const rows = [[P(dateStr(frm)), '', BOLD('Opening balance'), '', '', AMT(dt.opening_balance)]];
      for (const x of entries) {
        const dr = num(x.debit), cr = num(x.credit);
        rows.push([P(dateStr(x.date)), P(x.ref), P(x.description), dr ? AMT(dr) : '', cr ? AMT(cr) : '', AMT(x.balance)]);
      }
      numTable(f, ['Date', 'Ref', 'Description', 'Owed', 'Paid', 'Balance'], [58, 92, TW - 352, 66, 66, 70], rows, [
        [RB('Totals for the period'), '', '', AMT(dt.total_debit, true), AMT(dt.total_credit, true), ''],
        [RB('CLOSING BALANCE (LKR)'), '', '', '', '', AMT(dt.closing_balance, true)],
      ], 3);
      f.space(6);
      f.para('Owed = amount we owe (debit) · Paid = payments made (credit) · Amounts in LKR.', STYLE.note);
      f.space(30);
      f.keep([['sig', sig4(`<b>For ${esc(branch(st))}</b>`, `<b>For ${esc(name)}</b>`)]]);
    });
  }

  async function voucher({ payment, vendor, settings }) {
    const st = settings || {}, vd = vendor || {}, pay = payment || {};
    const no = v(pay.payment_no), d = toDate(pay.date_created) || new Date();
    return flowDoc(st, 'PAYMENT VOUCHER', [no, dmy(d)], (f) => {
      kvTable(f, [
        ['Voucher no.', no],
        ['Date', dmyhm(d)],
        ['Paid to', join([vd.name, vd.is_ho ? '(Head Office)' : ''], ' ')],
        ['Amount (LKR)', RICH(`<b>${signedMarkup(pay.amount, cents)}</b>`, { fontSize: 11 })],
        ['Amount in words', RICH(`<i>${esc(lkrWords(pay.amount))}</i>`)],
        ['Method', pay.method],
        ['Reference', pay.reference],
        ['Notes', pay.notes],
        ['Balance after payment', RICH(`LKR ${signedMarkup(pay.balance_after || 0)}`)],
      ], 130);
      f.space(40);
      f.keep([['sig', sig4(`<b>Paid by</b> (for ${esc(branch(st))})`, `<b>Received by</b> (for ${esc(vd.name)})`)]]);
    });
  }

  async function profit({ report, settings }) {
    const st = settings || {}, rp = report || {};
    const frm = v(rp.from), to = v(rp.to), period = `${dateStr(frm)} to ${dateStr(to)}`;
    const bikes = rp.bikes || {}, goods = rp.goods || {};
    return flowDoc(st, 'PROFIT REPORT', [period], (f, doc) => {
      f.para(`Period: ${period}`, STYLE.sub);
      // three summary boxes: BIKES / GOODS / TOTAL
      const bw = (PAGE_W - 2 * M - 24) / 3, rh = 17;
      if (f.y + 4 * rh > BOT) f.newPage();
      [['BIKES', bikes.revenue, bikes.cost, bikes.profit], ['GOODS', goods.revenue, goods.cost, goods.profit],
        ['TOTAL', rp.total_revenue, rp.total_cost, rp.total_profit]].forEach(([label, rev, cost, pr], i) => {
        const x = M + i * (bw + 12), y = f.y;
        doc.setFillColor(...c255(LABEL_BG)); doc.rect(x, y, bw, rh, 'F');
        stroke(doc, GRID, 0.5); doc.line(x, y + 3 * rh, x + bw, y + 3 * rh);
        stroke(doc, GRID, 0.8); doc.rect(x, y, bw, 4 * rh, 'S');
        const cellText = (t, cx, row, style, size, color, align) => {
          font(doc, style, size); fill(doc, color);
          doc.text(W(t), cx, y + row * rh + 3 + size, align ? { align } : undefined);
        };
        cellText(label, x + 6, 0, 'bold', 8.5, 0);
        [['Revenue', rev], ['Cost', cost], ['Profit', pr]].forEach(([k, n], r) => {
          const t = signedText(n);
          cellText(k, x + 6, r + 1, r === 2 ? 'bold' : 'normal', 8.5, 0);
          cellText(t, x + bw - 6, r + 1, r === 2 ? 'bold' : 'normal', r === 2 ? 9 : 8.5, t.startsWith('-') ? BRAND : 0, 'right');
        });
      });
      f.y += 4 * rh; f.prev = 0;
      f.para('Bike sales', STYLE.h2);
      const rows = (bikes.rows || []).map((r) => [P(r.invoice_no), P(dateStr(r.date)),
        RICH(`${esc(r.vehicle)}<br/><font size="7.5" color="#777777">${esc(r.chassis_no)}</font>`),
        P(v(r.customer) || '—'), AMT(r.revenue), AMT(r.cost), AMT(r.profit)]);
      if (rows.length) {
        numTable(f, ['Invoice', 'Date', 'Vehicle / Chassis', 'Customer', 'Revenue', 'Cost', 'Profit'],
          [76, 58, TW - 392, 72, 62, 62, 62], rows,
          [[RB(`TOTAL (${qty(bikes.count ?? rows.length)} bikes)`), '', '', '', AMT(bikes.revenue, true),
            AMT(bikes.cost, true), AMT(bikes.profit, true)]], 3);
      } else {
        f.para('No bike sales in this period.', STYLE.note);
      }
      f.para('Goods by category', STYLE.h2);
      const cats = (goods.by_category || []).map((c) => [P(v(c.category) || '—'), P(qty(c.qty), { halign: 'right' }),
        AMT(c.revenue), AMT(c.cost), AMT(c.profit)]);
      if (cats.length) {
        numTable(f, ['Category', 'Qty', 'Revenue', 'Cost', 'Profit'], [TW - 246, 60, 62, 62, 62], cats,
          [[RB('TOTAL'), '', AMT(goods.revenue, true), AMT(goods.cost, true), AMT(goods.profit, true)]], 4);
      } else {
        f.para('No goods sales in this period.', STYLE.note);
      }
      f.space(10);
      f.para('Revenue is the bike net price or goods qty × unit price (FREE items count 0); ' +
        "cost is the bike's current cost price or the goods unit cost at sale.", STYLE.note);
    });
  }

  // ---------------------------------------------------------------- PDI (pdf-lib overlay on the template)
  async function pdi({ bike }) {
    const { PDFDocument, StandardFonts, rgb } = G.PDFLib;
    const b = bike || {};
    const pdf = await PDFDocument.load(await asset(PDI_TEMPLATE));
    const helv = await pdf.embedFont(StandardFonts.Helvetica);
    const ok = new Set(helv.getCharacterSet());
    const clean = (s) => Array.from(v(s).replace(/[\r\n\t]+/g, ' ')).map((ch) => ok.has(ch.codePointAt(0)) ? ch : '?').join('');
    const today = new Date();
    const ops = [   // [x, y, value, size, maxWidth] (baselines in points, from fill_pdi)
      [118, 761, join([b.brand, b.model], ' '), 9, 175],
      [390, 761, b.chassis_no, 9, 165],
      [118, 741, b.engine_no, 9, 175],
      [390, 743, b.color, 9, 165],
      [168, 717, b.import_batch_ref, 9, 120],
      [388, 721, pad(today.getDate()), 9],        // PDI date: day blank
      [418, 721, pad(today.getMonth() + 1), 9],   // month blank (before the preprinted 2026)
      [390, 697, b.pdi_job_card_no, 9, 165],
    ];
    const page = pdf.getPage(0);
    for (const [x, y, value, size, maxW] of ops) {
      const t = clean(value);
      if (!t) continue;
      let z = size;
      while (maxW && z > 6 && helv.widthOfTextAtSize(t, z) > maxW) z -= 0.5;
      page.drawText(t, { x, y, size: z, font: helv, color: rgb(0.06, 0.06, 0.06) });
    }
    return new Blob([await pdf.save()], { type: 'application/pdf' });
  }

  // ---------------------------------------------------------------- file names (same as the PC)
  // no: the document number; statement -> [vendorName, from, to]; profit -> [from, to]; pdi -> chassis no.
  function fileName(kind, no, copy) {
    const sfx = suffix(copy), a = [].concat(no ?? '');
    switch (kind) {
      case 'invoice': return `Invoice_${safe(v(no))}${sfx}.pdf`;
      case 'agreement': {
        const n = v(no);
        return `Agreement_${safe(n.includes('-AGR-') ? n : agreementNo(n))}${sfx}.pdf`;
      }
      case 'reservation': return `Reservation_${safe(v(no))}.pdf`;
      case 'preorder': return `PreOrder_${safe(v(no))}.pdf`;
      case 'leasing': return 'Leasing_Proforma.pdf';
      case 'returnNote': return `ReturnNote_${safe(v(no))}.pdf`;
      case 'pdi': return `PDI_${safe(v(no))}.pdf`;
      case 'receipt': return `Receipt_${safe(v(no))}${sfx}.pdf`;
      case 'grn': return `GRN_${safe(v(no))}.pdf`;
      case 'voucher': return `Payment_${safe(v(no))}.pdf`;
      case 'statement': return `Statement_${slug(a[0])}_${safe(v(a[1]))}_${safe(v(a[2]))}.pdf`;
      case 'profit': return `Profit_${safe(v(a[0]))}_${safe(v(a[1]))}.pdf`;
      default: throw new Error(`Unknown document kind: ${kind}`);
    }
  }

  G.PDF = {
    invoice, agreement, reservation, preorder, leasing, returnNote, pdi, receipt, grn, statement, voucher, profit,
    lkrWords, fileName, agreementNo,
    setAssetLoader(fn) { loader = fn; cache.clear(); },
  };
})();
