/* My Expenses — offline monthly income and expense record.
   All data stays on this phone (browser storage). Nothing is sent anywhere. */
'use strict';

// ---------- Starting lists (all editable inside the app) ----------
const START = {
  personalExpense: ['Groceries and household', 'Food and dining out', 'Housing and home',
    'Utilities and communication', 'Vehicle and transport', 'Personal and lifestyle', 'Education',
    'Health', 'Family support', 'Zakat, sadaqah and giving', 'Loan repayments', 'Miscellaneous',
    'Savings and investments'],
  personalIncome: ['Salary', 'Other income'],
  businessExpense: ['Advertising and promotion', 'Team pay and salaries', 'Printing and production',
    'Events and sessions', 'Software and subscriptions', 'Content and design', 'Inventory and stock',
    'Travel and transport', 'Office and utilities', 'Professional fees and taxes', 'Other business'],
  businessIncome: ['Sales', 'Fees and services', 'Other income'],
  accounts: ['Cash', 'Bank account', 'Debit or credit card', 'Mobile wallet']
};
const SAVING_NAME = 'Savings and investments';
const KEY = 'myexpenses_data_v1';

// ---------- Small helpers ----------
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const todayStr = () => new Date().toLocaleDateString('en-CA');
const thisMonth = () => todayStr().slice(0, 7);
const rs = n => 'Rs ' + Math.round(n || 0).toLocaleString('en-PK');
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
let D = load();
function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw); } catch (e) { }
  return null;
}
function save() { localStorage.setItem(KEY, JSON.stringify(D)); }
function freshData(entities, accounts) {
  const headers = [];
  const add = (names, kind, type) => names.forEach(n => headers.push({ id: uid(), name: n, kind, type, hidden: false, saving: n === SAVING_NAME }));
  add(START.personalExpense, 'personal', 'expense'); add(START.personalIncome, 'personal', 'income');
  add(START.businessExpense, 'business', 'expense'); add(START.businessIncome, 'business', 'income');
  return {
    app: 'my-expenses', version: 1,
    settings: {
      entities, headers,
      accounts: accounts.map(n => ({ id: uid(), name: n, hidden: false })),
      backupEvery: entities.some(e => e.kind === 'business') ? 7 : 30,
      lastBackup: null, created: todayStr()
    },
    records: [], last: {}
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
const acc = id => S().accounts.find(a => a.id === id);
const visEntities = () => S().entities.filter(e => !e.hidden);
const multi = () => visEntities().length > 1;
function recs(month, entityIds) {
  return D.records.filter(r => r.date.slice(0, 7) === month && (!entityIds || entityIds.includes(r.entityId)));
}
function totals(month, entityIds) {
  const t = { in: 0, out: 0, saved: 0, byHeader: {} };
  recs(month, entityIds).forEach(r => {
    if (r.type === 'income') t.in += r.amount; else { t.out += r.amount; if (hdr(r.headerId)?.saving) t.saved += r.amount; }
    t.byHeader[r.headerId] = (t.byHeader[r.headerId] || 0) + r.amount;
  });
  return t;
}
function filterIds() { return UI.entity === 'all' ? visEntities().map(e => e.id) : [UI.entity]; }
function backupDue() {
  if (!D.records.length) return false;
  if (!S().lastBackup) return true;
  return (Date.now() - new Date(S().lastBackup).getTime()) / 86400000 >= S().backupEvery;
}

// ---------- UI state and navigation ----------
const UI = { view: 'home', month: thisMonth(), entity: 'all', editId: null, search: '',
  form: null, setKind: 'personal', setType: 'expense', back: 'home' };

function go(view, opts = {}) {
  if (view === 'add') { UI.back = UI.view === 'add' ? UI.back : UI.view; UI.editId = opts.id || null; UI.form = null; }
  UI.view = view; render(); window.scrollTo(0, 0);
}
function setMonth(d) { UI.month = shiftMonth(UI.month, d); render(); }
function setEntity(id) { UI.entity = id; render(); }

function render() {
  if (!D) { renderSetup(); $('#nav').innerHTML = ''; return; }
  if (UI.entity !== 'all' && !visEntities().some(e => e.id === UI.entity)) UI.entity = 'all';
  const views = { home: renderHome, entries: renderEntries, add: renderAdd, report: renderReport, settings: renderSettings };
  (views[UI.view] || renderHome)();
  renderNav();
}
function renderNav() {
  const b = (v, ic, label, cls = '') => `<button class="${cls} ${UI.view === v ? 'on' : ''}" onclick="go('${v}')"><span class="ic">${ic}</span>${label}</button>`;
  $('#nav').innerHTML = b('home', '⌂', 'Home') + b('entries', '☰', 'Entries') + b('add', '+', 'Add', 'add') + b('report', '▤', 'Report') + b('settings', '⚙', 'Settings');
}
const monthBar = () => `<div class="monthbar"><button class="iconbtn" aria-label="Previous month" onclick="setMonth(-1)">‹</button>
  <b>${monthLabel(UI.month)}</b><button class="iconbtn" aria-label="Next month" onclick="setMonth(1)">›</button></div>`;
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
    <input type="file" accept=".json,application/json" style="display:none" onchange="restoreFile(this.files[0])"></label>`;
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
function blankForm() {
  const ents = visEntities();
  const entityId = (UI.entity !== 'all' && UI.entity) || (D.last.entityId && ent(D.last.entityId) && !ent(D.last.entityId).hidden ? D.last.entityId : ents[0]?.id);
  const accountId = D.last.accountId && acc(D.last.accountId) && !acc(D.last.accountId).hidden ? D.last.accountId : S().accounts.find(a => !a.hidden)?.id;
  return { type: 'expense', amount: '', entityId, headerId: null, accountId, date: todayStr(), note: '', receipt: null, hadReceipt: false, removeReceipt: false };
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
  <input class="amount" id="amt" inputmode="decimal" placeholder="Rs 0" value="${esc(f.amount)}" oninput="UI.form.amount=this.value;$('#e-amt').textContent=''">
  <div class="err" id="e-amt"></div>
  ${multi() || (UI.editId && visEntities().length !== S().entities.length) ? `<label class="lbl">For</label><div class="chips">${S().entities.filter(e => !e.hidden || e.id === f.entityId).map(e =>
    `<button class="chip ${f.entityId === e.id ? 'on' : ''}" onclick="formSet('entityId','${e.id}')">${esc(e.name)}</button>`).join('')}</div>` : ''}
  <label class="lbl">Header</label>
  <div class="chips">${hs.map(h => `<button class="chip ${f.headerId === h.id ? 'on' : ''}" onclick="formSet('headerId','${h.id}')">${esc(h.name)}</button>`).join('')}</div>
  <div class="err" id="e-hdr"></div>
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
}
function formSet(k, v) { UI.form[k] = v; if (k === 'type' || k === 'entityId') UI.form.headerId = null; renderAdd(); }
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
    headerId: f.headerId, accountId: f.accountId, date: f.date || todayStr(), note: f.note.trim(),
    hasReceipt: !!f.receipt || (f.hadReceipt && !f.removeReceipt), updated: new Date().toISOString() };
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
  const list = recs(UI.month, filterIds()).filter(r => !q || [hdr(r.headerId)?.name, r.note, acc(r.accountId)?.name, ent(r.entityId)?.name, String(r.amount)]
    .join(' ').toLowerCase().includes(q)).sort((a, b) => b.date.localeCompare(a.date) || (b.created || '').localeCompare(a.created || ''));
  const outT = list.filter(r => r.type === 'expense').reduce((s, r) => s + r.amount, 0);
  const inT = list.filter(r => r.type === 'income').reduce((s, r) => s + r.amount, 0);
  let html = '', day = '';
  list.forEach(r => {
    if (r.date !== day) { day = r.date; html += `<div class="dayhead">${dayLabel(day)}</div>`; }
    const sub = [r.note, multi() ? ent(r.entityId)?.name : '', acc(r.accountId)?.name, r.hasReceipt ? 'receipt' : ''].filter(Boolean).map(esc).join(' · ');
    html += `<div class="item" onclick="go('add',{id:'${r.id}'})"><div><div>${esc(hdr(r.headerId)?.name || 'Unknown')}</div><div class="small muted">${sub}</div></div>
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
  const lines = [...ids].map(id => ({ h: hdr(id), now: t.byHeader[id] || 0, prev: p.byHeader[id] || 0 })).filter(x => x.h);
  return { t, p, income: lines.filter(x => x.h.type === 'income').sort((a, b) => b.now - a.now),
    expense: lines.filter(x => x.h.type === 'expense').sort((a, b) => b.now - a.now) };
}
function sectionHtml(title, d) {
  const row = (x, inc) => `<tr><td>${esc(x.h.name)}</td><td class="n">${rs(x.now)}</td><td class="n small">${pctHtml(pct(x.now, x.prev), inc)}</td></tr>`;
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
  if (UI.entity === 'all' && multi()) html += sectionHtml('All together', sectionData(UI.month, ids));
  ids.forEach(id => { html += sectionHtml(ent(id).name, sectionData(UI.month, [id])); });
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
    d.expense.forEach(x => body.push(['Out', x.h.name + (x.h.saving ? ' (saved)' : ''), pdfRs(x.now), pdfRs(x.prev), pdfPct(x.now, x.prev), x.now / maxOut]));
    doc.autoTable({
      startY: y + 4, head: [['', 'Header', 'This month', 'Last month', 'Change', '']], body,
      foot: [['', 'Total in', pdfRs(d.t.in), pdfRs(d.p.in), pdfPct(d.t.in, d.p.in), ''],
             ['', 'Total out' + (d.t.saved ? ' (incl. ' + pdfRs(d.t.saved) + ' saved)' : ''), pdfRs(d.t.out), pdfRs(d.p.out), pdfPct(d.t.out, d.p.out), ''],
             ['', 'Left in hand', pdfRs(d.t.in - d.t.out), pdfRs(d.p.in - d.p.out), '', '']],
      theme: 'grid', styles: { fontSize: 9, cellPadding: 4 }, headStyles: { fillColor: green }, footStyles: { fillColor: [225, 245, 238], textColor: 20 },
      columnStyles: { 0: { cellWidth: 28 }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right', cellWidth: 46 }, 5: { cellWidth: 80 } },
      didParseCell: c => { if (c.section === 'body' && c.column.index === 5) c.cell.text = '';
        if (c.section === 'foot' && c.column.index >= 2 && c.column.index <= 4) c.cell.styles.halign = 'right'; },
      didDrawCell: c => { if (c.section === 'body' && c.column.index === 5 && typeof c.cell.raw === 'number') {
        doc.setFillColor(29, 158, 117); doc.rect(c.cell.x + 3, c.cell.y + c.cell.height / 2 - 3, Math.max(1, (c.cell.width - 6) * c.cell.raw), 6, 'F'); } }
    });
    y = doc.lastAutoTable.finalY + 28;
  });
  if (EXPORT.list) {
    const rows = recs(UI.month, ids).sort((a, b) => a.date.localeCompare(b.date)).map(r => [r.date, ent(r.entityId)?.name || '',
      hdr(r.headerId)?.name || '', r.note || '', acc(r.accountId)?.name || '', (r.type === 'income' ? '+' : '') + pdfRs(r.amount)]);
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
    d.expense.forEach(x => sum.push([name, 'Out', x.h.name + (x.h.saving ? ' (saved)' : ''), x.now, x.prev, typeof pct(x.now, x.prev) === 'number' ? pct(x.now, x.prev) : '']));
    sum.push([name, 'Total in', '', d.t.in, d.p.in, '']); sum.push([name, 'Total out', '', d.t.out, d.p.out, '']);
    sum.push([name, 'Left in hand', '', d.t.in - d.t.out, d.p.in - d.p.out, '']); sum.push([]); });
  const ws1 = XLSX.utils.aoa_to_sheet(sum); ws1['!cols'] = [{ wch: 16 }, { wch: 12 }, { wch: 30 }, { wch: 18 }, { wch: 18 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, ws1, 'Summary');
  const list = [['Date', 'For', 'In or out', 'Header', 'Note', 'Account', 'Amount (PKR)', 'Receipt']];
  recs(UI.month, ids).sort((a, b) => a.date.localeCompare(b.date)).forEach(r => list.push([r.date, ent(r.entityId)?.name || '',
    r.type === 'income' ? 'In' : 'Out', hdr(r.headerId)?.name || '', r.note || '', acc(r.accountId)?.name || '', r.amount, r.hasReceipt ? 'Yes' : 'No']));
  const ws2 = XLSX.utils.aoa_to_sheet(list); ws2['!cols'] = [{ wch: 12 }, { wch: 14 }, { wch: 9 }, { wch: 28 }, { wch: 28 }, { wch: 18 }, { wch: 14 }, { wch: 8 }];
  XLSX.utils.book_append_sheet(wb, ws2, 'Entries');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  shareOrDownload(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'Record-' + UI.month + '.xlsx');
}

