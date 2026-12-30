/* My Expenses — offline monthly income and expense record.
   All data stays on this phone (browser storage). Nothing is sent anywhere. */
'use strict';

// ---------- Starting lists (all editable inside the app) ----------
const START = {
  personalExpense: ['Groceries and household', 'Food and drinks', 'Family members', 'Housing and home',
    'Utilities and communication', 'Vehicle and transport', 'Personal and lifestyle', "Kids' education",
    'Health and medical', 'Family support', 'Zakat, sadaqah and giving', 'Loan repayments', 'Miscellaneous',
    'Savings and investments'],
  personalIncome: ['Salary', 'Other income'],
  businessExpense: ['Advertising and promotion', 'Team pay and salaries', 'Printing and production',
    'Events and sessions', 'Software and subscriptions', 'Content and design', 'Inventory and stock',
    'Travel and transport', 'Office and utilities', 'Professional fees and taxes', 'Other business'],
  businessIncome: ['Sales', 'Fees and services', 'Other income'],
  accounts: ['Cash', 'Bank account', 'Debit or credit card', 'Mobile wallet']
};
const SAVING_NAME = 'Savings and investments';
const START_SUBS = { 'Personal and lifestyle': ['Active sport, fitness', 'Visits to family and friends', 'Books, audio, subscriptions',
  'Gifts', 'Culture, sport events', 'Hobbies', 'Holiday, trips, hotels', 'Life events and birthdays', 'Shopping and clothing',
  'TV, streaming', 'Wellness, beauty'],
  'Groceries and household': ['Milk and yogurt', 'Grocery store shopping', 'Household supplies'],
  'Food and drinks': ['Tea, coffee and snacks', 'Food deliveries', 'Restaurant and dining out'],
  "Kids' education": ['School fees', 'Books and supplies', 'Other learning'],
  'Utilities and communication': ['Electricity', 'Gas', 'Water', 'Internet', 'Mobile packages'],
  'Health and medical': ['Daily medicines', 'Doctor visits', 'Tests and other medical'],
  'Savings and investments': ['Stocks', 'Other investments'] };
const RENAMES_V3 = { 'Food and dining out': 'Food and drinks', 'Education': "Kids' education", 'Health': 'Health and medical' };
const mkSubs = name => (START_SUBS[name] || []).map(n => ({ id: uid(), name: n, hidden: false }));
function migrate(d) {
  if (!d) return d;
  if (!d.version || d.version < 2) {
    d.settings.headers.forEach(h => { if (!h.subs) h.subs = (h.kind === 'personal' && h.type === 'expense') ? mkSubs(h.name) : []; });
    d.version = 2;
  }
  if (d.version < 3) {
    const pe = d.settings.headers.filter(h => h.kind === 'personal' && h.type === 'expense');
    pe.forEach(h => { if (RENAMES_V3[h.name]) h.name = RENAMES_V3[h.name]; });
    if (!pe.some(h => h.name === 'Family members')) {
      const i = d.settings.headers.findIndex(h => h.name === 'Food and drinks' && h.kind === 'personal');
      d.settings.headers.splice(i + 1, 0, { id: uid(), name: 'Family members', kind: 'personal', type: 'expense', hidden: false, saving: false, subs: [] });
    }
    d.settings.headers.filter(h => h.kind === 'personal' && h.type === 'expense').forEach(h => {
      h.subs = h.subs || [];
      (START_SUBS[h.name] || []).forEach(n => { if (!h.subs.some(x => x.name.toLowerCase() === n.toLowerCase())) h.subs.push({ id: uid(), name: n, hidden: false }); });
    });
    d.version = 3;
  }
  if (d.version < 4) { d.loans = d.loans || []; d.version = 4; }
  if (d.version < 5) { d.fixed = d.fixed || []; d.version = 5; }
  return d;
}
// Personal names are never stored in the public code. Opening the app once with ?family=Name1,Name2
// adds them as details under "Family members" on that phone only.
function applyFamilyLink() {
  const q = new URLSearchParams(location.search).get('family'); if (!q || !D) return;
  const h = D.settings.headers.find(x => x.name === 'Family members' && x.kind === 'personal' && x.type === 'expense'); if (!h) return;
  let added = 0;
  q.split(',').map(x => x.trim()).filter(Boolean).forEach(n => {
    if (!h.subs.some(x => x.name.toLowerCase() === n.toLowerCase())) { h.subs.push({ id: uid(), name: n, hidden: false }); added++; } });
  save(); history.replaceState(null, '', location.pathname);
  setTimeout(() => toast(added ? 'Family names added' : 'Family names already there'), 300);
}
const KEY = 'myexpenses_data_v1';

// ---------- Small helpers ----------
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const todayStr = () => new Date().toLocaleDateString('en-CA');
const thisMonth = () => todayStr().slice(0, 7);
// Privacy: amounts on screen are hidden until the eye button is tapped (exports are not affected).
let SHOWN = false;
const rs = n => SHOWN ? 'Rs ' + Math.round(n || 0).toLocaleString('en-PK') : 'Rs •••••';
const EYE = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
const eyeBtn = () => `<button class="iconbtn" aria-label="${SHOWN ? 'Hide amounts' : 'Show amounts'}" onclick="toggleShown()">${SHOWN ? EYE : EYE_OFF}</button>`;
function toggleShown() { SHOWN = !SHOWN; render(); }
document.addEventListener('visibilitychange', () => {
  if (document.hidden && D && D.settings.hideOnOpen !== false && SHOWN) { SHOWN = false; render(); } });
function shiftMonth(m, d) { let [y, mo] = m.split('-').map(Number); mo += d;
  while (mo < 1) { mo += 12; y--; } while (mo > 12) { mo -= 12; y++; }
  return y + '-' + String(mo).padStart(2, '0'); }
function monthLabel(m) { const [y, mo] = m.split('-').map(Number);
  return new Date(y, mo - 1, 1).toLocaleString('en-GB', { month: 'long', year: 'numeric' }); }
function dayLabel(d) { const [y, m, dd] = d.split('-').map(Number);
  return new Date(y, m - 1, dd).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); }
function pct(now, prev) { if (!prev && !now) return null; if (!prev) return 'new';
  return Math.round(((now - prev) / prev) * 100); }
function pctHtml(p, isIncome) {
  if (p === null) return '<span class="muted">—</span>';
  if (p === 'new') return '<span class="muted">new</span>';
  if (p === 0) return '<span class="muted">0%</span>';
  const good = isIncome ? p > 0 : p < 0;
  return `<span class="${good ? 'down' : 'up'}">${p > 0 ? '+' : ''}${p}%</span>`;
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 1800); }

// ---------- Data storage ----------
let D = migrate(load()); if (D) localStorage.setItem(KEY, JSON.stringify(D));
SHOWN = !!(D && D.settings.hideOnOpen === false);
function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw); } catch (e) { }
  return null;
}
function save() { localStorage.setItem(KEY, JSON.stringify(D)); }
function freshData(entities, accounts) {
  const headers = [];
  const add = (names, kind, type) => names.forEach(n => headers.push({ id: uid(), name: n, kind, type, hidden: false, saving: n === SAVING_NAME, subs: kind === 'personal' && type === 'expense' ? mkSubs(n) : [] }));
  add(START.personalExpense, 'personal', 'expense'); add(START.personalIncome, 'personal', 'income');
  add(START.businessExpense, 'business', 'expense'); add(START.businessIncome, 'business', 'income');
  return {
    app: 'my-expenses', version: 5,
    settings: {
      entities, headers,
      accounts: accounts.map(n => ({ id: uid(), name: n, hidden: false })),
      backupEvery: entities.some(e => e.kind === 'business') ? 7 : 30,
      lastBackup: null, created: todayStr()
    },
    records: [], loans: [], fixed: [], last: {}
  };
}

// Receipt photos live in IndexedDB (they are too big for normal storage)
const RDB = {
  db: null,
  open() { if (this.db) return Promise.resolve(this.db);
    return new Promise((ok, no) => { const r = indexedDB.open('myexpenses_receipts', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('r');
      r.onsuccess = () => { this.db = r.result; ok(this.db); }; r.onerror = () => no(r.error); }); },
  async tx(mode, fn) { const db = await this.open();
    return new Promise((ok, no) => { const t = db.transaction('r', mode); const s = t.objectStore('r');
      const req = fn(s); t.oncomplete = () => ok(req && req.result); t.onerror = () => no(t.error); }); },
  put(id, blob) { return this.tx('readwrite', s => s.put(blob, id)); },
  get(id) { return this.tx('readonly', s => s.get(id)); },
  del(id) { return this.tx('readwrite', s => s.delete(id)); },
  async all() { const db = await this.open(); return new Promise((ok, no) => {
    const out = {}; const t = db.transaction('r', 'readonly'); const c = t.objectStore('r').openCursor();
    c.onsuccess = () => { const cur = c.result; if (cur) { out[cur.key] = cur.value; cur.continue(); } };
    t.oncomplete = () => ok(out); t.onerror = () => no(t.error); }); },
  async clear() { return this.tx('readwrite', s => s.clear()); }
};
async function shrinkImage(file) {
  const img = await createImageBitmap(file); const max = 1200;
  const sc = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.75));
}

