/* Prestige Bikes — Ehaliyagoda Branch POS — phone app (browser-only PWA).
   Adapted from the PC static/app.js: the backend is Server.request (js/server.js) over Store (IndexedDB). */
'use strict';

let darkMode = false;
let inventoryCache = [];
let vendorCache = [];
let customerCache = [];
let deferredInstall = null;
let currentModule = 'dashboard';

const PAY_METHODS = ['Cash', 'Bank Transfer', 'Card', 'Leasing DO'];
const GRID = 'grid gap-3 md:grid-cols-2 xl:grid-cols-3 stagger';
const H3 = 'section-label mb-3';

/* Line icons (Lucide-style, ISC) used by the dashboard, tab bar and More menu */
const ICONS = {
  bike:'<circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm-3 11.5V14l-3-3 4-3 2 3h2"/>',
  check:'<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  clock:'<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  flag:'<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
  undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  bank:'<path d="M3 22h18M6 18v-7M10 18v-7M14 18v-7M18 18v-7M12 2l8 5H4z"/>',
  truck:'<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  box:'<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/>',
  alert:'<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
  bag:'<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>',
  trend:'<path d="M22 7 13.5 15.5 8.5 10.5 2 17"/><path d="M16 7h6v6"/>',
  card:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
  cart:'<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  bookmark:'<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
  file:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  sliders:'<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  download:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  chevron:'<path d="m9 18 6-6-6-6"/>',
  search:'<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  share:'<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13"/>',
  refresh:'<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
};
function icon(name, cls='ic'){ return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]||''}</svg>`; }

/* ----------------------------------------------------------------- helpers */
function money(n){ return 'LKR ' + Number(n || 0).toLocaleString('en-LK', {maximumFractionDigits:0}); }
function esc(s){ return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function $(id){ return document.getElementById(id); }
function num(id){ return Math.max(parseFloat($(id)?.value) || 0, 0); }
function reducedMotion(){ return matchMedia('(prefers-reduced-motion: reduce)').matches; }
function buzz(p){ try{ navigator.vibrate && navigator.vibrate(p); }catch(e){} }
/* Animates the first number in el's text from 0, keeping the surrounding text (e.g. "LKR 1,250,000", "3 item(s)") */
function countUp(el, ms=700){
  const t = el.textContent, m = t.match(/\d[\d,]*/);
  if(!m || reducedMotion()) return;
  const to = Number(m[0].replace(/,/g, '')); if(!(to > 0)) return;
  const start = performance.now();
  const step = now => {
    const k = Math.min((now - start) / ms, 1), v = Math.round(to * (1 - Math.pow(1 - k, 3)));
    el.textContent = t.replace(m[0], v.toLocaleString('en-LK'));
    if(k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
const TICK = '<svg class="success-tick" viewBox="0 0 52 52" aria-hidden="true"><circle class="tick-circle" cx="26" cy="26" r="24"/><path class="tick-path" d="M15 27l7 7 15-15"/></svg>';

function showToast(message, type='success'){
  buzz(type === 'error' ? [30, 60, 30] : type === 'success' ? 12 : 20);
  const stack = $('toast-stack');
  const el = document.createElement('div');
  el.className = `toast surface ${type}`;
  el.innerText = message;
  stack.appendChild(el);
  setTimeout(()=>{ el.style.opacity='0'; el.style.transform='translateY(6px)'; el.style.transition='.25s'; setTimeout(()=>el.remove(),250); },
    type === 'success' ? 3400 : 7000);
}

/* Same signature as the PC fetch wrapper; routes are served in-browser by Server.request.
   Document routes resolve to {blob, filename}; everything else to the route's JSON data. */
async function api(url, opts={}){
  const method = opts.method || 'GET';
  const body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body;
  const res = await Server.request(method, url, body);
  if(method !== 'GET') updateBadges();
  if(!res || res.status >= 400){
    const data = (res && res.data) || {};
    const err = new Error(data.error || `Request failed (${res ? res.status : '?'})`);
    err.status = res ? res.status : 0; err.data = data;
    throw err;
  }
  return res.blob ? {blob:res.blob, filename:res.filename} : res.data;
}
function send(url, body, method='POST'){
  return api(url, {method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body || {})});
}

/* first sheet of an .xlsx as a 2D array (header row included) — what the import routes take as {rows} */
async function readXlsxRows(file){
  const wb = XLSX.read(await file.arrayBuffer());
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {header:1, raw:true, defval:null});
}

/* -------------------------------------------------------------- documents */
function saveBlob(blob, filename){
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
}
function pdfFile(blob, filename){ return new File([blob], filename, {type: blob.type || 'application/pdf'}); }
function canShareFiles(files){ try { return !!(navigator.canShare && navigator.canShare({files})); } catch(e){ return false; } }
/* phones without an inline PDF viewer (Android) and iOS home-screen apps can't show a blob tab → sheet */
function noPdfTab(){ return navigator.pdfViewerEnabled === false || navigator.standalone === true; }

/* Opens a generated PDF in a new tab. The tab is opened before the await so the tap still counts
   as a user gesture; when that is blocked or useless, an Open / Download / Share sheet is shown. */
async function openDoc(url){
  const w = noPdfTab() ? null : window.open('', '_blank');
  try{
    const d = await api(url);
    const href = URL.createObjectURL(d.blob);
    setTimeout(() => URL.revokeObjectURL(href), 10 * 60e3);
    if(w && !w.closed){ w.location.href = href; return; }
    docSheet(d, href);
  }catch(e){ if(w) w.close(); showToast(e.message, 'error'); }
}
let sheetDoc = null;
function docSheet(d, href){
  sheetDoc = d;
  const share = canShareFiles([pdfFile(d.blob, d.filename)]);
  $('sheet-root').innerHTML = `
    <div class="modal-backdrop" style="z-index:80" onclick="if(event.target===this)closeSheet()">
      <div class="modal-card surface shadow-2xl p-6">
        <div class="flex justify-between items-center mb-4 gap-2">
          <h3 class="font-display text-base font-bold text-[#D31D24] break-all">📄 ${esc(d.filename)}</h3>
          <button onclick="closeSheet()" class="tap px-3 text-sm opacity-60" aria-label="Close">✕</button>
        </div>
        <div class="grid gap-2">
          <a href="${href}" target="_blank" rel="noopener" class="btn-primary rounded-xl text-sm">Open</a>
          <a href="${href}" download="${esc(d.filename)}" class="btn-ghost text-sm">⬇️ Download</a>
          ${share ? `<button onclick="shareSheetDoc()" class="btn-ghost text-sm">📤 Share</button>` : ''}
        </div>
      </div>
    </div>`;
}
function closeSheet(){ fadeOut('sheet-root'); sheetDoc = null; }
function shareSheetDoc(){
  if(!sheetDoc) return;
  navigator.share({files:[pdfFile(sheetDoc.blob, sheetDoc.filename)]})
    .catch(e => { if(e.name !== 'AbortError') showToast(e.message, 'error'); });
}

function emptyState(ic, title, sub){
  return `<div class="empty-state col-span-full"><span class="empty-ic">${icon(ic,'w-7 h-7')}</span><p class="font-bold text-sm">${esc(title)}</p><p class="text-xs opacity-70 mt-1">${esc(sub)}</p></div>`;
}
function skeleton(n=3){ return Array.from({length:n}).map(()=>`<div class="skeleton h-24 w-full"></div>`).join(''); }
function statusPill(s){
  const c = {Available:'pill-available', Reserved:'pill-reserved', Sold:'pill-sold', Returned:'pill-returned',
    Active:'pill-reserved', Completed:'pill-passed', Accepted:'pill-reserved', Rejected:'pill-failed', Dispatched:'pill-available', Received:'pill-passed', Cancelled:'pill-sold', sent:'pill-passed', shared:'pill-passed', cancelled:'pill-sold', failed:'pill-failed',
    Passed:'pill-passed', Failed:'pill-failed'}[s] || 'pill-pending';
  return `<span class="status-pill ${c}">${esc(s)}</span>`;
}
function row(label, value){ return `<div class="flex justify-between gap-3"><span class="opacity-60">${label}</span><span class="text-right">${value}</span></div>`; }
function payOptions(sel){ return (sel && !PAY_METHODS.includes(sel) ? [sel, ...PAY_METHODS] : PAY_METHODS).map(p=>`<option ${p===sel?'selected':''}>${p}</option>`).join(''); }
function fail(boxId){ return e => { const b = $(boxId); if(b) b.innerHTML = `<p class="text-xs opacity-60 col-span-full">${esc(e.message)}</p>`; }; }

/* ------------------------------------------------------------------ modals */
function openModal(title, bodyHtml, footerHtml){
  $('modal-root').innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)closeModal()">
      <div class="modal-card surface shadow-2xl p-6">
        <div class="flex justify-between items-center mb-4">
          <h3 class="text-lg font-bold">${esc(title)}</h3>
          <button onclick="closeModal()" class="tap px-3 text-sm opacity-60 hover:opacity-100" aria-label="Close">✕</button>
        </div>
        <div>${bodyHtml}</div>
        ${footerHtml ? `<div class="modal-foot">${footerHtml}</div>` : ''}
      </div>
    </div>`;
}
/* Removes only the element that is closing, so a modal opened right after (closeModal(); openModal(...)) survives */
function fadeOut(root){
  const el = $(root).firstElementChild; if(!el) return;
  el.classList.add('closing');
  setTimeout(() => el.remove(), reducedMotion() ? 0 : 200);
}
function closeModal(){ fadeOut('modal-root'); }

/* Swipe down on a popup card to close it; the backdrop click handler does the actual close */
let swipe = null;
document.addEventListener('touchstart', e => {
  const card = e.target.closest('.modal-card');
  if(!card || card.parentElement.classList.contains('closing') || card.scrollTop > 0 || e.target.closest('input,textarea,select,[contenteditable]')) return;
  swipe = {card, y0: e.touches[0].clientY, dy: 0, t0: Date.now()};
}, {passive:true});
document.addEventListener('touchmove', e => {
  if(!swipe) return;
  swipe.dy = Math.max(0, e.touches[0].clientY - swipe.y0);
  if(swipe.dy > 0 && swipe.card.scrollTop <= 0){
    swipe.card.classList.add('dragging');
    swipe.card.style.transform = `translateY(${swipe.dy}px)`;
  }
}, {passive:true});
function endSwipe(){
  if(!swipe) return;
  const {card, dy, t0} = swipe; swipe = null;
  if(dy > 110 || (dy > 40 && dy / (Date.now() - t0) > 0.6)) return card.parentElement.click();
  card.style.transition = 'transform .2s ease'; card.style.transform = '';
  setTimeout(() => { card.style.transition = ''; }, 200);
}
document.addEventListener('touchend', endSwipe, {passive:true});
document.addEventListener('touchcancel', endSwipe, {passive:true});

/* ----------------------------------------------------------- theme + PWA */
function applyDark(){
  darkMode = !darkMode;
  document.body.classList.toggle('dark-mode', darkMode);
  $('dark-switch').checked = darkMode;   // also set on boot, when the saved theme is restored
  document.querySelector('meta[name="theme-color"]').content = darkMode ? '#0d0f14' : '#f3f4f7';
  try { localStorage.setItem('pb-dark', darkMode ? '1' : '0'); } catch(e){}
}
/* Tap passes the event so the circle reveal starts at the button; boot calls it with no event and stays instant */
function toggleDark(e){
  if(!document.startViewTransition || reducedMotion() || !e) return applyDark();
  const r = (e.currentTarget.closest('.theme-switch') || e.currentTarget).getBoundingClientRect(), html = document.documentElement;   // the checkbox itself is hidden
  html.style.setProperty('--vt-x', `${r.left + r.width / 2}px`); html.style.setProperty('--vt-y', `${r.top + r.height / 2}px`);
  html.classList.add('vt-theme');
  document.startViewTransition(applyDark).finished.finally(() => html.classList.remove('vt-theme'));
}
function installApp(){
  if(!deferredInstall) return showToast('App is already installed or not installable here.', 'error');
  deferredInstall.prompt();
  deferredInstall.userChoice.finally(()=>{ deferredInstall=null; $('install-btn').classList.add('hidden'); });
}
window.addEventListener('beforeinstallprompt', (e)=>{ e.preventDefault(); deferredInstall=e; $('install-btn').classList.remove('hidden'); });

/* ------------------------------------------------------------ data loaders */
async function refreshVendors(){ vendorCache = await api('/api/vendors'); return vendorCache; }
async function refreshCustomers(){ customerCache = await api('/api/customers'); return customerCache; }
async function refreshInventory(){ inventoryCache = await api('/api/inventory'); return inventoryCache; }
function bikeById(id){ return inventoryCache.find(i => i.id == id); }

/* ---------------------------------------------------------------- ROUTER */
const MODULES = {
  dashboard:   ['Dashboard', 'Recent Sales', moduleDashboard],
  inventory:   ['Stock', 'Bikes on Consignment', moduleInventory],
  sales:       ['Sell', 'New Sale', moduleSales],
  docs:        ['Documents', 'Invoices · Agreements · Share', moduleDocs],
  reservations:['Reservations', 'Advance Bookings', moduleReservations],
  leasing:     ['Leasing', 'Proforma Leasing Invoice', moduleLeasing],
  hostock:     ['HO Stock', 'Head Office Stock · Order', moduleHOStock],
  hoorders:    ['Orders', 'Orders to Head Office', moduleHOOrders],
  returns:     ['Return to HO', 'Send Unsold Bikes Back', moduleReturns],
  customers:   ['Customers', 'Customer Directory', moduleCustomers],
  summary:     ['Summary', 'Purchases · Sales · Reservations', moduleSummary],
  settings:    ['Settings', 'Branch · PIN · Backups & Sync', moduleSettings],
  grn:         ['Goods Purchase', 'Goods Received Note (GRN)', moduleGRN],
  suppliers:   ['Suppliers', 'Supplier Directory', moduleSuppliers],
  payables:    ['Payables', 'Owed to Head Office · Suppliers', modulePayables],
  reports:     ['Reports', 'Profit Report', moduleReports],
};
const TAB_MODULES = ['dashboard', 'inventory', 'sales', 'docs'];

function setActiveNav(type){
  document.querySelectorAll('[data-nav]').forEach(n => n.classList.toggle('active',
    n.dataset.nav === type || (n.dataset.nav === 'more' && !TAB_MODULES.includes(type))));
}
function openFeature(type){
  if(!MODULES[type]) type = 'dashboard';
  currentModule = type;
  setActiveNav(type);
  const [h, t, fn] = MODULES[type];
  $('page-heading').innerText = h; $('module-title').innerText = t;
  $('stat-cards').classList.toggle('hidden', type !== 'dashboard');
  $('module-content').innerHTML = '';
  fn($('module-content'));
  window.scrollTo(0, 0);
}
/* Nav taps only: openFeature itself stays synchronous because callers read the new DOM right after it */
function navTo(type){
  if(type === 'sales') buzz(10);
  if(reducedMotion()) return openFeature(type);
  if(document.startViewTransition) return document.startViewTransition(() => openFeature(type));
  openFeature(type);
  const m = document.querySelector('main'); m.classList.remove('page-in'); void m.offsetWidth; m.classList.add('page-in');
}
function openMoreSheet(){
  const items = [['reservations','bookmark','Reservations'],['leasing','bank','Leasing Invoice'],['hostock','bike','HO Stock'],['hoorders','cart','Orders'],['grn','box','Goods Purchase'],['suppliers','truck','Suppliers'],
    ['payables','card','Payables'],['reports','trend','Reports'],['returns','undo','Return to HO'],['customers','user','Customers'],
    ['summary','file','Summary'],['settings','sliders','Settings']];
  const tile = (go, ic, label) => `<button onclick="closeModal();${go}" class="surface rounded-2xl p-3 flex flex-col items-start gap-3 text-left font-semibold text-sm" style="min-height:92px">
      <span class="icon-tile" style="background:var(--accent);color:var(--brand)">${icon(ic)}</span>${label}</button>`;
  openModal('More', `<div class="grid grid-cols-2 gap-2.5">
    ${items.map(([k,i,l]) => tile(`navTo('${k}')`, i, l)).join('')}
    ${deferredInstall ? tile('installApp()', 'download', 'Install App') : ''}
  </div>`);
}

/* -------------------------------------------------------------- Dashboard */
function loadStats(){
  api('/api/dashboard/stats').then(s=>{
    const cards = [
      {label:'In stock', value:s.in_stock ?? 0, accent:'var(--brand)', ic:'bike'},
      {label:'Available', value:s.available ?? 0, accent:'var(--success)', ic:'check'},
      {label:'Reserved', value:s.reserved ?? 0, accent:'var(--warning)', ic:'clock'},
      {label:'Sold', value:s.sold ?? 0, accent:'var(--muted-fg)', ic:'flag'},
      {label:'Owed to Head Office', value:money(s.owed_to_ho), accent:'var(--brand)', ic:'bank', go:'goHOLedger()', hot:true},
      {label:'Owed to suppliers', value:money(s.owed_to_suppliers), accent:'var(--muted-fg)', ic:'truck', go:"openFeature('payables')"},
      {label:'Goods stock value', value:money(s.goods_stock_value), accent:'var(--muted-fg)', ic:'box'},
      {label:'Counter sales (month)', value:money(s.month_counter_sales_value), accent:'var(--muted-fg)', ic:'bag'},
      {label:'Goods profit (month)', value:money(s.month_goods_profit), accent:'var(--success)', ic:'trend'},
      {label:'Low stock items', value:`${s.low_stock_count ?? 0} item(s)`, accent:'var(--warning)', ic:'alert', go:'goLowStock()'},
      {label:'HO orders open', value:`${s.ho_orders_open ?? 0} order(s)`, accent:'var(--warning)', ic:'cart', go:"openFeature('hoorders')"},
      {label:'Returned to HO', value:`${s.returned ?? 0} bike(s)`, accent:'var(--muted-fg)', ic:'undo'},
    ];
    const tiles = cards.slice(0, 4), money_ = cards.slice(4);
    $('stat-cards').innerHTML = `
      <div class="card-dark rounded-3xl p-5 col-span-full">
        <p class="flex items-center gap-1.5 text-xs font-medium opacity-70">${icon('trend','w-4 h-4')} Bike sales this month</p>
        <p class="count text-[1.9rem] leading-tight font-extrabold tracking-tight mt-1 break-words">${money(s.month_sales_value)}</p>
        <p class="text-xs opacity-60 mt-1">${s.month_sales_count ?? 0} bike(s) sold · counter sales ${money(s.month_counter_sales_value)}</p>
      </div>
      <div class="col-span-full grid grid-cols-4 gap-2">
        ${tiles.map(c => `<div class="surface rounded-2xl py-3 px-1 text-center">
          <span class="mx-auto block w-5 h-5" style="color:${c.accent}">${icon(c.ic,'w-5 h-5')}</span>
          <p class="count text-xl font-extrabold leading-tight mt-1">${esc(c.value)}</p>
          <p class="text-[10px] text-muted font-medium leading-tight">${c.label}</p></div>`).join('')}
      </div>
      ${money_.map(c => `
      <div class="${c.hot ? 'card-accent' : 'surface'} rounded-2xl p-3.5 ${c.span || ''} ${c.go ? 'cursor-pointer active:scale-[.98] transition' : ''}" ${c.go ? `onclick="${c.go}" role="button"` : ''}>
        <span class="block w-5 h-5" style="color:${c.accent}">${icon(c.ic,'w-5 h-5')}</span>
        <p class="text-[11px] text-muted font-medium mt-2 leading-tight">${c.label}</p>
        <p class="count text-base font-extrabold leading-tight break-words mt-0.5">${esc(c.value)}</p>
      </div>`).join('')}`;
    $('stat-cards').querySelectorAll('.count').forEach(el => countUp(el));
  }).catch(()=>{ $('stat-cards').innerHTML = `<div class="col-span-full text-xs opacity-50">Unable to load showroom figures.</div>`; });
}

