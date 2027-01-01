'use strict';

// ---------- small helpers ----------
const $app = document.getElementById('app');
const state = { pub: { orgName: 'Delivery Team', sessions: ['FULL', 'AM', 'PM'], maxHelpers: 8 }, me: null, tab: 'today', admin: null, from: null, to: null };
const SESSION_NAMES = { FULL: 'Full day', AM: 'Morning', PM: 'Afternoon', EVE: 'Evening' };
const ROLE_NAMES = { helper: 'Helper', installer: 'Installation person', both: 'Helper + Installation', leader: 'Team leader (assembly)', fableader: 'Fab team leader', fabhelper: 'Fab helper', fabmanager: 'Fab manager (gives machines to fab leaders)', bendleader: 'Bending leader', bendmanager: 'Bending admin (gives machines to bending leaders)', bendcompany: 'Company bending employee (payroll)', bendcoleader: 'Company bending team leader (payroll)' };

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function api(path, opts = {}) {
  const res = await fetch('/api' + path, {
    method: opts.method || 'GET',
    headers: opts.body ? { 'Content-Type': 'application/json' } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: 'same-origin',
  });
  let data = {};
  try { data = await res.json(); } catch { /* empty */ }
  if (res.status === 401 && path !== '/login') { state.me = null; render(); throw new Error(data.error || 'Please log in'); }
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function toast(msg, bad) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast' + (bad ? ' bad' : '');
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), 3200);
}

function dateObj(d) { return new Date(d + 'T00:00:00Z'); }
function fmtDate(d, opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return dateObj(d).toLocaleDateString('en-IN', { ...opts, timeZone: 'UTC' });
}
function addDays(d, n) { const x = dateObj(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
function telLink(phone, label) {
  if (!phone) return '';
  return `<a href="tel:${esc(phone.replace(/[^\d+]/g, ''))}">${esc(label || phone)}</a>`;
}
function roleBadge(role) {
  if (role === 'leader') return '<span class="badge warn">👷 Team leader</span>';
  if (role === 'fableader') return '<span class="badge warn">🏭 Fab leader</span>';
  if (role === 'fabhelper') return '<span class="badge w2">🏭 Fab helper</span>';
  if (role === 'fabmanager') return '<span class="badge bad">🏭 Fab manager</span>';
  if (role === 'bendleader') return '<span class="badge warn">🔩 Bending leader</span>';
  if (role === 'bendmanager') return '<span class="badge bad">🔩 Bending admin</span>';
  if (role === 'bendcompany') return '<span class="badge w4">🏢 Company bending</span>';
  if (role === 'bendcoleader') return '<span class="badge w4">🏢 Company bending leader</span>';
  return role === 'installer' ? '<span class="badge w3">Installation</span>' : role === 'both' ? '<span class="badge w4">Helper + Install</span>' : '<span class="badge w2">Helper</span>';
}
function needText(d) {
  if (d.type === 'loading') return `${d.helpersNeeded} person${d.helpersNeeded > 1 ? 's' : ''} for loading / unloading`;
  const parts = [];
  if (d.installation) parts.push(d.type === 'service' ? 'service person' : 'installation person');
  if (d.helpersNeeded) parts.push(`${d.helpersNeeded} helper${d.helpersNeeded > 1 ? 's' : ''}`);
  return parts.join(' + ') + ((d.onlyUnitNames || []).length ? ` · 👥 only from ${d.onlyUnitNames.join(', ')}` : '');
}
function placeName(t, d) {
  if (t.extra) return 'Emergency';
  if (t.role === 'loader') return `Person ${t.slot + 1}`;
  if (t.role === 'installer') return d && d.type === 'service' ? 'Service' : 'Installation';
  return `Helper ${t.slot + 1}`;
}
function mapLink(address) {
  return address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` : '';
}

const modal = document.getElementById('modal');
const modalBody = document.getElementById('modal-body');
function openModal(html, onSubmit) {
  modalBody.innerHTML = html;
  modalBody.onsubmit = async (e) => {
    const btn = e.submitter;
    if (btn && btn.value === 'cancel') return; // let dialog close
    e.preventDefault();
    const err = modalBody.querySelector('.error');
    if (err) err.remove();
    try {
      if (btn) btn.disabled = true;
      await onSubmit(new FormData(modalBody), modalBody);
      modal.close();
    } catch (ex) {
      modalBody.querySelector('.actions').insertAdjacentHTML('beforebegin', `<div class="error">${esc(ex.message)}</div>`);
    } finally {
      if (btn) btn.disabled = false;
    }
  };
  modal.showModal();
}

// ---------- boot ----------
async function boot() {
  try { state.pub = await api('/public'); } catch { /* keep defaults */ }
  document.title = state.pub.orgName;
  try { state.me = await api('/me'); } catch { state.me = null; }
  render();
}

function render() {
  if (!state.me || !state.me.role) return renderLogin();
  if (state.me.role === 'admin') return renderAdmin();
  if (state.me.role === 'unit') return renderUnit();
  if (state.me.role === 'staff') return renderStaff();
  if (state.me.role === 'dispatch') return renderDispatch();
  if (state.me.role === 'painting') return renderPainting();
}

function topbar(subtitle) {
  return `<div class="topbar">
    <div><div class="title">${esc(state.pub.orgName)}</div><div class="who">${esc(subtitle)}</div></div>
    <div class="spacer"></div>
    <button id="logout">Log out</button>
  </div>`;
}
function bindLogout() {
  document.getElementById('logout').onclick = async () => {
    await api('/logout', { method: 'POST' }).catch(() => {});
    state.me = null;
    state.admin = null;
    render();
  };
}

// ---------- login ----------
function renderLogin(role = localStorageGet('role') || 'unit') {
  const labels = { dispatch: 'Dispatch login ID', painting: 'Painting login ID', bend: 'Bending login ID (bending admin / bending leader / company bending employee)', fab: 'Fab login ID (fab manager / fab team leader / fab helper)', unit: 'Unit login ID', staff: 'Your login ID (helpers, installation persons, team leaders, fab – as given by admin)', admin: 'Admin username' };
  $app.innerHTML = `<div class="login">
    <div class="brand"><div class="logo">🚚</div><h1>${esc(state.pub.orgName)}</h1><div class="muted">Delivery helpers &amp; installation team</div></div>
    <div class="card">
      <div class="role-switch">
        <button type="button" data-role="unit" class="${role === 'unit' ? 'on' : ''}"><span>🏢</span>Unit</button>
        <button type="button" data-role="staff" class="${role === 'staff' ? 'on' : ''}"><span>🧰</span>Helper / Team leader</button>
        <button type="button" data-role="dispatch" class="${role === 'dispatch' ? 'on' : ''}"><span>🚚</span>Dispatch</button>
        <button type="button" data-role="bend" class="${role === 'bend' ? 'on' : ''}"><span>🔩</span>Bending</button>
        <button type="button" data-role="fab" class="${role === 'fab' ? 'on' : ''}"><span>🏭</span>Fab</button>
        <button type="button" data-role="painting" class="${role === 'painting' ? 'on' : ''}"><span>🎨</span>Painting</button>
        <button type="button" data-role="admin" class="${role === 'admin' ? 'on' : ''}"><span>🔑</span>Admin</button>
      </div>
      <form id="login-form">
        <label>${labels[role]}</label>
        <input name="username" autocomplete="username" autocapitalize="none" required>
        <label>Password${['staff', 'fab', 'bend'].includes(role) ? ' / PIN' : ''}</label>
        <div class="pw-wrap"><input name="password" id="login-pw" type="password" autocomplete="current-password" required><button type="button" class="pw-eye" id="pw-eye" aria-label="Show password">👁 Show</button></div>
        <button class="primary" type="submit">Log in</button>
      </form>
    </div>
    <p class="muted small" style="text-align:center">Ask your admin for your login ID and password.</p>
  </div>
  <div class="card pub-find"><h3 style="margin:0 0 6px">🔍 Find a machine <span class="small muted">(no login needed)</span></h3>
      <div class="row" style="flex-wrap:nowrap"><input id="pub-find" autocomplete="off" placeholder="type a model no. e.g. FT24BK" style="flex:2"><select id="pub-unit" style="flex:1;min-width:120px"><option value="">All units</option></select></div>
      <div class="small muted" style="margin-top:4px">Type a model no., or choose a unit to see everything in it.</div>
      <div id="pub-find-out" class="small" style="margin-top:8px"></div>
  </div>
  <p class="muted small" style="text-align:center;opacity:.7">Version ${esc(state.pub.version || '')}</p>`;
  $app.querySelectorAll('[data-role]').forEach((b) => (b.onclick = () => { localStorageSet('role', b.dataset.role); renderLogin(b.dataset.role); }));
  // 👁 Show / Hide the password so a wrong entry can be seen and corrected
  document.getElementById('pw-eye').onclick = () => {
    const pw = document.getElementById('login-pw');
    const show = pw.type === 'password';
    pw.type = show ? 'text' : 'password';
    document.getElementById('pw-eye').textContent = show ? '🙈 Hide' : '👁 Show';
    pw.focus();
  };
  // public search: where is a model (fab / painting / assembly / godown) per unit
  let findTimer = null;
  const unitSel = document.getElementById('pub-unit');
  api('/public/find?q=').then((r) => { unitSel.innerHTML += (r.units || []).map((u) => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join(''); }).catch(() => {});
  const runFind = () => {
    clearTimeout(findTimer);
    const q = document.getElementById('pub-find').value.trim();
    const unitId = unitSel.value;
    const out = document.getElementById('pub-find-out');
    if (q.replace(/[^a-z0-9]/gi, '').length < 2 && !unitId) { out.innerHTML = ''; return; }
    findTimer = setTimeout(async () => {
      try {
        const r = await api('/public/find?q=' + encodeURIComponent(q) + '&unitId=' + encodeURIComponent(unitId));
        const n = (v) => (v ? `<b>${v}</b>` : '<span class="muted">–</span>');
        // names of who is doing it, e.g. "👷 Amim × 4"
        const names = (o) => Object.entries(o || {}).map(([k, c]) => `<div class="small" style="white-space:${k.startsWith('👤') ? 'normal;min-width:140px' : 'nowrap'}">${k.startsWith('🎨') || k.startsWith('🏢') || k.startsWith('⏳') || k.startsWith('👤') ? '' : '👷 '}${esc(k)}${c > 1 ? ` × ${c}` : ''}</div>`).join('');
        const cell = (main, sub, who) => `<td class="num">${n(main)}${sub ? `<div class="muted">${sub}</div>` : ''}${names(who)}</td>`;
        const tot = (u) => (u.bending || 0) + u.fabNotStarted + u.inFab + u.paintComing + u.inPainting + u.arrived + u.notStarted + u.assembling + u.godown;
        // a Total row per model when it is in more than one unit
        const sumRow = (m) => { if (m.units.length < 2) return ''; const S = (f) => m.units.reduce((t, u) => t + f(u), 0);
          return `<tr style="background:var(--soft,#f4f7fb)"><td><b>Total</b></td><td class="num"><b>${S((u) => u.bending || 0)}</b></td><td class="num"><b>${S((u) => u.fabNotStarted + u.inFab)}</b></td><td class="num"><b>${S((u) => u.paintComing + u.inPainting)}</b></td><td class="num"><b>${S((u) => u.arrived + u.notStarted + u.assembling)}</b></td><td class="num"><b>${S((u) => u.godown)}</b></td><td class="num"><b>${S(tot)}</b></td></tr>`; };
        const rows = r.models.flatMap((m) => [...m.units.map((u, k) => `<tr>${k === 0 ? `<td rowspan="${m.units.length + (m.units.length > 1 ? 1 : 0)}"><b>${esc(m.model)}</b></td>` : ''}<td>${esc(u.unit)}</td>
            ${cell(u.bending || 0, '', (u.who || {}).bend)}
            ${cell(u.fabNotStarted + u.inFab, u.inFab ? `${u.inFab} in fab` : '', (u.who || {}).fab)}
            ${cell(u.paintComing + u.inPainting, u.paintComing ? `${u.paintComing} coming` : '', (u.who || {}).paint)}
            ${cell(u.arrived + u.notStarted + u.assembling, [u.assembling ? `${u.assembling} assembling` : '', u.arrived ? `${u.arrived} arrived` : ''].filter(Boolean).join('<br>'), (u.who || {}).asm)}
            ${cell(u.godown, u.booked ? `${u.booked} booked` : '', (u.who || {}).booked)}
            <td class="num"><b>${tot(u)}</b></td></tr>`), sumRow(m)]);
        out.innerHTML = r.models.length ? `<div class="table-wrap"><table><thead><tr><th>Model no.</th><th>Unit</th><th class="num">🔩 Bending</th><th class="num">🏭 Fab</th><th class="num">🎨 Painting</th><th class="num">🛠️ Assembly</th><th class="num">🏬 Godown</th><th class="num">Total</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`
          : '<span class="muted">No machine of this model in fab, painting, assembly or godown.</span>';
      } catch (ex) { out.textContent = ex.message; }
    }, 300);
  };
  document.getElementById('pub-find').oninput = runFind;
  unitSel.onchange = runFind;
  const form = document.getElementById('login-form');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const old = form.querySelector('.error');
    if (old) old.remove();
    try {
      // fab team leaders / helpers are people (staff) with a fab role
      await api('/login', { method: 'POST', body: { role: role === 'fab' || role === 'bend' ? 'staff' : role, section: role, username: fd.get('username'), password: fd.get('password') } });
      state.me = await api('/me');
      state.tab = 'today';
      render();
    } catch (ex) {
      form.insertAdjacentHTML('beforeend', `<div class="error">${esc(ex.message)}</div>`);
    }
  };
}
function localStorageGet(k) { try { return localStorage.getItem('wd_' + k); } catch { return null; } }
function localStorageSet(k, v) { try { localStorage.setItem('wd_' + k, v); } catch { /* ignore */ } }

// ---------- delivery card (shared by admin / unit / staff) ----------
function fmtTime(iso) {
  return iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
}
function fmtDur(ms) {
  if (ms == null || ms < 0) return '';
  const m = Math.round(ms / 60000);
  if (m < 60) return m + ' min';
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}
const durBetween = (a, b) => (a && b ? new Date(b) - new Date(a) : null);
const isOpenJob = (d) => d.status === 'planned' || d.status === 'started';
const jobName = (d) => (d.type === 'service' ? 'Service' : d.type === 'loading' ? 'Loading / Unloading' : 'Delivery');

function statusBadge(d, today) {
  if (d.status === 'cancelled') return '<span class="badge">Cancelled</span>';
  if (d.status === 'done') return '<span class="badge ok">✓ Completed</span>';
  if (d.status === 'started') return '<span class="badge w4">🚚 Started</span>';
  if (d.date < today) return '<span class="badge warn">Not marked completed</span>';
  return d.open ? `<span class="badge bad">${d.open} open</span>` : '<span class="badge ok">Team ready</span>';
}

function timeline(d) {
  const parts = [];
  if (d.createdAt) parts.push(`Requested ${esc(fmtTime(d.createdAt))}${d.entryBy ? ` by <b>${esc(d.entryBy)}</b>` : d.createdBy ? ' by ' + esc(d.createdBy) : ''}`);
  if (d.startedAt) parts.push(`Started ${esc(fmtTime(d.startedAt))}`);
  if (d.completedAt) {
    const work = fmtDur(durBetween(d.startedAt, d.completedAt));
    const total = fmtDur(durBetween(d.createdAt, d.completedAt));
    parts.push(`<b>Completed ${esc(fmtTime(d.completedAt))}</b>${work || total ? ` (${[work && 'work ' + work, total && 'total ' + total].filter(Boolean).join(' · ')})` : ''}`);
    if (d.timesEditedBy) parts.push(`<span class="badge manual">✎ times entered by ${esc(d.timesEditedBy)}</span>`);
  }
  return parts.length ? `<div class="small muted" style="margin-top:6px">🕒 ${parts.join(' · ')}</div>` : '';
}

// who: 'admin' | 'unit' | 'staff'
function deliveryCard(d, who, today) {
  const past = d.date < today;
  const boss = who === 'admin' || who === 'unit';
  const open = isOpenJob(d);
  const canTeam = boss && open && !past;
  const lockTeam = d.type === 'loading' && who !== 'admin'; // loading: units only get "Absent"; Change / Emergency are admin only
  const team = d.team.map((t) => {
    const p = t.person;
    const tags = [
      t.extra ? '<span class="badge warn">Emergency</span>' : '',
      p && p.backup ? '<span class="badge bad">Backup person</span>' : '',
      t.manual && !t.extra ? '<span class="badge manual">changed</span>' : '',
      t.fromUnit ? `<span class="small muted">moved from ${esc(t.fromUnit)}</span>` : '',
      t.reason ? `<span class="small muted">${esc(t.reason)}</span>` : '',
    ].join(' ');
    const actions = !canTeam ? '' : [
      lockTeam ? '' : who === 'admin' && !t.extra ? `<button class="link small" data-change="${esc(d.id)}|${t.role}|${t.slot}">Change</button>` : '',
      p && !(lockTeam && t.extra) ? `<button class="link small" data-replace="${esc(d.id)}|${esc(p.id)}|${esc(p.name)}">${t.extra ? 'Remove' : 'Absent'}</button>` : '',
    ].join('');
    return `<div class="drv"><div class="place">${esc(placeName(t, d))}</div>
      <div class="who-line">${p ? `<b>${esc(p.name)}</b> ${roleBadge(p.role)} ${tags}` : open ? `<span class="empty">Nobody free – ${t.role === 'installer' ? (d.type === 'service' ? 'service person' : 'installation person') : 'helper'} needed</span>` : '<span class="muted small">—</span>'}</div>
      ${p || actions ? `<div class="sub-line small">${p && p.unitName ? `<span class="muted">${esc(p.unitName)}</span>` : ''}${p && p.phone ? telLink(p.phone) : ''}${actions}</div>` : ''}</div>`;
  }).join('');
  const absents = d.absents && d.absents.length
    ? `<div class="small absent-log">🚫 ${d.absents.map((x) => `<b>${esc(x.name)}</b> absent – marked by ${esc(x.by)} ${esc(fmtTime(x.at))}${x.reason ? ` (${esc(x.reason)})` : ''}`).join('<br>🚫 ')}</div>`
    : '';
  const lost = open && d.lost.length ? `<div class="badge bad" style="margin-top:8px;white-space:normal">⚠ ${d.lost.map((l) => `${esc(l.person)} was taken by ${esc(l.unit)} for an emergency`).join('; ')}</div>` : '';
  const typeTag = d.type === 'service' ? '<span class="badge w3">🔧 Service</span> ' : d.type === 'loading' ? '<span class="badge warn">📦 Loading / Unloading</span> ' : '';
  const head = `<div class="row"><div><div class="name">${typeTag}${who === 'admin' || who === 'staff' ? esc(d.unitName) + ' · ' : ''}${esc(SESSION_NAMES[d.session])}</div>
      <div class="small muted">${esc(fmtDate(d.date))} · needs ${esc(needText(d))}</div></div><div class="spacer"></div>${statusBadge(d, today)}</div>`;
  const links = [
    d.parent ? `🔗 Follow-up of the ${d.parent.type === 'service' ? 'service' : 'delivery'} on ${esc(fmtDate(d.parent.date))}` : '',
    d.services.length ? `🔧 Service booked: ${d.services.map((s) => `${esc(fmtDate(s.date))}${s.status === 'done' ? ' ✓' : ''}`).join(', ')}` : '',
  ];
  const info = [
    d.customer ? `👤 <b>${esc(d.customer)}</b> ${telLink(d.customerPhone)}` : d.customerPhone ? `📞 ${telLink(d.customerPhone)}` : '',
    d.items && d.items.length ? `⚙️ ${d.items.map((i) => `${esc(i.label)} <b>× ${esc(i.qty)}</b>`).join(', ')}` : d.machine ? `⚙️ ${esc(d.machine)}` : '',
    d.address ? `📍 ${esc(d.address)} · <a target="_blank" rel="noopener" href="${mapLink(d.address)}">Map</a>` : '',
    d.notes ? `📝 ${esc(d.notes)}` : '',
    d.completionNote ? `✅ ${esc(d.completionNote)}` : '',
    ...links,
  ].filter(Boolean).map((x) => `<div class="small">${x}</div>`).join('');
  const btns = [];
  if (boss && open && !(d.date > today)) {
    if (d.status === 'planned') btns.push(`<button class="small" data-start="${esc(d.id)}">▶ Start</button>`);
    btns.push(`<button class="small primary" data-complete="${esc(d.id)}">✓ Completed</button>`);
  }
  if (canTeam) {
    if (!lockTeam) btns.push(`<button class="small" data-extra="${esc(d.id)}">🆘 Emergency person</button>`);
    btns.push(`<button class="small" data-edit-del="${esc(d.id)}">Edit</button>`);
  }
  if (boss && d.status === 'done' && d.type !== 'loading') btns.push(`<button class="small" data-service="${esc(d.id)}">🔧 Book service</button>`);
  if (who === 'admin' && d.status === 'done') btns.push(`<button class="small" data-times="${esc(d.id)}">🕒 Edit times</button>`);
  if (who === 'unit' && d.status === 'done' && !d.startedAt) btns.push(`<button class="small primary" data-times="${esc(d.id)}">🕒 Add times</button>`);
  if (boss && d.type !== 'loading' && d.status !== 'cancelled' && (d.status === 'done' || !(d.date > today))) btns.push(`<button class="small" data-photo="${esc(d.id)}">📷 Add photo</button>`);
  if (who !== 'staff' && d.status !== 'cancelled') btns.push(`<button class="small" data-wa="${esc(d.id)}">📤 WhatsApp</button>`);
  if (canTeam && d.status === 'planned') btns.push(`<div class="spacer"></div><button class="small danger" data-cancel-del="${esc(d.id)}">Cancel</button>`);
  if (boss && (d.status === 'done' || d.status === 'started')) btns.push(`<div class="spacer"></div><button class="link small" data-reopen="${esc(d.id)}">${d.status === 'done' ? 'Reopen' : 'Undo start'}</button>`);
  const buttons = btns.length ? `<div class="row no-print" style="margin-top:10px">${btns.join('')}</div>` : '';
  const al = d.allowance;
  const expense = al
    ? `<div class="small expense">💰 <b>Expense:</b> ${al.minutes == null
        ? `<span class="badge warn">Start time not recorded</span>${who === 'admin' ? ' – use "Edit times"' : ' – admin can fix the times'}`
        : al.perPerson
          ? `₹${al.perPerson} per person × ${al.people.length} = <b>₹${al.total}</b> <span class="muted">(${esc(fmtDur(al.minutes * 60000))} work)</span><div class="muted">${al.names.map(esc).join(', ')}</div>`
          : `nil <span class="muted">(${esc(fmtDur(al.minutes * 60000))} work – under ${esc(firstHours(d.type))} h)</span>`}</div>`
    : '';
  const photos = d.photos && d.photos.length
    ? `<div class="small" style="margin-top:8px"><b>📒 Service book (${d.photos.length})</b><div class="thumbs">${d.photos.map((p) => `<span class="thumb"><a href="${esc(p.url)}" target="_blank" rel="noopener" title="${esc(fmtTime(p.at))}"><img src="${esc(p.url)}" alt="service book photo" loading="lazy"></a>${who === 'admin' ? `<button type="button" data-delphoto="${esc(d.id)}|${esc(p.file)}" title="Delete photo">✕</button>` : ''}</span>`).join('')}</div></div>`
    : '';
  return `<div class="card unit-card${d.status === 'cancelled' ? ' muted' : ''}${d.status === 'done' ? ' done' : ''}">${head}${info ? `<div style="margin-top:6px">${info}</div>` : ''}${timeline(d)}${expense}${photos}${team}${absents}${lost}${buttons}</div>`;
}

function waText(d) {
  const lines = [`*${state.pub.orgName} – ${jobName(d)} ${fmtDate(d.date)} (${SESSION_NAMES[d.session]})*`, `Unit: ${d.unitName}`];
  if (d.entryBy) lines.push(`Entry by: ${d.entryBy}`);
  if (d.customer) lines.push(`Customer: ${d.customer}${d.customerPhone ? ' (' + d.customerPhone + ')' : ''}`);
  if (d.items && d.items.length) { lines.push('Machines:'); d.items.forEach((i) => lines.push(`  - ${i.label} × ${i.qty}`)); } else if (d.machine) lines.push(`Machine: ${d.machine}`);
  if (d.address) lines.push(`Address: ${d.address}`);
  if (d.notes) lines.push(`Note: ${d.notes}`);
  lines.push('Team:');
  for (const t of d.team) {
    const p = t.person;
    lines.push(`• ${placeName(t, d)}: ${p ? p.name + (p.phone ? ' ' + p.phone : '') : '(open)'}`);
  }
  if (d.status === 'done') lines.push(`✅ Completed ${fmtTime(d.completedAt)}`);
  return lines.join('\n');
}

// Hook up the buttons inside delivery cards. `base` is '/unit' or '/admin'; `list` the deliveries shown.
function bindDeliveryButtons(root, base, list, reload) {
  const find = (id) => list.find((d) => d.id === id);
  const post = async (url, msg, body) => {
    try { await api(url, { method: 'POST', body }); toast(msg); reload(); } catch (ex) { toast(ex.message, true); }
  };
  root.querySelectorAll('[data-wa]').forEach((b) => (b.onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent(waText(find(b.dataset.wa))), '_blank')));
  root.querySelectorAll('[data-edit-del]').forEach((b) => (b.onclick = () => deliveryForm(base, find(b.dataset.editDel), reload)));
  root.querySelectorAll('[data-cancel-del]').forEach((b) => (b.onclick = () => {
    if (confirm('Cancel this job? Its team becomes free.')) post(`${base}/deliveries/${b.dataset.cancelDel}/cancel`, 'Cancelled');
  }));
  root.querySelectorAll('[data-start]').forEach((b) => (b.onclick = () => post(`${base}/deliveries/${b.dataset.start}/start`, 'Marked as started – time noted')));
  root.querySelectorAll('[data-reopen]').forEach((b) => (b.onclick = () => {
    if (confirm('Open this job again? Completed / start time is cleared.')) post(`${base}/deliveries/${b.dataset.reopen}/reopen`, 'Opened again');
  }));
  root.querySelectorAll('[data-times]').forEach((b) => (b.onclick = () => {
    const d = find(b.dataset.times);
    openModal(`<h2>${d.startedAt ? 'Edit' : 'Add'} start / completed time</h2><div class="muted">${esc(d.unitName)} · ${esc(fmtDate(d.date))}${d.customer ? ' · ' + esc(d.customer) : ''}</div>
      <p class="small">Team forgot to press Start / Completed? Enter when the team left and when the job finished.</p>
      ${timesFields(d, d.startedAt, d.completedAt)}
      <p class="muted small">The expense is worked out again from the work time.${base === '/unit' ? ' After saving, only the admin can change these times.' : ''}</p>
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Save</button></div>`,
    async (fd) => {
      const v = timesValues();
      if (!v.start || !v.end) throw new Error('Enter the date, start time and end time');
      await api(`${base}/deliveries/${d.id}/times`, { method: 'POST', body: { startedAt: toIso(v.start), completedAt: toIso(v.end) } });
      toast('Times saved – expense updated');
      reload();
    });
    bindTimes();
  }));
  root.querySelectorAll('[data-photo]').forEach((b) => (b.onclick = () => {
    const d = find(b.dataset.photo);
    openModal(`<h2>Add service book photo</h2><div class="muted">${esc(d.unitName)} · ${esc(fmtDate(d.date))}${d.customer ? ' · ' + esc(d.customer) : ''}</div>
      <div id="p-photos"></div>
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Upload</button></div>`,
    async () => {
      const photos = getPhotos();
      if (!photos.length) throw new Error('Choose a photo first');
      await api(`${base}/deliveries/${d.id}/photos`, { method: 'POST', body: { photos } });
      toast('Photo saved');
      reload();
    });
    const getPhotos = photoPicker(document.getElementById('p-photos'));
  }));
  root.querySelectorAll('[data-delphoto]').forEach((b) => (b.onclick = () => {
    const [id, file] = b.dataset.delphoto.split('|');
    if (confirm('Delete this photo?')) post(`${base}/deliveries/${id}/photos/delete`, 'Photo deleted', { file });
  }));
  root.querySelectorAll('[data-complete]').forEach((b) => (b.onclick = () => completeForm(base, find(b.dataset.complete), reload)));
  root.querySelectorAll('[data-service]').forEach((b) => (b.onclick = () => {
    const p = find(b.dataset.service);
    deliveryForm(base, null, reload, addDays(state.today, 30), { ...p, type: 'service', parentId: p.id, helpersNeeded: 0, installation: true, session: 'FULL', notes: '' });
  }));
  root.querySelectorAll('[data-replace]').forEach((b) => (b.onclick = async () => {
    const [id, personId, name] = b.dataset.replace.split('|');
    const d = find(id);
    const t = d.team.find((x) => x.person && x.person.id === personId);
    if (t && t.extra) {
      if (confirm(`Remove ${name} (emergency person) from this job?`)) post(`${base}/deliveries/${id}/extra/cancel`, 'Done – team updated', { slot: t.slot });
      return;
    }
    const reason = prompt(`Mark ${name} ABSENT for this job?\nA new name is picked automatically. This is recorded and the admin can see it.\n\nReason (optional):`, '');
    if (reason === null) return; // cancelled
    post(`${base}/deliveries/${id}/replace`, `${name} marked absent – new name picked`, { personId, reason });
  }));
  root.querySelectorAll('[data-extra]').forEach((b) => (b.onclick = () => askExtra(base, find(b.dataset.extra), reload)));
  root.querySelectorAll('[data-change]').forEach((b) => (b.onclick = () => { const [id, role, slot] = b.dataset.change.split('|'); changePlace(find(id), role, Number(slot)); }));
}

// Shrink a photo on the phone before upload (max 1600 px, JPEG) so it is quick to send.
function compressImage(file, max = 1600, quality = 0.75) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`${file.name} is not a photo`)); };
    img.src = url;
  });
}

// A photo picker (camera or gallery) with previews. Returns a function giving the chosen photos.
function photoPicker(box) {
  const photos = [];
  box.innerHTML = `<label class="btn" style="margin:6px 0;font-weight:500">📷 Take / choose photo<input type="file" accept="image/*" multiple hidden></label>
    <div class="thumbs"></div>`;
  const input = box.querySelector('input');
  const thumbs = box.querySelector('.thumbs');
  const draw = () => {
    thumbs.innerHTML = photos.map((p, i) => `<span class="thumb"><img src="${p}" alt=""><button type="button" data-rm="${i}" title="Remove">✕</button></span>`).join('');
    thumbs.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { photos.splice(Number(b.dataset.rm), 1); draw(); }));
  };
  input.onchange = async () => {
    for (const f of input.files) {
      if (photos.length >= 10) break;
      try { photos.push(await compressImage(f)); } catch (ex) { toast(ex.message, true); }
    }
    input.value = '';
    draw();
  };
  return () => photos.slice();
}

const A0 = () => state.allowance || (state.admin && state.admin.settings.allowance) || { slabs: [{ fromHours: 3, amount: 40 }, { fromHours: 5, amount: 55 }, { fromHours: 6, amount: 65 }] };
const slabsOf = (type) => (type === 'loading' ? [] : type === 'service' ? A0().slabs : A0().deliverySlabs || A0().slabs) || [];
const firstHours = (type) => String((slabsOf(type)[0] || {}).fromHours || 1);
const amountFor = (minutes, type) => { let a = 0; for (const x of slabsOf(type)) if (minutes >= x.fromHours * 60) a = x.amount; return a; };
// 'YYYY-MM-DDTHH:MM' in the phone's own time, for <input type="datetime-local">
const localInput = (iso) => { if (!iso) return ''; const x = new Date(iso); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
const toIso = (v) => (v ? new Date(v).toISOString() : '');

// Start / completed time inputs with a live work-time + expense preview.
// Date + start time + end time (same day; an end time earlier than the start means it ended next day).
function timesFields(d, startIso, endIso) {
  const people = d.team.filter((t) => t.person).length;
  const ref = localInput(endIso || startIso || new Date().toISOString());
  const st = localInput(startIso);
  const en = localInput(endIso);
  return `<div class="form-grid times-grid">
      <div><label>Date</label><input type="date" id="t-date" value="${esc(ref.slice(0, 10))}" max="${esc(localInput(new Date().toISOString()).slice(0, 10))}"></div>
      <div><label>Start time ${startIso ? '' : '<span class="badge warn">Start not pressed</span>'}</label><input type="time" id="t-start" value="${esc(st ? st.slice(11) : '')}"></div>
      <div><label>End time</label><input type="time" id="t-end" value="${esc(en ? en.slice(11) : '')}"></div>
    </div>
    <div class="small expense" id="t-prev" data-type="${esc(d.type || 'delivery')}" data-people="${people}" data-start="${esc(st)}" data-end="${esc(en)}"></div>`;
}
// The typed times as local 'YYYY-MM-DDTHH:MM' strings (end moved to next day if before start).
function timesValues() {
  const date = document.getElementById('t-date').value;
  const a = document.getElementById('t-start').value;
  const b = document.getElementById('t-end').value;
  const start = date && a ? `${date}T${a}` : '';
  let end = date && b ? `${date}T${b}` : '';
  let nextDay = false;
  if (start && end && end <= start) { end = localInput(new Date(new Date(end).getTime() + 86400000).toISOString()); nextDay = true; }
  return { start, end, nextDay };
}
function bindTimes() {
  const box = document.getElementById('t-prev');
  const draw = () => {
    const v = timesValues();
    if (!v.start) { box.innerHTML = box.dataset.type === 'loading' ? '🕒 Enter the <b>start time</b> – compulsory for loading / unloading.' : '💰 Enter the <b>start time</b> (when the team left) to work out the expense.'; return; }
    if (!v.end) { box.innerHTML = '💰 Enter the <b>end time</b>.'; return; }
    const m = Math.round((new Date(v.end) - new Date(v.start)) / 60000);
    if (m > 24 * 60) { box.innerHTML = '<span class="empty">Work time cannot be more than 24 hours</span>'; return; }
    const amt = amountFor(m, box.dataset.type);
    const n = Number(box.dataset.people) || 0;
    if (box.dataset.type === 'loading') { box.innerHTML = `Work time <b>${esc(fmtDur(m * 60000))}</b>${v.nextDay ? ' <span class="badge warn">ends next day</span>' : ''} · no expense (internal work)`; return; }
    box.innerHTML = `Work time <b>${esc(fmtDur(m * 60000))}</b>${v.nextDay ? ' <span class="badge warn">ends next day</span>' : ''} → 💰 ${amt ? `₹${amt} per person × ${n} = <b>₹${amt * n}</b>` : 'no expense (under ' + esc(firstHours(box.dataset.type)) + ' h)'}`;
  };
  ['t-date', 't-start', 't-end'].forEach((id) => (document.getElementById(id).oninput = draw));
  draw();
}
// Times to send: only the ones that differ from what was already saved / pressed (to the minute).
function timesToSend() {
  const v = timesValues();
  const box = document.getElementById('t-prev');
  if (document.getElementById('t-start').value && !v.end) throw new Error('Enter the end time');
  return {
    startedAt: v.start && v.start !== box.dataset.start ? toIso(v.start) : '',
    completedAt: v.end && v.end !== box.dataset.end ? toIso(v.end) : '',
  };
}

async function loadMakers() {
  if (state.makers && Date.now() - state.makersAt < 5 * 60 * 1000) return state.makers;
  try { state.makers = (await api('/lookup/makers')).makers; state.makersAt = Date.now(); } catch { state.makers = state.makers || []; }
  return state.makers;
}

// ----- model no. search (all logins) -----
// Every model box (inputs using a model <datalist>) gets this search instead of the browser's own
// list: "FT24BK" finds "FT~24BK (DUAL SUCTION POINT)" because ~, spaces, brackets and case are ignored.
const mKey = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const mBase = (v) => mKey(String(v || '').split('(')[0]);
const isModelList = (id) => id === 'machine-list' || /^(asm-models|r-models|os-models)/.test(id || '');
const modelPop = { el: null, input: null, items: [], active: -1 };
function modelOptions(input) {
  const dl = document.getElementById(input.dataset.models);
  return dl ? [...dl.options].map((o) => o.value).filter(Boolean) : [];
}
function modelExact(input) {
  const opts = modelOptions(input);
  const v = input.value;
  if (!mKey(v)) return null;
  const exact = opts.find((o) => mKey(o) === mKey(v));
  if (exact) return exact;
  const hits = opts.filter((o) => mBase(o) === mBase(v));
  return hits.length === 1 ? hits[0] : null;
}
function hideModelPop() { if (modelPop.el) modelPop.el.hidden = true; modelPop.active = -1; }
function pickModel(value) {
  const input = modelPop.input;
  hideModelPop();
  if (!input) return;
  input.value = value;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}
function showModelPop(input) {
  const k = mKey(input.value);
  const opts = modelOptions(input);
  const list = (k ? opts.filter((o) => mKey(o).includes(k)) : opts)
    .sort((a, b) => (k ? Number(!mKey(a).startsWith(k)) - Number(!mKey(b).startsWith(k)) : 0))
    .slice(0, 40);
  if (!modelPop.el) {
    modelPop.el = document.createElement('div');
    modelPop.el.className = 'lookup-list model-pop';
    modelPop.el.addEventListener('mousedown', (e) => { const b = e.target.closest('[data-pick]'); if (b) { e.preventDefault(); pickModel(modelPop.items[Number(b.dataset.pick)]); } });
  }
  // inside a pop-up (<dialog>) the list must live in the dialog, or it shows behind it
  const host = input.closest('dialog') || document.body;
  if (modelPop.el.parentNode !== host) host.appendChild(modelPop.el);
  modelPop.input = input;
  modelPop.items = list;
  modelPop.active = -1;
  if (!list.length || (list.length === 1 && list[0] === input.value)) return hideModelPop();
  const r = input.getBoundingClientRect();
  Object.assign(modelPop.el.style, { position: 'fixed', left: r.left + 'px', top: r.bottom + 2 + 'px', width: Math.max(r.width, 260) + 'px', maxHeight: Math.max(120, Math.min(280, window.innerHeight - r.bottom - 10)) + 'px', overflowY: 'auto', zIndex: 2000 });
  modelPop.el.innerHTML = list.map((o, i) => `<div class="lookup-item" data-pick="${i}">${esc(o)}</div>`).join('');
  modelPop.el.hidden = false;
}
document.addEventListener('focusin', (e) => {
  const el = e.target;
  if (el.tagName !== 'INPUT') return;
  if (el.getAttribute('list') && isModelList(el.getAttribute('list'))) {
    el.dataset.models = el.getAttribute('list');
    el.removeAttribute('list');
    el.setAttribute('autocomplete', 'off');
  }
  if (el.dataset.models) showModelPop(el);
});
document.addEventListener('input', (e) => { if (e.target.dataset && e.target.dataset.models) showModelPop(e.target); });
document.addEventListener('focusout', (e) => {
  const el = e.target;
  if (!el.dataset || !el.dataset.models) return;
  const hit = modelExact(el);
  if (hit && hit !== el.value) { el.value = hit; el.dispatchEvent(new Event('change', { bubbles: true })); }
  setTimeout(() => { if (modelPop.input === el && document.activeElement !== el) hideModelPop(); }, 150);
});
document.addEventListener('keydown', (e) => {
  if (!modelPop.el || modelPop.el.hidden || e.target !== modelPop.input) return;
  const n = modelPop.items.length;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    modelPop.active = (modelPop.active + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
    modelPop.el.querySelectorAll('[data-pick]').forEach((d, i) => d.classList.toggle('active', i === modelPop.active));
  } else if (e.key === 'Enter' && modelPop.active >= 0) {
    e.preventDefault();
    pickModel(modelPop.items[modelPop.active]);
  } else if (e.key === 'Escape') hideModelPop();
});
window.addEventListener('scroll', () => { if (modelPop.input && modelPop.el && !modelPop.el.hidden) showModelPop(modelPop.input); }, true);

async function loadMachineList() {
  if (state.machineList && Date.now() - state.machineListAt < 5 * 60 * 1000) return state.machineList;
  try {
    const r = await api('/lookup/machines');
    state.machineList = r.details || r.machines.map((label) => ({ label, desc: '' }));
    state.machineListAt = Date.now();
  } catch { state.machineList = state.machineList || []; }
  return state.machineList;
}

function helperOptions(n) {
  return Array.from({ length: state.pub.maxHelpers + 1 }, (_, i) => `<option value="${i}" ${Number(n) === i ? 'selected' : ''}>${i === 0 ? 'No helper' : i + (i === 1 ? ' helper' : ' helpers')}</option>`).join('');
}

function completeForm(base, d, reload) {
  const after = [['', 'No service needed'], ['7', 'After 1 week'], ['15', 'After 15 days'], ['30', 'After 1 month'], ['60', 'After 2 months'], ['90', 'After 3 months'], ['180', 'After 6 months'], ['365', 'After 1 year'], ['date', 'Choose a date…']];
  const isLoad = d.type === 'loading';
  openModal(`<h2>${jobName(d)} completed</h2>
    <div class="muted">${esc(d.unitName)} · ${esc(fmtDate(d.date))}${d.customer ? ' · ' + esc(d.customer) : ''}</div>
    <p class="small">${isLoad ? '<b>Start time and end time are compulsory.</b> The next loading / unloading can be booked only after this one has its end time. No expense is paid for this internal work.' : 'The team becomes free for other jobs today. Check the times – change them if Start / Completed was not pressed on time.'}</p>
    ${timesFields(d, d.startedAt, new Date().toISOString())}
    <div ${isLoad ? 'hidden' : ''}>
    <label>📒 Service book photo (customer remarks)</label>
    <div class="muted small">Take a photo of the page where the customer wrote remarks / signed. You can add more than one.</div>
    <div id="c-photos"></div>
    <label>Note (optional)</label><input name="note" placeholder="e.g. installed and running, customer signed">
    <label>Service needed later?</label><select name="serviceAfter" id="svc-after">${after.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
    <div id="svc-more" hidden>
      <div class="form-grid">
        <div id="svc-date-wrap" hidden><label>Service date</label><input type="date" name="serviceDate" min="${esc(state.today)}" value="${esc(addDays(state.today, 30))}"></div>
        <div><label>Time</label><select name="serviceSession">${state.pub.sessions.map((s) => `<option value="${s}">${SESSION_NAMES[s]}</option>`).join('')}</select></div>
        <div><label>Helpers for service</label><select name="serviceHelpers">${helperOptions(0)}</select></div>
      </div>
      <label>What service?</label><input name="serviceNotes" placeholder="e.g. first free service, oil change">
      <p class="muted small">A service person (installation person) is picked automatically, the same fair way.</p>
    </div>
    </div>
    <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">✓ Mark completed</button></div>`,
  async (fd) => {
    const body = { ...Object.fromEntries(fd), photos: getPhotos() };
    if (isLoad) {
      const v = timesValues();
      if (!v.start) throw new Error('Enter the start time – it is compulsory for loading / unloading');
      if (!v.end) throw new Error('Enter the end time – it is compulsory for loading / unloading');
      body.serviceAfter = '';
    }
    Object.assign(body, timesToSend());
    await api(`${base}/deliveries/${d.id}/complete`, { method: 'POST', body });
    toast(fd.get('serviceAfter') ? 'Completed – service booked' : 'Completed – team is free');
    reload();
  });
  const getPhotos = photoPicker(document.getElementById('c-photos'));
  bindTimes();
  const sel = document.getElementById('svc-after');
  sel.onchange = () => {
    document.getElementById('svc-more').hidden = !sel.value;
    document.getElementById('svc-date-wrap').hidden = sel.value !== 'date';
  };
}

// d = existing job to edit; preset = values for a new job (e.g. a service from a delivery)
function deliveryForm(base, d, reload, presetDate, preset) {
  const isAdmin = base === '/admin';
  const def = state.defaultHelpers ?? 2;
  const v = d || { type: 'delivery', date: presetDate || state.today, session: 'FULL', helpersNeeded: def, installation: false, customer: '', customerPhone: '', address: '', machine: '', notes: '', unitId: '', ...(preset || {}), ...(preset ? { date: presetDate || state.today } : {}) };
  const units = isAdmin ? A().units.filter((u) => u.active) : [];
  const lockUnit = !!d || !!(preset && preset.parentId);
  openModal(`<h2>${d ? 'Edit ' + jobName(v).toLowerCase() : v.parentId ? 'Book service' : 'New job'}</h2>
    ${v.parentId ? `<div class="muted small">Follow-up for ${esc(v.customer || 'this customer')}${v.machine ? ' · ' + esc(v.machine) : ''}</div><input type="hidden" name="parentId" value="${esc(v.parentId)}">` : ''}
    ${isAdmin ? `<label>Unit *</label><select name="unitId" ${lockUnit ? 'disabled' : ''} required>${units.map((u) => `<option value="${esc(u.id)}" ${v.unitId === u.id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>${lockUnit ? `<input type="hidden" name="unitId" value="${esc(v.unitId)}">` : ''}` : ''}
    <div class="form-grid">
      <div><label>Type</label><select name="type" id="f-type"><option value="delivery">🚚 Delivery</option><option value="service" ${v.type === 'service' ? 'selected' : ''}>🔧 Service</option><option value="loading" ${v.type === 'loading' ? 'selected' : ''}>📦 Loading / Unloading</option></select></div>
      <div><label id="f-date-l">Date *</label><input type="date" name="date" required value="${esc(v.date)}" min="${esc(state.today)}"></div>
      <div><label>Time</label><select name="session" id="f-session">${state.pub.sessions.map((s) => `<option value="${s}" ${v.session === s ? 'selected' : ''}>${SESSION_NAMES[s]}</option>`).join('')}</select></div>
      <div><label id="f-help-l">Helpers needed *</label><select name="helpersNeeded" id="f-help">${helperOptions(v.helpersNeeded)}</select></div>
      <div id="f-inst-wrap"><label id="f-inst-l">Installation person needed?</label><select name="installation"><option value="no">No</option><option value="yes" ${v.installation ? 'selected' : ''}>Yes</option></select></div>
    </div>
    <div id="f-only-wrap" style="margin-top:6px"><label>👥 People only from these units <span class="muted small" style="font-weight:400">– helpers and installation / service person; optional, leave all unticked for any unit</span></label>
      <div class="row" style="gap:4px 14px;flex-wrap:wrap">${(isAdmin ? A().units.filter((u) => u.active) : state.pub.units || []).map((u) => `<label class="check" style="margin:0"><input type="checkbox" name="onlyUnits" value="${esc(u.id)}" ${(v.onlyUnits || []).includes(u.id) ? 'checked' : ''}> ${esc(u.name)}</label>`).join('')}</div></div>
    <div id="f-entry-wrap"><label>✍️ Entry by * <span class="muted small" style="font-weight:400">– who is raising this request</span></label><select name="entryBy" id="f-entry"><option value="">Loading names…</option></select></div>
    <div id="f-cust-block">
    <div class="lookup" style="margin-top:6px"><label>👤 Party name</label><input name="customer" id="f-cust" autocomplete="off" value="${esc(v.customer)}" placeholder="type party name to search">
      <div id="f-cust-list" class="lookup-list" hidden></div></div>
    <label style="margin-bottom:0">⚙️ Model no. <span class="muted small" style="font-weight:400">– one line per model, with quantity</span></label>
    <div id="f-items"></div>
    <button type="button" class="link" id="f-add-item">+ Add another model</button>
    <datalist id="machine-list"></datalist>
    </div>
    <p class="small" id="f-load-note" hidden>📦 Loading / unloading at <b>this unit</b>: helpers and installation persons of the unit are picked in turn, so the same people don't do it every time. Start and end time are compulsory when completing; no expense is paid.</p>
    <details class="more-details"><summary class="small"><b>More details (optional)</b> <span class="muted">– phone, address, notes · filled in from the party list</span></summary>
      <div class="form-grid">
        <div><label>Phone</label><input name="customerPhone" type="tel" value="${esc(v.customerPhone)}"></div>
        <div><label id="f-notes-l">Notes</label><input name="notes" value="${esc(v.notes)}" placeholder="e.g. 2nd floor, no lift"></div>
      </div>
      <label>Address</label><textarea name="address">${esc(v.address)}</textarea>
    </details>
    <p class="muted small" id="f-fair-note">People are picked fairly from all units. "Morning", "Afternoon" and "Evening" jobs can share people; a "Full day" job keeps them the whole day.</p>
    <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">${d ? 'Save' : 'Book'}</button></div>`,
  async (fd) => {
    const body = Object.fromEntries(fd);
    body.items = readItems();
    body.onlyUnits = fd.getAll('onlyUnits');
    if (body.type === 'loading') { body.items = []; body.customer = ''; body.customerPhone = ''; body.address = ''; body.installation = 'no'; }
    if (!String(body.entryBy || '').trim()) throw new Error('Choose your name in "Entry by"');
    if (d) await api(`${base}/deliveries/${d.id}`, { method: 'PUT', body });
    else await api(`${base}/deliveries`, { method: 'POST', body });
    toast(d ? 'Saved' : 'Booked – team assigned');
    reload();
  });
  // Machines: one line per model with quantity.
  const itemsEl = document.getElementById('f-items');
  const itemRow = (it) => `<div class="row item-row" style="margin-top:6px;flex-wrap:nowrap">
      <input class="it-label" list="machine-list" placeholder="Model no." value="${esc(it.label)}" style="flex:1">
      <input class="it-qty" type="number" min="1" max="999" value="${esc(it.qty || 1)}" style="width:72px" title="Quantity">
      <button type="button" class="link danger it-del" title="Remove">✕</button></div>`;
  const startItems = (v.items && v.items.length ? v.items : v.machine ? [{ label: v.machine, qty: 1 }] : [{ label: '', qty: 1 }]);
  const addItem = (it) => {
    itemsEl.insertAdjacentHTML('beforeend', itemRow(it));
    const r = itemsEl.lastElementChild;
    r.querySelector('.it-del').onclick = () => { r.remove(); if (!itemsEl.children.length) addItem({ label: '', qty: 1 }); };
    r.querySelector('.it-label').onkeydown = (e) => { if (e.key === 'Enter') e.preventDefault(); };
  };
  startItems.forEach(addItem);
  document.getElementById('f-add-item').onclick = () => { if (itemsEl.children.length < 20) { addItem({ label: '', qty: 1 }); itemsEl.lastElementChild.querySelector('.it-label').focus(); } };
  function readItems() {
    return [...itemsEl.querySelectorAll('.item-row')].map((r) => ({ label: r.querySelector('.it-label').value.trim(), qty: Number(r.querySelector('.it-qty').value) || 1 })).filter((i) => i.label);
  }
  // "Entry by" names from the sheet's Made By column; remembers the last one used on this phone.
  loadMakers().then((names) => {
    const wrap = document.getElementById('f-entry-wrap');
    if (!wrap) return;
    const cur = v.entryBy || ''; // new jobs: everyone picks their own name (unit logins are shared)
    if (!names.length) {
      wrap.querySelector('#f-entry').outerHTML = `<input name="entryBy" id="f-entry" value="${esc(cur)}" placeholder="your name" required>`;
      return;
    }
    const list = cur && !names.some((n) => n.toLowerCase() === cur.toLowerCase()) && d ? [cur, ...names] : names;
    wrap.querySelector('#f-entry').innerHTML = `<option value="">— choose your name —</option>` +
      list.map((n) => `<option ${n.toLowerCase() === cur.toLowerCase() ? 'selected' : ''}>${esc(n)}</option>`).join('');
    wrap.querySelector('#f-entry').required = true;
  });
  loadMachineList().then((list) => {
    document.getElementById('machine-list').innerHTML = list.map((m) => (typeof m === 'string' ? `<option value="${esc(m)}"></option>` : `<option value="${esc(m.label)}"></option>`)).join('');
  });
  // Customer search from the Google Sheet client list.
  const cust = document.getElementById('f-cust');
  const custList = document.getElementById('f-cust-list');
  let timer = null;
  let found = [];
  const pick = (c) => {
    cust.value = c.name;
    const f = (n) => modalBody.querySelector(`[name=${n}]`);
    if (c.phone || c.phone2) f('customerPhone').value = c.phone || c.phone2;
    const addr = [c.address, c.city && !c.address.toUpperCase().includes(c.city.toUpperCase()) ? c.city : ''].filter(Boolean).join(', ');
    if (addr) f('address').value = addr;
    custList.hidden = true;
  };
  cust.oninput = () => {
    clearTimeout(timer);
    const q = cust.value.trim();
    if (q.length < 2) { custList.hidden = true; return; }
    timer = setTimeout(async () => {
      try {
        found = (await api('/lookup/clients?q=' + encodeURIComponent(q))).clients;
      } catch { found = []; }
      custList.innerHTML = found.length
        ? found.map((c, i) => `<button type="button" data-i="${i}"><b>${esc(c.name)}</b><span class="small muted">${esc([c.city, c.phone].filter(Boolean).join(' · '))}</span></button>`).join('')
        : '<div class="small muted" style="padding:8px">Not in the client list – just type the details.</div>';
      custList.hidden = false;
      custList.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => pick(found[Number(b.dataset.i)])));
    }, 200);
  };
  cust.onkeydown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); if (found[0] && !custList.hidden) pick(found[0]); }
    if (e.key === 'Escape') custList.hidden = true;
  };
  cust.onblur = () => setTimeout(() => (custList.hidden = true), 200);
  const type = document.getElementById('f-type');
  const helpSel = document.getElementById('f-help');
  const sync = () => {
    const svc = type.value === 'service';
    const load = type.value === 'loading';
    document.getElementById('f-inst-wrap').hidden = load;
    document.getElementById('f-only-wrap').hidden = load;
    document.getElementById('f-cust-block').hidden = load;
    document.getElementById('f-load-note').hidden = !load;
    modalBody.querySelector('.more-details').hidden = load;
    document.getElementById('f-fair-note').hidden = load;
    // Loading / unloading: Morning, Afternoon or Evening only (no Full day).
    const ses = document.getElementById('f-session');
    const fullOpt = ses.querySelector('option[value=FULL]');
    if (fullOpt) fullOpt.hidden = fullOpt.disabled = load;
    if (load && ses.value === 'FULL') ses.value = 'AM';
    document.getElementById('f-help-l').textContent = load ? 'Persons needed (1–4) *' : 'Helpers needed *';
    const cur = Number(helpSel.value) || 0;
    if (load && helpSel.dataset.mode !== 'load') {
      helpSel.innerHTML = [1, 2, 3, 4].map((n) => `<option value="${n}" ${Math.min(4, Math.max(1, cur)) === n ? 'selected' : ''}>${n} person${n > 1 ? 's' : ''}</option>`).join('');
      helpSel.dataset.mode = 'load';
    } else if (!load && helpSel.dataset.mode === 'load') {
      helpSel.innerHTML = helperOptions(cur);
      helpSel.dataset.mode = '';
    }
    document.getElementById('f-inst-l').textContent = svc ? 'Service person (technician) needed?' : 'Installation person needed?';
    document.getElementById('f-date-l').textContent = svc ? 'Service date *' : load ? 'Date *' : 'Delivery date *';
    document.getElementById('f-notes-l').textContent = svc ? 'What service?' : 'Notes';
    if (svc) modalBody.querySelector('.more-details').open = true; // services usually need a note
  };
  type.onchange = () => {
    if (!d && type.value === 'service') {
      modalBody.querySelector('[name=installation]').value = 'yes';
      modalBody.querySelector('[name=helpersNeeded]').value = '0';
    }
    sync();
  };
  sync();
}

function askExtra(base, d, reload) {
  openModal(`<h2>Emergency person</h2>
    <div class="muted">${esc(d.unitName)} · ${esc(fmtDate(d.date))} · ${esc(SESSION_NAMES[d.session])}</div>
    <label>Person</label><div id="x-list" class="muted">Loading…</div>
    <div id="x-role-wrap" hidden><label>Use as</label><select name="role"><option value="helper">Helper</option><option value="installer">Installation person</option></select></div>
    <label>Reason (optional)</label><input name="reason" placeholder="e.g. heavy machine, helper absent">
    <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok" id="x-ok">Add this person</button></div>`,
  async (fd) => {
    const personId = fd.get('personId');
    if (!personId) throw new Error('Choose a person');
    const opt = document.querySelector('#x-person option:checked');
    if (opt && opt.dataset.at && !confirm(`${opt.dataset.name} is on a delivery of ${opt.dataset.at}. Move them to you? ${opt.dataset.at} will be told and get someone else if anyone is free.`)) throw new Error('Not moved');
    await api(`${base}/deliveries/${d.id}/extra`, { method: 'POST', body: { personId, role: fd.get('role'), reason: fd.get('reason') } });
    toast('Emergency person added');
    reload();
  });
  (async () => {
    const box = document.getElementById('x-list');
    try {
      const r = await api(`${base}/deliveries/${d.id}/people`);
      const note = { free: 'free', other: 'on delivery of ', emergency: 'emergency at ', mine: 'already on this delivery' };
      const usable = r.people.filter((p) => p.status === 'free' || p.status === 'other');
      document.getElementById('x-ok').disabled = !usable.length;
      box.innerHTML = r.people.length
        ? `<select name="personId" id="x-person">${r.people.map((p) => {
            const can = p.status === 'free' || p.status === 'other';
            const where = p.status === 'other' || p.status === 'emergency' ? note[p.status] + p.at : note[p.status];
            return `<option value="${esc(p.id)}" ${can ? '' : 'disabled'} data-role="${esc(p.role)}" data-name="${esc(p.name)}" data-at="${p.status === 'other' ? esc(p.at) : ''}">${p.backup ? '🆘 ' : ''}${esc(p.name)} (${esc(ROLE_NAMES[p.role])}${p.unitName ? ', ' + esc(p.unitName) : ''}) – ${esc(where)}</option>`;
          }).join('')}</select>
          <div class="small muted" id="x-hint" style="margin-top:6px"></div>`
        : '<div class="error">Nobody is available that day (all inactive or on leave). Please call the admin.</div>';
      const sel = document.getElementById('x-person');
      if (!sel) return;
      const sync = () => {
        const o = sel.options[sel.selectedIndex];
        document.getElementById('x-role-wrap').hidden = !o || o.dataset.role !== 'both';
        document.getElementById('x-hint').innerHTML = o && o.dataset.at
          ? `<span class="badge warn" style="white-space:normal">${esc(o.dataset.name)} will move from ${esc(o.dataset.at)} to you. ${esc(o.dataset.at)} will see this.</span>`
          : '🆘 = emergency backup person. Free people are at the top of the list.';
      };
      sel.onchange = sync;
      const firstUsable = [...sel.options].find((o) => !o.disabled);
      if (firstUsable) sel.value = firstUsable.value;
      sync();
    } catch (ex) { box.innerHTML = `<div class="error">${esc(ex.message)}</div>`; }
  })();
}

// One short line per completed job; tap to open the full card.
function doneRow(d, who, today) {
  const al = d.allowance;
  const team = d.team.filter((t) => t.person).map((t) => t.person.name).join(', ');
  const work = fmtDur(durBetween(d.startedAt, d.completedAt));
  const money = !al ? '' : al.minutes == null ? '<span class="badge warn">no start</span>' : al.perPerson ? `<b>₹${al.total}</b>` : '<span class="muted">nil</span>';
  return `<details class="done-row"><summary>
      <span class="ok-tick">✓</span>
      <span class="dr-main"><b>${d.type === 'service' ? '🔧 ' : ''}${d.type === 'loading' ? '📦 Loading / Unloading' : esc(d.customer || '(no customer)')}</b>
        <span class="small muted">${who !== 'unit' ? esc(d.unitName) + ' · ' : ''}${esc(SESSION_NAMES[d.session])} · ${esc(team || 'no team')}</span></span>
      <span class="dr-side small">${work ? esc(work) : ''}${d.photos && d.photos.length ? ' · 📒' + d.photos.length : ''}<br>${money}</span>
    </summary><div class="dr-body">${deliveryCard(d, who, today)}</div></details>`;
}

// Open jobs as cards, completed jobs folded into a compact list.
function jobsBlock(list, who, today) {
  const open = list.filter((d) => d.status !== 'done');
  const done = list.filter((d) => d.status === 'done');
  return `${open.length ? `<div class="grid">${open.map((d) => deliveryCard(d, who, today)).join('')}</div>` : ''}
    ${done.length ? `<div class="done-list${open.length ? '' : ' alone'}"><div class="small muted dl-head">✓ Completed (${done.length})${done.some((d) => d.allowance && d.allowance.minutes == null) ? ' · <span class="badge warn">times missing</span>' : ''}</div>${done.map((d) => doneRow(d, who, today)).join('')}</div>` : ''}`;
}

function groupByDate(list, today, who) {
  const dates = [...new Set(list.map((d) => d.date))];
  return dates.map((date) => `<div class="section"><h2>${date === today ? 'Today · ' : ''}${esc(fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' }))}</h2>
    ${jobsBlock(list.filter((d) => d.date === date), who, today)}</div>`).join('');
}

// ---------- search all jobs ----------
function searchBarHtml() {
  const q = state.search || { q: '', type: '' };
  const opt = (v, l) => `<option value="${v}" ${q.type === v ? 'selected' : ''}>${l}</option>`;
  return `<div class="search-bar no-print"><span>🔍</span>
      <input id="s-q" type="search" placeholder="Search party, model no., helper, phone, date…" value="${esc(q.q)}" autocomplete="off">
      <select id="s-type">${opt('', 'All')}${opt('delivery', '🚚 Deliveries')}${opt('service', '🔧 Services')}${opt('loading', '📦 Loading')}</select></div>
    <div id="s-results" hidden></div>`;
}
// root: element holding the bar; normal: element with the usual page (hidden while searching)
function bindSearch(root, base, who, normal, reload) {
  const input = root.querySelector('#s-q');
  const type = root.querySelector('#s-type');
  const box = root.querySelector('#s-results');
  let timer = null;
  let seq = 0;
  const run = async () => {
    state.search = { q: input.value, type: type.value };
    const q = input.value.trim();
    if (q.length < 2) { box.hidden = true; normal.hidden = false; return; }
    const my = ++seq;
    try {
      const r = await api(`${base}/search?q=${encodeURIComponent(q)}&type=${type.value}`);
      if (my !== seq) return;
      normal.hidden = true;
      box.hidden = false;
      box.innerHTML = `<div class="row section"><b>${r.results.length}${r.results.length === 60 ? '+' : ''} result${r.results.length === 1 ? '' : 's'}</b> for “${esc(q)}”<div class="spacer"></div><button class="small" id="s-clear">✕ Clear search</button></div>
        ${r.results.length ? groupByDate(r.results, r.today, who) : '<div class="card muted">Nothing found. Try part of the party name or model no.</div>'}`;
      box.querySelector('#s-clear').onclick = () => { input.value = ''; run(); };
      bindDeliveryButtons(box, base, r.results, reload);
    } catch (ex) { toast(ex.message, true); }
  };
  input.oninput = () => { clearTimeout(timer); timer = setTimeout(run, 300); };
  type.onchange = run;
  if (input.value.trim().length >= 2) run();
}

// ---------- unit view ----------
async function renderUnit() {
  if (!document.querySelector('.wrap')) {
    $app.innerHTML = topbar('Unit: ' + state.me.name) + '<div class="wrap"><div class="loading">Loading…</div></div>';
    bindLogout();
  }
  if (state.unitMode === 'assembly') return renderUnitAssembly();
  if (state.unitMode === 'fab') return renderUnitFab();
  const data = await api('/unit/home');
  const t = data.today;
  state.today = t;
  state.defaultHelpers = data.defaultHelpers;
  state.allowance = data.allowance;
  const all = data.deliveries;
  const pendingPast = all.filter((d) => d.date < t && isOpenJob(d));
  const upcoming = all.filter((d) => d.date >= t);
  const done = all.filter((d) => d.date < t && d.status === 'done').reverse();
  const todays = upcoming.filter((d) => d.date === t);
  const todayOpen = todays.filter(isOpenJob).length;
  const open = upcoming.filter(isOpenJob).reduce((n, d) => n + d.open, 0);
  const wrap = $app.querySelector('.wrap');
  wrap.innerHTML = `${unitSwitchHtml('jobs')}${searchBarHtml()}<div id="u-normal"><div class="hero"><div class="label">Today · ${esc(fmtDate(t))}</div>
      <div class="big">${todays.length ? `${todays.length} job${todays.length > 1 ? 's' : ''} today${todayOpen < todays.length ? ` · ${todays.length - todayOpen} completed` : ''}` : 'No job today'}</div>
      <div class="line">${upcoming.filter(isOpenJob).length} open${open ? ` · <b>${open} place(s) still open</b> – use 🆘 Emergency person` : ''}</div>
      <div class="row"><a class="call" href="#" id="book">+ Book delivery / service / loading</a></div></div>
    ${pendingPast.length ? `<div class="section"><h2>⚠ Earlier jobs not marked completed</h2><div class="grid">${pendingPast.map((d) => deliveryCard(d, 'unit', t)).join('')}</div></div>` : ''}
    ${upcoming.length ? groupByDate(upcoming, t, 'unit') : '<div class="card muted">Nothing booked. Tap "Book delivery / service", choose how many helpers and if an installation / service person is needed – the team is picked automatically.</div>'}
    ${done.length ? `<div class="section"><h2>Completed – last 30 days (${done.length})</h2>${done.some((d) => d.allowance && d.allowance.minutes == null) ? '<p class="small"><span class="badge warn">Some jobs have no start time</span> – open them and tap "🕒 Add times" so the expense can be worked out.</p>' : ''}<div class="done-list alone">${done.map((d) => doneRow(d, 'unit', t)).join('')}</div></div>` : ''}</div>`;
  document.getElementById('book').onclick = (e) => { e.preventDefault(); deliveryForm('/unit', null, renderUnit); };
  bindDeliveryButtons(document.getElementById('u-normal'), '/unit', all, renderUnit);
  bindSearch(wrap, '/unit', 'unit', document.getElementById('u-normal'), renderUnit);
  bindUnitSwitch();
}

// ---------- staff view ----------
async function renderStaff() {
  $app.innerHTML = topbar(state.me.name) + '<div class="wrap"><div class="loading">Loading…</div></div>';
  bindLogout();
  const data = await api('/staff/home');
  if (['fableader', 'fabhelper', 'fabmanager'].includes(data.me.role)) return renderFabStaff();
  if (['bendleader', 'bendmanager', 'bendcompany', 'bendcoleader'].includes(data.me.role)) return renderBendStaff();
  if (data.me.role === 'leader') {
    // Team leaders only do assembly.
    $app.querySelector('.wrap').innerHTML = `<div class="hero"><div class="label">Today · ${esc(fmtDate(data.today))}</div><div class="big">👷 Team leader – assembly</div>
      <div class="line">Tap ▶ Start when you begin a machine and ✓ Assembled when it is done.</div></div>`;
    await staffAssemblyHtml($app.querySelector('.wrap'));
    return;
  }
  const todays = data.jobs.filter((j) => j.date === data.today);
  const hero = todays.length
    ? todays.map((j) => `<div class="hero${j.status === 'done' ? ' off' : ''}"><div class="label">Today · ${esc(SESSION_NAMES[j.session])} · ${j.type === 'service' ? '🔧 service' : 'delivery'} · you are ${j.myRole === 'installer' ? (j.type === 'service' ? 'service person' : 'installation person') : 'helper'}${j.extra ? ' (emergency)' : ''}${j.status === 'done' ? ' · ✓ completed' : j.status === 'started' ? ' · started' : ''}</div>
        <div class="big">${esc(j.unitName)}</div>
        ${j.customer ? `<div class="line">👤 ${esc(j.customer)}${j.machine ? ' · ' + esc(j.machine) : ''}</div>` : ''}
        ${j.address ? `<div class="line">📍 ${esc(j.address)}</div>` : ''}
        ${j.notes ? `<div class="line">📝 ${esc(j.notes)}</div>` : ''}
        <div class="line small">Team: ${j.team.filter((x) => x.person).map((x) => esc(x.person.name)).join(', ')}</div>
        <div class="row">${j.unit && j.unit.phone ? `<a class="call" href="tel:${esc(j.unit.phone.replace(/[^\d+]/g, ''))}">📞 Call unit</a>` : ''}
        ${j.address ? `<a class="call" target="_blank" rel="noopener" href="${mapLink(j.address)}">🗺️ Map</a>` : ''}</div></div>`).join('')
    : `<div class="hero off"><div class="label">Today · ${esc(fmtDate(data.today))}</div><div class="big">${data.leaves.some((l) => l.from <= data.today) ? 'You are on leave' : 'No job today'}</div></div>`;
  const later = data.jobs.filter((j) => j.date > data.today);
  $app.querySelector('.wrap').innerHTML = `${hero}
    <div class="row section"><h2 style="margin:0">Next jobs</h2><div class="spacer"></div><span class="badge ok">${data.monthDuties} job${data.monthDuties === 1 ? '' : 's'} this month</span>${data.monthExpense ? ` <span class="badge w4">💰 ₹${data.monthExpense} expense this month</span>` : ''}</div>
    ${later.length ? `<div class="grid">${later.map((d) => deliveryCard(d, 'staff', data.today)).join('')}</div>` : '<div class="card muted">Nothing planned yet.</div>'}`;
  await staffAssemblyHtml($app.querySelector('.wrap'));
}

// ---------- admin ----------
const TABS = [
  ['today', 'Today'],
  ['deliveries', 'Deliveries'],
  ['units', 'Units'],
  ['people', 'Helpers & installers'],
  ['leaves', 'Leave'],
  ['fab', '🔩 Bending, Fab & Painting'],
  ['assembly', '🛠️ Assembly'],
  ['report', 'Report'],
  ['sheet', 'Clients & machines'],
  ['settings', 'Settings'],
];

async function loadAdmin() {
  const q = state.from ? `?from=${state.from}&to=${state.to}` : '';
  state.admin = await api('/admin/data' + q);
  state.today = state.admin.today;
  state.defaultHelpers = state.admin.settings.defaultHelpers;
  state.allowance = state.admin.settings.allowance;
  if (!state.from) { state.from = state.admin.from; state.to = state.admin.to; }
}

async function renderAdmin() {
  if (!document.querySelector('.tabs')) {
    $app.innerHTML = topbar('Admin: ' + state.me.name) +
      `<nav class="tabs">${TABS.map(([k, l]) => `<button data-tab="${k}">${l}</button>`).join('')}</nav><div class="wrap" id="main"><div class="loading">Loading…</div></div>`;
    bindLogout();
    $app.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { state.tab = b.dataset.tab; renderAdmin(); }));
  }
  $app.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === state.tab));
  try {
    await loadAdmin();
  } catch (ex) {
    if (state.me) document.getElementById('main').innerHTML = `<div class="error">${esc(ex.message)}</div>`;
    return;
  }
  const tabA = $app.querySelector('[data-tab=assembly]');
  if (tabA) tabA.innerHTML = `🛠️ Assembly${A().asmRequests ? ` <span class="badge bad">${A().asmRequests}</span>` : ''}`;
  const main = document.getElementById('main');
  const views = { today: adminToday, deliveries: adminDeliveries, units: adminUnits, people: adminPeople, leaves: adminLeaves, report: adminReport, assembly: adminAssembly, fab: adminFab, sheet: adminSheet, settings: adminSettings };
  await views[state.tab](main);
}

const A = () => state.admin;
const personOf = (id) => A().people.find((p) => p.id === id) || A().allPeople.find((p) => p.id === id);
const onLeaveOn = (personId, date) => A().leaves.some((l) => l.personId === personId && l.from <= date && date <= l.to);
const canDo = (p, role) => p.role === role || p.role === 'both';

// --- Today ---
async function adminToday(main) {
  const t = A().today;
  if (!A().units.length || !A().people.length) {
    main.innerHTML = `<div class="card"><h2>Welcome! Let's set things up</h2>
      <ol><li>Go to <b>Units</b> and add your units (each gets its own login).</li>
      <li>Go to <b>Helpers &amp; installers</b> and add each unit's helpers and installation persons. Tick <b>Emergency backup</b> for people who should only be used when the others are short.</li>
      <li>Each unit logs in and books a delivery or service: date, how many helpers, installation yes/no.</li>
      <li>The team is picked automatically and fairly from all units. Units can ask for an 🆘 emergency person any time, and mark the job ✓ Completed when done.</li></ol></div>`;
    return;
  }
  // Today's jobs may be outside the chosen range; fetch today explicitly, plus older open jobs.
  const day = await api(`/admin/data?from=${t}&to=${t}`);
  const older = await api(`/admin/data?from=${addDays(t, -30)}&to=${addDays(t, -1)}`);
  const todays = day.deliveries.filter((d) => d.status !== 'cancelled').sort((a, b) => (isOpenJob(b) ? 1 : 0) - (isOpenJob(a) ? 1 : 0));
  const pendingPast = older.deliveries.filter(isOpenJob);
  const openToday = todays.filter(isOpenJob);
  const busy = new Set(openToday.flatMap((d) => d.team.filter((x) => x.person).map((x) => x.person.id)));
  const free = A().people.filter((p) => p.active && !busy.has(p.id));
  const tag = (p) => `${esc(p.name)} ${onLeaveOn(p.id, t) ? '<span class="badge warn">leave</span>' : p.backup ? '<span class="badge bad">backup</span>' : ''}`;
  const doneCount = todays.length - openToday.length;
  main.innerHTML = `${A().asmRequests ? `<div class="card section alert-card"><b>📝 ${A().asmRequests} request${A().asmRequests > 1 ? 's' : ''} from team leaders waiting for your approval</b> (new machines / old machines) <button class="small primary" id="go-asm">Open</button></div>` : ''}<div class="row section"><div><h1>Today · ${esc(fmtDate(t, { weekday: 'long', day: 'numeric', month: 'long' }))}</h1>
      <div class="muted">${todays.length} job${todays.length === 1 ? '' : 's'}${doneCount ? ` · ${doneCount} completed` : ''} · ${busy.size} people out now${openToday.some((d) => d.open) ? ` · <b class="empty">${openToday.reduce((n, d) => n + d.open, 0)} place(s) open</b>` : ''}</div></div>
      <div class="spacer"></div><button class="primary" id="add">+ New job</button></div>
    ${pendingPast.length ? `<div class="section"><h2>⚠ Earlier jobs not marked completed</h2><div class="grid">${pendingPast.map((d) => deliveryCard(d, 'admin', t)).join('')}</div></div>` : ''}
    ${todays.length ? jobsBlock(todays, 'admin', t) : '<div class="card muted">No job today.</div>'}
    <div class="card" style="margin-top:12px"><h3>Free now (not on an open job)</h3>
      <div class="small"><b>Helpers:</b> ${free.filter((p) => canDo(p, 'helper')).map(tag).join(' &nbsp; ') || '<span class="muted">none</span>'}</div>
      <div class="small" style="margin-top:4px"><b>Installation / service:</b> ${free.filter((p) => canDo(p, 'installer')).map(tag).join(' &nbsp; ') || '<span class="muted">none</span>'}</div></div>`;
  document.getElementById('add').onclick = () => deliveryForm('/admin', null, renderAdmin, t);
  const goAsm = document.getElementById('go-asm');
  if (goAsm) goAsm.onclick = () => { state.tab = 'assembly'; renderAdmin(); };
  bindDeliveryButtons(main, '/admin', [...todays, ...pendingPast], renderAdmin);
}

function changePlace(d, role, slot) {
  const current = d.team.find((t) => t.role === role && t.slot === slot && !t.extra);
  const opts = A().people.filter((p) => p.active && canDo(p, role)).map((p) => {
    const leave = onLeaveOn(p.id, d.date);
    const there = A().deliveries.find((x) => x.date === d.date && isOpenJob(x) && x.team.some((t) => t.person && t.person.id === p.id) && (x.id === d.id || x.session === 'FULL' || d.session === 'FULL' || x.session === d.session));
    const note = leave ? ' — on leave' : there && !(current && current.person && current.person.id === p.id) ? ` — on ${there.id === d.id ? 'this delivery' : there.unitName + ' delivery'} (will swap)` : '';
    return `<option value="${esc(p.id)}" ${current && current.person && current.person.id === p.id ? 'selected' : ''} ${leave ? 'disabled' : ''}>${p.backup ? '🆘 ' : ''}${esc(p.name)} (${esc(p.unitName || 'no unit')})${esc(note)}</option>`;
  }).join('');
  openModal(`<h2>Change ${role === 'installer' ? 'installation person' : 'helper'}</h2>
    <div class="muted">${esc(d.unitName)} · ${esc(fmtDate(d.date))} · ${esc(SESSION_NAMES[d.session])} · ${esc(placeName({ role, slot }, d))}</div>
    <label>Person</label><select name="personId" required><option value="">— choose —</option>${opts}</select>
    <p class="muted small">Only people of the matching kind are listed. If you only want someone else (anyone), close this and use "Absent".</p>
    <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Save</button></div>`,
  async (fd) => {
    if (!fd.get('personId')) throw new Error('Choose a person');
    await api(`/admin/deliveries/${d.id}/assign`, { method: 'POST', body: { role, slot, personId: fd.get('personId') } });
    toast('Saved');
    renderAdmin();
  });
}

// --- Deliveries ---
function adminDeliveries(main) {
  const t = A().today;
  const f = state.filter || { type: '', status: 'active' };
  const list = A().deliveries.filter((d) => (!f.type || d.type === f.type) &&
    (f.status === 'all' || (f.status === 'active' && d.status !== 'cancelled') || (f.status === 'open' && isOpenJob(d)) || (f.status === 'done' && d.status === 'done') || (f.status === 'cancelled' && d.status === 'cancelled')));
  const opt = (v, l, cur) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${l}</option>`;
  main.innerHTML = `${searchBarHtml()}<div id="a-normal"><div class="row section no-print">
      <button id="prev">◀ Prev</button><button id="this">Next 2 weeks</button><button id="next">Next ▶</button>
      <input type="date" id="from" value="${esc(A().from)}" style="width:auto"> to <input type="date" id="to" value="${esc(A().to)}" style="width:auto">
      <button id="go">Show</button>
      <select id="ft" style="width:auto">${opt('', 'Deliveries + services', f.type)}${opt('delivery', '🚚 Deliveries only', f.type)}${opt('service', '🔧 Services only', f.type)}${opt('loading', '📦 Loading / unloading only', f.type)}</select>
      <select id="fs" style="width:auto">${opt('active', 'All except cancelled', f.status)}${opt('open', 'Open only', f.status)}${opt('done', 'Completed only', f.status)}${opt('cancelled', 'Cancelled', f.status)}${opt('all', 'Everything', f.status)}</select>
      <div class="spacer"></div>
      <button id="print">🖨️ Print</button><button id="rebal">↻ Re-balance</button><button class="primary" id="add">+ New job</button></div>
    <h2 class="print-only">${esc(state.pub.orgName)} – ${esc(fmtDate(A().from))} to ${esc(fmtDate(A().to))}</h2>
    <p class="muted small no-print">${list.length} job(s) · ${list.filter((d) => d.status === 'done').length} completed · ${list.filter((d) => d.type === 'service').length} service(s)</p>
    ${list.length ? groupByDate(list, t, 'admin') : '<div class="card muted">No jobs match.</div>'}</div>`;
  const go = (from, to) => { state.from = from; state.to = to; renderAdmin(); };
  document.getElementById('prev').onclick = () => go(addDays(state.from, -14), addDays(state.to, -14));
  document.getElementById('next').onclick = () => go(addDays(state.from, 14), addDays(state.to, 14));
  document.getElementById('this').onclick = () => go(t, addDays(t, 13));
  document.getElementById('go').onclick = () => go(document.getElementById('from').value, document.getElementById('to').value);
  document.getElementById('ft').onchange = (e) => { state.filter = { ...f, type: e.target.value }; adminDeliveries(main); };
  document.getElementById('fs').onchange = (e) => { state.filter = { ...f, status: e.target.value }; adminDeliveries(main); };
  document.getElementById('print').onclick = () => window.print();
  document.getElementById('add').onclick = () => deliveryForm('/admin', null, renderAdmin);
  document.getElementById('rebal').onclick = () => openModal(`<h2>Re-balance teams</h2>
      <p>Teams normally stay as they are once made. Re-balance makes all open teams again from the chosen day, using the fairness rules. Past and completed jobs never change.</p>
      <label>Starting from</label><input type="date" name="from" value="${esc(addDays(t, 1))}" min="${esc(t)}">
      <label class="check"><input type="checkbox" name="keepManual" checked> Keep my manual changes</label>
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Re-balance</button></div>`,
    async (fd) => {
      await api('/admin/rebalance', { method: 'POST', body: { from: fd.get('from'), keepManual: fd.get('keepManual') === 'on' } });
      toast('Teams re-balanced');
      renderAdmin();
    });
  bindDeliveryButtons(document.getElementById('a-normal'), '/admin', list, renderAdmin);
  bindSearch(main, '/admin', 'admin', document.getElementById('a-normal'), renderAdmin);
}

// --- Units ---
function adminUnits(main) {
  const rows = A().units.map((u) => {
    const mine = A().people.filter((p) => p.unitId === u.id);
    const list = (role) => mine.filter((p) => canDo(p, role)).map((p) => `${esc(p.name)}${p.backup ? ' 🆘' : ''}${p.active ? '' : ' <span class="badge">inactive</span>'}`).join(', ') || '<span class="muted">—</span>';
    return `<tr>
      <td><b>${esc(u.name)}</b>${u.address ? `<div class="muted small">${esc(u.address)}</div>` : ''}</td>
      <td>${esc(u.contactName)}<div class="small">${telLink(u.phone)}</div></td>
      <td class="small">${list('helper')}</td>
      <td class="small">${list('installer')}</td>
      <td class="small">${mine.filter((p) => p.role === 'leader').map((p) => esc(p.name)).join(', ') || '<span class="muted">—</span>'}</td>
      <td><code>${esc(u.username)}</code></td>
      <td>${u.active ? '<span class="badge ok">Active</span>' : '<span class="badge">Inactive</span>'}</td>
      <td><button class="link" data-edit="${esc(u.id)}">Edit</button><button class="link" data-addp="${esc(u.id)}">+ Person</button></td></tr>`;
  }).join('');
  main.innerHTML = `<div class="row section"><h1>Units</h1><div class="spacer"></div><button class="primary" id="add">+ Add unit</button></div>
    ${A().units.length ? `<div class="table-wrap"><table><thead><tr><th>Unit</th><th>Contact</th><th>Helpers</th><th>Installation</th><th>Team leaders</th><th>Login ID</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="card muted">No units yet. Add your first unit.</div>'}
    <p class="muted small">🆘 = emergency backup person. Everyone is shared across all units for deliveries.</p>`;
  document.getElementById('add').onclick = () => unitForm();
  main.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => unitForm(A().units.find((u) => u.id === b.dataset.edit))));
  main.querySelectorAll('[data-addp]').forEach((b) => (b.onclick = () => personForm(null, b.dataset.addp)));
}

function unitForm(u) {
  const v = u || { name: '', contactName: '', phone: '', address: '', username: '', active: true };
  openModal(`<h2>${u ? 'Edit unit' : 'Add unit'}</h2>
    <div class="form-grid">
      <div><label>Unit name *</label><input name="name" required value="${esc(v.name)}"></div>
      <div><label>Contact person</label><input name="contactName" value="${esc(v.contactName)}"></div>
      <div><label>Phone</label><input name="phone" type="tel" value="${esc(v.phone)}"></div>
    </div>
    <label>Address</label><textarea name="address">${esc(v.address)}</textarea>
    <div class="form-grid">
      <div><label>Login ID *</label><input name="username" autocapitalize="none" value="${esc(v.username)}" placeholder="e.g. unit1"></div>
      <div><label>Password ${u ? '(leave blank to keep)' : '*'}</label><input name="password" type="text" autocomplete="new-password" ${u ? '' : 'required'}></div>
    </div>
    <label class="check"><input type="checkbox" name="active" ${v.active ? 'checked' : ''}> Active (can book deliveries)</label>
    <div class="actions">${u ? '<button type="button" class="danger" id="del">Remove</button><div class="spacer"></div>' : ''}<button value="cancel">Cancel</button><button class="primary" value="ok">Save</button></div>`,
  async (fd) => {
    const body = { name: fd.get('name'), contactName: fd.get('contactName'), phone: fd.get('phone'), address: fd.get('address'), username: fd.get('username'), password: fd.get('password'), active: fd.get('active') === 'on' };
    await api(u ? `/admin/units/${u.id}` : '/admin/units', { method: u ? 'PUT' : 'POST', body });
    toast(u ? 'Unit updated' : 'Unit added – now add its helpers');
    renderAdmin();
  });
  const del = document.getElementById('del');
  if (del) del.onclick = async () => {
    if (!confirm(`Remove ${u.name}? Its future deliveries are cancelled. Past history is kept.`)) return;
    try { await api(`/admin/units/${u.id}`, { method: 'DELETE' }); modal.close(); toast('Unit removed'); renderAdmin(); } catch (ex) { toast(ex.message, true); }
  };
}

// --- People ---
function adminPeople(main) {
  const units = A().units;
  const t = A().today;
  const statusOf = (p) => (!p.active ? 'inactive' : onLeaveOn(p.id, t) ? 'leave' : 'active');
  const row = (p) => `<tr data-pq="${esc([p.name, p.username, p.phone, p.unitName, ROLE_NAMES[p.role] || p.role].join(' ').toLowerCase())}" data-pst="${statusOf(p)}" data-pu="${esc(p.unitId || '')}">
    <td><b>${esc(p.name)}</b></td><td>${roleBadge(p.role)} ${p.backup ? '<span class="badge bad">🆘 Backup</span>' : ''}</td>
    <td>${esc(p.unitName || '—')}</td><td>${telLink(p.phone)}</td>
    <td>${p.canLogin ? `<code>${esc(p.username)}</code>` : '<span class="muted small">no login</span>'}</td>
    <td>${!p.active ? '<span class="badge">Inactive</span>' : onLeaveOn(p.id, t) ? '<span class="badge warn">On leave</span>' : '<span class="badge ok">Active</span>'}</td>
    <td><button class="link" data-edit="${esc(p.id)}">Edit</button></td></tr>`;
  const sorted = A().people.slice().sort((a, b) => (a.unitName || '').localeCompare(b.unitName || '') || a.role.localeCompare(b.role) || a.name.localeCompare(b.name));
  const count = (role) => A().people.filter((p) => p.active && canDo(p, role) && !p.backup).length;
  main.innerHTML = `<div class="row section"><div><h1>Helpers &amp; installation persons</h1>
      <div class="muted small">${count('helper')} regular helpers · ${count('installer')} regular installation persons · ${A().people.filter((p) => p.active && p.backup).length} emergency backup</div></div>
      <div class="spacer"></div><button class="primary" id="add">+ Add person</button></div>
    <div class="row" style="gap:8px;margin-bottom:8px;flex-wrap:wrap"><input id="pp-q" placeholder="🔍 Search name, login, phone, unit, work…" style="flex:2;min-width:200px">
      <select id="pp-st" style="width:auto"><option value="">All</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="leave">On leave</option></select>
      <select id="pp-u" style="width:auto"><option value="">All units</option>${units.filter((u) => !u.deleted).map((u) => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join('')}</select>
      <span class="small muted" id="pp-n"></span></div>
    ${A().people.length ? `<div class="table-wrap"><table id="pp-table"><thead><tr><th>Name</th><th>Work</th><th>Unit</th><th>Phone</th><th>Login</th><th>Status</th><th></th></tr></thead><tbody>${sorted.map(row).join('')}</tbody></table></div>` : `<div class="card muted">${units.length ? 'No people yet. Add your helpers and installation persons.' : 'Add a unit first.'}</div>`}
    <p class="muted small">Everyone is shared across all units, and work is shared equally. <b>Emergency backup</b> people are only used when regular people are not enough, or when a unit picks them for an emergency. A new person starts level with the others.</p>`;
  document.getElementById('add').onclick = () => personForm();
  main.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => personForm(A().people.find((p) => p.id === b.dataset.edit))));
  // 🔍 search + status / unit filter (remembered while the page is open)
  const q = document.getElementById('pp-q'), st = document.getElementById('pp-st'), un = document.getElementById('pp-u');
  const f = state.peopleFilter || (state.peopleFilter = { q: '', st: '', u: '' });
  q.value = f.q; st.value = f.st; un.value = f.u;
  const apply = () => {
    f.q = q.value; f.st = st.value; f.u = un.value;
    const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    let n = 0;
    main.querySelectorAll('#pp-table tbody tr').forEach((tr) => {
      const ok = words.every((w) => tr.dataset.pq.includes(w)) && (!st.value || tr.dataset.pst === st.value) && (!un.value || tr.dataset.pu === un.value);
      tr.hidden = !ok; if (ok) n++;
    });
    document.getElementById('pp-n').textContent = `${n} shown`;
  };
  q.oninput = apply; st.onchange = apply; un.onchange = apply; apply();
}

function personForm(p, unitId, role) {
  const v = p || { payType: role === 'bendcompany' || role === 'bendcoleader' ? 'payroll' : '', name: '', phone: '', role: role || 'helper', unitId: unitId || (A().units[0] || {}).id || '', backup: false, username: '', canLogin: false, active: true };
  openModal(`<h2>${p ? 'Edit person' : role === 'leader' ? 'Add team leader' : role === 'fableader' ? 'Add fab team leader' : role === 'fabhelper' ? 'Add fab helper' : role === 'fabmanager' ? 'Add fab manager' : role === 'bendleader' ? 'Add bending leader' : role === 'bendmanager' ? 'Add bending admin' : role === 'bendcompany' ? 'Add company bending employee' : role === 'bendcoleader' ? 'Add company bending team leader (payroll)' : 'Add helper / installation person'}</h2>
    <div class="form-grid">
      <div><label>Name *</label><input name="name" required value="${esc(v.name)}"></div>
      <div><label>Phone</label><input name="phone" type="tel" value="${esc(v.phone)}"></div>
      <div><label>Unit</label><select name="unitId"><option value="">— no unit / common —</option>${A().units.map((u) => `<option value="${esc(u.id)}" ${v.unitId === u.id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></div>
      <div><label>Work *</label><select name="role">${Object.entries(ROLE_NAMES).map(([k, l]) => `<option value="${k}" ${v.role === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div><label>Incentive reduction % <span class="small muted">(team leader share only)</span></label><input name="incentiveCut" type="number" min="0" max="100" value="${esc(v.incentiveCut || 0)}"></div>
      <div><label>Type</label><select name="payType"><option value="">— not set —</option><option value="contractor" ${v.payType === 'contractor' ? 'selected' : ''}>Contractor (production basis)</option><option value="payroll" ${v.payType === 'payroll' ? 'selected' : ''}>Payroll (incentive)</option></select></div>
    </div>
    <label class="check"><input type="checkbox" name="backup" ${v.backup ? 'checked' : ''}> 🆘 Emergency backup (only used when others are short or picked for an emergency)</label>
    <label class="check"><input type="checkbox" name="active" ${v.active ? 'checked' : ''}> Active</label>
    <h3 style="margin-top:14px">Login (optional)</h3>
    <div class="muted small">Give a PIN if this person should log in and see their deliveries.</div>
    <div class="form-grid">
      <div><label>Login ID</label><input name="username" autocapitalize="none" value="${esc(v.username)}" placeholder="defaults to phone number"></div>
      <div><label>Password / PIN ${v.canLogin ? '(leave blank to keep)' : ''}</label><input name="password" type="text" autocomplete="new-password"></div>
    </div>
    ${v.canLogin ? '<label class="check"><input type="checkbox" name="removeLogin"> Remove login</label>' : ''}
    <div class="actions">${p ? '<button type="button" class="danger" id="del">Remove</button><div class="spacer"></div>' : ''}<button value="cancel">Cancel</button><button class="primary" value="ok">Save</button></div>`,
  async (fd) => {
    const body = {
      name: fd.get('name'), phone: fd.get('phone'), unitId: fd.get('unitId'), role: fd.get('role'), payType: fd.get('payType'), incentiveCut: fd.get('incentiveCut'), backup: fd.get('backup') === 'on',
      username: fd.get('username'), password: fd.get('password'), active: fd.get('active') === 'on', removeLogin: fd.get('removeLogin') === 'on',
    };
    await api(p ? `/admin/people/${p.id}` : '/admin/people', { method: p ? 'PUT' : 'POST', body });
    toast(p ? 'Saved' : 'Person added');
    renderAdmin();
  });
  const del = document.getElementById('del');
  if (del) del.onclick = async () => {
    if (!confirm(`Remove ${p.name}? They are taken off future deliveries (and replaced). Past history is kept.`)) return;
    try { await api(`/admin/people/${p.id}`, { method: 'DELETE' }); modal.close(); toast('Person removed'); renderAdmin(); } catch (ex) { toast(ex.message, true); }
  };
}

// --- Leave ---
function adminLeaves(main) {
  const t = A().today;
  const opts = A().people.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(ROLE_NAMES[p.role])}${p.unitName ? ', ' + esc(p.unitName) : ''})</option>`).join('');
  const rows = A().leaves.map((l) => {
    const p = personOf(l.personId);
    const status = l.to < t ? '<span class="badge">Past</span>' : l.from <= t ? '<span class="badge warn">Now</span>' : '<span class="badge ok">Upcoming</span>';
    return `<tr><td><b>${esc(p ? p.name : '(removed)')}</b></td><td>${esc(fmtDate(l.from))}${l.to !== l.from ? ' → ' + esc(fmtDate(l.to)) : ''}</td><td>${esc(l.reason)}</td><td>${status}</td>
      <td>${l.to >= t ? `<button class="link" data-del="${esc(l.id)}">Cancel leave</button>` : ''}</td></tr>`;
  }).join('');
  main.innerHTML = `<h1>Leave / absence</h1>
    <form class="card section" id="leave-form"><div class="form-grid">
      <div><label>Person</label><select name="personId" required>${opts}</select></div>
      <div><label>From</label><input type="date" name="from" value="${esc(t)}" required></div>
      <div><label>To</label><input type="date" name="to" value="${esc(t)}" required></div>
      <div><label>Reason</label><input name="reason" placeholder="optional"></div></div>
      <div style="margin-top:12px"><button class="primary">Add leave</button></div>
      <p class="muted small">If the person was on a delivery in these days, only their place is filled by someone free; the rest of the team stays.</p></form>
    ${A().leaves.length ? `<div class="table-wrap"><table><thead><tr><th>Person</th><th>Dates</th><th>Reason</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}`;
  const form = document.getElementById('leave-form');
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/admin/leaves', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
      toast('Leave added – teams updated');
      renderAdmin();
    } catch (ex) { toast(ex.message, true); }
  };
  main.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
    try { await api(`/admin/leaves/${b.dataset.del}`, { method: 'DELETE' }); toast('Leave cancelled'); renderAdmin(); } catch (ex) { toast(ex.message, true); }
  }));
}

// --- Fairness report ---
async function adminReport(main) {
  const t = A().today;
  const from = state.repFrom || addDays(t, -29);
  const to = state.repTo || addDays(t, 30);
  const s = await api(`/admin/stats?from=${from}&to=${to}`);
  const max = Math.max(1, ...s.rows.flatMap((r) => Object.values(r.perUnit)));
  const heat = (n) => `<span class="heat" style="background:rgba(46,117,182,${(0.08 + 0.5 * n / max).toFixed(2)})">${n}</span>`;
  const spreadOf = (role) => {
    const v = s.rows.filter((r) => r.active && !r.backup && (r.role === role)).map((r) => r.total);
    return v.length ? Math.max(...v) - Math.min(...v) : 0;
  };
  const sh = spreadOf('helper');
  const si = spreadOf('installer');
  const ok = (n) => (n <= 1 ? '<span class="badge ok">Balanced</span>' : '<span class="badge warn">Check leave / new people</span>');
  // Time taken
  const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
  const work = (c) => durBetween(c.startedAt, c.completedAt);
  const total = (c) => durBetween(c.createdAt, c.completedAt);
  const timeRow = (label, list) => {
    const w = list.map(work).filter((x) => x != null && x >= 0);
    const tt = list.map(total).filter((x) => x != null && x >= 0);
    return `<tr><td><b>${esc(label)}</b></td><td class="num">${list.length}</td><td class="num">${esc(fmtDur(avg(w)) || '—')}</td><td class="num">${esc(fmtDur(avg(tt)) || '—')}</td></tr>`;
  };
  const byUnit = s.units.map((u) => [u.name, s.completed.filter((c) => c.unitId === u.id)]).filter(([, l]) => l.length);
  const timeCard = `<div class="card section"><h2>Time taken</h2>
    <div class="muted small">Work time = Start → Completed. Total time = request added → Completed (includes waiting for the booked day).${s.pending ? ` <span class="badge warn">${s.pending} earlier job(s) not marked completed</span>` : ''}</div>
    ${s.completed.length ? `<div class="table-wrap" style="margin-top:8px"><table><thead><tr><th></th><th class="num">Completed</th><th class="num">Avg work time</th><th class="num">Avg total time</th></tr></thead><tbody>
      ${timeRow('All jobs', s.completed)}${timeRow('🚚 Deliveries', s.completed.filter((c) => c.type !== 'service'))}${timeRow('🔧 Services', s.completed.filter((c) => c.type === 'service'))}
      ${byUnit.map(([n, l]) => timeRow(n, l)).join('')}</tbody></table></div>
    <details style="margin-top:8px"><summary class="small"><b>Each completed job</b></summary><div class="table-wrap" style="margin-top:6px"><table><thead><tr><th>Date</th><th>Unit</th><th>Customer</th><th>Requested</th><th>Started</th><th>Completed</th><th class="num">Work</th><th class="num">Total</th></tr></thead><tbody>
      ${s.completed.map((c) => `<tr><td>${esc(fmtDate(c.date))}${c.type === 'service' ? ' 🔧' : ''}</td><td>${esc(c.unitName)}</td><td>${esc(c.customer)}</td><td class="small">${esc(fmtTime(c.createdAt))}</td><td class="small">${esc(fmtTime(c.startedAt) || '—')}</td><td class="small">${esc(fmtTime(c.completedAt))}</td><td class="num">${esc(fmtDur(work(c)) || '—')}</td><td class="num">${esc(fmtDur(total(c)) || '—')}</td></tr>`).join('')}
    </tbody></table></div></details>` : '<p class="muted">No completed jobs in these dates yet.</p>'}</div>`;
  main.innerHTML = `<div class="row section"><h1>Report</h1><div class="spacer"></div>
      <input type="date" id="rf" value="${esc(from)}" style="width:auto"> to <input type="date" id="rt" value="${esc(to)}" style="width:auto"><button id="rgo">Show</button></div>
    ${timeCard}
    <div class="card section"><h2>💰 Expenses to pay</h2>
      <div class="muted small">Per person, for jobs completed in these dates, by work time (Start → Completed). Rules are in Settings.${s.noStart ? ` <span class="badge warn">${s.noStart} job(s) without start time – no expense; fix with "Edit times"</span>` : ''}</div>
      ${s.expenses.length ? `<div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>Person</th><th class="num">Completed jobs</th><th class="num">Jobs with expense</th><th class="num">Amount</th></tr></thead><tbody>
        ${s.expenses.map((r) => `<tr><td><b>${esc(r.name)}</b></td><td class="num">${r.jobs}</td><td class="num">${r.paidJobs}</td><td class="num"><b>₹${r.amount}</b></td></tr>`).join('')}
        <tr><td><b>Total</b></td><td></td><td></td><td class="num"><b>₹${s.expenses.reduce((n, r) => n + r.amount, 0)}</b></td></tr></tbody></table></div>
      <details style="margin-top:8px"><summary class="small"><b>Each job</b></summary><div class="table-wrap" style="margin-top:6px"><table><thead><tr><th>Date</th><th>Unit</th><th>Customer</th><th class="num">Work</th><th class="num">Per person</th><th class="num">People</th><th class="num">Total</th></tr></thead><tbody>
        ${s.completed.filter((c) => c.allowance).map((c) => `<tr><td>${esc(fmtDate(c.date))}${c.type === 'service' ? ' 🔧' : ''}</td><td>${esc(c.unitName)}</td><td>${esc(c.customer)}</td><td class="num">${c.allowance.minutes == null ? '<span class="badge warn">no start</span>' : esc(fmtDur(c.allowance.minutes * 60000))}</td><td class="num">₹${c.allowance.perPerson}</td><td class="num">${c.allowance.people.length}</td><td class="num"><b>₹${c.allowance.total}</b></td></tr>`).join('')}
      </tbody></table></div></details>` : '<p class="muted">No completed jobs in these dates yet.</p>'}</div>
    <div class="card section"><h2>Fairness</h2>${s.deliveries} jobs.
      <div class="small">Helpers – difference between most and least: <b>${sh}</b> ${ok(sh)}</div>
      <div class="small">Installation persons – difference: <b>${si}</b> ${ok(si)}</div>
      ${s.unfilled ? `<div class="small" style="margin-top:6px"><span class="badge bad">${s.unfilled} open places</span> – not enough people on some days.</div>` : ''}</div>
    <div class="table-wrap"><table><thead><tr><th>Person</th><th class="num">Total</th><th class="num">As helper</th><th class="num">As installer</th><th class="num">Emergency</th><th class="num">📦 Loading</th><th class="num">Leave days</th>${s.units.map((u) => `<th class="num">${esc(u.name)}</th>`).join('')}</tr></thead>
    <tbody>${s.rows.map((r) => `<tr><td><b>${esc(r.name)}</b> ${roleBadge(r.role)}${r.backup ? ' <span class="badge bad">backup</span>' : ''}${r.active ? '' : ' <span class="badge">inactive</span>'}<div class="small muted">${esc(r.unitName)}</div></td>
      <td class="num"><b>${r.total}</b></td><td class="num">${r.helper}</td><td class="num">${r.installer}</td><td class="num">${r.emergency}</td><td class="num">${r.loading || 0}</td><td class="num">${r.leaveDays}</td>${s.units.map((u) => `<td class="num">${heat(r.perUnit[u.id] || 0)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="muted small">Counts include planned future jobs up to the end date. The unit columns show how often each person went on that unit's jobs — an even spread means people are shuffled well across units.</p>`;
  document.getElementById('rgo').onclick = () => { state.repFrom = document.getElementById('rf').value; state.repTo = document.getElementById('rt').value; renderAdmin(); };
}

// --- Clients & machines (Google Sheet) ---
// Code for a NEW, separate Apps Script project (it does not touch any script already in the sheet).
const appsScriptCode = (sheetId) => `// Delivery Team – reads the client and machine tabs. Separate project, so it does not
// change any other script you already use with this sheet.
const KEY = 'CHANGE-THIS-TO-A-SECRET';
const SHEET_ID = '${sheetId || 'PASTE-YOUR-SHEET-ID-HERE'}';

function doGet(e) {
  const out = (obj) => ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
  if (!e || !e.parameter || e.parameter.key !== KEY) return out({ error: 'wrong key' });
  const tabs = String(e.parameter.tabs || 'Party,Machines').split(',').slice(0, 5);
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const data = {};
  tabs.forEach((name) => {
    const sh = ss.getSheetByName(name.trim());
    data[name] = sh ? sh.getDataRange().getDisplayValues() : null;
  });
  return out(data);
}`;
const sheetIdOf = (link) => ((String(link || '').match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/) || [])[1] || '');

async function adminSheet(main) {
  const s = await api('/admin/sheet');
  const connected = s.scriptUrl || s.sheetLink;
  main.innerHTML = `<div class="row section"><div><h1>Clients &amp; machines</h1>
      <div class="muted small">Copied from your Google Sheet, so units can pick the customer and machines when booking.</div></div>
      <div class="spacer"></div>${connected ? '<button class="primary" id="sync">↻ Sync now</button>' : ''}</div>
    <div class="card section">
      <div class="row"><span class="badge ok">${s.clients} clients</span><span class="badge w4">${s.machines} machine models</span><span class="badge w3">${s.makers} Entry by names</span>
      ${s.lastSync ? `<span class="small muted">Last sync ${esc(fmtTime(s.lastSync))} · syncs again every 3 hours</span>` : '<span class="small muted">Not synced yet</span>'}</div>
      ${s.lastError ? `<div class="error">${esc(s.lastError)}</div>` : ''}
      <div class="lookup" style="max-width:480px;margin-top:10px"><label>Test search</label><input id="tq" placeholder="type a party name, phone or city" autocomplete="off"><div id="tres" class="small" style="margin-top:6px"></div></div>
      ${s.makerList.length ? `<details style="margin-top:10px"><summary class="small"><b>Entry by names (${s.makerList.length})</b> – from the "${esc(s.makersColumn)}" column of "${esc(s.makersTab)}"</summary><div class="small" style="margin-top:6px">${s.makerList.map(esc).join(' · ')}</div></details>` : ''}
      ${s.machineList.length ? `<details style="margin-top:10px"><summary class="small"><b>Machine list (${s.machineList.length})</b></summary><div class="small" style="margin-top:6px;columns:2">${s.machineList.map((m) => `<div>${esc(m)}</div>`).join('')}</div></details>` : ''}
    </div>
    <form class="card section" id="sheet-form"><h2>Connect your Google Sheet</h2>
      <p class="small"><b>Recommended (sheet stays private):</b></p>
      <ol class="small">
        <li>Go to <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener"><b>script.google.com → New project</b></a> (a <b>new, separate</b> project – do <u>not</u> paste into a script you already use, like your quote app).</li>
        <li>Name it e.g. <i>Delivery Team link</i>. Delete the empty <code>myFunction</code> and paste the code below.</li>
        <li>In the code, change <code>CHANGE-THIS-TO-A-SECRET</code> to your own secret word (e.g. <code>ww-9x7k2</code>). Check <code>SHEET_ID</code> is your sheet's ID (the long part of the sheet link between <code>/d/</code> and <code>/edit</code>). Save.</li>
        <li>Click <b>Deploy → New deployment</b> → ⚙️ type <b>Web app</b> → Execute as <b>Me</b>, Who has access <b>Anyone</b> → <b>Deploy</b> → allow access.</li>
        <li>Copy the <b>Web app URL</b> and paste it below with the same secret word, then <b>Save &amp; sync</b>.</li>
      </ol>
      <div class="small" style="margin-bottom:6px">Your sheet link (fills in the SHEET_ID in the code): <input id="sid-link" placeholder="https://docs.google.com/spreadsheets/d/…/edit" value="${esc(s.sheetLink)}" style="margin-top:4px"></div>
      <details><summary class="small"><b>Show Apps Script code</b></summary><textarea readonly id="code" style="min-height:300px;font-family:monospace;font-size:12px">${esc(appsScriptCode(sheetIdOf(s.sheetLink)))}</textarea><button type="button" id="copy">📋 Copy code</button></details>
      <div class="form-grid">
        <div><label>Apps Script web app URL</label><input name="scriptUrl" value="${esc(s.scriptUrl)}" placeholder="https://script.google.com/macros/s/…/exec"></div>
        <div><label>Secret word ${s.key ? '(saved – leave blank to keep)' : ''}</label><input name="key" autocomplete="off" placeholder="${s.key ? '••••••' : 'same as in the script'}"></div>
        <div><label>Client tab name</label><input name="partyTab" value="${esc(s.partyTab)}"></div>
        <div><label>Machine tab name</label><input name="machineTab" value="${esc(s.machineTab)}"></div>
        <div><label>"Entry by" tab name</label><input name="makersTab" value="${esc(s.makersTab)}" placeholder="empty = type names freely"></div>
        <div><label>"Entry by" column</label><input name="makersColumn" value="${esc(s.makersColumn)}"></div>
      </div>
      <p class="small muted" style="margin-top:12px"><b>Other way:</b> share the sheet as "Anyone with the link can view" and paste the sheet link here (leave the Apps Script URL empty). Anyone with the link could then see the whole sheet.</p>
      <label>Google Sheet link</label><input name="sheetLink" value="${esc(s.sheetLink)}" placeholder="https://docs.google.com/spreadsheets/d/…">
      <p class="small muted">Client tab: uses columns PARTY, PARTY ADD, PARTY ADD2, CITY, CELL NO, CELLNO2. Machine tab: uses columns MACHINE and/or MODEL. Other columns are ignored.</p>
      <div class="actions" style="justify-content:flex-start"><button class="primary">Save &amp; sync</button></div>
    </form>`;
  const form = document.getElementById('sheet-form');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button.primary');
    btn.disabled = true;
    try {
      const r = await api('/admin/sheet', { method: 'PUT', body: Object.fromEntries(new FormData(form)) });
      state.machineList = null;
      toast(`Synced: ${r.clients} clients, ${r.machines} machines, ${r.makers} names`);
      state.makers = null;
      adminSheet(main);
    } catch (ex) { toast(ex.message, true); btn.disabled = false; }
  };
  const sync = document.getElementById('sync');
  if (sync) sync.onclick = async () => {
    sync.disabled = true;
    try { const r = await api('/admin/sheet/sync', { method: 'POST' }); state.machineList = null; state.makers = null; toast(`Synced: ${r.clients} clients, ${r.machines} machines, ${r.makers} names`); adminSheet(main); } catch (ex) { toast(ex.message, true); sync.disabled = false; }
  };
  document.getElementById('sid-link').oninput = (e) => { document.getElementById('code').value = appsScriptCode(sheetIdOf(e.target.value)); };
  document.getElementById('copy').onclick = () => {
    const c = document.getElementById('code');
    c.select();
    (navigator.clipboard ? navigator.clipboard.writeText(c.value) : Promise.reject()).then(() => toast('Code copied'), () => { document.execCommand('copy'); toast('Code copied'); });
  };
  let t = null;
  document.getElementById('tq').oninput = (e) => {
    clearTimeout(t);
    t = setTimeout(async () => {
      const r = await api('/lookup/clients?q=' + encodeURIComponent(e.target.value));
      document.getElementById('tres').innerHTML = r.clients.map((c) => `<div><b>${esc(c.name)}</b> · ${esc(c.phone)} · ${esc([c.address, c.city].filter(Boolean).join(', '))}</div>`).join('') || '<span class="muted">No match</span>';
    }, 200);
  };
}

// --- Settings ---
function adminSettings(main) {
  const s = A().settings;
  main.innerHTML = `<h1>Settings</h1>
    <p class="muted small">Running version <b>${esc(state.pub.version || '')}</b></p>
    <form class="card section" id="set-form">
      <div class="form-grid">
        <div><label>Company / app name</label><input name="orgName" value="${esc(s.orgName)}"></div>
        <div><label>Default helpers per delivery</label><input name="defaultHelpers" type="number" min="0" max="${state.pub.maxHelpers}" value="${esc(s.defaultHelpers)}"></div>
        <div><label>Time zone</label><input name="timezone" value="${esc(s.timezone)}"></div>
      </div>
      <h3 style="margin-top:16px">💰 Expense per person (by work time Start → Completed)</h3>
      <div class="muted small">Each line: from this many hours, pay this amount to each person on the job. Under the first line = nil.</div>
      <div class="slab-grid">
        <div><h4 style="margin:10px 0 0">🚚 Deliveries</h4><div id="dslabs"></div><button type="button" class="link" id="add-dslab">+ Add line</button></div>
        <div><h4 style="margin:10px 0 0">🔧 Services</h4><div id="slabs"></div><button type="button" class="link" id="add-slab">+ Add line</button></div>
      </div>
      <div class="form-grid">
        <div><label>Pay expense for</label><select name="appliesTo"><option value="all">Deliveries and services</option><option value="service" ${(s.allowance || {}).appliesTo === 'service' ? 'selected' : ''}>Services only</option></select></div>
        <div><label>Also re-calculate jobs completed from (optional)</label><input type="date" name="recalcFrom"></div>
      </div>
      <div style="margin-top:12px"><button class="primary">Save settings</button></div>
    </form>
    <form class="card section" id="pw-form"><h2>Admin login</h2>
      <div class="form-grid">
        <div><label>Username</label><input name="username" value="${esc(state.me.name)}" autocapitalize="none"></div>
        <div><label>Current password</label><input name="current" type="password" required autocomplete="current-password"></div>
        <div><label>New password</label><input name="next" type="password" required minlength="6" autocomplete="new-password"></div>
      </div><div style="margin-top:12px"><button class="primary">Change password</button></div></form>
    <div class="card"><h2>Backup</h2><p class="muted">Download all data (units, people, deliveries, history). Keep a copy safe; you can restore it any time.</p>
      <div class="row"><a class="btn" href="/api/admin/backup">⬇️ Download backup</a>
      <label class="btn" style="margin:0;font-weight:500">⬆️ Restore from file<input type="file" id="restore" accept=".json,application/json" hidden></label></div></div>`;
  const slabBox = (id) => document.getElementById(id);
  const slabRow = (x) => `<div class="row slab" style="margin-top:6px;flex-wrap:nowrap"><span>From</span><input class="sh" type="number" step="0.5" min="0.5" max="48" value="${esc(x.fromHours)}" style="width:70px"><span>h → ₹</span><input class="sa" type="number" min="0" value="${esc(x.amount)}" style="width:80px"> <button type="button" class="link danger" title="Remove">✕</button></div>`;
  const addSlab = (id, x) => {
    slabBox(id).insertAdjacentHTML('beforeend', slabRow(x));
    const r = slabBox(id).lastElementChild;
    r.querySelector('button').onclick = () => r.remove();
  };
  ((s.allowance && s.allowance.slabs) || []).forEach((x) => addSlab('slabs', x));
  ((s.allowance && (s.allowance.deliverySlabs || s.allowance.slabs)) || []).forEach((x) => addSlab('dslabs', x));
  document.getElementById('add-slab').onclick = () => addSlab('slabs', { fromHours: '', amount: '' });
  document.getElementById('add-dslab').onclick = () => addSlab('dslabs', { fromHours: '', amount: '' });
  const sf = document.getElementById('set-form');
  sf.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(sf);
    try {
      const readSlabs = (id) => [...document.querySelectorAll(`#${id} .slab`)].map((r) => ({ fromHours: Number(r.querySelector('.sh').value), amount: Number(r.querySelector('.sa').value) })).filter((x) => x.fromHours > 0);
      const slabs = readSlabs('slabs');
      const deliverySlabs = readSlabs('dslabs');
      const body = Object.fromEntries(fd);
      body.allowance = { appliesTo: body.appliesTo, slabs, deliverySlabs, recalcFrom: body.recalcFrom };
      delete body.appliesTo; delete body.recalcFrom;
      await api('/admin/settings', { method: 'PUT', body });
      state.pub.orgName = fd.get('orgName') || state.pub.orgName;
      toast('Settings saved');
      $app.innerHTML = '';
      renderAdmin();
    } catch (ex) { toast(ex.message, true); }
  };
  const pf = document.getElementById('pw-form');
  pf.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/admin/password', { method: 'POST', body: Object.fromEntries(new FormData(pf)) });
      state.me = await api('/me');
      toast('Password changed');
      pf.reset();
    } catch (ex) { toast(ex.message, true); }
  };
  document.getElementById('restore').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!confirm('Replace ALL current data with this backup?')) return;
    try {
      await api('/admin/restore', { method: 'POST', body: JSON.parse(await file.text()) });
      toast('Backup restored');
      renderAdmin();
    } catch (ex) { toast(ex.message, true); }
  };
}

// ---------- assembly (shared by admin / unit / team leader) ----------
// 🕒 Machines from painting allocated in the last 30 days: when, by whom, given to whom
function allocRecentHtml(list) {
  if (!(list || []).length) return '';
  return `<details class="card section"><summary><b>🕒 Allocated from painting – last 30 days (${list.length})</b> <span class="small muted">· when, by whom, given to whom</span></summary>
    <div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>When</th><th>Allocated by</th><th>Model no.</th><th>Unit</th><th class="num">Qty</th><th>Given to</th></tr></thead><tbody>
    ${list.map((x) => `<tr><td class="small">${esc(fmtTime(x.at))}</td><td>${esc(x.by)}</td><td>${esc(x.model)}</td><td>${esc(x.unitName)}</td><td class="num"><b>${x.qty}</b></td><td class="small">${(x.parts || []).map((pt) => `${esc(pt.name)} × ${pt.ids.length}${state.me && state.me.role === 'admin' ? ` <button class="link small" data-alloc-change="${esc(pt.ids.join(','))}" data-unit="${esc(x.unitId || '')}" data-name="${esc(pt.name)}" data-model="${esc(x.model)}">✎ Change</button>` : ''}`).join('<br>') || Object.entries(x.given).map(([n, c]) => `${esc(n)} × ${c}`).join('<br>')}</td></tr>`).join('')}
    </tbody></table></div></details>`;
}
// admin: ✎ Change – give allocated machines to another team leader
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-alloc-change]');
  if (!b) return;
  const ids = b.dataset.allocChange.split(',');
  const leaders = A().people.filter((p) => p.role === 'leader' && p.active && !p.deleted).sort((p, q) => (p.unitId === b.dataset.unit ? 0 : 1) - (q.unitId === b.dataset.unit ? 0 : 1) || p.name.localeCompare(q.name));
  openModal(`<h2>✎ Change team leader</h2><div class="muted">⚙️ ${esc(b.dataset.model)} · given to <b>${esc(b.dataset.name)}</b> (${ids.length})</div>
    <label>Give to *</label><select name="to" required><option value="">— choose —</option>${leaders.map((p) => `<option value="${esc(p.id)}">${p.unitId === b.dataset.unit ? '' : '🏢 ' + esc(p.unitName || '') + ' – '}${esc(p.name)}</option>`).join('')}</select>
    <label>How many? *</label><input name="qty" type="number" min="1" max="${ids.length}" value="${ids.length}" required>
    <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Save</button></div>`,
  async (fd) => {
    if (!fd.get('to')) throw new Error('Choose the team leader');
    const n = Math.max(1, Math.min(ids.length, Number(fd.get('qty')) || 1));
    const r = await api('/admin/assembly/alloc/change', { method: 'POST', body: { ids: ids.slice(0, n), toLeaderId: fd.get('to') } });
    toast(`${r.changed} given to ${r.name}`); render();
  });
});
// Machines arrived from painting, not given out yet. url: where Allocate posts (null = no button).
// ⏰ when the machines are allocated automatically (24 hours after they arrived)
function autoNote(arrivedAt) {
  if (!arrivedAt) return '';
  const t = new Date(new Date(arrivedAt).getTime() + 24 * 3600000);
  const hrs = Math.round((t - Date.now()) / 3600000);
  return `<span class="small" style="color:#b45309">⏰ Not allocated by <b>${esc(fmtTime(t.toISOString()))}</b> → auto-allocated${hrs > 0 ? ` (in about ${hrs} hr${hrs === 1 ? '' : 's'})` : ' (very soon)'}</span>`;
}
function arrivedHtml(list, url, unitId) {
  if (!list || !list.length) return '';
  const total = list.reduce((t, x) => t + x.qty, 0);
  return `<div class="card section" style="border-color:#f0c36d"><div class="row"><h3 style="margin:0">🎨 Arrived from painting – ${total} machine${total === 1 ? '' : 's'} not given out yet</h3><div class="spacer"></div>${url ? `<button class="primary small" data-allocate="${esc(url)}|${esc(unitId || '')}|">⚖️ Allocate all</button>` : ''}</div>
    ${list.map((x) => `<div class="godown-row"><span class="dr-main"><b>${esc(x.model)}</b>${(x.entries || []).length ? `<span class="small muted">${x.entries.map((e) => `<b>🕒 Arrived ${esc(fmtTime(e.at + ':00Z'))}</b> · ${esc(e.text)}${x.entries.length > 1 || e.qty > 1 ? ` × ${e.qty}` : ''}`).join('<br>')}</span>` : `<span class="small muted">🕒 Arrived ${esc(fmtTime(x.oldest))}</span>`}${autoNote(x.oldest)}</span><span class="godown-qty">${x.qty}</span>${url && url.startsWith('/admin') ? `<button class="small nowrap danger" data-arrived-qty="${esc(unitId || '')}|${x.qty}" data-model="${esc(x.model)}">✎ Qty</button> ` : ''}${url && url.startsWith('/admin') ? `<button class="small nowrap" data-arrived-move="${esc(unitId || '')}|${x.qty}" data-model="${esc(x.model)}">🏢 Unit</button> ` : ''}${url ? `<button class="small nowrap" data-arrived-fix="${esc(url.replace('/allocate', '/arrived/correct'))}|${esc(unitId || '')}|${x.qty}" data-model="${esc(x.model)}">✎ Correct</button> ` : ''}${url ? `<button class="small nowrap" data-allocate="${esc(url)}|${esc(unitId || '')}|${esc(x.model)}">⚖️ Allocate</button>` : ''}</div>`).join('')}
    ${url ? '<div class="small muted" style="margin-top:6px">Allocate shares them fairly between the team leaders (fewest open first), with an installation person and a helper. Not allocated within 24 hours → allocated automatically.</div>' : '<div class="small muted" style="margin-top:6px">A team leader of this unit presses ⚖️ Allocate to share them out. Not allocated within 24 hours → allocated automatically.</div>'}</div>`;
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-allocate]');
  if (!b) return;
  const [url, unitId, model] = b.dataset.allocate.split('|');
  if (!confirm(`Allocate ${model || 'all arrived machines'} now?`)) return;
  try {
    const r = await api(url, { method: 'POST', body: { unitId, model } });
    toast(`${r.allocated} allocated${r.given < r.allocated ? ` – ${r.allocated - r.given} waiting (team leaders full)` : ''}`);
    render();
    if (r.givenTo) setTimeout(() => openModal(`<h2>✓ Allocated – given to</h2>
      <div style="margin-top:8px">${Object.entries(r.givenTo).map(([k, c]) => { const [n, md] = k.split(' | '); return `<div class="row" style="padding:4px 0;border-bottom:1px solid #eee"><div><b>${n.startsWith('⏳') ? '' : '👷 '}${esc(n)}</b><div class="small muted">${esc(md)}</div></div><div class="spacer"></div><span class="godown-qty">${c}</span></div>`; }).join('')}</div>
      <div class="actions"><button class="primary" value="ok">OK</button></div>`, async () => {}), 300);
  } catch (ex) { toast(ex.message, true); }
});
// ✎ Correct a wrong model no. (painting lines and machines arrived from painting)
function modelFixForm(title, model, max, post, reload) {
  return async () => {
    const models = await loadMachineList();
    openModal(`<h2>✎ ${title}</h2><div class="muted">Wrong model: <b>${esc(model)}</b> (${max})</div>
      <label>Correct model no. *</label><input name="newModel" list="asm-models-mf" required placeholder="type and pick from the list">
      <datalist id="asm-models-mf">${models.map((x) => `<option value="${esc(typeof x === 'string' ? x : x.label)}"></option>`).join('')}</datalist>
      <label>How many? *</label><input name="qty" type="number" min="1" max="${esc(max)}" value="${esc(max)}" required>
      <p class="small muted">Only models with an assembly incentive rate can be chosen.</p>
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Save</button></div>`,
    async (fd) => { const r = await post({ newModel: fd.get('newModel'), qty: fd.get('qty') }); toast(`${r.changed} changed to ${r.model}`); reload(); });
  };
}
// admin: 🏢 Unit – arrived at the wrong unit, move to the correct one
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-arrived-move]');
  if (!b) return;
  const [unitId, max] = b.dataset.arrivedMove.split('|');
  const model = b.dataset.model;
  const from = (A().units.find((u) => u.id === unitId) || {}).name || '';
  openModal(`<h2>🏢 Correct unit</h2><div class="muted">⚙️ ${esc(model)} · now at <b>${esc(from)}</b> (${max})</div>
    <label>Correct unit *</label><select name="toUnitId" required><option value="">— choose —</option>${A().units.filter((u) => u.active && u.id !== unitId).map((u) => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join('')}</select>
    <label>How many? *</label><input name="qty" type="number" min="1" max="${esc(max)}" value="${esc(max)}" required>
    <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Move</button></div>`,
  async (fd) => {
    if (!fd.get('toUnitId')) throw new Error('Choose the correct unit');
    const r = await api('/admin/assembly/arrived/move', { method: 'POST', body: { unitId, model, toUnitId: fd.get('toUnitId'), qty: fd.get('qty') } });
    toast(`${r.moved} moved to ${r.unitName}`); render();
  });
});
// admin: ✎ Qty on machines arrived from painting
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-arrived-qty]');
  if (!b) return;
  const [unitId, max] = b.dataset.arrivedQty.split('|');
  const model = b.dataset.model;
  openModal(`<h2>✎ Quantity – arrived from painting</h2><div class="muted">⚙️ ${esc(model)} · now <b>${max}</b></div>
    <label>How many should STAY at this unit? *</label><input name="qty" type="number" min="0" max="999" value="${esc(max)}" required>
    <div class="small muted">Example: ${max} arrived but none should be here → enter <b>0</b> (all ${max} go back to painting / are cancelled). Only 1 is right → enter <b>1</b>.</div>
    <div id="aq-less"><label>The extra machines *</label>
      <div class="row"><label class="check"><input type="radio" name="action" value="back" checked> ↩ Back to painting (Out pressed by mistake)</label><label class="check"><input type="radio" name="action" value="cancel"> ✕ Cancel (wrong entry)</label></div></div>
    <div class="small muted">Higher = more machines are added as arrived.</div>
    <label>Reason *</label><input name="reason" required placeholder="e.g. only 3 came, 5 entered">
    <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Save</button></div>`,
  async (fd) => {
    if (!String(fd.get('reason') || '').trim()) throw new Error('Write the reason');
    const n = Number(fd.get('qty'));
    if (n === Number(max)) throw new Error(`Nothing changes – lower the number (e.g. 0 to send all ${max} back), or raise it to add more`);
    if (n < Number(max) && !confirm(`${fd.get('action') === 'back' ? 'Send back to painting' : 'Cancel'} ${Number(max) - n} × ${model}?`)) return;
    const r = await api('/admin/assembly/arrived/qty', { method: 'POST', body: { unitId, model, qty: n, action: fd.get('action'), reason: fd.get('reason') } });
    toast(r.added ? `${r.added} added` : r.changed ? `${r.changed} ${r.back ? 'sent back to painting' : 'cancelled'}` : 'No change');
    render();
  });
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-arrived-fix]');
  if (!b) return;
  const [url, unitId, max] = b.dataset.arrivedFix.split('|');
  modelFixForm('Correct model no. (arrived from painting)', b.dataset.model, max, (body) => api(url, { method: 'POST', body: { ...body, unitId, model: b.dataset.model } }), render)();
});
const ASM_STATUS = { waiting: ['warn', '⏳ Unallocated – team leaders full'], assigned: ['w4', 'Given'], started: ['w3', '🔧 Assembling'], done: ['ok', '✓ Assembled'] };
const monthNow = () => (state.today || new Date().toISOString().slice(0, 10)).slice(0, 7);
const ageText = (iso) => { if (!iso) return ''; const d = Math.floor((Date.now() - new Date(iso)) / 86400000); return d <= 0 ? 'today' : d === 1 ? '1 day' : d + ' days'; };

// who: 'admin' | 'unit' | 'staff'; me = staff person id (team leader)
function asmCard(m, who, me) {
  const [cls, label] = ASM_STATUS[m.status] || ['', m.status];
  const canWork = who === 'admin' || who === 'unit' || (who === 'staff' && m.leader && m.leader.id === me);
  const open = m.status === 'assigned' || m.status === 'started';
  const work = m.startedAt && m.completedAt ? fmtDur(new Date(m.completedAt) - new Date(m.startedAt)) : '';
  const p = (x, role) => (x ? `<b>${esc(x.name)}</b>${x.phone ? ' ' + telLink(x.phone) : ''}` : `<span class="muted">${role} –</span>`);
  const btns = [];
  if (canWork && m.status === 'assigned') btns.push(`<button class="small" data-asm-start="${esc(m.id)}">▶ Start</button>`);
  if (canWork && open) btns.push(`<button class="small primary" data-asm-done="${esc(m.id)}">✓ Assembled</button>`);
  if (who === 'staff' && open && m.leader && m.leader.id === me) btns.push(`<button class="small" data-asm-crew="${esc(m.id)}">👥 Change team</button>`);
  if (who === 'staff' && open && m.leader && m.leader.id === me) btns.push(`<button class="small" data-asm-divert="${esc(m.id)}">↪ Divert</button>`);
  if (who === 'admin' && m.status !== 'done') btns.push(`<button class="small" data-asm-assign="${esc(m.id)}">Change people</button>`);
  // only the login that made the entry (or the admin) may correct the model no.
  const mine = who === 'admin' || (m.creator && state.me && m.creator.role === state.me.role && m.creator.id === state.me.id);
  if (mine && (m.status !== 'done' || who === 'admin')) btns.push(`<button class="small" data-asm-model="${esc(m.id)}">✎ Edit model</button>`);
  if (who === 'admin' && m.status === 'done' && m.location === 'godown') btns.push(`<button class="small" data-asm-dispatch="${esc(m.id)}">🚚 Mark dispatched</button>`);
  if (who === 'admin' && m.status === 'done') btns.push(`<button class="small" data-asm-times="${esc(m.id)}">🕒 Edit times</button>`);
  if (who === 'admin' && m.status === 'started') btns.push(`<button class="small" data-asm-undo="${esc(m.id)}" title="Start was pressed by mistake">↩ Not started</button>`);
  if (who === 'admin' && m.status === 'done' && m.location === 'godown' && !(m.transfers || []).length) btns.push(`<button class="small" data-asm-undo="${esc(m.id)}" title="Assembled was pressed by mistake">↩ Not assembled</button>`);
  if (who === 'admin' && m.status !== 'done') btns.push(`<div class="spacer"></div><button class="small danger" data-asm-cancel="${esc(m.id)}">Cancel</button>`);
  return `<div class="card unit-card${m.status === 'done' ? ' done' : ''}">
    <div class="row"><div class="name">⚙️ ${esc(m.model)}</div><div class="spacer"></div><span class="badge ${cls}">${label}</span></div>
    <div class="small muted">${who !== 'unit' ? esc(m.unitName) + ' · ' : ''}${m.source === 'request' ? '📝 requested by team leader · ' : m.source === 'old' ? '📁 old entry · ' : m.source === 'stock' ? '📦 old stock · ' : ''}added ${esc(fmtTime(m.createdAt))}${m.entryBy ? ' by ' + esc(m.entryBy) : ''}</div>
    <div class="small" style="margin-top:6px">👷 Team leader: ${p(m.leader, 'none yet')}</div>
    <div class="small">🔧 Installation: ${p(m.installer, '')} · 🧰 Helper: ${p(m.helper, '')}</div>
    <div class="small muted" style="margin-top:4px">🕒 ${m.assignedAt ? `Given ${esc(fmtTime(m.assignedAt))}` : 'Not given yet'}${m.startedAt ? ` · Started ${esc(fmtTime(m.startedAt))}` : ''}${m.completedAt ? ` · <b>Assembled ${esc(fmtTime(m.completedAt))}</b>${work ? ` (${esc(work)})` : ''}` : open ? ` · pending ${esc(ageText(m.assignedAt))}` : ''}${m.timesEditedBy ? ` <span class="badge manual">✎ times by ${esc(m.timesEditedBy)}</span>` : ''}</div>
    ${m.status === 'done' && m.location ? `<div class="small" style="margin-top:4px">${m.location === 'dispatched' ? `<span class="badge ok">🚚 Dispatched</span>${m.dispatchParty ? ' to <b>' + esc(m.dispatchParty) + '</b>' : ''}${m.dispatchedAt ? ' · ' + esc(fmtTime(m.dispatchedAt)) : ''}` : '<span class="badge w4">🏬 In godown</span>'}</div>` : ''}
    ${m.transfers && m.transfers.length ? `<div class="small muted">${m.transfers.map((x) => `🏬 Moved ${esc(x.from)} → ${esc(x.to)} ${esc(fmtTime(x.at))}${x.by ? ' by ' + esc(x.by) : ''}`).join('<br>')}</div>` : ''}
    ${m.dispatchPhotos && m.dispatchPhotos.length ? `<div class="small" style="margin-top:6px"><b>🚚 Dispatch photo</b><div class="thumbs">${m.dispatchPhotos.map((ph) => `<span class="thumb"><a href="${esc(ph.url)}" target="_blank" rel="noopener"><img src="${esc(ph.url)}" alt="dispatch photo" loading="lazy"></a></span>`).join('')}</div></div>` : ''}
    ${m.dispatchIncentive && m.dispatchIncentive.amount ? `<div class="small expense">🚚 Dispatch incentive: ₹${m.dispatchIncentive.amount} to ${esc(m.dispatchIncentive.name || '')}</div>` : ''}
    ${m.incentive && (m.incentive.leader || m.incentive.installer) ? `<div class="small expense">🏆 Incentive: team leader ₹${m.incentive.leader} · installation ₹${m.incentive.installer}</div>` : ''}
    ${m.note ? `<div class="small">📝 ${esc(m.note)}</div>` : ''}
    ${m.crewEdits && m.crewEdits.length ? `<div class="small muted">${m.crewEdits.map((x) => `👥 Team changed by ${esc(x.by)} ${esc(fmtTime(x.at))}: ${x.from.installer !== x.to.installer ? `installation ${esc(x.from.installer || '–')} → ${esc(x.to.installer || '–')}` : ''}${x.from.installer !== x.to.installer && x.from.helper !== x.to.helper ? ', ' : ''}${x.from.helper !== x.to.helper ? `helper ${esc(x.from.helper || '–')} → ${esc(x.to.helper || '–')}` : ''}`).join('<br>')}</div>` : ''}
    ${m.modelEdits && m.modelEdits.length ? `<div class="small muted">${m.modelEdits.map((x) => `✎ Model corrected: <s>${esc(x.from)}</s> → ${esc(x.to)} by ${esc(x.by)} ${esc(fmtTime(x.at))}`).join('<br>')}</div>` : ''}
    ${m.diverts && m.diverts.length ? `<div class="small absent-log">${m.diverts.map((x) => `↪ Diverted by <b>${esc(x.from)}</b> to <b>${esc(x.to)}</b> ${esc(fmtTime(x.at))}${x.amount && who === 'admin' ? ` · ₹${x.amount} deducted from ${esc(x.from)}` : ''}${x.reason ? ` (${esc(x.reason)})` : ''}`).join('<br>')}</div>` : ''}
    ${m.photos && m.photos.length ? `<div class="small" style="margin-top:6px"><b>🏷️ Sticker photo</b><div class="thumbs">${m.photos.map((ph) => `<span class="thumb"><a href="${esc(ph.url)}" target="_blank" rel="noopener"><img src="${esc(ph.url)}" alt="machine sticker" loading="lazy"></a></span>`).join('')}</div></div>` : ''}
    ${btns.length ? `<div class="row no-print" style="margin-top:8px">${btns.join('')}</div>` : ''}</div>`;
}

// Summary: for each team leader, how many of each model are given / assembling / assembled.
// showDone: the "Assembled" column is for the admin only; team leaders and units see open work.
function asmSummary(items, showDone, doneLabel) {
  const groups = {};
  for (const m of items) {
    if (!showDone && m.status === 'done') continue;
    const leader = m.leader ? m.leader.name : '⏳ Waiting for a team leader';
    const g = (groups[leader] = groups[leader] || { models: {}, open: 0 });
    const r = (g.models[m.model] = g.models[m.model] || { given: 0, started: 0, done: 0, waiting: 0 });
    if (m.status === 'done') r.done++;
    else { g.open++; if (m.status === 'started') r.started++; else if (m.status === 'waiting') r.waiting++; else r.given++; }
  }
  const names = Object.keys(groups).sort((a, b) => (a.startsWith('⏳') ? 1 : 0) - (b.startsWith('⏳') ? 1 : 0) || a.localeCompare(b));
  if (!names.length) return '';
  const rows = names.flatMap((n) => Object.entries(groups[n].models).map(([model, r], i) => `<tr>${i === 0 ? `<td rowspan="${Object.keys(groups[n].models).length}"><b>${esc(n)}</b>${n.startsWith('⏳') ? '' : `<div class="small muted">${groups[n].open} open</div>`}</td>` : ''}
      <td>${esc(model)}</td><td class="num"><b>${r.given + r.started + r.waiting + (showDone ? r.done : 0)}</b></td><td class="num">${r.waiting || r.given || ''}</td><td class="num">${r.started || ''}</td>${showDone ? `<td class="num">${r.done || ''}</td>` : ''}</tr>`));
  return `<div class="card section"><h3 style="margin-top:0">📦 Given to each team leader</h3><div class="table-wrap"><table>
    <thead><tr><th>Team leader</th><th>Model no.</th><th class="num">Qty</th><th class="num">Not started</th><th class="num">Assembling</th>${showDone ? `<th class="num">${doneLabel || 'Assembled'}</th>` : ''}</tr></thead><tbody>${rows.join('')}</tbody></table></div>
    ${showDone ? `<div class="small muted" style="margin-top:4px">${doneLabel ? 'Assembled = still in the godown; machines transferred to another unit or dispatched to a client drop off.' : 'Assembled = last 30 days.'}</div>` : ''}</div>`;
}

// One short line per machine; tap it to open the full card (with its buttons).
// Model saved under a name that has no incentive rate: no incentive until it is corrected.
const NORATE = '<span class="badge bad small" style="align-self:flex-start">⚠ No incentive rate – correct the model no.</span>';
function asmRow(m, who, me) {
  const [cls, label] = ASM_STATUS[m.status] || ['', m.status];
  const crew = [m.installer && '🔧 ' + m.installer.name, m.helper && '🧰 ' + m.helper.name].filter(Boolean).join(' · ') || 'no team yet';
  const when = m.status === 'done'
    ? `${fmtTime(m.completedAt)}${m.location === 'dispatched' ? ' · 🚚' : m.location === 'godown' ? ' · 🏬' : ''}`
    : m.status === 'waiting' ? 'waiting ' + ageText(m.createdAt) : (m.status === 'started' ? 'started ' : 'given ') + ageText(m.startedAt || m.assignedAt);
  return `<details class="done-row asm-row"><summary>
      <span class="badge ${cls} asm-dot" title="${esc(label)}">${m.status === 'done' ? '✓' : m.status === 'started' ? '🔧' : m.status === 'waiting' ? '⏳' : '•'}</span>
      <span class="dr-main"><b>${esc(m.model)}</b>${m.noRate ? NORATE : ''}<span class="small muted">${esc(crew)}${who === 'admin' ? ' · ' + esc(m.unitName) : ''}</span></span>
      <span class="dr-side small">${esc(label.replace(/^[^ ]+ /, ''))}<br>${esc(when)}</span>
    </summary><div class="dr-body">${asmCard(m, who, me)}</div></details>`;
}

// Machines grouped by team leader (waiting ones last), as compact lists.
// Same model + status + team = one line "× N"; tap to see each machine (and its buttons).
function asmCluster(ms, who, me) {
  if (ms.length === 1) return asmRow(ms[0], who, me);
  const m = ms[0];
  const [cls, label] = ASM_STATUS[m.status] || ['', m.status];
  const uniq = (f) => [...new Set(ms.map(f).filter(Boolean))].join(', ');
  const crew = [uniq((x) => x.installer && x.installer.name) && '🔧 ' + uniq((x) => x.installer && x.installer.name), uniq((x) => x.helper && x.helper.name) && '🧰 ' + uniq((x) => x.helper && x.helper.name)].filter(Boolean).join(' · ') || 'no team yet';
  return `<details class="done-row asm-row asm-cluster"><summary>
      <span class="badge ${cls} asm-dot">${m.status === 'done' ? '✓' : m.status === 'started' ? '🔧' : m.status === 'waiting' ? '⏳' : '•'}</span>
      <span class="dr-main"><b>${esc(m.model)} <span class="qty-tag">× ${ms.length}</span></b>${m.noRate ? NORATE : ''}<span class="small muted">${esc(crew)}${who === 'admin' ? ' · ' + esc(m.unitName) : ''}</span></span>
      <span class="dr-side small">${esc(label.replace(/^[^ ]+ /, ''))}<br>tap to see each</span>
    </summary><div class="dr-body">${ms.map((x) => asmRow(x, who, me)).join('')}</div></details>`;
}

// Team summary as text, for copying / WhatsApp.
function teamText(name, g) {
  const by = {};
  for (const m of g) {
    const k = [m.status, m.model].join('|');
    const x = (by[k] ||= { m, n: 0, inst: new Set(), help: new Set() });
    x.n++;
    if (m.installer) x.inst.add(m.installer.name);
    if (m.helper) x.help.add(m.helper.name);
  }
  const part = (status, title) => {
    const rows = Object.values(by).filter((x) => x.m.status === status);
    if (!rows.length) return [];
    const total = rows.reduce((n, x) => n + x.n, 0);
    return [`${title} (${total})`, ...rows.map((x) => `• ${x.m.model} × ${x.n}${x.inst.size || x.help.size ? ` – ${[[...x.inst].join(', '), [...x.help].join(', ')].filter(Boolean).join(' / ')}` : ''}`), ''];
  };
  return [`*👷 ${name} – Assembly ${fmtDate(state.today || new Date().toISOString().slice(0, 10))}*`, `Total: ${g.length} machine${g.length > 1 ? 's' : ''}`, '',
    ...part('started', '🔧 Assembling'), ...part('assigned', '• Given, not started'), ...part('waiting', '⏳ Waiting'), ...part('done', '✓ Assembled')].join('\n').trim();
}

// Machines grouped by team leader (waiting ones last), as compact lists.
function asmGrouped(list, who, me) {
  const groups = {};
  for (const m of list) (groups[m.leader ? m.leader.name : '⏳ Unallocated – waiting for a free team leader'] ||= []).push(m);
  const names = Object.keys(groups).sort((a, b) => (a.startsWith('⏳') ? 1 : 0) - (b.startsWith('⏳') ? 1 : 0) || a.localeCompare(b));
  state.teamTexts = state.teamTexts || {};
  return names.map((n, gi) => {
    const g = groups[n];
    const started = g.filter((m) => m.status === 'started').length;
    const doneN = g.filter((m) => m.status === 'done').length;
    const clusters = {};
    for (const m of g) (clusters[[m.status, m.model].join('|')] ||= []).push(m);
    const tid = 't' + Math.random().toString(36).slice(2, 8) + gi;
    state.teamTexts[tid] = teamText(n.replace(/^⏳ /, ''), g);
    return `<div class="done-list asm-group"><div class="dl-head row"><span><b>👷 ${esc(n)}</b> <span class="muted">· ${g.length - doneN} open${started ? ` · ${started} assembling` : ''}${doneN ? ` · ✓ ${doneN} assembled` : ''}</span></span><span class="spacer"></span>
        <button type="button" class="link small" data-team-copy="${tid}">📋 Copy</button><button type="button" class="link small" data-team-wa="${tid}">📤 WhatsApp</button></div>
      ${Object.values(clusters).sort((a, b) => ({ started: 0, assigned: 1, waiting: 2, done: 3 }[a[0].status] ?? 1) - ({ started: 0, assigned: 1, waiting: 2, done: 3 }[b[0].status] ?? 1)).map((c) => asmCluster(c, who, me)).join('')}</div>`;
  }).join('');
}

function asmList(items, who, me) {
  const open = items.filter((m) => m.status !== 'done');
  const done = items.filter((m) => m.status === 'done');
  const admin = who === 'admin';
  // units / team leaders: assembled machines still in the godown are shown with each team leader
  if (!admin) return `${asmSummary(items, true, 'Assembled (in godown)')}${items.length ? asmGrouped(items, who, me) : '<div class="card muted">No machine pending.</div>'}`;
  return `${asmSummary(items, admin)}${open.length ? asmGrouped(open, who, me) : '<div class="card muted">No machine pending.</div>'}
    ${admin && done.length ? `<details class="card" style="margin-top:12px"><summary><b>✓ Assembled – last 30 days (${done.length})</b></summary><div style="margin-top:10px">${asmGrouped(done, who, me)}</div></details>` : ''}`;
}

// admin: ✕ Remove a team leader's divert deduction for the month
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-waive]');
  if (!b) return;
  const [leaderId, month] = b.dataset.waive.split('|');
  openModal(`<h2>✕ Remove divert deduction</h2><div class="muted"><b>${esc(b.dataset.name)}</b> · ${esc(month)} · −₹${esc(b.dataset.amt)}</div>
    <label>Reason *</label><input name="reason" required placeholder="e.g. diverted on admin's instruction">
    <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Remove deduction</button></div>`,
  async (fd) => {
    if (!String(fd.get('reason') || '').trim()) throw new Error('Write the reason');
    const r = await api('/admin/assembly/deductions/waive', { method: 'POST', body: { leaderId, month, reason: fd.get('reason') } });
    toast(`₹${r.amount} deduction removed`); render();
  });
});
async function asmBoardHtml(month, maxPending) {
  const b = await api('/assembly/board?month=' + month);
  const admin = state.me && state.me.role === 'admin'; // deduction columns: admin only
  const lead = b.leaders.map((r, i) => `<tr><td>${i < 3 && r.done ? ['🥇', '🥈', '🥉'][i] : i + 1}</td><td><b>${esc(r.name)}</b><div class="small muted">${esc(r.unitName)}</div></td>
      <td class="num"><b>${r.done}</b></td><td class="num">${r.pending >= (maxPending || 6) ? `<span class="badge bad">${r.pending} – full</span>` : r.pending}${r.oldestPending ? `<div class="small muted">oldest ${esc(ageText(r.oldestPending))}</div>` : ''}</td>
      <td class="num">${r.avgMinutes == null ? '—' : esc(fmtDur(r.avgMinutes * 60000))}</td>${admin ? `<td class="num">₹${r.incentive}</td><td class="num">${r.deduction ? `<span class="empty">−₹${r.deduction}</span><div class="small muted">${r.diverted} diverted</div><button class="link small" data-waive="${esc(r.id)}|${esc(month)}" data-name="${esc(r.name)}" data-amt="${r.deduction}">✕ Remove</button>` : '—'}</td><td class="num"><b>₹${r.incentive - (r.deduction || 0)}</b></td>` : `<td class="num"><b>₹${r.incentive}</b></td>`}<td class="num muted">${r.allTime}</td></tr>`).join('');
  const inst = b.installers.map((r) => `<tr><td><b>${esc(r.name)}</b></td><td class="num">${r.done}</td><td class="num"><b>₹${r.incentive}</b></td></tr>`).join('');
  return `<div class="card section"><div class="row"><h2 style="margin:0">🏆 Assembly scoreboard</h2><div class="spacer"></div><input type="month" id="asm-month" value="${esc(month)}" style="width:auto"></div>
    <div class="small muted">${b.totalDone} machine(s) assembled in this month${b.waiting ? ` · <span class="badge warn">${b.waiting} waiting for a free team leader</span>` : ''}. Pending = given but not assembled yet (team leaders with ${maxPending || 6} pending get no new machine).</div>
    ${lead ? `<div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>#</th><th>Team leader</th><th class="num">Assembled</th><th class="num">Pending</th><th class="num">Avg time</th>${admin ? '<th class="num">Incentive</th><th class="num">Deduction</th><th class="num">Net</th>' : '<th class="num">Incentive</th>'}<th class="num">All time</th></tr></thead><tbody>${lead}</tbody></table></div>` : '<p class="muted">No team leaders yet.</p>'}
    ${inst ? `<h3 style="margin-top:12px">Installation persons</h3><div class="table-wrap"><table><thead><tr><th>Name</th><th class="num">Assembled</th><th class="num">Incentive</th></tr></thead><tbody>${inst}</tbody></table></div>` : ''}</div>`;
}

// Where the machine is after assembly.
// An assembled machine always goes into godown stock. Sending it to a client is done
// only from the Dispatch login (with dispatch photo), once it is in the godown.
function asmLocationFields() {
  return `<label>📍 Where is the machine now?</label>
    <div class="note small">🏬 It goes into <b>godown stock</b>. Dispatch to a client is done from the 🚚 Dispatch login.</div>`;
}
function bindLocation() {}
function locationValue() {
  return { location: 'godown' };
}

// Start date + time and end date + time (assembly can take more than a day).
function asmTimesForm(m, endIso, old) {
  const st = localInput(m.startedAt);
  const en = localInput(endIso);
  const sDate = st ? st.slice(0, 10) : en.slice(0, 10); // start not pressed: same day as the end, type the time
  return `<div class="form-grid">
      <div><label>Start date *</label><input type="date" id="a-sd" value="${esc(sDate)}"></div>
      <div><label>Start time * ${m.startedAt || old ? '' : '<span class="badge warn">Start not pressed</span>'}</label><input type="time" id="a-st" value="${esc(st.slice(11))}"></div>
      <div><label>End date *</label><input type="date" id="a-ed" value="${esc(en.slice(0, 10))}"></div>
      <div><label>End time *</label><input type="time" id="a-et" value="${esc(en.slice(11))}"></div>
    </div>`;
}
function asmTimesValue() {
  const g = (id) => document.getElementById(id).value;
  if (!g('a-sd') || !g('a-st')) throw new Error('Start date and time are compulsory');
  if (!g('a-ed') || !g('a-et')) throw new Error('End date and time are compulsory');
  const s = new Date(`${g('a-sd')}T${g('a-st')}`);
  const e = new Date(`${g('a-ed')}T${g('a-et')}`);
  if (!(e > s)) throw new Error('End must be after start');
  return { startedAt: s.toISOString(), completedAt: e.toISOString() };
}

function bindAsm(root, base, items, reload) {
  const find = (id) => items.find((m) => m.id === id);
  root.querySelectorAll('[data-team-copy]').forEach((b) => (b.onclick = async () => {
    const text = state.teamTexts[b.dataset.teamCopy] || '';
    try { await navigator.clipboard.writeText(text); toast('Team details copied – paste in WhatsApp'); }
    catch { prompt('Copy this text:', text); }
  }));
  root.querySelectorAll('[data-team-wa]').forEach((b) => (b.onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent(state.teamTexts[b.dataset.teamWa] || ''), '_blank')));
  const post = async (url, msg, body) => { try { await api(url, { method: 'POST', body }); toast(msg); reload(); } catch (ex) { toast(ex.message, true); } };
  root.querySelectorAll('[data-asm-start]').forEach((b) => (b.onclick = () => post(`${base}/${b.dataset.asmStart}/start`, 'Started – time noted')));
  root.querySelectorAll('[data-asm-done]').forEach((b) => (b.onclick = () => {
    const m = find(b.dataset.asmDone);
    openModal(`<h2>Machine assembled</h2><div class="muted">⚙️ ${esc(m.model)} · ${esc(m.unitName)}</div>
      <p class="small"><b>Start and end date / time are compulsory.</b> Change them if Start was not pressed on time.</p>
      ${asmTimesForm(m, new Date().toISOString())}
      <label>🏷️ Photo of the machine sticker (JPG) ${base.startsWith('/admin') ? '(optional for admin)' : '*'}</label>
      <div class="muted small">Take a clear photo of the sticker / name plate on the assembled machine. It is saved as JPG.</div>
      <div id="a-photos"></div>
      ${asmLocationFields()}
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">✓ Assembled</button></div>`,
    async () => {
      const times = asmTimesValue();
      const photos = getPhotos();
      if (!photos.length && !base.startsWith('/admin')) throw new Error('Take a photo (JPG) of the machine sticker first');
      await api(`${base}/${m.id}/complete`, { method: 'POST', body: { ...times, photos, ...locationValue() } });
      toast('Assembled – well done!');
      reload();
    });
    const getPhotos = photoPicker(document.getElementById('a-photos'));
    bindLocation();
  }));
  root.querySelectorAll('[data-asm-undo]').forEach((b) => (b.onclick = async () => {
    const m = find(b.dataset.asmUndo);
    const q = m.status === 'started' ? `Put ${m.model} back to NOT STARTED? (Start was pressed by mistake)` : `Put ${m.model} back to ASSEMBLING? Its end time, godown entry and incentive are removed.`;
    if (!confirm(q)) return;
    try { await api(`/admin/assembly/${m.id}/undo`, { method: 'POST' }); toast('Corrected'); reload(); } catch (ex) { toast(ex.message, true); }
  }));
  root.querySelectorAll('[data-asm-crew]').forEach((b) => (b.onclick = async () => {
    const m = find(b.dataset.asmCrew);
    const r = await api('/staff/assembly');
    const others = items.filter((x) => x.id !== m.id && x.leader && m.leader && x.leader.id === m.leader.id && (x.status === 'assigned' || x.status === 'started')).length;
    const sel = (name, roles, cur) => `<select name="${name}"><option value="">— keep —</option>${r.crew.filter((x) => roles.includes(x.role)).map((x) => `<option value="${esc(x.id)}" ${cur && cur.id === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`;
    openModal(`<h2>👥 Change team</h2><div class="muted">⚙️ ${esc(m.model)}</div>
      <label>🔧 Installation person</label>${sel('installerId', ['installer', 'both'], m.installer)}
      <label>🧰 Helper</label>${sel('helperId', ['helper', 'both'], m.helper)}
      ${others ? `<label class="check"><input type="checkbox" name="all"> Also use this team on my other ${others} open machine${others > 1 ? 's' : ''}</label>` : ''}
      <p class="muted small">The change is shown on the machine card.</p>
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Save</button></div>`,
    async (fd) => {
      await api(`/staff/assembly/${m.id}/crew`, { method: 'POST', body: { installerId: fd.get('installerId'), helperId: fd.get('helperId'), all: fd.get('all') === 'on' } });
      toast('Team changed');
      reload();
    });
  }));
  root.querySelectorAll('[data-asm-model]').forEach((b) => (b.onclick = async () => {
    const m = find(b.dataset.asmModel);
    const same = items.filter((x) => x.id !== m.id && x.model === m.model && (m.status === 'done' ? true : x.status !== 'done') && (base.startsWith('/staff') ? x.leader && m.leader && x.leader.id === m.leader.id : x.unitId === m.unitId)).length;
    const models = await loadMachineList();
    openModal(`<h2>✎ Edit model no.</h2><div class="muted">Now: ⚙️ ${esc(m.model)}</div>
      <label>Correct model no. *</label><input name="model" list="asm-models-e" required value="${esc(m.model)}">
      <datalist id="asm-models-e">${models.map((x) => `<option value="${esc(typeof x === 'string' ? x : x.label)}"></option>`).join('')}</datalist>
      ${same ? `<label class="check"><input type="checkbox" name="all" checked> Also change the other ${same} machine${same > 1 ? 's' : ''} with “${esc(m.model)}”</label>` : ''}
      ${m.status === 'done' ? '<p class="small">This machine is assembled – the incentive is worked out again for the new model.</p>' : ''}
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Save</button></div>`,
    async (fd) => {
      const r = await api(`${base}/${m.id}/model`, { method: 'POST', body: { model: fd.get('model'), all: fd.get('all') === 'on' } });
      toast('Model no. corrected');
      reload();
    });
  }));
  root.querySelectorAll('[data-asm-dispatch]').forEach((b) => (b.onclick = () => {
    const m = find(b.dataset.asmDispatch);
    openModal(`<h2>🚚 Mark dispatched</h2><div class="muted">⚙️ ${esc(m.model)} · now in godown</div>
      <label>Client / party name</label><input name="party" placeholder="optional">
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Dispatched</button></div>`,
    async (fd) => { await api(`${base}/${m.id}/dispatch`, { method: 'POST', body: Object.fromEntries(fd) }); toast('Marked dispatched'); reload(); });
  }));
  root.querySelectorAll('[data-asm-divert]').forEach((b) => (b.onclick = async () => {
    const m = find(b.dataset.asmDivert);
    const r = await api('/staff/assembly/leaders');
    openModal(`<h2>↪ Divert machine</h2><div class="muted">⚙️ ${esc(m.model)}</div>
      <label>Give to team leader *</label>${r.leaders.length ? `<select name="toLeaderId" required><option value="">— choose —</option>${r.leaders.map((l) => `<option value="${esc(l.id)}" ${l.full ? 'disabled' : ''}>${esc(l.name)} – ${l.pending} pending${l.full ? ' (full)' : ''}</option>`).join('')}</select>` : '<div class="error">No other team leader in your unit.</div>'}
      <label>Reason</label><input name="reason" placeholder="e.g. too much work, on leave tomorrow">
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Divert</button></div>`,
    async (fd) => {
      if (!fd.get('toLeaderId')) throw new Error('Choose a team leader');
      await api(`/staff/assembly/${m.id}/divert`, { method: 'POST', body: Object.fromEntries(fd) });
      toast('Machine diverted');
      reload();
    });
  }));
  root.querySelectorAll('[data-asm-times]').forEach((b) => (b.onclick = () => {
    const m = find(b.dataset.asmTimes);
    openModal(`<h2>Edit assembly times</h2><div class="muted">⚙️ ${esc(m.model)} · ${esc(m.leader ? m.leader.name : '')}</div>${asmTimesForm(m, m.completedAt)}
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Save</button></div>`,
    async () => { await api(`/admin/assembly/${m.id}/times`, { method: 'POST', body: asmTimesValue() }); toast('Times saved'); reload(); });
  }));
  root.querySelectorAll('[data-asm-cancel]').forEach((b) => (b.onclick = () => { if (confirm('Cancel this machine?')) post(`/admin/assembly/${b.dataset.asmCancel}/cancel`, 'Cancelled'); }));
  root.querySelectorAll('[data-asm-assign]').forEach((b) => (b.onclick = () => {
    const m = find(b.dataset.asmAssign);
    const ppl = A().people.filter((p) => p.active);
    const sel = (name, roles, cur, unit) => `<select name="${name}"><option value="">— none —</option>${ppl.filter((p) => roles.includes(p.role)).sort((a, c) => (c.unitId === unit) - (a.unitId === unit) || a.name.localeCompare(c.name)).map((p) => `<option value="${esc(p.id)}" ${cur && cur.id === p.id ? 'selected' : ''}>${esc(p.name)} (${esc(p.unitName || '—')})</option>`).join('')}</select>`;
    openModal(`<h2>Change people</h2><div class="muted">⚙️ ${esc(m.model)} · ${esc(m.unitName)}</div>
      <label>👷 Team leader</label>${sel('leaderId', ['leader'], m.leader, m.unitId)}
      <label>🔧 Installation person</label>${sel('installerId', ['installer', 'both'], m.installer, m.unitId)}
      <label>🧰 Helper</label>${sel('helperId', ['helper', 'both'], m.helper, m.unitId)}
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Save</button></div>`,
    async (fd) => { await api(`/admin/assembly/${m.id}/assign`, { method: 'POST', body: Object.fromEntries(fd) }); toast('Saved'); reload(); });
  }));
}

// Add machines that came for assembly (unit / admin).
async function asmAddForm(base, reload) {
  const isAdmin = base === '/admin';
  const isLeader = base === '/staff'; // the leader's own login is the entry
  const [models, makers] = await Promise.all([loadMachineList(), isLeader ? [] : loadMakers()]);
  openModal(`<h2>Machines for assembly</h2>
    ${isAdmin ? `<label>Unit *</label><select name="unitId" required>${A().units.filter((u) => u.active).map((u) => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join('')}</select>` : ''}
    ${isLeader ? `<div class="small muted">✍️ Entry by: <b>${esc(state.me.name)}</b> (your login)</div>` : `<label>✍️ Entry by *</label>${makers.length ? `<select name="entryBy" required><option value="">— choose your name —</option>${makers.map((n) => `<option>${esc(n)}</option>`).join('')}</select>` : '<input name="entryBy" required placeholder="your name">'}`}
    <div class="form-grid"><div><label>⚙️ Model no. *</label><input name="model" list="asm-models" required placeholder="Model no."></div>
      <div><label>Quantity *</label><input name="qty" type="number" min="1" max="50" value="1" required></div></div>
    <datalist id="asm-models">${models.map((m) => `<option value="${esc(typeof m === 'string' ? m : m.label)}"></option>`).join('')}</datalist>
    <label>Note</label><input name="note" placeholder="optional">
    <p class="muted small">Each machine goes to the team leader whose team has the fewest machines open (with 1 installation person + 1 helper). A team leader with too many pending gets none – the machine waits for the next free leader.</p>
    <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Add</button></div>`,
  async (fd) => { await api(isLeader ? '/staff/assembly/machines' : `${base}/assembly`, { method: 'POST', body: Object.fromEntries(fd) }); toast('Added – machines given out'); reload(); });
}

// ----- unit: Jobs | Assembly switch -----
function unitSwitchHtml(cur) {
  return `<div class="seg no-print"><button data-umode="jobs" class="${cur === 'jobs' ? 'on' : ''}">🚚 Jobs</button><button data-umode="assembly" class="${cur === 'assembly' ? 'on' : ''}">🛠️ Assembly</button><button data-umode="fab" class="${cur === 'fab' ? 'on' : ''}">🏭 Fab</button></div>`;
}
function bindUnitSwitch() {
  document.querySelectorAll('[data-umode]').forEach((b) => (b.onclick = () => { state.unitMode = b.dataset.umode; renderUnit(); }));
}
async function renderUnitAssembly() {
  const wrap = $app.querySelector('.wrap');
  const r = await api('/unit/assembly');
  const month = state.asmMonth || monthNow();
  wrap.innerHTML = `${unitSwitchHtml('assembly')}
    <div class="row section"><div><h1 style="margin:0">🛠️ Assembly</h1>
      <div class="small muted">Team leaders: ${r.leaders.map((l) => `${esc(l.name)} (${l.pending} pending${l.pending >= r.maxPending ? ' – full' : ''})`).join(' · ') || 'none – ask the admin to add team leaders'}</div></div>
      <div class="spacer"></div><span class="small muted">New machines and stock are entered by team leaders from their own login.</span></div>
    ${arrivedHtml(r.arrived, null)}${allocRecentHtml(r.allocRecent)}
    ${asmList(r.items, 'unit')}
    <div id="u-godown"></div>
    <div id="asm-board"><div class="loading">Loading scoreboard…</div></div>`;
  api('/unit/assembly/stock').then((g) => { const box = document.getElementById('u-godown'); if (box) box.innerHTML = godownHtml(g.stock, false, '🏬 Our godown stock') + ((g.toFix || []).length ? godownHtml(g.toFix, false, '⚠ Our entries to correct (now in other godowns)') : '') + '<div class="small muted" style="margin:-8px 0 12px">Dispatch to clients / other units is done from the 🚚 Dispatch login.</div>'; });
  bindUnitSwitch();
  bindAsm(wrap, '/unit/assembly', r.items, renderUnit);
  await drawBoard(month, r.maxPending, renderUnit);
}
async function drawBoard(month, maxPending, reload) {
  const box = document.getElementById('asm-board');
  if (!box) return;
  box.innerHTML = await asmBoardHtml(month, maxPending);
  document.getElementById('asm-month').onchange = (e) => { state.asmMonth = e.target.value; drawBoard(e.target.value, maxPending, reload); };
}

// Installation person / helper: every machine they worked on in a month, with their incentive.
function myMachinesHtml(mm) {
  const list = mm.list || [];
  const total = list.reduce((t, x) => t + x.amount, 0);
  return `<div class="card section"><div class="row"><h3 style="margin:0">🧾 My machines – ${esc(mm.month)}</h3><div class="spacer"></div><input type="month" id="my-asm-month" value="${esc(mm.month)}" style="width:auto"></div>
    ${list.length ? `<div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>#</th><th>Assembled</th><th>Model no.</th><th>Team leader</th><th>My work</th><th class="num">Incentive</th></tr></thead><tbody>
      ${list.map((x, i) => `<tr><td>${i + 1}</td><td class="small">${esc(fmtTime(x.at))}</td><td>${esc(x.model)}</td><td>${esc(x.leader)}</td><td>${x.role === 'Installation' ? '🔧 Installation' : '🧰 Helper'}</td><td class="num">${x.amount ? '₹' + x.amount : '—'}</td></tr>`).join('')}
      <tr><td></td><td colspan="4"><b>Total – ${list.length} machine${list.length === 1 ? '' : 's'}</b></td><td class="num"><b>₹${total}</b></td></tr></tbody></table></div>`
    : '<p class="muted small">No machine assembled with you in this month.</p>'}</div>`;
}

// ----- team leader / installation person / helper -----
async function staffAssemblyHtml(wrap) {
  const r = await api('/staff/assembly' + (state.myAsmMonth ? '?month=' + state.myAsmMonth : ''));
  const me = state.me.id;
  const box = document.createElement('div');
  box.innerHTML = `<div class="row section" style="margin-top:20px"><h2 style="margin:0">🛠️ My assembly</h2><div class="spacer"></div>
      ${r.myMonth && r.myMonth.machines ? `<span class="badge ok">🏆 This month: ${r.myMonth.machines} machine${r.myMonth.machines > 1 ? 's' : ''} · ₹${r.myMonth.incentive}</span>` : ''}
      ${r.isLeader ? `<span class="badge ${r.pending >= r.maxPending ? 'bad' : 'w4'}">${r.pending} / ${r.maxPending} pending</span> <button class="small" id="asm-rates">💰 Incentive rates</button>` : ''}</div>
    ${r.isLeader ? arrivedHtml(r.arrived, '/staff/assembly/allocate') + allocRecentHtml(r.allocRecent) : ''}<div id="ldr-admininc"></div>
    ${r.items.length ? asmList(r.items, 'staff', me) : '<div class="card muted">No assembly machine for you right now.</div>'}
    ${r.requests.length ? `<div class="card" style="margin-top:12px"><h3>My requests</h3>${r.requests.map((q) => `<div class="small">${q.type === 'old' ? '📁 Old machine: ' : '⚙️ '}${esc(q.model)} × ${q.qty}${q.type === 'old' ? ` (${esc(fmtTime(q.startedAt))} → ${esc(fmtTime(q.completedAt))})` : ''} – ${q.status === 'pending' ? '<span class="badge warn">waiting for admin</span>' : q.status === 'approved' ? `<span class="badge ok">approved ${q.approvedQty || q.qty}</span>` : '<span class="badge bad">rejected</span>'}${q.reason ? ' · ' + esc(q.reason) : ''}</div>`).join('')}</div>` : ''}
    ${!r.isLeader && r.myMonth ? myMachinesHtml(r.myMonth) : ''}
    ${r.isLeader ? godownHtml(r.stock || [], false, `🏬 ${esc(r.unitName || 'Our')} godown stock`) + ((r.toFix || []).length ? godownHtml(r.toFix, false, '⚠ My entries to correct (now in other godowns)') : '') : ''}
    <div id="asm-board"></div>`;
  wrap.appendChild(box);
  bindAsm(box, '/staff/assembly', r.items, renderStaff);
  api('/admin-incentive').then((ai) => { const el = document.getElementById('ldr-admininc'); if (el) el.innerHTML = adminIncentiveHtml(ai); }).catch(() => {});
  const mm = document.getElementById('my-asm-month');
  if (mm) mm.onchange = (e) => { state.myAsmMonth = e.target.value; renderStaff(); };
  const newBtn = document.getElementById('asm-new-l');
  if (newBtn) newBtn.onclick = () => asmAddForm('/staff', renderStaff);
  const stockBtn = document.getElementById('asm-stock-l');
  if (stockBtn) stockBtn.onclick = () => oldStockForm('/staff/assembly/stock', [{ id: r.unitId, name: r.unitName }], renderStaff, true);
  const ratesBtn = document.getElementById('asm-rates');
  if (ratesBtn) ratesBtn.onclick = async () => {
    const [rt, models] = await Promise.all([api('/staff/assembly/incentives'), loadMachineList()]);
    const opts = models.map((x) => `<option value="${esc(typeof x === 'string' ? x : x.label)}"></option>`).join('');
    openModal(`<h2>💰 Incentive rates</h2>
      <p class="small muted">You can add a <b>new model</b>. Existing rates can be changed only by the admin.</p>
      <details><summary class="small"><b>🛠️ Assembly rates (${rt.incentives.length})</b></summary><div class="table-wrap" style="margin-top:6px"><table><thead><tr><th>Model no.</th><th class="num">Leader ₹</th><th class="num">Install ₹</th></tr></thead><tbody>
        ${rt.incentives.map((x) => `<tr><td>${esc(x.model)}</td><td class="num">${x.leader}</td><td class="num">${x.installer}</td></tr>`).join('')}</tbody></table></div></details>
      <details><summary class="small"><b>🚚 Dispatch rates (${rt.dispatchIncentives.length})</b></summary><div class="table-wrap" style="margin-top:6px"><table><thead><tr><th>Model no.</th><th class="num">Dispatch ₹</th></tr></thead><tbody>
        ${rt.dispatchIncentives.map((x) => `<tr><td>${esc(x.model)}</td><td class="num">${x.amount}</td></tr>`).join('')}</tbody></table></div></details>
      <h3 style="margin-top:12px">Add a new model</h3>
      <label>Rate for *</label><select name="type" id="r-type"><option value="assembly">🛠️ Assembly (leader + installation)</option><option value="dispatch">🚚 Dispatch</option></select>
      <label>⚙️ Model no. *</label><input name="model" list="r-models" required><datalist id="r-models">${opts}</datalist>
      <div class="form-grid" id="r-asm"><div><label>Leader ₹</label><input name="leader" type="number" min="0"></div><div><label>Install ₹</label><input name="installer" type="number" min="0"></div></div>
      <div id="r-dsp" hidden><label>Dispatch ₹</label><input name="amount" type="number" min="0"></div>
      <div class="actions"><button value="cancel">Close</button><button class="primary" value="ok">Add rate</button></div>`,
    async (fd) => { await api('/staff/assembly/incentives', { method: 'POST', body: Object.fromEntries(fd) }); toast('Rate added – the admin can see who added it'); });
    const t = document.getElementById('r-type');
    t.onchange = () => { document.getElementById('r-asm').hidden = t.value !== 'assembly'; document.getElementById('r-dsp').hidden = t.value !== 'dispatch'; };
  };
  const oldBtn = document.getElementById('asm-old-l');
  if (oldBtn) oldBtn.onclick = async () => {
    const models = await loadMachineList();
    const sel = (name, roles, label) => `<label>${label}</label><select name="${name}"><option value="">— none —</option>${r.crew.filter((x) => roles.includes(x.role)).map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select>`;
    openModal(`<h2>📁 Add old machine</h2><p class="small">A machine that was missed earlier. It is added to your record straight away.</p>
      <label>Status *</label><select name="completed" id="o-status"><option value="yes">✓ Completed (assembled)</option><option value="no">🔧 Still assembling</option></select>
      <div class="form-grid"><div><label>⚙️ Model no. *</label><input name="model" list="asm-models" required></div><div><label>Quantity</label><input name="qty" type="number" min="1" max="10" value="1"></div></div>
      <datalist id="asm-models">${models.map((m) => `<option value="${esc(typeof m === 'string' ? m : m.label)}"></option>`).join('')}</datalist>
      ${sel('installerId', ['installer', 'both'], '🔧 Installation person')}${sel('helperId', ['helper', 'both'], '🧰 Helper')}
      ${asmTimesForm({}, '', true)}
      <div id="o-done">
        <label>🏷️ Photo of the machine sticker (JPG) *</label><div id="o-photos"></div>
        ${asmLocationFields()}
      </div>
      <label>Note</label><input name="note" placeholder="e.g. assembled in October, not entered">
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Add</button></div>`,
    async (fd) => {
      const done = fd.get('completed') !== 'no';
      const g = (id) => document.getElementById(id).value;
      if (!g('a-sd') || !g('a-st')) throw new Error('Start date and time are compulsory');
      const body = { ...Object.fromEntries(fd), startedAt: new Date(`${g('a-sd')}T${g('a-st')}`).toISOString() };
      if (done) {
        Object.assign(body, asmTimesValue());
        body.photos = getOldPhotos();
        if (!body.photos.length) throw new Error('Take a photo (JPG) of the machine sticker');
        Object.assign(body, locationValue());
      } else { delete body.completedAt; }
      await api('/staff/assembly/old', { method: 'POST', body });
      toast(done ? 'Old machine added as assembled' : 'Added – finish it from your list');
      renderStaff();
    });
    const getOldPhotos = photoPicker(document.getElementById('o-photos'));
    bindLocation();
    const st = document.getElementById('o-status');
    const sync = () => {
      const done = st.value !== 'no';
      document.getElementById('o-done').hidden = !done;
      ['a-ed', 'a-et'].forEach((id) => { document.getElementById(id).closest('div').hidden = !done; });
    };
    st.onchange = sync;
    sync();
  };
  const req = document.getElementById('asm-req');
  if (req) req.onclick = async () => {
    const models = await loadMachineList();
    openModal(`<h2>Request machines</h2><p class="small">The admin approves before the machines are given to you.</p>
      <div class="form-grid"><div><label>⚙️ Model no. *</label><input name="model" list="asm-models" required></div><div><label>Quantity *</label><input name="qty" type="number" min="1" max="20" value="1" required></div></div>
      <datalist id="asm-models">${models.map((m) => `<option value="${esc(typeof m === 'string' ? m : m.label)}"></option>`).join('')}</datalist>
      <label>Note</label><input name="note" placeholder="optional">
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Send request</button></div>`,
    async (fd) => { await api('/staff/assembly/request', { method: 'POST', body: Object.fromEntries(fd) }); toast('Request sent to admin'); renderStaff(); });
  };
  await drawBoard(state.asmMonth || monthNow(), r.maxPending, renderStaff);
}

// ----- admin tab -----
async function adminAssembly(main) {
  const r = await api('/admin/assembly');
  const f = state.asmFilter || { status: 'open', unit: '' };
  const items = r.items.filter((m) => m.source !== 'stock' && (!f.unit || (m.asmUnitId || m.unitId) === f.unit) && (f.status === 'all' || (f.status === 'open' ? m.status !== 'done' : m.status === f.status)));
  const pendingReq = r.requests.filter((q) => q.status === 'pending');
  const s = r.settings;
  const opt = (v, l, cur) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${l}</option>`;
  const leaderCards = A().units.filter((u) => u.active).map((u) => {
    const ls = A().people.filter((p) => p.role === 'leader' && p.unitId === u.id);
    const waitingHere = r.items.filter((m) => m.unitId === u.id && m.status === 'waiting').length;
    return `<div class="card unit-card"><div class="row"><div class="name">${esc(u.name)}</div><div class="spacer"></div><button class="small" data-add-leader="${esc(u.id)}">+ Add team leader</button></div>
      ${waitingHere ? `<div class="small"><span class="badge warn">${waitingHere} machine(s) waiting</span>${ls.length ? '' : ' – add a team leader so they can be given out'}</div>` : ''}
      ${ls.length ? ls.map((p) => { const x = r.leaders.find((l) => l.id === p.id); return `<div class="drv"><div class="who-line"><b>${esc(p.name)}</b>${p.active ? '' : ' <span class="badge">inactive</span>'} ${p.canLogin ? '<span class="badge ok">can log in</span>' : '<span class="badge warn">no login PIN</span>'}${p.incentiveCut ? ` <span class="badge bad">−${p.incentiveCut}% incentive</span>` : ''}</div>
        <div class="sub-line small"><span class="muted">${x ? x.pending : 0} pending</span>${telLink(p.phone)}<button class="link small" data-edit-leader="${esc(p.id)}">Edit</button><button class="link small danger" data-del-leader="${esc(p.id)}">Remove</button></div></div>`; }).join('') : '<div class="small muted" style="margin-top:6px">No team leader yet.</div>'}</div>`;
  }).join('');
  main.innerHTML = `<div class="row section"><h1 style="margin:0">🛠️ Assembly</h1><div class="spacer"></div>
      <button id="asm-old">📁 Add old machine</button><button id="asm-stock">📦 Add stock</button><button class="primary" id="asm-add">+ Machines for assembly</button></div>
    <div class="section"><h2>👷 Team leaders by unit</h2><div class="muted small" style="margin-bottom:8px">Machines of a unit are shared equally between its team leaders (each with 1 installation person + 1 helper of the unit). Adding a leader gives out waiting machines at once; removing one sends their unfinished machines back to the others. Give a PIN so the leader can log in.</div>
      <div class="grid">${leaderCards}</div></div>
    <div class="row section"><h2 style="margin:0">🎨 Arrived for allocation</h2><div class="spacer"></div><button class="small" id="arr-add">➕ Add machines for allocation</button></div>
    <div class="small muted">Old models that did not come from painting: add them here, then a team leader of the unit (or you) presses ⚖️ Allocate.</div>
    ${(r.arrived || []).map((u) => `<div><b>🏢 ${esc(u.unitName)}</b>${arrivedHtml(u.models, '/admin/assembly/allocate', u.unitId)}</div>`).join('')}${allocRecentHtml(r.allocRecent)}
    ${pendingReq.length ? `<div class="card section"><h2>📝 Requests from team leaders (${pendingReq.length})</h2><div class="small muted">📝 = wants new machines · 📁 = old machine to add to their record</div>${pendingReq.map((q) => `<div class="row" style="border-bottom:1px solid var(--line);padding:6px 0">
        <div><b>${esc(q.leaderName)}</b> <span class="small muted">${esc(q.unitName)} · ${q.leaderPending} pending now</span><div class="small">${q.type === 'old' ? '<span class="badge warn">📁 Old machine</span> ' : '📝 '}⚙️ ${esc(q.model)} × ${q.qty}${q.note ? ' · ' + esc(q.note) : ''} · sent ${esc(fmtTime(q.createdAt))}</div>
        ${q.type === 'old' ? `<div class="small muted">Assembled ${esc(fmtTime(q.startedAt))} → ${esc(fmtTime(q.completedAt))}${q.installerName ? ' · Installation: ' + esc(q.installerName) : ''}${q.helperName ? ' · Helper: ' + esc(q.helperName) : ''}</div>` : ''}</div>
        <div class="spacer"></div><input type="number" min="1" max="20" value="${q.qty}" data-req-qty="${esc(q.id)}" style="width:70px" title="Quantity to give">
        <button class="small primary" data-req-ok="${esc(q.id)}">Approve</button><button class="small danger" data-req-no="${esc(q.id)}">Reject</button></div>`).join('')}</div>` : ''}
    <div id="asm-board"></div>
    <div class="row no-print" style="margin-bottom:-6px"><div class="spacer"></div><button class="small" id="add-stock">📦 Add old stock</button></div>
    ${godownHtml(r.stock, true)}
    <div id="adm-dsp-board"></div>
    <div class="card section" id="loader-list-card"></div>
    <div class="card section"><div class="row"><h2 style="margin:0">🚚 Dispatch logins</h2><div class="spacer"></div><button class="small primary" id="dsp-add">+ Add dispatch login</button></div>
      <div class="small muted">They log in with the 🚚 Dispatch button, see every unit's godown stock and send machines to another unit or to a client.</div>
      ${r.dispatchers.length ? r.dispatchers.map((d) => `<div class="drv"><div class="who-line"><b>${esc(d.name)}</b> <code>${esc(d.username)}</code>${d.active ? '' : ' <span class="badge">inactive</span>'}${d.incentiveCut ? ` <span class="badge bad">−${d.incentiveCut}% incentive</span>` : ''}</div>
        <div class="sub-line small"><button class="link small" data-dsp-pw="${esc(d.id)}">Change password</button><button class="link small" data-dsp-cut="${esc(d.id)}|${d.incentiveCut || 0}">Reduction %</button><button class="link small" data-dsp-toggle="${esc(d.id)}">${d.active ? 'Make inactive' : 'Make active'}</button><button class="link small danger" data-dsp-del="${esc(d.id)}">Remove</button></div></div>`).join('') : '<div class="small muted" style="margin-top:6px">No dispatch login yet.</div>'}</div>
    <div class="row section" style="margin-top:16px"><h2 style="margin:0">Machines</h2><div class="spacer"></div>
      <select id="af-unit" style="width:auto">${opt('', 'All units', f.unit)}${A().units.map((u) => opt(u.id, esc(u.name), f.unit)).join('')}</select>
      <select id="af-status" style="width:auto">${opt('open', 'Not assembled yet', f.status)}${opt('waiting', 'Waiting for leader', f.status)}${opt('done', 'Assembled (30 days)', f.status)}${opt('all', 'All', f.status)}</select></div>
    ${asmSummary(items, true)}
    ${items.length ? asmGrouped(items, 'admin') : '<div class="card muted">No machines.</div>'}
    <form class="card section" id="asm-set" style="margin-top:16px"><h2>Assembly settings</h2>
      <div class="form-grid">
        <div><label>Max pending per team leader</label><input name="maxPending" type="number" min="1" max="50" value="${esc(s.maxPending)}"></div>
        <div><label>Max pending per installation person</label><input name="maxInstallerPending" type="number" min="1" max="50" value="${esc(s.maxInstallerPending || 10)}"></div>
        <div><label>Deduction per diverted machine ₹</label><input name="divertPenalty" type="number" min="0" value="${esc(s.divertPenalty ?? 100)}"></div>
      </div>
      <h3 style="margin-top:12px">🛠️ Assembly incentive per model</h3><div class="muted small">Paid when the machine is assembled: Leader ₹ to the team leader, Install ₹ to the installation person. Only the exact model names in this list can be entered and get incentive. The amount is fixed on each machine when it is assembled.</div>
      <div id="inc-rows"></div><button type="button" class="link" id="inc-add">+ Add model</button>
      <h3 style="margin-top:18px">🚚 Dispatch incentive per model</h3><div class="muted small">Paid to the dispatch person (Dispatch login) for each machine sent to a <b>client</b>. Machines sent to other units count for the monthly bonus below. Only exact model names in this list get dispatch incentive.</div>
      <div id="dinc-rows"></div><div class="row"><button type="button" class="link" id="dinc-add">+ Add model</button><button type="button" class="link" id="dinc-all">⧉ Add all assembly models at one rate</button></div>
      <h3 style="margin-top:18px">📉 Reduced dispatch incentive</h3><div class="muted small">Client dispatches from the ticked unit(s) pay only this % of the dispatch rate.</div>
      <div class="row"><label>Pay</label><input name="reducedDispatchPercent" type="number" min="0" max="100" value="${esc(s.reducedDispatchPercent ?? 20)}" style="width:90px"><span>% for dispatches from</span>${A().units.filter((u) => u.active).map((u) => `<label class="check"><input type="checkbox" class="rd-unit" value="${esc(u.id)}" ${(r.reducedUnits || []).includes(u.id) ? 'checked' : ''}> ${esc(u.name)}</label>`).join('')}</div>
      <h3 style="margin-top:18px">🔁 Monthly bonus for godown transfer</h3><div class="muted small">Paid once a month to the dispatch person, by how many machines they sent to the unit(s) ticked below that month. Transfers to other units do not count. Not shown to team leaders or units.</div>
      <label>Bonus only for transfers to</label><div class="row">${A().units.filter((u) => u.active).map((u) => `<label class="check"><input type="checkbox" class="uds-unit" value="${esc(u.id)}" ${(r.bonusUnits || []).includes(u.id) ? 'checked' : ''}> ${esc(u.name)}</label>`).join('')}</div>
      <div class="table-wrap"><table id="uds-rows"><thead><tr><th>From machine no.</th><th>Bonus ₹ for the month</th></tr></thead><tbody>${(s.unitDispatchSlabs || []).concat([{ from: '', amount: '' }]).map((x, i, all) => `<tr><td><input class="uds-f" type="number" min="1" value="${esc(x.from)}" placeholder="e.g. 41"></td><td><input class="uds-a" type="number" min="0" value="${esc(x.amount)}"></td></tr><tr><td colspan="2" class="small muted" style="padding-top:0">${x.from !== '' ? `${x.from}${all[i + 1] && all[i + 1].from !== '' ? `–${all[i + 1].from - 1}` : '+'} machines → ₹${x.amount}` : 'add a new slab (leave empty if not needed)'}</td></tr>`).join('')}</tbody></table></div>
      <datalist id="asm-models2">${(await loadMachineList()).map((m) => `<option value="${esc(typeof m === 'string' ? m : m.label)}"></option>`).join('')}</datalist>
      <div style="margin-top:12px"><button class="primary">Save settings</button></div></form>`;
  document.getElementById('asm-add').onclick = () => asmAddForm('/admin', renderAdmin);
  main.querySelectorAll('[data-add-leader]').forEach((b) => (b.onclick = () => personForm(null, b.dataset.addLeader, 'leader')));
  main.querySelectorAll('[data-edit-leader]').forEach((b) => (b.onclick = () => personForm(A().people.find((p) => p.id === b.dataset.editLeader))));
  main.querySelectorAll('[data-del-leader]').forEach((b) => (b.onclick = async () => {
    const p = A().people.find((x) => x.id === b.dataset.delLeader);
    if (!confirm(`Remove team leader ${p.name}? Their unfinished machines go to the other team leaders of the unit. Finished work and incentive stay in the records.`)) return;
    try { await api(`/admin/people/${p.id}`, { method: 'DELETE' }); toast('Team leader removed – machines shared again'); renderAdmin(); } catch (ex) { toast(ex.message, true); }
  }));
  document.getElementById('af-unit').onchange = (e) => { state.asmFilter = { ...f, unit: e.target.value }; adminAssembly(main); };
  document.getElementById('af-status').onchange = (e) => { state.asmFilter = { ...f, status: e.target.value }; adminAssembly(main); };
  bindAsm(main, '/admin/assembly', r.items, renderAdmin);
  api('/admin/godown').then((g) => { state.loaderNames = g.loaderNames || []; state.loaderOrder = g.loaderOrder || []; }).catch(() => {});
  bindSend(main, '/admin/godown/send', A().units.filter((u) => u.active), renderAdmin);
  const arrAdd = document.getElementById('arr-add');
  if (arrAdd) arrAdd.onclick = async () => {
    const models = await loadMachineList();
    openModal(`<h2>➕ Add machines for allocation</h2><p class="small muted">Old models (not from painting). They show in the unit as "Arrived" – then ⚖️ Allocate gives them to team leaders. Only models with an assembly incentive rate.</p>
      <label>Unit *</label><select name="unitId" required><option value="">— choose —</option>${A().units.filter((u) => u.active).map((u) => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join('')}</select>
      <div class="form-grid"><div><label>⚙️ Model no. *</label><input name="model" list="arr-models" required></div><div><label>Quantity *</label><input name="qty" type="number" min="1" max="100" value="1" required></div></div>
      <datalist id="arr-models">${models.map((x) => `<option value="${esc(typeof x === 'string' ? x : x.label)}"></option>`).join('')}</datalist>
      <label>Note</label><input name="note" placeholder="optional (e.g. old stock frame)">
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">➕ Add</button></div>`,
    async (fd) => { if (!fd.get('unitId')) throw new Error('Choose the unit'); await api('/admin/assembly/arrived/add', { method: 'POST', body: Object.fromEntries(fd) }); toast('Added – ready to allocate'); renderAdmin(); });
  };
  document.getElementById('add-stock').onclick = () => oldStockForm('/admin/godown/stock', A().units.filter((u) => u.active), renderAdmin);
  // admin: dispatch scoreboard for any month / year (month picker), with loaders and admin incentive
  const loadAdmDsp = (month) => api('/dispatch/board?month=' + month).then((b) => {
    const box = document.getElementById('adm-dsp-board');
    if (!box) return;
    api('/dispatch/loaders?month=' + month).then((lb) => { const el = document.getElementById('adm-loaders'); if (el) el.innerHTML = loaderBoardHtml(lb); }).catch(() => {});
    api('/admin-incentive?month=' + month).then((ai) => { const el = document.getElementById('adm-admininc'); if (el) el.innerHTML = adminIncentiveHtml(ai); }).catch(() => {});
    box.innerHTML = '<div id="adm-admininc"></div><div id="adm-loaders"></div>' + dispatchBoardHtml(b.board, month, true) + ((b.missing || []).length ? `<div class="card section" style="border-color:#f3c0c0"><b>⚠ Sent to clients without a dispatch rate (₹0)</b>
      <div class="small muted">Add these exact model names in <i>Dispatch incentive per model</i> below and save – the incentive is then added to these dispatches automatically.</div>
      <ul class="small" style="margin:6px 0 0 18px">${b.missing.map((x) => `<li><b>${esc(x.model)}</b> × ${x.qty} <span class="muted">(${esc(x.by)})</span></li>`).join('')}</ul></div>` : '');

    const mi = box.querySelector('#dsp-month');
    if (mi) mi.onchange = (e) => { state.admDspMonth = e.target.value || monthNow(); loadAdmDsp(state.admDspMonth); };
  });
  loadAdmDsp(state.admDspMonth || monthNow());
  document.getElementById('dsp-add').onclick = () => openModal(`<h2>+ Dispatch login</h2>
      <label>Name *</label><input name="name" required>
      <div class="form-grid"><div><label>Login ID *</label><input name="username" autocapitalize="none" required placeholder="e.g. dispatch1"></div><div><label>Password *</label><input name="password" required></div></div>
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Add</button></div>`,
    async (fd) => { await api('/admin/dispatchers', { method: 'POST', body: Object.fromEntries(fd) }); toast('Dispatch login added'); renderAdmin(); });
  const dsp = (id) => r.dispatchers.find((d) => d.id === id);
  // dispatch incentive reduction % for this dispatch login (0 = none)
  api('/admin/godown').then((g) => loaderListCard(document.getElementById('loader-list-card'), g.loaderList || [], '/admin/loaders', g.loaderOrder || [])).catch(() => {});
  main.querySelectorAll('[data-dsp-cut]').forEach((b) => (b.onclick = async () => {
    const [id, cur] = b.dataset.dspCut.split('|');
    const v = prompt('Dispatch incentive reduction % for this login (0 = no reduction)', cur);
    if (v === null) return;
    try { await api('/admin/dispatchers/' + id, { method: 'PUT', body: { incentiveCut: v } }); toast('Saved'); renderAdmin(); } catch (ex) { toast(ex.message, true); }
  }));
  main.querySelectorAll('[data-dsp-pw]').forEach((b) => (b.onclick = async () => {
    const pw = prompt(`New password for ${dsp(b.dataset.dspPw).name}:`, '');
    if (!pw) return;
    try { await api(`/admin/dispatchers/${b.dataset.dspPw}`, { method: 'PUT', body: { password: pw } }); toast('Password changed'); } catch (ex) { toast(ex.message, true); }
  }));
  main.querySelectorAll('[data-dsp-toggle]').forEach((b) => (b.onclick = async () => {
    try { await api(`/admin/dispatchers/${b.dataset.dspToggle}`, { method: 'PUT', body: { active: !dsp(b.dataset.dspToggle).active } }); renderAdmin(); } catch (ex) { toast(ex.message, true); }
  }));
  main.querySelectorAll('[data-dsp-del]').forEach((b) => (b.onclick = async () => {
    if (!confirm(`Remove dispatch login ${dsp(b.dataset.dspDel).name}?`)) return;
    try { await api(`/admin/dispatchers/${b.dataset.dspDel}`, { method: 'DELETE' }); renderAdmin(); } catch (ex) { toast(ex.message, true); }
  }));
  main.querySelectorAll('[data-req-ok]').forEach((b) => (b.onclick = async () => {
    const qty = main.querySelector(`[data-req-qty="${b.dataset.reqOk}"]`).value;
    try { await api(`/admin/assembly/requests/${b.dataset.reqOk}/approve`, { method: 'POST', body: { qty } }); toast('Approved – machines given'); renderAdmin(); } catch (ex) { toast(ex.message, true); }
  }));
  main.querySelectorAll('[data-req-no]').forEach((b) => (b.onclick = async () => {
    const reason = prompt('Reason (optional):', '');
    if (reason === null) return;
    try { await api(`/admin/assembly/requests/${b.dataset.reqNo}/reject`, { method: 'POST', body: { reason } }); toast('Rejected'); renderAdmin(); } catch (ex) { toast(ex.message, true); }
  }));
  // incentive rows
  const rows = document.getElementById('inc-rows');
  const addRow = (x, after) => {
    const html = `<div class="row inc-row" style="margin-top:6px;flex-wrap:nowrap"><input class="ir-m" list="asm-models2" placeholder="Model no." value="${esc(x.model)}" style="flex:1"><span>Leader ₹</span><input class="ir-l" type="number" min="0" value="${esc(x.leader)}" style="width:80px"><span>Install ₹</span><input class="ir-i" type="number" min="0" value="${esc(x.installer)}" style="width:80px">${x.addedBy ? `<span class="badge manual" title="${esc(fmtTime(x.addedAt))}">by ${esc(x.addedBy)}</span>` : ''}${x.editedBy ? `<span class="badge warn" title="${esc(fmtTime(x.editedAt))}">✎ edited by ${esc(x.editedBy)} · ${esc(fmtTime(x.editedAt))}</span>` : ''}<button type="button" class="link small ir-copy" title="Copy these rates to a new row">⧉ Copy</button><button type="button" class="link danger ir-del">✕</button></div>`;
    if (after) after.insertAdjacentHTML('afterend', html); else rows.insertAdjacentHTML('beforeend', html);
    const el = after ? after.nextElementSibling : rows.lastElementChild;
    el.querySelector('.ir-del').onclick = () => el.remove();
    // same rates, new model: pick the model in the new row
    el.querySelector('.ir-copy').onclick = () => {
      const n = addRow({ model: '', leader: el.querySelector('.ir-l').value, installer: el.querySelector('.ir-i').value }, el);
      n.querySelector('.ir-m').focus();
    };
    return el;
  };
  (s.incentives || []).forEach((x) => addRow(x));
  document.getElementById('inc-add').onclick = () => addRow({ model: '', leader: '', installer: '' });
  // dispatch incentive rows (own list)
  const drows = document.getElementById('dinc-rows');
  const addDRow = (x, after) => {
    const html = `<div class="row dinc-row" style="margin-top:6px;flex-wrap:nowrap"><input class="dr-m" list="asm-models2" placeholder="Model no." value="${esc(x.model)}" style="flex:1"><span>Dispatch ₹</span><input class="dr-a" type="number" min="0" value="${esc(x.amount)}" style="width:90px">${x.addedBy ? `<span class="badge manual" title="${esc(fmtTime(x.addedAt))}">by ${esc(x.addedBy)}</span>` : ''}${x.editedBy ? `<span class="badge warn" title="${esc(fmtTime(x.editedAt))}">✎ edited by ${esc(x.editedBy)} · ${esc(fmtTime(x.editedAt))}</span>` : ''}<button type="button" class="link small dr-copy" title="Copy this rate to a new row">⧉ Copy</button><button type="button" class="link danger dr-del">✕</button></div>`;
    if (after) after.insertAdjacentHTML('afterend', html); else drows.insertAdjacentHTML('beforeend', html);
    const el = after ? after.nextElementSibling : drows.lastElementChild;
    el.querySelector('.dr-del').onclick = () => el.remove();
    el.querySelector('.dr-copy').onclick = () => { const n = addDRow({ model: '', amount: el.querySelector('.dr-a').value }, el); n.querySelector('.dr-m').focus(); };
    return el;
  };
  // Every model of the assembly list (not yet in the dispatch list) at one rate.
  document.getElementById('dinc-all').onclick = () => {
    const amount = prompt('Dispatch ₹ for all models of the assembly list that are not in the dispatch list yet:', '');
    if (amount === null || amount === '' || isNaN(Number(amount))) return;
    const have = new Set([...drows.querySelectorAll('.dr-m')].map((i) => i.value.trim().toUpperCase()).filter(Boolean));
    let n = 0;
    for (const i of rows.querySelectorAll('.ir-m')) {
      const m = i.value.trim();
      if (m && !have.has(m.toUpperCase())) { addDRow({ model: m, amount }); have.add(m.toUpperCase()); n++; }
    }
    toast(n ? `${n} model(s) added at ₹${amount} – press Save settings` : 'All assembly models are already in the dispatch list');
  };
  (s.dispatchIncentives || []).forEach((x) => addDRow(x));
  document.getElementById('dinc-add').onclick = () => addDRow({ model: '', amount: '' });
  const form = document.getElementById('asm-set');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    body.unitDispatchUnits = [...document.querySelectorAll('.uds-unit:checked')].map((c) => c.value);
    body.reducedDispatchUnits = [...document.querySelectorAll('.rd-unit:checked')].map((c) => c.value);
    body.unitDispatchSlabs = [...document.querySelectorAll('#uds-rows tbody tr')].filter((tr) => tr.querySelector('.uds-f')).map((tr) => ({ from: tr.querySelector('.uds-f').value, amount: tr.querySelector('.uds-a').value })).filter((x) => String(x.from).trim() !== '');
    body.dispatchIncentives = [...drows.querySelectorAll('.dinc-row')].map((el) => ({ model: el.querySelector('.dr-m').value, amount: el.querySelector('.dr-a').value })).filter((x) => x.model.trim());
    body.incentives = [...rows.querySelectorAll('.inc-row')].map((el) => ({ model: el.querySelector('.ir-m').value, leader: el.querySelector('.ir-l').value, installer: el.querySelector('.ir-i').value })).filter((x) => x.model.trim());
    try { await api('/admin/assembly/settings', { method: 'PUT', body }); toast('Assembly settings saved'); renderAdmin(); } catch (ex) { toast(ex.message, true); }
  };
  document.getElementById('asm-stock').onclick = () => oldStockForm('/admin/godown/stock', A().units.filter((u) => u.active), renderAdmin);
  document.getElementById('asm-old').onclick = async () => {
    const ppl = A().people.filter((p) => p.active || true);
    const sel = (name, roles, label) => `<label>${label}</label><select name="${name}"><option value="">— none —</option>${ppl.filter((p) => roles.includes(p.role)).map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.unitName || '—')})</option>`).join('')}</select>`;
    const models = await loadMachineList();
    openModal(`<h2>📁 Add old machine (missed earlier)</h2><p class="small">Added as already assembled and put in the godown. Team leader, installation person and helper are optional – with a team leader it counts in the scoreboard and incentive of the month of its end time (times then compulsory).</p>
      <label>Unit *</label><select name="unitId">${A().units.map((u) => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join('')}</select>
      <div class="form-grid"><div><label>⚙️ Model no. *</label><input name="model" list="asm-models3" required></div><div><label>Quantity</label><input name="qty" type="number" min="1" max="50" value="1"></div></div>
      <datalist id="asm-models3">${models.map((m) => `<option value="${esc(typeof m === 'string' ? m : m.label)}"></option>`).join('')}</datalist>
      ${sel('leaderId', ['leader'], '👷 Team leader (optional)')}${sel('installerId', ['installer', 'both'], '🔧 Installation person')}${sel('helperId', ['helper', 'both'], '🧰 Helper')}
      ${asmTimesForm({}, '', true)}
      ${asmLocationFields()}
      <label>Note</label><input name="note" placeholder="optional">
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Add</button></div>`,
    async (fd) => {
      // times are needed only when a team leader is chosen
      let times = {};
      try { times = asmTimesValue(); } catch (ex) { if (fd.get('leaderId')) throw ex; }
      await api('/admin/assembly/old', { method: 'POST', body: { ...Object.fromEntries(fd), ...times, ...locationValue() } }); toast('Old machine added'); renderAdmin();
    });
    bindLocation();
  };
  await drawBoard(state.asmMonth || monthNow(), s.maxPending, renderAdmin);
}

// ---------- godown stock & dispatch ----------
// Party (client) search box, filled from the Google Sheet party list.
function clientSearch(input, list) {
  let timer = null;
  let found = [];
  input.oninput = () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) { list.hidden = true; return; }
    timer = setTimeout(async () => {
      try { found = (await api('/lookup/clients?q=' + encodeURIComponent(q))).clients; } catch { found = []; }
      list.innerHTML = found.length ? found.map((c, i) => `<button type="button" data-i="${i}"><b>${esc(c.name)}</b><span class="small muted">${esc([c.city, c.phone].filter(Boolean).join(' · '))}</span></button>`).join('') : '<div class="small muted" style="padding:8px">Not in the party list – type the name.</div>';
      list.hidden = false;
      list.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => { input.value = found[Number(b.dataset.i)].name; list.hidden = true; }));
    }, 200);
  };
  input.onblur = () => setTimeout(() => (list.hidden = true), 200);
}

// Copy / WhatsApp buttons for any text (handled once, for the whole page).
function shareButtons(text) {
  state.shareTexts = state.shareTexts || {};
  const id = 's' + Math.random().toString(36).slice(2, 10);
  state.shareTexts[id] = text;
  return `<button type="button" class="link small" data-share-copy="${id}">📋 Copy</button><button type="button" class="link small" data-share-wa="${id}">📤 WhatsApp</button>`;
}
document.addEventListener('click', async (e) => {
  const c = e.target.closest('[data-share-copy]');
  const w = e.target.closest('[data-share-wa]');
  if (c) {
    const text = (state.shareTexts || {})[c.dataset.shareCopy] || '';
    try { await navigator.clipboard.writeText(text); toast('Copied – paste in WhatsApp'); } catch { prompt('Copy this text:', text); }
  } else if (w) window.open('https://wa.me/?text=' + encodeURIComponent((state.shareTexts || {})[w.dataset.shareWa] || ''), '_blank');
});

function godownText(units) {
  const day = fmtDate(state.today || new Date().toISOString().slice(0, 10));
  const total = units.reduce((n, u) => n + u.total, 0);
  const lines = [units.length === 1 ? `*🏬 ${units[0].unitName} – Godown stock ${day}*` : `*🏬 Godown stock ${day}*`, `Total: ${total} machine${total === 1 ? '' : 's'}`];
  for (const u of units) {
    if (units.length > 1) lines.push('', `*${u.unitName}* (${u.total})`);
    else lines.push('');
    for (const m of u.models) lines.push(`• ${m.model} × ${m.qty}${(m.booked || []).length ? ` (booked: ${m.booked.map((x) => `${x.party} ${x.qty}`).join(', ')})` : ''}`);
  }
  return lines.join('\n');
}

// admin: 📦 + Add stock on a unit's godown line (old stock for that unit)
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-add-stock-unit]');
  if (!b) return;
  const units = A().units.filter((u) => u.active);
  const u = units.find((x) => x.id === b.dataset.addStockUnit);
  oldStockForm('/admin/godown/stock', u ? [u] : units, renderAdmin);
});
function godownHtml(stock, canSend, title = '🏬 Godown stock') {
  const total = stock.reduce((n, u) => n + u.total, 0);
  // One full-width list: a heading per unit, one line per model (qty, oldest, Send).
  return `<div class="section"><div class="row"><h2 style="margin:0">${title}</h2><div class="spacer"></div><span class="badge w4">${total} machine${total === 1 ? '' : 's'} in godown</span>${stock.length > 1 ? shareButtons(godownText(stock)) : ''}</div>
    ${stock.length ? stock.map((u) => `<div class="done-list asm-group" style="margin-top:8px"><div class="dl-head row"><span><b>🏬 ${esc(u.unitName)}</b> <span class="muted">· ${u.total} machine${u.total === 1 ? '' : 's'}</span></span><span class="spacer"></span>${state.me && state.me.role === 'admin' && canSend ? `<button class="small" data-add-stock-unit="${esc(u.unitId || '')}">📦 + Add stock</button> ` : ''}${shareButtons(godownText([u]))}</div>
      ${u.models.map((m) => `<div class="godown-row"><span class="dr-main"><b>${esc(m.model)}</b>${m.noRate ? NORATE : ''}<span class="small muted">oldest ${esc(ageText(m.oldest))}${m.oldStock ? ` · 📦 ${m.oldStock} old stock` : ''}</span>${(m.entries || []).length ? `<span class="small muted">${m.entries.map((x) => `${esc(x.text)}${x.at ? ` · <span class="nowrap">🕒 ${esc(fmtTime(x.at + ':00Z'))}</span>` : ''}${m.entries.length > 1 || x.qty > 1 ? ` × ${x.qty}` : ''}`).join('<br>')}</span>` : ''}${(m.booked || []).length ? `<span class="booked-list">${m.booked.map((x) => `<span class="booked-line">👤 booked: <b>${esc(x.party)}</b> × ${x.qty}</span>`).join('')}</span>` : ''}</span>
        <span class="godown-qty">${m.qty}</span>${(() => { const n = !state.me ? 0 : ['admin', 'dispatch'].includes(state.me.role) ? m.qty : (m.creators || []).filter((c) => c.role === state.me.role && c.id === state.me.id).reduce((t, c) => t + c.qty, 0); return n ? `<button class="small nowrap" data-stock-edit="${esc(u.unitId)}|${esc(m.model)}|${n}" data-entries="${esc(JSON.stringify(m.entries || []))}" data-booked="${esc(JSON.stringify(m.booked || []))}" title="Correct the model no., booking, or remove extra old stock">✎ Correct</button>` : ''; })()}${canSend ? `<button class="small primary nowrap" data-send="${esc(u.unitId)}|${esc(m.model)}|${m.qty}" data-booked="${esc(JSON.stringify(m.booked || []))}" data-entries="${esc(JSON.stringify(m.entries || []))}" data-norate="${m.noDispatchRate ? 1 : ''}">🚚 Send</button>` : ''}</div>`).join('')}</div>`).join('')
    : '<div class="card muted" style="margin-top:8px">No machine in the godown.</div>'}</div>`;
}

// ✎ Model on an old-stock line: correct a wrong model no. (works wherever the godown list is shown).
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-stock-edit]');
  if (!b) return;
  const [unitId, from, n] = b.dataset.stockEdit.split('|');
  let entries = [];
  try { entries = JSON.parse(b.dataset.entries || '[]'); } catch { entries = []; }
  let booked = [];
  try { booked = JSON.parse(b.dataset.booked || '[]'); } catch { booked = []; }
  const free = Number(n) - booked.reduce((t, x) => t + x.qty, 0);
  const models = await loadMachineList();
  // more than one kind of entry on this line: say which ones are wrong
  const whichHtml = entries.length > 1 ? `<div id="ce-which"><label>Which ones? *</label><div class="pick-list">${entries.map((x, i) => `<label class="check"><input type="radio" name="entry" value="${i}"> ${esc(x.text)}${x.at ? ` · 🕒 ${esc(fmtTime(x.at + ':00Z'))}` : ''} – ${x.qty}</label>`).join('')}</div></div>` : '';
  openModal(`<h2>✎ Correct entry</h2><div class="muted small">In the godown as <b>${esc(from)}</b> (${n} machine${n === '1' ? '' : 's'}).</div>
    ${whichHtml}
    <label>What is wrong? *</label>
    <div class="row"><label class="check"><input type="radio" name="act" value="model" checked> ✎ Wrong model no.</label><label class="check"><input type="radio" name="act" value="book"> 👤 Change booking (client)</label>${state.me && state.me.role === 'admin' ? '<label class="check"><input type="radio" name="act" value="add"> ➕ Some were missed – add more</label>' : ''}<label class="check"><input type="radio" name="act" value="remove"> ➖ ${state.me && state.me.role === 'admin' ? 'Entered by mistake – remove from godown' : 'Too many entered (old stock) – remove extra'}</label></div>
    <div id="ce-model"><label>Correct model no. *</label><input name="model" list="asm-models-gs" placeholder="type and pick from the list"></div>
    <div id="ce-book" hidden>
      <label>Which machines? *</label><select name="fromParty">${free > 0 ? `<option value="">🏬 Free stock (not booked) – ${free}</option>` : ''}${booked.map((x) => `<option value="${esc(x.party)}">👤 Booked: ${esc(x.party)} – ${x.qty}</option>`).join('')}</select>
      <div class="lookup"><label>New client name</label><input name="toParty" id="ce-party" autocomplete="off" placeholder="type party name – leave empty to make them free stock"><div id="ce-party-list" class="lookup-list" hidden></div></div>
    </div>
    <div id="ce-add" hidden>
      <div class="lookup"><label>Booked for (optional)</label><input name="addParty" id="ce-add-party" autocomplete="off" placeholder="leave empty for free godown stock"><div id="ce-add-party-list" class="lookup-list" hidden></div></div>
      <label>Why? *</label><input name="addReason" placeholder="e.g. 2 machines missed in the count">
    </div>
    <div id="ce-remove" hidden><label>Why? *</label><input name="reason" placeholder="e.g. entered 4, only 3 in godown"></div>
    <datalist id="asm-models-gs">${models.map((x) => `<option value="${esc(typeof x === 'string' ? x : x.label)}"></option>`).join('')}</datalist>
    <label id="ce-qty-label">How many to change</label><input name="qty" type="number" min="1" max="${esc(n)}" value="${esc(n)}">
    <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Save</button></div>`,
  async (fd) => {
    if (fd.get('act') === 'add') {
      if (!String(fd.get('addReason') || '').trim()) throw new Error('Write why they are added');
      const party = String(fd.get('addParty') || '').trim();
      await api('/admin/godown/stock', { method: 'POST', body: { unitId, model: from, qty: fd.get('qty'), kind: party ? 'party' : 'godown', party, note: 'Missed earlier – ' + fd.get('addReason') } });
      toast(`${fd.get('qty')} × ${from} added to the godown`);
      render();
      return;
    }
    if (fd.get('act') === 'book') {
      const fromParty = fd.get('fromParty') || '';
      const toParty = String(fd.get('toParty') || '').trim();
      if (fromParty === toParty) throw new Error(fromParty ? 'The client name is the same' : 'Enter the client name to book these machines for');
      const r = await api('/godown/booking', { method: 'POST', body: { unitId, model: from, fromParty, toParty, qty: fd.get('qty') } });
      toast(toParty ? `${r.changed} booked for ${toParty}` : `${r.changed} made free stock`);
      render();
      return;
    }
    if (entries.length > 1 && fd.get('entry') === null) throw new Error('Choose which ones to change');
    const entry = entries.length > 1 ? entries[Number(fd.get('entry'))] : null;
    if (entry && Number(fd.get('qty')) > entry.qty) throw new Error(`Only ${entry.qty} in that group`);
    const where = { unitId, from, qty: fd.get('qty'), entry: entry ? entry.text : '', entryAt: entry ? entry.at : '' };
    if (fd.get('act') === 'remove') {
      if (!String(fd.get('reason') || '').trim()) throw new Error('Write why they are removed');
      if (!confirm(`Remove ${fd.get('qty')} × ${from} from the godown?`)) return;
      const r = await api('/godown/remove', { method: 'POST', body: { ...where, reason: fd.get('reason') } });
      toast(`${r.removed} removed from the godown`);
    } else {
      if (!String(fd.get('model') || '').trim()) throw new Error('Enter the correct model no.');
      const r = await api('/godown/edit-model', { method: 'POST', body: { ...where, model: fd.get('model') } });
      toast(`${r.changed} changed to ${fd.get('model')}`);
    }
    render();
  });
  clientSearch(document.getElementById('ce-party'), document.getElementById('ce-party-list'));
  if (document.getElementById('ce-add-party')) clientSearch(document.getElementById('ce-add-party'), document.getElementById('ce-add-party-list'));
  const fromSel = modalBody.querySelector('[name=fromParty]');
  const syncBook = () => {
    const p = fromSel.value; const q = modalBody.querySelector('[name=qty]');
    const k = p ? (booked.find((x) => x.party === p) || {}).qty || 1 : free;
    q.max = k; q.value = k;
    document.getElementById('ce-party').value = p;
  };
  fromSel.onchange = syncBook;
  modalBody.querySelectorAll('[name=act]').forEach((r) => (r.onchange = () => {
    const act = modalBody.querySelector('[name=act]:checked').value;
    const rm = act === 'remove';
    document.getElementById('ce-model').hidden = act !== 'model';
    document.getElementById('ce-remove').hidden = !rm;
    document.getElementById('ce-book').hidden = act !== 'book';
    document.getElementById('ce-add').hidden = act !== 'add';
    const which = document.getElementById('ce-which'); if (which) which.hidden = act === 'book' || act === 'add';
    document.getElementById('ce-qty-label').textContent = rm ? 'How many to remove' : act === 'add' ? 'How many to add' : 'How many to change';
    const q = modalBody.querySelector('[name=qty]'); if (rm || act === 'add') q.value = 1;
    if (act === 'add') q.max = 200;
    if (act === 'book') syncBook();
  }));
  modalBody.querySelectorAll('[name=entry]').forEach((r) => (r.onchange = () => { const q = modalBody.querySelector('[name=qty]'); const e = entries[Number(r.value)]; q.max = e.qty; q.value = e.qty; }));
});

// Rate lists (assembly / dispatch / fab): warn at once when a model is already in the same list.
document.addEventListener('change', (e) => {
  const cls = ['ir-m', 'dr-m', 'fr-m'].find((c) => e.target.classList && e.target.classList.contains(c));
  if (!cls) return;
  const k = (v) => String(v || '').toUpperCase().replace(/\s+/g, '');
  const mine = k(e.target.value);
  const box = e.target.closest('form, #modal-body, .card') || document;
  const dup = mine && [...box.querySelectorAll('.' + cls)].some((x) => x !== e.target && k(x.value) === mine);
  e.target.style.borderColor = dup ? '#d33' : '';
  if (dup) toast(`"${e.target.value}" is already in this list – the same model cannot be added twice`, true);
});
// Recent dispatches: search by model no. / by / from / to (ignores ~, spaces and capitals).
document.addEventListener('input', (e) => {
  if (!e.target.classList || !e.target.classList.contains('hist-search')) return;
  const card = e.target.closest('.hist-card');
  const words = e.target.value.toUpperCase().split(/\s+/).map((w) => w.replace(/[^A-Z0-9]/g, '')).filter(Boolean);
  let shown = 0;
  card.querySelectorAll('tbody tr[data-hs]').forEach((tr) => {
    const text = tr.dataset.hs.replace(/ /g, '') + ' ' + tr.dataset.hs;
    const ok = words.every((w) => text.includes(w));
    tr.hidden = !ok;
    if (ok) shown++;
  });
  card.querySelector('.hist-count').textContent = words.length ? `${shown} found` : '';
});
function historyHtml(history) {
  if (!history || !history.length) return '';
  return `<div class="card section hist-card"><div class="row"><h2 style="margin:0">Recent dispatches (30 days)</h2><div class="spacer"></div><input class="hist-search" placeholder="🔍 Search model no., by, from or to" style="max-width:320px"></div><div class="small muted hist-count" style="margin:4px 0"></div><div class="table-wrap"><table><thead><tr><th>When</th><th>Model no.</th><th class="num">Qty</th><th>From</th><th>To</th><th>By</th><th>Photo</th><th class="num">Dispatch incentive</th></tr></thead><tbody>
    ${history.map((h) => `<tr data-hs="${esc([h.model, h.by, h.from, h.to, h.booked || '', ...(h.items || []).map((x) => x.how)].join(' ').toUpperCase().replace(/[^A-Z0-9 ]/g, ''))}"><td class="small">${esc(fmtTime(h.at))}</td><td>${esc(h.model)}${(h.items || []).length ? `<div class="small muted">${h.items.map((x) => `${esc(x.how)}${x.when ? ' · ' + esc(fmtTime(x.when + ':00Z')) : ''}${x.qty > 1 ? ' × ' + x.qty : ''}`).join('<br>')}</div>` : ''}</td><td class="num"><b>${h.qty}</b></td><td>${esc(h.from)}</td><td>${h.kind === 'client' ? '👤 ' : '🏬 '}${esc(h.to)}${h.booked ? `<div class="small"><span class="badge warn">👤 booked: ${esc(h.booked)}</span></div>` : ''}</td><td class="small">${esc(h.by)}</td><td>${h.photo ? `<a href="/api/photos/${esc(h.photo)}" target="_blank" rel="noopener"><img src="/api/photos/${esc(h.photo)}" alt="dispatch photo" style="width:44px;height:44px;object-fit:cover;border-radius:6px"></a>` : '<span class="muted small">—</span>'}</td><td class="num">${h.kind === 'client' ? (h.incentive ? `₹${h.incentive}` : '—') : '<span class="muted">– unit transfer</span>'}</td></tr>`).join('')}
    </tbody></table></div></div>`;
}

// Send machines from a unit's godown to another unit or to a client.
function bindSend(root, url, units, reload) {
  root.querySelectorAll('[data-send]').forEach((b) => (b.onclick = () => {
    const [unitId, model, max] = b.dataset.send.split('|');
    const from = units.find((u) => u.id === unitId) || { name: '' };
    const needLoaders = /shilphata/i.test(from.name || ''); // Shilphata client dispatch: loaders' names
    let booked = [];
    try { booked = JSON.parse(b.dataset.booked || '[]'); } catch { booked = []; }
    let entries = [];
    try { entries = JSON.parse(b.dataset.entries || '[]'); } catch { entries = []; }
    // which physical machines are loaded (assembled by whom / when) – keeps the godown list right
    const entryHtml = entries.length > 1 ? `<label>Which machines are you sending? *</label><div class="pick-list">${entries.map((x, i) => `<label class="check"><input type="radio" name="entryIdx" value="${i}"> ${esc(x.text)}${x.at ? ` · 🕒 ${esc(fmtTime(x.at + ':00Z'))}` : ''} – ${x.qty}</label>`).join('')}</div>` : '';
    const free = Number(max) - booked.reduce((n, x) => n + x.qty, 0);
    // Some machines of this model are booked: ask which ones are going (the booking moves with them).
    const pickHtml = booked.length ? `<label>Which machines? *</label><div class="pick-list">
        ${free > 0 ? `<label class="check"><input type="radio" name="pick" value="free"> 🏬 Free stock (not booked) – ${free}</label>` : ''}
        ${booked.map((x) => `<label class="check"><input type="radio" name="pick" value="${esc(x.party)}"> 👤 Booked: <b>${esc(x.party)}</b> – ${x.qty}</label>`).join('')}</div>
      <div class="small muted">Free stock can only go to another unit's godown; to dispatch it to a client, book it first. Sending to another unit: the booking goes with the machine.</div>` : '';
    openModal(`<h2>🚚 Send from godown</h2><div class="muted">${esc(from.name)} · ⚙️ ${esc(model)} · ${max} in godown</div>
      ${pickHtml}
      ${entryHtml}
      <label>Quantity *</label><input name="qty" type="number" min="1" max="${max}" value="1" required>
      <label>Send to *</label>
      <div class="row"><label class="check"><input type="radio" name="to" value="client" checked> 👤 Client (dispatch)</label><label class="check"><input type="radio" name="to" value="unit"> 🏬 Another unit</label></div>
      <div id="s-client" class="lookup">${b.dataset.norate ? '<div class="error" style="margin:6px 0">⚠ No dispatch incentive is set for this model – you get ₹0 for it until the admin adds its rate (exact model name).</div>' : ''}<label>Client name *</label><input name="party" id="s-party" autocomplete="off" placeholder="type party name to search"><div id="s-party-list" class="lookup-list" hidden></div>
        <div class="small muted">Only machines <b>booked for this client</b> can be dispatched. You get the dispatch incentive for each machine sent to a client.</div>
        ${needLoaders ? `<div style="margin-top:10px"><label>🏋️ How many loaders? ${url.startsWith('/admin') ? '' : '*'}</label><select id="s-ln" style="width:auto">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<option ${n === 0 ? 'selected' : ''}>${n}</option>`).join('')}</select>
          <div id="s-lnames"></div><datalist id="s-loader-list">${(state.loaderNames || []).map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist>
          <div class="small muted">Each loader gets the loading incentive per day (all machines loaded that day: up to 20 ₹20, 21–30 ₹30, 31–50 ₹45).</div></div>` : ''}</div>
      <div id="s-unit" hidden><label>Unit *</label><select name="toUnitId"><option value="">— choose —</option>${units.filter((u) => u.id !== unitId).map((u) => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join('')}</select>
        <div class="small muted">Moves to that unit's godown (a booked machine stays booked for its client).</div></div>
      <label>📷 Dispatch photo ${url.startsWith('/admin') ? '(optional for admin)' : '*'}</label>
      <div class="muted small">Photo of the machine loaded in the vehicle / challan.</div>
      <div id="s-photos"></div>
      <label>Note</label><input name="note" placeholder="optional (e.g. vehicle no., invoice no.)">
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Send</button></div>`,
    async (fd) => {
      const body = { ...Object.fromEntries(fd), fromUnitId: unitId, model, photos: getPhotos() };
      if (needLoaders && body.to === 'client') {
        body.loaders = [...modalBody.querySelectorAll('.s-loader')].map((x) => x.value.trim()).filter(Boolean);
        const want = Number((modalBody.querySelector('#s-ln') || {}).value || 0);
        if (!url.startsWith('/admin') && !want) throw new Error('Choose how many loaders');
        if (body.loaders.length < want) throw new Error('Write the name of every loader');
      }
      if (booked.length && !body.pick) throw new Error('Choose which machines you are sending: free stock or booked for a client');
      if (body.to === 'client' && (!booked.length || body.pick === 'free')) throw new Error('Free stock (not booked) cannot be dispatched to a client. Book the machine for the client first (✎ Correct → Change booking), then you can dispatch. Free stock can only be sent to another unit\'s godown.');
      if (entries.length > 1 && body.entryIdx === undefined) throw new Error('Choose which machines you are sending (assembled by whom / when)');
      if (entries.length > 1) { const e = entries[Number(body.entryIdx)]; body.entry = e.text; body.entryAt = e.at; if (Number(body.qty) > e.qty) throw new Error(`Only ${e.qty} of those machines`); delete body.entryIdx; }
      const groupMax = !body.pick ? Number(max) : body.pick === 'free' ? free : (booked.find((x) => x.party === body.pick) || {}).qty || 0;
      if (Number(body.qty) > groupMax) throw new Error(`Only ${groupMax} of those in the godown`);
      if (!body.photos.length && !url.startsWith('/admin')) throw new Error('Take a dispatch photo first');
      if (body.to === 'client' && !String(body.party || '').trim()) throw new Error('Client name is compulsory');
      if (body.to === 'unit' && !body.toUnitId) throw new Error('Choose the unit');
      const r = await api(url, { method: 'POST', body });
      toast(body.to === 'client' ? `Dispatched ${body.qty} to ${body.party}` : `Sent ${body.qty} to the other unit`);
      reload();
    });
    clientSearch(document.getElementById('s-party'), document.getElementById('s-party-list'));
    const ln = modalBody.querySelector('#s-ln');
    if (ln) ln.onchange = () => {
      const box = modalBody.querySelector('#s-lnames'); const old = [...box.querySelectorAll('.s-loader')].map((x) => x.value);
      // filled automatically in rotation (fair for all); can be changed
      const order = (state.loaderOrder || []).map((x) => x.name);
      const pickN = (n) => { const out = old.filter(Boolean).slice(0, n); for (const nm of order) { if (out.length >= n) break; if (!out.some((o) => o.toUpperCase() === nm.toUpperCase())) out.push(nm); } return out; };
      const fill = pickN(Number(ln.value));
      box.innerHTML = Array.from({ length: Number(ln.value) }, (_, i) => `<input class="s-loader" list="s-loader-list" placeholder="Loader ${i + 1} name" value="${esc(fill[i] || '')}" style="margin-top:6px">`).join('')
        + (order.length ? '<div class="small muted" style="margin-top:4px">Names are filled in turn (fewest loading days this month first) – change if someone else loaded.</div>' : '');
    };
    const getPhotos = photoPicker(document.getElementById('s-photos'));
    modalBody.querySelectorAll('[name=entryIdx]').forEach((r) => (r.onchange = () => { const q = modalBody.querySelector('[name=qty]'); const e = entries[Number(r.value)]; q.max = e.qty; if (Number(q.value) > e.qty) q.value = e.qty; }));
    // booked machine going to a client: fill in that client's name
    modalBody.querySelectorAll('[name=pick]').forEach((r) => (r.onchange = () => {
      const p = modalBody.querySelector('[name=pick]:checked').value;
      const q = modalBody.querySelector('[name=qty]');
      const n = p === 'free' ? free : (booked.find((x) => x.party === p) || {}).qty || 1;
      q.max = n; if (Number(q.value) > n) q.value = n;
      if (p !== 'free') document.getElementById('s-party').value = p;
    }));
    modalBody.querySelectorAll('[name=to]').forEach((r) => (r.onchange = () => {
      const c = modalBody.querySelector('[name=to]:checked').value === 'client';
      document.getElementById('s-client').hidden = !c;
      document.getElementById('s-unit').hidden = c;
    }));
  }));
}

// 🏋️ Shilphata loaders list (admin + Dispatch logins): names in the Send box, with rotation order
function loaderListCard(card, list, url, order) {
  if (!card) return;
  card.hidden = false;
  const days = Object.fromEntries((order || []).map((x) => [x.name.toUpperCase(), x]));
  card.innerHTML = `<h2 style="margin:0">🏋️ Shilphata loaders</h2><div class="small muted">Names filled in the 🚚 Send box in turn (fewest loading days this month first).</div>
    <div style="margin:8px 0">${list.map((n, i) => { const d = days[n.toUpperCase()]; return `<span class="badge" style="margin:2px">${esc(n)}${d ? ` <span class="muted">· ${d.days} day${d.days === 1 ? '' : 's'}${d.today ? ' · today' : ''}</span>` : ''} <button class="link danger small" data-ld-del="${i}">✕</button></span>`; }).join('') || '<span class="small muted">No names yet.</span>'}</div>
    <form class="row ld-add" style="gap:6px"><input name="name" placeholder="Loader name" required style="flex:1"><button class="primary small">+ Add</button></form>`;
  const save = async (names) => { try { await api(url, { method: 'PUT', body: { names } }); toast('Saved'); render(); } catch (ex) { toast(ex.message, true); } };
  card.querySelector('.ld-add').onsubmit = (e) => { e.preventDefault(); const n = String(new FormData(e.target).get('name') || '').trim(); if (n) save([...list, n]); };
  card.querySelectorAll('[data-ld-del]').forEach((b) => (b.onclick = () => { if (confirm('Remove this loader from the list?')) save(list.filter((_, i) => i !== +b.dataset.ldDel)); }));
}
// 👤 Admin incentive (shown to all): entries the admin made at the same rates as others
function adminIncentiveHtml(r) {
  if (!r || !(r.rows || []).length) return '';
  return `<div class="card section"><div class="row"><h2 style="margin:0">👤 Admin incentive – ${esc(r.month)}</h2><div class="spacer"></div><span class="badge ok" style="font-size:1.05em">₹${r.total}</span></div>
    <div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>Work</th><th class="num">Machines</th><th class="num">Incentive</th></tr></thead><tbody>
    ${r.rows.map((x) => `<tr><td>${esc(x.label)}${(x.models || []).length ? `<div class="small muted">${x.models.map((m) => `${esc(m.model)} × ${m.qty}`).join(' · ')}</div>` : ''}</td><td class="num">${x.qty}</td><td class="num"><b>₹${x.amount}</b></td></tr>`).join('')}
    </tbody></table></div><div class="small muted" style="margin-top:4px">Same rates as for others: assembly team leader rate, fab contractor rate, dispatch incentive / transfer bonus.</div></div>`;
}
// 🏋️ Loading incentive (Shilphata client dispatch)
function loaderBoardHtml(r) {
  if (!r || !(r.trips || []).length) return '';
  return `<div class="card section"><h2 style="margin:0">🏋️ Loaders – ${esc(r.month)}</h2><div class="small muted">Per day (all machines loaded that day): up to 20 ₹20, 21–30 ₹30, 31–50 ₹45 for each loader.</div>
    <div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>Loader</th><th class="num">Days</th><th class="num">Machines</th><th class="num">Incentive</th></tr></thead><tbody>
    ${r.loaders.map((x) => `<tr><td><b>${esc(x.name)}</b></td><td class="num">${x.trips}</td><td class="num">${x.machines}</td><td class="num"><b>₹${x.amount}</b></td></tr>`).join('')}
    <tr><td><b>Total</b></td><td></td><td></td><td class="num"><b>₹${r.loaders.reduce((t, x) => t + x.amount, 0)}</b></td></tr></tbody></table></div>
    <details style="margin-top:8px"><summary class="small"><b>Day-wise (${r.trips.length})</b></summary><div class="table-wrap" style="margin-top:6px"><table><thead><tr><th>Date</th><th>Clients</th><th class="num">Machines</th><th>Loaders</th><th class="num">Each</th></tr></thead><tbody>
    ${r.trips.map((t) => `<tr><td class="small">${esc(fmtDate(t.day))}</td><td>${esc(t.party)}<div class="small muted">${esc(t.by)}</div></td><td class="num">${t.qty}</td><td class="small">${t.loaders.map(esc).join(', ')}</td><td class="num">₹${t.each}</td></tr>`).join('')}
    </tbody></table></div></details></div>`;
}
function dispatchBoardHtml(board, month, picker, unitLabel) {
  const sum = (k) => board.reduce((t, x) => t + (x[k] || 0), 0);
  return `<div class="card section"><div class="row"><h2 style="margin:0">🏆 Dispatch scoreboard</h2><div class="spacer"></div>${picker ? `<input type="month" id="dsp-month" value="${esc(month)}" style="width:auto">` : `<span class="badge">${esc(month)}</span>`}</div>
    ${board.length ? `<div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>#</th><th>Dispatch person</th><th class="num">To clients</th><th class="num">Client incentive</th><th class="num">${esc(unitLabel || 'To other units')}</th><th class="num">${unitLabel ? 'Transfer bonus' : 'Other unit incentive'}</th><th class="num">Total incentive</th></tr></thead><tbody>
    ${board.map((x, i) => `<tr><td>${i < 3 && x.toClient ? ['🥇', '🥈', '🥉'][i] : i + 1}</td><td><b>${esc(x.name)}</b></td><td class="num">${x.toClient}</td><td class="num">₹${x.clientIncentive || 0}</td><td class="num">${x.toUnit}</td><td class="num">₹${x.unitBonus || 0}</td><td class="num"><b>₹${x.incentive}</b></td></tr>`).join('')}
    <tr><td></td><td><b>Total</b></td><td class="num"><b>${sum('toClient')}</b></td><td class="num"><b>₹${sum('clientIncentive')}</b></td><td class="num"><b>${sum('toUnit')}</b></td><td class="num"><b>₹${sum('unitBonus')}</b></td><td class="num"><b>₹${sum('incentive')}</b></td></tr></tbody></table></div>` : '<p class="muted">No dispatch logins yet.</p>'}</div>`;
}

// Old stock already in a unit's godown, entered before dispatching it.
// godownOnly: units add plain godown stock only (no "Booked for a client").
async function oldStockForm(url, units, reload, godownOnly) {
  const models = await loadMachineList();
  openModal(`<h2>📦 Add old stock</h2><p class="small">Machines already lying in a unit's godown. They are added to the godown stock and can then be sent. No assembly incentive; the dispatch incentive applies when sent to a client.</p>
    <label>Unit *</label><select name="unitId" required>${units.length === 1 ? '' : '<option value="">— choose —</option>'}${units.map((u) => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join('')}</select>
    ${godownOnly ? '<input type="hidden" name="kind" value="godown">' : `<label>Stock type *</label>
    <div class="row"><label class="check"><input type="radio" name="kind" value="godown"> 🏬 Godown stock</label><label class="check"><input type="radio" name="kind" value="party"> 👤 Booked for a client</label></div>`}
    <div id="os-party-wrap" class="lookup" hidden><label>Client (party) name *</label><input name="party" id="os-party" autocomplete="off" placeholder="type party name to search"><div id="os-party-list" class="lookup-list" hidden></div></div>
    <div class="form-grid"><div><label>⚙️ Model no. *</label><input name="model" list="os-models" required></div><div><label>Quantity *</label><input name="qty" type="number" min="1" max="200" value="1" required></div></div>
    <datalist id="os-models">${models.map((x) => `<option value="${esc(typeof x === 'string' ? x : x.label)}"></option>`).join('')}</datalist>
    <label>Note</label><input name="note" placeholder="optional (e.g. stock count 9 Nov)">
    <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Add to godown</button></div>`,
  async (fd) => {
    if (!fd.get('kind')) throw new Error('Choose: Godown stock or Booked for a client');
    if (fd.get('kind') === 'party' && !String(fd.get('party') || '').trim()) throw new Error('Client (party) name is compulsory');
    await api(url, { method: 'POST', body: Object.fromEntries(fd) });
    toast(`${fd.get('qty')} added to godown`);
    reload();
  });
  clientSearch(document.getElementById('os-party'), document.getElementById('os-party-list'));
  modalBody.querySelectorAll('[name=kind]').forEach((r) => (r.onchange = () => { document.getElementById('os-party-wrap').hidden = modalBody.querySelector('[name=kind]:checked').value !== 'party'; }));
}

async function renderDispatch() {
  $app.innerHTML = topbar('🚚 Dispatch: ' + state.me.name) + '<div class="wrap"><div class="loading">Loading…</div></div>';
  bindLogout();
  const r = await api('/dispatch/home' + (state.dspMonth ? '?month=' + state.dspMonth : ''));
  const wrap = $app.querySelector('.wrap');
  wrap.innerHTML = `<div class="hero"><div class="label">🏆 My dispatch · ${esc(r.month)}</div>
      <div class="big">₹${r.me.incentive} incentive</div>
      <div class="line">🚚 ${r.me.toClient} machine${r.me.toClient === 1 ? '' : 's'} dispatched to clients: <b>₹${r.me.clientIncentive}</b></div>
      <div class="line">🔁 ${r.me.toBonusUnit} sent to ${esc((r.bonusUnitNames || []).join(' / ') || 'the bonus unit')}: <b>₹${r.me.unitBonus}</b> transfer bonus</div></div>
    ${godownHtml(r.stock, true)}<div class="card section" id="dsp-loader-list" hidden></div><div id="dsp-loaders"></div><div id="dsp-admininc"></div>${dispatchBoardHtml(r.board, r.month, true, 'To ' + ((r.bonusUnitNames || []).join(' / ') || 'bonus unit'))}${historyHtml(r.history)}`;
  const mi = document.getElementById('dsp-month');
  if (mi) mi.onchange = (e) => { state.dspMonth = e.target.value; renderDispatch(); };
  state.loaderNames = r.loaderNames || [];
  state.loaderOrder = r.loaderOrder || [];
  bindSend(wrap, '/dispatch/send', r.units, renderDispatch);
  if ((r.loaderUnits || []).length) loaderListCard(document.getElementById('dsp-loader-list'), r.loaderList || [], '/dispatch/loaders', r.loaderOrder || []);
  api('/dispatch/loaders' + (state.dspMonth ? '?month=' + state.dspMonth : '')).then((lb) => { const el = document.getElementById('dsp-loaders'); if (el) el.innerHTML = loaderBoardHtml(lb); }).catch(() => {});
  api('/admin-incentive' + (state.dspMonth ? '?month=' + state.dspMonth : '')).then((ai) => { const el = document.getElementById('dsp-admininc'); if (el) el.innerHTML = adminIncentiveHtml(ai); }).catch(() => {});
}

// ---------- Fab → Painting → Assembly ----------
// Labels for the two sections that share these screens: Fab and Bending (before fab).
const STG = {
  fab: { icon: '🏭', name: 'fab', Name: 'Fab', leader: 'fab leader', Leader: 'Fab leader', inWork: 'In fab', done: 'Fab done', next: 'Painting', helper: true },
  bend: { icon: '🔩', name: 'bending', Name: 'Bending', leader: 'bending leader', Leader: 'Bending leader', inWork: 'In bending', done: 'Bending done', next: 'Fab', helper: false },
};
const FAB_STATUS = { waiting: ['warn', '⏳ Waiting for a fab leader'], assigned: ['w4', 'Given'], started: ['w3', '🔨 In fab'], done: ['ok', '✓ Fab done'] };
function fabRow(m, who, kind = 'fab') {
  const L = STG[kind];
  const [cls, label] = m.status === 'started' ? ['w3', '🔨 ' + L.inWork] : m.status === 'waiting' ? ['warn', '⏳ Waiting for a ' + L.leader] : m.status === 'done' ? ['ok', '✓ ' + L.done] : FAB_STATUS[m.status] || ['', m.status];
  const team = [m.leader && L.icon + ' ' + m.leader.name, m.helper && '🧰 ' + m.helper.name].filter(Boolean).join(' · ') || 'no team yet';
  const btns = [];
  const canWork = who === 'admin' || who === 'manager' || (who === 'fableader' && m.leader && m.leader.id === state.me.id);
  if (canWork && m.status === 'assigned') btns.push(`<button class="small" data-fab-start="${esc(m.id)}">▶ Start</button>`);
  if (canWork && m.status === 'assigned' && kind === 'bend') btns.push(`<button class="small" data-fab-startco="${esc(m.id)}" title="Bending done by the company – no bending rate for the leader">🏢 Start by company</button>`);
  if (canWork && (m.status === 'assigned' || m.status === 'started')) btns.push(`<button class="small primary" data-fab-done="${esc(m.id)}">✓ ${L.done}</button>`);
  if (who === 'admin' && m.status !== 'done') btns.push(`<button class="small" data-fab-assign="${esc(m.id)}">Change people</button><button class="small danger" data-fab-cancel="${esc(m.id)}">Cancel</button>`);
  if ((who === 'unit' || who === 'manager') && m.status !== 'done') btns.push(`<button class="small${m.leader ? '' : ' primary'}" data-fab-assign="${esc(m.id)}">${m.leader ? 'Change ' + L.leader : 'Give to ' + L.leader}</button>`);
  const when = m.status === 'done' ? 'done ' + fmtTime(m.completedAt) : m.status === 'started' ? 'started ' + ageText(m.startedAt) : m.status === 'waiting' ? 'waiting ' + ageText(m.createdAt) : 'given ' + ageText(m.assignedAt);
  return `<div class="godown-row"><span class="dr-main"><b>${esc(m.model)}</b><span class="small muted">${m.unitName ? '🏢 ' + esc(m.unitName) + ' · ' : ''}${esc(team)}</span><span class="small muted">added ${esc(fmtTime(m.createdAt))} by ${esc(m.createdBy)}${m.paintVendor ? ` · 🎨 to vendor <b>${esc(m.paintVendor)}</b>` : ''}</span></span>
    <span class="dr-side small"><span class="badge ${cls}">${esc(label)}</span><br>${esc(when)}</span>${btns.length ? `<span class="row" style="gap:4px">${btns.join('')}</span>` : ''}</div>`;
}
// Compact fab list: one card per fab leader; machines of the same model + status in one line "× N"
// with buttons for several at once; tap the line to see each machine.
// WhatsApp text for a list of fab / bending machines: one line per model with qty and status
function fabShareText(title, items, kind) {
  const L = STG[kind];
  const g = {};
  for (const m of items) { const st = m.status === 'started' ? L.inWork : m.status === 'waiting' ? 'Waiting' : 'Not started'; const k = m.model + '|' + st; (g[k] ||= { model: m.model, st, n: 0 }).n++; }
  const lines = Object.values(g).sort((a, b) => a.model.localeCompare(b.model)).map((x) => `• ${x.model} × ${x.n} – ${x.st}`);
  return `${L.icon} *${title}* (${fmtDate(state.today || new Date().toISOString().slice(0, 10))})\n${lines.join('\n')}\nTotal: ${items.length}`;
}
function fabGrouped(items, who, kind = 'fab') {
  const L = STG[kind];
  const groups = {};
  for (const m of items) (groups[(m.unitName ? m.unitName + ' – ' : '') + (m.leader ? m.leader.name : '⏳ Waiting for a ' + L.leader)] ||= []).push(m);
  const names = Object.keys(groups).sort((a, b) => (a.includes('⏳') ? 1 : 0) - (b.includes('⏳') ? 1 : 0) || a.localeCompare(b));
  if (!names.length) return `<div class="card muted">No machine in ${L.name}.</div>`;
  return names.map((n) => {
    const g = groups[n];
    const inFab = g.filter((m) => m.status === 'started').length;
    const clusters = {};
    for (const m of g) (clusters[[m.status, m.model, m.forType || '', m.bookedParty || '', m.byCompany ? 'co' + (m.companyLeader || '') + '|' + (m.companyWorker || '') : ''].join('|')] ||= []).push(m);
    const order = { started: 0, assigned: 1, waiting: 2, done: 3 };
    return `<div class="done-list asm-group"><div class="dl-head row"><span><b>${L.icon} ${esc(n)}</b> <span class="muted">· ${g.length} machine${g.length > 1 ? 's' : ''}${inFab ? ` · ${inFab} ${L.inWork.toLowerCase()}` : ''}</span></span><div class="spacer"></div>${shareButtons(fabShareText(`${L.Name} – ${n}`, g, kind))}</div>
      ${Object.values(clusters).sort((a, b) => order[a[0].status] - order[b[0].status] || a[0].model.localeCompare(b[0].model)).map((c) => fabCluster(c, who, kind)).join('')}</div>`;
  }).join('');
}
function fabCluster(c, who, kind = 'fab') {
  const L = STG[kind];
  const m = c[0];
  const [cls, label] = m.status === 'started' ? ['w3', '🔨 ' + L.inWork] : m.status === 'waiting' ? ['warn', '⏳ Waiting'] : m.status === 'done' ? ['ok', '✓ ' + L.done] : FAB_STATUS[m.status] || ['', m.status];
  const helpers = [...new Set(c.map((x) => x.helper && x.helper.name).filter(Boolean))].join(', ');
  const canWork = who === 'admin' || who === 'manager' || (who === 'fableader' && m.leader && m.leader.id === state.me.id);
  const ids = c.map((x) => x.id).join(',');
  const btns = [];
  if (canWork && m.status === 'assigned') btns.push(`<button class="small" data-fab-start-many="${esc(ids)}">▶ Start${c.length > 1 ? ' ' + c.length : ''}</button>`);
  if (canWork && m.status === 'assigned' && kind === 'bend') btns.push(`<button class="small" data-fab-startco-many="${esc(ids)}" title="Bending done by the company – no bending rate for the leader">🏢 Start by company${c.length > 1 ? ' ' + c.length : ''}</button>`);
  if (canWork && (m.status === 'assigned' || m.status === 'started')) btns.push(`<button class="small primary" data-fab-done-many="${esc(ids)}" data-model="${esc(m.model)}">✓ ${L.done}${c.length > 1 ? '…' : ''}</button>`);
  // admin: ✎ Correct the model no. (or remove) right on the line
  if (who === 'admin' && m.status !== 'done') btns.push(`<button class="small" data-fab-correct="${esc(m.leader ? m.leader.id : '')}|${esc(m.unitId || '')}|${c.length}" data-model="${esc(m.model)}" data-name="${esc(m.leader ? m.leader.name : 'Waiting')}" data-kind="${kind}">✎ Correct</button>`);
  const when = m.status === 'done' ? fmtTime(m.completedAt) : m.status === 'started' ? 'started ' + ageText(m.startedAt) : m.status === 'waiting' ? 'waiting ' + ageText(m.createdAt) : 'given ' + ageText(m.assignedAt);
  return `<details class="done-row asm-row asm-cluster"><summary>
      <span class="badge ${cls} asm-dot">${m.status === 'done' ? '✓' : m.status === 'started' ? '🔨' : m.status === 'waiting' ? '⏳' : '•'}</span>
      <span class="dr-main"><b>${esc(m.model)}${c.length > 1 ? ` <span class="qty-tag">× ${c.length}</span>` : ''}${m.bookedParty ? ` <span class="badge warn">👤 ${esc(m.bookedParty)}</span>` : ''}${m.forType ? ` <span class="badge ${m.forType === 'contractor' ? 'w3' : 'w4'}">only ${m.forType === 'contractor' ? 'Contractor' : 'Payroll'}</span>` : ''}${m.byCompany ? ` <span class="badge w4">🏢 by company${m.companyLeader ? ' – 👷 ' + esc(m.companyLeader) : ''}${m.companyWorker ? (m.companyLeader ? ' + ' : ' – ') + esc(m.companyWorker) : ''}</span>` : ''}</b><span class="small muted">${L.helper ? (helpers ? '🧰 ' + esc(helpers) : 'no fab helper') : ''}</span></span>
      <span class="dr-side small">${esc(label.replace(/^[^ ]+ /, ''))}<br>${esc(when)}</span>
      ${btns.length ? `<span class="row fab-btns" style="gap:4px;flex-wrap:nowrap">${btns.join('')}</span>` : ''}
    </summary><div class="dr-body">${c.map((x) => fabRow(x, who, kind)).join('')}</div></details>`;
}

// moveUrl: where ⇄ Move posts (admin / unit / fab manager), or null.
function fabSummaryHtml(items, moveUrl, kind = 'fab') {
  const L = STG[kind];
  const g = {};
  for (const m of items) {
    const n = (m.unitName ? m.unitName + ' – ' : '') + (m.leader ? m.leader.name : '⏳ Waiting');
    const r = ((g[n] ||= {})[m.model] ||= { given: 0, started: 0, leaderId: m.leader ? m.leader.id : '', unitId: m.unitId || '', booked: {} });
    if (m.status === 'started') r.started++; else r.given++;
    if (m.bookedParty) r.booked[m.bookedParty] = (r.booked[m.bookedParty] || 0) + 1;
  }
  const names = Object.keys(g).sort();
  if (!names.length) return '';
  const rows = names.flatMap((n) => Object.entries(g[n]).map(([model, r], i) => `<tr>${i === 0 ? `<td rowspan="${Object.keys(g[n]).length}"><b>${esc(n)}</b><div class="small muted">Total: <b>${Object.values(g[n]).reduce((t, x) => t + x.given + x.started, 0)}</b></div></td>` : ''}<td>${esc(model)}${Object.keys(r.booked || {}).length ? `<div class="small" style="color:#92400e">${Object.entries(r.booked).map(([pt, c]) => `👤 booked: <b>${esc(pt)}</b> × ${c}`).join('<br>')}</div>` : ''}</td><td class="num"><b>${r.given + r.started}</b></td><td class="num">${r.given || ''}</td><td class="num">${r.started || ''}</td>${moveUrl ? `<td class="nowrap">${r.given ? `<button class="small nowrap" data-fab-move="${esc(moveUrl)}|${esc(r.leaderId)}|${esc(r.unitId)}|${r.given}" data-model="${esc(model)}" data-name="${esc(n)}" data-kind="${kind}">${r.leaderId ? '⇄ Move' : '👷 Give to ' + L.leader}</button>` : ''}${moveUrl.startsWith('/admin') ? ` <button class="small nowrap" data-fab-correct="${esc(r.leaderId)}|${esc(r.unitId)}|${r.given + r.started}" data-model="${esc(model)}" data-name="${esc(n)}" data-kind="${kind}">✎ Correct</button>` : ''}${kind === 'fab' ? ` <button class="small nowrap" data-fab-book="${esc(moveUrl.startsWith('/admin') ? '/admin/fab/book' : '/staff/fab/book')}|${esc(r.leaderId)}|${esc(r.unitId)}|${r.given + r.started}" data-model="${esc(model)}" data-name="${esc(n)}" data-booked="${esc(JSON.stringify(r.booked || {}))}">👤 Book</button>` : ''}</td>` : ''}</tr>`));
  const allText = names.map((n) => fabShareText(`${L.Name} – ${n}`, items.filter((m) => ((m.unitName ? m.unitName + ' – ' : '') + (m.leader ? m.leader.name : '⏳ Waiting')) === n), kind)).join('\n\n');
  return `<div class="card section"><div class="row"><h3 style="margin:0">📦 ${L.Name} – given to each ${L.leader}</h3><div class="spacer"></div>${shareButtons(allText)}</div><div style="margin-top:8px"></div><div class="table-wrap"><table><thead><tr><th>${L.Leader}</th><th>Model no.</th><th class="num">Qty</th><th class="num">Not started</th><th class="num">${L.inWork}</th>${moveUrl ? '<th></th>' : ''}</tr></thead><tbody>${rows.join('')}</tbody></table></div></div>`;
}
function fabAddForm(url, reload, units, myUnit, kind = 'fab') {
  const L = STG[kind];
  return async () => {
    const models = await loadMachineList();
    openModal(`<h2>${L.icon} Machines for ${L.name}</h2>
      <label>Unit *</label><select name="unitId" required>${myUnit ? '' : '<option value="">— choose —</option>'}${units.map((u) => `<option value="${esc(u.id)}" ${u.id === myUnit ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>
      <div class="form-grid"><div><label>⚙️ Model no. *</label><input name="model" list="asm-models-fab" required></div><div><label>Quantity *</label><input name="qty" type="number" min="1" max="50" value="1" required></div></div>
      <datalist id="asm-models-fab">${models.map((x) => `<option value="${esc(typeof x === 'string' ? x : x.label)}"></option>`).join('')}</datalist>
      ${kind === 'bend' ? `<label>Give to *</label><div class="row" style="gap:4px 14px;flex-wrap:wrap"><label class="check"><input type="radio" name="forType" value="" checked> All bending leaders</label><label class="check"><input type="radio" name="forType" value="contractor"> Only Contractor</label><label class="check"><input type="radio" name="forType" value="payroll"> Only Payroll</label></div>` : ''}
      <label>Note</label><input name="note" placeholder="optional">
      <p class="muted small">Each machine goes to the ${L.leader} <b>of that unit</b> with the fewest machines open${L.helper ? ', with one fab helper of that unit' : ''}. When ${L.name} is done it goes to ${L.next}.</p>
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Add</button></div>`,
    async (fd) => { if (!fd.get('unitId')) throw new Error('Choose the unit'); const r = await api(url, { method: 'POST', body: Object.fromEntries(fd) }); toast('Added – machines given out'); reload();
      if (r && r.given) setTimeout(() => openModal(`<h2>✓ Added – given to</h2><div class="muted">⚙️ ${esc(r.model)} × ${r.qty} · ${esc(r.unitName || '')}</div>
        <div style="margin-top:8px">${Object.entries(r.given).map(([n, c]) => `<div class="row" style="padding:4px 0;border-bottom:1px solid #eee"><b>${n.startsWith('⏳') ? '' : '👷 '}${esc(n)}</b><div class="spacer"></div><span class="godown-qty">${c}</span></div>`).join('')}</div>
        <div class="actions"><button class="primary" value="ok">OK</button></div>`, async () => {}), 300); });
  };
}
function bindFab(root, base, items, reload, people, kind = 'fab') {
  const L = STG[kind];
  const find = (id) => items.find((m) => m.id === id);
  // several at once (one line "× N")
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
  // 🏢 Start by company: who of the company does the bending (gets the payroll incentive)
  const startByCompany = (ids) => {
    openModal(`<h2>🏢 Start by company</h2><div class="muted small">${ids.length} machine${ids.length > 1 ? 's' : ''} – the bending leader gets no bending rate; the company employee gets the payroll bending incentive.</div>
      <label>Company team leader (payroll) *</label><input name="leader" list="bend-coleaders" required placeholder="name">
      <datalist id="bend-coleaders">${(state.bendCoLeaders || []).map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist>
      <label>Company person doing the bending *</label><input name="worker" list="bend-workers" required placeholder="name">
      <datalist id="bend-workers">${(state.bendWorkers || []).map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist>
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">🏢 Start</button></div>`,
    async (fd) => {
      const worker = String(fd.get('worker') || '').trim(), leader = String(fd.get('leader') || '').trim();
      if (!leader || !worker) throw new Error('Write the company team leader and the company person');
      for (const id of ids) await api(`${base}/${id}/start`, { method: 'POST', body: { company: true, worker, leader } });
      toast(`${ids.length} started by company – ${leader} + ${worker}`);
      reload();
    });
  };
  root.querySelectorAll('[data-fab-startco-many]').forEach((b) => (b.onclick = (e) => { stop(e); startByCompany(b.dataset.fabStartcoMany.split(',')); }));
  root.querySelectorAll('[data-fab-startco]').forEach((b) => (b.onclick = () => startByCompany([b.dataset.fabStartco])));
  root.querySelectorAll('[data-fab-start-many]').forEach((b) => (b.onclick = async (e) => {
    stop(e);
    const ids = b.dataset.fabStartMany.split(',');
    try { for (const id of ids) await api(`${base}/${id}/start`, { method: 'POST' }); toast(`${ids.length} started`); reload(); } catch (ex) { toast(ex.message, true); }
  }));
  root.querySelectorAll('[data-fab-done-many]').forEach((b) => (b.onclick = (e) => {
    stop(e);
    const ids = b.dataset.fabDoneMany.split(',');
    const m = find(ids[0]);
    openModal(`<h2>✓ ${L.done}</h2><div class="muted">⚙️ ${esc(b.dataset.model)} · ${ids.length} machine${ids.length > 1 ? 's' : ''}</div>
      ${ids.length > 1 ? `<label>How many are done? *</label><input name="qty" type="number" min="1" max="${ids.length}" value="${ids.length}" required>` : ''}
      ${kind === 'fab' ? `<label>🎨 Painting vendor *</label><select name="vendor" required><option value="">— choose —</option>${(state.pub.paintVendors || []).map((v) => `<option>${esc(v)}</option>`).join('')}</select>` : ''}
      ${asmTimesForm(m, new Date().toISOString())}
      <p class="small muted">They then go to ${L.next}.</p>
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">✓ ${L.done}</button></div>`,
    async (fd) => {
      const n = Math.max(1, Math.min(ids.length, Number(fd.get('qty')) || 1));
      if (kind === 'fab' && !fd.get('vendor')) throw new Error('Choose the painting vendor');
      const times = { ...asmTimesValue(), vendor: fd.get('vendor') || '' };
      for (const id of ids.slice(0, n)) await api(`${base}/${id}/done`, { method: 'POST', body: times });
      toast(`${n} ${L.done.toLowerCase()} – sent to ${L.next.toLowerCase()}`);
      reload();
    });
  }));
  root.querySelectorAll('[data-fab-start]').forEach((b) => (b.onclick = async () => { try { await api(`${base}/${b.dataset.fabStart}/start`, { method: 'POST' }); toast('Started'); reload(); } catch (ex) { toast(ex.message, true); } }));
  root.querySelectorAll('[data-fab-done]').forEach((b) => (b.onclick = () => {
    const m = find(b.dataset.fabDone);
    openModal(`<h2>✓ ${L.done}</h2><div class="muted">⚙️ ${esc(m.model)}</div>${kind === 'fab' ? `<label>🎨 Painting vendor *</label><select name="vendor" required><option value="">— choose —</option>${(state.pub.paintVendors || []).map((v) => `<option>${esc(v)}</option>`).join('')}</select>` : ''}${asmTimesForm(m, new Date().toISOString())}
      <p class="small muted">The machine then goes to ${L.next}.</p>
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">✓ ${L.done}</button></div>`,
    async (fd) => { if (kind === 'fab' && !fd.get('vendor')) throw new Error('Choose the painting vendor'); await api(`${base}/${m.id}/done`, { method: 'POST', body: { ...asmTimesValue(), vendor: fd.get('vendor') || '' } }); toast(`${L.done} – sent to ${L.next.toLowerCase()}`); reload(); });
  }));
  root.querySelectorAll('[data-fab-cancel]').forEach((b) => (b.onclick = async () => {
    const reason = prompt('Why is this machine cancelled?');
    if (reason === null) return;
    try { await api(`${base}/${b.dataset.fabCancel}/cancel`, { method: 'POST', body: { reason } }); toast('Cancelled'); reload(); } catch (ex) { toast(ex.message, true); }
  }));
  root.querySelectorAll('[data-fab-assign]').forEach((b) => (b.onclick = () => {
    const m = find(b.dataset.fabAssign);
    const opt = (list, cur) => `<option value="">— none —</option>${list.filter((p) => !m.unitId || !p.unitId || p.unitId === m.unitId).map((p) => `<option value="${esc(p.id)}" ${cur && cur.id === p.id ? 'selected' : ''}>${esc(p.name)}${p.pending !== undefined ? ` (${p.pending} pending)` : ''}</option>`).join('')}`;
    openModal(`<h2>Change people</h2><div class="muted">⚙️ ${esc(m.model)}</div>
      <label>${L.icon} ${L.Leader}</label><select name="leaderId">${opt(people.leaders, m.leader)}</select>
      ${L.helper ? `<label>🧰 Fab helper</label><select name="helperId">${opt(people.helpers || [], m.helper)}</select>` : ''}
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Save</button></div>`,
    async (fd) => { await api(`${base}/${m.id}/assign`, { method: 'POST', body: Object.fromEntries(fd) }); toast('Saved'); reload(); });
  }));
}

// Painting: ⬇ In (from fab, or added directly) and ⬆ Out (to a unit's assembly).
function paintingHtml(v) {
  const line = (x, btn) => `<div class="godown-row"><span class="dr-main"><b>${esc(x.model)}</b><span class="small muted">oldest ${esc(ageText(x.oldest))}</span>${(x.entries || []).length ? `<span class="small muted">${x.entries.map((e) => `${esc(e.text)}${e.at ? ` · <span class="nowrap">🕒 ${esc(fmtTime(e.at + ':00Z'))}</span>` : ''}${x.entries.length > 1 || e.qty > 1 ? ` × ${e.qty}` : ''}`).join('<br>')}</span>` : ''}</span><span class="godown-qty">${x.qty}</span>${btn}</div>`;
  const isAdm = !!(state.me && state.me.role === 'admin');
  const vendorCard = (v.byVendor || []).length || isAdm ? `<div class="card section"><div class="row"><h2 style="margin:0">🎨 Vendor-wise</h2><div class="spacer"></div>${isAdm ? '<button class="small" id="pv-add-mc">+ Add machines</button> ' : ''}${shareButtons(v.byVendor.map((g) => `🎨 *${g.vendor || 'Vendor not entered'}*\n` + g.models.map((m) => `• ${m.model} × ${m.coming + m.in}${m.coming ? ` (${m.coming} coming from fab)` : ''}`).join('\n')).join('\n\n'))}</div>
    <div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>Vendor</th><th>Model no.</th><th class="num">Coming from fab</th><th class="num">In painting</th>${isAdm ? '<th></th>' : ''}</tr></thead><tbody>
    ${v.byVendor.map((g) => g.models.map((m, i) => `<tr>${i === 0 ? `<td rowspan="${g.models.length}"><b>${g.vendor ? esc(g.vendor) : '<span class="muted">not entered</span>'}</b><div class="small muted">${((n) => `${n} machine${n === 1 ? '' : 's'}`)(g.models.reduce((t, x) => t + x.coming + x.in, 0))}</div></td>` : ''}<td>${esc(m.model)}${(m.entries || []).length ? `<div class="small muted">${m.entries.map((e) => `${esc(e.text.replace(/ · 🎨 vendor [^·]*/, ''))}${e.at ? ` · 🕒 ${esc(fmtTime(e.at + ':00Z'))}` : ''}${e.qty > 1 || m.entries.length > 1 ? ` × ${e.qty}` : ''}`).join('<br>')}</div>` : ''}</td><td class="num">${m.coming || ''}</td><td class="num">${m.in || ''}</td>${isAdm ? `<td><button class="small nowrap" data-pv-edit="${esc(g.vendor)}|${m.coming}|${m.in}" data-model="${esc(m.model)}">✎ Edit</button></td>` : ''}</tr>`).join('')).join('')}
    </tbody></table></div>${v.byVendor.some((g) => !g.vendor) ? '<div class="small muted" style="margin-top:4px">For machines with no vendor, press 🎨 Vendor on the line below.</div>' : ''}</div>` : '';
  // WhatsApp text: one line per model with qty and vendor(s)
  const shareOf = (title, list, key) => {
    const vend = (model) => (v.byVendor || []).map((g) => { const m = g.models.find((x) => x.model === model); return m && m[key] ? `${g.vendor || 'no vendor'} ${m[key]}` : ''; }).filter(Boolean).join(', ');
    return `🎨 *${title}* (${fmtDate(state.today || new Date().toISOString().slice(0, 10))})\n` + list.map((x) => `• ${x.model} × ${x.qty}${vend(x.model) ? ` – ${vend(x.model)}` : ''}`).join('\n') + `\nTotal: ${list.reduce((t, x) => t + x.qty, 0)}`;
  };
  return vendorCard + `<div class="section"><div class="row"><h2 style="margin:0">⬇ Coming from fab</h2><div class="spacer"></div><span class="badge w4">${v.coming.reduce((t, x) => t + x.qty, 0)} machines</span>${v.coming.length ? shareButtons(shareOf('Coming from fab', v.coming, 'coming')) : ''}${isAdm ? '<button class="small" id="paint-add-coming">+ Add</button>' : ''}</div>
      <div class="done-list" style="margin-top:8px">${v.coming.length ? v.coming.map((x) => line(x, `<button class="small primary nowrap" data-paint-in="${esc(x.model)}|${x.qty}" data-k="${esc(x.model)}">⬇ In</button>` + ` <button class="small nowrap" data-paint-fix="coming|${esc(x.model)}|${x.qty}">✎ Correct</button> <button class="small nowrap" data-paint-vendor="coming|${esc(x.model)}|${x.qty}">🎨 Vendor</button>${state.me && state.me.role === 'admin' ? ` <button class="small nowrap danger" data-paint-qty="coming|${esc(x.model)}|${x.qty}">✎ Qty / cancel</button>` : ''}`)).join('') : '<div class="card muted">Nothing coming from fab.</div>'}</div></div>
    <div class="section"><div class="row"><h2 style="margin:0">🎨 In painting (Ready at Well Worth)</h2><div class="spacer"></div><span class="badge w4">${v.inPainting.reduce((t, x) => t + x.qty, 0)} machines</span>${v.inPainting.length ? shareButtons(shareOf('In painting (Ready at Well Worth)', v.inPainting, 'in')) : ''}</div>
      <div class="done-list" style="margin-top:8px">${v.inPainting.length ? v.inPainting.map((x) => line(x, `${v.canOut === false ? '' : `<button class="small primary nowrap" data-paint-out="${esc(x.model)}|${x.qty}|${Object.keys(x.units || {}).length === 1 ? esc(Object.keys(x.units)[0]) : ''}">⬆ Out</button>`}` + ` <button class="small nowrap" data-paint-fix="in|${esc(x.model)}|${x.qty}">✎ Correct</button> <button class="small nowrap" data-paint-undo="${esc(x.model)}">↩ Undo In</button> <button class="small nowrap" data-paint-vendor="in|${esc(x.model)}|${x.qty}">🎨 Vendor</button>${state.me && state.me.role === 'admin' ? ` <button class="small nowrap danger" data-paint-qty="in|${esc(x.model)}|${x.qty}">✎ Qty / cancel</button>` : ''}`)).join('') : '<div class="card muted">No machine in painting.</div>'}</div></div>
    ${v.history.length ? `<div class="card section"><h2>Painting in / out (30 days)</h2><div class="table-wrap"><table><thead><tr><th>When</th><th></th><th>Model no.</th><th class="num">Qty</th><th>By</th><th></th></tr></thead><tbody>
      ${v.history.map((h) => `<tr><td class="small">${esc(fmtTime(h.at))}</td><td>${h.kind === 'in' ? '⬇ In' : h.kind === 'cancel' ? '✕ Cancelled' : '⬆ Out'}</td><td>${esc(h.model)}${(h.items || []).length ? `<div class="small muted">${h.items.map((x) => `${esc(x.how)}${x.when ? ' · ' + esc(fmtTime(x.when + ':00Z')) : ''}${x.qty > 1 ? ' × ' + x.qty : ''}`).join('<br>')}</div>` : ''}</td><td class="num"><b>${h.qty}</b></td><td class="small">${esc(h.by)}</td><td class="small muted">${esc(h.note)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
}
function bindPainting(root, v, reload) {
  root.querySelectorAll('[data-paint-in]').forEach((b) => (b.onclick = () => {
    const [model, max] = b.dataset.paintIn.split('|');
    const g = (v.coming || []).find((x) => x.model === model) || { entries: [] };
    // one line per vendor / unit – fab leader / time: how many of these came in
    openModal(`<h2>⬇ Into painting</h2><div class="muted">⚙️ ${esc(model)} · ${max} coming from fab</div>
      <p class="small muted" style="margin:8px 0 4px">Which ones came in? (vendor, unit – whose fab work, when)</p>
      ${g.entries.map((e, i) => `<div class="row" style="flex-wrap:nowrap;gap:8px;margin-top:6px;align-items:center"><div class="small" style="flex:1">${esc(e.text)}${e.at ? ` · 🕒 ${esc(fmtTime(e.at + ':00Z'))}` : ''} <b>(${e.qty})</b></div><input name="q${i}" type="number" min="0" max="${e.qty}" value="${e.qty}" style="width:80px"></div>`).join('')}
      <div class="small" style="margin-top:8px">Total: <b id="pin-total">${max}</b></div>
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">⬇ In</button></div>`,
    async (fd) => {
      const ids = g.entries.flatMap((e, i) => (e.ids || []).slice(0, Math.max(0, Math.min(e.qty, Number(fd.get('q' + i)) || 0))));
      if (!ids.length) throw new Error('Enter how many came in');
      try { await api('/painting/in', { method: 'POST', body: { model, ids } }); } catch (ex) { if (!/out of date/.test(ex.message)) throw ex; modal.close(); toast(ex.message, true); reload(); return; } toast(`${ids.length} taken into painting`); reload();
    });
    const upd = () => { const t = g.entries.reduce((s2, e, i) => s2 + Math.max(0, Math.min(e.qty, Number((modalBody.querySelector(`[name=q${i}]`) || {}).value) || 0)), 0); const el = modalBody.querySelector('#pin-total'); if (el) el.textContent = t; };
    modalBody.querySelectorAll('input[type=number]').forEach((x) => (x.oninput = upd));
  }));
  root.querySelectorAll('[data-paint-out]').forEach((b) => (b.onclick = () => {
    const [model, max, unit] = b.dataset.paintOut.split('|');
    const gi = (v.inPainting || []).find((x) => x.model === model) || { entries: [] };
    openModal(`<h2>⬆ Out of painting → assembly</h2><div class="muted">⚙️ ${esc(model)} · ${max} in painting</div>
      <label>Send to unit for assembly *</label><select name="toUnitId" required><option value="">— choose —</option>${v.units.map((u) => `<option value="${esc(u.id)}" ${u.id === unit ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>
      <p class="small muted" style="margin:8px 0 4px">Which ones go out? (whose machine – vendor, unit – fab leader, who did ⬇ In, when)</p>
      ${gi.entries.map((e, i) => `<div class="row" style="flex-wrap:nowrap;gap:8px;margin-top:6px;align-items:center"><div class="small" style="flex:1">${esc(e.text)}${e.at ? ` · 🕒 ${esc(fmtTime(e.at + ':00Z'))}` : ''} <b>(${e.qty})</b></div><input name="o${i}" type="number" min="0" max="${e.qty}" value="0" style="width:80px"></div>`).join('')}
      <div class="small" style="margin-top:8px">Total: <b id="pout-total">0</b></div>
      <p class="small muted">They show in that unit as "🎨 Arrived from painting"; a team leader of the unit presses ⚖️ Allocate to share them fairly.</p>
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">⬆ Out</button></div>`,
    async (fd) => { if (!fd.get('toUnitId')) throw new Error('Choose the unit');
      const ids = gi.entries.flatMap((e, i) => (e.ids || []).slice(0, Math.max(0, Math.min(e.qty, Number(fd.get('o' + i)) || 0))));
      if (!ids.length) throw new Error('Enter how many go out');
      try { await api('/painting/out', { method: 'POST', body: { toUnitId: fd.get('toUnitId'), model, ids } }); } catch (ex) { if (!/out of date/.test(ex.message)) throw ex; modal.close(); toast(ex.message, true); reload(); return; } toast(`${ids.length} sent to assembly`); reload(); });
    const updO = () => { const t = gi.entries.reduce((s2, e, i) => s2 + Math.max(0, Math.min(e.qty, Number((modalBody.querySelector(`[name=o${i}]`) || {}).value) || 0)), 0); const el = modalBody.querySelector('#pout-total'); if (el) el.textContent = t; };
    modalBody.querySelectorAll('input[type=number]').forEach((x) => (x.oninput = updO));
  }));
  // admin only: change the quantity (cancel wrong machines / add missing ones)
  const addForm = (askStatus, presetVendor) => async () => {
    const models = await loadMachineList();
    openModal(`<h2>${askStatus ? '+ Add machines (vendor painting)' : '+ Add to "Coming from fab"'}</h2><p class="small muted">Only models with an assembly incentive rate.</p>
      ${askStatus ? '<label>Where *</label><select name="status"><option value="coming">⬇ Coming from fab (fab done, not in painting yet)</option><option value="in">🎨 In painting (Ready at Well Worth)</option></select>' : ''}
      <div class="form-grid"><div><label>⚙️ Model no. *</label><input name="model" list="asm-models-pc" required></div><div><label>Quantity *</label><input name="qty" type="number" min="1" max="50" value="1" required></div></div>
      <datalist id="asm-models-pc">${models.map((x) => `<option value="${esc(typeof x === 'string' ? x : x.label)}"></option>`).join('')}</datalist>
      <div class="form-grid"><div><label>🎨 Painting vendor *</label><select name="vendor" required><option value="">— choose —</option>${(v.vendors || state.pub.paintVendors || []).map((x) => `<option ${x === presetVendor ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
      <div><label>From unit</label><select name="unitId"><option value="">—</option>${(v.units || []).map((u) => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join('')}</select></div></div>
      <label>👷 Made by (fab leader) *</label><input name="madeBy" list="pc-makers" required placeholder="name of the person who made it">
      <datalist id="pc-makers">${(v.fabLeaders || []).map((p) => `<option value="${esc(p.name)}">${esc(p.unitName || '')}</option>`).join('')}</datalist>
      <label>Note</label><input name="note" placeholder="optional">
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">+ Add</button></div>`,
    async (fd) => { if (!fd.get('vendor')) throw new Error('Choose the painting vendor'); if (!String(fd.get('madeBy') || '').trim()) throw new Error('Write who made it'); await api('/admin/painting/coming', { method: 'POST', body: Object.fromEntries(fd) }); toast(fd.get('status') === 'in' ? 'Added to in painting' : 'Added to coming from fab'); reload(); });
  };
  const addComing = root.querySelector('#paint-add-coming');
  if (addComing) addComing.onclick = addForm(false);
  const pvAdd = root.querySelector('#pv-add-mc');
  if (pvAdd) pvAdd.onclick = addForm(true);
  root.querySelectorAll('[data-paint-qty]').forEach((b) => (b.onclick = () => {
    const [status, model, max] = b.dataset.paintQty.split('|');
    openModal(`<h2>✎ Quantity / cancel</h2><div class="muted">⚙️ ${esc(model)} · now <b>${max}</b> ${status === 'coming' ? 'coming from fab' : 'in painting'}</div>
      <label>Correct quantity *</label><input name="qty" type="number" min="0" max="999" value="${esc(max)}" required>
      <div class="small muted">Lower = the extra machines are cancelled (newest first). 0 = cancel all. Higher = machines are added.</div>
      <label>Reason *</label><input name="reason" required placeholder="e.g. entered 7, only 4 in painting">
      <label>🎨 Vendor for added machines</label><select name="vendor"><option value="">— only if adding —</option>${(v.vendors || state.pub.paintVendors || []).map((x) => `<option>${esc(x)}</option>`).join('')}</select>
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Save</button></div>`,
    async (fd) => {
      if (!String(fd.get('reason') || '').trim()) throw new Error('Write the reason');
      const n = Number(fd.get('qty'));
      if (n < Number(max) && !confirm(`Cancel ${Number(max) - n} × ${model}?`)) return;
      const r = await api('/admin/painting/qty', { method: 'POST', body: { status, model, qty: n, reason: fd.get('reason'), vendor: fd.get('vendor') || '' } });
      toast(r.cancelled ? `${r.cancelled} cancelled` : r.added ? `${r.added} added` : 'No change'); reload();
    });
  }));
  // admin: ✎ Edit a vendor-wise row – change the vendor or cancel wrong machines
  root.querySelectorAll('[data-pv-edit]').forEach((b) => (b.onclick = () => {
    const [vendor, coming, inP] = b.dataset.pvEdit.split('|');
    const model = b.dataset.model;
    const both = +coming && +inP;
    openModal(`<h2>✎ Edit – ${esc(vendor || 'no vendor')}</h2><div class="muted">⚙️ ${esc(model)} · ${+coming ? coming + ' coming from fab' : ''}${both ? ' · ' : ''}${+inP ? inP + ' in painting' : ''}</div>
      ${both ? `<label>Which machines? *</label><select name="status"><option value="in">In painting (${inP})</option><option value="coming">Coming from fab (${coming})</option></select>` : `<input type="hidden" name="status" value="${+inP ? 'in' : 'coming'}">`}
      <div class="row" style="margin-top:8px"><label class="check"><input type="radio" name="act" value="vendor" checked> 🎨 Change vendor</label><label class="check"><input type="radio" name="act" value="qty"> 🔢 Correct qty</label><label class="check"><input type="radio" name="act" value="model"> ✎ Correct model no.</label><label class="check"><input type="radio" name="act" value="cancel"> ✕ Cancel wrong machines</label></div>
      <div id="pv-model" hidden><label>Correct model no. *</label><input name="newModel" list="asm-models-pv" placeholder="type and pick from the list"><datalist id="asm-models-pv"></datalist></div>
      <div id="pv-to"><label>New vendor *</label><select name="vendor"><option value="">— choose —</option>${(v.vendors || state.pub.paintVendors || []).filter((x) => x !== vendor).map((x) => `<option>${esc(x)}</option>`).join('')}</select></div>
      <div id="pv-newqty" hidden><label>Correct quantity *</label><input name="newQty" type="number" min="0" max="999" value="${+inP || +coming}"><div class="small muted">Lower = extra ones cancelled · higher = more added for ${esc(vendor || 'this row')}.</div></div>
      <div id="pv-reason" hidden><label>Reason *</label><input name="reason" placeholder="e.g. entered twice"></div>
      <label id="pv-howmany">How many? *</label><input name="qty" type="number" min="1" max="${Math.max(+coming, +inP)}" value="${+inP || +coming}" required>
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Save</button></div>`,
    async (fd) => {
      const status = fd.get('status');
      if (fd.get('act') === 'qty') {
        if (!String(fd.get('reason') || '').trim()) throw new Error('Write the reason');
        if (!vendor && Number(fd.get('newQty')) > (status === 'in' ? +inP : +coming)) throw new Error('Rows without a vendor can only be reduced – use + Add machines');
        const r = await api('/admin/painting/qty', { method: 'POST', body: { status, model, qty: fd.get('newQty'), reason: fd.get('reason'), rowVendor: vendor } });
        toast(r.cancelled ? `${r.cancelled} cancelled` : r.added ? `${r.added} added` : 'No change');
      } else if (fd.get('act') === 'model') {
        if (!String(fd.get('newModel') || '').trim()) throw new Error('Enter the correct model no.');
        const r = await api('/painting/correct', { method: 'POST', body: { status, model, fromVendor: vendor, newModel: fd.get('newModel'), qty: fd.get('qty') } });
        toast(`${r.changed} changed to ${r.model}`);
      } else if (fd.get('act') === 'cancel') {
        if (!String(fd.get('reason') || '').trim()) throw new Error('Write the reason');
        if (!confirm(`Cancel ${fd.get('qty')} × ${model}?`)) return;
        const r = await api('/admin/painting/cancel', { method: 'POST', body: { status, model, vendor, qty: fd.get('qty'), reason: fd.get('reason') } });
        toast(`${r.cancelled} cancelled`);
      } else {
        if (!fd.get('vendor')) throw new Error('Choose the new vendor');
        const r = await api('/painting/vendor', { method: 'POST', body: { status, model, vendor: fd.get('vendor'), fromVendor: vendor, qty: fd.get('qty') } });
        toast(`${r.changed} moved to ${fd.get('vendor')}`);
      }
      reload();
    });
    modalBody.querySelectorAll('[name=act]').forEach((x) => (x.onchange = () => {
      const a = modalBody.querySelector('[name=act]:checked').value;
      modalBody.querySelector('#pv-to').hidden = a !== 'vendor'; modalBody.querySelector('#pv-reason').hidden = a !== 'cancel' && a !== 'qty'; modalBody.querySelector('#pv-model').hidden = a !== 'model';
      modalBody.querySelector('#pv-newqty').hidden = a !== 'qty';
      const hm = modalBody.querySelector('[name=qty]'); hm.style.display = a === 'qty' ? 'none' : ''; modalBody.querySelector('#pv-howmany').style.display = a === 'qty' ? 'none' : '';
    }));
    loadMachineList().then((ms) => { const dl = modalBody.querySelector('#asm-models-pv'); if (dl) dl.innerHTML = ms.map((x) => `<option value="${esc(typeof x === 'string' ? x : x.label)}"></option>`).join(''); });
  }));
  // ↩ Undo In: taken In by mistake (not arrived) → back to Coming from fab
  root.querySelectorAll('[data-paint-undo]').forEach((b) => (b.onclick = () => {
    const model = b.dataset.paintUndo;
    const gi = (v.inPainting || []).find((x) => x.model === model) || { entries: [] };
    const ents = gi.entries.filter((e) => !/Added directly/.test(e.text));
    if (!ents.length) { toast('Only machines that came from fab can go back to Coming from fab', true); return; }
    openModal(`<h2>↩ Undo ⬇ In</h2><div class="muted">⚙️ ${esc(model)} – taken In by mistake (not arrived yet). They go back to ⬇ Coming from fab.</div>
      ${ents.map((e, i) => `<div class="row" style="flex-wrap:nowrap;gap:8px;margin-top:8px;align-items:center"><div class="small" style="flex:1">${esc(e.text)}${e.at ? ` · 🕒 ${esc(fmtTime(e.at + ':00Z'))}` : ''} <b>(${e.qty})</b></div><input name="u${i}" type="number" min="0" max="${e.qty}" value="0" style="width:80px"></div>`).join('')}
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">↩ Back to Coming from fab</button></div>`,
    async (fd) => {
      const ids = ents.flatMap((e, i) => (e.ids || []).slice(0, Math.max(0, Math.min(e.qty, Number(fd.get('u' + i)) || 0))));
      if (!ids.length) throw new Error('Enter how many go back');
      const r = await api('/painting/undo-in', { method: 'POST', body: { ids } }); toast(`${r.changed} back to Coming from fab`); reload();
    });
  }));
  root.querySelectorAll('[data-paint-vendor]').forEach((b) => (b.onclick = () => {
    const [status, model, max] = b.dataset.paintVendor.split('|');
    openModal(`<h2>🎨 Painting vendor</h2><div class="muted">⚙️ ${esc(model)} · ${max} machine${max > 1 ? 's' : ''}</div>
      <label>Vendor *</label><select name="vendor" required><option value="">— choose —</option>${(v.vendors || state.pub.paintVendors || []).map((x) => `<option>${esc(x)}</option>`).join('')}</select>
      <label>How many? *</label><input name="qty" type="number" min="1" max="${esc(max)}" value="${esc(max)}" required>
      <p class="small muted">Machines with no vendor are changed first.</p>
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Save</button></div>`,
    async (fd) => { if (!fd.get('vendor')) throw new Error('Choose the vendor'); const r = await api('/painting/vendor', { method: 'POST', body: { status, model, vendor: fd.get('vendor'), qty: fd.get('qty') } }); toast(`${r.changed} set to ${fd.get('vendor')}`); reload(); });
  }));
  root.querySelectorAll('[data-paint-fix]').forEach((b) => {
    const [status, model, max] = b.dataset.paintFix.split('|');
    b.onclick = modelFixForm('Correct model no. (painting)', model, max, (body) => api('/painting/correct', { method: 'POST', body: { ...body, status, model } }), reload);
  });
  const add = root.querySelector('#paint-add');
  if (add) add.onclick = async () => {
    const models = await loadMachineList();
    openModal(`<h2>⬇ Machine into painting (not from fab)</h2>
      <div class="form-grid"><div><label>⚙️ Model no. *</label><input name="model" list="asm-models-pt" required></div><div><label>Quantity *</label><input name="qty" type="number" min="1" max="50" value="1" required></div></div>
      <datalist id="asm-models-pt">${models.map((x) => `<option value="${esc(typeof x === 'string' ? x : x.label)}"></option>`).join('')}</datalist>
      <label>🎨 Painting vendor *</label><select name="vendor" required><option value="">— choose —</option>${(v.vendors || state.pub.paintVendors || []).map((x) => `<option>${esc(x)}</option>`).join('')}</select>
      <label>Note</label><input name="note" placeholder="optional">
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">⬇ In</button></div>`,
    async (fd) => { if (!fd.get('vendor')) throw new Error('Choose the painting vendor'); await api('/painting/add', { method: 'POST', body: Object.fromEntries(fd) }); toast('Added to painting'); reload(); });
  };
}
async function renderPainting() {
  $app.innerHTML = topbar('🎨 Painting: ' + state.me.name) + '<div class="wrap"><div class="loading">Loading…</div></div>';
  bindLogout();
  const v = await api('/painting/home');
  const wrap = $app.querySelector('.wrap');
  wrap.innerHTML = `<div class="hero"><div class="label">🎨 Painting</div><div class="big">${v.inPainting.reduce((t, x) => t + x.qty, 0)} in painting</div>
    <div class="line">${v.coming.reduce((t, x) => t + x.qty, 0)} coming from fab · press ⬇ In when they arrive, ⬆ Out when painted (choose the unit for assembly).</div></div>${paintingHtml(v)}`;
  bindPainting(wrap, v, renderPainting);
}

// Fab team leader / fab helper login
async function renderFabStaff() {
  const r = await api('/staff/fab' + (state.fabMonth ? '?month=' + state.fabMonth : ''));
  state.fabLeaders = r.unitLeaders;
  state.leadersByKind = { ...(state.leadersByKind || {}), fab: r.allLeaders || r.unitLeaders };
  const who = r.isManager ? 'manager' : r.isLeader ? 'fableader' : 'fabhelper'; // the manager: Change fab leader, ▶ Start and ✓ Fab done
  const wrap = $app.querySelector('.wrap');
  const mine = r.items.filter((m) => (m.leader && m.leader.id === state.me.id) || (m.helper && m.helper.id === state.me.id));
  wrap.innerHTML = `<div class="hero"><div class="label">Today · ${esc(fmtDate(state.today || new Date().toISOString().slice(0, 10)))}</div><div class="big">🏭 Fab – ${r.isManager ? 'manager' : r.isLeader ? 'team leader' : 'helper'}</div>
      <div class="line">${r.isManager ? `Give each machine to a fab leader (Change fab leader); you can also ▶ Start and ✓ Fab done. Fab leaders: ${r.unitLeaders.map((l) => `${esc(l.name)} (${l.pending} pending)`).join(' · ') || 'none'}` : r.isLeader ? 'Tap ▶ Start when you begin a machine and ✓ Fab done when it is finished – it then goes to Painting.' : 'Your fab machines.'}</div></div>
    <div class="row section"><h2 style="margin:0">${r.isManager ? '🏭 Unit fab machines' : '🏭 My fab work'}</h2><div class="spacer"></div>${r.isManager ? '<button class="small" id="fab-rates-btn">💰 Fab rates</button> <button class="primary small" id="fab-add">+ Machines for fab</button>' : ''}${r.isLeader ? `<span class="badge w4">${mine.filter((m) => m.leader && m.leader.id === state.me.id).length} / ${r.maxPending} pending</span> <button class="primary small" id="fab-add">+ Machines for fab</button>` : ''}</div>
    ${fabSummaryHtml(r.items, r.isManager ? '/staff/fab/move' : null)}
    ${r.items.length ? fabGrouped(r.items, who) : '<div class="card muted">No fab machine for you right now.</div>'}
    <div class="card section"><div class="row"><h3 style="margin:0">✓ ${r.isManager ? 'Fab done' : 'My fab done'} – ${esc(r.month)}${r.myAmount !== null && r.myAmount !== undefined ? ` · <span class="badge ok">₹${r.myAmount}</span>` : ''}</h3><div class="spacer"></div><input type="month" id="fab-month" value="${esc(r.month)}" style="width:auto"></div>
      ${r.done.length ? `<div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>#</th><th>Done</th><th>Model no.</th><th>Fab leader</th><th>Helper</th><th>🎨 Vendor</th></tr></thead><tbody>${r.done.map((m, i) => `<tr><td>${i + 1}</td><td class="small">${esc(fmtTime(m.completedAt))}</td><td>${esc(m.model)}</td><td>${esc(m.leader ? m.leader.name : '')}</td><td>${esc(m.helper ? m.helper.name : '')}</td><td>${m.paintVendor ? esc(m.paintVendor) : '<span class="muted">—</span>'}</td></tr>`).join('')}<tr><td></td><td colspan="5"><b>Total – ${r.done.length}</b></td></tr></tbody></table></div>` : '<p class="muted small">Nothing done in this month.</p>'}</div>`;
  bindFab(wrap, '/staff/fab', r.items, renderStaff, { leaders: r.unitLeaders, helpers: r.unitHelpers });
  const add = document.getElementById('fab-add');
  if (add) add.onclick = fabAddForm('/staff/fab', renderStaff, r.units, r.unitId);
  // fab manager: full fab rate editor (same as the admin)
  const ratesBtn = document.getElementById('fab-rates-btn');
  if (ratesBtn) ratesBtn.onclick = async () => {
    const [rt, models] = await Promise.all([api('/staff/fab/rates'), loadMachineList()]);
    let collect = () => [];
    openModal(`<div id="fm-rates">${fabRatesFormHtml(models).replace('<div style="margin-top:10px"><button class="primary">Save rates</button></div>', '')}</div>
      <div class="actions"><button value="cancel">Close</button><button class="primary" value="ok">Save rates</button></div>`,
    async () => { await api('/staff/fab/rates/all', { method: 'PUT', body: { contractorRates: collect() } }); toast('Fab rates saved'); renderStaff(); });
    collect = bindFabRates(document.getElementById('fm-rates'), rt.rates, null);
  };
  document.getElementById('fab-month').onchange = (e) => { state.fabMonth = e.target.value; renderStaff(); };
}

// ⇄ Move not-started fab machines from one fab leader to another (choose leader + qty).
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-fab-move]');
  if (!b) return;
  const [url, fromId, unitId, max] = b.dataset.fabMove.split('|');
  const otherUnits = true; // bending / fab machines may move to another unit's leader (they then belong to that unit)
  const leaders = (((state.leadersByKind || {})[b.dataset.kind || 'fab']) || state.fabLeaders || []).filter((l) => l.id !== fromId && (otherUnits || !unitId || !l.unitId || l.unitId === unitId))
    .sort((x, y) => (x.unitId === unitId ? 0 : 1) - (y.unitId === unitId ? 0 : 1) || (x.unitName || '').localeCompare(y.unitName || '') || x.name.localeCompare(y.name));
  openModal(`<h2>⇄ Move ${(STG[b.dataset.kind] || STG.fab).name} machines</h2><div class="muted">${esc(b.dataset.model)} · from <b>${esc(b.dataset.name)}</b> (${max} not started)</div>
    <label>Move to ${(STG[b.dataset.kind] || STG.fab).leader} *</label><select name="toLeaderId" required><option value="">— choose —</option>${(b.dataset.kind || 'fab') === 'fab' ? '<option value="__bend">🔩 Back to Bending (leaves fab)</option>' : ''}${leaders.map((l) => `<option value="${esc(l.id)}">${otherUnits && l.unitId !== unitId ? `🏢 ${esc(l.unitName || '')} – ` : ''}${esc(l.name)}${l.pending !== undefined ? ` (${l.pending} pending)` : ''}</option>`).join('')}</select>
    <label>How many? *</label><input name="qty" type="number" min="1" max="${esc(max)}" value="1" required>
    <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">⇄ Move</button></div>`,
  async (fd) => {
    if (!fd.get('toLeaderId')) throw new Error('Choose the leader');
    const toBend = fd.get('toLeaderId') === '__bend';
    if (toBend && !confirm(`Move ${fd.get('qty')} × ${b.dataset.model} back to Bending? They will not show in Fab any more.`)) return;
    const r = await api(url, { method: 'POST', body: { fromLeaderId: fromId, toLeaderId: toBend ? '' : fd.get('toLeaderId'), toBend, model: b.dataset.model, qty: fd.get('qty') } });
    toast(toBend ? `${r.moved} moved to Bending` : `${r.moved} moved`);
    render();
  });
});

// 👤 Book fab machines for a client (admin / fab manager) – the booking goes on to painting, assembly, godown
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-fab-book]');
  if (!b) return;
  const [url, leaderId, unitId, max] = b.dataset.fabBook.split('|');
  let booked = {}; try { booked = JSON.parse(b.dataset.booked || '{}'); } catch { booked = {}; }
  const freeN = Number(max) - Object.values(booked).reduce((t, c) => t + c, 0);
  openModal(`<h2>👤 Book for a client</h2><div class="muted">⚙️ ${esc(b.dataset.model)} · ${esc(b.dataset.name)} (${max})</div>
    <label>Which machines? *</label><select name="fromParty"><option value="">Not booked (${freeN})</option>${Object.entries(booked).map(([pt, c]) => `<option value="${esc(pt)}">Booked: ${esc(pt)} (${c})</option>`).join('')}</select>
    <div class="lookup"><label>Client (party) name</label><input name="party" id="fb-party" autocomplete="off" placeholder="type party name – leave empty to remove the booking"><div id="fb-party-list" class="lookup-list" hidden></div></div>
    <label>How many? *</label><input name="qty" type="number" min="1" max="${esc(max)}" value="1" required>
    <p class="small muted">The booking stays with the machines through painting, assembly and the godown.</p>
    <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Save</button></div>`,
  async (fd) => {
    const r = await api(url, { method: 'POST', body: { leaderId, unitId, model: b.dataset.model, fromParty: fd.get('fromParty'), party: String(fd.get('party') || '').trim(), qty: fd.get('qty') } });
    toast(`${r.changed} ${String(fd.get('party') || '').trim() ? 'booked for ' + String(fd.get('party')).trim() : 'booking removed'}`); render();
  });
  clientSearch(document.getElementById('fb-party'), document.getElementById('fb-party-list'));
});
// Admin ✎ Correct on a fab order line: wrong model no., or remove extra machines.
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-fab-correct]');
  if (!b) return;
  const [leaderId, unitId, max] = b.dataset.fabCorrect.split('|');
  const models = await loadMachineList();
  openModal(`<h2>✎ Correct ${b.dataset.kind === 'bend' ? 'bending' : 'fab'} order</h2><div class="muted">${esc(b.dataset.model)} · <b>${esc(b.dataset.name)}</b> (${max} open)</div>
    <label>What is wrong? *</label>
    <div class="row"><label class="check"><input type="radio" name="action" value="model" checked> ✎ Wrong model no.</label><label class="check"><input type="radio" name="action" value="remove"> ➖ Entered by mistake – remove</label></div>
    <div id="fc-model"><label>Correct model no. *</label><input name="newModel" list="asm-models-fc" placeholder="type and pick from the list"></div>
    <datalist id="asm-models-fc">${models.map((x) => `<option value="${esc(typeof x === 'string' ? x : x.label)}"></option>`).join('')}</datalist>
    <div id="fc-remove" hidden><label>Why? *</label><input name="reason" placeholder="e.g. entered 5, only 3 ordered"></div>
    <label>How many? *</label><input name="qty" type="number" min="1" max="${esc(max)}" value="${esc(max)}" required>
    <p class="small muted">Machines not started yet are changed first.</p>
    <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Save</button></div>`,
  async (fd) => {
    const action = fd.get('action');
    if (action === 'model' && !String(fd.get('newModel') || '').trim()) throw new Error('Enter the correct model no.');
    if (action === 'remove' && !String(fd.get('reason') || '').trim()) throw new Error('Write why they are removed');
    if (action === 'remove' && !confirm(`Remove ${fd.get('qty')} × ${b.dataset.model}?`)) return;
    const r = await api(`/admin/${b.dataset.kind === 'bend' ? 'bend' : 'fab'}/correct`, { method: 'POST', body: { leaderId, unitId, model: b.dataset.model, action, newModel: fd.get('newModel'), reason: fd.get('reason'), qty: fd.get('qty') } });
    toast(action === 'remove' ? `${r.changed} removed` : `${r.changed} changed to ${r.model}`);
    renderAdmin();
  });
  modalBody.querySelectorAll('[name=action]').forEach((x) => (x.onchange = () => {
    const rm = modalBody.querySelector('[name=action]:checked').value === 'remove';
    document.getElementById('fc-model').hidden = rm;
    document.getElementById('fc-remove').hidden = !rm;
    if (rm) modalBody.querySelector('[name=qty]').value = 1;
  }));
});

// Unit login: 🏭 Fab – the unit manager enters machines and shares them between its fab leaders.
async function renderUnitFab() {
  const wrap = $app.querySelector('.wrap');
  const r = await api('/unit/fab');
  state.fabLeaders = r.leaders;
  wrap.innerHTML = `${unitSwitchHtml('fab')}
    <div class="row section"><div><h1 style="margin:0">🏭 Fab</h1>
      <div class="small muted">Fab leaders: ${r.leaders.map((l) => `${esc(l.name)} (${l.pending} pending)`).join(' · ') || 'none – ask the admin to add fab leaders for this unit'}</div></div>
      <div class="spacer"></div><button class="primary" id="ufab-add">+ Machines for fab</button></div>
    <div class="small muted" style="margin-bottom:8px">New machines are given automatically to the fab leader with the fewest open. Use <b>Change fab leader</b> to give a machine to someone else (max ${r.maxPending} pending per leader).</div>
    ${fabSummaryHtml(r.items, '/unit/fab/move')}
    ${fabGrouped(r.items, 'unit')}
    ${r.done.length ? `<details class="card" style="margin-top:12px"><summary><b>✓ Fab done – last 30 days (${r.done.length})</b></summary><div class="done-list" style="margin-top:8px">${r.done.map((m) => fabRow(m, 'unit')).join('')}</div></details>` : ''}`;
  bindUnitSwitch();
  bindFab(wrap, '/unit/fab', [...r.items, ...r.done], renderUnit, r);
  document.getElementById('ufab-add').onclick = fabAddForm('/unit/fab', renderUnit, [{ id: state.me.id, name: state.me.name }], state.me.id);
}

// Fab rate editor (admin and fab manager): rows of model + ₹, ⧉ Copy, ✕, + Add model, Save.
function fabRatesFormHtml(models) {
  return `<h2 style="margin:0">💰 Fab contractor rate per model</h2>
    <div class="muted small">Paid to a <b>Contractor</b> fab leader for each machine finished in fab. Machines can be entered for fab only if their exact model name is in this list.</div>
    <div class="fr-rows"></div>
    <div class="row"><button type="button" class="link fr-add">+ Add model</button></div>
    <datalist id="asm-models-fr">${models.map((x) => `<option value="${esc(typeof x === 'string' ? x : x.label)}"></option>`).join('')}</datalist>
    <div style="margin-top:10px"><button class="primary">Save rates</button></div>`;
}
// extra: more ₹ columns, e.g. [{ key: 'payrollLeader', label: 'Payroll leader ₹' }, ...] for bending
function bindFabRates(form, rates, url, method, reload, extra) {
  const extras = extra ? [].concat(extra) : [];
  const xVals = (d) => Object.fromEntries(extras.map((e, i) => [e.key, d.querySelectorAll('.fr-x')[i].value]));
  const frRows = form.querySelector('.fr-rows');
  const addFr = (x, after) => {
    const div = document.createElement('div');
    div.className = 'row fr-row';
    div.style.cssText = 'margin-top:6px;flex-wrap:nowrap';
    div.innerHTML = `<input class="fr-m" list="asm-models-fr" placeholder="Model no." value="${esc(x.model || '')}" style="flex:1"><span>${extras.length ? 'Contractor ₹' : 'Rate ₹'}</span><input class="fr-r" type="number" min="0" value="${esc(x.rate ?? '')}" style="width:80px">${extras.map((e) => `<span>${e.label}</span><input class="fr-x" type="number" min="0" value="${esc(x[e.key] ?? '')}" style="width:80px">`).join('')}${x.addedBy ? `<span class="badge manual">by ${esc(x.addedBy)}</span>` : ''}${x.editedBy ? `<span class="badge warn" title="${esc(fmtTime(x.editedAt))}">✎ ${esc(x.editedBy)} · ${esc(fmtTime(x.editedAt))}</span>` : ''}<button type="button" class="link small fr-copy">⧉ Copy</button><button type="button" class="link danger fr-del">✕</button>`;
    div.querySelector('.fr-del').onclick = () => div.remove();
    div.querySelector('.fr-copy').onclick = () => addFr({ model: '', rate: div.querySelector('.fr-r').value, ...xVals(div) }, div);
    if (after) after.after(div); else frRows.appendChild(div);
  };
  rates.forEach((x) => addFr(x));
  if (!rates.length) addFr({});
  form.querySelector('.fr-add').onclick = () => addFr({});
  const collect = () => [...frRows.querySelectorAll('.fr-row')].map((d) => ({ model: d.querySelector('.fr-m').value, rate: d.querySelector('.fr-r').value, ...xVals(d) })).filter((x) => x.model.trim());
  if (url) form.onsubmit = async (e) => {
    e.preventDefault();
    try { await api(url, { method, body: { contractorRates: collect() } }); toast(url.includes('/bend') ? 'Bending rates saved' : 'Fab rates saved'); reload(); } catch (ex) { toast(ex.message, true); }
  };
  return collect;
}

// 🔩 Bending leader / bending admin login (same screens as fab, without helper)
async function renderBendStaff() {
  const r = await api('/staff/bend' + (state.bendMonth ? '?month=' + state.bendMonth : ''));
  if (r.isCompany) return renderBendCompany(r);
  state.fabLeaders = r.unitLeaders;
  state.leadersByKind = { ...(state.leadersByKind || {}), bend: r.allLeaders || r.unitLeaders };
  state.bendWorkers = r.workers || [];
  state.bendCoLeaders = r.coLeaders || [];
  const who = r.isManager ? 'manager' : 'fableader'; // bending admin: Start / Done and give to leaders
  const wrap = $app.querySelector('.wrap');
  wrap.innerHTML = `<div class="hero"><div class="label">Today · ${esc(fmtDate(state.today || new Date().toISOString().slice(0, 10)))}</div><div class="big">🔩 Bending – ${r.isManager ? 'admin' : 'leader'}</div>
      <div class="line">${r.isManager ? `Give each machine to a bending leader. Bending leaders: ${r.unitLeaders.map((l) => `${esc(l.name)} (${l.pending} pending)`).join(' · ') || 'none'}` : 'Tap ▶ Start when you begin a machine and ✓ Bending done when it is finished – it then goes to Fab.'}</div></div>
    <div class="row section"><h2 style="margin:0">${r.isManager ? '🔩 Unit bending machines' : '🔩 My bending work'}</h2><div class="spacer"></div>${r.isLeader ? `<span class="badge w4">${r.items.filter((m) => m.leader && m.leader.id === state.me.id).length} / ${r.maxPending} pending</span> ` : ''}${r.canAdd ? '<button class="primary small" id="bend-add">+ Machines for bending</button>' : ''}</div>
    ${bendRecentHtml(r.recent)}
    ${fabSummaryHtml(r.items, r.isManager ? '/staff/bend/move' : null, 'bend')}
    ${r.items.length ? fabGrouped(r.items, who, 'bend') : '<div class="card muted">No bending machine right now.</div>'}
    <div class="card section"><div class="row"><h3 style="margin:0">✓ ${r.isManager ? 'Bending done' : 'My bending done'} – ${esc(r.month)}${r.myAmount !== null && r.myAmount !== undefined ? ` · <span class="badge ok">₹${r.myAmount}</span>` : ''}</h3><div class="spacer"></div><input type="month" id="bend-month" value="${esc(r.month)}" style="width:auto"></div>
      ${r.done.length ? `<div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>#</th><th>Done</th><th>Model no.</th><th>Bending leader</th></tr></thead><tbody>${r.done.map((m, i) => `<tr><td>${i + 1}</td><td class="small">${esc(fmtTime(m.completedAt))}</td><td>${esc(m.model)}</td><td>${esc(m.leader ? m.leader.name : '')}</td></tr>`).join('')}<tr><td></td><td colspan="3"><b>Total – ${r.done.length}</b></td></tr></tbody></table></div>` : '<p class="muted small">Nothing done in this month.</p>'}</div>`;
  if (r.isManager) {
    // bending admin: edit the bending rate list (same as the admin)
    const models = await loadMachineList();
    wrap.insertAdjacentHTML('beforeend', `<form class="card section" id="bend-rates-s">${fabRatesFormHtml(models).replace('💰 Fab contractor rate per model', '💰 Bending rate per model').replace('Paid to a <b>Contractor</b> fab leader for each machine finished in fab. Machines can be entered for fab only if their exact model name is in this list.', '<b>Contractor ₹</b>: bending leader (▶ Start). <b>Payroll leader ₹</b> / <b>Payroll person ₹</b>: company team leader / person (🏢 Start by company). Pick the exact model name from the list.')}</form>`);
    bindFabRates(document.getElementById('bend-rates-s'), r.rates || [], '/staff/bend/rates', 'PUT', renderStaff, [{ key: 'payrollLeader', label: 'Payroll leader ₹' }, { key: 'payroll', label: 'Payroll person ₹' }]);
  }
  if (r.isManager) {
    wrap.insertAdjacentHTML('beforeend', `<div class="card section"><div class="row"><h3 style="margin:0">🏢 Company bending (payroll)</h3><div class="spacer"></div><button class="small" id="co-add-l">+ Team leader</button> <button class="small" id="co-add">+ Person</button></div>
      <div class="small muted">Payroll people who bend when 🏢 Start by company is used. Give a Login ID + PIN so they can see their bending incentive (🔩 Bending login).</div>
      ${r.companyPeople.map((p) => `<div class="drv"><div class="who-line"><b>${esc(p.name)}</b> ${p.role === 'bendcoleader' ? '<span class="badge w4">👷 team leader</span> ' : '<span class="badge">person</span> '}${p.canLogin ? `<span class="badge ok">login: ${esc(p.username)}</span>` : '<span class="badge warn">no login PIN</span>'}${p.active ? '' : ' <span class="badge">inactive</span>'}</div><div class="sub-line small"><button class="link small" data-co-edit="${esc(p.id)}">Edit</button></div></div>`).join('') || '<div class="small muted">None yet.</div>'}</div>`);
    const coForm = (p, role) => openModal(`<h2>${p ? 'Edit company employee' : role === 'bendcoleader' ? 'Add company bending team leader (payroll)' : 'Add company bending person (payroll)'}</h2>
      <div class="form-grid"><div><label>Name *</label><input name="name" required value="${esc(p ? p.name : '')}"></div><div><label>Phone</label><input name="phone" type="tel" value="${esc(p ? p.phone : '')}"></div>
      <div><label>Login ID</label><input name="username" autocapitalize="none" value="${esc(p ? p.username : '')}" placeholder="defaults to phone number"></div><div><label>PIN ${p && p.canLogin ? '(leave blank to keep)' : ''}</label><input name="password" type="text" autocomplete="new-password"></div></div>
      ${p ? `<label class="check"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}> Active</label>` : ''}
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Save</button></div>`,
    async (fd) => {
      await api(p ? `/staff/bend/workers/${p.id}` : '/staff/bend/workers', { method: p ? 'PUT' : 'POST', body: { name: fd.get('name'), phone: fd.get('phone'), username: fd.get('username'), password: fd.get('password'), active: p ? fd.get('active') === 'on' : true, role: p ? p.role : role } });
      toast('Saved'); renderStaff();
    });
    document.getElementById('co-add').onclick = () => coForm(null, 'bendcompany');
    document.getElementById('co-add-l').onclick = () => coForm(null, 'bendcoleader');
    wrap.querySelectorAll('[data-co-edit]').forEach((b) => (b.onclick = () => coForm(r.companyPeople.find((x) => x.id === b.dataset.coEdit))));
  }
  bindFab(wrap, '/staff/bend', r.items, renderStaff, { leaders: r.unitLeaders }, 'bend');
  const bendAdd = document.getElementById('bend-add');
  if (bendAdd) bendAdd.onclick = fabAddForm('/staff/bend', renderStaff, r.units, r.unitId, 'bend');
  document.getElementById('bend-month').onchange = (e) => { state.bendMonth = e.target.value; renderStaff(); };
}

// 🕒 Machines entered for bending (7 days): when, by whom, given to whom
function bendRecentHtml(list) {
  if (!(list || []).length) return '';
  return `<details class="card section"><summary><b>🕒 Machines entered – last 30 days (${list.length})</b> <span class="small muted">· when, by whom, given to whom</span></summary>
    <div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>When</th><th>Entered by</th><th>Model no.</th><th>Unit</th><th class="num">Qty</th><th>Given to</th></tr></thead><tbody>
    ${list.map((x) => `<tr><td class="small">${esc(fmtTime(x.at))}</td><td>${esc(x.by)}</td><td>${esc(x.model)}</td><td>${esc(x.unitName)}</td><td class="num"><b>${x.qty}</b></td><td class="small">${Object.entries(x.given).map(([n, c]) => `${esc(n)} × ${c}`).join('<br>')}</td></tr>`).join('')}
    </tbody></table></div></details>`;
}
// Company bending employee: their bending by company this month and the incentive
function renderBendCompany(r) {
  const wrap = $app.querySelector('.wrap');
  wrap.innerHTML = `<div class="hero"><div class="label">${esc(r.unitName || '')}</div><div class="big">🏢 My bending incentive</div><div class="line">${esc(r.month)}: <b>${r.done.length}</b> machine${r.done.length === 1 ? '' : 's'} · <b>₹${r.myAmount}</b></div></div>
    ${r.working.length ? `<div class="card section"><h3 style="margin-top:0">🔧 Bending now (${r.working.length})</h3>${r.working.map((m) => `<div class="small">${esc(m.model)} <span class="muted">– started ${esc(fmtTime(m.startedAt))}</span></div>`).join('')}</div>` : ''}
    <div class="card section"><div class="row"><h3 style="margin:0">✓ My bending done – ${esc(r.month)} · <span class="badge ok">₹${r.myAmount}</span></h3><div class="spacer"></div><input type="month" id="bend-month" value="${esc(r.month)}" style="width:auto"></div>
      ${r.done.length ? `<div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>#</th><th>Done</th><th>Model no.</th><th>As</th></tr></thead><tbody>${r.done.map((m, i) => `<tr><td>${i + 1}</td><td class="small">${esc(fmtTime(m.completedAt))}</td><td>${esc(m.model)}<div class="small muted">${esc(m.unitName || '')}</div></td><td class="small">${m.myRole === 'leader' ? `👷 Team leader<div class="muted">with ${esc(m.companyWorker || '')}</div>` : `Person${m.companyLeader ? `<div class="muted">leader ${esc(m.companyLeader)}</div>` : ''}`}</td></tr>`).join('')}</tbody></table></div>` : '<div class="muted small" style="margin-top:8px">Nothing this month.</div>'}
      <div class="row" style="margin-top:8px"><b>Total incentive – ${esc(r.month)}</b><div class="spacer"></div><span class="badge ok" style="font-size:1.05em">₹${r.myAmount}</span></div></div>`;
  document.getElementById('bend-month').onchange = (e) => { state.bendMonth = e.target.value; renderStaff(); };
}

// Admin: 🔩 Bending section (top of the Bending, Fab & Painting tab)
async function adminBendHtml() {
  const r = await api('/admin/bend' + (state.bendBoardMonth ? '?month=' + state.bendBoardMonth : ''));
  state.bendAdmin = r;
  state.bendWorkers = r.workers || [];
  state.bendCoLeaders = r.coLeaders || [];
  const people = (role) => A().people.filter((p) => p.role === role);
  const person = (p) => `<div class="drv"><div class="who-line"><b>${esc(p.name)}</b> <span class="small muted">${esc(p.unitName || '')}</span> ${p.canLogin ? '<span class="badge ok">can log in</span>' : '<span class="badge warn">no login PIN</span>'}</div><div class="sub-line small">${p.role === 'bendleader' ? `<span class="muted">${(r.leaders.find((l) => l.id === p.id) || { pending: 0 }).pending} pending</span>` : ''}${['bendleader', 'bendmanager'].includes(p.role) ? `<span class="badge ${p.canAddBend ? 'ok' : ''}">${p.canAddBend ? '+ can add machines' : 'cannot add'}</span><button class="link small" data-bend-addright="${esc(p.id)}|${p.canAddBend ? '' : '1'}">${p.canAddBend ? 'Stop adding' : 'Allow adding'}</button>` : ''}<button class="link small" data-edit-fp="${esc(p.id)}">Edit</button></div></div>`;
  return `<div class="row section"><h1 style="margin:0">🔩 Bending</h1><div class="spacer"></div><button class="primary" id="bend-add-a">+ Machines for bending</button></div>
    <div class="grid section">
      <div class="card"><div class="row"><h3 style="margin:0">🧑‍💼 Bending admins</h3><div class="spacer"></div><button class="small" id="bend-add-mgr">+ Add</button></div><div class="small muted">Log in with 🔩 Bending and give the unit's machines to bending leaders.</div>${people('bendmanager').map(person).join('') || '<div class="small muted">None yet.</div>'}</div>
      <div class="card"><div class="row"><h3 style="margin:0">🔩 Bending leaders</h3><div class="spacer"></div><button class="small" id="bend-add-leader">+ Add</button></div>${people('bendleader').map(person).join('') || '<div class="small muted">None yet – add one (give a PIN so they can log in).</div>'}</div>
      <div class="card"><h3 style="margin-top:0">⚙️ Bending settings</h3><form id="bend-set"><label>Max pending per bending leader</label><input name="maxPending" type="number" min="1" max="100" value="${esc(r.settings.maxPending)}"><div style="margin-top:8px"><button class="primary small">Save</button></div></form></div>
      <div class="card"><div class="row"><h3 style="margin:0">👷 Company bending team leaders (payroll)</h3><div class="spacer"></div><button class="small" id="bend-add-col">+ Add</button></div><div class="small muted">Chosen as the company team leader in 🏢 Start by company; get the Payroll leader ₹. Give a Login ID + PIN so they see their incentive.</div>${people('bendcoleader').map(person).join('') || '<div class="small muted">None yet.</div>'}</div>
      <div class="card"><div class="row"><h3 style="margin:0">🏢 Company bending employees</h3><div class="spacer"></div><button class="small" id="bend-add-co">+ Add</button></div><div class="small muted">Payroll people who bend when 🏢 Start by company is used. Give a Login ID + PIN so they log in with 🔩 Bending and see their bending incentive.</div>${people('bendcompany').map(person).join('') || '<div class="small muted">None yet.</div>'}</div>
    </div>
    <div class="card section"><div class="row"><h2 style="margin:0">🏆 Bending scoreboard</h2><div class="spacer"></div><input type="month" id="bend-board-month" value="${esc(r.month)}" style="width:auto"></div>
      <div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>#</th><th>Bending leader</th><th class="num">Bending done</th><th class="num">By company</th><th class="num">Bending amount</th></tr></thead><tbody>
      ${r.board.map((x, i) => `<tr><td>${i + 1}</td><td><b>${esc(x.name)}</b><div class="small muted">${esc(x.unitName)}</div></td><td class="num"><b>${x.done}</b></td><td class="num">${x.byCompany || '—'}</td><td class="num"><b>₹${x.amount}</b></td></tr>`).join('') || '<tr><td colspan="5" class="muted">No bending leader yet.</td></tr>'}
      </tbody></table></div><div class="small muted" style="margin-top:4px">The leader earns the model's bending rate for each machine started with ▶ Start and marked Bending done; machines started with 🏢 Start by company earn nothing.</div></div>
    ${(r.missingRates || []).length ? `<div class="card section" style="border-color:#f3c0c0"><b>⚠ Bending done this month with no rate – ₹0 until the rate is added</b>
      <div class="small muted">Add these <b>exact</b> model names (pick from the list) in 💰 Bending rate per model below, fill the column shown, and press Save rates – the amounts are then filled in automatically.</div>
      <ul class="small" style="margin:6px 0 0 18px">${r.missingRates.map((x) => `<li><b>${esc(x.model)}</b> × ${x.qty} – needs ${x.need.map(esc).join(', ')}</li>`).join('')}</ul></div>` : ''}
    <form class="card section" id="bend-rates">${fabRatesFormHtml(await loadMachineList()).replace('💰 Fab contractor rate per model', '💰 Bending rate per model').replace('Paid to a <b>Contractor</b> fab leader for each machine finished in fab. Machines can be entered for fab only if their exact model name is in this list.', '<b>Contractor ₹</b>: paid to the bending leader for each machine finished in bending. <b>Payroll leader ₹</b> and <b>Payroll person ₹</b>: incentive for the company team leader and the company person when the bending is done by the company (🏢 Start by company).')}</form>
    ${r.companyBoard.length ? `<div class="card section"><h2 style="margin:0">🏢 Bending by company employees – ${esc(r.month)}</h2><div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>Employee</th><th>Unit</th><th class="num">As team leader</th><th class="num">As person</th><th class="num">Incentive</th></tr></thead><tbody>${r.companyBoard.map((x) => `<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.unitName)}</td><td class="num">${x.asLeader || '—'}${x.asLeader ? ` <span class="small muted">₹${x.leaderAmount}</span>` : ''}</td><td class="num">${x.asPerson || '—'}${x.asPerson ? ` <span class="small muted">₹${x.personAmount}</span>` : ''}</td><td class="num"><b>₹${x.amount}</b></td></tr>`).join('')}</tbody></table></div></div>` : ''}
    ${bendRecentHtml(r.recent)}<div id="bend-list">${fabSummaryHtml(r.items, '/admin/bend/move', 'bend')}${fabGrouped(r.items, 'admin', 'bend')}
    ${r.done.length ? `<details class="card" style="margin-top:12px"><summary><b>✓ Bending done – last 30 days (${r.done.length})</b></summary><div class="done-list" style="margin-top:8px">${r.done.map((m) => fabRow(m, 'admin', 'bend')).join('')}</div></details>` : ''}</div>
    <hr style="margin:24px 0">`;
}
function bindAdminBend(main) {
  const r = state.bendAdmin;
  const box = main.querySelector('#bend-list');
  bindFab(box, '/admin/bend', [...r.items, ...r.done], renderAdmin, { leaders: r.leaders }, 'bend');
  document.getElementById('bend-add-a').onclick = fabAddForm('/admin/bend', renderAdmin, A().units.filter((u) => u.active), null, 'bend');
  document.getElementById('bend-add-leader').onclick = () => personForm(null, null, 'bendleader');
  document.getElementById('bend-add-mgr').onclick = () => personForm(null, null, 'bendmanager');
  bindFabRates(document.getElementById('bend-rates'), r.settings.contractorRates || [], '/admin/bend/settings', 'PUT', renderAdmin, [{ key: 'payrollLeader', label: 'Payroll leader ₹' }, { key: 'payroll', label: 'Payroll person ₹' }]);
  document.getElementById('bend-board-month').onchange = (e) => { state.bendBoardMonth = e.target.value; renderAdmin(); };
  document.getElementById('bend-add-co').onclick = () => personForm(null, null, 'bendcompany');
  document.getElementById('bend-add-col').onclick = () => personForm(null, null, 'bendcoleader');
  main.querySelectorAll('[data-bend-addright]').forEach((b) => (b.onclick = async () => { const [id, on] = b.dataset.bendAddright.split('|'); try { await api(`/admin/people/${id}/bend-add`, { method: 'PUT', body: { on: !!on } }); toast('Saved'); renderAdmin(); } catch (ex) { toast(ex.message, true); } }));
  document.getElementById('bend-set').onsubmit = async (e) => { e.preventDefault(); try { await api('/admin/bend/settings', { method: 'PUT', body: Object.fromEntries(new FormData(e.target)) }); toast('Saved'); renderAdmin(); } catch (ex) { toast(ex.message, true); } };
}

// Admin: 🏭 Fab & Painting tab
async function adminFab(main) {
  const r = await api('/admin/fab' + (state.fabBoardMonth ? '?month=' + state.fabBoardMonth : ''));
  state.fabLeaders = r.leaders;
  const bendHtml = await adminBendHtml();
  state.leadersByKind = { fab: r.leaders, bend: state.bendAdmin.leaders };
  const fabLeads = A().people.filter((p) => p.role === 'fableader');
  const fabHelps = A().people.filter((p) => p.role === 'fabhelper');
  const fabMgrs = A().people.filter((p) => p.role === 'fabmanager');
  const person = (p) => `<div class="drv"><div class="who-line"><b>${esc(p.name)}</b> <span class="small muted">${esc(p.unitName || '')}</span>${p.payType ? ` <span class="badge ${p.payType === 'contractor' ? 'w3' : 'w4'}">${p.payType === 'contractor' ? 'Contractor' : 'Payroll'}</span>` : ''}${p.active ? '' : ' <span class="badge">inactive</span>'} ${['fableader', 'fabmanager'].includes(p.role) ? (p.canLogin ? '<span class="badge ok">can log in</span>' : '<span class="badge warn">no login PIN</span>') : ''}</div><div class="sub-line small">${p.role === 'fableader' ? `<span class="muted">${(r.leaders.find((l) => l.id === p.id) || { pending: 0 }).pending} pending</span>` : ''}<button class="link small" data-edit-fp="${esc(p.id)}">Edit</button></div></div>`;
  main.innerHTML = `${bendHtml}<div id="fab-main"><div class="row section"><h1 style="margin:0">🏭 Fab</h1><div class="spacer"></div><button class="primary" id="fab-add">+ Machines for fab</button></div>
    <div class="grid section">
      <div class="card"><div class="row"><h3 style="margin:0">🧑‍💼 Fab managers</h3><div class="spacer"></div><button class="small" id="fab-add-mgr">+ Add</button></div><div class="small muted">Log in with 🏭 Fab and give the unit's machines to fab leaders.</div>${fabMgrs.map(person).join('') || '<div class="small muted">None yet.</div>'}</div>
      <div class="card"><div class="row"><h3 style="margin:0">🏭 Fab team leaders</h3><div class="spacer"></div><button class="small" id="fab-add-leader">+ Add</button></div>${fabLeads.map(person).join('') || '<div class="small muted">None yet – add one (give a PIN so they can log in).</div>'}</div>
      <div class="card"><div class="row"><h3 style="margin:0">🧰 Fab helpers</h3><div class="spacer"></div><button class="small" id="fab-add-helper">+ Add</button></div>${fabHelps.map(person).join('') || '<div class="small muted">None yet.</div>'}</div>
      <div class="card"><h3 style="margin-top:0">⚙️ Fab settings</h3><form id="fab-set"><label>Max pending per fab leader</label><input name="maxPending" type="number" min="1" max="100" value="${esc(r.settings.maxPending)}"><div style="margin-top:8px"><button class="primary small">Save</button></div></form></div>
    </div>
    ${fabSummaryHtml(r.items, '/admin/fab/move')}
    ${fabGrouped(r.items, 'admin')}
    ${r.done.length ? `<details class="card" style="margin-top:12px"><summary><b>✓ Fab done – last 30 days (${r.done.length})</b></summary><div class="done-list" style="margin-top:8px">${r.done.map((m) => fabRow(m, 'admin')).join('')}</div></details>` : ''}
    <div class="card section"><div class="row"><h2 style="margin:0">🏆 Fab scoreboard</h2><div class="spacer"></div><input type="month" id="fab-board-month" value="${esc(r.month)}" style="width:auto"></div>
      <div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>#</th><th>Fab leader</th><th>Type</th><th class="num">Fab done</th><th class="num">Contractor amount</th></tr></thead><tbody>
      ${r.board.map((x, i) => `<tr><td>${i + 1}</td><td><b>${esc(x.name)}</b><div class="small muted">${esc(x.unitName)}</div></td><td>${x.payType === 'contractor' ? 'Contractor' : x.payType === 'payroll' ? 'Payroll' : '<span class="muted">—</span>'}</td><td class="num"><b>${x.done}</b></td><td class="num">${x.payType === 'contractor' ? `<b>₹${x.amount}</b>` : '—'}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No fab leader yet.</td></tr>'}
      </tbody></table></div><div class="small muted" style="margin-top:4px">Contractor fab leaders earn the model's fab rate for each machine marked Fab done (fixed when it is done).</div></div>
    <form class="card section" id="fab-rates">${fabRatesFormHtml(await loadMachineList())}</form>
    <h1 style="margin:24px 0 0">🎨 Painting</h1>
    <div id="adm-paint">${paintingHtml(r.painting)}</div>
    <div class="card section"><h2 style="margin:0">🎨 Painting vendors</h2><div class="small muted">Chosen when a machine is marked ✓ Fab done.</div>
      <div style="margin:8px 0">${(state.pub.paintVendors || []).map((v, i) => `<span class="badge" style="margin:2px">${esc(v)} <button class="link danger small" data-pv-del="${i}">✕</button></span>`).join('')}</div>
      <form id="pv-add" class="row" style="gap:6px"><input name="name" placeholder="Vendor name" required style="flex:1"><button class="primary small">+ Add</button></form></div>
    <div class="card section"><div class="row"><h2 style="margin:0">🎨 Painting logins</h2><div class="spacer"></div><button class="primary small" id="pnt-add">+ Add painting login</button></div>
      <div class="small muted">They log in with the 🎨 Painting button and press ⬇ In. Only logins with <b>⬆ Out allowed</b> (and the admin) can press ⬆ Out.</div>
      ${r.painters.map((d) => `<div style="margin-top:6px"><b>${esc(d.name)}</b> <code>${esc(d.username)}</code>${d.active ? '' : ' <span class="badge">inactive</span>'} ${d.canOut ? '<span class="badge ok">⬆ Out allowed</span>' : '<span class="badge">⬇ In only</span>'}<div class="row small"><button class="link small" data-pnt-out="${esc(d.id)}|${d.canOut ? '' : '1'}">${d.canOut ? 'Stop ⬆ Out' : 'Allow ⬆ Out'}</button><button class="link small" data-pnt-pass="${esc(d.id)}">Change password</button><button class="link small" data-pnt-act="${esc(d.id)}|${d.active ? '' : '1'}">${d.active ? 'Make inactive' : 'Make active'}</button><button class="link small danger" data-pnt-del="${esc(d.id)}">Remove</button></div></div>`).join('') || '<p class="muted small">No painting login yet.</p>'}</div></div>`;
  const reload = () => renderAdmin();
  bindAdminBend(main);
  bindFab(main.querySelector('#fab-main') || main, '/admin/fab', [...r.items, ...r.done], reload, r);
  bindPainting(main.querySelector('#adm-paint'), r.painting, reload);
  document.getElementById('fab-add').onclick = fabAddForm('/admin/fab', reload, A().units.filter((u) => u.active), null);
  document.getElementById('fab-add-leader').onclick = () => personForm(null, null, 'fableader');
  document.getElementById('fab-add-helper').onclick = () => personForm(null, null, 'fabhelper');
  document.getElementById('fab-add-mgr').onclick = () => personForm(null, null, 'fabmanager');
  main.querySelectorAll('[data-edit-fp]').forEach((b) => (b.onclick = () => personForm(personOf(b.dataset.editFp))));
  document.getElementById('fab-board-month').onchange = (e) => { state.fabBoardMonth = e.target.value; renderAdmin(); };
  bindFabRates(document.getElementById('fab-rates'), r.settings.contractorRates || [], '/admin/fab/settings', 'PUT', renderAdmin);
  document.getElementById('fab-set').onsubmit = async (e) => { e.preventDefault(); try { await api('/admin/fab/settings', { method: 'PUT', body: Object.fromEntries(new FormData(e.target)) }); toast('Saved'); reload(); } catch (ex) { toast(ex.message, true); } };
  document.getElementById('pnt-add').onclick = () => openModal(`<h2>+ Painting login</h2>
      <label>Name *</label><input name="name" required><label>Login ID *</label><input name="username" required placeholder="e.g. paint1"><label>Password *</label><input name="password" required minlength="4">
      <div class="actions"><button value="cancel">Cancel</button><button class="primary" value="ok">Add</button></div>`,
    async (fd) => { await api('/admin/painters', { method: 'POST', body: Object.fromEntries(fd) }); toast('Painting login added'); reload(); });
  const savePv = async (list) => { try { await api('/admin/painting/vendors', { method: 'PUT', body: { vendors: list } }); state.pub.paintVendors = list; toast('Saved'); reload(); } catch (ex) { toast(ex.message, true); } };
  document.getElementById('pv-add').onsubmit = (e) => { e.preventDefault(); const n = String(new FormData(e.target).get('name') || '').trim(); if (n) savePv([...(state.pub.paintVendors || []), n]); };
  main.querySelectorAll('[data-pv-del]').forEach((b) => (b.onclick = () => { if (confirm('Remove this vendor from the list?')) savePv((state.pub.paintVendors || []).filter((_, i) => i !== +b.dataset.pvDel)); }));
  main.querySelectorAll('[data-pnt-out]').forEach((b) => (b.onclick = async () => { const [id, on] = b.dataset.pntOut.split('|'); try { await api('/admin/painters/' + id, { method: 'PUT', body: { canOut: !!on } }); toast('Saved'); reload(); } catch (ex) { toast(ex.message, true); } }));
  main.querySelectorAll('[data-pnt-pass]').forEach((b) => (b.onclick = async () => { const pw = prompt('New password (min 4)'); if (!pw) return; try { await api('/admin/painters/' + b.dataset.pntPass, { method: 'PUT', body: { password: pw } }); toast('Password changed'); } catch (ex) { toast(ex.message, true); } }));
  main.querySelectorAll('[data-pnt-act]').forEach((b) => (b.onclick = async () => { const [id, on] = b.dataset.pntAct.split('|'); await api('/admin/painters/' + id, { method: 'PUT', body: { active: !!on } }); reload(); }));
  main.querySelectorAll('[data-pnt-del]').forEach((b) => (b.onclick = async () => { if (!confirm('Remove this painting login?')) return; await api('/admin/painters/' + b.dataset.pntDel, { method: 'DELETE' }); reload(); }));
}

boot();