// ---------- Lookups and totals ----------
const S = () => D.settings;
const ent = id => S().entities.find(e => e.id === id);
const hdr = id => S().headers.find(h => h.id === id);
const subName = (h, sid) => sid === '_none' ? 'Not specified' : ((h?.subs || []).find(x => x.id === sid)?.name || 'Removed detail');
const fullName = r => { const h = hdr(r.headerId); const sn = r.subId ? subName(h, r.subId) : ''; return (h?.name || 'Unknown') + (sn ? ' › ' + sn : ''); };
const acc = id => S().accounts.find(a => a.id === id);
const visEntities = () => S().entities.filter(e => !e.hidden);
const multi = () => visEntities().length > 1;
function recs(month, entityIds) {
  return D.records.filter(r => r.date.slice(0, 7) === month && (!entityIds || entityIds.includes(r.entityId)));
}
function totals(month, entityIds) {
  const t = { in: 0, out: 0, saved: 0, byHeader: {}, bySub: {} };
  recs(month, entityIds).forEach(r => {
    if (r.type === 'income') t.in += r.amount; else { t.out += r.amount; if (hdr(r.headerId)?.saving) t.saved += r.amount; }
    t.byHeader[r.headerId] = (t.byHeader[r.headerId] || 0) + r.amount;
    const bs = t.bySub[r.headerId] = t.bySub[r.headerId] || {}; const sk = r.subId || '_none'; bs[sk] = (bs[sk] || 0) + r.amount;
  });
  return t;
}
function filterIds() { return UI.entity === 'all' ? visEntities().map(e => e.id) : [UI.entity]; }
function backupDue() {
  if (!D.records.length && !(D.loans || []).length) return false;
  if (!S().lastBackup) return true;
  return (Date.now() - new Date(S().lastBackup).getTime()) / 86400000 >= S().backupEvery;
}

// ---------- UI state and navigation ----------
const UI = { open: new Set(), subOpen: null, view: 'home', month: thisMonth(), entity: 'all', editId: null, search: '',
  form: null, setKind: 'personal', setType: 'expense', back: 'home' };

function go(view, opts = {}) {
  if (view === 'add') { UI.back = UI.view === 'add' ? UI.back : UI.view; UI.editId = opts.id || null; UI.form = null; }
  UI.view = view; render(); window.scrollTo(0, 0);
}
function setMonth(d) { UI.month = shiftMonth(UI.month, d); render(); }
function setEntity(id) { UI.entity = id; render(); }
function toggleOpen(k) { UI.open.has(k) ? UI.open.delete(k) : UI.open.add(k); render(); }

function render() {
  if (!D) { renderSetup(); $('#nav').innerHTML = ''; return; }
  if (UI.entity !== 'all' && !visEntities().some(e => e.id === UI.entity)) UI.entity = 'all';
  const views = { fixed: renderFixedEdit, loans: renderLoans, loan: renderLoan, home: renderHome, entries: renderEntries, add: renderAdd, report: renderReport, settings: renderSettings };
  (views[UI.view] || renderHome)();
  renderNav();
}
function renderNav() {
  const b = (v, ic, label, cls = '') => `<button class="${cls} ${UI.view === v ? 'on' : ''}" onclick="go('${v}')"><span class="ic">${ic}</span>${label}</button>`;
  $('#nav').innerHTML = b('home', '⌂', 'Home') + b('entries', '☰', 'Entries') + b('add', '+', 'Add', 'add') + b('report', '▤', 'Report') + b('settings', '⚙', 'Settings');
}
const monthBar = () => `<div class="monthbar"><button class="iconbtn" aria-label="Previous month" onclick="setMonth(-1)">‹</button>
  <span style="display:flex;align-items:center;gap:8px"><b>${monthLabel(UI.month)}</b>${eyeBtn()}</span><button class="iconbtn" aria-label="Next month" onclick="setMonth(1)">›</button></div>`;
const entityChips = () => !multi() ? '' : `<div class="chips">${['all', ...visEntities().map(e => e.id)].map(id =>
  `<button class="chip ${UI.entity === id ? 'on' : ''}" onclick="setEntity('${id}')">${id === 'all' ? 'All' : esc(ent(id).name)}</button>`).join('')}</div>`;

// ---------- First-time setup ----------
let SETUP = { personal: true, businesses: [], accounts: START.accounts.slice() };
function renderSetup() {
  $('#app').innerHTML = `
  <h1>Welcome</h1>
  <p class="muted">Your records stay on this phone only. Nobody else can see them.</p>
  <div class="card">
    <h2 style="margin-top:0">What do you want to track?</h2>
    <label class="check"><input type="checkbox" ${SETUP.personal ? 'checked' : ''} onchange="SETUP.personal=this.checked"> Personal and household</label>
    <p class="small muted" style="margin:10px 0 4px">Businesses or projects (add one at a time)</p>
    ${SETUP.businesses.map((b, i) => `<div class="setitem"><span class="name">${esc(b)}</span><button onclick="SETUP.businesses.splice(${i},1);renderSetup()">Remove</button></div>`).join('')}
    <div class="addrow"><input id="newbiz" placeholder="For example: MAJAVED"><button onclick="setupAddBiz()">Add</button></div>
  </div>
  <div class="card">
    <h2 style="margin-top:0">How do you pay?</h2>
    <p class="small muted" style="margin-top:0">Use names only, never account or card numbers.</p>
    ${SETUP.accounts.map((a, i) => `<div class="setitem"><span class="name">${esc(a)}</span><button onclick="SETUP.accounts.splice(${i},1);renderSetup()">Remove</button></div>`).join('')}
    <div class="addrow"><input id="newacc" placeholder="For example: Meezan current"><button onclick="setupAddAcc()">Add</button></div>
  </div>
  <div class="err" id="setuperr"></div>
  <button class="primary full" onclick="finishSetup()">Start</button>
  <p class="small muted" style="text-align:center;margin-top:18px">Moving from another phone?</p>
  <label class="btn full" style="display:block;text-align:center">Restore from a backup file
    <input type="file" accept=".json,.xlsx,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" style="display:none" onchange="restoreFile(this.files[0])"></label>`;
}
function setupAddBiz() { const v = $('#newbiz').value.trim(); if (v) { SETUP.businesses.push(v); renderSetup(); $('#newbiz').focus(); } }
function setupAddAcc() { const v = $('#newacc').value.trim(); if (v) { SETUP.accounts.push(v); renderSetup(); $('#newacc').focus(); } }
function finishSetup() {
  const pending = $('#newbiz').value.trim(); if (pending) SETUP.businesses.push(pending);
  const ents = []; if (SETUP.personal) ents.push({ id: uid(), name: 'Personal', kind: 'personal', hidden: false });
  SETUP.businesses.forEach(b => ents.push({ id: uid(), name: b, kind: 'business', hidden: false }));
  if (!ents.length) { $('#setuperr').textContent = 'Tick Personal or add at least one business.'; return; }
  if (!SETUP.accounts.length) SETUP.accounts = ['Cash'];
  D = freshData(ents, SETUP.accounts); save();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  UI.view = 'home'; render(); toast('Ready');
}