function moduleDashboard(content){
  loadStats();
  content.innerHTML = `<div id="recent-list" class="${GRID}">${skeleton()}</div>`;
  api('/api/dashboard/recent').then(data=>{
    $('recent-list').innerHTML = data.length ? data.map(o => `
      <button class="surface rounded-2xl p-3 flex items-center gap-3 w-full text-left" onclick="openFeature('docs')">
        <span class="icon-tile" style="background:var(--accent);color:var(--brand)">${icon('bike')}</span>
        <span class="min-w-0 flex-1"><span class="block font-semibold truncate">${esc(o.customer_name)}</span>
          <span class="block text-xs text-muted truncate">${esc(o.vehicle)} · ${esc(o.date_issued)}</span></span>
        <span class="text-right shrink-0"><span class="block text-sm font-bold">${money(o.grand_total ?? o.net_amount)}</span>
          <span class="block text-[10px] text-muted font-mono">${esc(o.invoice_no)}</span></span>
      </button>`).join('') : emptyState('file','No sales yet','Sales will appear here.');
  }).catch(fail('recent-list'));
}

/* ------------------------------------------------------------------ Stock */
let invFilter = '';
function moduleInventory(content){
  content.innerHTML = segHtml([['bikes','🏍️ Bikes'],['goods','🪖 Goods']], stockMode, 'setStockMode') + '<div id="stock-body"></div>';
  stockMode === 'goods' ? renderGoodsModule() : renderBikesModule();
}
function setStockMode(m){ stockMode = m; openFeature('inventory'); }
function renderBikesModule(){
  $('stock-body').innerHTML = `
    <input id="inv-search" type="search" oninput="renderInventory()" placeholder="Search brand, model, chassis or engine no…" class="input-field mb-3"/>
    <div id="inv-chips" class="flex gap-2 overflow-x-auto pb-2 mb-3"></div>
    <div id="inv-list" class="${GRID}">${skeleton()}</div>`;
  refreshInventory().then(renderInventory).catch(fail('inv-list'));
}
function setInvFilter(f){ invFilter = f; renderInventory(); }
function renderInventory(){
  const list = $('inv-list'); if(!list) return;
  const q = ($('inv-search')?.value || '').toLowerCase().trim();
  const count = s => inventoryCache.filter(i => !s || i.status === s).length;
  $('inv-chips').innerHTML = ['','Available','Reserved','Sold','Returned'].map(s =>
    `<button onclick="setInvFilter('${s}')" class="chip ${invFilter===s?'active':''}">${s||'All'} · ${count(s)}</button>`).join('');
  const rows = inventoryCache.filter(i => (!invFilter || i.status === invFilter) &&
    (!q || `${i.brand} ${i.model} ${i.chassis_no} ${i.engine_no}`.toLowerCase().includes(q)));
  if(!rows.length){ list.innerHTML = emptyState('bike','No matching bikes','Bikes arrive from Head Office: order them in HO Stock.'); return; }
  list.innerHTML = rows.map(i => {
    const changes = (i.cost_changes || []).length;
    return `
    <div class="surface rounded-2xl p-4">
      <div class="flex justify-between items-start gap-2">
        <div class="min-w-0"><p class="font-bold">${esc(i.brand)} ${esc(i.model)}</p><p class="text-[11px] opacity-60">${esc(i.year)} · ${esc(i.color) || '—'}</p></div>
        ${statusPill(i.status)}
      </div>
      <div class="flex flex-wrap gap-1.5 my-3"><span class="vin-plate">${esc(i.chassis_no)}</span><span class="vin-plate">${esc(i.engine_no)}</span></div>
      <div class="text-xs space-y-1">
        ${row('Price', `<b class="font-mono">${money(i.sales_price)}</b>`)}
        ${row('Cost', `${i.cost_mode && ['Available','Reserved'].includes(i.status) ? `<span class="opacity-60">price − ${marginText(i)} =</span> ` : ''}<span class="font-mono">${money(i.cost_price)}</span>${changes ? ` <span class="opacity-50">(changed ${changes}×)</span>` : ''}`)}
        ${row('PDI', statusPill(i.pdi_status))}
        ${i.return_note_no ? row('Return note', `<span class="font-mono">${esc(i.return_note_no)}</span>`) : ''}
      </div>
      <div class="grid grid-cols-3 gap-2 mt-3">
        <button onclick="bikeForm(${i.id})" class="btn-ghost text-xs">Edit</button>
        ${i.cost_mode ? `<button onclick="marginForm(${i.id})" class="btn-ghost text-xs" ${['Sold','Returned'].includes(i.status) ? 'disabled' : ''}>Margin</button>`
          : `<button onclick="costForm(${i.id})" class="btn-ghost text-xs">Change cost</button>`}
        <button onclick="openDoc('/api/documents/pdi/${i.id}')" class="btn-ghost text-xs">PDI</button>
      </div>
    </div>`; }).join('');
}

function bikeForm(id){
  const b = bikeById(id); if(!b) return;
  const pdi = ['Pending','Passed','Failed'].map(s=>`<option ${b.pdi_status===s?'selected':''}>${s}</option>`).join('');
  openModal('Edit Bike', `
    <div class="grid grid-cols-2 gap-3">
      <div><label class="field-label">Brand *</label><input id="f-brand" class="input-field" value="${esc(b.brand)}"></div>
      <div><label class="field-label">Model *</label><input id="f-model" class="input-field" value="${esc(b.model)}"></div>
      <div><label class="field-label">Year *</label><input id="f-year" type="number" inputmode="numeric" class="input-field" value="${esc(b.year)}"></div>
      <div><label class="field-label">Color</label><input id="f-color" class="input-field" value="${esc(b.color)}"></div>
      <div class="col-span-2"><label class="field-label">Chassis No *</label><input id="f-chassis" class="input-field" value="${esc(b.chassis_no)}"></div>
      <div class="col-span-2"><label class="field-label">Engine No *</label><input id="f-engine" class="input-field" value="${esc(b.engine_no)}"></div>
      <div><label class="field-label">Sales Price (LKR)</label><input id="f-sales" type="number" inputmode="decimal" class="input-field" value="${esc(b.sales_price)}"></div>
      <div><label class="field-label">PDI Status</label><select id="f-pdi" class="input-field">${pdi}</select></div>
      <div><label class="field-label">PDI Job Card No</label><input id="f-job" class="input-field" value="${esc(b.pdi_job_card_no)}"></div>
      <div><label class="field-label">Batch Ref</label><input id="f-batch" class="input-field" value="${esc(b.import_batch_ref)}"></div>
      <p class="col-span-2 text-xs opacity-70">Cost <b class="font-mono">${money(b.cost_price)}</b> — ${b.cost_mode ? `price − ${marginText(b)}: it follows the price until sold (<b>Margin</b> changes it).` : 'use <b>Change cost</b> to change it (logged with a reason).'}</p>
    </div>`,
    `<button onclick="closeModal()" class="btn-ghost px-4 text-sm">Cancel</button>
     <button onclick="saveBike(${id})" class="btn-primary px-5 rounded-xl text-sm">Save</button>`);
}
async function saveBike(id){
  const b = bikeById(id);
  const payload = {
    brand:$('f-brand').value, model:$('f-model').value, year:$('f-year').value,
    color:$('f-color').value, chassis_no:$('f-chassis').value, engine_no:$('f-engine').value,
    sales_price:$('f-sales').value, pdi_status:$('f-pdi').value,
    import_batch_ref:$('f-batch').value, pdi_job_card_no:$('f-job').value,
    // unchanged fields the PUT would otherwise reset
    cost_price:b.cost_price, vendor_id:b.vendor_id, odometer:b.odometer,
  };
  try{
    const data = await send(`/api/inventory/${id}`, payload, 'PUT');
    showToast(data.message); if(data.warning) showToast(data.warning, 'warning');
    closeModal(); await refreshInventory(); renderInventory();
  }catch(e){ showToast(e.message, 'error'); }
}

function costHist(b){
  return (b.cost_changes || []).map(c => `
    <div class="py-2 border-b border-black/5 text-xs">
      <div class="flex justify-between gap-2"><span class="font-mono">${money(c.old_cost)} → ${money(c.new_cost)}</span><span class="opacity-50">${esc(c.date)}</span></div>
      <div class="opacity-70">${esc(c.reason)} · ${esc(c.username)}</div>
    </div>`).join('') || '<p class="text-xs opacity-50">No changes yet.</p>';
}
function costForm(id){
  const b = bikeById(id); if(!b) return;
  const hist = costHist(b);
  openModal(`Change cost — ${b.brand} ${b.model}`, `
    <p class="text-xs opacity-70 mb-3">${esc(b.chassis_no)} · current cost <b class="font-mono">${money(b.cost_price)}</b> · ${esc(b.status)}</p>
    <div class="space-y-3">
      <div><label class="field-label">New cost (LKR) *</label><input id="cc-cost" type="number" inputmode="decimal" class="input-field" value="${esc(b.cost_price)}"></div>
      <div><label class="field-label">Reason *</label><input id="cc-reason" class="input-field" placeholder="e.g. Renegotiated with HO"></div>
    </div>
    <p class="field-label mt-4">History</p><div class="max-h-48 overflow-y-auto">${hist}</div>`,
    `<button onclick="closeModal()" class="btn-ghost px-4 text-sm">Cancel</button>
     <button onclick="saveCost(${id})" class="btn-primary px-5 rounded-xl text-sm">Save cost</button>`);
}
async function saveCost(id){
  const raw = $('cc-cost').value, cost = parseFloat(raw), reason = $('cc-reason').value.trim();
  if(raw === '' || !(cost >= 0)) return showToast('Enter the new cost.', 'error');
  if(!reason) return showToast('A reason is required.', 'error');
  try{
    const data = await send(`/api/inventory/${id}/cost`, {cost, reason}, 'PUT');
    showToast(data.message); if(data.warning) showToast(data.warning, 'warning');
    closeModal(); await refreshInventory(); renderInventory();
  }catch(e){ showToast(e.message, 'error'); }
}

/* Head Office bikes: cost = price − margin (% of the price, or a fixed LKR amount), switchable until sold */
function marginText(b){ return b.cost_mode === 'fixed' ? `${money(b.margin_amount)} fixed` : `${Number(b.margin_pct ?? 0)}%`; }
let marginCtx = null;
function marginForm(id){
  const b = bikeById(id); if(!b) return;
  marginCtx = {id, price:Number(b.sales_price) || 0, mode:b.cost_mode || 'percent', pct:b.margin_pct ?? 3, amount:b.margin_amount || 0};
  openModal(`Margin — ${b.brand} ${b.model}`, `
    <p class="text-xs opacity-70 mb-3">${esc(b.chassis_no)} · price <b class="font-mono">${money(b.sales_price)}</b> · ${esc(b.status)}</p>
    <div id="mg-seg"></div>
    <div class="mt-3"><label id="mg-label" class="field-label"></label><input id="mg-val" type="number" inputmode="decimal" class="input-field" oninput="marginCalc()"></div>
    <div id="mg-preview" class="surface rounded-2xl p-3 text-sm space-y-1 mt-3"></div>
    <p class="text-[11px] opacity-60 mt-2">The cost follows the price until the bike is sold. The most discount allowed is the margin. When the bike is sold, the % is taken after the registration fee.</p>
    <p class="field-label mt-4">History</p><div class="max-h-48 overflow-y-auto">${costHist(b)}</div>`,
    `<button onclick="closeModal()" class="btn-ghost px-4 text-sm">Cancel</button>
     <button id="mg-save" onclick="saveMargin()" class="btn-primary px-5 rounded-xl text-sm">Save margin</button>`);
  setMarginMode(marginCtx.mode);
}
function setMarginMode(m){
  const c = marginCtx; c.mode = m;
  $('mg-seg').innerHTML = segHtml([['percent','% of price'],['fixed','Fixed LKR']], m, 'setMarginMode');
  $('mg-label').innerText = m === 'fixed' ? 'Margin (LKR)' : 'Margin (% of the price)';
  $('mg-val').value = m === 'fixed' ? c.amount : c.pct;
  marginCalc();
}
function marginCalc(){
  const c = marginCtx, v = parseFloat($('mg-val').value) || 0;
  c[c.mode === 'fixed' ? 'amount' : 'pct'] = v;
  const margin = c.mode === 'fixed' ? v : Math.round(c.price * v) / 100, cost = c.price - margin, bad = v < 0 || cost < 0;
  $('mg-preview').innerHTML = row('Price', `<span class="font-mono">${money(c.price)}</span>`) +
    row(`Margin${c.mode === 'fixed' ? '' : ` (${v}%)`}`, `<span class="font-mono">− ${money(margin)}</span>`) +
    row('<b>Cost</b>', `<b class="font-mono">${money(cost)}</b>`) + (bad ? '<p class="below-cost pt-1">The margin must be 0 or more and not above the price.</p>' : '');
  $('mg-save').disabled = bad;
}
async function saveMargin(){
  const c = marginCtx;
  try{
    const data = await send(`/api/inventory/${c.id}/margin`, {mode:c.mode, pct:c.pct, amount:c.amount}, 'PUT');
    showToast(data.message); if(data.warning) showToast(data.warning, 'warning');
    closeModal(); await refreshInventory(); renderInventory();
  }catch(e){ showToast(e.message, 'error'); }
}

/* Registration: included in the bike price, passed to Head Office in full. oldFee = the fee already in the bike's cost (invoice edit) */
const REG_LABELS = {cash:'Cash deal', leasing:'Leasing', none:'Not included'};
function regField(p, sel = 'cash', oldFee = 0){
  const s = {...Store.DEFAULT_SETTINGS, ...Store.state.settings};
  return `<div><label class="field-label">Registration fee (in the price)</label><select id="${p}-reg" data-old="${oldFee}" onchange="dealCalc('${p}')" class="input-field">${
    Object.entries(REG_LABELS).map(([k, l]) => { const fee = k === 'none' ? 0 : k === sel && oldFee ? oldFee : Number(s['reg_fee_' + k]);
      return `<option value="${k}" data-fee="${fee}" ${k === sel ? 'selected' : ''}>${l}${fee ? ` · ${money(fee)}` : ''}</option>`; }).join('')}</select></div>`;
}
function regFee(p){ return Number($(`${p}-reg`).selectedOptions[0].dataset.fee); }
/* Leasing DO means the leasing fee. A reservation can be a leasing deal with a cash advance, so only a sale switches back. */
function payChanged(sel, p){
  const r = $(`${p}-reg`); if(r.value === 'none') return;
  if(sel.value === 'Leasing DO') r.value = 'leasing'; else if(p === 'sale' || p === 'so') r.value = 'cash';
  dealCalc(p);
}

/* --------------------------------------------- Sell / Reserve shared form */
function bikeOptions(){
  const a = inventoryCache.filter(i => i.status === 'Available');
  return a.length ? a.map(i=>`<option value="${i.id}">${esc(i.brand)} ${esc(i.model)} — ${esc(i.chassis_no)}</option>`).join('')
    : '<option value="">No available bikes</option>';
}
function custOptions(sel){
  return customerCache.length
    ? '<option value="">— Select customer —</option>' + customerCache.map(c=>`<option value="${c.id}" ${c.id==sel?'selected':''}>${esc(c.name)}${c.phone?' · '+esc(c.phone):''}</option>`).join('')
    : '<option value="">No customers — tap ＋ New</option>';
}
function dealForm(p, extraHtml, submitLabel, submitFn){
  return `
    <div class="space-y-4">
      <div><label class="field-label">Bike</label><select id="${p}-bike" onchange="bikeChanged('${p}')" class="input-field"><option>Loading…</option></select>
        <div id="${p}-bike-info" class="text-[11px] opacity-60 mt-1.5"></div></div>
      <div><label class="field-label">Customer</label>
        <div class="flex gap-2"><select id="${p}-cust" class="input-field"></select>
          <button onclick="customerForm(0)" class="btn-ghost px-3 shrink-0 text-sm">＋ New</button></div></div>
      <div class="grid grid-cols-2 gap-3">
        <div><label class="field-label">Price (LKR)</label><input id="${p}-price" type="number" inputmode="decimal" class="input-field" oninput="dealCalc('${p}')"></div>
        <div><label class="field-label">Discount (LKR)</label><input id="${p}-disc" type="number" inputmode="decimal" value="0" class="input-field" oninput="dealCalc('${p}')"></div>
      </div>
      ${extraHtml}
      <div id="${p}-summary" class="surface rounded-2xl p-4 text-sm space-y-1.5"></div>
      <button id="${p}-submit" onclick="${submitFn}()" class="btn-primary w-full rounded-xl py-3 uppercase tracking-wider text-sm">${submitLabel}</button>
    </div>`;
}
function fillDeal(p){
  return Promise.all([refreshInventory(), refreshCustomers()]).then(()=>{
    if(!$(`${p}-bike`)) return;
    $(`${p}-bike`).innerHTML = bikeOptions();
    $(`${p}-cust`).innerHTML = custOptions();
    bikeChanged(p);
  }).catch(e => showToast(e.message, 'error'));
}
function bikeChanged(p){
  const b = bikeById($(`${p}-bike`).value);
  $(`${p}-price`).value = b ? b.sales_price : '';
  $(`${p}-bike-info`).innerText = b ? `${b.year} · ${b.color || '—'} · Engine ${b.engine_no} · PDI ${b.pdi_status}` : '';
  dealCalc(p);
}
/* live preview; net = price − discount may not go below the bike's cost (backend enforces too) */
function dealCalc(p){
  const sum = $(`${p}-summary`); if(!sum) return;
  const b = bikeById($(`${p}-bike`).value);
  if(!b){ sum.innerHTML = '<p class="opacity-50 text-center">Select a bike.</p>'; $(`${p}-submit`).disabled = true; return; }
  const price = num(`${p}-price`), disc = num(`${p}-disc`), net = price - disc, fee = regFee(p);
  // the branch % is not taken on the registration fee, so that share goes back into the cost (same sum as the backend)
  const cost = (b.cost_price || 0) + (b.cost_mode === 'percent' ? Math.round((fee - $(`${p}-reg`).dataset.old) * b.margin_pct) / 100 : 0), below = net < cost - 0.005;
  let html = row('Price', `<span class="font-mono">${money(price)}</span>`) + row('Discount', `<span class="font-mono">- ${money(disc)}</span>`) +
    `<div class="flex justify-between items-center pt-2 border-t border-black/10"><span class="font-bold text-[#D31D24]">NET</span><span class="font-display font-bold text-lg text-[#D31D24]">${money(net)}</span></div>`;
  if(fee) html += row('Includes registration', `<span class="font-mono">${money(fee)}</span>`);
  if(p === 'res'){
    const adv = num('res-adv');
    html += row('Advance', `<span class="font-mono text-green-600">- ${money(adv)}</span>`) +
      row('<b>Balance due</b>', `<b class="font-mono" style="color:#2563eb">${money(Math.max(net - adv, 0))}</b>`);
  }
  if(p === 'sale' && carts.bk.length){
    html += row('Accessories', `<span class="font-mono">${money(cartTotal('bk'))}</span>`) +
      `<div class="flex justify-between items-center pt-2 border-t border-black/10"><span class="font-bold">GRAND TOTAL</span><span class="font-display font-bold text-lg">${money(net + cartTotal('bk'))}</span></div>`;
  }
  if(below) html += `<p class="below-cost pt-1">Below purchase cost (${money(cost)})</p>`;
  sum.innerHTML = html;
  $(`${p}-submit`).disabled = below || price <= 0 || (p === 'sale' && cartBlocked('bk'));
}