// ---------- Settings ----------
function renderSettings() {
  const s = S();
  const item = (name, hidden, actions) => `<div class="setitem ${hidden ? 'hidden' : ''}"><span class="name">${esc(name)}</span>${actions}</div>`;
  const hs = s.headers.filter(h => h.kind === UI.setKind && h.type === UI.setType);
  const hasBiz = s.entities.some(e => e.kind === 'business');
  $('#app').innerHTML = `<h1>Settings</h1>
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
      `<button onclick="renameItem('headers','${h.id}')">Rename</button>${h.type === 'expense' ? `<button onclick="toggleSaving('${h.id}')">${h.saving ? 'Not saving' : 'Saving'}</button>` : ''}<button onclick="toggleHide('headers','${h.id}')">${h.hidden ? 'Show' : 'Hide'}</button>`)).join('')}
    <div class="addrow"><input id="newhdr" placeholder="New header"><button onclick="addHeader()">Add</button></div></div>
  <div class="card"><h2 style="margin-top:0">Payment accounts</h2>
    ${s.accounts.map(a => item(a.name, a.hidden, `<button onclick="renameItem('accounts','${a.id}')">Rename</button><button onclick="toggleHide('accounts','${a.id}')">${a.hidden ? 'Show' : 'Hide'}</button>`)).join('')}
    <div class="addrow"><input id="newacc2" placeholder="Name only, no numbers"><button onclick="addAccount()">Add</button></div></div>
  <div class="card"><h2 style="margin-top:0">Backup</h2>
    <p class="small muted" style="margin-top:0">Last backup: ${s.lastBackup ? new Date(s.lastBackup).toLocaleDateString('en-GB') : 'never'}. Save the file to Google Drive or send it to yourself.</p>
    <label class="check"><input type="checkbox" id="withphotos"> Include receipt photos (bigger file)</label>
    <button class="primary full" onclick="backupNow()">Back up now</button>
    <label class="lbl">Remind me</label>
    <select onchange="S().backupEvery=+this.value;save()">
      <option value="7" ${s.backupEvery === 7 ? 'selected' : ''}>Every week</option>
      <option value="30" ${s.backupEvery === 30 ? 'selected' : ''}>Every month</option></select>
    <label class="btn full" style="display:block;text-align:center;margin-top:12px">Restore from a backup file
      <input type="file" accept=".json,application/json" style="display:none" onchange="restoreFile(this.files[0])"></label></div>
  <div class="card"><h2 style="margin-top:0">Start over</h2>
    <p class="small muted" style="margin-top:0">Erases every record on this phone. Back up first.</p>
    <button class="danger full" onclick="eraseAll()">Erase everything</button></div>
  <p class="small muted" style="text-align:center">My Expenses v1. Your data never leaves this phone unless you export it.</p>`;
}
function renameItem(list, id) { const it = S()[list].find(x => x.id === id); const v = prompt('New name', it.name);
  if (v && v.trim()) { it.name = v.trim(); save(); render(); } }