// ---------- Home ----------
function renderHome() {
  const ids = filterIds(); const t = totals(UI.month, ids); const p = totals(shiftMonth(UI.month, -1), ids);
  const outP = pct(t.out, p.out);
  const spend = Object.entries(t.byHeader).map(([h, v]) => ({ h: hdr(h), v }))
    .filter(x => x.h && x.h.type === 'expense').sort((a, b) => b.v - a.v);
  const max = spend[0]?.v || 1;
  const due = backupDue();
  $('#app').innerHTML = `
  ${monthBar()}${entityChips()}
  ${due ? `<div class="banner">It's time to save a backup. If this phone is lost, your records go with it.<br><button onclick="backupNow()">Back up now</button></div>` : ''}
  ${billsCard()}${loanCard()}
  <div class="grid2">
    <div class="stat"><div class="k">Came in</div><div class="v">${rs(t.in)}</div></div>
    <div class="stat"><div class="k">Left in hand</div><div class="v" style="color:${t.in - t.out < 0 ? 'var(--red)' : 'inherit'}">${rs(t.in - t.out)}</div></div>
    <div class="stat wide"><div class="row"><div class="k">Went out</div><div class="small">${outP === null ? '' : pctHtml(outP) + ' <span class="muted">vs last month</span>'}</div></div>
      <div class="v">${rs(t.out)}</div>
      ${t.saved > 0 ? `<div class="small muted">includes ${rs(t.saved)} saved</div>` : ''}</div>
  </div>
  <div class="card" style="margin-top:12px">
    <div class="row"><b>Where it went</b>${spend.length ? '<button style="min-height:36px;padding:6px 10px" onclick="go(\'report\')">Full report</button>' : ''}</div>
    ${spend.length ? spend.slice(0, 6).map(x => `<div class="barline"><div class="row"><span>${esc(x.h.name)}</span><span>${rs(x.v)}</span></div>
      <div class="bar" style="width:${Math.max(2, Math.round(x.v / max * 100))}%"></div></div>`).join('')
      : `<div class="empty muted">No expenses this month yet.<br><br><button class="primary" onclick="go('add')">Add your first entry</button></div>`}
  </div>`;
}

// ---------- Add / edit ----------
// ---------- Fixed payments and bill reminders ----------
// A bill counts as paid for the month if: it was paid through its chip, it was marked "Already paid",
// or an expense was entered by hand under the same header and detail (or with the bill's name as the note).
const fixedPaidIn = (fx, month) => (fx.marked || []).includes(month) || D.records.some(r => r.date.slice(0, 7) === month && r.type === 'expense' &&
  (r.fixedId === fx.id || (r.headerId === fx.headerId && ((fx.subId && r.subId === fx.subId) || (r.note || '').trim().toLowerCase() === fx.name.toLowerCase()))));
function markPaid(id) { const x = D.fixed.find(y => y.id === id), m = thisMonth(); x.marked = (x.marked || []).filter(k => k >= shiftMonth(m, -12));
  if (!x.marked.includes(m)) x.marked.push(m); save(); render(); toast('Marked as paid for this month'); }
function unmarkPaid(id) { const x = D.fixed.find(y => y.id === id); x.marked = (x.marked || []).filter(k => k !== thisMonth()); save(); UI.fixedForm = null; render(); toast('Reminder is back on'); }
function dueDateFor(fx, month) { if (!fx.day) return null; const [y, m] = month.split('-').map(Number);
  const last = new Date(y, m, 0).getDate(); return month + '-' + String(Math.min(fx.day, last)).padStart(2, '0'); }
function billsCard() {
  const list = (D.fixed || []).filter(x => !x.hidden); if (!list.length) return '';
  const m = thisMonth(); if (UI.month !== m) return ''; // reminders belong to the current month only
  const unpaid = list.filter(x => !fixedPaidIn(x, m) && x.day).map(x => ({ x, d: daysTo(dueDateFor(x, m)) })).filter(o => o.d <= 5).sort((a, b) => a.d - b.d);
  const paidN = list.filter(x => fixedPaidIn(x, m)).length;
  return `<div class="card"><div class="row"><b>Bills this month</b><span class="small muted">${paidN} of ${list.length} paid</span></div>
    ${unpaid.map(o => `<div class="row" style="padding:8px 0;border-bottom:1px solid var(--line)"><div><div>${esc(o.x.name)}</div>
      <div class="small ${o.d <= 0 ? 'up' : 'muted'}">${o.d < 0 ? `${-o.d} day${o.d === -1 ? '' : 's'} late` : o.d === 0 ? 'due today' : 'due ' + dayLabel(dueDateFor(o.x, m))}${o.x.amount ? ' · ' + rs(o.x.amount) : ''}</div></div>
      <span style="display:flex;gap:6px"><button style="min-height:38px;padding:6px 10px;font-size:13px" onclick="markPaid('${o.x.id}')">Already paid</button>
      <button class="primary" style="min-height:38px;padding:6px 14px" onclick="payFixed('${o.x.id}')">Pay</button></span></div>`).join('')
      || `<div class="small muted" style="margin-top:6px">Nothing due in the next 5 days.</div>`}</div>`;
}
function fixedChips(f) {
  const kindEnt = f.entityId; const list = (D.fixed || []).filter(x => !x.hidden && (!x.entityId || x.entityId === kindEnt || !multi()));
  if (!list.length) return '';
  const m = thisMonth();
  return `<label class="lbl">Fixed payments: tap to fill</label><div class="chips">${list.map(x =>
    `<button class="chip ${f.fixedId === x.id ? 'on' : ''}" onclick="useFixed('${x.id}')">${esc(x.name)}${fixedPaidIn(x, m) ? ' ✓' : ''}</button>`).join('')}</div>`;
}
function useFixed(id) {
  const x = D.fixed.find(y => y.id === id), f = UI.form;
  if (f.fixedId === id) { f.fixedId = null; renderAdd(); return; }
  Object.assign(f, { fixedId: id, type: 'expense', headerId: x.headerId, subId: x.subId || null, amount: x.amount ? String(x.amount) : '',
    note: x.name, entityId: x.entityId && ent(x.entityId) ? x.entityId : f.entityId, accountId: x.accountId && acc(x.accountId) ? x.accountId : f.accountId, q: '' });
  renderAdd(); setTimeout(() => { const a = $('#amt'); if (a) { a.focus(); a.select(); } }, 50);
}
function payFixed(id) { go('add'); useFixed(id); }
function fixedList() {
  const m = thisMonth();
  return `${(D.fixed || []).map(x => `<div class="setitem ${x.hidden ? 'hidden' : ''}"><span class="name">${esc(x.name)}
      <div class="small muted" style="text-decoration:none">${x.amount ? rs(x.amount) : 'amount set on first payment'} · ${x.day ? 'usually the ' + ordinal(x.day) : 'no date set'}${fixedPaidIn(x, m) ? ' · paid this month' : ''}</div></span>
      <button onclick="UI.fixedId='${x.id}';UI.fixedForm=null;go('fixed')">Edit</button></div>`).join('')}
    <button class="full" style="margin-top:10px" onclick="UI.fixedId=null;UI.fixedForm=null;go('fixed')">+ Add a fixed payment</button>
    ${(D.fixed || []).length ? '' : `<button class="full" style="margin-top:8px" onclick="addCommonBills()">Add common bills (rent, electricity, water, internet, mobile)</button>`}`;
}
const ordinal = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
function findHS(hName, sName) { const h = S().headers.find(x => x.kind === 'personal' && x.type === 'expense' && x.name === hName);
  const sb = h && sName ? (h.subs || []).find(x => x.name === sName) : null; return { headerId: h?.id || null, subId: sb?.id || null }; }
function addCommonBills() {
  const pe = S().entities.find(e => e.kind === 'personal' && !e.hidden);
  [['Rent', 'Housing and home', null, null], ['Electricity bill', 'Utilities and communication', 'Electricity', 8],
   ['Water bill', 'Utilities and communication', 'Water', null], ['Internet bill', 'Utilities and communication', 'Internet', null],
   ['Mobile packages', 'Utilities and communication', 'Mobile packages', null]].forEach(([name, h, sb, day]) => {
    const ids = findHS(h, sb); if (!ids.headerId) return;
    D.fixed.push({ id: uid(), name, ...ids, amount: 0, day, accountId: null, entityId: pe?.id || null, hidden: false }); });
  save(); render(); toast('Added. Set each one\'s usual date');
}
function renderFixedEdit() {
  const x = UI.fixedId ? D.fixed.find(y => y.id === UI.fixedId) : null;
  if (!UI.fixedForm) UI.fixedForm = x ? { ...x, amount: x.amount ? String(x.amount) : '', day: x.day ? String(x.day) : '' }
    : { name: '', headerId: null, subId: null, amount: '', day: '', accountId: S().accounts.find(a => !a.hidden)?.id, entityId: visEntities()[0]?.id };
  const f = UI.fixedForm; const kind = ent(f.entityId)?.kind || 'personal';
  const hs = S().headers.filter(h => h.kind === kind && h.type === 'expense' && (!h.hidden || h.id === f.headerId));
  const subs = (hdr(f.headerId)?.subs || []).filter(y => !y.hidden || y.id === f.subId);
  $('#app').innerHTML = `<h1>${x ? 'Edit fixed payment' : 'New fixed payment'}</h1>
  <label class="lbl">Name</label><input value="${esc(f.name)}" placeholder="Electricity bill" oninput="UI.fixedForm.name=this.value"><div class="err" id="e-fn"></div>
  ${multi() ? `<label class="lbl">For</label><select onchange="UI.fixedForm.entityId=this.value;UI.fixedForm.headerId=null;UI.fixedForm.subId=null;render()">${visEntities().map(e => `<option value="${e.id}" ${e.id === f.entityId ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>` : ''}
  <label class="lbl">Header</label><select onchange="UI.fixedForm.headerId=this.value;UI.fixedForm.subId=null;render()"><option value="">Choose…</option>${hs.map(h => `<option value="${h.id}" ${h.id === f.headerId ? 'selected' : ''}>${esc(h.name)}</option>`).join('')}</select><div class="err" id="e-fh"></div>
  ${subs.length ? `<label class="lbl">Detail (optional)</label><select onchange="UI.fixedForm.subId=this.value||null"><option value="">None</option>${subs.map(y => `<option value="${y.id}" ${y.id === f.subId ? 'selected' : ''}>${esc(y.name)}</option>`).join('')}</select>` : ''}
  <div class="grid2"><div><label class="lbl">Usual amount</label><input inputmode="decimal" value="${esc(f.amount)}" placeholder="Rs 0" oninput="UI.fixedForm.amount=this.value"></div>
    <div><label class="lbl">Usual date (1–31)</label><input inputmode="numeric" value="${esc(f.day)}" placeholder="8" oninput="UI.fixedForm.day=this.value"><div class="err" id="e-fd"></div></div></div>
  <p class="small muted">The amount updates itself each time you pay, so next month it fills in last month's amount.</p>
  <label class="lbl">Usually paid from</label><select onchange="UI.fixedForm.accountId=this.value">${S().accounts.filter(a => !a.hidden).map(a => `<option value="${a.id}" ${a.id === f.accountId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
  <button class="primary full" style="margin-top:14px" onclick="saveFixed()">Save</button>
  ${x && (x.marked || []).includes(thisMonth()) ? `<button class="full" style="margin-top:10px" onclick="unmarkPaid('${x.id}')">Undo "already paid" for this month</button>` : ''}
  ${x ? `<button class="full" style="margin-top:10px" onclick="toggleFixedHide()">${x.hidden ? 'Turn back on' : 'Pause (stop reminders)'}</button>
    <button class="danger full" style="margin-top:10px" onclick="deleteFixed()">Delete</button>` : ''}
  <button class="full" style="margin-top:10px;border:none;background:none" onclick="UI.fixedForm=null;go('settings')">Back</button>`;
}
function saveFixed() {
  const f = UI.fixedForm; let ok = true; const day = f.day === '' ? null : parseInt(f.day, 10);
  if (!f.name.trim()) { $('#e-fn').textContent = 'Enter a name.'; ok = false; }
  if (!f.headerId) { $('#e-fh').textContent = 'Choose a header.'; ok = false; }
  if (day !== null && (!(day >= 1 && day <= 31))) { $('#e-fd').textContent = 'Use a number from 1 to 31.'; ok = false; }
  if (!ok) return;
  const rec = { id: UI.fixedId || uid(), name: f.name.trim(), headerId: f.headerId, subId: f.subId || null,
    amount: parseFloat(String(f.amount).replace(/[^0-9.]/g, '')) || 0, day, accountId: f.accountId, entityId: f.entityId, hidden: !!f.hidden, marked: (x0 => x0 ? x0.marked || [] : [])(D.fixed.find(y => y.id === UI.fixedId)) };
  const i = D.fixed.findIndex(y => y.id === rec.id); if (i >= 0) D.fixed[i] = rec; else D.fixed.push(rec);
  save(); UI.fixedForm = null; toast('Saved'); go('settings');
}
function toggleFixedHide() { const x = D.fixed.find(y => y.id === UI.fixedId); x.hidden = !x.hidden; save(); UI.fixedForm = null; go('settings'); }
function deleteFixed() { if (!confirm('Delete this fixed payment? Past entries stay.')) return; D.fixed = D.fixed.filter(y => y.id !== UI.fixedId); save(); UI.fixedForm = null; go('settings'); }

function blankForm() {
  const ents = visEntities();
  const entityId = (UI.entity !== 'all' && UI.entity) || (D.last.entityId && ent(D.last.entityId) && !ent(D.last.entityId).hidden ? D.last.entityId : ents[0]?.id);
  const accountId = D.last.accountId && acc(D.last.accountId) && !acc(D.last.accountId).hidden ? D.last.accountId : S().accounts.find(a => !a.hidden)?.id;
  return { type: 'expense', amount: '', entityId, headerId: null, subId: null, accountId, date: todayStr(), note: '', receipt: null, hadReceipt: false, removeReceipt: false };
}
function headerOptions(f) {
  const kind = ent(f.entityId)?.kind || 'personal';
  const use = {}; D.records.forEach(r => { use[r.headerId] = (use[r.headerId] || 0) + 1; });
  return S().headers.filter(h => h.kind === kind && h.type === f.type && (!h.hidden || h.id === f.headerId))
    .sort((a, b) => (use[b.id] || 0) - (use[a.id] || 0));
}
function renderAdd() {
  if (!UI.form) {
    if (UI.editId) { const r = D.records.find(x => x.id === UI.editId);
      UI.form = { ...r, amount: String(r.amount), receipt: null, hadReceipt: !!r.hasReceipt, removeReceipt: false }; }
    else UI.form = blankForm();
  }
  const f = UI.form; const hs = headerOptions(f);
  if (f.headerId && !hs.some(h => h.id === f.headerId)) f.headerId = null;
  const accs = S().accounts.filter(a => !a.hidden || a.id === f.accountId);
  $('#app').innerHTML = `
  <h1>${UI.editId ? 'Edit entry' : 'New entry'}</h1>
  <div class="chips">
    <button class="chip ${f.type === 'expense' ? 'on' : ''}" onclick="formSet('type','expense')">Expense</button>
    <button class="chip ${f.type === 'income' ? 'on' : ''}" onclick="formSet('type','income')">Income</button>
  </div>
  ${!UI.editId && f.type === 'expense' ? fixedChips(f) : ''}
  <input class="amount" id="amt" inputmode="decimal" placeholder="Rs 0" value="${esc(f.amount)}" oninput="UI.form.amount=this.value;$('#e-amt').textContent=''">
  <div class="err" id="e-amt"></div>
  ${multi() || (UI.editId && visEntities().length !== S().entities.length) ? `<label class="lbl">For</label><div class="chips">${S().entities.filter(e => !e.hidden || e.id === f.entityId).map(e =>
    `<button class="chip ${f.entityId === e.id ? 'on' : ''}" onclick="formSet('entityId','${e.id}')">${esc(e.name)}</button>`).join('')}</div>` : ''}
  <label class="lbl">Header</label>
  <input id="hq" placeholder="Search: milk, school, petrol…" value="${esc(f.q || '')}" oninput="UI.form.q=this.value;hdrSearch()" autocomplete="off">
  <div id="hres"></div>
  <div class="chips" id="hchips">${hs.map(h => `<button class="chip ${f.headerId === h.id ? 'on' : ''}" onclick="formSet('headerId','${h.id}')">${esc(h.name)}</button>`).join('')}</div>
  <div class="err" id="e-hdr"></div>
  ${(() => { const h = hdr(f.headerId); const subs = (h?.subs || []).filter(x => !x.hidden || x.id === f.subId);
    return subs.length ? `<label class="lbl">Detail (optional)</label><div class="chips">${subs.map(x =>
      `<button class="chip ${f.subId === x.id ? 'on' : ''}" onclick="formSet('subId','${x.id}')">${esc(x.name)}</button>`).join('')}</div>` : ''; })()}
  <label class="lbl">${f.type === 'expense' ? 'Paid from' : 'Received in'}</label>
  <select onchange="UI.form.accountId=this.value">${accs.map(a => `<option value="${a.id}" ${a.id === f.accountId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
  <label class="lbl">Date</label>
  <input type="date" value="${f.date}" onchange="UI.form.date=this.value">
  <label class="lbl">Note (optional)</label>
  <input value="${esc(f.note)}" placeholder="Petrol" oninput="UI.form.note=this.value">
  <button class="primary full" style="margin-top:16px" onclick="saveEntry()">Save</button>
  <div style="margin-top:12px">
    ${(f.hadReceipt && !f.removeReceipt) || f.receipt
      ? `<div class="row"><span class="small">Receipt attached</span><span><button onclick="viewReceipt()">View</button> <button class="danger" onclick="removeReceipt()">Remove</button></span></div><div id="rimg"></div>`
      : `<label class="btn full" style="display:block;text-align:center">Attach receipt (optional)
          <input type="file" accept="image/*" style="display:none" onchange="pickReceipt(this.files[0])"></label>`}
  </div>
  ${UI.editId ? `<button class="danger full" style="margin-top:12px" onclick="deleteEntry()">Delete entry</button>` : ''}
  <button class="full" style="margin-top:12px;border:none;background:none" onclick="go(UI.back)">Cancel</button>`;
  if (!UI.editId && !f.amount) setTimeout(() => $('#amt')?.focus(), 50);
  if (f.q) hdrSearch();
}
function hdrSearch() {
  const f = UI.form, q = (f.q || '').trim().toLowerCase(), box = $('#hres'); if (!box) return;
  $('#hchips').style.display = q ? 'none' : '';
  if (!q) { box.innerHTML = ''; return; }
  const out = [];
  headerOptions(f).filter(h => !h.hidden).forEach(h => {
    const hm = h.name.toLowerCase().includes(q);
    if (hm) out.push({ h, s: null });
    (h.subs || []).filter(x => !x.hidden && x.name.toLowerCase().includes(q)).forEach(x => out.push({ h, s: x }));
  });
  box.innerHTML = out.length ? `<div class="chips">${out.slice(0, 10).map(o =>
    `<button class="chip" onclick="pickHS('${o.h.id}','${o.s ? o.s.id : ''}')">${esc(o.h.name)}${o.s ? ' › <b>' + esc(o.s.name) + '</b>' : ''}</button>`).join('')}</div>`
    : `<p class="small muted" style="margin:6px 2px">Nothing matches "${esc(f.q)}". Try another word${f.type === 'expense' ? ', or switch to Income' : ''}.</p>`;
}
function pickHS(hid, sid) { UI.form.headerId = hid; UI.form.subId = sid || null; UI.form.q = ''; $('#e-hdr') && ($('#e-hdr').textContent = ''); renderAdd(); }
function formSet(k, v) {
  if (k === 'subId' && UI.form.subId === v) v = null;
  if (k === 'headerId' && UI.form.headerId !== v) UI.form.subId = null;
  UI.form[k] = v; if (k === 'type' || k === 'entityId') { UI.form.headerId = null; UI.form.subId = null; } renderAdd(); }
async function pickReceipt(file) { if (!file) return;
  try { UI.form.receipt = await shrinkImage(file); } catch (e) { UI.form.receipt = file; }
  UI.form.removeReceipt = false; renderAdd(); }
function removeReceipt() { UI.form.receipt = null; UI.form.removeReceipt = true; renderAdd(); }
async function viewReceipt() {
  const blob = UI.form.receipt || await RDB.get(UI.editId);
  if (blob) $('#rimg').innerHTML = `<img class="receipt-img" src="${URL.createObjectURL(blob)}" alt="Receipt">`;
}
async function saveEntry() {
  const f = UI.form; const amount = parseFloat(String(f.amount).replace(/[^0-9.]/g, ''));
  let ok = true;
  if (!amount || amount <= 0) { $('#e-amt').textContent = 'Enter an amount.'; ok = false; }
  if (!f.headerId) { $('#e-hdr').textContent = 'Choose a header.'; ok = false; }
  if (!ok) return;
  const rec = { id: UI.editId || uid(), type: f.type, amount: Math.round(amount * 100) / 100, entityId: f.entityId,
    headerId: f.headerId, subId: f.subId || null, accountId: f.accountId, date: f.date || todayStr(), note: f.note.trim(),
    hasReceipt: !!f.receipt || (f.hadReceipt && !f.removeReceipt), updated: new Date().toISOString() };
  if (f.fixedId && f.type === 'expense') { rec.fixedId = f.fixedId; const fx = (D.fixed || []).find(x => x.id === f.fixedId);
    if (fx) { fx.amount = rec.amount; fx.accountId = rec.accountId; } }
  try {
    if (f.receipt) await RDB.put(rec.id, f.receipt);
    else if (f.removeReceipt) await RDB.del(rec.id);
  } catch (e) { rec.hasReceipt = f.hadReceipt && !f.removeReceipt; toast('Receipt could not be saved'); }
  if (UI.editId) { const i = D.records.findIndex(r => r.id === UI.editId); rec.created = D.records[i].created; D.records[i] = rec; }
  else { rec.created = rec.updated; D.records.push(rec); }
  D.last = { entityId: rec.entityId, accountId: rec.accountId }; save();
  UI.month = rec.date.slice(0, 7); toast('Saved'); go(UI.back === 'add' ? 'home' : UI.back);
}
async function deleteEntry() {
  if (!confirm('Delete this entry?')) return;
  D.records = D.records.filter(r => r.id !== UI.editId); save();
  try { await RDB.del(UI.editId); } catch (e) { }
  toast('Deleted'); go(UI.back);
}

// ---------- Entries list ----------
function renderEntries() {
  const q = UI.search.toLowerCase();
  const list = recs(UI.month, filterIds()).filter(r => !q || [fullName(r), r.note, acc(r.accountId)?.name, ent(r.entityId)?.name, String(r.amount)]
    .join(' ').toLowerCase().includes(q)).sort((a, b) => b.date.localeCompare(a.date) || (b.created || '').localeCompare(a.created || ''));
  const outT = list.filter(r => r.type === 'expense').reduce((s, r) => s + r.amount, 0);
  const inT = list.filter(r => r.type === 'income').reduce((s, r) => s + r.amount, 0);
  let html = '', day = '';
  list.forEach(r => {
    if (r.date !== day) { day = r.date; html += `<div class="dayhead">${dayLabel(day)}</div>`; }
    const sub = [r.note, multi() ? ent(r.entityId)?.name : '', acc(r.accountId)?.name, r.hasReceipt ? 'receipt' : ''].filter(Boolean).map(esc).join(' · ');
    html += `<div class="item" onclick="go('add',{id:'${r.id}'})"><div><div>${esc(fullName(r))}</div><div class="small muted">${sub}</div></div>
      <div class="${r.type === 'income' ? 'amt-in' : 'amt-out'}">${r.type === 'income' ? '+' : ''}${rs(r.amount)}</div></div>`;
  });
  $('#app').innerHTML = `${monthBar()}${entityChips()}
  <input placeholder="Search entries" value="${esc(UI.search)}" oninput="UI.search=this.value;clearTimeout(window._st);window._st=setTimeout(()=>{renderEntries();const i=document.querySelector('main input');i.focus();i.setSelectionRange(i.value.length,i.value.length)},300)">
  <div class="row small muted" style="margin:10px 2px"><span>${list.length} entries</span><span>Out ${rs(outT)} · In ${rs(inT)}</span></div>
  <div class="card list">${html || '<div class="empty muted">Nothing here for this month.</div>'}</div>`;
}

// ---------- Report ----------
function sectionData(month, entityIds) {
  const t = totals(month, entityIds), p = totals(shiftMonth(month, -1), entityIds);
  const ids = new Set([...Object.keys(t.byHeader), ...Object.keys(p.byHeader)]);
  const lines = [...ids].map(id => { const h = hdr(id); const sn = t.bySub[id] || {}, sp = p.bySub[id] || {};
    const sk = new Set([...Object.keys(sn), ...Object.keys(sp)]);
    const subs = (sk.size === 1 && sk.has('_none')) ? [] : [...sk].map(k => ({ name: subName(h, k), now: sn[k] || 0, prev: sp[k] || 0 }))
      .sort((a, b) => (a.name === 'Not specified') - (b.name === 'Not specified') || b.now - a.now);
    return { h, now: t.byHeader[id] || 0, prev: p.byHeader[id] || 0, subs }; }).filter(x => x.h);
  return { t, p, income: lines.filter(x => x.h.type === 'income').sort((a, b) => b.now - a.now),
    expense: lines.filter(x => x.h.type === 'expense').sort((a, b) => b.now - a.now) };
}
function sectionHtml(title, d, key) {
  const row = (x, inc) => { const can = x.subs.length > 0; const k = key + ':' + x.h.id; const open = can && UI.open.has(k);
    return `<tr ${can ? `onclick="toggleOpen('${k}')" style="cursor:pointer"` : ''}><td>${can ? (open ? '▾ ' : '▸ ') : ''}${esc(x.h.name)}</td><td class="n">${rs(x.now)}</td><td class="n small">${pctHtml(pct(x.now, x.prev), inc)}</td></tr>`
      + (open ? x.subs.map(s => `<tr class="subrow"><td style="padding-left:18px" class="small">${esc(s.name)}</td><td class="n small">${rs(s.now)}</td><td class="n small">${pctHtml(pct(s.now, s.prev), inc)}</td></tr>`).join('') : ''); };
  return `<div class="card"><h2 style="margin-top:0">${esc(title)}</h2>
  <table class="rep">
    ${d.income.length ? `<tr><td colspan="3" class="small muted">Came in</td></tr>${d.income.map(x => row(x, true)).join('')}
      <tr class="tot"><td>Total in</td><td class="n">${rs(d.t.in)}</td><td class="n small">${pctHtml(pct(d.t.in, d.p.in), true)}</td></tr>` : ''}
    <tr><td colspan="3" class="small muted" style="padding-top:14px">Went out</td></tr>
    ${d.expense.map(x => row(x, false)).join('') || '<tr><td colspan="3" class="muted">No expenses</td></tr>'}
    <tr class="tot"><td>Total out${d.t.saved ? `<div class="small muted" style="font-weight:400">includes ${rs(d.t.saved)} saved</div>` : ''}</td><td class="n">${rs(d.t.out)}</td><td class="n small">${pctHtml(pct(d.t.out, d.p.out))}</td></tr>
    <tr class="tot"><td>Left in hand</td><td class="n">${rs(d.t.in - d.t.out)}</td><td></td></tr>
  </table></div>`;
}
let EXPORT = null;
function renderReport() {
  if (!EXPORT) EXPORT = { ents: visEntities().map(e => e.id), list: false };
  EXPORT.ents = EXPORT.ents.filter(id => visEntities().some(e => e.id === id));
  const ids = filterIds();
  let html = monthBar() + entityChips();
  html += `<p class="small muted" style="margin:0 2px 10px">% change compares with ${monthLabel(shiftMonth(UI.month, -1))}. Red means spending went up.</p>`;
  if (UI.entity === 'all' && multi()) html += sectionHtml('All together', sectionData(UI.month, ids), 'all');
  ids.forEach(id => { html += sectionHtml(ent(id).name, sectionData(UI.month, [id]), id); });
  html += `<div class="card"><h2 style="margin-top:0">Share or save this month</h2>
    ${multi() ? `<p class="small muted" style="margin:0">Include:</p>${visEntities().map(e => `<label class="check"><input type="checkbox" ${EXPORT.ents.includes(e.id) ? 'checked' : ''}
      onchange="toggleExportEnt('${e.id}',this.checked)"> ${esc(e.name)}</label>`).join('')}` : ''}
    <label class="check"><input type="checkbox" ${EXPORT.list ? 'checked' : ''} onchange="EXPORT.list=this.checked"> Add the full list of entries</label>
    <div class="err" id="e-exp"></div>
    <div class="grid2" style="margin-top:8px"><button class="primary" onclick="exportPDF()">PDF</button><button onclick="exportExcel()">Excel</button></div></div>`;
  $('#app').innerHTML = html;
}
function toggleExportEnt(id, on) { EXPORT.ents = on ? [...new Set([...EXPORT.ents, id])] : EXPORT.ents.filter(x => x !== id); }
function exportIds() { const ids = multi() ? EXPORT.ents : visEntities().map(e => e.id);
  if (!ids.length) { $('#e-exp').textContent = 'Tick at least one to include.'; return null; } $('#e-exp').textContent = ''; return ids; }

async function shareOrDownload(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast('Saved to Downloads');
}
const pdfRs = n => 'Rs ' + Math.round(n || 0).toLocaleString('en-PK');
function pdfPct(now, prev) { const p = pct(now, prev); return p === null ? '-' : p === 'new' ? 'new' : (p > 0 ? '+' : '') + p + '%'; }

function exportPDF() {
  const ids = exportIds(); if (!ids) return;
  const { jsPDF } = window.jspdf; const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(); const green = [15, 110, 86];
  doc.setFontSize(18); doc.setTextColor(...green); doc.text('Monthly record: ' + monthLabel(UI.month), 40, 50);
  doc.setFontSize(10); doc.setTextColor(110); doc.text('Prepared ' + new Date().toLocaleDateString('en-GB') + '. Amounts in PKR. Change is against ' + monthLabel(shiftMonth(UI.month, -1)) + '.', 40, 68);
  let y = 90;
  const sections = (ids.length > 1 ? [['All together', ids]] : []).concat(ids.map(id => [ent(id).name, [id]]));
  sections.forEach(([title, sid]) => {
    const d = sectionData(UI.month, sid);
    if (!d.income.length && !d.expense.length) return;
    if (y > 700) { doc.addPage(); y = 50; }
    doc.setFontSize(14); doc.setTextColor(30); doc.text(title, 40, y); y += 8;
    const body = [];
    d.income.forEach(x => body.push(['In', x.h.name, pdfRs(x.now), pdfRs(x.prev), pdfPct(x.now, x.prev), '']));
    const maxOut = Math.max(1, ...d.expense.map(x => x.now));
    d.expense.forEach(x => { body.push(['Out', x.h.name + (x.h.saving ? ' (saved)' : ''), pdfRs(x.now), pdfRs(x.prev), pdfPct(x.now, x.prev), x.now / maxOut]);
      x.subs.forEach(s => body.push(['', '      ' + s.name, pdfRs(s.now), pdfRs(s.prev), pdfPct(s.now, s.prev), ''])); });
    doc.autoTable({
      startY: y + 4, head: [['', 'Header', 'This month', 'Last month', 'Change', '']], body,
      foot: [['', 'Total in', pdfRs(d.t.in), pdfRs(d.p.in), pdfPct(d.t.in, d.p.in), ''],
             ['', 'Total out' + (d.t.saved ? ' (incl. ' + pdfRs(d.t.saved) + ' saved)' : ''), pdfRs(d.t.out), pdfRs(d.p.out), pdfPct(d.t.out, d.p.out), ''],
             ['', 'Left in hand', pdfRs(d.t.in - d.t.out), pdfRs(d.p.in - d.p.out), '', '']],
      theme: 'grid', styles: { fontSize: 9, cellPadding: 4 }, headStyles: { fillColor: green }, footStyles: { fillColor: [225, 245, 238], textColor: 20 },
      columnStyles: { 0: { cellWidth: 28 }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right', cellWidth: 46 }, 5: { cellWidth: 80 } },
      didParseCell: c => { if (c.section === 'body' && c.column.index === 5) c.cell.text = '';
        if (c.section === 'body' && c.row.raw[0] === '') { c.cell.styles.fontSize = 8; c.cell.styles.textColor = 100; }
        if (c.section === 'foot' && c.column.index >= 2 && c.column.index <= 4) c.cell.styles.halign = 'right'; },
      didDrawCell: c => { if (c.section === 'body' && c.column.index === 5 && typeof c.cell.raw === 'number') {
        doc.setFillColor(29, 158, 117); doc.rect(c.cell.x + 3, c.cell.y + c.cell.height / 2 - 3, Math.max(1, (c.cell.width - 6) * c.cell.raw), 6, 'F'); } }
    });
    y = doc.lastAutoTable.finalY + 28;
  });
  if (EXPORT.list) {
    const rows = recs(UI.month, ids).sort((a, b) => a.date.localeCompare(b.date)).map(r => [r.date, ent(r.entityId)?.name || '',
      fullName(r), r.note || '', acc(r.accountId)?.name || '', (r.type === 'income' ? '+' : '') + pdfRs(r.amount)]);
    doc.addPage(); doc.setFontSize(14); doc.setTextColor(30); doc.text('All entries', 40, 50);
    doc.autoTable({ startY: 60, head: [['Date', 'For', 'Header', 'Note', 'Account', 'Amount']], body: rows, theme: 'striped',
      styles: { fontSize: 8, cellPadding: 3 }, headStyles: { fillColor: green }, columnStyles: { 5: { halign: 'right' } } });
  }
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(150); doc.text('Page ' + i + ' of ' + n, W - 80, 820); }
  shareOrDownload(doc.output('blob'), 'Record-' + UI.month + '.pdf');
}

function exportExcel() {
  const ids = exportIds(); if (!ids) return;
  const wb = XLSX.utils.book_new(); const sum = [['Month', monthLabel(UI.month)], [],
    ['For', 'In or out', 'Header', 'This month (PKR)', 'Last month (PKR)', 'Change %']];
  ids.forEach(id => { const d = sectionData(UI.month, [id]); const name = ent(id).name;
    d.income.forEach(x => sum.push([name, 'In', x.h.name, x.now, x.prev, typeof pct(x.now, x.prev) === 'number' ? pct(x.now, x.prev) : '']));
    d.expense.forEach(x => { sum.push([name, 'Out', x.h.name + (x.h.saving ? ' (saved)' : ''), x.now, x.prev, typeof pct(x.now, x.prev) === 'number' ? pct(x.now, x.prev) : '']);
      x.subs.forEach(s => sum.push([name, 'Out detail', '   ' + s.name, s.now, s.prev, typeof pct(s.now, s.prev) === 'number' ? pct(s.now, s.prev) : ''])); });
    sum.push([name, 'Total in', '', d.t.in, d.p.in, '']); sum.push([name, 'Total out', '', d.t.out, d.p.out, '']);
    sum.push([name, 'Left in hand', '', d.t.in - d.t.out, d.p.in - d.p.out, '']); sum.push([]); });
  const ws1 = XLSX.utils.aoa_to_sheet(sum); ws1['!cols'] = [{ wch: 16 }, { wch: 12 }, { wch: 30 }, { wch: 18 }, { wch: 18 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, ws1, 'Summary');
  const list = [['Date', 'For', 'In or out', 'Header', 'Detail', 'Note', 'Account', 'Amount (PKR)', 'Receipt']];
  recs(UI.month, ids).sort((a, b) => a.date.localeCompare(b.date)).forEach(r => list.push([r.date, ent(r.entityId)?.name || '',
    r.type === 'income' ? 'In' : 'Out', hdr(r.headerId)?.name || '', r.subId ? subName(hdr(r.headerId), r.subId) : '', r.note || '', acc(r.accountId)?.name || '', r.amount, r.hasReceipt ? 'Yes' : 'No']));
  const ws2 = XLSX.utils.aoa_to_sheet(list); ws2['!cols'] = [{ wch: 12 }, { wch: 14 }, { wch: 9 }, { wch: 28 }, { wch: 26 }, { wch: 28 }, { wch: 18 }, { wch: 14 }, { wch: 8 }];
  XLSX.utils.book_append_sheet(wb, ws2, 'Entries');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  shareOrDownload(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'Record-' + UI.month + '.xlsx');
}

// ---------- Loans: money lent and borrowed (kept apart from monthly totals) ----------
const paid = l => (l.payments || []).reduce((s, p) => s + p.amount, 0);
const left = l => Math.max(0, l.amount - paid(l));
const openLoans = dir => (D.loans || []).filter(l => l.dir === dir && left(l) > 0);
function daysTo(d) { if (!d) return null; const [y, m, dd] = d.split('-').map(Number);
  const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((new Date(y, m - 1, dd) - t) / 86400000); }
function dueText(l) { const n = daysTo(l.due); if (n === null) return '<span class="muted">no return date</span>';
  if (n < 0) return `<span class="up">${-n} day${n === -1 ? '' : 's'} overdue</span>`;
  if (n === 0) return '<span class="up">due today</span>';
  return `<span class="${n <= 3 ? 'up' : 'muted'}">due ${dayLabel(l.due)}${n <= 3 ? ` (in ${n} day${n === 1 ? '' : 's'})` : ''}</span>`; }
function loanCard() {
  const a = openLoans('lent'), b = openLoans('borrowed');
  if (!a.length && !b.length) return `<button class="full" style="margin-bottom:12px;font-size:14px" onclick="UI.loanTab='lent';go('loans')">Lent or borrowed money? Keep track here</button>`;
  const late = [...a, ...b].filter(l => (daysTo(l.due) ?? 99) <= 0).length;
  const sum = list => list.reduce((s, l) => s + left(l), 0);
  return `<div class="card" style="cursor:pointer" onclick="go('loans')"><div class="row">
    <div><div class="small muted">Owed to me</div><div style="font-size:18px;font-weight:600">${rs(sum(a))}</div><div class="small muted">${a.length} ${a.length === 1 ? 'person' : 'people'}</div></div>
    <div style="text-align:right"><div class="small muted">I owe</div><div style="font-size:18px;font-weight:600">${rs(sum(b))}</div><div class="small muted">${b.length} open</div></div></div>
    ${late ? `<div class="small up" style="margin-top:6px">${late} due today or overdue</div>` : ''}</div>`;
}
function renderLoans() {
  UI.loanTab = UI.loanTab || 'lent';
  const dir = UI.loanTab, all = (D.loans || []).filter(l => l.dir === dir);
  const open = all.filter(l => left(l) > 0).sort((x, y) => (daysTo(x.due) ?? 9999) - (daysTo(y.due) ?? 9999) || x.date.localeCompare(y.date));
  const done = all.filter(l => left(l) <= 0).sort((x, y) => y.date.localeCompare(x.date));
  const item = l => `<div class="item" onclick="UI.loanId='${l.id}';go('loan')"><div><div>${esc(l.person)}</div>
    <div class="small muted">${dir === 'lent' ? 'Given' : 'Taken'} ${dayLabel(l.date)}${l.note ? ' · ' + esc(l.note) : ''}</div>
    <div class="small">${left(l) > 0 ? dueText(l) : '<span class="down">settled</span>'}</div></div>
    <div style="text-align:right"><div class="amt-out">${rs(left(l) > 0 ? left(l) : l.amount)}</div>${paid(l) > 0 && left(l) > 0 ? `<div class="small muted">of ${rs(l.amount)}</div>` : ''}</div></div>`;
  $('#app').innerHTML = `<div class="row"><h1>Lent and borrowed</h1>${eyeBtn()}</div>
  <p class="small muted" style="margin-top:-6px">A reminder list only. It doesn't change your monthly totals.</p>
  <div class="chips"><button class="chip ${dir === 'lent' ? 'on' : ''}" onclick="UI.loanTab='lent';render()">Owed to me</button>
    <button class="chip ${dir === 'borrowed' ? 'on' : ''}" onclick="UI.loanTab='borrowed';render()">I owe</button></div>
  <div class="stat" style="margin-bottom:12px"><div class="k">${dir === 'lent' ? 'Still expecting back' : 'Still to pay back'}</div><div class="v">${rs(open.reduce((s, l) => s + left(l), 0))}</div></div>
  <button class="primary full" onclick="UI.loanId=null;go('loan')">+ ${dir === 'lent' ? 'I lent money' : 'I borrowed money'}</button>
  <div class="card list" style="margin-top:12px">${open.map(item).join('') || `<div class="empty muted">${dir === 'lent' ? 'Nobody owes you anything right now.' : "You don't owe anyone right now."}</div>`}</div>
  ${done.length ? `<button class="full" onclick="UI.showDone=!UI.showDone;render()">${UI.showDone ? 'Hide' : 'Show'} settled (${done.length})</button>
    ${UI.showDone ? `<div class="card list" style="margin-top:10px">${done.map(item).join('')}</div>` : ''}` : ''}`;
}
function renderLoan() {
  const l = UI.loanId ? D.loans.find(x => x.id === UI.loanId) : null;
  if (!UI.loanForm || UI.loanForm.id !== (l ? l.id : null)) UI.loanForm = l ? { ...l, amount: String(l.amount) }
    : { id: null, dir: UI.loanTab || 'lent', person: '', amount: '', date: todayStr(), due: '', note: '' };
  const f = UI.loanForm, isLent = f.dir === 'lent';
  $('#app').innerHTML = `<h1>${l ? esc(l.person) : 'New record'}</h1>
  ${l ? `<div class="grid2" style="margin-bottom:12px"><div class="stat"><div class="k">${isLent ? 'Still owed to you' : 'Still to pay'}</div><div class="v">${rs(left(l))}</div></div>
    <div class="stat"><div class="k">${isLent ? 'Returned so far' : 'Paid so far'}</div><div class="v">${rs(paid(l))}</div></div></div>
    ${left(l) > 0 ? `<div class="card"><b>${isLent ? 'They returned some money' : 'I paid some back'}</b>
      <div class="grid2" style="margin-top:8px"><input id="payamt" inputmode="decimal" placeholder="${SHOWN ? 'Rs ' + Math.round(left(l)).toLocaleString('en-PK') : 'Amount'}"><input id="paydate" type="date" value="${todayStr()}"></div>
      <div class="err" id="e-pay"></div>
      <div class="grid2" style="margin-top:8px"><button onclick="addPayment(false)">Save amount</button><button class="primary" onclick="addPayment(true)">Fully returned</button></div></div>` : ''}
    ${(l.payments || []).length ? `<div class="card list"><div class="small muted">History</div>${l.payments.map(p => `<div class="item"><span>${dayLabel(p.date)}</span><span><span class="amt-in">${rs(p.amount)}</span>
      <button style="min-height:32px;padding:4px 8px;margin-left:6px;font-size:12px" onclick="delPayment('${p.id}')">Undo</button></span></div>`).join('')}</div>` : ''}
    <h2>Details</h2>` : `<div class="chips"><button class="chip ${isLent ? 'on' : ''}" onclick="UI.loanForm.dir='lent';render()">I lent money</button>
      <button class="chip ${!isLent ? 'on' : ''}" onclick="UI.loanForm.dir='borrowed';render()">I borrowed money</button></div>`}
  <label class="lbl">${isLent ? 'Who took it' : 'Who gave it'}</label>
  <input value="${esc(f.person)}" placeholder="Name" oninput="UI.loanForm.person=this.value;$('#e-lp').textContent=''" list="people"><div class="err" id="e-lp"></div>
  <datalist id="people">${[...new Set((D.loans || []).map(x => x.person))].map(p => `<option value="${esc(p)}">`).join('')}</datalist>
  <label class="lbl">Amount</label>
  <input inputmode="decimal" value="${esc(f.amount)}" placeholder="Rs 0" oninput="UI.loanForm.amount=this.value;$('#e-la').textContent=''"><div class="err" id="e-la"></div>
  <div class="grid2"><div><label class="lbl">${isLent ? 'Given on' : 'Taken on'}</label><input type="date" value="${f.date}" onchange="UI.loanForm.date=this.value"></div>
    <div><label class="lbl">${isLent ? 'Return by' : 'Pay back by'} (optional)</label><input type="date" value="${f.due || ''}" onchange="UI.loanForm.due=this.value"></div></div>
  <label class="lbl">Note (optional)</label><input value="${esc(f.note || '')}" placeholder="For car repair" oninput="UI.loanForm.note=this.value">
  <button class="${l ? '' : 'primary'} full" style="margin-top:14px" onclick="saveLoan()">${l ? 'Save changes' : 'Save'}</button>
  ${l ? `<button class="danger full" style="margin-top:10px" onclick="deleteLoan()">Delete this record</button>` : ''}
  <button class="full" style="margin-top:10px;border:none;background:none" onclick="UI.loanForm=null;go('loans')">Back</button>`;
}
function saveLoan() {
  const f = UI.loanForm, amount = parseFloat(String(f.amount).replace(/[^0-9.]/g, '')); let ok = true;
  if (!f.person.trim()) { $('#e-lp').textContent = 'Enter a name.'; ok = false; }
  if (!amount || amount <= 0) { $('#e-la').textContent = 'Enter an amount.'; ok = false; }
  if (!ok) return;
  D.loans = D.loans || [];
  const rec = { id: f.id || uid(), dir: f.dir, person: f.person.trim(), amount: Math.round(amount * 100) / 100, date: f.date || todayStr(),
    due: f.due || '', note: (f.note || '').trim(), payments: f.payments || [], created: f.created || new Date().toISOString() };
  const i = D.loans.findIndex(x => x.id === rec.id); if (i >= 0) D.loans[i] = rec; else D.loans.push(rec);
  save(); UI.loanForm = null; UI.loanTab = rec.dir; toast('Saved'); go('loans');
}
function addPayment(full) {
  const l = D.loans.find(x => x.id === UI.loanId); let amt = full ? left(l) : parseFloat(($('#payamt').value || '').replace(/[^0-9.]/g, ''));
  if (!amt || amt <= 0) { $('#e-pay').textContent = 'Enter the amount returned.'; return; }
  amt = Math.min(amt, left(l));
  (l.payments = l.payments || []).push({ id: uid(), date: $('#paydate').value || todayStr(), amount: Math.round(amt * 100) / 100 });
  save(); UI.loanForm = null; toast(left(l) > 0 ? 'Saved. ' + rs(left(l)) + ' still open' : 'Settled'); render();
}
function delPayment(pid) { const l = D.loans.find(x => x.id === UI.loanId); l.payments = l.payments.filter(p => p.id !== pid); save(); UI.loanForm = null; render(); }
function deleteLoan() { if (!confirm('Delete this record?')) return; D.loans = D.loans.filter(x => x.id !== UI.loanId); save(); UI.loanForm = null; toast('Deleted'); go('loans'); }

// ---------- Settings ----------
function renderSettings() {
  const s = S();
  const item = (name, hidden, actions) => `<div class="setitem ${hidden ? 'hidden' : ''}"><span class="name">${esc(name)}</span>${actions}</div>`;
  const hs = s.headers.filter(h => h.kind === UI.setKind && h.type === UI.setType);
  const hasBiz = s.entities.some(e => e.kind === 'business');
  $('#app').innerHTML = `<h1>Settings</h1>
  <div class="card"><h2 style="margin-top:0">Fixed payments and bill reminders</h2>
    <p class="small muted" style="margin-top:0">Bills that come every month. They show on Home 5 days before their date, and fill in with one tap when adding.</p>
    ${fixedList()}</div>
  <div class="card"><h2 style="margin-top:0">What you track</h2>
    ${s.entities.map(e => item(e.name + (e.kind === 'business' ? ' (business)' : ''), e.hidden,
      `<button onclick="renameItem('entities','${e.id}')">Rename</button><button onclick="toggleHide('entities','${e.id}')">${e.hidden ? 'Show' : 'Hide'}</button>`)).join('')}
    <div class="addrow"><input id="newent" placeholder="New business or project"><button onclick="addEntity('business')">Add</button></div>
    ${s.entities.some(e => e.kind === 'personal') ? '' : '<button class="full" style="margin-top:8px" onclick="addEntity(\'personal\')">Add Personal</button>'}
    <p class="small muted">Hidden ones keep their old records but disappear from screens.</p></div>
  <div class="card"><h2 style="margin-top:0">Headers</h2>
    <div class="chips">${hasBiz ? ['personal', 'business'].map(k => `<button class="chip ${UI.setKind === k ? 'on' : ''}" onclick="UI.setKind='${k}';render()">${k === 'personal' ? 'Personal' : 'Business'}</button>`).join('') : ''}
      ${['expense', 'income'].map(t => `<button class="chip ${UI.setType === t ? 'on' : ''}" onclick="UI.setType='${t}';render()">${t === 'expense' ? 'Expense' : 'Income'}</button>`).join('')}</div>
    ${hs.map(h => item(h.name + (h.saving ? ' (counts as saved)' : ''), h.hidden,
      `${h.type === 'expense' ? `<button onclick="UI.subOpen=UI.subOpen==='${h.id}'?null:'${h.id}';render()">Details (${(h.subs || []).filter(x => !x.hidden).length})</button>` : ''}<button onclick="renameItem('headers','${h.id}')">Rename</button>${h.type === 'expense' ? `<button onclick="toggleSaving('${h.id}')">${h.saving ? 'Not saving' : 'Saving'}</button>` : ''}<button onclick="toggleHide('headers','${h.id}')">${h.hidden ? 'Show' : 'Hide'}</button>`)
      + (UI.subOpen === h.id ? `<div class="subbox"><p class="small muted" style="margin:0 0 4px">Details under ${esc(h.name)} (optional when adding)</p>
        ${(h.subs || []).map(x => item(x.name, x.hidden, `<button onclick="renameSub('${h.id}','${x.id}')">Rename</button><button onclick="hideSub('${h.id}','${x.id}')">${x.hidden ? 'Show' : 'Hide'}</button>`)).join('')}
        <div class="addrow"><input id="newsub" placeholder="New detail"><button onclick="addSub('${h.id}')">Add</button></div></div>` : '')).join('')}
    <div class="addrow"><input id="newhdr" placeholder="New header"><button onclick="addHeader()">Add</button></div></div>
  <div class="card"><h2 style="margin-top:0">Payment accounts</h2>
    ${s.accounts.map(a => item(a.name, a.hidden, `<button onclick="renameItem('accounts','${a.id}')">Rename</button><button onclick="toggleHide('accounts','${a.id}')">${a.hidden ? 'Show' : 'Hide'}</button>`)).join('')}
    <div class="addrow"><input id="newacc2" placeholder="Name only, no numbers"><button onclick="addAccount()">Add</button></div></div>
  <div class="card"><h2 style="margin-top:0">Privacy</h2>
    <label class="check"><input type="checkbox" ${s.hideOnOpen !== false ? 'checked' : ''} onchange="S().hideOnOpen=this.checked;save()"> Hide amounts each time the app opens</label>
    <p class="small muted" style="margin:0">Tap the eye next to the month to show or hide amounts. They hide again when you leave the app. PDF and Excel files always show the real amounts.</p></div>
  <div class="card"><h2 style="margin-top:0">Backup</h2>
    <p class="small muted" style="margin-top:0">Last backup: ${s.lastBackup ? new Date(s.lastBackup).toLocaleDateString('en-GB') : 'never'}. Save the file to Google Drive or send it to yourself.</p>
    <label class="check"><input type="checkbox" id="withphotos"> Include receipt photos (makes a bigger file that only this app can open)</label>
    <button class="primary full" onclick="backupNow()">Back up now</button>
    <label class="lbl">Remind me</label>
    <select onchange="S().backupEvery=+this.value;save()">
      <option value="7" ${s.backupEvery === 7 ? 'selected' : ''}>Every week</option>
      <option value="30" ${s.backupEvery === 30 ? 'selected' : ''}>Every month</option></select>
    <label class="btn full" style="display:block;text-align:center;margin-top:12px">Restore from a backup file
      <input type="file" accept=".json,.xlsx,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" style="display:none" onchange="restoreFile(this.files[0])"></label></div>
  <div class="card"><h2 style="margin-top:0">Start over</h2>
    <p class="small muted" style="margin-top:0">Erases every record on this phone. Back up first.</p>
    <button class="danger full" onclick="eraseAll()">Erase everything</button></div>
  <p class="small muted" style="text-align:center">My Expenses v9. Your data never leaves this phone unless you export it.</p>`;
}
function renameItem(list, id) { const it = S()[list].find(x => x.id === id); const v = prompt('New name', it.name);
  if (v && v.trim()) { it.name = v.trim(); save(); render(); } }
function toggleHide(list, id) { const it = S()[list].find(x => x.id === id);
  if (list === 'entities' && !it.hidden && visEntities().length === 1) { alert('Keep at least one showing.'); return; }
  if (list === 'accounts' && !it.hidden && S().accounts.filter(a => !a.hidden).length === 1) { alert('Keep at least one account showing.'); return; }
  it.hidden = !it.hidden; save(); render(); }
function toggleSaving(id) { const h = hdr(id); h.saving = !h.saving; save(); render(); }
function renameSub(hid, sid) { const x = hdr(hid).subs.find(s => s.id === sid); const v = prompt('New name', x.name); if (v && v.trim()) { x.name = v.trim(); save(); render(); } }
function hideSub(hid, sid) { const x = hdr(hid).subs.find(s => s.id === sid); x.hidden = !x.hidden; save(); render(); }
function addSub(hid) { const v = $('#newsub').value.trim(); if (!v) return; const h = hdr(hid); (h.subs = h.subs || []).push({ id: uid(), name: v, hidden: false }); save(); render(); toast('Added'); }
function addEntity(kind) { const v = kind === 'personal' ? 'Personal' : $('#newent').value.trim(); if (!v) return;
  S().entities.push({ id: uid(), name: v, kind, hidden: false });
  if (kind === 'business' && S().backupEvery > 7) S().backupEvery = 7; save(); render(); toast('Added'); }
function addHeader() { const v = $('#newhdr').value.trim(); if (!v) return;
  S().headers.push({ id: uid(), name: v, kind: UI.setKind, type: UI.setType, hidden: false, saving: false, subs: [] }); save(); render(); toast('Added'); }
function addAccount() { const v = $('#newacc2').value.trim(); if (!v) return;
  S().accounts.push({ id: uid(), name: v, hidden: false }); save(); render(); toast('Added'); }

async function backupNow() {
  const withPhotos = $('#withphotos')?.checked; const out = { ...D, exported: new Date().toISOString() };
  if (withPhotos) { const all = await RDB.all(); out.receipts = {};
    for (const [k, b] of Object.entries(all)) out.receipts[k] = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); }); }
  S().lastBackup = new Date().toISOString(); save();
  if (withPhotos) { await shareOrDownload(new Blob([JSON.stringify(out)], { type: 'application/json' }), 'MyExpenses-backup-' + todayStr() + '.json'); render(); return; }
  const wb = XLSX.utils.book_new();
  const rows = [['Date', 'For', 'In or out', 'Header', 'Detail', 'Note', 'Account', 'Amount (PKR)']];
  D.records.slice().sort((a, b) => a.date.localeCompare(b.date)).forEach(r => rows.push([r.date, ent(r.entityId)?.name || '', r.type === 'income' ? 'In' : 'Out',
    hdr(r.headerId)?.name || '', r.subId ? subName(hdr(r.headerId), r.subId) : '', r.note || '', acc(r.accountId)?.name || '', r.amount]));
  const ws1 = XLSX.utils.aoa_to_sheet(rows); ws1['!cols'] = [{ wch: 12 }, { wch: 14 }, { wch: 9 }, { wch: 28 }, { wch: 26 }, { wch: 28 }, { wch: 18 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, ws1, 'All entries');
  const lr = [['Type', 'Person', 'Amount', 'Returned', 'Still open', 'Date', 'Return by', 'Note']];
  (D.loans || []).forEach(l => lr.push([l.dir === 'lent' ? 'I lent' : 'I borrowed', l.person, l.amount, paid(l), left(l), l.date, l.due || '', l.note || '']));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(lr), 'Lent and borrowed');
  const js = JSON.stringify(out), chunks = [['Do not edit this sheet. The app uses it to restore your data.']];
  for (let i = 0; i < js.length; i += 30000) chunks.push([js.slice(i, i + 30000)]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(chunks), 'Restore data');
  const bin = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  await shareOrDownload(new Blob([bin], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'MyExpenses-backup-' + todayStr() + '.xlsx');
  render();
}
async function restoreFile(file) {
  if (!file) return;
  let data; try {
    if (/\.xlsx$/i.test(file.name)) { const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' }); const ws = wb.Sheets['Restore data'];
      if (!ws) throw new Error('no data'); const a = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true });
      data = JSON.parse(a.slice(1).map(r => r[0] || '').join('')); }
    else data = JSON.parse(await file.text());
  } catch (e) { alert('That file could not be read. Use a backup file made by this app.'); return; }
  if (data.app !== 'my-expenses' || !data.settings || !Array.isArray(data.records)) { alert('That is not a My Expenses backup file.'); return; }
  if (D && !confirm('Replace everything on this phone with this backup (' + data.records.length + ' entries)?')) return;
  const receipts = data.receipts || {}; delete data.receipts; delete data.exported;
  D = migrate(data); save();
  for (const [k, url] of Object.entries(receipts)) { try { await RDB.put(k, await (await fetch(url)).blob()); } catch (e) { } }
  UI.view = 'home'; UI.entity = 'all'; render(); toast('Backup restored');
}
async function eraseAll() {
  if (!confirm('Erase every record on this phone?')) return;
  if (prompt('Type ERASE to confirm') !== 'ERASE') return;
  localStorage.removeItem(KEY); try { await RDB.clear(); } catch (e) { }
  D = null; SETUP = { personal: true, businesses: [], accounts: START.accounts.slice() }; render();
}

applyFamilyLink();
render();