/* ------------------------------------------------------------------- Sell */
function moduleSales(content){
  content.innerHTML = segHtml([['bike','🏍️ Bike'],['counter','🛍️ Counter']], sellMode, 'setSellMode') + '<div id="sell-body" class="max-w-xl"></div>';
  if(sellMode === 'counter') return renderCounter();
  $('sell-body').innerHTML = dealForm('sale', `
    <div class="grid grid-cols-2 gap-3">
      <div><label class="field-label">Payment</label><select id="sale-pay" onchange="payChanged(this,'sale')" class="input-field">${payOptions()}</select></div>
      <div><label class="field-label">Odometer (km)</label><input id="sale-odo" type="number" inputmode="numeric" value="0" class="input-field"></div>
    </div>
    ${regField('sale')}
    <details class="surface rounded-2xl p-3" ${carts.bk.length ? 'open' : ''}>
      <summary class="tap cursor-pointer font-semibold text-sm">🪖 ＋ Add accessories (optional)</summary>
      <div class="space-y-2 mt-2">${pickerHtml('bk')}<div id="bk-cart" class="space-y-2"></div></div>
    </details>`, 'Issue Invoice', 'processSale');
  fillDeal('sale');
  refreshItems().then(() => renderCart('bk')).catch(e => showToast(e.message, 'error'));
}
function setSellMode(m){ sellMode = m; openFeature('sales'); }
async function processSale(){
  const bike = $('sale-bike').value, cust = $('sale-cust').value;
  if(!bike || !cust) return showToast('Select a bike and a customer.', 'error');
  const btn = $('sale-submit'); btn.disabled = true;
  try{
    const data = await send('/api/sales/create', {inventory_id:bike, customer_id:cust, price:$('sale-price').value,
      discount:$('sale-disc').value || 0, odometer:$('sale-odo').value || 0, payment_method:$('sale-pay').value, reg_type:$('sale-reg').value,
      goods:cartLines('bk')});
    showToast(data.message); carts.bk = [];
    saleDoneModal(data.order_id, data.invoice_no, 'sales');
  }catch(e){ showToast(e.message, 'error'); btn.disabled = false; }
}
function saleDoneModal(oid, invoiceNo, back){
  openModal('Invoice issued', `${TICK}<p class="text-sm text-center">Invoice <b class="font-mono">${esc(invoiceNo)}</b> issued. Print the documents or share them with the customer.</p>`,
    `<button onclick="openDoc('/api/documents/invoice/${oid}')" class="btn-primary px-4 rounded-xl text-sm">🧾 Invoice</button>
     <button onclick="openDoc('/api/documents/agreement/${oid}')" class="btn-primary px-4 rounded-xl text-sm">📜 Agreement</button>
     <button onclick="shareOrderForm(${oid})" class="btn-ghost px-4 text-sm">📤 Share</button>
     <button onclick="closeModal();openFeature('${back}')" class="btn-ghost px-4 text-sm">Done</button>`);
}

/* ----------------------------------------------------------- Reservations */
let reservationCache = [];
function moduleReservations(content){
  content.innerHTML = `
    <div class="grid gap-6 lg:grid-cols-2">
      <div>${dealForm('res', `
        <div class="grid grid-cols-2 gap-3">
          <div><label class="field-label">Advance (LKR)</label><input id="res-adv" type="number" inputmode="decimal" value="0" class="input-field" oninput="dealCalc('res')"></div>
          <div><label class="field-label">Advance paid via</label><select id="res-pay" onchange="payChanged(this,'res')" class="input-field">${payOptions()}</select></div>
        </div>
        ${regField('res')}
        <div><label class="field-label">Note (optional)</label><input id="res-note" class="input-field" placeholder="e.g. collect by Fri"></div>`,
        'Reserve Bike', 'processReservation')}</div>
      <div><h3 class="${H3}">Reservations</h3><div id="res-list" class="grid gap-3">${skeleton(2)}</div></div>
    </div>`;
  fillDeal('res');
  renderReservationsList('res-list');
}
async function processReservation(){
  const bike = $('res-bike').value, cust = $('res-cust').value;
  if(!bike || !cust) return showToast('Select a bike and a customer.', 'error');
  try{
    const data = await send('/api/reservations/create', {inventory_id:bike, customer_id:cust, price:$('res-price').value,
      discount:$('res-disc').value || 0, advance:num('res-adv'), payment_method:$('res-pay').value, reg_type:$('res-reg').value, notes:$('res-note').value});
    showToast(data.message);
    const msg = data.invoice_no
      ? `Reservation <b class="font-mono">${esc(data.reservation_no)}</b> is fully paid — Invoice <b class="font-mono">${esc(data.invoice_no)}</b> issued.`
      : `Reservation <b class="font-mono">${esc(data.reservation_no)}</b> created. Add payments over time — the invoice is issued automatically once the balance reaches zero.`;
    openModal('🔖 Reservation created', `<p class="text-sm">${msg}</p>`,
      `<button onclick="openDoc('/api/documents/reservation/${data.reservation_id}')" class="btn-primary px-4 rounded-xl text-sm">🧾 Receipt</button>
       <button onclick="closeModal();openFeature('reservations')" class="btn-ghost px-4 text-sm">Done</button>`);
  }catch(e){ showToast(e.message, 'error'); }
}
function resCard(r){
  return `
    <div class="surface rounded-2xl p-4">
      <div class="flex justify-between items-start gap-2">
        <div class="min-w-0"><p class="font-mono text-xs font-bold">${esc(r.reservation_no)}</p><p class="font-semibold">${esc(r.customer_name)}</p>
          <p class="text-[11px] opacity-60">${esc(r.vehicle)} · ${esc(r.chassis_no)} · ${esc(r.date_created)}</p></div>
        ${statusPill(r.status)}
      </div>
      <div class="text-xs space-y-1 mt-3">
        ${row('Net', `<span class="font-mono">${money(r.net_amount)}</span>`)}
        ${row('Paid', `<span class="font-mono text-green-600">${money(r.paid_amount)}</span>`)}
        ${row('<b>Balance</b>', `<b class="font-mono" style="color:#2563eb">${money(r.balance_amount)}</b>`)}
        ${r.status === 'Active' ? row('Registration', REG_LABELS[r.reg_type]) : ''}
        ${r.invoice_no ? row('Invoice', `<span class="font-mono">${esc(r.invoice_no)}</span>`) : ''}
      </div>
      <div class="grid grid-cols-2 gap-2 mt-3">
        <button onclick="openDoc('/api/documents/reservation/${r.id}')" class="btn-ghost text-xs">🧾 Receipt</button>
        ${r.status==='Active' ? `<button onclick="paymentForm(${r.id})" class="btn-ghost text-xs">💵 Add payment</button>
          <button onclick="cancelReservation(${r.id})" class="btn-ghost text-xs">Cancel</button>` : ''}
        ${r.sales_order_id ? `<button onclick="openDoc('/api/documents/invoice/${r.sales_order_id}')" class="btn-ghost text-xs">🧾 Invoice</button>` : ''}
      </div>
    </div>`;
}
function renderReservationsList(boxId){
  api('/api/reservations').then(data=>{
    reservationCache = data;
    const box = $(boxId); if(!box) return;
    box.innerHTML = data.length ? data.map(resCard).join('') : emptyState('bookmark','No reservations yet','A cash advance is optional.');
  }).catch(fail(boxId));
}
function paymentForm(id){
  const r = reservationCache.find(x=>x.id===id) || {};
  const ledger = (r.payments||[]).map(p=>`<div class="flex justify-between text-[11px] py-0.5"><span class="opacity-60">${esc(p.date)} · ${esc(p.method)}${p.reference?' · '+esc(p.reference):''}</span><span class="font-mono">${money(p.amount)}</span></div>`).join('') || '<p class="text-[11px] opacity-40">No payments yet.</p>';
  openModal(`Add Payment — ${r.reservation_no || ''}`, `
    <div class="surface rounded-xl p-3 mb-3 text-xs space-y-1">
      ${row('Net', `<span class="font-mono">${money(r.net_amount)}</span>`)}
      ${row('Paid to date', `<span class="font-mono text-green-600">${money(r.paid_amount)}</span>`)}
      ${row('<b style="color:#2563eb">Balance due</b>', `<b class="font-mono" style="color:#2563eb">${money(r.balance_amount)}</b>`)}
    </div>
    <div class="mb-3"><p class="field-label">Payment ledger</p><div class="surface rounded-lg p-2 max-h-32 overflow-y-auto">${ledger}</div></div>
    <div class="grid grid-cols-2 gap-3">
      <div><label class="field-label">Amount (LKR) *</label><input id="pay-amt" type="number" inputmode="decimal" class="input-field" value="${esc(r.balance_amount||0)}"></div>
      <div><label class="field-label">Method</label><select id="pay-method" onchange="payChanged(this,'pay')" class="input-field">${payOptions()}</select></div>
    </div>
    <div class="mt-3">${regField('pay', r.reg_type)}</div>
    <div class="mt-3"><label class="field-label">Reference (optional)</label><input id="pay-ref" class="input-field" placeholder="Receipt / DO no."></div>
    <p class="text-[11px] opacity-50 mt-2">Paying the full balance issues the invoice automatically.</p>`,
    `<button onclick="closeModal()" class="btn-ghost px-4 text-sm">Close</button>
     <button onclick="doAddPayment(${id})" class="btn-primary px-5 rounded-xl text-sm">Record Payment</button>`);
}
async function doAddPayment(id){
  const amount = num('pay-amt');
  if(!(amount > 0)) return showToast('Enter a payment amount.', 'error');
  try{
    const data = await send(`/api/reservations/${id}/payment`, {amount, method:$('pay-method').value, reference:$('pay-ref').value, reg_type:$('pay-reg').value});
    showToast(data.message); if(data.warning) showToast(data.warning, 'warning'); closeModal();
    if(data.invoice_no) saleDoneModal(data.order_id, data.invoice_no, currentModule);
    else openFeature(currentModule);
  }catch(e){ showToast(e.message, 'error'); }
}
async function cancelReservation(id){
  const r = reservationCache.find(x=>x.id===id) || {};
  if(!confirm(`Cancel reservation ${r.reservation_no} and release the bike? Recorded payments stay on file.`)) return;
  try{
    showToast((await send(`/api/reservations/${id}/cancel`, {})).message);
    openFeature(currentModule);
  }catch(e){ showToast(e.message, 'error'); }
}

/* -------------------------------------------------------------- Documents */
let docOrders = [];
function moduleDocs(content){
  const rc = docsMode === 'rcpt';
  content.innerHTML = segHtml([['inv','🧾 Invoices'],['rcpt','🛍️ Receipts']], docsMode, 'setDocsMode') + `
    <input id="doc-search" type="search" oninput="${rc ? 'renderReceipts' : 'renderDocs'}()" placeholder="🔍 ${rc ? 'Receipt no, customer, phone or item…' : 'Invoice no, customer, chassis or model…'}" class="input-field mb-4"/>
    <div id="doc-list" class="${GRID}">${skeleton()}</div>`;
  if(rc){
    $('module-title').innerText = 'Counter Receipts · Share';
    return api('/api/counter-sales').then(d=>{ receiptCache = d; renderReceipts(); }).catch(fail('doc-list'));
  }
  api('/api/orders').then(d=>{ docOrders = d; renderDocs(); }).catch(fail('doc-list'));
}
function renderDocs(){
  const list = $('doc-list'); if(!list) return;
  const q = ($('doc-search')?.value || '').toLowerCase().trim();
  const rows = docOrders.filter(o => !q ||
    `${o.invoice_no} ${o.agreement_no} ${o.customer_name} ${o.customer_phone} ${o.vehicle} ${o.chassis_no} ${o.engine_no}`.toLowerCase().includes(q));
  if(!docOrders.length){ list.innerHTML = emptyState('file','No sales yet','Record a sale to print its documents.'); return; }
  if(!rows.length){ list.innerHTML = emptyState('search','No match',`Nothing matches “${q}”.`); return; }
  list.innerHTML = rows.map(o => `
    <div class="surface rounded-2xl p-4">
      <div class="flex justify-between items-start gap-2">
        <div class="min-w-0">
          <p class="font-mono text-xs font-bold text-[#D31D24]">${esc(o.invoice_no)}</p>
          <p class="font-semibold">${esc(o.customer_name)}</p>
          <p class="text-[11px] opacity-60">${esc(o.vehicle)} · ${esc(o.chassis_no)}</p>
          <p class="text-[11px] opacity-60">${esc(o.date_issued)} · ${money(o.grand_total ?? o.net_amount)} · ${esc(o.payment_method)}</p>
          ${o.goods_total ? `<p class="text-[11px] opacity-60">incl. accessories ${money(o.goods_total)}</p>` : ''}
        </div>
        ${o.whatsapp_sent ? '<span class="status-pill pill-passed shrink-0">✓ Shared</span>' : ''}
      </div>
      <div class="grid grid-cols-3 gap-2 mt-3">
        <button onclick="openDoc('/api/documents/invoice/${o.id}')" class="btn-primary rounded-xl text-xs">🧾 Invoice</button>
        <button onclick="openDoc('/api/documents/agreement/${o.id}')" class="btn-primary rounded-xl text-xs">📜 Agreement</button>
        <button onclick="openDoc('/api/documents/pdi/${o.inventory_id}')" class="btn-ghost text-xs">🔧 PDI</button>
        <button onclick="shareOrderForm(${o.id})" class="btn-ghost text-xs col-span-2" style="color:#16a34a;border-color:rgba(22,163,74,.45)">📤 Share</button>
        <button onclick="shareLog('/api/share/log/order/${o.id}')" class="btn-ghost text-xs">Log</button>
        <button onclick="accForm(${o.id})" class="btn-ghost text-xs col-span-3">＋ Accessories</button>
      </div>
    </div>`).join('');
}
async function findOrder(oid){
  if(!docOrders.some(o => o.id === oid)) docOrders = await api('/api/orders');
  const o = docOrders.find(o => o.id === oid);
  if(!o) throw new Error('Sale not found.');
  return o;
}
/* ------------------------------------------------------------------ Share
   Replaces "Send on WhatsApp": the route builds the WhatsApp copies first, then the Share button
   hands the PDFs to the phone's share sheet (→ WhatsApp). Fallback: download + wa.me chat link. */
let shareCtx = null;
async function shareOrderForm(oid){
  try{
    const [o, s] = await Promise.all([findOrder(oid), api('/api/settings')]);
    shareCtx = {kind:'order', id:oid, route:`/api/share/order/${oid}`};
    shareModal('Share invoice', `${o.invoice_no} · ${o.customer_name} · ${o.vehicle}`, o.customer_phone,
      (s.wa_message || '').split('{vehicle}').join(o.vehicle), true);
  }catch(e){ showToast(e.message, 'error'); }
}
async function shareReceiptForm(sid){
  try{
    const [r, s] = await Promise.all([findReceipt(sid), api('/api/settings')]);
    shareCtx = {kind:'receipt', id:sid, route:`/api/share/receipt/${sid}`};
    shareModal('Share receipt', `${r.receipt_no} · ${r.customer_name || 'Walk-in customer'} · ${money(r.total)}`,
      r.customer_phone, s.wa_receipt_message || '', false);
  }catch(e){ showToast(e.message, 'error'); }
}
function shareModal(title, sub, phone, msg, docs){
  openModal(title, `
    <p class="text-xs opacity-70 mb-3">${esc(sub)}</p>
    <div class="space-y-3">
      <div><label class="field-label">Customer WhatsApp number</label>
        <div class="flex gap-2"><input id="sh-phone" type="tel" inputmode="tel" class="input-field" value="${esc(phone)}" placeholder="07X XXX XXXX" onchange="prepareShare()">
          <button onclick="copyPhone()" class="btn-ghost px-3 shrink-0 text-sm">📋 Copy</button></div>
        <p class="text-[11px] opacity-70 mt-1">Pick the customer in WhatsApp.</p></div>
      ${docs ? `<div><p class="field-label">Documents</p>
        <label class="check-row"><input type="checkbox" id="sh-invoice" checked onchange="prepareShare()"> Invoice</label>
        <label class="check-row"><input type="checkbox" id="sh-agreement" checked onchange="prepareShare()"> Agreement</label></div>` : ''}
      <div><label class="field-label">Message</label><textarea id="sh-msg" rows="3" class="input-field">${esc(msg)}</textarea></div>
      <div id="sh-status" class="text-xs"></div>
    </div>`,
    `<button onclick="closeModal()" class="btn-ghost px-4 text-sm">Close</button>
     <button id="sh-go" onclick="doShare()" class="btn-primary px-5 rounded-xl text-sm" disabled>Preparing…</button>`);
  prepareShare();
}
async function prepareShare(){
  const c = shareCtx; if(!c || !$('sh-go')) return;
  const documents = c.kind === 'order' ? ['invoice', 'agreement'].filter(d => $('sh-' + d).checked) : ['receipt'];
  const seq = c.seq = (c.seq || 0) + 1, go = $('sh-go'), status = $('sh-status');
  c.ready = null; go.disabled = true; go.style.display = ''; go.innerText = 'Preparing…'; status.innerHTML = '';
  if(!documents.length){ go.innerText = '📤 Share'; status.innerHTML = '<span class="below-cost">Tick at least one document.</span>'; return; }
  try{
    const body = {phone:$('sh-phone').value.trim(), message:$('sh-msg').value};
    if(c.kind === 'order') body.documents = documents;
    const d = await send(c.route, body);
    if(c !== shareCtx || seq !== c.seq || !$('sh-go')) return;   // modal closed or a newer prepare started
    const files = (d.files || []).map(f => pdfFile(f.blob, f.filename));
    c.ready = {...d, raw:d.files || [], files, documents};
    go.disabled = false; go.innerText = '📤 Share';
    if(!canShareFiles(files)){
      go.style.display = 'none';   // inline: .btn-primary's display would beat Tailwind's .hidden
      status.innerHTML = `
        <div class="rounded-xl p-3 border border-[#e8a33d]/40 space-y-2">
          <p class="opacity-80">This browser can't share files. Download the PDF${files.length > 1 ? 's' : ''}, open the chat, then attach ${files.length > 1 ? 'them' : 'it'}.</p>
          <div class="grid grid-cols-2 gap-2">
            <button onclick="downloadShareFiles()" class="btn-ghost text-xs">⬇️ Download PDF${files.length > 1 ? 's' : ''}</button>
            <button onclick="openWaChat()" class="btn-primary rounded-xl text-xs">Open WhatsApp chat</button>
          </div>
        </div>`;
    }
  }catch(e){
    if(c !== shareCtx || seq !== c.seq || !$('sh-go')) return;
    go.innerText = '📤 Share'; status.innerHTML = `<span class="below-cost">${esc(e.message)}</span>`;
  }
}
function doShare(){
  const r = shareCtx && shareCtx.ready; if(!r) return;
  // no await before navigator.share: it must run inside the tap's user gesture
  navigator.share({files:r.files, text:$('sh-msg').value})
    .then(() => logShare('shared'), e => logShare(e && e.name === 'AbortError' ? 'cancelled' : 'failed', e && e.message));
}
function downloadShareFiles(){ (shareCtx && shareCtx.ready ? shareCtx.ready.raw : []).forEach(f => saveBlob(f.blob, f.filename)); }
function openWaChat(){
  const r = shareCtx && shareCtx.ready; if(!r) return;
  window.open(`${String(r.wa_url || 'https://wa.me/').split('?')[0]}?text=${encodeURIComponent($('sh-msg').value)}`, '_blank', 'noopener');
  logShare('shared');
}
function copyPhone(){
  const el = $('sh-phone'), v = el.value.trim();
  if(!v) return showToast('No number to copy.', 'error');
  (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject(new Error('no clipboard')))
    .then(() => showToast('Number copied.'), () => { el.select(); showToast('Copy failed — long-press the number to copy it.', 'warning'); });
}
async function logShare(status, error){
  const c = shareCtx, r = c && c.ready; if(!r) return;
  const body = {to_number:r.phone || ($('sh-phone') ? $('sh-phone').value.trim() : ''), documents:r.documents.join(','), status};
  if(error) body.error = String(error);
  body[c.kind === 'order' ? 'sales_order_id' : 'counter_sale_id'] = c.id;
  try{ await send('/api/share/log', body); }catch(e){ return showToast(e.message, 'error'); }
  if(status === 'failed') return showToast(`Share failed: ${error || 'unknown error'}`, 'error');
  if(status !== 'shared') return;
  showToast('Shared.'); closeModal();
  const x = (c.kind === 'order' ? docOrders : receiptCache).find(x => x.id === c.id); if(x) x.whatsapp_sent = true;
  c.kind === 'order' ? renderDocs() : renderReceipts();
}
async function shareLog(url){
  try{
    const logs = await api(url);
    openModal('Share log', logs.length ? logs.map(l => `
      <div class="py-2 border-b border-black/5 text-xs">
        <div class="flex justify-between gap-2"><span class="font-mono">${esc(l.to_number) || '—'}</span>${statusPill(l.status)}</div>
        <div class="opacity-70">${esc(l.documents)} · ${esc(l.date)}</div>
        ${l.error ? `<div class="text-[#dc2626]">${esc(l.error)}</div>` : ''}
      </div>`).join('') : emptyState('share','Nothing shared yet','Shares for this sale will be listed here.'),
      `<button onclick="closeModal()" class="btn-ghost px-4 text-sm">Close</button>`);
  }catch(e){ showToast(e.message, 'error'); }
}
async function downloadTemplate(){
  try{ const d = await api('/api/items/import-template'); saveBlob(d.blob, d.filename); }
  catch(e){ showToast(e.message, 'error'); }
}

