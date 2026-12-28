/* Server: the PC Flask routes (app.py + models.py to_dict) as a local function over Store.state.
   Server.request(method, path, body) -> {status, data} | {status, blob, filename}. Same paths, JSON, rules
   and messages as the PC. Every mutation runs inside Store.tx, so a failing route changes nothing. */
(function () {
  'use strict';
  const USER = 'Phone';
  const HO_NAME = 'Prestige Bikes Head Office';
  const ITEM_CATEGORIES = ['Helmet', 'Oil', 'Parts', 'Accessory', 'Other'];
  const SUPPLIER_PAYMENT_METHODS = ['Cash', 'Bank Transfer', 'Cheque', 'Card'];

  class HttpError extends Error {
    constructor(status, data) { super(data.error); this.status = status; this.data = data; }
  }
  const fail = (error, status = 400, extra = {}) => { throw new HttpError(status, { error, ...extra }); };
  class Doc { constructor(blob, filename) { this.blob = blob; this.filename = filename; } }

  // =========================================================================
  // Python semantics
  // =========================================================================
  /** Python round(x, n): half-to-even on the double's exact decimal value. */
  function round(x, n = 2) {
    if (!Number.isFinite(x) || Math.abs(x) >= 1e15) return x;
    const [int, frac] = Math.abs(x).toFixed(100).split('.');   // exact expansion
    if (!/^50*$/.test(frac.slice(n))) return Number(x.toFixed(n));  // not a tie: toFixed is exact-nearest
    const kept = frac.slice(0, n);
    const lastDigit = Number((int + kept).slice(-1));
    return lastDigit % 2 === 0 ? Math.sign(x) * Number(`${int}.${kept}`) : Number(x.toFixed(n));
  }
  /** Python bool(): '', 0, None, False, [] and {} are falsy. */
  const truthy = v => !(v == null || v === '' || v === 0 || v === false ||
    (typeof v === 'object' && Object.keys(v).length === 0));
  /** Python int(); throws like ValueError/TypeError. */
  function pyInt(v) {
    if (typeof v === 'boolean') return +v;
    if (typeof v === 'number' && Number.isFinite(v)) return Math.trunc(v);
    if (typeof v === 'string' && /^\s*[+-]?\d+\s*$/.test(v)) return parseInt(v, 10);
    throw new TypeError(`invalid int: ${v}`);
  }
  /** Python float(); throws like ValueError/TypeError. */
  function pyFloat(v) {
    if (typeof v === 'boolean') return +v;
    if (typeof v === 'number') return v;
    if (typeof v === 'string') {
      const t = v.trim().toLowerCase();
      const m = /^([+-]?)(inf|infinity|nan)$/.exec(t);
      if (m) return m[2] === 'nan' ? NaN : m[1] === '-' ? -Infinity : Infinity;
      if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/.test(t)) return Number(t);
    }
    throw new TypeError(`invalid float: ${v}`);
  }
  /** _num: finite float; blank -> default. */
  function num(v, dflt) {
    const f = pyFloat(v == null || v === '' ? dflt : v);
    if (!Number.isFinite(f)) throw new TypeError(`not finite: ${v}`);
    return f;
  }
  const str = v => (v == null ? '' : String(v));
  const txt = v => (truthy(v) ? String(v).trim() : '');          // (d.get(k) or '').strip()
  const has = (d, k) => Object.prototype.hasOwnProperty.call(d, k);
  const getd = (d, k, dflt) => (has(d, k) ? d[k] : dflt);           // d.get(k, default)
  const fkId = v => { const n = truthy(v) ? Number(v) : NaN; return Number.isInteger(n) ? n : null; };

  const fmtNum = (x, dp) => round(x, dp).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  const fmt0 = x => fmtNum(x, 0);                                   // f'{x:,.0f}'
  const lkr = x => fmtNum(x, 2).replace(/\.00$/, '');               // _lkr
  const fmtG = x => String(Number((x || 0).toPrecision(6)));        // f'{x:g}' (shortcut: no exponent form)
  const sumBy = (rows, f) => rows.reduce((s, r) => s + f(r), 0);
  const _sum = (rows, key) => round(sumBy(rows, r => r[key]), 2);
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const byIdDesc = (a, b) => b.id - a.id;
  /** pdf_fill._safe / _slug (file names). */
  const safe = s => [...str(s)].map(ch => (/[\p{L}\p{N}]/u.test(ch) ? ch : '_')).join('');
  const slug = s => safe(s).split('_').filter(Boolean).join('_') || 'vendor';
  /** urllib.parse.quote (safe='/'). */
  const quote = s => encodeURIComponent(s)
    .replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase()).replace(/%2F/g, '/');

  // ---- local dates ('YYYY-MM-DDTHH:MM:SS', compared as strings)
  const now = () => Store.now();
  const ymd = s => (s ? s.slice(0, 10) : '');
  const ymdhm = s => (s ? s.slice(0, 16).replace('T', ' ') : '');
  const monthStart = () => now().slice(0, 8) + '01T00:00:00';
  function parseDay(s) {                                            // strptime('%Y-%m-%d') or null
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? Store.now(d).slice(0, 10) + 'T00:00:00' : null;
  }
  function addDay(day) {
    const [y, m, d] = day.slice(0, 10).split('-').map(Number);
    return Store.now(new Date(y, m - 1, d + 1)).slice(0, 10) + 'T00:00:00';
  }

  // ---- rows
  const get = (st, t, id) => (id == null ? undefined : st[t].find(r => r.id === id));
  const need = row => row || fail('Not found.', 404);              // get_or_404
  const insert = (st, t, row) => { const r = { id: Store.nextId(st, t), ...row }; st[t].push(r); return r; };
  const tx = fn => Store.tx(fn);
  const S = () => Store.state;
  const settingsOf = st => {
    const s = {};
    for (const k in Store.DEFAULT_SETTINGS) s[k] = st.settings[k] ?? Store.DEFAULT_SETTINGS[k];
    return s;
  };

  // =========================================================================
  // models.py: numbering + to_dict
  // =========================================================================
  function nextSeq(st, table, field, prefix) {
    const P = prefix.toUpperCase();                                  // SQLite LIKE is case-insensitive
    let last = null;
    for (const r of st[table]) if (str(r[field]).toUpperCase().startsWith(P) && (!last || r.id > last.id)) last = r;
    let seq = 1;
    if (last && last[field]) {
      const tail = last[field].split('-').pop();
      seq = /^\s*[+-]?\d+\s*$/.test(tail) ? parseInt(tail, 10) + 1 : st[table].length + 1;
    }
    return prefix + String(seq).padStart(4, '0');
  }
  const year = () => new Date().getFullYear();
  const nextReservationNo = st => nextSeq(st, 'reservations', 'reservation_no', `EHL-RES-${year()}-`);
  const nextInvoiceNo = st => nextSeq(st, 'sales_orders', 'invoice_no', `EHL-${year()}-`);
  const nextReturnNoteNo = st => nextSeq(st, 'return_notes', 'note_no', `EHL-RTN-${year()}-`);
  const nextGrnNo = st => nextSeq(st, 'goods_purchases', 'grn_no', `EHL-GRN-${year()}-`);
  const nextReceiptNo = st => nextSeq(st, 'counter_sales', 'receipt_no', `EHL-R-${year()}-`);
  const nextSupplierPaymentNo = st => nextSeq(st, 'supplier_payments', 'payment_no', `EHL-PAY-${year()}-`);
  const nextItemCode = st => nextSeq(st, 'items', 'code', 'ITM-');
  const agreementNo = inv => (inv ? inv.replace('EHL-', 'EHL-AGR-') : null);

  const vendorDict = v => ({ id: v.id, name: v.name, contact_person: v.contact_person || '', phone: v.phone || '',
                             address: v.address || '', is_ho: !!v.is_ho });
  const customerDict = c => ({ id: c.id, name: c.name, phone: c.phone || '', address: c.address || '',
                               nic: c.nic || '', license_no: c.license_no || '', is_reseller: !!c.is_reseller });
  const poBikes = (st, po) => st.inventory.filter(b => b.purchase_order_id === po.id);
  function poDict(st, po) {
    const v = get(st, 'vendors', po.vendor_id);
    return { id: po.id, reference: po.reference || `PO-${po.id}`, vendor: v ? v.name : '—', vendor_id: po.vendor_id,
             item_count: poBikes(st, po).length, date_created: ymdhm(po.date_created), notes: po.notes || '' };
  }
  const costChangeDict = c => ({ old_cost: c.old_cost, new_cost: c.new_cost, reason: c.reason || '',
                                 username: c.username || '', date: ymdhm(c.date_created) });
  function bikeDict(st, b) {
    const v = get(st, 'vendors', b.vendor_id), note = get(st, 'return_notes', b.return_note_id);
    return {
      id: b.id, brand: b.brand, model: b.model, year: b.year, chassis_no: b.chassis_no, engine_no: b.engine_no,
      color: b.color || '', cost_price: b.cost_price, sales_price: b.sales_price, odometer: b.odometer || 0,
      import_batch_ref: b.import_batch_ref || '', pdi_job_card_no: b.pdi_job_card_no || '',
      vendor_id: b.vendor_id, vendor: v ? v.name : '', status: b.status, pdi_status: b.pdi_status,
      cost_changes: st.cost_changes.filter(c => c.inventory_id === b.id).map(costChangeDict),
      return_note_no: note ? note.note_no : null,
      cost_mode: b.cost_mode || null, margin_pct: b.margin_pct ?? null, margin_amount: b.margin_amount ?? null,
      from_dn: b.from_dn || null,
    };
  }
  const noteBikes = (st, n) => st.inventory.filter(b => b.return_note_id === n.id).sort((a, b) => a.id - b.id);
  function returnNoteDict(st, n) {
    const bikes = noteBikes(st, n);
    return {
      id: n.id, note_no: n.note_no, notes: n.notes || '', date: ymd(n.date_created),
      bikes: bikes.map(b => ({ id: b.id, brand: b.brand, model: b.model, chassis_no: b.chassis_no,
                               engine_no: b.engine_no, color: b.color || '', cost_price: b.cost_price })),
      total_cost: round(sumBy(bikes, b => b.cost_price || 0), 2),
    };
  }
  const shared = (st, key, id) => st.share_log.some(l => l[key] === id && l.status === 'shared');
  // _Line: code/name/line_total so line rows go straight to the PDF functions
  function line(st, l, priceKey) {
    const it = get(st, 'items', l.item_id);
    return { ...l, code: it ? it.code : '', name: it ? it.name : '', line_total: round(l.qty * l[priceKey], 2) };
  }
  const saleLineDict = (st, l) => {
    const x = line(st, l, 'unit_price');
    return { id: x.id, item_id: x.item_id, code: x.code, name: x.name, qty: x.qty, unit_price: x.unit_price,
             unit_cost: x.unit_cost, line_total: x.line_total };
  };
  const orderGoods = (st, o) => st.sale_lines.filter(l => l.sales_order_id === o.id);
  function orderDict(st, o) {
    const c = get(st, 'customers', o.customer_id), b = get(st, 'inventory', o.inventory_id);
    const goods = orderGoods(st, o).map(l => saleLineDict(st, l));
    const goodsTotal = round(sumBy(goods, g => g.line_total), 2);
    return {
      id: o.id, invoice_no: o.invoice_no, agreement_no: agreementNo(o.invoice_no), customer_id: o.customer_id,
      customer_name: c ? c.name : 'Unknown', customer_phone: c ? c.phone || '' : '',
      whatsapp_sent: shared(st, 'sales_order_id', o.id), is_reseller: c ? !!c.is_reseller : false,
      inventory_id: o.inventory_id, vehicle: b ? `${b.brand} ${b.model}` : 'Unknown',
      chassis_no: b ? b.chassis_no : '', engine_no: b ? b.engine_no : '',
      gross_amount: o.gross_amount, discount_amount: o.discount_amount, net_amount: o.net_amount,
      payment_method: o.payment_method, odometer_at_delivery: o.odometer_at_delivery || 0,
      date_issued: ymd(o.date_issued), goods_lines: goods, goods_total: goodsTotal,
      grand_total: round(o.net_amount + goodsTotal, 2),
      reg_type: o.reg_type || 'none', reg_fee: o.reg_fee || 0, ho_amount: b ? b.cost_price || 0 : 0,
    };
  }
  const resPayments = (st, r) => st.payments.filter(p => p.reservation_id === r.id);
  const paidTotal = (st, r) => round(sumBy(resPayments(st, r), p => p.amount), 2);
  const resInvoiceNo = (st, r) => { const o = get(st, 'sales_orders', r.sales_order_id); return o ? o.invoice_no : null; };
  const paymentDict = p => ({ id: p.id, amount: p.amount, method: p.method || 'Cash', reference: p.reference || '',
                              date: ymdhm(p.date_created) });
  function resDict(st, r) {
    const c = get(st, 'customers', r.customer_id), b = get(st, 'inventory', r.inventory_id);
    const paid = paidTotal(st, r);
    return {
      id: r.id, reservation_no: r.reservation_no, customer_id: r.customer_id,
      customer_name: c ? c.name : 'Unknown', is_reseller: c ? !!c.is_reseller : false,
      inventory_id: r.inventory_id, vehicle: b ? `${b.brand} ${b.model}` : 'Unknown', chassis_no: b ? b.chassis_no : '',
      gross_amount: r.gross_amount, discount_amount: r.discount_amount, net_amount: r.net_amount,
      advance_amount: r.advance_amount, paid_amount: paid, balance_amount: round(r.net_amount - paid, 2),
      payment_method: r.payment_method, status: r.status, sales_order_id: r.sales_order_id,
      invoice_no: resInvoiceNo(st, r), payments: resPayments(st, r).map(paymentDict), reg_type: r.reg_type || 'none',
      date_created: ymd(r.date_created),
    };
  }
  function itemDict(i) {
    const qty = i.qty_on_hand || 0, cost = i.cost_price || 0;
    return { id: i.id, code: i.code, name: i.name, category: i.category, unit: i.unit || 'pcs', brand: i.brand || '',
             cost_price: cost, sales_price: i.sales_price || 0, reorder_level: i.reorder_level || 0,
             qty_on_hand: qty, active: !!i.active, low_stock: qty <= (i.reorder_level || 0),
             stock_value: round(qty * cost, 2) };
  }
  const moveDict = m => ({ id: m.id, qty: m.qty, kind: m.kind, unit_cost: m.unit_cost, ref: m.ref || '',
                           reason: m.reason || '', username: m.username || '', date: ymdhm(m.date_created) });
  const grnLines = (st, p) => st.goods_purchase_lines.filter(l => l.purchase_id === p.id).map(l => line(st, l, 'unit_cost'));
  function grnDict(st, p) {
    const v = get(st, 'vendors', p.vendor_id), lines = grnLines(st, p);
    return { id: p.id, grn_no: p.grn_no, vendor_id: p.vendor_id, vendor: v ? v.name : '',
             supplier_bill_no: p.supplier_bill_no || '', payment: p.payment, notes: p.notes || '',
             username: p.username || '', date: ymdhm(p.date_created),
             lines: lines.map(l => ({ item_id: l.item_id, code: l.code, name: l.name, qty: l.qty,
                                      unit_cost: l.unit_cost, line_total: l.line_total })),
             total: round(sumBy(lines, l => l.line_total), 2) };
  }
  const saleLines = (st, s) => st.sale_lines.filter(l => l.counter_sale_id === s.id);
  const saleDict = (st, s) => ({
    id: s.id, receipt_no: s.receipt_no, customer_id: s.customer_id, customer_name: s.customer_name || '',
    customer_phone: s.customer_phone || '', payment_method: s.payment_method, total: s.total,
    username: s.username || '', date: ymdhm(s.date_created), lines: saleLines(st, s).map(l => saleLineDict(st, l)),
    voided: s.voided_at != null, void_reason: s.void_reason || '', voided_by: s.voided_by || '',
    voided_at: ymdhm(s.voided_at), whatsapp_sent: shared(st, 'counter_sale_id', s.id),
  });
  function supPayDict(st, p) {
    const v = get(st, 'vendors', p.vendor_id);
    return { id: p.id, payment_no: p.payment_no, vendor_id: p.vendor_id, vendor: v ? v.name : '', amount: p.amount,
             method: p.method, reference: p.reference || '', notes: p.notes || '', username: p.username || '',
             date: ymdhm(p.date_created) };
  }
  const shareLogDict = l => ({ to_number: l.to_number, documents: l.documents, status: l.status, error: l.error || '',
                               username: l.username || '', date: ymdhm(l.date_created) });

  // =========================================================================
  // Router
  // =========================================================================
  const routes = [];
  const on = (method, pattern, fn) => routes.push({
    method, fn, re: new RegExp('^' + pattern.replace(/<(\w+)>/g, '(?<$1>\\d+)') + '$') });

  async function request(method, path, body) {
    const url = new URL(path, 'http://local');
    const m = String(method || 'GET').toUpperCase();
    let otherMethod = false;
    for (const r of routes) {
      const hit = r.re.exec(url.pathname);
      if (!hit) continue;
      if (r.method !== m) { otherMethod = true; continue; }
      const params = {};
      for (const k in hit.groups || {}) params[k] = Number(hit.groups[k]);
      const d = body && typeof body === 'object' && !Array.isArray(body) ? body : {};    // request.json or {}
      try {
        const out = await r.fn(params, d, url.searchParams);
        return out instanceof Doc ? { status: 200, blob: out.blob, filename: out.filename } : { status: 200, data: out };
      } catch (e) {
        if (e instanceof HttpError) return { status: e.status, data: e.data };
        return { status: 500, data: { error: (e && e.message) || 'Unexpected error.' } };
      }
    }
    return otherMethod ? { status: 405, data: { error: 'Method not allowed.' } }
                       : { status: 404, data: { error: 'Not found.' } };
  }

  // =========================================================================
  // DASHBOARD + SETTINGS
  // =========================================================================
  on('GET', '/api/dashboard/stats', () => {
    const st = S(), ms = monthStart();
    const count = s => st.inventory.filter(b => b.status === s).length;
    const available = count('Available'), reserved = count('Reserved');
    const ho = hoVendor(st);
    const owed = ho ? balance(st, ho) : 0;
    const suppliers = sumBy(st.vendors.filter(v => !v.is_ho), v => Math.max(balance(st, v), 0));
    const month = st.sales_orders.filter(o => o.date_issued >= ms);
    const items = st.items.map(itemDict);
    const counter = sumBy(st.counter_sales.filter(s => s.date_created >= ms && !s.voided_at), s => s.total);
    const profit = sumBy(st.sale_lines.filter(l => l.date_created >= ms && !l.voided),
                         l => (l.unit_price - (l.unit_cost || 0)) * l.qty);
    return { in_stock: available + reserved, available, reserved, sold: count('Sold'), returned: count('Returned'),
             owed_to_ho: round(owed, 2), owed_to_suppliers: round(suppliers, 2),
             month_sales_count: month.length, month_sales_value: round(sumBy(month, o => o.net_amount), 2),
             goods_stock_value: round(sumBy(items, i => i.stock_value), 2),
             low_stock_count: items.filter(i => i.active && i.low_stock).length,
             month_counter_sales_value: round(counter, 2), month_goods_profit: round(profit, 2),
             ho_orders_open: st.ho_orders.filter(isOpen).length };
  });

  on('GET', '/api/settings', () => settingsOf(S()));
  on('PUT', '/api/settings', (p, d) => tx(st => {
    for (const k of Object.values(REG_SETTING)) if (has(d, k)) {
      let fee;
      try { fee = num(d[k]); } catch (e) { fee = -1; }
      if (fee < 0) fail('The registration fee must be a number, e.g. 30000.');
    }
    for (const k in d) if (has(Store.DEFAULT_SETTINGS, k)) st.settings[k] = str(d[k]).trim();   // never pin/gh/meta
    return { message: 'Settings saved.' };
  }));

  on('GET', '/api/dashboard/recent', () => {
    const st = S();
    return [...st.sales_orders].sort((a, b) => cmp(b.date_issued, a.date_issued) || b.id - a.id).slice(0, 8)
      .map(o => orderDict(st, o));
  });

  // =========================================================================
  // VENDORS + CUSTOMERS
  // =========================================================================
  on('GET', '/api/vendors', () => [...S().vendors].sort((a, b) => cmp(a.name, b.name)).map(vendorDict));
  on('POST', '/api/vendors', (p, d) => tx(st => {
    if (!txt(d.name)) fail('Vendor name is required.');
    const v = insert(st, 'vendors', { name: txt(d.name), contact_person: txt(d.contact_person), phone: txt(d.phone),
                                       address: txt(d.address), is_ho: false, created_at: now() });
    return { message: 'Vendor created.', id: v.id };
  }));
  on('PUT', '/api/vendors/<vid>', ({ vid }, d) => tx(st => {
    const v = need(get(st, 'vendors', vid));
    if (!txt(d.name)) fail('Vendor name is required.');
    Object.assign(v, { name: txt(d.name), contact_person: txt(d.contact_person), phone: txt(d.phone),
                       address: txt(d.address) });
    return { message: 'Vendor updated.' };
  }));
  on('DELETE', '/api/vendors/<vid>', ({ vid }) => tx(st => {
    const v = need(get(st, 'vendors', vid));
    const n = t => st[t].filter(r => r.vendor_id === vid).length;
    const bikes = n('inventory'), pos = n('purchase_orders'), grns = n('goods_purchases'), pays = n('supplier_payments');
    if (bikes || pos || grns || pays) {
      const bits = [];
      if (bikes) bits.push(`${bikes} vehicle(s)`);
      if (pos) bits.push(`${pos} purchase order(s)`);
      if (grns) bits.push(`${grns} goods purchase(s)`);
      if (pays) bits.push(`${pays} payment(s)`);
      fail(`Cannot delete "${v.name}" — linked to ${bits.join(' and ')}. Reassign or remove those first.`);
    }
    st.vendors = st.vendors.filter(r => r !== v);
    return { message: `Vendor "${v.name}" deleted.` };
  }));

  on('GET', '/api/customers', () => [...S().customers].sort((a, b) => cmp(a.name, b.name)).map(customerDict));
  const customerFields = d => ({ name: txt(d.name), phone: txt(d.phone), address: txt(d.address), nic: txt(d.nic),
                                 license_no: txt(d.license_no), is_reseller: truthy(d.is_reseller) });
  on('POST', '/api/customers', (p, d) => tx(st => {
    if (!txt(d.name)) fail('Customer name is required.');
    const c = insert(st, 'customers', { ...customerFields(d), created_at: now() });
    return { message: 'Customer created.', id: c.id };
  }));
  on('PUT', '/api/customers/<cid>', ({ cid }, d) => tx(st => {
    const c = need(get(st, 'customers', cid));
    if (!txt(d.name)) fail('Customer name is required.');
    Object.assign(c, customerFields(d));
    return { message: 'Customer updated.' };
  }));
  on('DELETE', '/api/customers/<cid>', ({ cid }) => tx(st => {
    const c = need(get(st, 'customers', cid));
    const orders = st.sales_orders.filter(o => o.customer_id === cid).length;
    const resv = st.reservations.filter(r => r.customer_id === cid).length;
    if (orders || resv) {
      const bits = [];
      if (orders) bits.push(`${orders} invoice(s)`);
      if (resv) bits.push(`${resv} reservation(s)`);
      fail(`Cannot delete "${c.name}" — linked to ${bits.join(' and ')}.`);
    }
    st.customers = st.customers.filter(r => r !== c);
    return { message: `Customer "${c.name}" deleted.` };
  }));

  // =========================================================================
  // INVENTORY (bikes)
  // =========================================================================
  on('GET', '/api/inventory', () => { const st = S(); return [...st.inventory].sort(byIdDesc).map(b => bikeDict(st, b)); });
  on('GET', '/api/inventory/<iid>', ({ iid }) => bikeDict(S(), need(get(S(), 'inventory', iid))));

  /** _validate_bike_payload -> [clean, error] */
  function validateBike(st, d, existing = null) {
    for (const f of ['brand', 'model', 'year', 'chassis_no', 'engine_no'])
      if (str(d[f]).trim() === '') return [null, `Field "${f}" is required.`];
    let yr;
    try { yr = pyInt(d.year); } catch (e) { return [null, 'Year must be a number.']; }
    const numf = (v, name) => { try { return pyFloat(truthy(v) ? v : 0); } catch (e) { throw new Error(`${name} must be a number.`); } };
    let cost, sales, odo;
    try {
      cost = numf(d.cost_price, 'Cost');
      sales = numf(d.sales_price, 'Sales price');
      odo = numf(d.odometer, 'Odometer');
    } catch (e) { return [null, e.message]; }
    const chassis = str(d.chassis_no).trim(), engine = str(d.engine_no).trim();
    const dupC = st.inventory.find(b => b.chassis_no === chassis);
    if (dupC && (!existing || dupC.id !== existing.id)) return [null, `Chassis no. ${chassis} already exists.`];
    const dupE = st.inventory.find(b => b.engine_no === engine);
    if (dupE && (!existing || dupE.id !== existing.id)) return [null, `Engine no. ${engine} already exists.`];
    return [{
      brand: str(d.brand).trim(), model: str(d.model).trim(), year: yr, chassis_no: chassis, engine_no: engine,
      color: str(d.color).trim(), cost_price: cost, sales_price: sales, odometer: odo, vendor_id: fkId(d.vendor_id),
      import_batch_ref: str(d.import_batch_ref).trim(), pdi_job_card_no: str(d.pdi_job_card_no).trim(),
      pdi_status: getd(d, 'pdi_status', 'Pending'),
    }, null];
  }
  const newBike = (st, fields) => insert(st, 'inventory', {
    vendor_id: null, purchase_order_id: null, brand: '', model: '', year: 0, chassis_no: '', engine_no: '', color: '',
    cost_price: 0, sales_price: 0, odometer: 0, import_batch_ref: '', pdi_job_card_no: '', status: 'Available',
    pdi_status: 'Pending', return_note_id: null, created_at: now(), ...fields });

  const belowCostMsg = cost => `Price cannot go below the purchase cost (LKR ${fmt0(cost)}).`;

  /** _price_and_net -> [price, net, error] */
  function priceAndNet(d, bike, discount) {
    let price;
    try { price = d.price != null && d.price !== '' ? pyFloat(d.price) : pyFloat(bike.sales_price); }
    catch (e) { return [null, null, 'Price must be a number.']; }
    if (discount > price) return [null, null, 'Discount cannot exceed the sales price.'];
    const net = round(price - discount, 2);
    if (net < (bike.cost_price || 0)) return [null, null, belowCostMsg(bike.cost_price || 0)];
    return [price, net, null];
  }

  function logCostChange(st, bike, newCost, reason) {
    insert(st, 'cost_changes', { inventory_id: bike.id, old_cost: bike.cost_price, new_cost: newCost, reason,
                                 username: USER, date_created: now() });
    bike.cost_price = newCost;
  }

  // Registration is INCLUDED in the bike price and goes to Head Office in full, so the branch % is taken on the rest:
  // cost = (price - fee) - % + fee, i.e. the usual cost plus the branch's % of the fee.
  const REG_SETTING = { cash: 'reg_fee_cash', leasing: 'reg_fee_leasing' };
  function regFee(st, type) {
    if (type === 'none') return 0;
    if (!has(REG_SETTING, type)) fail('Registration must be cash, leasing or none.');
    return num(settingsOf(st)[REG_SETTING[type]]);
  }
  const regCost = (bike, oldFee, fee) => (bike.cost_mode === 'percent'
    ? round(bike.cost_price + (fee - oldFee) * (bike.margin_pct || 0) / 100, 2) : bike.cost_price || 0);
  function setRegCost(st, bike, cost) {
    if (cost !== (bike.cost_price || 0)) logCostChange(st, bike, cost, 'Registration fee');
  }

  /** Sold/Reserved bike whose agreed net is now below its cost -> warning text, else null. */
  function costWarning(st, bike) {
    let deal;
    if (bike.status === 'Sold')
      deal = st.sales_orders.filter(o => o.inventory_id === bike.id).sort(byIdDesc)[0];
    else if (bike.status === 'Reserved')
      deal = st.reservations.find(r => r.inventory_id === bike.id && r.status === 'Active');
    else return null;
    if (deal && deal.net_amount < (bike.cost_price || 0))
      return `This bike is ${bike.status.toLowerCase()} at LKR ${fmt0(deal.net_amount)}, ` +
             `which is now below its cost (LKR ${fmt0(bike.cost_price)}).`;
    return null;
  }

  on('PUT', '/api/inventory/<iid>', ({ iid }, d) => tx(st => {
    const bike = need(get(st, 'inventory', iid));
    const [clean, err] = validateBike(st, d, bike);
    if (err) fail(err);
    // a Head Office bike's cost follows its price (price − margin) until it is sold
    const follows = !!bike.cost_mode && ['Available', 'Reserved'].includes(bike.status);
    if (follows) clean.cost_price = marginCost(bike, clean.sales_price);
    if (follows && clean.cost_price < 0) fail(negativeCostMsg);
    if (['Available', 'Reserved'].includes(bike.status) && clean.sales_price < clean.cost_price)
      fail(belowCostMsg(clean.cost_price));
    if (clean.cost_price !== bike.cost_price)
      logCostChange(st, bike, clean.cost_price, follows ? 'Price change' : txt(d.cost_reason) || 'Edited');
    Object.assign(bike, clean);
    if (has(d, 'status') && !['Sold', 'Returned'].includes(bike.status)) bike.status = d.status;
    return { message: 'Vehicle updated.', warning: costWarning(st, bike) };
  }));

  on('PUT', '/api/inventory/<iid>/cost', ({ iid }, d) => tx(st => {
    const bike = need(get(st, 'inventory', iid));
    const reason = txt(d.reason);
    let cost;
    try { cost = round(pyFloat(d.cost), 2); } catch (e) { fail('Cost must be a number.'); }
    if (cost < 0) fail('Cost cannot be negative.');
    if (!reason) fail('A reason is required to change the cost.');
    logCostChange(st, bike, cost, reason);
    const out = { message: `Cost updated to LKR ${fmt0(cost)}.` };
    const warning = costWarning(st, bike);
    if (warning) out.warning = warning;
    return out;
  }));

  /** Head Office bikes: cost = price − margin (percent of the price, or a fixed LKR amount). */
  const marginCost = (b, price) => round(b.cost_mode === 'fixed' ? price - (b.margin_amount || 0)
                                                                 : price * (1 - (b.margin_pct || 0) / 100), 2);
  const negativeCostMsg = 'Cost cannot be negative: the margin is more than the price.';
  on('PUT', '/api/inventory/<iid>/margin', ({ iid }, d) => tx(st => {
    const bike = need(get(st, 'inventory', iid));
    if (bike.status === 'Sold') fail('This bike is sold: its margin can no longer change.');
    if (bike.status === 'Returned') fail('This vehicle was returned to Head Office.');
    const mode = d.mode;
    if (!['percent', 'fixed'].includes(mode)) fail('Margin mode must be percent or fixed.');
    let val;
    try { val = round(num(mode === 'percent' ? d.pct : d.amount), 2); } catch (e) { fail('Margin must be a number.'); }
    if (val < 0) fail('Margin cannot be negative.');
    const next = { cost_mode: mode, margin_pct: mode === 'percent' ? val : bike.margin_pct ?? marginPct(st),
                   margin_amount: mode === 'fixed' ? val : bike.margin_amount ?? 0 };
    const cost = marginCost(next, bike.sales_price);
    if (cost < 0) fail(negativeCostMsg);
    Object.assign(bike, next);
    if (cost !== bike.cost_price) logCostChange(st, bike, cost, 'Margin change');
    const out = { message: `Margin saved: cost now LKR ${fmt0(cost)}.` };
    const warning = costWarning(st, bike);
    if (warning) out.warning = warning;
    return out;
  }));

  // =========================================================================
  // EXCEL HELPERS ({rows} = first sheet as a 2D array, header row included if any)
  // =========================================================================
  const normalizeCol = s => [...str(s).toLowerCase()].filter(ch => /[\p{L}\p{N}]/u.test(ch)).join('');
  /** _resolve_columns -> [{field: column index}, missing fields] */
  function resolveColumns(columns, fields) {
    const lookup = {};
    columns.forEach((c, i) => { lookup[normalizeCol(c)] = i; });
    const resolved = {}, missing = [];
    for (const [field, aliases] of Object.entries(fields)) {
      const a = aliases.find(x => has(lookup, x));
      if (a !== undefined) resolved[field] = lookup[a]; else missing.push(field);
    }
    return [resolved, missing];
  }
  const blank = v => v == null || str(v).trim() === '';
  /** Sheet rows like pandas sees them: trailing empty rows dropped, header names (blank -> 'Unnamed: i'). */
  function sheet(rows) {
    rows = rows.map(r => (Array.isArray(r) ? r : []));
    while (rows.length && rows[rows.length - 1].every(blank)) rows.pop();
    const width = rows.reduce((w, r) => Math.max(w, r.length), 0);
    const header = rows[0] || [];
    const columns = Array.from({ length: width }, (_, i) => (blank(header[i]) ? `Unnamed: ${i}` : str(header[i]).trim()));
    return { rows, width, columns };
  }

  on('GET', '/api/purchase-orders', () => { const st = S(); return [...st.purchase_orders].sort(byIdDesc).map(p => poDict(st, p)); });
  on('GET', '/api/purchase-orders/<pid>', ({ pid }) => {
    const st = S(), po = need(get(st, 'purchase_orders', pid));
    return { ...poDict(st, po), source_file: po.source_file || '',
             items: poBikes(st, po).map(b => ({ id: b.id, brand: b.brand, model: b.model, year: b.year,
               chassis_no: b.chassis_no, engine_no: b.engine_no, color: b.color || '', cost_price: b.cost_price,
               sales_price: b.sales_price, status: b.status })) };
  });
  on('PUT', '/api/purchase-orders/<pid>', ({ pid }, d) => tx(st => {
    const po = need(get(st, 'purchase_orders', pid));
    po.reference = txt(d.reference) || null;
    po.vendor_id = fkId(d.vendor_id);
    po.notes = txt(d.notes) || null;
    return { message: `Purchase order #${po.id} updated.` };
  }));

  // =========================================================================
  // RETURN TO HEAD OFFICE
  // =========================================================================
  on('GET', '/api/returns', () => { const st = S(); return [...st.return_notes].sort(byIdDesc).map(n => returnNoteDict(st, n)); });
  on('POST', '/api/returns', (p, d) => tx(st => {
    const ids = truthy(d.inventory_ids) ? d.inventory_ids : [];
    if (!Array.isArray(ids) || !ids.length) fail('Select at least one bike to return.');
    const want = new Set(ids.map(Number));
    const bikes = st.inventory.filter(b => want.has(b.id)).sort((a, b) => a.id - b.id);
    if (bikes.length !== new Set(ids).size) fail('One or more selected bikes do not exist.');
    const notAvail = bikes.filter(b => b.status !== 'Available').map(b => b.chassis_no);
    if (notAvail.length) fail('Only Available bikes can be returned: ' + notAvail.join(', ') + ' are not.');
    const note = insert(st, 'return_notes', { note_no: nextReturnNoteNo(st), notes: txt(d.notes) || null,
                                              username: USER, date_created: now() });
    for (const b of bikes) { b.status = 'Returned'; b.return_note_id = note.id; }
    return { message: `Return note ${note.note_no} created for ${bikes.length} bike(s).`, id: note.id,
             note_no: note.note_no };
  }));

  // =========================================================================
  // HEAD OFFICE LINK (LINK_SPEC.md): HO stock copy, orders to HO, dispatches arrive as HO purchases
  // =========================================================================
  const nextOrderNo = st => nextSeq(st, 'ho_orders', 'order_no', `EHL-ORD-${year()}-`);
  const marginPct = st => { try { return num(settingsOf(st).branch_margin_pct, 3); } catch (e) { return 3; } };
  const hoStock = st => (st.link.ho && Array.isArray(st.link.ho.stock) ? st.link.ho.stock : []);
  const hoStatus = o => (o.ho && o.ho.status) || '';
  /** Still waiting for bikes: sent, and HO has not rejected or cancelled it. */
  const isOpen = o => o.status === 'Sent' && !['Rejected', 'Cancelled'].includes(hoStatus(o));
  const canCancel = o => o.status === 'Sent' && !['Dispatched', 'Received', 'Cancelled'].includes(hoStatus(o));
  /** Status to show: ours once Cancelled/Received, else HO's (its 'New' = our 'Sent'). */
  const orderStatus = o => (o.status !== 'Sent' ? o.status : hoStatus(o) && hoStatus(o) !== 'New' ? hoStatus(o) : 'Sent');
  /** chassis -> order_no of our open orders */
  function ordered(st) {
    const m = {};
    for (const o of st.ho_orders.filter(isOpen)) for (const l of o.lines) if (l.chassis_no) m[l.chassis_no] = o.order_no;
    return m;
  }
  const hoOrderDict = o => ({
    id: o.id, order_no: o.order_no, kind: o.kind, status: o.status, display_status: orderStatus(o),
    reason: (o.ho && o.ho.reason) || '', date: ymdhm(o.date), lines: o.lines, customer_id: o.customer_id,
    customer: o.customer, advance: o.advance, notes: o.notes || '', dn_no: (o.ho && o.ho.dn_no) || null,
    bikes: (o.ho && o.ho.bikes) || [], can_cancel: canCancel(o),
  });

  on('GET', '/api/ho/stock', () => {
    const st = S(), mine = ordered(st);
    return { updated_at: (st.link.ho && st.link.ho.updated_at) || null,
             stock: hoStock(st).map(b => ({ ...b, on_order: b.held_for || mine[b.chassis_no] || null })) };
  });
  on('GET', '/api/ho/orders', () => [...S().ho_orders].sort(byIdDesc).map(hoOrderDict));
  on('POST', '/api/ho/orders', (p, d) => tx(st => {
    const kind = d.kind;
    if (!['restock', 'customer'].includes(kind)) fail('Order type must be restock or customer.');
    if (!Array.isArray(d.lines) || !d.lines.length) fail('Add at least one bike or model to the order.');
    let cust = null;
    if (kind === 'customer') {
      try { cust = get(st, 'customers', pyInt(d.customer_id)); } catch (e) { cust = null; }
      if (!cust) fail('Select the customer for a pre-order.');
    }
    const stock = hoStock(st), taken = ordered(st), lines = [];
    for (const raw of d.lines) {
      const l = raw && typeof raw === 'object' ? raw : {};
      if (txt(l.chassis_no)) {
        const ch = txt(l.chassis_no), b = stock.find(x => x.chassis_no === ch);
        if (!b) fail(`Chassis ${ch} is not in Head Office stock.`);
        const held = b.held_for || taken[ch];
        if (held) fail(`Chassis ${ch} is already on order (${held}).`);
        taken[ch] = 'this order';
        lines.push({ chassis_no: ch, brand: b.brand, model: b.model, color: b.color || '', sales_price: b.sales_price });
      } else {
        let qty;
        try { qty = pyInt(l.qty == null || l.qty === '' ? 1 : l.qty); } catch (e) { qty = 0; }
        if (!txt(l.brand) || !txt(l.model)) fail('A model request needs a brand and a model.');
        if (qty < 1) fail('Quantity must be 1 or more.');
        lines.push({ brand: txt(l.brand), model: txt(l.model), color: txt(l.color), qty });
      }
    }
    let advance = null;
    const a = d.advance && typeof d.advance === 'object' ? d.advance : {};
    if (kind === 'customer' && truthy(a.amount)) {
      let amount;
      try { amount = round(num(a.amount), 2); } catch (e) { fail('Advance must be a number.'); }
      if (amount < 0) fail('Advance cannot be negative.');
      if (amount > 0) advance = { amount, method: txt(a.method) || 'Cash', reference: txt(a.reference), date: now() };
    }
    const o = insert(st, 'ho_orders', {
      order_no: nextOrderNo(st), kind, status: 'Sent', date: now(), lines, customer_id: cust ? cust.id : null,
      customer: cust ? { name: cust.name, phone: cust.phone || '', nic: cust.nic || '', address: cust.address || '' } : null,
      advance, notes: txt(d.notes), ho: null });
    return { message: `Order ${o.order_no} saved. Tap Sync to send it to Head Office.`, id: o.id, order_no: o.order_no };
  }));
  on('POST', '/api/ho/orders/<oid>/cancel', ({ oid }) => tx(st => {
    const o = need(get(st, 'ho_orders', oid));
    if (o.status === 'Cancelled') fail(`Order ${o.order_no} is already cancelled.`);
    if (!canCancel(o)) fail(`Order ${o.order_no} was dispatched already and cannot be cancelled.`);
    o.status = 'Cancelled';
    let msg = `Order ${o.order_no} cancelled. Tap Sync to tell Head Office.`;
    if (o.advance) msg += ` Refund the advance of LKR ${fmt0(o.advance.amount)} to the customer.`;
    return { message: msg };
  }));

  /** Pre-order customer at the branch: the one picked, else matched by phone, else created. */
  function preorderCustomer(st, o) {
    const c = o.customer || {}, phone = txt(c.phone);
    const found = get(st, 'customers', o.customer_id) || (phone && st.customers.find(x => txt(x.phone) === phone));
    return found ? found.id : insert(st, 'customers', { ...customerFields(c), created_at: now() }).id;
  }

  /** ho.json -> draft (LINK_SPEC "Branch side rules"). Writes only what differs, so a repeat changes nothing. */
  function applyHo(st, ho) {
    const notes = [];
    const copy = { stock: Array.isArray(ho.stock) ? ho.stock : [], updated_at: ho.updated_at || null };
    if (JSON.stringify(st.link.ho) !== JSON.stringify(copy)) st.link.ho = copy;
    const hoOrders = ho.orders && typeof ho.orders === 'object' ? ho.orders : {};
    for (const o of st.ho_orders) {
      const h = hoOrders[o.order_no];
      if (!h || typeof h !== 'object') continue;
      const next = { status: str(h.status), reason: str(h.reason), bikes: Array.isArray(h.bikes) ? h.bikes.map(str) : [],
                     dn_no: h.dn_no || null };
      if (JSON.stringify(o.ho) === JSON.stringify(next)) continue;
      if (next.status !== hoStatus(o) && next.status === 'Accepted') notes.push(`Order ${o.order_no} accepted`);
      if (next.status !== hoStatus(o) && next.status === 'Rejected')
        notes.push(`Order ${o.order_no} rejected: ${next.reason || 'no reason given'}`);
      o.ho = next;
    }
    const done = new Set(st.purchase_orders.map(p => p.from_dn).filter(Boolean)), hv = hoVendor(st);
    for (const dn of Array.isArray(ho.dispatches) ? ho.dispatches : []) {
      if (!dn || !dn.dn_no || done.has(dn.dn_no)) continue;
      done.add(dn.dn_no);
      const po = insert(st, 'purchase_orders', { reference: dn.dn_no, vendor_id: hv ? hv.id : null, source_file: 'HO dispatch',
        notes: dn.order_no ? `Order ${dn.order_no}` : null, date_created: now(), from_dn: dn.dn_no });
      const pct = marginPct(st), added = [];
      for (const b of Array.isArray(dn.bikes) ? dn.bikes : []) {
        const ch = txt(b && b.chassis_no);
        if (!ch) continue;
        const price = round(Number(b.sales_price) || 0, 2), had = st.inventory.find(x => x.chassis_no === ch);
        if (had && had.status === 'Returned') {        // a bike we returned earlier, sent back by HO: back in stock
          Object.assign(had, { status: 'Available', purchase_order_id: po.id, sales_price: price,   // return_note_id kept: the old note still lists it
            cost_mode: 'percent', margin_pct: pct, margin_amount: 0, from_dn: dn.dn_no });
          logCostChange(st, had, round(price * (1 - pct / 100), 2), 'Re-dispatched by Head Office');
          added.push(had);
          continue;
        }
        if (had) continue;
        added.push(newBike(st, {
          vendor_id: hv ? hv.id : null, purchase_order_id: po.id, brand: str(b.brand), model: str(b.model),
          year: b.year ?? 0, chassis_no: ch, engine_no: str(b.engine_no), color: str(b.color), odometer: Number(b.odometer) || 0,
          import_batch_ref: str(b.import_batch_ref), pdi_job_card_no: str(b.pdi_job_card_no),
          pdi_status: b.pdi_status || 'Pending', sales_price: price, cost_mode: 'percent', margin_pct: pct, margin_amount: 0,
          cost_price: round(price * (1 - pct / 100), 2), from_dn: dn.dn_no, ho_id: b.ho_id ?? null }));
      }
      notes.push(`Dispatch ${dn.dn_no}: ${added.length} bike${added.length === 1 ? '' : 's'} received`);
      const o = st.ho_orders.find(x => x.order_no === dn.order_no);
      if (!o) continue;
      const cancelled = o.status === 'Cancelled';    // cancelled after HO dispatched: the bikes still arrive
      o.status = 'Received';
      if (o.kind !== 'customer' || cancelled || !added.length) continue;
      const custId = preorderCustomer(st, o), adv = o.advance || {};
      added.forEach((bike, i) => {                   // one reservation per bike; the advance goes on the first
        const [res] = newReservation(st, { custId, bike, price: bike.sales_price, discount: 0, net: bike.sales_price,
          advance: i === 0 ? adv.amount || 0 : 0, method: adv.method || 'Cash', notes: `Pre-order ${o.order_no}`,
          reference: ['Pre-order advance', adv.reference].filter(Boolean).join(' · ') });
        notes.push(`Reservation ${res.reservation_no} for ${o.customer ? o.customer.name : 'the customer'}`);
      });
    }
    return notes;
  }
  /** Idempotent: a dry run on a copy first, then ONE Store.tx and only when something changes. */
  async function linkApply(ho) {
    if (!ho || typeof ho !== 'object') throw new Error('ho.json is not a Head Office link file.');
    const dry = structuredClone(S());
    applyHo(dry, ho);
    if (JSON.stringify(dry) === JSON.stringify(S())) return [];
    return tx(st => applyHo(st, ho));
  }
  /** ehaliyagoda.json (without updated_at). */
  function linkBuild() {
    const st = S(), hv = hoVendor(st), sold = [];
    for (const o of st.sales_orders) {          // = the HO ledger: sold bikes at their current cost
      const b = get(st, 'inventory', o.inventory_id);
      if (b && b.status === 'Sold') sold.push({ chassis_no: b.chassis_no, brand: b.brand, model: b.model,
                                                invoice_no: o.invoice_no, date: o.date_issued, cost: b.cost_price || 0,
                                                reg_fee: o.reg_fee || 0 });
    }
    return {
      v: 1, from: 'ehaliyagoda', branch_name: settingsOf(st).branch_name,
      orders: st.ho_orders.map(o => ({ order_no: o.order_no, kind: o.kind, status: o.status, date: o.date,
        lines: o.lines.map(l => (l.chassis_no ? { chassis_no: l.chassis_no } : { brand: l.brand, model: l.model, color: l.color, qty: l.qty })),
        customer: o.customer, advance: o.advance, notes: o.notes })),
      received: st.purchase_orders.filter(p => p.from_dn).map(p => p.from_dn),
      returns: st.return_notes.map(n => ({ note_no: n.note_no, date: n.date_created, chassis: noteBikes(st, n).map(b => b.chassis_no) })),
      account: {
        margin_pct: marginPct(st), owed: hv ? balance(st, hv) : 0, sold,
        payments: st.supplier_payments.filter(p => hv && p.vendor_id === hv.id).map(p => ({ payment_no: p.payment_no,
          date: p.date_created, amount: p.amount, method: p.method, reference: p.reference || '' })),
        at_branch: st.inventory.filter(b => b.status !== 'Returned').map(b => ({ chassis_no: b.chassis_no, brand: b.brand,
          model: b.model, color: b.color || '', status: b.status, sales_price: b.sales_price, cost_price: b.cost_price,
          cost_mode: b.cost_mode || null,
          margin: b.cost_mode === 'fixed' ? b.margin_amount : b.cost_mode ? b.margin_pct : null })),   // % or LKR, per cost_mode
      },
    };
  }

  // =========================================================================
  // GOODS (accessories / quantity stock)
  // =========================================================================
  /** Rule 2: price >= cost, or exactly 0 (free giveaway). */
  function priceError(name, price, cost) {
    if (price < 0) return `${name}: price cannot be negative.`;
    if (price > 0 && price < (cost || 0)) return `${name}: price cannot go below cost (LKR ${lkr(cost)}).`;
    return null;
  }
  /** Rule 1: weighted average cost on receipt, 2 dp. */
  const avgCost = (oldQty, oldCost, qty, cost) =>
    (oldQty > 0 ? round((oldQty * oldCost + qty * cost) / (oldQty + qty), 2) : round(cost, 2));

  /** The only place qty_on_hand changes, so it always matches its stock_moves rows. */
  function move(st, item, qty, kind, ref = null, reason = null, unitCost = null) {
    item.qty_on_hand = round((item.qty_on_hand || 0) + qty, 3);
    insert(st, 'stock_moves', { item_id: item.id, qty, kind, unit_cost: unitCost == null ? item.cost_price : unitCost,
                                ref, reason, username: USER, date_created: now() });
  }

  /** _goods_lines: validate [{item_id, qty, unit_price}] -> [[item, qty, price]...]; writes nothing. */
  function goodsLines(st, raw) {
    if (!Array.isArray(raw) || !raw.length) fail('Add at least one item.');
    const out = [], needQty = {};
    for (const r of raw) {
      let item, qty, price;
      try {
        item = get(st, 'items', pyInt(r.item_id));
        qty = num(r.qty);
        price = round(num(r.unit_price, item ? item.sales_price : 0), 2);
      } catch (e) { fail('Each line needs an item, a quantity and a price (numbers).'); }
      if (!item) fail('Selected item does not exist.');
      if (!item.active) fail(`${item.name} is inactive and cannot be sold.`);
      if (qty <= 0) fail(`${item.name}: quantity must be more than zero.`);
      const err = priceError(item.name, price, item.cost_price);
      if (err) fail(err);
      needQty[item.id] = (needQty[item.id] || 0) + qty;
      if (needQty[item.id] > (item.qty_on_hand || 0) + 1e-9) fail(`${item.name}: only ${fmtG(item.qty_on_hand)} in stock.`);
      out.push([item, qty, price]);
    }
    return out;
  }
  function writeSaleLines(st, lines, ref, owner) {
    for (const [item, qty, price] of lines) {
      insert(st, 'sale_lines', { item_id: item.id, qty, unit_price: price, unit_cost: item.cost_price,
                                 counter_sale_id: null, sales_order_id: null, date_created: now(), voided: false, ...owner });
      move(st, item, -qty, 'SALE', ref);
    }
  }

  /** _item_payload -> [fields, error]. qty_on_hand and cost_price are never set here. */
  function itemPayload(st, d, item = null) {
    const name = txt(d.name);
    if (!name) return [null, 'Item name is required.'];
    const category = truthy(d.category) ? d.category : 'Other';
    if (!ITEM_CATEGORIES.includes(category)) return [null, 'Category must be one of: ' + ITEM_CATEGORIES.join(', ') + '.'];
    let sales, reorder;
    try { sales = round(num(d.sales_price, 0), 2); reorder = num(d.reorder_level, 0); }
    catch (e) { return [null, 'Sales price and reorder level must be numbers.']; }
    if (reorder < 0) return [null, 'Reorder level cannot be negative.'];
    const err = priceError(name, sales, item ? item.cost_price : 0);
    if (err) return [null, err];
    const code = txt(d.code) || (item ? item.code : nextItemCode(st));
    const dup = st.items.find(i => i.code === code);
    if (dup && dup !== item) return [null, `Item code ${code} already exists.`];
    const out = { code, name, category, unit: txt(d.unit) || 'pcs', brand: txt(d.brand), sales_price: sales,
                  reorder_level: reorder };
    if (has(d, 'active')) out.active = truthy(d.active);
    return [out, null];
  }
  const newItem = (st, fields) => insert(st, 'items', { code: '', name: '', category: 'Other', unit: 'pcs', brand: '',
    cost_price: 0, sales_price: 0, reorder_level: 0, qty_on_hand: 0, active: true, created_at: now(), ...fields });

  const ITEM_IMPORT_COLUMNS = ['Code', 'Name', 'Category', 'Unit', 'Brand', 'Cost', 'Sales Price', 'Reorder Level',
                               'Opening Qty'];
  const ITEM_ALIASES = {
    code: ['code', 'itemcode', 'sku'], name: ['name', 'itemname', 'item', 'description'], category: ['category'],
    unit: ['unit', 'uom'], brand: ['brand'], cost: ['cost', 'costprice', 'unitcost'],
    sales_price: ['salesprice', 'price', 'sellingprice'], reorder_level: ['reorderlevel', 'reorder', 'minqty'],
    qty: ['openingqty', 'qty', 'quantity', 'openingstock', 'stock'],
  };
  /** Excel cell -> clean str/null (1001 -> '1001'). */
  const cell = v => (v == null ? null : str(v).trim() || null);

  on('GET', '/api/items/import-template', () => {
    const X = globalThis.XLSX;
    if (!X) fail('Excel support (SheetJS) is not loaded.', 501);
    const ws = X.utils.aoa_to_sheet([ITEM_IMPORT_COLUMNS,
      ['', 'Studds Full Face Helmet', 'Helmet', 'pcs', 'Studds', 6500, 8500, 2, 5],
      ['OIL-10W40', 'Motul 3000 10W40 1L', 'Oil', 'btl', 'Motul', 1650, 2100, 6, 12]]);
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, ws, 'Goods');
    const bytes = X.write(wb, { type: 'array', bookType: 'xlsx' });
    return new Doc(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
                   'Goods_Import_Template.xlsx');
  });

  /** New code/name -> new item (+ opening stock at Cost); existing code (or name) -> update details only.
      All rows or nothing. {rows}: rows[0] is the header. */
  on('POST', '/api/items/import', (p, d) => tx(st => {
    if (!Array.isArray(d.rows)) fail('Please choose a .xlsx file.');
    const sh = sheet(d.rows);
    const [cols] = resolveColumns(sh.columns, ITEM_ALIASES);
    if (cols.name === undefined) fail('The sheet needs a "Name" column (download the template).');
    const cats = Object.fromEntries(ITEM_CATEGORIES.map(c => [c.toLowerCase(), c]));
    const errors = [], seen = new Set();
    let created = 0, updated = 0, opening = 0, ignoredQty = 0;
    sh.rows.slice(1).forEach((row, i) => {
      const n = i + 2;                                                // row 1 is the header
      const r = {};
      for (const k in ITEM_ALIASES) r[k] = cols[k] === undefined ? null : cell(row[cols[k]]);
      if (!Object.values(r).some(Boolean)) return;
      if (!r.name) return errors.push(`Row ${n}: name is missing.`);
      const key = (r.code || r.name).toLowerCase();
      if (seen.has(key)) return errors.push(`Row ${n}: "${r.code || r.name}" appears twice in the file.`);
      seen.add(key);
      let cost, qty;
      try { cost = round(num(r.cost, 0), 2); qty = num(r.qty, 0); }
      catch (e) { return errors.push(`Row ${n}: cost and opening qty must be numbers.`); }
      if (cost < 0 || qty < 0) return errors.push(`Row ${n}: cost and opening qty cannot be negative.`);
      const cat = r.category;
      if (cat && !has(cats, cat.toLowerCase()))
        return errors.push(`Row ${n}: category "${cat}" must be one of ` + ITEM_CATEGORIES.join(', ') + '.');
      let item = r.code ? st.items.find(it => it.code === r.code)
                        : st.items.find(it => str(it.name).toLowerCase() === r.name.toLowerCase());
      const fill = (v, k, dflt) => (v != null ? v : item ? item[k] : dflt);
      const dd = { code: r.code || (item ? item.code : null), name: r.name,
                   category: cats[(cat || '').toLowerCase()] || (item ? item.category : 'Other'),
                   unit: r.unit || (item ? item.unit : null), brand: fill(r.brand, 'brand', ''),
                   sales_price: fill(r.sales_price, 'sales_price', 0), reorder_level: fill(r.reorder_level, 'reorder_level', 0) };
      let [clean, err] = itemPayload(st, dd, item);
      if (!err && !item) err = priceError(r.name, clean.sales_price, cost);   // new item: check against its own cost
      if (err) return errors.push(`Row ${n}: ${err}`);
      if (item) {
        Object.assign(item, clean);
        updated++;
        if (qty) ignoredQty++;                       // stock of existing items changes only by GRN/adjust
      } else {
        item = newItem(st, { ...clean, cost_price: cost });
        if (qty) { move(st, item, qty, 'OPENING', 'Excel import', 'Opening stock', cost); opening++; }
        created++;
      }
    });
    if (errors.length) fail(`Nothing imported: ${errors.length} row(s) need fixing.`, 400, { errors: errors.slice(0, 50) });
    if (!created && !updated) fail('No item rows found in the sheet.');
    let msg = `${created} new item(s), ${updated} updated, opening stock on ${opening}.`;
    if (ignoredQty) msg += ` Opening qty ignored for ${ignoredQty} existing item(s): use Goods Purchase or Adjust stock.`;
    return { message: msg, created, updated, opening };
  }));

  on('GET', '/api/items', () => [...S().items].sort((a, b) => (!!b.active - !!a.active) || cmp(a.name, b.name)).map(itemDict));
  on('GET', '/api/items/low-stock', () => S().items.filter(i => i.active).sort((a, b) => cmp(a.name, b.name))
    .map(itemDict).filter(i => i.low_stock));
  on('POST', '/api/items', (p, d) => tx(st => {
    const [clean, err] = itemPayload(st, d);
    if (err) fail(err);
    const item = newItem(st, clean);
    return { message: `Item ${item.code} created.`, id: item.id, code: item.code };
  }));
  on('PUT', '/api/items/<iid>', ({ iid }, d) => tx(st => {
    const item = need(get(st, 'items', iid));
    const [clean, err] = itemPayload(st, { ...itemDict(item), ...d }, item);     // partial PUT ok
    if (err) fail(err);
    Object.assign(item, clean);
    return { message: `Item ${item.code} updated.` };
  }));
  on('POST', '/api/items/<iid>/adjust', ({ iid }, d) => tx(st => {
    const item = need(get(st, 'items', iid));
    const reason = txt(d.reason);
    let delta;
    try { delta = num(d.qty_delta); } catch (e) { fail('Quantity change must be a number.'); }
    if (!delta) fail('Enter a quantity change other than zero.');
    if (!reason) fail('A reason is required to adjust stock.');
    if ((item.qty_on_hand || 0) + delta < -1e-9) fail(`${item.name}: only ${fmtG(item.qty_on_hand)} in stock.`);
    move(st, item, delta, 'ADJUST', null, reason);
    return { message: `${item.name}: stock now ${fmtG(item.qty_on_hand)}.`, qty_on_hand: item.qty_on_hand };
  }));
  on('GET', '/api/items/<iid>/moves', ({ iid }) => {
    need(get(S(), 'items', iid));
    return S().stock_moves.filter(m => m.item_id === iid).sort(byIdDesc).map(moveDict);
  });

  on('GET', '/api/goods-purchases', () => { const st = S(); return [...st.goods_purchases].sort(byIdDesc).map(g => grnDict(st, g)); });
  on('POST', '/api/goods-purchases', (p, d) => tx(st => {
    let vendor;
    try { vendor = get(st, 'vendors', pyInt(d.vendor_id)); } catch (e) { vendor = null; }
    if (!vendor) fail('Select a supplier.');
    const payment = truthy(d.payment) ? d.payment : 'Cash';
    if (!['Cash', 'Credit'].includes(payment)) fail('Payment must be Cash or Credit.');
    const raw = d.lines;
    if (!Array.isArray(raw) || !raw.length) fail('Add at least one item.');
    const lines = [], sim = {};       // sim: item_id -> [qty, avg cost] after the earlier lines of this GRN
    for (const r of raw) {
      let item, qty, cost, price;
      try {
        item = get(st, 'items', pyInt(r.item_id));
        qty = num(r.qty);
        cost = round(num(r.unit_cost), 2);
        price = r.sales_price == null || r.sales_price === '' ? null : round(num(r.sales_price), 2);
      } catch (e) { fail('Each line needs an item, a quantity and a unit cost (numbers).'); }
      if (!item) fail('Selected item does not exist.');
      if (qty <= 0) fail(`${item.name}: quantity must be more than zero.`);
      if (cost < 0) fail(`${item.name}: unit cost cannot be negative.`);
      const [oq, oc] = sim[item.id] || [item.qty_on_hand || 0, item.cost_price || 0];
      sim[item.id] = [oq + qty, avgCost(oq, oc, qty, cost)];
      const err = price != null && priceError(item.name, price, sim[item.id][1]);
      if (err) fail(err);
      lines.push([item, qty, cost, price]);
    }
    const g = insert(st, 'goods_purchases', { grn_no: nextGrnNo(st), vendor_id: vendor.id,
      supplier_bill_no: txt(d.supplier_bill_no) || null, payment, notes: txt(d.notes) || null, username: USER,
      date_created: now() });
    for (const [item, qty, cost, price] of lines) {
      item.cost_price = avgCost(item.qty_on_hand || 0, item.cost_price || 0, qty, cost);
      if (price != null) item.sales_price = price;
      insert(st, 'goods_purchase_lines', { purchase_id: g.id, item_id: item.id, qty, unit_cost: cost });
      move(st, item, qty, 'GRN', g.grn_no, null, cost);
    }
    return { message: `GRN ${g.grn_no} saved.`, id: g.id, grn_no: g.grn_no };
  }));

  on('GET', '/api/counter-sales', () => { const st = S(); return [...st.counter_sales].sort(byIdDesc).map(s => saleDict(st, s)); });
  on('POST', '/api/counter-sales', (p, d) => tx(st => {
    let cust = null;
    if (truthy(d.customer_id)) {
      try { cust = get(st, 'customers', pyInt(d.customer_id)); } catch (e) { cust = null; }
      if (!cust) fail('Selected customer does not exist.');
    }
    const lines = goodsLines(st, d.lines);
    const sale = insert(st, 'counter_sales', {
      receipt_no: nextReceiptNo(st), customer_id: cust ? cust.id : null,
      customer_name: txt(d.customer_name) || (cust ? cust.name : null),
      customer_phone: txt(d.customer_phone) || (cust ? cust.phone : null),
      payment_method: truthy(d.payment_method) ? d.payment_method : 'Cash',
      total: round(sumBy(lines, ([, q, pr]) => round(q * pr, 2)), 2), username: USER, date_created: now(),
      voided_at: null, void_reason: null, voided_by: null });
    writeSaleLines(st, lines, sale.receipt_no, { counter_sale_id: sale.id });
    return { message: `Receipt ${sale.receipt_no} recorded.`, id: sale.id, receipt_no: sale.receipt_no };
  }));
  /** Cancel a receipt: stock goes back, it drops out of sales/profit. The row and its lines stay. */
  on('POST', '/api/counter-sales/<sid>/void', ({ sid }, d) => tx(st => {
    const sale = need(get(st, 'counter_sales', sid));
    if (sale.voided_at) fail(`Receipt ${sale.receipt_no} is already void.`);
    const reason = txt(d.reason);
    if (!reason) fail('Enter a reason for voiding this receipt.');
    for (const l of saleLines(st, sale)) {
      const item = get(st, 'items', l.item_id);
      if (item && l.qty) {
        // stock comes back at the cost it left with, so the average cost stays honest
        item.cost_price = avgCost(item.qty_on_hand || 0, item.cost_price || 0, l.qty, l.unit_cost || 0);
        move(st, item, l.qty, 'VOID', sale.receipt_no, reason, l.unit_cost);
      }
      l.voided = true;
    }
    Object.assign(sale, { voided_at: now(), void_reason: reason, voided_by: USER });
    return { message: `Receipt ${sale.receipt_no} voided; stock returned.` };
  }));

  // =========================================================================
  // MONEY — payables (Head Office + supplier credit), payments, profit report
  // =========================================================================
  const hoVendor = st => st.vendors.find(v => v.is_ho);

  /** All of a vendor's entries, oldest first, each with its running balance (debit = we owe more).
      Computed, never stored: the ONE source for payables, statements, the dashboard and payments. */
  function ledger(st, vendor) {
    const raw = [];
    if (vendor.is_ho) {   // sold bikes at their CURRENT cost, so a later cost change moves what is owed
      for (const o of st.sales_orders) {
        const b = get(st, 'inventory', o.inventory_id);
        if (b && b.status === 'Sold')
          raw.push([o.date_issued, o.invoice_no, `${b.brand} ${b.model} · ${b.chassis_no}` +
            (o.reg_fee ? ` · incl. registration ${lkr(o.reg_fee)}` : ''), b.cost_price || 0, 0]);
      }
    }
    for (const g of st.goods_purchases.filter(x => x.vendor_id === vendor.id && x.payment === 'Credit')) {
      const bill = g.supplier_bill_no ? ` · bill ${g.supplier_bill_no}` : '';
      raw.push([g.date_created, g.grn_no, 'Goods on credit' + bill, sumBy(grnLines(st, g), l => l.line_total), 0]);
    }
    for (const p of st.supplier_payments.filter(x => x.vendor_id === vendor.id)) {
      const ref = p.reference ? ` · ${p.reference}` : '';
      raw.push([p.date_created, p.payment_no, `Payment · ${p.method}${ref}`, 0, p.amount]);
    }
    let bal = 0;
    return raw.sort((a, b) => cmp(a[0], b[0])).map(([dt, ref, description, dr, cr]) => {
      bal = round(bal + dr - cr, 2);
      return { dt, date: ymd(dt), ref, description, debit: round(dr, 2), credit: round(cr, 2), balance: bal };
    });
  }
  const balance = (st, v) => { const led = ledger(st, v); return led.length ? led[led.length - 1].balance : 0; };

  /** _range: [from, to] (local 'YYYY-MM-DDT00:00:00') from ?from&to. Defaults: 1st of this month .. today. */
  function range(q) {
    const today = now().slice(0, 10);
    const f = parseDay(q.get('from') || today.slice(0, 8) + '01'), t = parseDay(q.get('to') || today);
    if (!f || !t) fail('Dates must be YYYY-MM-DD.');
    if (f > t) fail('The "from" date is after the "to" date.');
    return [f, t];
  }
  function statement(st, vendor, f, t) {
    const led = ledger(st, vendor), end = addDay(t);              // whole "to" day included
    const before = led.filter(e => e.dt < f);
    const rows = led.filter(e => f <= e.dt && e.dt < end).map(({ dt, ...e }) => e);
    const opening = before.length ? before[before.length - 1].balance : 0;
    return { vendor: vendorDict(vendor), from: ymd(f), to: ymd(t), opening_balance: opening, entries: rows,
             closing_balance: rows.length ? rows[rows.length - 1].balance : opening,
             total_debit: _sum(rows, 'debit'), total_credit: _sum(rows, 'credit') };
  }

  on('GET', '/api/payables', () => {
    const st = S(), out = [];
    for (const v of st.vendors) {
      const led = ledger(st, v);
      if (led.length) out.push({ vendor_id: v.id, name: v.name, is_ho: !!v.is_ho, total_debit: _sum(led, 'debit'),
                                 total_credit: _sum(led, 'credit'), balance: led[led.length - 1].balance });
    }
    return out.sort((a, b) => (a.is_ho === b.is_ho ? 0 : a.is_ho ? -1 : 1) || b.balance - a.balance);
  });
  on('GET', '/api/payables/<vid>', ({ vid }, d, q) => {
    const v = need(get(S(), 'vendors', vid));
    const [f, t] = range(q);
    return statement(S(), v, f, t);
  });
  on('POST', '/api/payables/<vid>/payments', ({ vid }, d) => tx(st => {
    const v = need(get(st, 'vendors', vid));
    let amount;
    try { amount = round(num(d.amount), 2); } catch (e) { fail('Amount must be a number.'); }
    if (amount <= 0) fail('Amount must be more than zero.');
    const method = truthy(d.method) ? d.method : 'Cash';
    if (!SUPPLIER_PAYMENT_METHODS.includes(method))
      fail('Method must be one of: ' + SUPPLIER_PAYMENT_METHODS.join(', ') + '.');
    const bal = balance(st, v);
    if (amount > bal + 0.01) fail(`Payment exceeds the amount owed (LKR ${lkr(bal)}).`);
    const pay = insert(st, 'supplier_payments', { payment_no: nextSupplierPaymentNo(st), vendor_id: v.id, amount, method,
      reference: txt(d.reference) || null, notes: txt(d.notes) || null, username: USER, date_created: now() });
    return { message: `Payment ${pay.payment_no} saved.`, id: pay.id, payment_no: pay.payment_no, balance: balance(st, v) };
  }));
  on('GET', '/api/supplier-payments', (p, d, q) => {
    const st = S();
    let rows = st.supplier_payments;
    if (q.get('vendor_id')) {
      const vid = /^[+-]?\d+$/.test(q.get('vendor_id').trim()) ? parseInt(q.get('vendor_id'), 10) : null;
      rows = rows.filter(r => r.vendor_id === vid);
    }
    return [...rows].sort(byIdDesc).map(r => supPayDict(st, r));
  });

  function profit(st, f, t) {
    const end = addDay(t), rows = [];
    const orders = st.sales_orders.filter(o => o.date_issued >= f && o.date_issued < end)
      .sort((a, b) => cmp(a.date_issued, b.date_issued));
    for (const o of orders) {
      const b = get(st, 'inventory', o.inventory_id), c = get(st, 'customers', o.customer_id);
      const cost = b ? b.cost_price || 0 : 0;
      rows.push({ invoice_no: o.invoice_no, date: ymd(o.date_issued), vehicle: b ? `${b.brand} ${b.model}` : '',
                  chassis_no: b ? b.chassis_no : '', customer: c ? c.name : '', revenue: o.net_amount, cost,
                  profit: round(o.net_amount - cost, 2) });
    }
    const cats = {};
    for (const l of st.sale_lines.filter(x => x.date_created >= f && x.date_created < end && !x.voided)) {
      const it = get(st, 'items', l.item_id);
      const c = cats[it ? it.category : 'Other'] ||= { qty: 0, revenue: 0, cost: 0 };
      c.qty += l.qty;
      c.revenue += l.qty * l.unit_price;            // FREE line: revenue 0, cost still counts
      c.cost += l.qty * (l.unit_cost || 0);
    }
    const byCat = Object.keys(cats).sort(cmp).map(k => ({ category: k, qty: round(cats[k].qty, 3),
      revenue: round(cats[k].revenue, 2), cost: round(cats[k].cost, 2), profit: round(cats[k].revenue - cats[k].cost, 2) }));
    const bikes = { count: rows.length, revenue: _sum(rows, 'revenue'), cost: _sum(rows, 'cost'),
                    profit: _sum(rows, 'profit'), rows };
    const goods = { revenue: _sum(byCat, 'revenue'), cost: _sum(byCat, 'cost'), profit: _sum(byCat, 'profit'),
                    by_category: byCat };
    return { from: ymd(f), to: ymd(t), bikes, goods, total_revenue: round(bikes.revenue + goods.revenue, 2),
             total_cost: round(bikes.cost + goods.cost, 2), total_profit: round(bikes.profit + goods.profit, 2) };
  }
  on('GET', '/api/reports/profit', (p, d, q) => { const [f, t] = range(q); return profit(S(), f, t); });

  // =========================================================================
  // RESERVATIONS (advance / partial invoice)
  // =========================================================================
  on('GET', '/api/reservations', () => { const st = S(); return [...st.reservations].sort(byIdDesc).map(r => resDict(st, r)); });
  on('GET', '/api/reservations/<rid>', ({ rid }) => resDict(S(), need(get(S(), 'reservations', rid))));

  /** If a reservation is fully paid, issue the invoice. Returns the invoice number if issued, else null. */
  function settleIfPaid(st, res) {
    if (res.status !== 'Active') return resInvoiceNo(st, res);
    if (paidTotal(st, res) + 0.01 < res.net_amount) return null;
    const bike = get(st, 'inventory', res.inventory_id), reg_type = res.reg_type || 'none', reg_fee = regFee(st, reg_type);
    const order = insert(st, 'sales_orders', {
      invoice_no: nextInvoiceNo(st), customer_id: res.customer_id, inventory_id: res.inventory_id,
      gross_amount: res.gross_amount, discount_amount: res.discount_amount, net_amount: res.net_amount,
      odometer_at_delivery: (bike ? bike.odometer : 0) || 0, payment_method: 'Reservation settled',
      date_issued: now(), reg_type, reg_fee });
    if (bike) { setRegCost(st, bike, regCost(bike, 0, reg_fee)); bike.status = 'Sold'; }
    Object.assign(res, { status: 'Completed', sales_order_id: order.id, balance_amount: 0 });
    return order.invoice_no;
  }

  /** Shared bike checks of sale + reservation create (ints/floats parsed by the caller). */
  function sellableBike(st, invId, reservedMsg) {
    const bike = get(st, 'inventory', invId);
    if (!bike) fail('Selected vehicle does not exist.');
    if (bike.status === 'Sold') fail('This vehicle is already sold.');
    if (bike.status === 'Reserved') fail(reservedMsg);
    if (bike.status === 'Returned') fail('This vehicle was returned to Head Office.');
    return bike;
  }

  /** Insert an Active reservation (+ opening advance as its first payment), settle it if fully paid.
      Callers validate. Returns [reservation, invoice_no | null]. */
  function newReservation(st, { custId, bike, price, discount, net, advance, method, notes, reference = 'Opening advance',
                                reg_type = 'cash' }) {
    const res = insert(st, 'reservations', {
      reservation_no: nextReservationNo(st), customer_id: custId, inventory_id: bike.id, gross_amount: price,
      discount_amount: discount, net_amount: net, advance_amount: advance, balance_amount: net - advance,
      payment_method: method, status: 'Active', sales_order_id: null, notes: notes || null,
      date_created: now(), reg_type });
    bike.status = 'Reserved';
    // An opening advance (if any) is the first entry in the payment ledger.
    if (advance > 0) insert(st, 'payments', { reservation_id: res.id, amount: advance, method,
                                              reference, date_created: now() });
    return [res, settleIfPaid(st, res)];
  }

  on('POST', '/api/reservations/create', (p, d) => tx(st => {
    let invId, custId, discount, advance;
    try {
      invId = pyInt(d.inventory_id); custId = pyInt(d.customer_id);
      discount = pyFloat(truthy(d.discount) ? d.discount : 0);
      advance = pyFloat(truthy(d.advance) ? d.advance : 0);          // advance is optional (may be 0)
    } catch (e) { fail('Invalid vehicle, customer, discount, or advance value.'); }
    const bike = sellableBike(st, invId, 'This vehicle is already reserved.');
    if (!get(st, 'customers', custId)) fail('Selected customer does not exist.');
    if (discount < 0 || advance < 0) fail('Discount and advance cannot be negative.');
    const reg_type = getd(d, 'reg_type', 'none'), cost_price = regCost(bike, 0, regFee(st, reg_type));
    const [price, net, err] = priceAndNet(d, { ...bike, cost_price }, discount);
    if (err) fail(err);
    if (advance > net) fail('Advance cannot exceed the net amount.');
    const [res, invoiceNo] = newReservation(st, { custId, bike, price, discount, net, advance,
                                                  method: getd(d, 'payment_method', 'Cash'), notes: txt(d.notes), reg_type });
    let msg = `Reservation ${res.reservation_no} created.`;
    if (invoiceNo) msg += ` Fully paid — Invoice ${invoiceNo} issued.`;
    return { message: msg, reservation_no: res.reservation_no, reservation_id: res.id, invoice_no: invoiceNo };
  }));

  on('POST', '/api/reservations/<rid>/payment', ({ rid }, d) => tx(st => {
    const res = need(get(st, 'reservations', rid));
    if (res.status !== 'Active') fail(`Reservation is already ${res.status.toLowerCase()}.`);
    let amount;
    try { amount = round(pyFloat(truthy(d.amount) ? d.amount : 0), 2); } catch (e) { fail('Payment amount must be a number.'); }
    if (amount <= 0) fail('Payment amount must be greater than zero.');
    const bal = round(res.net_amount - paidTotal(st, res), 2);
    if (amount > bal + 0.01) fail(`Payment exceeds the outstanding balance (${round(bal, 0).toFixed(0)}).`);
    const method = (truthy(d.method) ? String(d.method) : 'Cash').trim();
    if (has(d, 'reg_type')) { regFee(st, d.reg_type); res.reg_type = d.reg_type; }   // cash deal turned into leasing, or back
    insert(st, 'payments', { reservation_id: res.id, amount, method, reference: txt(d.reference) || null,
                             date_created: now() });
    res.balance_amount = round(res.net_amount - paidTotal(st, res), 2);
    const invoiceNo = settleIfPaid(st, res);
    const paid = paidTotal(st, res);
    let msg = `${method} payment of ${fmt0(amount)} recorded.`;
    if (invoiceNo) msg += ` Reservation fully paid — Invoice ${invoiceNo} issued.`;
    return { message: msg, paid_amount: paid, balance_amount: round(res.net_amount - paid, 2), invoice_no: invoiceNo,
             order_id: res.sales_order_id, warning: invoiceNo ? costWarning(st, get(st, 'inventory', res.inventory_id)) : null };
  }));

  on('POST', '/api/reservations/<rid>/cancel', ({ rid }) => tx(st => {
    const res = need(get(st, 'reservations', rid));
    if (res.status !== 'Active') fail(`Reservation is already ${res.status.toLowerCase()}.`);
    res.status = 'Cancelled';
    const bike = get(st, 'inventory', res.inventory_id);
    if (bike && bike.status === 'Reserved') bike.status = 'Available';
    return { message: `Reservation ${res.reservation_no} cancelled; vehicle released. ` +
                      'Recorded payments are retained for your records.' };
  }));

  // =========================================================================
  // SALES / INVOICING
  // =========================================================================
  on('POST', '/api/sales/create', (p, d) => tx(st => {
    let invId, custId, discount;
    try {
      invId = pyInt(d.inventory_id); custId = pyInt(d.customer_id);
      discount = pyFloat(truthy(d.discount) ? d.discount : 0);
    } catch (e) { fail('Invalid vehicle, customer, or discount value.'); }
    if (discount < 0) fail('Discount cannot be negative.');
    const bike = sellableBike(st, invId, 'This vehicle is reserved — complete it from Reservations.');
    if (!get(st, 'customers', custId)) fail('Selected customer does not exist.');
    const reg_type = getd(d, 'reg_type', 'none'), reg_fee = regFee(st, reg_type), cost_price = regCost(bike, 0, reg_fee);
    const [price, net, err] = priceAndNet(d, { ...bike, cost_price }, discount);
    if (err) fail(err);
    const goods = truthy(d.goods) ? goodsLines(st, d.goods) : [];
    const order = insert(st, 'sales_orders', {
      invoice_no: nextInvoiceNo(st), customer_id: custId, inventory_id: bike.id, gross_amount: price,
      discount_amount: discount, net_amount: net,
      odometer_at_delivery: pyFloat(truthy(d.odometer) ? d.odometer : bike.odometer || 0),
      payment_method: getd(d, 'payment_method', 'Cash'), date_issued: now(), reg_type, reg_fee });
    setRegCost(st, bike, cost_price);
    bike.status = 'Sold';
    writeSaleLines(st, goods, order.invoice_no, { sales_order_id: order.id });
    return { message: `Invoice ${order.invoice_no} recorded.`, invoice_no: order.invoice_no, order_id: order.id };
  }));

  /** Accessories added to an existing invoice: paid now, printed on that invoice. */
  on('POST', '/api/orders/<oid>/goods', ({ oid }, d) => tx(st => {
    const order = need(get(st, 'sales_orders', oid));
    writeSaleLines(st, goodsLines(st, d.goods), order.invoice_no, { sales_order_id: order.id });
    const o = orderDict(st, order);
    return { message: `Accessories added to invoice ${order.invoice_no}.`, goods_total: o.goods_total,
             grand_total: o.grand_total };
  }));

  on('GET', '/api/orders', () => { const st = S(); return [...st.sales_orders].sort(byIdDesc).map(o => orderDict(st, o)); });

  /** Edit an invoice: price, discount, payment method, odometer (net recalculated), registration (moves what HO is owed). */
  on('PUT', '/api/orders/<oid>', ({ oid }, d) => tx(st => {
    const order = need(get(st, 'sales_orders', oid));
    let discount, odo, price;
    try {
      const dv = getd(d, 'discount', order.discount_amount), ov = getd(d, 'odometer', order.odometer_at_delivery);
      discount = pyFloat(truthy(dv) ? dv : 0);
      odo = pyFloat(truthy(ov) ? ov : 0);
      price = pyFloat(truthy(d.price) ? d.price : order.gross_amount);
    } catch (e) { fail('Price, discount and odometer must be numbers.'); }
    if (discount < 0) fail('Discount cannot be negative.');
    if (discount > price) fail('Discount cannot exceed the gross amount.');
    const bike = get(st, 'inventory', order.inventory_id);
    const oldFee = order.reg_fee || 0, reg_type = getd(d, 'reg_type', order.reg_type || 'none');
    const reg_fee = reg_type === (order.reg_type || 'none') ? oldFee : regFee(st, reg_type);   // same type keeps the fee it was sold with
    const cost = bike ? regCost(bike, oldFee, reg_fee) : 0;
    if (price - discount < (cost || 0)) fail(belowCostMsg(cost || 0));
    if (truthy(d.customer_id)) {
      let cust;
      try { cust = get(st, 'customers', pyInt(d.customer_id)); } catch (e) { cust = null; }
      if (!cust) fail('Selected customer does not exist.');
      order.customer_id = cust.id;
    }
    Object.assign(order, { gross_amount: price, discount_amount: discount, net_amount: round(price - discount, 2),
                           odometer_at_delivery: odo, reg_type, reg_fee });
    if (bike) setRegCost(st, bike, cost);
    if (truthy(d.payment_method)) order.payment_method = d.payment_method;
    return { message: `Invoice ${order.invoice_no} updated.` };
  }));

  // =========================================================================
  // DOCUMENTS — PDFs via globalThis.PDF (js/pdf.js) -> {status, blob, filename}
  // =========================================================================
  const PDF = () => globalThis.PDF;
  const clone = v => structuredClone(v);
  const suffix = copy => (copy === 'whatsapp' ? '_WhatsApp' : '');
  function copyArg(q) {
    const copy = q.has('copy') ? q.get('copy') : 'print';
    if (!['print', 'whatsapp'].includes(copy)) fail('Copy must be "print" or "whatsapp".');
    return copy;
  }
  function orderParts(st, oid) {
    const order = need(get(st, 'sales_orders', oid));
    const customer = need(get(st, 'customers', order.customer_id)), bike = need(get(st, 'inventory', order.inventory_id));
    const goods = orderGoods(st, order).map(l => line(st, l, 'unit_price'));
    return { order: clone(order), customer: clone(customer), bike: clone(bike), goods: goods.length ? goods : null };
  }
  const invoicePdf = (st, parts, copy) => PDF().invoice({ ...parts, settings: settingsOf(st), copy });
  const agreementPdf = (st, { order, customer, bike }, copy) =>
    PDF().agreement({ order, customer, bike, settings: settingsOf(st), copy });
  const receiptPdf = (st, sale, copy) =>
    PDF().receipt({ sale: clone(sale), lines: saleLines(st, sale).map(l => line(st, l, 'unit_price')),
                    settings: settingsOf(st), copy });

  on('GET', '/api/documents/pdi/<iid>', async ({ iid }) => {
    const bike = need(get(S(), 'inventory', iid));
    return new Doc(await PDF().pdi({ bike: clone(bike) }), `PDI_${safe(bike.chassis_no)}.pdf`);
  });
  on('GET', '/api/documents/invoice/<oid>', async ({ oid }, d, q) => {
    const copy = copyArg(q), st = S(), parts = orderParts(st, oid);
    return new Doc(await invoicePdf(st, parts, copy), `Invoice_${safe(parts.order.invoice_no)}${suffix(copy)}.pdf`);
  });
  on('GET', '/api/documents/agreement/<oid>', async ({ oid }, d, q) => {
    const copy = copyArg(q), st = S(), parts = orderParts(st, oid);
    return new Doc(await agreementPdf(st, parts, copy),
                   `Agreement_${safe(agreementNo(parts.order.invoice_no))}${suffix(copy)}.pdf`);
  });
  on('GET', '/api/documents/reservation/<rid>', async ({ rid }) => {
    const st = S(), res = need(get(st, 'reservations', rid));
    const bike = need(get(st, 'inventory', res.inventory_id)), customer = need(get(st, 'customers', res.customer_id));
    const blob = await PDF().reservation({ res: clone(res), customer: clone(customer), bike: clone(bike),
                                           payments: clone(resPayments(st, res)), settings: settingsOf(st) });
    return new Doc(blob, `Reservation_${safe(res.reservation_no)}.pdf`);
  });
  on('GET', '/api/documents/preorder/<oid>', async ({ oid }) => {
    const st = S(), o = need(get(st, 'ho_orders', oid));
    if (o.kind !== 'customer') fail('Only a customer pre-order has a receipt.');
    const customer = get(st, 'customers', o.customer_id) || o.customer || {};
    const blob = await PDF().preorder({ order: clone(o), customer: clone(customer), settings: settingsOf(st) });
    return new Doc(blob, `PreOrder_${safe(o.order_no)}.pdf`);
  });
  // One-off leasing proforma (not stored), driven by query params, as on the Head Office PC
  on('GET', '/api/documents/leasing', async (p, d, q) => {
    let iid;
    try { iid = pyInt(q.get('inventory_id')); } catch (e) { fail('Bad request.'); }
    const bike = need(get(S(), 'inventory', iid));
    const params = { leasing_company: str(q.get('leasing_company')).trim(), applicant: str(q.get('applicant')).trim(),
                     down_payment: q.get('down_payment') || 0, term_months: str(q.get('term_months')).trim(),
                     price: q.get('price') || bike.sales_price, notes: str(q.get('notes')).trim() };
    return new Doc(await PDF().leasing({ bike: clone(bike), params, settings: settingsOf(S()) }), 'Leasing_Proforma.pdf');
  });
  on('GET', '/api/documents/return-note/<nid>', async ({ nid }) => {
    const st = S(), note = need(get(st, 'return_notes', nid));
    const blob = await PDF().returnNote({ note: clone(note), bikes: clone(noteBikes(st, note)), settings: settingsOf(st) });
    return new Doc(blob, `ReturnNote_${safe(note.note_no)}.pdf`);
  });
  on('GET', '/api/documents/receipt/<sid>', async ({ sid }, d, q) => {
    const copy = copyArg(q), st = S(), sale = need(get(st, 'counter_sales', sid));
    return new Doc(await receiptPdf(st, sale, copy), `Receipt_${safe(sale.receipt_no)}${suffix(copy)}.pdf`);
  });
  on('GET', '/api/documents/grn/<pid>', async ({ pid }) => {
    const st = S(), g = need(get(st, 'goods_purchases', pid));
    const blob = await PDF().grn({ purchase: clone(g), lines: grnLines(st, g),
                                   vendor: clone(get(st, 'vendors', g.vendor_id) || null), settings: settingsOf(st) });
    return new Doc(blob, `GRN_${safe(g.grn_no)}.pdf`);
  });
  on('GET', '/api/documents/statement/<vid>', async ({ vid }, d, q) => {
    const st = S(), v = need(get(st, 'vendors', vid));
    const [f, t] = range(q);
    const data = statement(st, v, f, t);
    return new Doc(await PDF().statement({ vendor: clone(v), data, settings: settingsOf(st) }),
                   `Statement_${slug(v.name)}_${safe(data.from)}_${safe(data.to)}.pdf`);
  });
  on('GET', '/api/documents/payment/<pid>', async ({ pid }) => {
    const st = S(), pay = need(get(st, 'supplier_payments', pid)), v = get(st, 'vendors', pay.vendor_id);
    const entry = v && ledger(st, v).find(e => e.ref === pay.payment_no);
    const blob = await PDF().voucher({ payment: { ...pay, balance_after: entry ? entry.balance : 0 }, vendor: clone(v || null),
                                       settings: settingsOf(st) });
    return new Doc(blob, `Payment_${safe(pay.payment_no)}.pdf`);
  });
  on('GET', '/api/documents/profit', async (p, d, q) => {
    const [f, t] = range(q), report = profit(S(), f, t);
    return new Doc(await PDF().profit({ report, settings: settingsOf(S()) }),
                   `Profit_${safe(report.from)}_${safe(report.to)}.pdf`);
  });

  // =========================================================================
  // SHARE (replaces the WhatsApp helper): build the whatsapp copies, the phone's share sheet sends them
  // =========================================================================
  /** Sri Lankan mobile -> 94XXXXXXXXX, else null. */
  function waNumber(phone) {
    const p = [...str(phone)].filter(ch => !' +-'.includes(ch)).join('');
    if (!/^\d+$/.test(p)) return null;
    if (p.length === 10 && p.startsWith('07')) return '94' + p.slice(1);
    if (p.length === 9 && p.startsWith('7')) return '94' + p;
    if (p.length === 11 && p.startsWith('947')) return p;
    return null;
  }
  const shareOut = (files, text, phone) => ({ files, text, phone, wa_url: `https://wa.me/${phone || ''}?text=${quote(text)}` });

  on('POST', '/api/share/order/<oid>', async ({ oid }, d) => {
    const st = S(), parts = orderParts(st, oid);
    const docs = truthy(d.documents) ? d.documents : ['invoice', 'agreement'];
    if (!Array.isArray(docs) || docs.some(x => !['invoice', 'agreement'].includes(x)))
      fail('Documents must be "invoice" and/or "agreement".');
    const phone = waNumber(truthy(d.phone) ? d.phone : parts.customer.phone);
    const vehicle = `${parts.bike.brand} ${parts.bike.model}`;
    const text = txt(d.message) || settingsOf(st).wa_message.split('{vehicle}').join(vehicle);
    const files = [];
    if (docs.includes('invoice'))
      files.push({ blob: await invoicePdf(st, parts, 'whatsapp'), filename: `Invoice_${parts.order.invoice_no}.pdf` });
    if (docs.includes('agreement'))
      files.push({ blob: await agreementPdf(st, parts, 'whatsapp'),
                   filename: `Agreement_${agreementNo(parts.order.invoice_no)}.pdf` });
    return shareOut(files, text, phone);
  });
  on('POST', '/api/share/receipt/<sid>', async ({ sid }, d) => {
    const st = S(), sale = need(get(st, 'counter_sales', sid));
    if (sale.voided_at) fail(`Receipt ${sale.receipt_no} is void and cannot be sent.`);
    const cust = get(st, 'customers', sale.customer_id);
    const phone = waNumber(truthy(d.phone) ? d.phone : sale.customer_phone || (cust ? cust.phone : null));
    const text = txt(d.message) || settingsOf(st).wa_receipt_message;
    const files = [{ blob: await receiptPdf(st, sale, 'whatsapp'), filename: `Receipt_${sale.receipt_no}.pdf` }];
    return shareOut(files, text, phone);
  });
  on('POST', '/api/share/log', (p, d) => tx(st => {
    if (!['shared', 'cancelled', 'failed'].includes(d.status)) fail('Status must be shared, cancelled or failed.');
    const owner = {};
    try {
      if (truthy(d.sales_order_id)) owner.sales_order_id = need(get(st, 'sales_orders', pyInt(d.sales_order_id))).id;
      else if (truthy(d.counter_sale_id)) owner.counter_sale_id = need(get(st, 'counter_sales', pyInt(d.counter_sale_id))).id;
    } catch (e) { if (e instanceof HttpError) throw e; }
    if (!owner.sales_order_id && !owner.counter_sale_id) fail('Give a sales_order_id or counter_sale_id.');
    const docs = Array.isArray(d.documents) ? d.documents.join(',') : str(d.documents);
    const row = insert(st, 'share_log', { sales_order_id: owner.sales_order_id || null,
      counter_sale_id: owner.counter_sale_id || null, to_number: txt(d.to_number) || null, documents: docs,
      status: d.status, error: txt(d.error).slice(0, 500) || null, username: USER, date_created: now() });
    return { message: 'Share logged.', id: row.id };
  }));
  on('GET', '/api/share/log/order/<oid>', ({ oid }) =>
    S().share_log.filter(l => l.sales_order_id === oid).sort(byIdDesc).map(shareLogDict));
  on('GET', '/api/share/log/receipt/<sid>', ({ sid }) =>
    S().share_log.filter(l => l.counter_sale_id === sid).sort(byIdDesc).map(shareLogDict));

  globalThis.Server = { request, waNumber, round, HO_NAME, ITEM_CATEGORIES, SUPPLIER_PAYMENT_METHODS,
                        link: { own: 'ehaliyagoda.json', peer: 'ho.json', build: linkBuild, apply: linkApply } };
})();