function toggleHide(list, id) { const it = S()[list].find(x => x.id === id);
  if (list === 'entities' && !it.hidden && visEntities().length === 1) { alert('Keep at least one showing.'); return; }
  if (list === 'accounts' && !it.hidden && S().accounts.filter(a => !a.hidden).length === 1) { alert('Keep at least one account showing.'); return; }
  it.hidden = !it.hidden; save(); render(); }
function toggleSaving(id) { const h = hdr(id); h.saving = !h.saving; save(); render(); }
function addEntity(kind) { const v = kind === 'personal' ? 'Personal' : $('#newent').value.trim(); if (!v) return;
  S().entities.push({ id: uid(), name: v, kind, hidden: false });
  if (kind === 'business' && S().backupEvery > 7) S().backupEvery = 7; save(); render(); toast('Added'); }
function addHeader() { const v = $('#newhdr').value.trim(); if (!v) return;
  S().headers.push({ id: uid(), name: v, kind: UI.setKind, type: UI.setType, hidden: false, saving: false }); save(); render(); toast('Added'); }
function addAccount() { const v = $('#newacc2').value.trim(); if (!v) return;
  S().accounts.push({ id: uid(), name: v, hidden: false }); save(); render(); toast('Added'); }

async function backupNow() {
  const withPhotos = $('#withphotos')?.checked; const out = { ...D, exported: new Date().toISOString() };
  if (withPhotos) { const all = await RDB.all(); out.receipts = {};
    for (const [k, b] of Object.entries(all)) out.receipts[k] = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); }); }
  S().lastBackup = new Date().toISOString(); save();
  await shareOrDownload(new Blob([JSON.stringify(out)], { type: 'application/json' }), 'MyExpenses-backup-' + todayStr() + '.json');
  render();
}
async function restoreFile(file) {
  if (!file) return;
  let data; try { data = JSON.parse(await file.text()); } catch (e) { alert('That file could not be read.'); return; }
  if (data.app !== 'my-expenses' || !data.settings || !Array.isArray(data.records)) { alert('That is not a My Expenses backup file.'); return; }
  if (D && !confirm('Replace everything on this phone with this backup (' + data.records.length + ' entries)?')) return;
  const receipts = data.receipts || {}; delete data.receipts; delete data.exported;
  D = data; save();
  for (const [k, url] of Object.entries(receipts)) { try { await RDB.put(k, await (await fetch(url)).blob()); } catch (e) { } }
  UI.view = 'home'; UI.entity = 'all'; render(); toast('Backup restored');
}
async function eraseAll() {
  if (!confirm('Erase every record on this phone?')) return;
  if (prompt('Type ERASE to confirm') !== 'ERASE') return;
  localStorage.removeItem(KEY); try { await RDB.clear(); } catch (e) { }
  D = null; SETUP = { personal: true, businesses: [], accounts: START.accounts.slice() }; render();
}

render();