/* --------------------------------------------- HO Stock: order bikes from Head Office */
let hoStockCache = {stock:[]}, hoCart = [], hoKind = 'restock';
const when = s => String(s || '').slice(0, 16).replace('T', ' ');
function moduleHOStock(content){
  content.innerHTML = `
    <p id="ho-updated" class="text-xs opacity-70 mb-3"></p>
    <div class="surface rounded-2xl p-4 mb-4">
      <div class="flex justify-between items-center gap-2"><p class="font-semibold text-sm">🛒 Order to Head Office</p>
        <button onclick="hoModelForm()" class="link-btn tap px-2">＋ Request a model</button></div>
      <div id="ho-lines" class="text-xs space-y-1 mt-2"></div>
      <div id="ho-form" class="space-y-3 mt-3">
        <div id="ho-kind">${segHtml([['restock','📦 Restock'],['customer','👤 Customer pre-order']], hoKind, 'setHOKind')}</div>
        <div id="ho-cust-box" class="space-y-3 ${hoKind === 'customer' ? '' : 'hidden'}">
          <div><label class="field-label">Customer *</label>
            <div class="flex gap-2"><select id="ho-cust" class="input-field"><option>Loading…</option></select>
              <button onclick="customerForm(0)" class="btn-ghost px-3 shrink-0 text-sm">＋ New</button></div></div>
          <div class="grid grid-cols-2 gap-3">
            <div><label class="field-label">Advance (LKR)</label><input id="ho-adv" type="number" inputmode="decimal" value="0" class="input-field"></div>
            <div><label class="field-label">Paid via</label><select id="ho-pay" class="input-field">${payOptions()}</select></div>
          </div>
          <div><label class="field-label">Reference (optional)</label><input id="ho-ref" class="input-field" placeholder="Receipt / slip no."></div>
        </div>
        <div><label class="field-label">Notes (optional)</label><input id="ho-notes" class="input-field"></div>
        <button id="ho-go" onclick="placeHOOrder()" class="btn-primary w-full rounded-xl py-3 uppercase tracking-wider text-sm">Place order</button>
      </div>
    </div>
    <input id="ho-search" type="search" oninput="renderHOStock()" placeholder="Search model, colour or chassis…" class="input-field mb-3"/>
    <div id="ho-list" class="${GRID}">${skeleton()}</div>`;
  renderHOLines();
  refreshCustomers().then(() => { if($('ho-cust')) $('ho-cust').innerHTML = custOptions(); }).catch(e => showToast(e.message, 'error'));
  api('/api/ho/stock').then(d => { hoStockCache = d; renderHOStock(); }).catch(fail('ho-list'));
}
function renderHOStock(){
  const list = $('ho-list'); if(!list) return;
  const d = hoStockCache, q = ($('ho-search')?.value || '').toLowerCase().trim();
  $('ho-updated').innerText = d.updated_at ? `Head Office stock · updated ${when(d.updated_at)}` : 'Sync to load Head Office stock.';
  const rows = d.stock.map((b, n) => [b, n]).filter(([b]) => !q || `${b.brand} ${b.model} ${b.color} ${b.chassis_no}`.toLowerCase().includes(q));
  if(!rows.length){ list.innerHTML = d.stock.length ? emptyState('search','No match',`Nothing matches “${q}”.`) : emptyState('box','No Head Office stock yet','Tap Sync to load it.'); return; }
  list.innerHTML = rows.map(([b, n]) => { const inCart = hoCart.some(l => l.chassis_no === b.chassis_no); return `
    <button ${b.on_order ? 'disabled' : `onclick="toggleHOBike(${n})"`} aria-pressed="${inCart}" class="surface rounded-2xl p-4 text-left w-full ${inCart ? 'ring-2 ring-[#D31D24]' : ''} ${b.on_order ? 'opacity-60' : ''}">
      <div class="flex justify-between items-start gap-2">
        <div class="min-w-0"><p class="font-bold">${esc(b.brand)} ${esc(b.model)}</p><p class="text-[11px] opacity-60">${esc(b.year)} · ${esc(b.color) || '—'}</p></div>
        ${b.on_order ? '<span class="status-pill pill-reserved shrink-0">On order</span>' : inCart ? '<span class="status-pill pill-passed shrink-0">✓ In order</span>' : ''}
      </div>
      <div class="flex flex-wrap gap-1.5 my-3"><span class="vin-plate">${esc(b.chassis_no)}</span></div>
      <div class="text-xs">${row('Price', `<b class="font-mono">${money(b.sales_price)}</b>`)}</div>
    </button>`; }).join('');
}
function toggleHOBike(n){
  const b = hoStockCache.stock[n]; if(!b || b.on_order) return;
  const i = hoCart.findIndex(l => l.chassis_no === b.chassis_no);
  i >= 0 ? hoCart.splice(i, 1) : hoCart.push({chassis_no:b.chassis_no, brand:b.brand, model:b.model, color:b.color, sales_price:b.sales_price});
  buzz(8); renderHOLines(); renderHOStock();
}
function renderHOLines(){
  const box = $('ho-lines'); if(!box) return;
  box.innerHTML = hoCart.length ? hoCart.map((l, n) => `
    <div class="flex justify-between items-center gap-2 py-1 border-b border-black/5">
      <span class="min-w-0">${l.chassis_no ? `${esc(l.brand)} ${esc(l.model)} · <span class="font-mono">${esc(l.chassis_no)}</span>` : `${l.qty} × ${esc(l.brand)} ${esc(l.model)} · ${esc(l.color) || 'any colour'}`}</span>
      <button onclick="hoCart.splice(${n},1);renderHOLines();renderHOStock()" class="tap px-3 font-bold text-[#dc2626] shrink-0" aria-label="Remove">✕</button>
    </div>`).join('') : '<p class="opacity-60">Tap bikes below, or request a model.</p>';
  $('ho-form').classList.toggle('hidden', !hoCart.length);
}
function setHOKind(k){
  hoKind = k;
  $('ho-kind').innerHTML = segHtml([['restock','📦 Restock'],['customer','👤 Customer pre-order']], k, 'setHOKind');
  $('ho-cust-box').classList.toggle('hidden', k !== 'customer');
}
function hoModelForm(){
  openModal('Request a model', `
    <div class="grid grid-cols-2 gap-3">
      <div><label class="field-label">Brand *</label><input id="hm-brand" class="input-field"></div>
      <div><label class="field-label">Model *</label><input id="hm-model" class="input-field"></div>
      <div><label class="field-label">Colour</label><input id="hm-color" class="input-field" placeholder="any"></div>
      <div><label class="field-label">Qty</label><input id="hm-qty" type="number" inputmode="numeric" value="1" class="input-field"></div>
    </div>`,
    `<button onclick="closeModal()" class="btn-ghost px-4 text-sm">Cancel</button>
     <button onclick="addHOModel()" class="btn-primary px-5 rounded-xl text-sm">Add to order</button>`);
}
function addHOModel(){
  const l = {brand:$('hm-brand').value.trim(), model:$('hm-model').value.trim(), color:$('hm-color').value.trim(), qty:parseInt($('hm-qty').value, 10) || 0};
  if(!l.brand || !l.model) return showToast('Enter the brand and model.', 'error');
  if(l.qty < 1) return showToast('Quantity must be 1 or more.', 'error');
  hoCart.push(l); closeModal(); renderHOLines();
}
async function placeHOOrder(){
  if(!hoCart.length) return showToast('Add a bike or a model first.', 'error');
  const body = {kind:hoKind, notes:$('ho-notes').value.trim(),
    lines:hoCart.map(l => l.chassis_no ? {chassis_no:l.chassis_no} : {brand:l.brand, model:l.model, color:l.color, qty:l.qty})};
  if(hoKind === 'customer'){
    body.customer_id = $('ho-cust').value;
    if(!body.customer_id) return showToast('Select the customer.', 'error');
    body.advance = {amount:num('ho-adv'), method:$('ho-pay').value, reference:$('ho-ref').value.trim()};
  }
  $('ho-go').disabled = true;
  try{
    const d = await send('/api/ho/orders', body);
    hoCart = []; showToast(d.message);
    openFeature('hostock');
    openModal('Order saved', `${TICK}<p class="text-sm text-center">Order <b class="font-mono">${esc(d.order_no)}</b> saved.<br>Tap <b>Sync</b> to send it to Head Office.</p>`,
      `${body.kind === 'customer' ? `<button onclick="openDoc('/api/documents/preorder/${d.id}')" class="btn-primary px-4 rounded-xl text-sm">🧾 Pre-order receipt</button>` : ''}
       <button onclick="closeModal();pullSync()" class="btn-ghost px-4 text-sm">${icon('refresh','w-4 h-4 inline')} Sync now</button>
       <button onclick="closeModal();openFeature('hoorders')" class="btn-ghost px-4 text-sm">Done</button>`);
  }catch(e){ showToast(e.message, 'error'); if($('ho-go')) $('ho-go').disabled = false; }
}

/* ---------------------------------------------------- Orders to Head Office */
let hoOrderCache = [];
function moduleHOOrders(content){
  content.innerHTML = `<button onclick="navTo('hostock')" class="btn-primary w-full rounded-xl text-sm mb-4">＋ New order from HO Stock</button>
    <div id="hoo-list" class="${GRID}">${skeleton()}</div>`;
  api('/api/ho/orders').then(list => {
    hoOrderCache = list;
    const box = $('hoo-list'); if(!box) return;
    box.innerHTML = list.length ? list.map(o => `
      <div class="surface rounded-2xl p-4">
        <div class="flex justify-between items-start gap-2">
          <div class="min-w-0"><p class="font-mono text-xs font-bold">${esc(o.order_no)}</p>
            <p class="font-semibold">${o.kind === 'customer' ? esc(o.customer ? o.customer.name : '') : 'Restock'}</p>
            <p class="text-[11px] opacity-60">${esc(o.date)}${o.dn_no ? ' · ' + esc(o.dn_no) : ''}</p></div>
          ${statusPill(o.display_status)}
        </div>
        ${o.display_status === 'Rejected' && o.reason ? `<p class="text-xs below-cost mt-2">${esc(o.reason)}</p>` : ''}
        <div class="text-xs space-y-1 mt-3">
          ${o.lines.map(l => l.chassis_no ? row(`${esc(l.brand)} ${esc(l.model)}`, `<span class="font-mono">${esc(l.chassis_no)}</span>`)
            : row(`${l.qty} × ${esc(l.brand)} ${esc(l.model)}`, esc(l.color) || 'any colour')).join('')}
          ${o.advance ? row('Advance', `<span class="font-mono text-green-600">${money(o.advance.amount)}</span> · ${esc(o.advance.method)}`) : ''}
          ${o.notes ? `<p class="opacity-60">${esc(o.notes)}</p>` : ''}
        </div>
        ${o.kind === 'customer' || o.can_cancel ? `<div class="grid grid-cols-2 gap-2 mt-3">
          ${o.kind === 'customer' ? `<button onclick="openDoc('/api/documents/preorder/${o.id}')" class="btn-ghost text-xs">🧾 Receipt</button>` : ''}
          ${o.can_cancel ? `<button onclick="cancelHOOrder(${o.id})" class="btn-ghost text-xs" style="color:#dc2626">Cancel</button>` : ''}
        </div>` : ''}
      </div>`).join('') : emptyState('cart','No orders yet','Order bikes from HO Stock.');
  }).catch(fail('hoo-list'));
}
async function cancelHOOrder(id){
  const o = hoOrderCache.find(x => x.id === id) || {};
  if(!confirm(`Cancel order ${o.order_no}? Head Office is told on the next Sync.`)) return;
  try{ showToast((await send(`/api/ho/orders/${id}/cancel`, {})).message); openFeature('hoorders'); }
  catch(e){ showToast(e.message, 'error'); }
}

/* ----------------------------------------------------------- Return to HO */
let returnSel = new Set();
function moduleReturns(content){
  returnSel = new Set();
  content.innerHTML = `
    <div class="grid gap-6 lg:grid-cols-2">
      <div>
        <p class="text-xs opacity-70 mb-3">Tick the unsold bikes going back to Head Office. Only Available bikes can be returned.</p>
        <div id="rt-bikes" class="space-y-2">${skeleton(2)}</div>
        <div class="mt-4 space-y-3">
          <div><label class="field-label">Notes</label><textarea id="rt-notes" rows="2" class="input-field" placeholder="e.g. lorry no., who collected"></textarea></div>
          <p id="rt-total" class="text-sm font-semibold"></p>
          <button id="rt-submit" onclick="createReturn()" class="btn-primary w-full rounded-xl py-3 uppercase tracking-wider text-sm" disabled>Create Return Note</button>
        </div>
      </div>
      <div><h3 class="${H3}">Past return notes</h3><div id="rt-list" class="space-y-3">${skeleton(2)}</div></div>
    </div>`;
  refreshInventory().then(renderReturnBikes).catch(fail('rt-bikes'));
  renderReturnNotes();
}
function renderReturnBikes(){
  if(!$('rt-bikes')) return;
  const avail = inventoryCache.filter(i => i.status === 'Available');
  $('rt-bikes').innerHTML = avail.length ? avail.map(i => `
    <label class="check-row surface rounded-xl px-3 py-2">
      <input type="checkbox" ${returnSel.has(i.id)?'checked':''} onchange="toggleReturn(${i.id}, this.checked)">
      <span class="flex-1 min-w-0">
        <span class="font-semibold text-sm block">${esc(i.brand)} ${esc(i.model)} <span class="opacity-50 text-xs">${esc(i.color)}</span></span>
        <span class="font-mono text-[11px] opacity-60 block truncate">${esc(i.chassis_no)} · ${esc(i.engine_no)}</span>
      </span>
      <span class="font-mono text-xs">${money(i.cost_price)}</span>
    </label>`).join('') : emptyState('bike','No available bikes','Only unsold, unreserved bikes can go back to HO.');
  updateReturnTotal();
}
function toggleReturn(id, on){ on ? returnSel.add(id) : returnSel.delete(id); updateReturnTotal(); }
function updateReturnTotal(){
  const total = inventoryCache.filter(i => returnSel.has(i.id)).reduce((s,i) => s + (Number(i.cost_price) || 0), 0);
  $('rt-total').innerText = returnSel.size ? `${returnSel.size} bike(s) · cost ${money(total)}` : '';
  $('rt-submit').disabled = !returnSel.size;
}
async function createReturn(){
  if(!returnSel.size) return;
  if(!confirm(`Return ${returnSel.size} bike(s) to Head Office? They will leave stock.`)) return;
  try{
    const data = await send('/api/returns', {inventory_ids:[...returnSel], notes:$('rt-notes').value.trim()});
    showToast(data.message);
    moduleReturns($('module-content'));
    openModal('↩️ Return note created', `<p class="text-sm">Return note <b class="font-mono">${esc(data.note_no)}</b> created. Print it — HO signs it on pickup.</p>`,
      `<button onclick="openDoc('/api/documents/return-note/${data.id}');closeModal()" class="btn-primary px-4 rounded-xl text-sm">🧾 Open Return Note</button>`);
  }catch(e){ showToast(e.message, 'error'); }
}
function renderReturnNotes(){
  api('/api/returns').then(notes => {
    const box = $('rt-list'); if(!box) return;
    box.innerHTML = notes.length ? notes.map(n => `
      <details class="surface rounded-2xl p-4">
        <summary class="cursor-pointer list-none">
          <div class="flex justify-between gap-2"><span class="font-mono text-xs font-bold">${esc(n.note_no)}</span><span class="text-[11px] opacity-60">${esc(n.date)}</span></div>
          <div class="text-sm mt-1">${(n.bikes||[]).length} bike(s) · <b class="font-mono">${money(n.total_cost)}</b></div>
          ${n.notes ? `<div class="text-[11px] opacity-60">${esc(n.notes)}</div>` : ''}
        </summary>
        <div class="mt-3 text-xs space-y-1">${(n.bikes||[]).map(b => `<div class="flex justify-between gap-2"><span>${esc(b.brand)} ${esc(b.model)} · <span class="font-mono">${esc(b.chassis_no)}</span></span><span class="font-mono">${money(b.cost_price)}</span></div>`).join('')}</div>
        <button onclick="openDoc('/api/documents/return-note/${n.id}')" class="btn-ghost w-full mt-3 text-xs">🧾 Return Note PDF</button>
      </details>`).join('') : emptyState('undo','No return notes yet','Bikes sent back to HO will be listed here.');
  }).catch(fail('rt-list'));
}

/* -------------------------------------------------------------- Customers */
function moduleCustomers(content){
  content.innerHTML = `
    <div class="flex gap-2 mb-4">
      <input id="cust-search" type="search" oninput="renderCustomers()" placeholder="Search name, phone or NIC…" class="input-field flex-1">
      <button onclick="customerForm(0)" class="btn-primary px-4 rounded-xl text-sm shrink-0">➕ Add</button>
    </div>
    <div id="cust-list" class="${GRID}">${skeleton()}</div>`;
  refreshCustomers().then(renderCustomers).catch(fail('cust-list'));
}
function renderCustomers(){
  const list = $('cust-list'); if(!list) return;
  const q = ($('cust-search')?.value || '').toLowerCase().trim();
  const rows = customerCache.filter(c => !q || `${c.name} ${c.phone} ${c.nic}`.toLowerCase().includes(q));
  if(!rows.length){ list.innerHTML = emptyState('user', customerCache.length ? 'No match' : 'No customers yet', 'Add a customer to sell or reserve.'); return; }
  list.innerHTML = rows.map(c => `
    <div class="surface rounded-2xl p-4">
      <p class="font-semibold">${esc(c.name)}</p>
      <div class="text-xs space-y-1 mt-2">
        ${row('Phone', `<span class="font-mono">${esc(c.phone) || '—'}</span>`)}
        ${row('NIC', esc(c.nic) || '—')}
        ${row('License', esc(c.license_no) || '—')}
        ${c.address ? `<p class="opacity-60">${esc(c.address)}</p>` : ''}
      </div>
      <div class="grid grid-cols-2 gap-2 mt-3">
        <button onclick="customerForm(${c.id})" class="btn-ghost text-xs">Edit</button>
        <button onclick="deleteCustomer(${c.id})" class="btn-ghost text-xs" style="color:#dc2626">Delete</button>
      </div>
    </div>`).join('');
}
function customerForm(id){
  const c = id ? customerCache.find(x=>x.id===id) : {};
  openModal(id ? 'Edit Customer' : 'New Customer', `
    <div class="grid grid-cols-2 gap-3">
      <div class="col-span-2"><label class="field-label">Name *</label><input id="c-name" class="input-field" value="${esc(c.name||'')}"></div>
      <div><label class="field-label">Phone (WhatsApp)</label><input id="c-phone" type="tel" inputmode="tel" class="input-field" value="${esc(c.phone||'')}" placeholder="07X XXX XXXX"></div>
      <div><label class="field-label">NIC</label><input id="c-nic" class="input-field" value="${esc(c.nic||'')}"></div>
      <div class="col-span-2"><label class="field-label">Address</label><input id="c-address" class="input-field" value="${esc(c.address||'')}"></div>
      <div class="col-span-2"><label class="field-label">Riding License No</label><input id="c-license" class="input-field" value="${esc(c.license_no||'')}"></div>
    </div>`,
    `<button onclick="closeModal()" class="btn-ghost px-4 text-sm">Cancel</button>
     <button onclick="saveCustomer(${id||0})" class="btn-primary px-5 rounded-xl text-sm">Save</button>`);
}
async function saveCustomer(id){
  const payload = {name:$('c-name').value, phone:$('c-phone').value, address:$('c-address').value,
    nic:$('c-nic').value, license_no:$('c-license').value};
  try{
    const data = id ? await send(`/api/customers/${id}`, payload, 'PUT') : await send('/api/customers', payload);
    showToast(data.message); closeModal();
    await refreshCustomers();
    renderCustomers();
    // opened from Sell / Reserve: refresh the picker and select the new customer
    ['sale-cust', 'res-cust', 'ho-cust'].forEach(s => { if($(s)) $(s).innerHTML = custOptions(data.id || $(s).value); });
  }catch(e){ showToast(e.message, 'error'); }
}
async function deleteCustomer(id){
  const c = customerCache.find(x=>x.id===id) || {};
  if(!confirm(`Delete customer "${c.name}"? This cannot be undone.`)) return;
  try{
    showToast((await send(`/api/customers/${id}`, null, 'DELETE')).message);
    await refreshCustomers(); renderCustomers();
  }catch(e){ showToast(e.message, 'error'); }
}

/* ---------------------------------------------------------------- Summary */
let summaryPOs = [], summarySOs = [];
function moduleSummary(content){
  content.innerHTML = `
    <div class="flex gap-2 mb-5 overflow-x-auto pb-1">
      <button id="sm-tab-p" onclick="switchSummaryTab('p')" class="chip">🛒 Purchases</button>
      <button id="sm-tab-s" onclick="switchSummaryTab('s')" class="chip">💰 Sales</button>
      <button id="sm-tab-r" onclick="switchSummaryTab('r')" class="chip">🔖 Reservations</button>
    </div>
    <div id="summary-body" class="${GRID}"></div>`;
  refreshVendors().catch(()=>{}).then(()=>switchSummaryTab('p'));
}
function switchSummaryTab(t){
  ['p','s','r'].forEach(k => $(`sm-tab-${k}`)?.classList.toggle('active', k === t));
  $('summary-body').innerHTML = skeleton();
  if(t==='p') renderSummaryPurchases();
  else if(t==='s') renderSummarySales();
  else renderReservationsList('summary-body');
}
function renderSummaryPurchases(){
  api('/api/purchase-orders').then(data=>{
    summaryPOs = data;
    const box = $('summary-body'); if(!box) return;
    box.innerHTML = data.length ? data.map(p => `
      <details class="surface rounded-2xl p-4" ontoggle="loadPO(this, ${p.id})">
        <summary class="cursor-pointer list-none">
          <div class="flex justify-between gap-2"><span class="font-mono text-xs font-bold">PO-${p.id}</span><span class="text-[11px] opacity-60">${esc(p.date_created)}</span></div>
          <p class="font-semibold">${esc(p.reference)}</p>
          <p class="text-xs opacity-70">${esc(p.vendor)} · ${p.item_count} bike(s)</p>
        </summary>
        <div class="po-items mt-3 text-xs">Loading…</div>
        <button onclick="poForm(${p.id})" class="btn-ghost w-full mt-3 text-xs">Edit PO</button>
      </details>`).join('') : emptyState('file','No purchases yet','Head Office dispatches appear here after Sync.');
  }).catch(fail('summary-body'));
}
function loadPO(el, id){
  if(!el.open || el.dataset.loaded) return;
  el.dataset.loaded = '1';
  api(`/api/purchase-orders/${id}`).then(po => {
    el.querySelector('.po-items').innerHTML = (po.items||[]).map(i => `
      <div class="flex justify-between items-center gap-2 py-1.5 border-b border-black/5">
        <span>${esc(i.brand)} ${esc(i.model)} · <span class="font-mono">${esc(i.chassis_no)}</span><br><span class="opacity-60 font-mono">${money(i.cost_price)} → ${money(i.sales_price)}</span></span>
        ${statusPill(i.status)}
      </div>`).join('') || '<p class="opacity-50">No bikes.</p>';
  }).catch(e => showToast(e.message, 'error'));
}
function poForm(id){
  const p = summaryPOs.find(x=>x.id===id) || {};
  const vopts = `<option value="">— No vendor —</option>` + vendorCache.map(v=>`<option value="${v.id}" ${p.vendor_id===v.id?'selected':''}>${esc(v.name)}</option>`).join('');
  openModal(`Edit PO-${id}`, `
    <div class="space-y-3">
      <div><label class="field-label">Reference</label><input id="po-e-ref" class="input-field" value="${esc(p.reference||'')}"></div>
      <div><label class="field-label">Vendor</label><select id="po-e-vendor" class="input-field">${vopts}</select></div>
      <div><label class="field-label">Notes</label><input id="po-e-notes" class="input-field" value="${esc(p.notes||'')}"></div>
    </div>`,
    `<button onclick="closeModal()" class="btn-ghost px-4 text-sm">Cancel</button>
     <button onclick="savePO(${id})" class="btn-primary px-5 rounded-xl text-sm">Save</button>`);
}
async function savePO(id){
  try{
    const data = await send(`/api/purchase-orders/${id}`, {reference:$('po-e-ref').value, vendor_id:$('po-e-vendor').value||null, notes:$('po-e-notes').value}, 'PUT');
    showToast(data.message); closeModal(); switchSummaryTab('p');
  }catch(e){ showToast(e.message, 'error'); }
}
function renderSummarySales(){
  api('/api/orders').then(data=>{
    summarySOs = data;
    const box = $('summary-body'); if(!box) return;
    box.innerHTML = data.length ? data.map(o => `
      <div class="surface rounded-2xl p-4">
        <div class="flex justify-between gap-2"><span class="font-mono text-xs font-bold">${esc(o.invoice_no)}</span><span class="text-[11px] opacity-60">${esc(o.date_issued)}</span></div>
        <p class="font-semibold">${esc(o.customer_name)}</p>
        <p class="text-[11px] opacity-60">${esc(o.vehicle)} · ${esc(o.chassis_no)}</p>
        <div class="text-xs space-y-1 mt-2">
          ${row('Gross', `<span class="font-mono">${money(o.gross_amount)}</span>`)}
          ${row('Discount', `<span class="font-mono">${money(o.discount_amount)}</span>`)}
          ${row('<b>Net</b>', `<b class="font-mono">${money(o.net_amount)}</b>`)}
          ${o.goods_total ? row('Accessories', `<span class="font-mono">${money(o.goods_total)}</span>`) + row('<b>Total</b>', `<b class="font-mono">${money(o.grand_total)}</b>`) : ''}
          ${row('Payment', esc(o.payment_method))}
          ${row('Registration', o.reg_fee ? `${REG_LABELS[o.reg_type]} · <span class="font-mono">${money(o.reg_fee)}</span>` : 'Not included')}
          ${row('Branch commission', `<span class="font-mono">${money(o.net_amount - o.ho_amount)}</span>`)}
          ${row('<b>Pay Head Office</b>', `<b class="font-mono">${money(o.ho_amount)}</b>`)}
          ${o.reg_fee ? `<p class="text-[11px] opacity-60 text-right">= bike ${money(o.ho_amount - o.reg_fee)} + registration ${money(o.reg_fee)}</p>` : ''}
        </div>
        <div class="grid grid-cols-2 gap-2 mt-3">
          <button onclick="soForm(${o.id})" class="btn-ghost text-xs">Edit</button>
          <button onclick="openDoc('/api/documents/invoice/${o.id}')" class="btn-ghost text-xs">🧾 Invoice</button>
        </div>
      </div>`).join('') : emptyState('bag','No sales yet','Record a sale in Sell.');
  }).catch(fail('summary-body'));
}
async function soForm(id){
  const o = summarySOs.find(x=>x.id===id) || {};
  try{ await Promise.all([refreshCustomers(), refreshInventory()]); }catch(e){ return showToast(e.message, 'error'); }
  openModal(`Edit ${o.invoice_no}`, `
    <input type="hidden" id="so-bike" value="${o.inventory_id}">
    <div class="space-y-3">
      <p class="text-xs opacity-70">${esc(o.vehicle)} · ${esc(o.chassis_no)}</p>
      <div><label class="field-label">Customer</label><select id="so-cust" class="input-field">${custOptions(o.customer_id)}</select></div>
      <div class="grid grid-cols-2 gap-3">
        <div><label class="field-label">Price (LKR)</label><input id="so-price" type="number" inputmode="decimal" class="input-field" value="${esc(o.gross_amount)}" oninput="dealCalc('so')"></div>
        <div><label class="field-label">Discount (LKR)</label><input id="so-disc" type="number" inputmode="decimal" class="input-field" value="${esc(o.discount_amount||0)}" oninput="dealCalc('so')"></div>
        <div><label class="field-label">Odometer (km)</label><input id="so-odo" type="number" inputmode="numeric" class="input-field" value="${esc(o.odometer_at_delivery||0)}"></div>
        <div><label class="field-label">Payment</label><select id="so-pay" onchange="payChanged(this,'so')" class="input-field">${payOptions(o.payment_method)}</select></div>
      </div>
      ${regField('so', o.reg_type, o.reg_fee)}
      <div id="so-summary" class="surface rounded-2xl p-3 text-sm space-y-1"></div>
    </div>`,
    `<button onclick="closeModal()" class="btn-ghost px-4 text-sm">Cancel</button>
     <button id="so-submit" onclick="saveSO(${id})" class="btn-primary px-5 rounded-xl text-sm">Save</button>`);
  dealCalc('so');
}
async function saveSO(id){
  if(!$('so-cust').value) return showToast('Select a customer.', 'error');
  try{
    const data = await send(`/api/orders/${id}`, {customer_id:$('so-cust').value, price:$('so-price').value,
      discount:$('so-disc').value || 0, odometer:$('so-odo').value || 0, payment_method:$('so-pay').value, reg_type:$('so-reg').value}, 'PUT');
    showToast(data.message); closeModal(); switchSummaryTab('s');
  }catch(e){ showToast(e.message, 'error'); }
}

/* ============================================================ PHASE 2: goods */
let itemCache = [];
let receiptCache = [];
let grnLines = [];
let agOrderId = null;
let stockMode = 'bikes', goodsFilter = '', sellMode = 'bike', docsMode = 'inv';
const CATEGORIES = ['Helmet', 'Oil', 'Parts', 'Accessory', 'Other'];
const carts = {cs:[], bk:[], ag:[]};   // cs = counter sale, bk = bike-sale accessories, ag = add goods to an invoice

async function refreshItems(){ itemCache = await api('/api/items'); return itemCache; }
function itemById(id){ return itemCache.find(i => i.id == id); }
function qtyFmt(n){ return Number(n || 0).toLocaleString('en-LK', {maximumFractionDigits:2}); }
function segHtml(opts, cur, fn){
  return `<div class="seg" role="tablist">${opts.map(([k,l]) => `<button role="tab" aria-selected="${cur===k}" onclick="${fn}('${k}')" class="${cur===k?'active':''}">${l}</button>`).join('')}</div>`;
}
function setDocsMode(m){ docsMode = m; openFeature('docs'); }
function goLowStock(){ stockMode = 'goods'; goodsFilter = 'low'; openFeature('inventory'); }

/* ------------------------------------------------------------ Stock: goods */
function renderGoodsModule(){
  $('module-title').innerText = 'Goods · Helmets · Oil · Parts';
  $('stock-body').innerHTML = `
    <div class="flex gap-2 mb-3">
      <input id="goods-search" type="search" oninput="renderGoods()" placeholder="Search code, name or brand…" class="input-field flex-1"/>
      <button onclick="itemForm(0)" class="btn-primary px-4 rounded-xl text-sm shrink-0">➕ New</button>
      <button onclick="itemImportForm()" class="btn-ghost px-3 text-sm shrink-0" title="Import items from Excel">📥 Excel</button>
    </div>
    <div id="goods-chips" class="flex gap-2 overflow-x-auto pb-2 mb-3"></div>
    <div id="goods-list" class="${GRID}">${skeleton()}</div>`;
  refreshItems().then(renderGoods).catch(fail('goods-list'));
}
function setGoodsFilter(f){ goodsFilter = f; renderGoods(); }
function goodsMatch(i, f){ return !f || (f === 'low' ? i.active && i.low_stock : i.category === f); }
function renderGoods(){
  const list = $('goods-list'); if(!list) return;
  const q = ($('goods-search')?.value || '').toLowerCase().trim();
  $('goods-chips').innerHTML = ['', ...CATEGORIES, 'low'].map(f =>
    `<button onclick="setGoodsFilter('${f}')" class="chip ${goodsFilter===f?'active':''}">${f === 'low' ? '⚠️ Low stock' : (f || 'All')} · ${itemCache.filter(i => goodsMatch(i, f)).length}</button>`).join('');
  const rows = itemCache.filter(i => goodsMatch(i, goodsFilter) && (!q || `${i.code} ${i.name} ${i.brand}`.toLowerCase().includes(q)));
  if(!rows.length){ list.innerHTML = emptyState('box', itemCache.length ? 'No matching items' : 'No goods yet', 'Tap ➕ New to add a helmet, oil or part.'); return; }
  list.innerHTML = rows.map(i => `
    <div class="surface rounded-2xl p-4 ${i.active ? '' : 'opacity-60'}">
      <div class="flex justify-between items-start gap-2">
        <div class="min-w-0"><p class="font-mono text-[11px] opacity-60">${esc(i.code)}</p><p class="font-bold">${esc(i.name)}</p>
          ${i.brand ? `<p class="text-[11px] opacity-60">${esc(i.brand)}</p>` : ''}</div>
        <div class="flex flex-col items-end gap-1 shrink-0">
          <span class="status-pill pill-reserved">${esc(i.category)}</span>
          ${i.low_stock && i.active ? '<span class="status-pill pill-failed">Low stock</span>' : ''}
          ${i.active ? '' : '<span class="status-pill pill-sold">Inactive</span>'}
        </div>
      </div>
      <div class="text-xs space-y-1 mt-3">
        ${row('In stock', `<b class="font-mono ${i.low_stock ? 'text-[#dc2626]' : ''}">${qtyFmt(i.qty_on_hand)} ${esc(i.unit)}</b>`)}
        ${row('Price', `<b class="font-mono">${money(i.sales_price)}</b>`)}
        ${row('Avg cost', `<span class="font-mono">${money(i.cost_price)}</span>`)}
        ${row('Reorder at', `<span class="font-mono">${qtyFmt(i.reorder_level)}</span>`)}
      </div>
      <div class="grid grid-cols-3 gap-2 mt-3">
        <button onclick="itemForm(${i.id})" class="btn-ghost text-xs">Edit</button>
        <button onclick="adjustForm(${i.id})" class="btn-ghost text-xs">± Adjust</button>
        <button onclick="movesModal(${i.id})" class="btn-ghost text-xs">History</button>
      </div>
    </div>`).join('');
}
function itemForm(id){
  const i = id ? itemById(id) : {category:'Helmet', unit:'pcs', reorder_level:0, active:true};
  if(!i) return;
  const cats = CATEGORIES.map(c => `<option ${i.category===c?'selected':''}>${c}</option>`).join('');
  openModal(id ? 'Edit Item' : 'New Item', `
    <div class="grid grid-cols-2 gap-3">
      <div class="col-span-2"><label class="field-label">Name *</label><input id="it-name" class="input-field" value="${esc(i.name)}"></div>
      <div><label class="field-label">Code</label><input id="it-code" class="input-field" value="${esc(i.code)}" placeholder="Auto (ITM-0001)"></div>
      <div><label class="field-label">Category</label><select id="it-cat" class="input-field">${cats}</select></div>
      <div><label class="field-label">Brand</label><input id="it-brand" class="input-field" value="${esc(i.brand)}"></div>
      <div><label class="field-label">Unit</label><input id="it-unit" class="input-field" value="${esc(i.unit)}" placeholder="pcs, L, bottle"></div>
      <div><label class="field-label">Selling price (LKR)</label><input id="it-price" type="number" inputmode="decimal" class="input-field" value="${esc(i.sales_price)}"></div>
      <div><label class="field-label">Reorder level</label><input id="it-reorder" type="number" inputmode="decimal" class="input-field" value="${esc(i.reorder_level)}"></div>
      ${id ? `<label class="check-row col-span-2"><input type="checkbox" id="it-active" ${i.active ? 'checked' : ''}> Active (shown in sales)</label>
        <p class="col-span-2 text-xs opacity-70">Avg cost <b class="font-mono">${money(i.cost_price)}</b> · stock <b class="font-mono">${qtyFmt(i.qty_on_hand)} ${esc(i.unit)}</b> — cost comes from GRNs, stock from GRNs, sales and adjustments.</p>`
      : '<p class="col-span-2 text-xs opacity-70">Stock and cost are added with a Goods Purchase (GRN).</p>'}
    </div>`,
    `<button onclick="closeModal()" class="btn-ghost px-4 text-sm">Cancel</button>
     <button onclick="saveItem(${id || 0})" class="btn-primary px-5 rounded-xl text-sm">Save</button>`);
}
async function saveItem(id){
  const payload = {name:$('it-name').value.trim(), code:$('it-code').value.trim(), category:$('it-cat').value,
    brand:$('it-brand').value.trim(), unit:$('it-unit').value.trim() || 'pcs',
    sales_price:num('it-price'), reorder_level:num('it-reorder')};
  if($('it-active')) payload.active = $('it-active').checked;
  if(!payload.name) return showToast('Item name is required.', 'error');
  try{
    const data = id ? await send(`/api/items/${id}`, payload, 'PUT') : await send('/api/items', payload);
    showToast(data.message || 'Item saved.'); closeModal();
    await refreshItems(); renderGoods();
  }catch(e){ showToast(e.message, 'error'); }
}
function adjustForm(id){
  const i = itemById(id); if(!i) return;
  openModal(`Adjust stock — ${i.name}`, `
    <p class="text-xs opacity-70 mb-3">${esc(i.code)} · in stock <b class="font-mono">${qtyFmt(i.qty_on_hand)} ${esc(i.unit)}</b></p>
    <div class="space-y-3">
      <div><label class="field-label">Change (+ add / − remove) *</label>
        <div class="flex gap-2"><button onclick="$('adj-qty').value=(parseFloat($('adj-qty').value)||0)-1" class="btn-ghost w-11 shrink-0" aria-label="Minus one">−</button>
          <input id="adj-qty" type="number" inputmode="decimal" class="input-field text-center" placeholder="e.g. -2">
          <button onclick="$('adj-qty').value=(parseFloat($('adj-qty').value)||0)+1" class="btn-ghost w-11 shrink-0" aria-label="Plus one">＋</button></div></div>
      <div><label class="field-label">Reason *</label><input id="adj-reason" class="input-field" placeholder="e.g. Damaged, stock count"></div>
    </div>`,
    `<button onclick="closeModal()" class="btn-ghost px-4 text-sm">Cancel</button>
     <button onclick="saveAdjust(${id})" class="btn-primary px-5 rounded-xl text-sm">Save</button>`);
}
async function saveAdjust(id){
  const qty_delta = parseFloat($('adj-qty').value), reason = $('adj-reason').value.trim();
  if(!qty_delta) return showToast('Enter how many to add or remove.', 'error');
  if(!reason) return showToast('A reason is required.', 'error');
  try{
    showToast((await send(`/api/items/${id}/adjust`, {qty_delta, reason})).message || 'Stock adjusted.');
    closeModal(); await refreshItems(); renderGoods();
  }catch(e){ showToast(e.message, 'error'); }
}
async function movesModal(id){
  const i = itemById(id) || {};
  try{
    const moves = await api(`/api/items/${id}/moves`);
    openModal(`History — ${i.name || ''}`, moves.length ? moves.map(m => `
      <div class="py-2 border-b border-black/5 text-xs">
        <div class="flex justify-between gap-2"><span><span class="status-pill ${m.qty < 0 ? 'pill-failed' : 'pill-passed'}">${esc(m.kind)}</span> <b class="font-mono">${m.qty > 0 ? '+' : ''}${qtyFmt(m.qty)}</b></span><span class="opacity-50">${esc(m.date || m.date_created)}</span></div>
        <div class="opacity-70">${[m.ref, m.reason, m.username].filter(Boolean).map(esc).join(' · ')}${m.unit_cost ? ` · @ ${money(m.unit_cost)}` : ''}</div>
      </div>`).join('') : emptyState('box', 'No movements yet', 'GRNs, sales and adjustments show here.'),
      `<button onclick="closeModal()" class="btn-ghost px-4 text-sm">Close</button>`);
  }catch(e){ showToast(e.message, 'error'); }
}

/* --------------------------------------------- item picker + cart lines */
function pickerHtml(p){
  return `<input id="${p}-pick" type="search" oninput="renderPicker('${p}')" placeholder="🔍 Search item code or name…" class="input-field" autocomplete="off">
    <div id="${p}-pick-res" class="space-y-1 mt-1"></div>`;
}
function renderPicker(p){
  const box = $(`${p}-pick-res`); if(!box) return;
  const q = $(`${p}-pick`).value.toLowerCase().trim();
  if(!q){ box.innerHTML = ''; return; }
  const hits = itemCache.filter(i => i.active && `${i.code} ${i.name} ${i.brand}`.toLowerCase().includes(q)).slice(0, 8);
  box.innerHTML = hits.length ? hits.map(i => `
    <button onclick="pickItem('${p}', ${i.id})" class="tap surface rounded-xl w-full px-3 justify-between text-left text-sm">
      <span class="min-w-0 truncate"><span class="font-mono text-[11px] opacity-60">${esc(i.code)}</span> ${esc(i.name)}</span>
      <span class="text-[11px] font-mono shrink-0">${qtyFmt(i.qty_on_hand)} ${esc(i.unit)} · ${money(i.sales_price)}</span>
    </button>`).join('') : '<p class="text-xs opacity-60 px-1">No matching item.</p>';
}
function pickItem(p, id){
  $(`${p}-pick`).value = ''; renderPicker(p);
  p === 'grn' ? grnAdd(id) : cartAdd(p, id);
}
function cartAdd(p, id){
  const i = itemById(id); if(!i) return;
  const l = carts[p].find(x => x.item_id === id), stock = Number(i.qty_on_hand) || 0;
  if(stock <= 0 || (l && l.qty >= stock)) return showToast(`${i.name}: only ${qtyFmt(stock)} in stock.`, 'error');
  if(l) l.qty = Math.min(l.qty + 1, stock);
  else carts[p].push({item_id:id, qty:Math.min(1, stock), unit_price:i.sales_price});
  renderCart(p);
}
function lineBad(l){
  const i = itemById(l.item_id) || {}, price = parseFloat(l.unit_price) || 0;
  if(!(l.qty > 0)) return 'Enter a quantity.';
  if(l.qty > (Number(i.qty_on_hand) || 0)) return `Only ${qtyFmt(i.qty_on_hand)} in stock.`;
  if(price < 0) return 'Price cannot be negative.';
  if(price > 0 && price < (Number(i.cost_price) || 0)) return `Below cost (${money(i.cost_price)}) — use 0 for a free item.`;
  return '';
}
function cartTotal(p){ return carts[p].reduce((s, l) => s + (parseFloat(l.qty) || 0) * (parseFloat(l.unit_price) || 0), 0); }
function cartBlocked(p){ return carts[p].some(lineBad); }
function cartLines(p){ return carts[p].map(l => ({item_id:l.item_id, qty:parseFloat(l.qty) || 0, unit_price:parseFloat(l.unit_price) || 0})); }
function renderCart(p){
  const box = $(`${p}-cart`); if(!box) return;
  box.innerHTML = carts[p].map((l, n) => { const i = itemById(l.item_id) || {}; return `
    <div class="surface rounded-2xl p-3">
      <div class="flex justify-between items-start gap-2">
        <div class="min-w-0"><p class="font-semibold text-sm">${esc(i.name)}</p><p class="font-mono text-[11px] opacity-60">${esc(i.code)} · ${qtyFmt(i.qty_on_hand)} ${esc(i.unit)} in stock</p></div>
        <button onclick="cartRemove('${p}', ${n})" class="tap px-3 text-xs font-bold text-[#dc2626] shrink-0" aria-label="Remove">✕</button>
      </div>
      <div class="grid grid-cols-2 gap-2 mt-2">
        <div><label class="field-label">Qty</label><div class="flex gap-1">
          <button onclick="cartStep('${p}', ${n}, -1)" class="btn-ghost w-11 shrink-0" aria-label="Minus one">−</button>
          <input type="number" inputmode="decimal" class="input-field text-center px-1" value="${esc(l.qty)}" oninput="cartSet('${p}', ${n}, 'qty', this.value)">
          <button onclick="cartStep('${p}', ${n}, 1)" class="btn-ghost w-11 shrink-0" aria-label="Plus one">＋</button></div></div>
        <div><label class="field-label">Unit price</label><input type="number" inputmode="decimal" class="input-field" value="${esc(l.unit_price)}" oninput="cartSet('${p}', ${n}, 'unit_price', this.value)"></div>
      </div>
      <div class="flex justify-between items-center gap-2 mt-2 text-xs"><span id="${p}-w${n}"></span><b id="${p}-t${n}" class="font-mono shrink-0"></b></div>
    </div>`; }).join('');
  cartRefresh(p);
}
/* updates line totals / warnings in place so typing keeps focus */
function cartRefresh(p){
  carts[p].forEach((l, n) => {
    const bad = lineBad(l), price = parseFloat(l.unit_price) || 0;
    if(!$(`${p}-w${n}`)) return;
    $(`${p}-w${n}`).innerHTML = bad ? `<span class="below-cost">${esc(bad)}</span>` : (price === 0 ? '<span class="status-pill pill-passed">FREE</span>' : '');
    $(`${p}-t${n}`).innerText = money((parseFloat(l.qty) || 0) * price);
  });
  ({cs:csCalc, bk:() => dealCalc('sale'), ag:agCalc})[p]();
}
function cartSet(p, n, k, v){ carts[p][n][k] = k === 'qty' ? (parseFloat(v) || 0) : v; cartRefresh(p); }
function cartStep(p, n, d){
  const l = carts[p][n], stock = Number((itemById(l.item_id) || {}).qty_on_hand) || 0;
  l.qty = Math.max(1, (parseFloat(l.qty) || 0) + d);
  if(l.qty > stock){ l.qty = stock; showToast(`Only ${qtyFmt(stock)} in stock.`, 'warning'); }
  renderCart(p);
}
function cartRemove(p, n){ carts[p].splice(n, 1); renderCart(p); }

/* ------------------------------------------------------------ Counter sale */
const COUNTER_PAY = ['Cash', 'Card', 'Bank Transfer'];
function csCustOptions(){
  return '<option value="">Walk-in / type name below</option>' +
    customerCache.map(c => `<option value="${c.id}">${esc(c.name)}${c.phone ? ' · ' + esc(c.phone) : ''}</option>`).join('');
}
function renderCounter(){
  $('module-title').innerText = 'Counter Sale';
  $('sell-body').innerHTML = `
    <div class="space-y-4">
      <div><label class="field-label">Add items</label>${pickerHtml('cs')}</div>
      <div id="cs-cart" class="space-y-2"></div>
      <div><label class="field-label">Customer (optional)</label>
        <select id="cs-cust" class="input-field" onchange="$('cs-new').classList.toggle('hidden', !!this.value)">${csCustOptions()}</select>
        <div id="cs-new" class="grid grid-cols-2 gap-2 mt-2">
          <input id="cs-name" class="input-field" placeholder="Name" autocomplete="off">
          <input id="cs-phone" type="tel" inputmode="tel" class="input-field" placeholder="07X XXX XXXX" autocomplete="off"></div></div>
      <div><label class="field-label">Payment</label><select id="cs-pay" class="input-field">${COUNTER_PAY.map(m => `<option>${m}</option>`).join('')}</select></div>
      <div id="cs-summary" class="surface rounded-2xl p-4 text-sm"></div>
      <button id="cs-submit" onclick="completeCounterSale()" class="btn-primary w-full rounded-xl py-3 uppercase tracking-wider text-sm">Complete sale</button>
    </div>`;
  csCalc();
  Promise.all([refreshItems(), refreshCustomers()]).then(() => {
    if(!$('cs-cust')) return;
    $('cs-cust').innerHTML = csCustOptions(); renderCart('cs');
  }).catch(e => showToast(e.message, 'error'));
}
function csCalc(){
  const sum = $('cs-summary'); if(!sum) return;
  const n = carts.cs.length;
  sum.innerHTML = n
    ? `<div class="flex justify-between items-center"><span class="font-bold text-[#D31D24]">TOTAL · ${n} line(s)</span><span class="font-display font-bold text-lg text-[#D31D24]">${money(cartTotal('cs'))}</span></div>`
    : '<p class="opacity-50 text-center">Search and add items above.</p>';
  $('cs-submit').disabled = !n || cartBlocked('cs');
}
async function completeCounterSale(){
  const cust = $('cs-cust').value, body = {payment_method:$('cs-pay').value, lines:cartLines('cs')};
  if(cust) body.customer_id = +cust;
  else { body.customer_name = $('cs-name').value.trim(); body.customer_phone = $('cs-phone').value.trim(); }
  const btn = $('cs-submit'); btn.disabled = true;
  try{
    const data = await send('/api/counter-sales', body);
    showToast(data.message || 'Sale completed.');
    carts.cs = []; receiptCache = [];
    const url = `/api/documents/receipt/${data.id}?copy=print`;
    openModal('Sale complete', `${TICK}<p class="text-sm text-center">Receipt <b class="font-mono">${esc(data.receipt_no)}</b> issued. Print it or share it with the customer.</p>`,
      `<button onclick="openDoc('${url}')" class="btn-primary px-4 rounded-xl text-sm">🧾 Receipt</button>
       <button onclick="shareReceiptForm(${data.id})" class="btn-ghost px-4 text-sm">📤 Share</button>
       <button onclick="closeModal();openFeature('sales')" class="btn-ghost px-4 text-sm">New sale</button>`);
  }catch(e){ showToast(e.message, 'error'); btn.disabled = false; }
}

/* ------------------------------------------------------- Docs: receipts */
function renderReceipts(){
  const list = $('doc-list'); if(!list) return;
  const q = ($('doc-search')?.value || '').toLowerCase().trim();
  const lineText = r => (r.lines || []).map(l => `${qtyFmt(l.qty)}× ${l.name}`).join(', ');
  if(!receiptCache.length){ list.innerHTML = emptyState('bag', 'No counter sales yet', 'Sell goods in Sell → Counter.'); return; }
  const rows = receiptCache.filter(r => !q || `${r.receipt_no} ${r.customer_name} ${r.customer_phone} ${lineText(r)}`.toLowerCase().includes(q));
  if(!rows.length){ list.innerHTML = emptyState('search', 'No match', `Nothing matches “${q}”.`); return; }
  list.innerHTML = rows.map(r => `
    <div class="surface rounded-2xl p-4">
      <div class="flex justify-between items-start gap-2">
        <div class="min-w-0">
          <p class="font-mono text-xs font-bold text-[#D31D24]">${esc(r.receipt_no)}</p>
          <p class="font-semibold">${esc(r.customer_name || 'Walk-in customer')}</p>
          <p class="text-[11px] opacity-60">${esc(r.date_created || r.date)} · <span class="${r.voided ? 'line-through' : ''}">${money(r.total)}</span> · ${esc(r.payment_method)}</p>
          <p class="text-[11px] opacity-60">${esc(lineText(r))}</p>
          ${r.voided ? `<p class="text-[11px] text-[#D31D24] font-semibold mt-1">Void ${esc(r.voided_at)}${r.voided_by ? ' by ' + esc(r.voided_by) : ''} · ${esc(r.void_reason)}</p>` : ''}
        </div>
        ${r.voided ? '<span class="status-pill pill-failed shrink-0">VOID</span>' : r.whatsapp_sent ? '<span class="status-pill pill-passed shrink-0">✓ Shared</span>' : ''}
      </div>
      <div class="grid grid-cols-3 gap-2 mt-3">
        <button onclick="openDoc('/api/documents/receipt/${r.id}?copy=print')" class="btn-primary rounded-xl text-xs col-span-3">🧾 Receipt</button>
        ${r.voided ? `<button onclick="shareLog('/api/share/log/receipt/${r.id}')" class="btn-ghost text-xs col-span-3">Log</button>` : `
        <button onclick="shareReceiptForm(${r.id})" class="btn-ghost text-xs col-span-3" style="color:#16a34a;border-color:rgba(22,163,74,.45)">📤 Share</button>
        <button onclick="shareLog('/api/share/log/receipt/${r.id}')" class="btn-ghost text-xs">Log</button>
        <button onclick="voidReceiptForm(${r.id})" class="btn-ghost text-xs col-span-2" style="color:#D31D24;border-color:rgba(211,29,36,.45)">⛔ Void</button>`}
      </div>
    </div>`).join('');
}
function voidReceiptForm(sid){
  const r = receiptCache.find(x => x.id === sid); if(!r) return;
  openModal('Void receipt', `
    <p class="text-sm mb-2">Void <b class="font-mono">${esc(r.receipt_no)}</b> (${money(r.total)})?</p>
    <p class="text-xs opacity-70 mb-3">The items go back into stock and this sale drops out of sales and profit. The receipt stays on record marked VOID. This cannot be undone.</p>
    <label class="field-label">Reason (required)</label>
    <input id="void-reason" class="input-field" placeholder="e.g. Customer returned helmet, wrong size">`,
    `<button onclick="closeModal()" class="btn-ghost px-4 text-sm">Keep it</button>
     <button id="void-go" onclick="doVoidReceipt(${sid})" class="btn-primary px-5 rounded-xl text-sm">⛔ Void receipt</button>`);
}
async function doVoidReceipt(sid){
  const reason = $('void-reason').value.trim();
  if(!reason) return showToast('Enter a reason for voiding.', 'error');
  $('void-go').disabled = true;
  try{
    const d = await send(`/api/counter-sales/${sid}/void`, {reason});
    closeModal(); showToast(d.message);
    receiptCache = await api('/api/counter-sales'); renderReceipts();
    refreshItems().catch(()=>{});            // stock changed
  }catch(e){ $('void-go').disabled = false; showToast(e.message, 'error'); }
}

/* ------------------------------------------------- Goods: Excel import */
function itemImportForm(){
  openModal('Import goods from Excel', `
    <p class="text-xs opacity-70 mb-3">One row per item, with a header row: <b>Code, Name, Category, Unit, Brand, Cost, Sales Price, Reorder Level, Opening Qty</b>. Only Name is required. A code (or name) already in the app updates that item's details; new items get their opening stock at the Cost given. If any row has a problem, nothing is imported.</p>
    <button onclick="downloadTemplate()" class="link-btn tap text-sm mb-3">⬇️ Download template</button>
    <input id="items-xlsx" type="file" accept=".xlsx" class="input-field">
    <div id="items-import-result" class="mt-3 text-xs"></div>`,
    `<button onclick="closeModal()" class="btn-ghost px-4 text-sm">Close</button>
     <button id="items-import-go" onclick="doItemImport()" class="btn-primary px-5 rounded-xl text-sm">📥 Import</button>`);
}
async function doItemImport(){
  const f = $('items-xlsx').files[0], out = $('items-import-result');
  if(!f) return showToast('Choose an .xlsx file.', 'error');
  $('items-import-go').disabled = true; out.innerHTML = '<span class="opacity-70">Importing…</span>';
  try{
    const d = await send('/api/items/import', {rows: await readXlsxRows(f)});
    out.innerHTML = `<p class="text-[#16a34a] font-semibold">${esc(d.message)}</p>`;
    showToast('Items imported.');
    if($('goods-list')) refreshItems().then(renderGoods);
  }catch(e){
    const rows = (e.data && e.data.errors) || [];
    out.innerHTML = `<p class="text-[#D31D24] font-semibold">${esc(e.message)}</p>` +
      (rows.length ? `<ul class="list-disc pl-5 mt-1 space-y-0.5">${rows.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : '');
  }finally{ $('items-import-go').disabled = false; }
}

async function findReceipt(sid){
  if(!receiptCache.some(r => r.id === sid)) receiptCache = await api('/api/counter-sales');
  const r = receiptCache.find(r => r.id === sid);
  if(!r) throw new Error('Receipt not found.');
  return r;
}

/* --------------------------------------------- Docs: accessories on invoice */
async function accForm(oid){
  try{
    const [o] = await Promise.all([findOrder(oid), refreshItems()]);
    agOrderId = oid; carts.ag = [];
    openModal(`＋ Accessories — ${o.invoice_no}`, `
      <p class="text-xs opacity-70 mb-3">${esc(o.customer_name)} · ${esc(o.vehicle)}. Added items are paid now and print on this invoice.</p>
      <div class="space-y-2">${pickerHtml('ag')}<div id="ag-cart" class="space-y-2"></div>
        <div id="ag-summary" class="surface rounded-2xl p-3 text-sm space-y-1"></div></div>`,
      `<button onclick="closeModal()" class="btn-ghost px-4 text-sm">Cancel</button>
       <button id="ag-submit" onclick="saveAccessories(${oid})" class="btn-primary px-5 rounded-xl text-sm">Add to invoice</button>`);
    renderCart('ag');
  }catch(e){ showToast(e.message, 'error'); }
}
function agCalc(){
  const sum = $('ag-summary'); if(!sum) return;
  const o = docOrders.find(x => x.id === agOrderId) || {}, add = cartTotal('ag');
  sum.innerHTML = row('Invoice now', `<span class="font-mono">${money(o.grand_total ?? o.net_amount)}</span>`) +
    row('Adding', `<span class="font-mono">${money(add)}</span>`) +
    row('<b>New total</b>', `<b class="font-mono">${money((o.grand_total ?? o.net_amount ?? 0) + add)}</b>`);
  $('ag-submit').disabled = !carts.ag.length || cartBlocked('ag');
}
async function saveAccessories(oid){
  $('ag-submit').disabled = true;
  try{
    const data = await send(`/api/orders/${oid}/goods`, {goods:cartLines('ag')});
    showToast(data.message || 'Accessories added.'); carts.ag = [];
    openModal('Accessories added', `${TICK}<p class="text-sm text-center">The accessories now print on the invoice.</p>`,
      `<button onclick="openDoc('/api/documents/invoice/${oid}')" class="btn-primary px-4 rounded-xl text-sm">🧾 Invoice</button>
       <button onclick="closeModal()" class="btn-ghost px-4 text-sm">Done</button>`);
    docOrders = await api('/api/orders'); renderDocs();
  }catch(e){ showToast(e.message, 'error'); if($('ag-submit')) $('ag-submit').disabled = false; }
}

/* ------------------------------------------------- Goods Purchase (GRN) */
function supplierOptions(sel){
  return '<option value="">— Select supplier —</option>' +
    vendorCache.map(v => `<option value="${v.id}" ${v.id == sel ? 'selected' : ''}>${esc(v.name)}</option>`).join('');
}
function moduleGRN(content){
  content.innerHTML = `
    <div class="grid gap-6 lg:grid-cols-2">
      <div class="space-y-4">
        <div><label class="field-label">Supplier *</label>
          <div class="flex gap-2"><select id="grn-vendor" class="input-field"><option>Loading…</option></select>
            <button onclick="vendorForm(0)" class="btn-ghost px-3 shrink-0 text-sm">＋ New</button></div></div>
        <div class="grid grid-cols-2 gap-3">
          <div><label class="field-label">Supplier bill no</label><input id="grn-bill" class="input-field"></div>
          <div><label class="field-label">Payment</label><select id="grn-pay" class="input-field"><option>Cash</option><option>Credit</option></select></div>
        </div>
        <div><div class="flex justify-between items-center"><label class="field-label">Add items</label>
          <button onclick="itemForm(0)" class="link-btn tap px-2">＋ New item</button></div>${pickerHtml('grn')}</div>
        <div id="grn-lines" class="space-y-2"></div>
        <div><label class="field-label">Notes</label><input id="grn-notes" class="input-field"></div>
        <div id="grn-summary" class="surface rounded-2xl p-4 text-sm"></div>
        <button id="grn-submit" onclick="saveGRN()" class="btn-primary w-full rounded-xl py-3 uppercase tracking-wider text-sm">Save GRN</button>
      </div>
      <div><h3 class="${H3}">Past GRNs</h3><div id="grn-list" class="grid gap-3">${skeleton(2)}</div></div>
    </div>`;
  grnCalc();
  Promise.all([refreshItems(), refreshVendors()]).then(() => {
    if(!$('grn-vendor')) return;
    $('grn-vendor').innerHTML = supplierOptions(); renderGRNLines();
  }).catch(e => showToast(e.message, 'error'));
  renderGRNList();
}
function grnAdd(id){
  if(grnLines.some(l => l.item_id === id)) return showToast('That item is already on this GRN.', 'warning');
  const i = itemById(id) || {};
  grnLines.push({item_id:id, qty:1, unit_cost:i.cost_price || '', sales_price:''});
  renderGRNLines();
}
function renderGRNLines(){
  const box = $('grn-lines'); if(!box) return;
  box.innerHTML = grnLines.map((l, n) => { const i = itemById(l.item_id) || {}; return `
    <div class="surface rounded-2xl p-3">
      <div class="flex justify-between items-start gap-2">
        <div class="min-w-0"><p class="font-semibold text-sm">${esc(i.name)}</p><p class="font-mono text-[11px] opacity-60">${esc(i.code)} · ${qtyFmt(i.qty_on_hand)} ${esc(i.unit)} @ ${money(i.cost_price)} · sells ${money(i.sales_price)}</p></div>
        <button onclick="grnLines.splice(${n},1);renderGRNLines()" class="tap px-3 text-xs font-bold text-[#dc2626] shrink-0" aria-label="Remove">✕</button>
      </div>
      <div class="grid grid-cols-3 gap-2 mt-2">
        <div><label class="field-label">Qty</label><input type="number" inputmode="decimal" class="input-field px-2" value="${esc(l.qty)}" oninput="grnLines[${n}].qty=this.value;grnCalc()"></div>
        <div><label class="field-label">Unit cost</label><input type="number" inputmode="decimal" class="input-field px-2" value="${esc(l.unit_cost)}" oninput="grnLines[${n}].unit_cost=this.value;grnCalc()"></div>
        <div><label class="field-label">New price</label><input type="number" inputmode="decimal" class="input-field px-2" value="${esc(l.sales_price)}" placeholder="opt." oninput="grnLines[${n}].sales_price=this.value;grnCalc()"></div>
      </div>
      <div id="grn-w${n}" class="text-xs mt-2"></div>
    </div>`; }).join('');
  grnCalc();
}
/* mirrors backend rule 1 (weighted average cost) so a too-low new price shows before saving */
function grnLineCheck(l){
  const i = itemById(l.item_id) || {}, oq = Number(i.qty_on_hand) || 0, q = parseFloat(l.qty) || 0, c = parseFloat(l.unit_cost);
  if(!(q > 0)) return {bad:'Enter a quantity.'};
  if(!(c >= 0)) return {bad:'Enter the unit cost.'};
  const avg = oq > 0 ? (oq * (Number(i.cost_price) || 0) + q * c) / (oq + q) : c;
  const sp = l.sales_price === '' ? null : parseFloat(l.sales_price);
  if(sp !== null && sp > 0 && sp < avg) return {bad:`New price below new avg cost (${money(avg)}).`, total:q * c};
  return {avg, total:q * c};
}
function grnCalc(){
  const sum = $('grn-summary'); if(!sum) return;
  let total = 0, bad = false;
  grnLines.forEach((l, n) => {
    const r = grnLineCheck(l); total += r.total || 0; bad = bad || !!r.bad;
    const w = $(`grn-w${n}`);
    if(w) w.innerHTML = r.bad ? `<span class="below-cost">${esc(r.bad)}</span>` : `<span class="opacity-70">Line <b class="font-mono">${money(r.total)}</b> · new avg cost <span class="font-mono">${money(r.avg)}</span></span>`;
  });
  sum.innerHTML = grnLines.length
    ? `<div class="flex justify-between items-center"><span class="font-bold text-[#D31D24]">TOTAL · ${grnLines.length} line(s)</span><span class="font-display font-bold text-lg text-[#D31D24]">${money(total)}</span></div>`
    : '<p class="opacity-50 text-center">Search and add the items received.</p>';
  $('grn-submit').disabled = !grnLines.length || bad;
}
async function saveGRN(){
  const vendor_id = $('grn-vendor').value;
  if(!vendor_id) return showToast('Select the supplier.', 'error');
  const lines = grnLines.map(l => {
    const o = {item_id:l.item_id, qty:parseFloat(l.qty) || 0, unit_cost:parseFloat(l.unit_cost) || 0};
    if(l.sales_price !== '') o.sales_price = parseFloat(l.sales_price) || 0;
    return o;
  });
  $('grn-submit').disabled = true;
  try{
    const data = await send('/api/goods-purchases', {vendor_id:+vendor_id, supplier_bill_no:$('grn-bill').value.trim(),
      payment:$('grn-pay').value, notes:$('grn-notes').value.trim(), lines});
    showToast(data.message || 'GRN saved.'); grnLines = [];
    moduleGRN($('module-content'));
    openModal('📦 GRN saved', `<p class="text-sm">GRN <b class="font-mono">${esc(data.grn_no)}</b> saved and stock updated.</p>`,
      `<button onclick="openDoc('/api/documents/grn/${data.id}');closeModal()" class="btn-primary px-4 rounded-xl text-sm">🧾 Open GRN</button>`);
  }catch(e){ showToast(e.message, 'error'); grnCalc(); }
}
function renderGRNList(){
  api('/api/goods-purchases').then(list => {
    const box = $('grn-list'); if(!box) return;
    box.innerHTML = list.length ? list.map(p => `
      <details class="surface rounded-2xl p-4">
        <summary class="cursor-pointer list-none">
          <div class="flex justify-between gap-2"><span class="font-mono text-xs font-bold">${esc(p.grn_no)}</span><span class="text-[11px] opacity-60">${esc(p.date_created || p.date)}</span></div>
          <p class="font-semibold">${esc(p.vendor)}</p>
          <p class="text-xs opacity-70">${(p.lines || []).length} line(s) · <b class="font-mono">${money(p.total)}</b> · ${esc(p.payment)}${p.supplier_bill_no ? ' · bill ' + esc(p.supplier_bill_no) : ''}</p>
        </summary>
        <div class="mt-3 text-xs space-y-1">${(p.lines || []).map(l => `<div class="flex justify-between gap-2"><span>${esc(l.name)} · ${qtyFmt(l.qty)} @ ${money(l.unit_cost)}</span><span class="font-mono">${money(l.line_total)}</span></div>`).join('')}</div>
        <button onclick="openDoc('/api/documents/grn/${p.id}')" class="btn-ghost w-full mt-3 text-xs">🧾 GRN PDF</button>
      </details>`).join('') : emptyState('box', 'No GRNs yet', 'Goods received from suppliers are listed here.');
  }).catch(fail('grn-list'));
}

/* -------------------------------------------------------------- Suppliers */
function moduleSuppliers(content){
  content.innerHTML = `
    <div class="flex gap-2 mb-4">
      <input id="sup-search" type="search" oninput="renderSuppliers()" placeholder="Search supplier, contact or phone…" class="input-field flex-1">
      <button onclick="vendorForm(0)" class="btn-primary px-4 rounded-xl text-sm shrink-0">➕ Add</button>
    </div>
    <div id="sup-list" class="${GRID}">${skeleton()}</div>`;
  refreshVendors().then(renderSuppliers).catch(fail('sup-list'));
}
function renderSuppliers(){
  const list = $('sup-list'); if(!list) return;
  const q = ($('sup-search')?.value || '').toLowerCase().trim();
  const rows = vendorCache.filter(v => !q || `${v.name} ${v.contact_person} ${v.phone}`.toLowerCase().includes(q));
  if(!rows.length){ list.innerHTML = emptyState('truck', vendorCache.length ? 'No match' : 'No suppliers yet', 'Add the shops and distributors you buy goods from.'); return; }
  list.innerHTML = rows.map(v => `
    <div class="surface rounded-2xl p-4">
      <p class="font-semibold">${esc(v.name)}</p>
      <div class="text-xs space-y-1 mt-2">
        ${row('Contact', esc(v.contact_person) || '—')}
        ${row('Phone', `<span class="font-mono">${esc(v.phone) || '—'}</span>`)}
        ${v.address ? `<p class="opacity-60">${esc(v.address)}</p>` : ''}
      </div>
      <div class="grid grid-cols-2 gap-2 mt-3">
        <button onclick="vendorForm(${v.id})" class="btn-ghost text-xs">Edit</button>
        <button onclick="deleteVendor(${v.id})" class="btn-ghost text-xs" style="color:#dc2626">Delete</button>
      </div>
    </div>`).join('');
}
function vendorForm(id){
  const v = id ? vendorCache.find(x => x.id === id) : {};
  if(!v) return;
  openModal(id ? 'Edit Supplier' : 'New Supplier', `
    <div class="grid grid-cols-2 gap-3">
      <div class="col-span-2"><label class="field-label">Name *</label><input id="v-name" class="input-field" value="${esc(v.name)}"></div>
      <div><label class="field-label">Contact person</label><input id="v-contact" class="input-field" value="${esc(v.contact_person)}"></div>
      <div><label class="field-label">Phone</label><input id="v-phone" type="tel" inputmode="tel" class="input-field" value="${esc(v.phone)}"></div>
      <div class="col-span-2"><label class="field-label">Address</label><input id="v-address" class="input-field" value="${esc(v.address)}"></div>
    </div>`,
    `<button onclick="closeModal()" class="btn-ghost px-4 text-sm">Cancel</button>
     <button onclick="saveVendor(${id || 0})" class="btn-primary px-5 rounded-xl text-sm">Save</button>`);
}
async function saveVendor(id){
  const payload = {name:$('v-name').value.trim(), contact_person:$('v-contact').value.trim(), phone:$('v-phone').value.trim(), address:$('v-address').value.trim()};
  if(!payload.name) return showToast('Supplier name is required.', 'error');
  try{
    const data = id ? await send(`/api/vendors/${id}`, payload, 'PUT') : await send('/api/vendors', payload);
    showToast(data.message); closeModal();
    await refreshVendors(); renderSuppliers();
    if($('grn-vendor')) $('grn-vendor').innerHTML = supplierOptions(data.id || $('grn-vendor').value);  // opened from GRN
  }catch(e){ showToast(e.message, 'error'); }
}
async function deleteVendor(id){
  const v = vendorCache.find(x => x.id === id) || {};
  if(!confirm(`Delete supplier "${v.name}"? This cannot be undone.`)) return;
  try{
    showToast((await send(`/api/vendors/${id}`, null, 'DELETE')).message);
    await refreshVendors(); renderSuppliers();
  }catch(e){ showToast(e.message, 'error'); }  // backend explains when the supplier is linked to stock / GRNs
}

/* ============================================================ PHASE 3: money */
const VOUCHER_METHODS = ['Cash', 'Bank Transfer', 'Cheque', 'Card'];
const PRESETS = [['month','This month'],['last','Last month'],['year','This year'],['all','All time']];
function ymd(d){ return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function presetRange(p){
  const n = new Date(), y = n.getFullYear(), m = n.getMonth();
  if(p === 'last') return [ymd(new Date(y, m-1, 1)), ymd(new Date(y, m, 0))];
  if(p === 'year') return [ymd(new Date(y, 0, 1)), ymd(n)];
  if(p === 'all')  return ['2000-01-01', ymd(n)];
  return [ymd(new Date(y, m, 1)), ymd(n)];
}
/* presets + custom from/to; fn(preset) is called with 'custom' when a date is edited */
function rangeHtml(preset, r, fn){
  return `<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">${PRESETS.map(([k,l]) => `<button onclick="${fn}('${k}')" class="chip ${preset===k?'active':''}">${l}</button>`).join('')}</div>
    <div class="grid grid-cols-2 gap-2 mb-4">
      <div class="min-w-0"><label class="field-label">From</label><input id="rg-from" type="date" class="input-field" value="${r[0]}" onchange="${fn}('custom')"></div>
      <div class="min-w-0"><label class="field-label">To</label><input id="rg-to" type="date" class="input-field" value="${r[1]}" onchange="${fn}('custom')"></div>
    </div>`;
}
function pickRange(p){
  if(p !== 'custom') return presetRange(p);
  const f = $('rg-from').value, t = $('rg-to').value;
  if(!f || !t){ showToast('Pick both dates.', 'error'); return null; }
  return [f, t];
}
function rangeQs(r){ return `from=${r[0]}&to=${r[1]}`; }
function profitHtml(n){ return `<b class="font-mono ${Number(n) < 0 ? 'below-cost' : 'text-green-600'}">${money(n)}</b>`; }
/* after an await the tap no longer counts as a gesture, so offer a button that opens the PDF */
function openDocAfter(url, title, msg, label){
  openModal(title, `${TICK}<p class="text-sm text-center">${msg}</p>`,
    `<button onclick="openDoc('${url}');closeModal()" class="btn-primary px-4 rounded-xl text-sm">${label}</button>`);
}

/* --------------------------------------------------------------- Payables */
let payPreset = 'month', payRange = presetRange('month'), ledgerCtx = null;
function modulePayables(content){
  content.innerHTML = `<div id="pay-list" class="${GRID}">${skeleton()}</div>`;
  api('/api/payables').then(list => {
    const box = $('pay-list'); if(!box) return;
    box.innerHTML = list.length ? list.map(v => `
      <div class="surface rounded-2xl p-4 cursor-pointer" onclick="openLedger(${v.vendor_id})" role="button">
        <div class="flex justify-between items-start gap-2">
          <p class="font-semibold min-w-0 break-words">${esc(v.name)}</p>
          ${v.is_ho ? '<span class="status-pill pill-reserved shrink-0">Head Office</span>' : ''}
        </div>
        <div class="text-xs space-y-1 mt-2">
          ${row('Owed', `<span class="font-mono">${money(v.total_debit)}</span>`)}
          ${row('Paid', `<span class="font-mono">${money(v.total_credit)}</span>`)}
          ${row('<b>Balance</b>', `<b class="font-mono ${v.balance > 0 ? 'below-cost' : ''}">${money(v.balance)}</b>`)}
        </div>
      </div>`).join('') : emptyState('card', 'Nothing owed', 'Sold bikes and Credit GRNs show up here.');
  }).catch(fail('pay-list'));
}
async function goHOLedger(){
  try{
    const ho = (await refreshVendors()).find(v => v.is_ho);
    ho ? openLedger(ho.id) : openFeature('payables');
  }catch(e){ showToast(e.message, 'error'); }
}
function openLedger(vid){
  openFeature('payables');
  $('module-title').innerText = 'Ledger';
  ledgerCtx = {vid};
  renderLedger();
}
function setPayRange(p){ const r = pickRange(p); if(!r) return; payPreset = p; payRange = r; renderLedger(); }
function renderLedger(){
  const vid = ledgerCtx.vid;
  $('module-content').innerHTML = `
    <button onclick="openFeature('payables')" class="link-btn tap px-1 mb-2">← All payables</button>
    <div id="ldg-head" class="mb-3"></div>
    ${rangeHtml(payPreset, payRange, 'setPayRange')}
    <div class="grid grid-cols-2 gap-2 mb-4">
      <button onclick="payForm()" class="btn-primary rounded-xl text-sm">💸 Pay</button>
      <button onclick="openDoc('/api/documents/statement/${vid}?${rangeQs(payRange)}')" class="btn-ghost text-sm">🧾 Statement PDF</button>
    </div>
    <div class="grid gap-5 lg:grid-cols-2">
      <div><h3 class="${H3}">Entries</h3><div id="ldg-body">${skeleton(2)}</div></div>
      <div><h3 class="${H3}">Payments</h3><div id="ldg-pays" class="grid gap-2">${skeleton(1)}</div></div>
    </div>`;
  Promise.all([api(`/api/payables/${vid}?${rangeQs(payRange)}`), api('/api/payables')]).then(([d, list]) => {
    if(!$('ldg-body') || ledgerCtx.vid !== vid) return;
    const v = d.vendor || {}, cur = (list.find(x => x.vendor_id == vid) || {}).balance || 0;
    Object.assign(ledgerCtx, {name:v.name, balance:cur});
    $('ldg-head').innerHTML = `
      <div class="flex justify-between items-start gap-2"><p class="font-display text-lg font-bold break-words min-w-0">${esc(v.name)}</p>
        ${v.is_ho ? '<span class="status-pill pill-reserved shrink-0">Head Office</span>' : ''}</div>
      <p class="text-xs opacity-70">Balance now <b class="font-mono ${cur > 0 ? 'below-cost' : ''}">${money(cur)}</b></p>`;
    const entries = (d.entries || []).map(e => `
      <div class="py-2 border-b border-black/5 text-xs">
        <div class="flex justify-between gap-2"><span class="font-mono font-bold break-all">${esc(e.ref)}</span><span class="opacity-60 shrink-0">${esc(e.date)}</span></div>
        <div class="opacity-70 break-words">${esc(e.description)}</div>
        <div class="flex justify-between gap-2 mt-0.5">
          ${e.debit ? `<span class="font-mono">Owed + ${money(e.debit)}</span>` : `<span class="font-mono text-green-600">Paid − ${money(e.credit)}</span>`}
          <span class="font-mono">Bal <b>${money(e.balance)}</b></span>
        </div>
      </div>`).join('') || '<p class="text-xs opacity-50 py-2">No entries in this period.</p>';
    $('ldg-body').innerHTML = `
      <div class="surface rounded-2xl p-4">
        <div class="text-xs pb-2 border-b border-black/10">${row('Opening balance', `<b class="font-mono">${money(d.opening_balance)}</b>`)}</div>
        ${entries}
        <div class="text-xs pt-2 space-y-1">
          ${row('Owed in period', `<span class="font-mono">${money(d.total_debit)}</span>`)}
          ${row('Paid in period', `<span class="font-mono">${money(d.total_credit)}</span>`)}
          ${row('<b>Closing balance</b>', `<b class="font-mono ${d.closing_balance > 0 ? 'below-cost' : ''}">${money(d.closing_balance)}</b>`)}
        </div>
      </div>`;
  }).catch(fail('ldg-body'));
  api(`/api/supplier-payments?vendor_id=${vid}`).then(pays => {
    const box = $('ldg-pays'); if(!box || ledgerCtx.vid !== vid) return;
    box.innerHTML = pays.length ? pays.map(p => `
      <div class="surface rounded-2xl p-3 flex justify-between items-center gap-2">
        <div class="min-w-0 text-xs">
          <p class="font-mono font-bold">${esc(p.payment_no)}</p>
          <p class="opacity-60">${esc(p.date_created || p.date)} · ${esc(p.method)}${p.reference ? ' · ' + esc(p.reference) : ''}</p>
          <p class="font-mono font-bold text-sm">${money(p.amount)}</p>
        </div>
        <button onclick="openDoc('/api/documents/payment/${p.id}')" class="btn-ghost px-3 text-xs shrink-0">🧾 Voucher</button>
      </div>`).join('') : '<p class="text-xs opacity-50">No payments yet.</p>';
  }).catch(fail('ldg-pays'));
}
function payForm(){
  const c = ledgerCtx; if(!c || c.name === undefined) return;
  openModal(`Pay — ${c.name}`, `
    <p class="text-xs opacity-70 mb-3">Balance owed <b class="font-mono">${money(c.balance)}</b></p>
    <div class="grid grid-cols-2 gap-3">
      <div class="col-span-2"><label class="field-label">Amount (LKR) *</label><input id="pm-amount" type="number" inputmode="decimal" class="input-field" value="${c.balance > 0 ? esc(c.balance) : ''}"></div>
      <div><label class="field-label">Method</label><select id="pm-method" class="input-field">${VOUCHER_METHODS.map(m => `<option>${m}</option>`).join('')}</select></div>
      <div><label class="field-label">Reference</label><input id="pm-ref" class="input-field" placeholder="Cheque / slip no"></div>
      <div class="col-span-2"><label class="field-label">Notes</label><input id="pm-notes" class="input-field"></div>
    </div>`,
    `<button onclick="closeModal()" class="btn-ghost px-4 text-sm">Cancel</button>
     <button id="pm-submit" onclick="savePayment()" class="btn-primary px-5 rounded-xl text-sm">Save payment</button>`);
}
async function savePayment(){
  const amount = parseFloat($('pm-amount').value);
  if(!(amount > 0)) return showToast('Enter the amount paid.', 'error');
  const btn = $('pm-submit'); btn.disabled = true;
  try{
    const d = await send(`/api/payables/${ledgerCtx.vid}/payments`, {amount, method:$('pm-method').value,
      reference:$('pm-ref').value.trim(), notes:$('pm-notes').value.trim()});
    showToast(d.message || 'Payment saved.'); closeModal();
    openDocAfter(`/api/documents/payment/${d.id}`, '💸 Payment saved',
      `Payment <b class="font-mono">${esc(d.payment_no)}</b> saved. Balance now <b class="font-mono">${money(d.balance)}</b>.`, '🧾 Open Voucher');
    renderLedger();
  }catch(e){ showToast(e.message, 'error'); btn.disabled = false; }  // e.g. "Payment exceeds the amount owed"
}

/* ---------------------------------------------------------------- Reports */
let repPreset = 'month', repRange = presetRange('month');
function setRepRange(p){ const r = pickRange(p); if(!r) return; repPreset = p; repRange = r; openFeature('reports'); }
function moduleReports(content){
  content.innerHTML = rangeHtml(repPreset, repRange, 'setRepRange') +
    `<button onclick="openDoc('/api/documents/profit?${rangeQs(repRange)}')" class="btn-ghost w-full mb-4 text-sm">🧾 Report PDF</button>
     <div id="rep-body">${skeleton(2)}</div>`;
  api(`/api/reports/profit?${rangeQs(repRange)}`).then(r => {
    const box = $('rep-body'); if(!box) return;
    const b = r.bikes || {}, g = r.goods || {};
    const card = (t, rev, cost, p, extra='') => `
      <div class="surface rounded-2xl p-4">
        <p class="text-[10px] uppercase tracking-wide opacity-50 font-semibold">${t}${extra}</p>
        <p class="font-display text-lg font-bold">${profitHtml(p)}</p>
        <div class="text-xs space-y-1 mt-2">${row('Revenue', `<span class="font-mono">${money(rev)}</span>`)}${row('Cost', `<span class="font-mono">${money(cost)}</span>`)}</div>
      </div>`;
    const bikes = (b.rows || []).map(x => `
      <div class="surface rounded-2xl p-4">
        <div class="flex justify-between gap-2"><span class="font-mono text-xs font-bold">${esc(x.invoice_no)}</span><span class="text-[11px] opacity-60">${esc(x.date)}</span></div>
        <p class="font-semibold break-words">${esc(x.vehicle)}</p>
        <p class="text-[11px] opacity-60 break-all">${esc(x.chassis_no)} · ${esc(x.customer)}</p>
        <div class="text-xs space-y-1 mt-2">
          ${row('Revenue', `<span class="font-mono">${money(x.revenue)}</span>`)}${row('Cost', `<span class="font-mono">${money(x.cost)}</span>`)}${row('Profit', profitHtml(x.profit))}
        </div>
      </div>`).join('') || emptyState('bike', 'No bike sales', 'No invoices in this period.');
    const cats = (g.by_category || []).map(x => `
      <div class="surface rounded-2xl p-4">
        <div class="flex justify-between gap-2"><span class="font-semibold">${esc(x.category)}</span><span class="text-xs opacity-60">qty ${qtyFmt(x.qty)}</span></div>
        <div class="text-xs space-y-1 mt-2">
          ${row('Revenue', `<span class="font-mono">${money(x.revenue)}</span>`)}${row('Cost', `<span class="font-mono">${money(x.cost)}</span>`)}${row('Profit', profitHtml(x.profit))}
        </div>
      </div>`).join('') || emptyState('box', 'No goods sold', 'No goods sales in this period.');
    box.innerHTML = `
      <div class="grid gap-3 md:grid-cols-3 mb-6">
        ${card('Bike profit', b.revenue, b.cost, b.profit, ` · ${b.count || 0} bike(s)`)}
        ${card('Goods profit', g.revenue, g.cost, g.profit)}
        ${card('Total profit', r.total_revenue, r.total_cost, r.total_profit)}
      </div>
      <h3 class="${H3}">Bike sales</h3><div class="${GRID} mb-6">${bikes}</div>
      <h3 class="${H3}">Goods by category</h3><div class="${GRID}">${cats}</div>`;
  }).catch(fail('rep-body'));
}

/* ---------------------------------------------------------------- Leasing */
function moduleLeasing(content){
  content.innerHTML = `
    <div class="surface rounded-2xl p-4 mb-4 text-xs flex items-start gap-2">
      <span class="text-lg">🏦</span>
      <p class="opacity-70">A one-off <b>proforma leasing invoice</b> a customer takes to a leasing company before buying. It is <b>not a sale</b> and is not stored — make a fresh copy each time.</p>
    </div>
    <div class="grid gap-6 lg:grid-cols-2 max-w-4xl">
      <div class="space-y-3">
        <div><label class="field-label">Vehicle</label><select id="ls-bike-id" onchange="updateLeasePreview()" class="input-field"><option>Loading…</option></select></div>
        <div class="grid grid-cols-2 gap-3">
          <div><label class="field-label">Applicant Name</label><input id="ls-applicant" class="input-field" placeholder="Customer applying"></div>
          <div><label class="field-label">Leasing Company *</label><input id="ls-company" class="input-field" placeholder="e.g. LB Finance"></div>
          <div><label class="field-label">Down Payment (LKR)</label><input id="ls-down" type="number" inputmode="decimal" value="0" class="input-field" oninput="updateLeasePreview()"></div>
          <div><label class="field-label">Lease Term (months)</label><input id="ls-term" type="number" inputmode="numeric" class="input-field" placeholder="e.g. 48"></div>
        </div>
        <div><label class="field-label">Notes (optional)</label><input id="ls-notes" class="input-field" placeholder="Any remark for the leasing company"></div>
      </div>
      <div>
        <div id="ls-terminal" class="surface rounded-2xl p-4 text-sm space-y-1.5"></div>
        <button onclick="generateLeasing()" class="btn-primary w-full rounded-xl py-3 uppercase tracking-wider text-sm mt-3">Generate Leasing Invoice</button>
      </div>
    </div>`;
  refreshInventory().then(()=>{
    if(!$('ls-bike-id')) return;
    $('ls-bike-id').innerHTML = bikeOptions();
    updateLeasePreview();
  }).catch(e => showToast(e.message, 'error'));
}
function updateLeasePreview(){
  const term = $('ls-terminal'); if(!term) return;
  const b = bikeById($('ls-bike-id').value);
  if(!b){ term.innerHTML = '<p class="opacity-50 text-center">Select a vehicle.</p>'; return; }
  const price = Number(b.sales_price) || 0, down = num('ls-down'), finance = Math.max(price - down, 0);
  term.innerHTML = `<p class="font-bold">${esc(b.brand)} ${esc(b.model)}</p><p class="text-[11px] opacity-60 font-mono pb-1">${esc(b.chassis_no)}</p>` +
    row('Vehicle price', `<span class="font-mono">${money(price)}</span>`) +
    row('Down payment', `<span class="font-mono text-green-600">- ${money(down)}</span>`) +
    `<div class="flex justify-between items-center pt-2 border-t border-black/10"><span class="font-bold" style="color:#2563eb">AMOUNT TO FINANCE</span><span class="font-display font-bold text-lg" style="color:#2563eb">${money(finance)}</span></div>`;
}
function generateLeasing(){
  const bike = $('ls-bike-id').value, company = $('ls-company').value.trim();
  if(!bike) return showToast('Select a vehicle.', 'error');
  if(!company) return showToast('Enter the leasing company name.', 'error');
  const p = new URLSearchParams({inventory_id:bike, leasing_company:company, applicant:$('ls-applicant').value.trim(),
    down_payment:$('ls-down').value || 0, term_months:$('ls-term').value || '', notes:$('ls-notes').value.trim()});
  openDoc('/api/documents/leasing?' + p.toString());
}

/* --------------------------------------------------------------- Settings */
const SETTING_FIELDS = [['branch_name','Branch name'],['branch_margin_pct','Branch margin (%) on new Head Office bikes'],
  ['reg_fee_cash','Registration fee, cash deal (LKR)'],['reg_fee_leasing','Registration fee, leasing (LKR)'],['legal_name','Authorised by (legal name)'],
  ['branch_address','Branch address'],['branch_phone','Branch phone'],['ho_address','Head Office address']];

function moduleSettings(content){
  const card = 'surface rounded-2xl p-4';
  content.innerHTML = `
    <div class="grid gap-5 lg:grid-cols-2">
      <div class="${card}">
        <h3 class="${H3}">🏪 Branch details</h3>
        <div id="set-form" class="space-y-3">${skeleton(2)}</div>
        <button onclick="saveSettings()" class="btn-primary w-full rounded-xl mt-4 text-sm">Save details</button>
      </div>
      <div class="space-y-5">
        <div class="${card}"><h3 class="${H3}">🔒 PIN lock</h3><div id="pin-box"></div></div>
        <div id="sync-card"></div>
      </div>
    </div>`;
  api('/api/settings').then(s => {
    if(!$('set-form')) return;
    $('set-form').innerHTML = SETTING_FIELDS.map(([k,l]) => `<div><label class="field-label">${l}</label><input id="set-${k}" class="input-field" value="${esc(s[k])}"></div>`).join('') +
      `<div><label class="field-label">Share message — {vehicle} = brand + model</label><textarea id="set-wa_message" rows="4" class="input-field">${esc(s.wa_message)}</textarea></div>
       <div><label class="field-label">Share message — counter receipts</label><textarea id="set-wa_receipt_message" rows="3" class="input-field">${esc(s.wa_receipt_message)}</textarea></div>`;
  }).catch(fail('set-form'));
  renderPinBox();
  const sc = $('sync-card');
  try{
    if(window.Sync && typeof Sync.renderCard === 'function') Sync.renderCard(sc);
    else sc.innerHTML = `<div class="${card} text-xs opacity-60">Backups &amp; Sync is not available.</div>`;
  }catch(e){ sc.innerHTML = `<div class="${card} text-xs below-cost">Backups &amp; Sync failed to load: ${esc(e.message)}</div>`; }
}
async function saveSettings(){
  const payload = {};
  [...SETTING_FIELDS.map(f => f[0]), 'wa_message', 'wa_receipt_message'].forEach(k => { const el = $('set-' + k); if(el) payload[k] = el.value.trim(); });
  try{ showToast((await send('/api/settings', payload, 'PUT')).message); }catch(e){ showToast(e.message, 'error'); }
}

/* ---------------------------------------------------------------- PIN lock
   Optional 4–6 digit PIN, kept as its SHA-256 hash in settings.pin_hash (written via Store.tx). */
const PIN_RE = /^\d{4,6}$/;
const RELOCK_MS = 5 * 60e3;
let hiddenAt = 0;
function pinHash(){ return ((window.Store && Store.state && Store.state.settings) || {}).pin_hash || ''; }
async function sha256(s){
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s)));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
function pinInput(id, ph){ return `<input id="${id}" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" placeholder="${ph}" class="input-field">`; }
function renderPinBox(){
  const box = $('pin-box'); if(!box) return;
  const has = !!pinHash();
  box.innerHTML = `
    <p class="text-[11px] opacity-60 mb-3">${has ? 'The app asks for the PIN when it opens and after 5 minutes in the background.' : 'Optional: lock the app with a 4–6 digit PIN.'}</p>
    <div class="space-y-3">${has ? pinInput('pin-cur', 'Current PIN') : ''}${pinInput('pin-new', has ? 'New PIN (4–6 digits)' : 'PIN (4–6 digits)')}${pinInput('pin-rep', 'Repeat PIN')}</div>
    <div class="grid ${has ? 'grid-cols-2' : ''} gap-2 mt-3">
      <button onclick="savePin()" class="btn-ghost text-sm">${has ? 'Change PIN' : 'Set PIN'}</button>
      ${has ? '<button onclick="removePin()" class="btn-ghost text-sm" style="color:#dc2626">Remove PIN</button>' : ''}
    </div>`;
}
async function currentPinOk(){
  if(!pinHash() || await sha256($('pin-cur').value) === pinHash()) return true;
  showToast('Current PIN is wrong.', 'error'); return false;
}
async function setPinHash(h){ await Store.tx(d => { d.settings.pin_hash = h; }); updateBadges(); renderPinBox(); }
async function savePin(){
  const p = $('pin-new').value, r = $('pin-rep').value;
  if(!PIN_RE.test(p)) return showToast('PIN must be 4–6 digits.', 'error');
  if(p !== r) return showToast('The two PINs do not match.', 'error');
  try{ if(!(await currentPinOk())) return; await setPinHash(await sha256(p)); showToast('PIN saved.'); }
  catch(e){ showToast(e.message, 'error'); }
}
async function removePin(){
  try{
    if(!(await currentPinOk())) return;
    if(!confirm('Remove the PIN? Anyone holding this phone can then open the app.')) return;
    await setPinHash(''); showToast('PIN removed.');
  }catch(e){ showToast(e.message, 'error'); }
}
function showLock(){
  if(!pinHash() || $('lock-screen')) return;
  const el = document.createElement('div');
  el.id = 'lock-screen';
  el.className = 'fixed inset-0 flex flex-col items-center justify-center p-6 text-center';
  el.innerHTML = `
    <img src="./img/logo-day.png" alt="Prestige Bikes" class="logo-day h-10 w-auto mb-6"><img src="./img/logo.png" alt="Prestige Bikes" class="logo-night h-10 w-auto mb-6">
    <p class="font-display text-xl font-bold mb-1">Enter PIN</p>
    <p class="text-xs opacity-60 mb-5">Prestige Bikes — Ehaliyagoda Branch</p>
    <form onsubmit="event.preventDefault();tryUnlock(false)" class="w-full max-w-xs space-y-3">
      <input id="lock-pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" aria-label="PIN"
        class="input-field text-center text-2xl tracking-[.4em]" oninput="if(this.value.length>=4)tryUnlock(true)">
      <button class="btn-primary w-full rounded-xl text-sm">Unlock</button>
    </form>
    <p id="lock-err" class="text-xs below-cost mt-3 min-h-[1rem]"></p>
    <button onclick="forgotPin()" class="link-btn tap mt-2">Forgot PIN?</button>
    <p id="lock-help" class="text-xs opacity-70 max-w-xs mt-2"></p>`;
  document.body.appendChild(el);
  setTimeout(() => $('lock-pin') && $('lock-pin').focus(), 50);
}
async function tryUnlock(auto){
  const el = $('lock-pin'); if(!el) return;
  if(await sha256(el.value) === pinHash()){ $('lock-screen').remove(); return; }
  if(!auto || el.value.length >= 6){ buzz([30, 60, 30]); $('lock-err').innerText = 'Wrong PIN.'; el.value = ''; }
}
function forgotPin(){
  $('lock-help').innerText = 'The PIN cannot be recovered. Clear this site\'s data in the browser settings (this erases the data on this phone), ' +
    'then open the app again and restore your latest backup file, or set up GitHub again in Settings → Backups & Sync and tap Sync.';
}

/* ------------------------------------------------- header badges + resume */
let badgeKey = '';
let syncBusy = 0, syncedFlash = 0;
function updateBadges(){
  const box = $('net-badges'); if(!box) return;
  const m = (window.Store && Store.state && Store.state.meta) || {};
  const off = !navigator.onLine, uns = (m.rev || 0) > (m.synced_rev || 0), old = !!(window.Sync && Sync.status && Sync.status().remote_newer), key = `${off}${uns}${old}${syncBusy}${syncedFlash}`;
  if(key === badgeKey) return;
  badgeKey = key;
  box.innerHTML = (off ? '<span class="status-pill pill-sold">Offline</span>' : '') +
    (syncBusy ? `<span class="status-pill pill-reserved badge-in">${icon('refresh','spin')}Syncing</span>`
    : syncedFlash ? `<span class="status-pill pill-passed badge-in">✓ Synced</span>`
    : old ? `<button onclick="pullSync()" class="status-pill pill-failed badge-in" title="Another phone saved newer data: tap to sync">${icon('refresh','w-3 h-3')} Old data</button>`
    : uns ? `<button onclick="pullSync()" class="status-pill pill-pending badge-in" title="Changes not on GitHub yet: tap to sync"><span class="pulse-dot">●</span> Sync</button>`
    : (window.Sync && Sync.status && Sync.status().configured && !off) ? `<button onclick="pullSync()" class="status-pill pill-passed badge-in" title="Sync with GitHub">${icon('refresh','w-3 h-3')} Sync</button>` : '');
}
function setSyncBusy(on, ok){
  syncBusy = Math.max(0, syncBusy + (on ? 1 : -1));
  const m = (window.Store && Store.state && Store.state.meta) || {};
  if(!syncBusy && ok && (m.rev || 0) <= (m.synced_rev || 0)){ syncedFlash = 1; setTimeout(() => { syncedFlash = 0; updateBadges(); }, 2500); }
  updateBadges();
}
window.addEventListener('ehl:sync-busy', e => setSyncBusy(e.detail === true, e.detail === 'done'));   // sync.js sends true, then 'done' or false

/* Pull down on the Home page to run a GitHub sync */
/* One Sync (header button, pull-down on Home, Settings card): sync.js shows the result and the spinner */
async function pullSync(){
  if(!(window.Sync && Sync.syncNow)) return;
  await Sync.syncNow();
  if(currentModule === 'dashboard') loadStats();
}
let ptr = null, pull = null;
document.addEventListener('touchstart', e => {
  if(currentModule !== 'dashboard' || window.scrollY > 0 || syncBusy || $('lock-screen')) return;
  if($('modal-root').firstElementChild || $('sheet-root').firstElementChild) return;
  if(!ptr){
    ptr = document.createElement('div'); ptr.id = 'ptr'; ptr.setAttribute('aria-hidden','true'); ptr.innerHTML = icon('refresh');
    document.body.appendChild(ptr);
  }
  pull = {y0: e.touches[0].clientY, d: 0};
}, {passive:true});
document.addEventListener('touchmove', e => {
  if(!pull) return;
  pull.d = Math.min(Math.max(0, e.touches[0].clientY - pull.y0) * 0.5, 90);
  if(pull.d > 0){
    ptr.classList.remove('ptr-back');
    ptr.style.transform = `translateY(${pull.d - 56}px) rotate(${pull.d * 4}deg)`;
    ptr.style.opacity = Math.min(pull.d / 60, 1);
  }
}, {passive:true});
function endPull(){
  if(!pull) return;
  const d = pull.d; pull = null;
  ptr.classList.add('ptr-back');
  if(d >= 60){
    buzz(15); ptr.classList.add('ptr-busy');
    ptr.style.transform = 'translateY(24px)'; ptr.style.opacity = 1;
    pullSync().finally(() => { ptr.classList.remove('ptr-busy'); ptr.style.transform = ''; ptr.style.opacity = ''; });
  } else { ptr.style.transform = ''; ptr.style.opacity = ''; }
}
document.addEventListener('touchend', endPull, {passive:true});
document.addEventListener('touchcancel', endPull, {passive:true});
/* On open, on return and when back online: get newer data first, then the daily backup.
   Data is only swapped on the Home page with nothing open, so a half-filled form is never lost. */
let checking = false;
async function runAutoDaily(){
  if(checking || !window.Sync) return;
  checking = true;
  try{
    const s = Sync.status();
    if(s.configured && s.online){
      const r = await Sync.checkRemote(() => currentModule === 'dashboard' && !$('modal-root').firstElementChild && !$('sheet-root').firstElementChild);
      if(r.updated) showToast('Updated with newer data from another phone.');
      else if(r.remote_newer && !s.remote_newer) showToast('This phone has old data. Tap "Old data" at the top before you sell.', 'warning');
    }
  }catch(e){ /* offline or GitHub down: shown in Settings, checked again next time */ }
  try{ await Sync.autoDaily(); }catch(e){}
  checking = false;
  updateBadges();
}
document.addEventListener('visibilitychange', () => {
  if(document.hidden){ hiddenAt = Date.now(); return; }
  if(hiddenAt && Date.now() - hiddenAt > RELOCK_MS) showLock();
  hiddenAt = 0;
  runAutoDaily(); updateBadges();
});
window.addEventListener('online', () => { updateBadges(); runAutoDaily(); });
window.addEventListener('offline', updateBadges);
// Sync restored / downloaded data: every module reloads from Server on open, so only refresh what Settings shows
window.addEventListener('ehl:data-replaced', () => {
  updateBadges(); renderPinBox();
  if(!$('modal-root').firstElementChild && currentModule !== 'settings') openFeature(currentModule);   // show what Sync brought in
});

/* sw.js activates new versions at once (skipWaiting); the open page keeps the old files until reloaded */
function registerSW(){
  if(!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  let shown = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if(!hadController || shown) return;   // first install: the page is already current
    shown = true;
    const el = document.createElement('div');
    el.className = 'toast surface warning'; el.style.pointerEvents = 'auto'; el.style.cursor = 'pointer';
    el.setAttribute('role', 'button');
    el.innerText = 'New version available, tap to reload';
    el.onclick = () => location.reload();
    $('toast-stack').appendChild(el);
  });
  navigator.serviceWorker.register('./sw.js').catch(e => console.warn('Service worker not registered:', e));
}

/* ------------------------------------------------------------------- boot */
(async function boot(){
  try { if(localStorage.getItem('pb-dark')==='1') toggleDark(); } catch(e){}
  try{
    await Store.load();
  }catch(e){
    $('module-content').innerHTML = `<p class="text-sm below-cost">Could not open the data on this phone: ${esc(e.message)}</p>`;
    registerSW();
    return;
  }
  runAutoDaily();
  showLock();
  openFeature('dashboard');
  updateBadges();
  setInterval(updateBadges, 5000);   // Sync changes rev/synced_rev outside api()
  registerSW();
})();
