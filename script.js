'use strict';

/* ================= Konfigurasi ================= */
// Letakkan logo Pancacita asli di folder ini dengan salah satu nama berikut
const LOGO_NAMES = ['logo-pancacita.png', 'logo-pancacita.jpg', 'logo-pancacita.jpeg', 'logo-pancacita.svg', 'logo-pancacita.webp', 'logo-pancacita.png.png'];
let logoSrc = '';
const DB_KEY = 'phd_aceh_db_v2';
const SESSION_KEY = 'phd_aceh_session';
const KLOTERS = Array.from({ length: 14 }, (_, i) => 'BTJ-' + String(i + 1).padStart(2, '0'));
const LOCATIONS = ['Embarkasi', 'Makkah', 'Madinah'];
const STATUS = { draft: 'Draft', saved: 'Tersimpan' };
const TITLES = { dashboard: 'Dashboard', laporan: 'Laporan Kegiatan', eviden: 'Eviden', petugas: 'Akun Petugas', master: 'Data Master', profil: 'Profil & Data' };
const ADMIN_PAGES = ['eviden', 'petugas', 'master'];
const SERVICES = ['Petugas Haji Daerah Layanan Umum', 'Petugas Haji Daerah Layanan Kesehatan'];
// Nama layanan versi sebelumnya, dipetakan ke dua layanan yang berlaku
const OLD_SERVICES = { 'Pelayanan Umum': SERVICES[0], 'Pembimbing Ibadah': SERVICES[0], 'Pelayanan Kesehatan': SERVICES[1] };
// Pilihan jam 24 jam, tiap 15 menit
const TIMES = Array.from({ length: 96 }, (_, i) => String(Math.floor(i / 4)).padStart(2, '0') + ':' + String(i % 4 * 15).padStart(2, '0'));
const MAX_FILES = 10;
const MAX_PDF = 5 * 1024 * 1024;

/* ================= Utilitas ================= */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const icon = n => `<svg class="icon" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const opt = a => a.map(x => [x, x]);
// Tanggal mengikuti waktu Arab Saudi; disimpan YYYY-MM-DD, ditampilkan DD-MM-YYYY
const dayOf = ms => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
const today = () => dayOf(Date.now());
const dmy = iso => iso ? iso.split('-').reverse().join('-') : '';
function toISO(text) {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(text).trim());
  if (!m) return '';
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(iso + 'T12:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === iso ? iso : '';
}
const isTime = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const longDate = iso => new Date(iso + 'T12:00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const stamp = ms => `${dmy(dayOf(ms))} ${new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ms)} WAS`;
const badge = s => `<span class="badge ${s === 'saved' ? 's-verified' : 's-draft'}">${STATUS[s]}</span>`;

/* ================= Penyimpanan ================= */
// Data teks di localStorage, berkas eviden di IndexedDB (kapasitas jauh lebih besar)
let idbPromise;
function idb() {
  idbPromise ||= new Promise((resolve, reject) => {
    const req = indexedDB.open('phd_aceh_files', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('files');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return idbPromise;
}
async function fileTx(mode, work) {
  const conn = await idb();
  return new Promise((resolve, reject) => {
    const tx = conn.transaction('files', mode);
    const req = work(tx.objectStore('files'));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}
const getFile = id => fileTx('readonly', s => s.get(id));
const putFile = (id, data) => fileTx('readwrite', s => s.put(data, id));
const delFiles = ids => ids.length ? fileTx('readwrite', s => { ids.forEach(i => s.delete(i)); }) : Promise.resolve();

function seed() {
  const services = [...SERVICES];
  const institutions = ['Kanwil Kementerian Haji dan Umrah Aceh', 'Dinas Syariat Islam Aceh', 'Dinas Kesehatan Aceh', 'Sekretariat Daerah Aceh'];
  const officer = (username, name, service, institution) =>
    ({ username, email: username + '@contoh.id', password: 'petugas123', name, role: 'petugas', service, institution, kloter: 'BTJ-01', phone: '', active: true });
  const sample = (u, activity) => ({
    id: uid(), owner: u.username, officer: u.name, kloter: u.kloter, service: u.service, institution: u.institution,
    date: today(), start: '08:00', end: '10:00', activity: '(Contoh) ' + activity, location: 'Makkah', place: '', count: '40',
    issues: '', followup: '', files: [], status: 'saved', createdAt: Date.now(), updatedAt: Date.now()
  });
  const a = officer('petugas', 'Petugas Contoh Satu', services[0], institutions[1]);
  const b = officer('petugas2', 'Petugas Contoh Dua', services[1], institutions[2]);
  return {
    users: [{ username: 'admin', email: 'admin@contoh.id', password: 'admin123', name: 'Admin', role: 'admin', service: '', institution: institutions[0], kloter: '', phone: '', active: true }, a, b],
    services, institutions, editDays: 3, log: [],
    reports: [sample(a, 'Mendampingi jemaah lansia saat tawaf dan sai.')]
  };
}
function migrate(d) {
  d.users.forEach(u => { if (u.name === 'Admin Kanwil') u.name = 'Admin'; });
  if (!d.services.some(v => OLD_SERVICES[v])) return d;
  [...d.users, ...d.reports].forEach(x => { x.service = OLD_SERVICES[x.service] || x.service; });
  d.services = [...new Set([...SERVICES, ...d.services.filter(v => !OLD_SERVICES[v])])];
  return d;
}
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(DB_KEY));
    if (d && ['users', 'reports', 'services', 'institutions', 'log'].every(k => Array.isArray(d[k]))) return migrate(d);
  } catch (e) { console.warn(e); }
  return seed();
}
let db = load();
function save() {
  try { localStorage.setItem(DB_KEY, JSON.stringify(db)); return true; }
  catch {
    db = load(); // batalkan perubahan yang gagal disimpan
    toast('Gagal menyimpan: penyimpanan peramban penuh atau diblokir.');
    return false;
  }
}
const session = {
  get() { try { return sessionStorage.getItem(SESSION_KEY); } catch { return this.mem; } },
  set(v) { this.mem = v; try { v ? sessionStorage.setItem(SESSION_KEY, v) : sessionStorage.removeItem(SESSION_KEY); } catch {} }
};
function logActivity(verb, r) {
  db.log.unshift({ at: Date.now(), by: user.name, verb, owner: r.owner, date: r.date });
  db.log.length = Math.min(db.log.length, 100);
}

/* ================= Hak akses ================= */
let user = null;
const isAdmin = () => user?.role === 'admin';
const officers = () => db.users.filter(u => u.role === 'petugas');
const newest = (a, b) => (b.date + b.start).localeCompare(a.date + a.start);
// Petugas hanya melihat laporannya sendiri; draf petugas tidak terlihat admin
const visible = () => db.reports.filter(r => isAdmin() ? r.status === 'saved' : r.owner === user.username).sort(newest);
const findReport = id => visible().find(r => r.id === id);
const withinPolicy = r => r.status === 'draft' || Date.now() - r.createdAt < db.editDays * 86400000;
const canEdit = r => isAdmin() ? r.status === 'saved' : r.owner === user.username && withinPolicy(r);
const canDelete = r => isAdmin() ? r.status === 'saved' : r.owner === user.username && withinPolicy(r); // batas sama dengan ubah; draf selalu bisa

/* ================= UI dasar ================= */
// Foto profil, atau huruf awal nama bila belum ada foto
const avatarHtml = u => u.photo ? `<img src="${esc(u.photo)}" alt="">` : esc(u.name.trim().charAt(0).toUpperCase());
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  ($$('dialog[open]').pop() || document.body).appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3000);
}
function setLogo() {
  $$('.logo-slot').forEach(el => {
    el.innerHTML = logoSrc ? `<img src="${logoSrc}" alt="Logo Pancacita Provinsi Aceh">` : '<span class="logo-missing">LOGO</span>';
  });
}
function loadLogo(i = 0) {
  if (i === 0) { logoSrc = db.logo || window.LOGO_BAWAAN || ''; setLogo(); if (logoSrc) return; }
  if (i >= LOGO_NAMES.length) return;
  const img = new Image();
  img.onload = () => { if (!db.logo) { logoSrc = LOGO_NAMES[i]; setLogo(); } };
  img.onerror = () => loadLogo(i + 1);
  img.src = LOGO_NAMES[i];
}
function fillSelect(el, items, first) {
  const old = el.value;
  el.innerHTML = (first !== undefined ? `<option value="">${first}</option>` : '') +
    items.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
  el.value = old;
  if (el.selectedIndex < 0) el.selectedIndex = 0;
}
function toggleMenu(open) {
  $('#sidebar').classList.toggle('open', open);
  $('#overlay').classList.toggle('show', open);
  $('#openMenu').setAttribute('aria-expanded', open);
}

/* ================= Login (demo, sisi peramban) ================= */
function fieldError(name, msg) {
  $(`.field-error[data-for=${name}]`).textContent = msg;
  $('#loginForm').elements[name].setAttribute('aria-invalid', !!msg);
}
function login(e) {
  e.preventDefault();
  const f = e.target;
  const identity = f.elements.identity.value.trim().toLowerCase();
  const password = f.elements.password.value;
  $('#loginError').textContent = '';
  fieldError('identity', identity ? '' : 'Email atau nama pengguna wajib diisi.');
  fieldError('password', !password ? 'Kata sandi wajib diisi.' : password.length < 6 ? 'Kata sandi minimal 6 karakter.' : '');
  if (!identity || password.length < 6) return;
  const found = db.users.find(u => (u.username === identity || (u.email && u.email.toLowerCase() === identity)) && u.password === password);
  if (!found) return $('#loginError').textContent = 'Login gagal. Email/nama pengguna atau kata sandi salah.';
  if (!found.active) return $('#loginError').textContent = 'Akun ini dinonaktifkan. Hubungi Admin.';
  session.set(found.username);
  resetLogin();
  history.replaceState(null, '', '#dashboard');
  showApp();
}
function showPassword(show) {
  const b = $('#togglePass');
  $('#loginForm').elements.password.type = show ? 'text' : 'password';
  b.setAttribute('aria-pressed', show);
  b.setAttribute('aria-label', show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
  b.innerHTML = icon(show ? 'eyeoff' : 'eye');
}
function resetLogin() {
  $('#loginForm').reset();
  showPassword(false);
  fieldError('identity', '');
  fieldError('password', '');
  $('#loginError').textContent = '';
}
function showApp() {
  user = db.users.find(u => u.username === session.get() && u.active) || null;
  $('#loginView').hidden = !!user;
  $('#appView').hidden = !user;
  if (user) route();
}
function logout() {
  session.set(null);
  user = null;
  $$('dialog[open]').forEach(d => d.close());
  toggleMenu(false);
  resetLogin();
  // kosongkan tampilan agar data akun sebelumnya tidak tertinggal
  ['#rows', '#myRecent', '#adminRecent', '#activity', '#identity', '#gallery', '#userList', '#officerStatus', '#printArea', '#printPreview', '#detailBody'].forEach(s => $(s).innerHTML = '');
  $$('[data-page="laporan"] input, [data-page="dash-admin"] input').forEach(i => i.value = '');
  $$('[data-page="laporan"] select').forEach(i => i.selectedIndex = 0);
  history.replaceState(null, '', location.pathname);
  showApp();
}

/* ================= Navigasi & render ================= */
let page = 'dashboard';
function route() {
  if (!user) return;
  page = location.hash.slice(1);
  if (!TITLES[page] || (!isAdmin() && ADMIN_PAGES.includes(page))) page = 'dashboard';
  toggleMenu(false);
  window.scrollTo(0, 0);
  render();
}
function render() {
  if (!user) return;
  const section = page === 'dashboard' ? (isAdmin() ? 'dash-admin' : 'dash-petugas') : page;
  $$('[data-page]').forEach(s => s.hidden = s.dataset.page !== section);
  $$('[data-admin]').forEach(el => el.hidden = !isAdmin());
  $$('[data-petugas]').forEach(el => el.hidden = isAdmin());
  $$('#nav a, .bottom-nav a').forEach(a => a.classList.toggle('active', a.hash === '#' + page));
  $('#navReports').textContent = isAdmin() ? 'Semua Laporan' : 'Laporan Saya';
  $('#pageTitle').textContent = page === 'dashboard' ? (isAdmin() ? 'Dashboard Admin' : 'Dashboard Pribadi') : TITLES[page];
  $('#userName').textContent = user.name;
  $('#userRole').textContent = isAdmin() ? 'Admin' : 'Petugas PHD';
  $('#avatar').innerHTML = avatarHtml(user);
  $('#todayLabel').textContent = longDate(today());
  ({
    'dash-admin': renderAdmin, 'dash-petugas': renderOfficer, laporan: renderReports,
    eviden: renderGallery, petugas: renderUsers, master: renderMaster, profil: renderProfile
  })[section]();
}
const statCards = list => list.map(([i, v, l]) => `<div class="card stat">${icon(i)}<b>${v}</b><span>${l}</span></div>`).join('');
const recentItem = r => `<li><button data-action="view" data-id="${esc(r.id)}"><span><strong class="clip">${esc(r.activity || '(Belum ada uraian)')}</strong><small>${isAdmin() ? esc(r.officer) + ' · ' : ''}${dmy(r.date)} · ${esc(r.service)}</small></span>${badge(r.status)}</button></li>`;
const matches = (r, q) => !q || [r.officer, r.activity, r.institution, r.service, r.place, r.kloter].join(' ').toLowerCase().includes(q);
const inRange = (r, from, to) => (!from || r.date >= from) && (!to || r.date <= to);

// Tanggal sejak mulai penugasan (bawaan 7 hari terakhir), paling banyak 60 hari
function periodDays() {
  const days = [];
  const end = Date.parse(today() + 'T12:00:00Z');
  for (let i = 59; i >= 0; i--) {
    const d = new Date(end - i * 86400000).toISOString().slice(0, 10);
    if (db.startDate ? d >= db.startDate : i <= 7) days.push(d);
  }
  return days;
}
const filledDates = owner => new Set(db.reports.filter(r => r.owner === owner && r.status === 'saved').map(r => r.date));

function renderAdmin() {
  const all = visible();
  const q = $('#dSearch').value.trim().toLowerCase();
  const from = toISO($('#dFrom').value), to = toISO($('#dTo').value);
  const list = all.filter(r => inRange(r, from, to) && matches(r, q));
  const active = officers().filter(u => u.active);
  const todayCount = name => all.filter(r => r.owner === name && r.date === today()).length;
  const filled = active.filter(u => todayCount(u.username)).length;
  $('#adminStats').innerHTML = statCards([
    ['users', active.length, 'Total petugas aktif'],
    ['file', list.length, 'Total laporan'],
    ['calendar', all.filter(r => r.date === today()).length, 'Laporan hari ini'],
    ['image', list.reduce((n, r) => n + r.files.length, 0), 'Total eviden'],
    ['check', filled, 'Petugas sudah mengisi hari ini'],
    ['clock', active.length - filled, 'Petugas belum mengisi hari ini']
  ]);

  // Grafik per tanggal: maksimal 14 hari, berakhir pada tanggal "sampai"
  const end = new Date((to || today()) + 'T12:00:00Z');
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(end - i * 86400000).toISOString().slice(0, 10);
    if (!from || d >= from) days.push([d, list.filter(r => r.date === d).length]);
  }
  const maxDay = Math.max(1, ...days.map(d => d[1]));
  $('#dateChartNote').textContent = days.length ? `${dmy(days[0][0])} s.d. ${dmy(days.at(-1)[0])} (maksimal 14 hari)` : 'Rentang tanggal tidak valid.';
  $('#dateChart').innerHTML = days.map(([d, n]) => `<div title="${dmy(d)}: ${n} laporan"><b>${n || ''}</b><i style="height:${n / maxDay * 75}%"></i><small>${d.slice(8)}/${d.slice(5, 7)}</small></div>`).join('');
  $('#dateChart').scrollLeft = $('#dateChart').scrollWidth;

  const names = [...new Set([...db.services, ...list.map(r => r.service)])];
  const counts = names.map(s => [s, list.filter(r => r.service === s).length]);
  const max = Math.max(1, ...counts.map(c => c[1]));
  $('#serviceChart').innerHTML = counts.map(([s, n]) =>
    `<div><div class="bar-label"><span>${esc(s)}</span><b>${n}</b></div><div class="bar"><i style="width:${n / max * 100}%"></i></div></div>`).join('');

  $('#adminRecent').innerHTML = list.slice(0, 6).map(recentItem).join('') || '<li class="empty">Tidak ada laporan.</li>';
  $('#activity').innerHTML = db.log.slice(0, 7).map(l =>
    `<li><strong>${esc(l.by)}</strong> ${esc(l.verb)} laporan tanggal ${dmy(l.date)}<small>${stamp(l.at)}</small></li>`).join('') || '<li>Belum ada aktivitas.</li>';
  const past = periodDays().filter(d => d < today());
  $('#missingDays').innerHTML = active.map(u => {
    const done = filledDates(u.username);
    const miss = past.filter(d => !done.has(d));
    return `<li class="${miss.length ? 'late' : ''}"><strong>${esc(u.name)}</strong><div class="days">${miss.map(d => `<span class="day miss">${d.slice(8)}/${d.slice(5, 7)}</span>`).join('') || '<span class="muted">Lengkap</span>'}</div></li>`;
  }).join('') || '<li>Belum ada petugas.</li>';
  const missed = u => { const done = filledDates(u.username); return past.filter(d => !done.has(d)).length; };
  $('#officerStatus').innerHTML = active.map(u => `<li class="${missed(u) ? 'late' : ''}"><span><strong>${esc(u.name)}</strong><small>${esc(u.service)} · ${esc(u.institution)}${missed(u) ? ` · ${missed(u)} hari tidak melapor` : ''}</small></span>
    ${todayCount(u.username) ? '<span class="badge s-verified">Sudah mengisi</span>' : '<span class="badge s-sent">Belum</span>'}</li>`).join('') || '<li>Belum ada petugas.</li>';
}

function renderOfficer() {
  const list = visible();
  const saved = list.filter(r => r.status === 'saved');
  $('#greeting').textContent = 'Selamat datang, ' + user.name;
  const item = (k, v) => `<div><dt>${k}</dt><dd>${esc(v) || '-'}</dd></div>`;
  $('#identity').innerHTML = item('Nama', user.name) + item('Instansi / pekerjaan', user.institution) + item('Jenis tugas', user.service) + item('Kloter', user.kloter);
  $('#myStats').innerHTML = statCards([
    ['file', list.length, 'Total laporan dibuat'],
    ['calendar', list.filter(r => r.date.slice(0, 7) === today().slice(0, 7)).length, 'Laporan bulan ini'],
    ['check', saved.length, 'Laporan tersimpan'],
    ['edit', list.length - saved.length, 'Draft']
  ]);
  const done = filledDates(user.username);
  $('#myDays').innerHTML = periodDays().map(d => {
    const label = `${d.slice(8)}/${d.slice(5, 7)}`;
    if (done.has(d)) return `<span class="day ok" title="Sudah diisi">${label} ✓</span>`;
    const miss = d < today();
    return `<button type="button" class="day ${miss ? 'miss' : ''}" data-action="fill-date" data-id="${d}" aria-label="${dmy(d)} belum diisi">${label}</button>`;
  }).join('') || '<span class="muted">Penugasan belum dimulai.</span>';
  $('#myRecent').innerHTML = list.slice(0, 6).map(recentItem).join('') || '<li class="empty">Belum ada laporan.</li>';
}

function filtered() {
  const q = $('#fSearch').value.trim().toLowerCase();
  const from = toISO($('#fFrom').value), to = toISO($('#fTo').value);
  const who = isAdmin() ? $('#fOfficer').value : '';
  const service = $('#fService').value, st = $('#fStatus').value;
  const kloter = $('#fKloter').value, place = $('#fLocation').value;
  return visible().filter(r => matches(r, q) && inRange(r, from, to) &&
    (!who || r.owner === who) && (!service || r.service === service) &&
    (!kloter || r.kloter === kloter) && (!place || r.location === place) && (!st || r.status === st));
}
function renderReports() {
  const owners = new Map([...officers().map(u => [u.username, u.name]), ...visible().map(r => [r.owner, r.officer])]);
  fillSelect($('#fOfficer'), [...owners], 'Semua petugas');
  fillSelect($('#fService'), opt([...new Set([...db.services, ...visible().map(r => r.service)])]), 'Semua');
  fillSelect($('#fKloter'), opt(KLOTERS), 'Semua');
  fillSelect($('#fLocation'), opt(LOCATIONS), 'Semua');
  fillSelect($('#fStatus'), Object.entries(STATUS).filter(([k]) => !isAdmin() || k === 'saved'), 'Semua');
  const list = filtered();
  $('#resultCount').textContent = `${list.length} laporan`;
  const btn = (a, i, label, id) => `<button class="icon-btn" data-action="${a}" data-id="${esc(id)}" title="${label}" aria-label="${label}">${icon(i)}</button>`;
  $('#rows').innerHTML = list.map(r => `<tr>
    <td data-label="Tanggal"><span>${dmy(r.date)}<br><small>${esc(r.start)}–${esc(r.end)}</small></span></td>
    <td data-label="Petugas"><span><strong>${esc(r.officer)}</strong><br><small>${esc(r.institution)}</small></span></td>
    <td data-label="Layanan">${esc(r.service)}</td>
    <td data-label="Kegiatan"><span class="clip">${esc(r.activity) || '-'}</span></td>
    <td data-label="Eviden">${r.files.length} file</td>
    <td data-label="Status"><span>${badge(r.status)}</span></td>
    <td data-label="Aksi"><div class="actions">${btn('view', 'eye', 'Lihat', r.id)}${btn('print-one', 'print', 'Cetak', r.id)}${btn('pdf-one', 'down', 'Unduh PDF', r.id)}${canEdit(r) ? btn('edit', 'edit', 'Ubah', r.id) : ''}${canDelete(r) ? btn('delete', 'trash', 'Hapus', r.id) : ''}</div></td>
  </tr>`).join('') || '<tr><td colspan="7" class="empty">Tidak ada laporan yang sesuai.</td></tr>';
}

/* ================= Eviden ================= */
const fileCard = (f, extra = '') => `<li class="file"><button type="button" class="thumb" data-file="${esc(f.id)}" data-name="${esc(f.name)}" aria-label="Buka ${esc(f.name)}">${f.type === 'application/pdf' ? 'PDF' : `<img data-src-id="${esc(f.id)}" alt="">`}</button><small>${esc(f.name)}${extra}</small></li>`;
function fillThumbs(root, pending = []) {
  $$('img[data-src-id]', root).forEach(async img => {
    const id = img.dataset.srcId;
    const data = pending.find(f => f.id === id)?.data || await getFile(id).catch(() => null);
    if (data) img.src = data; else img.alt = 'Berkas tidak ditemukan';
  });
}
async function openFile(id, name) {
  const data = formState?.files.find(f => f.id === id)?.data || await getFile(id).catch(() => null);
  if (!data) return toast('Berkas tidak ditemukan di perangkat ini.');
  const url = URL.createObjectURL(await (await fetch(data)).blob());
  const a = document.createElement('a');
  a.href = url;
  if (data.startsWith('data:application/pdf')) a.download = name; else a.target = '_blank';
  ($$('dialog[open]').pop() || document.body).appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function renderGallery() {
  $('#gallery').innerHTML = visible().flatMap(r => r.files.map(f => fileCard(f, `<br>${esc(r.officer)} · ${dmy(r.date)}`))).join('');
  fillThumbs($('#gallery'));
}
function readDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
// Sisi terpanjang 1600 px agar tulisan pada dokumentasi tetap terbaca
function compressImage(file, max = 1600) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('gambar rusak')); };
    img.src = url;
  });
}
async function addFiles(input) {
  const state = formState;
  const picked = [...input.files];
  input.value = '';
  state.busy++;
  for (const file of picked) {
    if (state.files.length >= MAX_FILES) { toast(`Maksimal ${MAX_FILES} file.`); break; }
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    const isImg = /^image\/(jpeg|png)$/.test(file.type) || /\.(jpe?g|png)$/i.test(file.name);
    if (!isImg) { toast(`${file.name}: hanya foto JPG atau PNG.`); continue; }
    if (isPdf && file.size > MAX_PDF) { toast(`${file.name}: PDF melebihi 5 MB.`); continue; }
    try {
      const data = isPdf ? (await readDataURL(file)).replace(/^data:[^;]*;/, 'data:application/pdf;') : await compressImage(file);
      state.files.push({ id: uid(), name: file.name, type: isPdf ? 'application/pdf' : 'image/jpeg', data, fresh: true });
    } catch { toast(`${file.name}: tidak dapat dibaca.`); }
  }
  state.busy--;
  renderFiles();
}
function renderFiles() {
  $('#fileList').innerHTML = formState.files.map(f => fileCard(f).replace('</li>',
    `<button type="button" class="icon-btn remove" data-remove="${esc(f.id)}" aria-label="Hapus ${esc(f.name)}">${icon('x')}</button></li>`)).join('');
  fillThumbs($('#fileList'), formState.files);
}

/* ================= Formulir laporan ================= */
let formState = null;
const FIELDS = ['service', 'institution', 'kloter', 'activity', 'date', 'start', 'end', 'location'];
function fillForm() {
  const f = $('#reportForm');
  const r = formState.report;
  const preset = formState.preset;
  const owner = db.users.find(u => u.username === (r?.owner || user.username));
  const data = r || { service: owner.service, institution: owner.institution, kloter: owner.kloter, date: preset || today(), location: formState.place || '' };
  const withCurrent = (list, v) => opt(v && !list.includes(v) ? [...list, v] : list);
  fillSelect(f.elements.service, withCurrent(db.services, data.service), 'Pilih jenis tugas');
  // jam lama di luar kelipatan 15 menit tetap dipertahankan
  ['start', 'end'].forEach(k => fillSelect(f.elements[k], withCurrent(TIMES, data[k]).sort(), 'Pilih jam'));
  const options = list => [...new Set(list.filter(Boolean))].map(v => `<option value="${esc(v)}">`).join('');
  $('#instList').innerHTML = options(db.institutions);
  f.elements.location.value = data.location || '';
  f.elements.officer.value = r?.officer || user.name;
  FIELDS.forEach(k => f.elements[k].value = k === 'date' ? dmy(data.date) : data[k] ?? '');
  formState.files = (r?.files || []).map(x => ({ ...x }));
  $('#formError').textContent = '';
  renderFiles();
  formState.snapshot = snapshot();
}
const snapshot = () => JSON.stringify([FIELDS.map(k => $('#reportForm').elements[k].value), formState.files.map(f => f.id)]);
function openForm(report, preset, place) {
  if (!report && isAdmin()) return;
  formState = { report: report || null, preset, place, files: [], busy: 0 };
  fillForm();
  $('#formTitle').textContent = report ? 'Ubah Laporan' : 'Tambah Laporan';
  $('#saveDraft').hidden = report?.status === 'saved';
  $('#formModal').showModal();
  $('#formModal .modal-body').scrollTop = 0;
}
function cancelForm() {
  if (snapshot() !== formState.snapshot && !confirm('Batalkan? Perubahan yang belum disimpan akan hilang.')) return;
  $('#formModal').close();
  formState = null;
}
async function submitReport(e) {
  e.preventDefault();
  const state = formState;
  if (!state || state.saving) return;
  if (state.busy) return toast('Tunggu, eviden masih diproses.');
  const f = e.target;
  const status = e.submitter?.value === 'draft' ? 'draft' : 'saved';
  const data = {};
  FIELDS.forEach(k => data[k] = f.elements[k].value.trim());
  const fail = (msg, key) => { $('#formError').textContent = msg; (f.elements[key]?.focus ? f.elements[key] : f.elements[key]?.[0])?.focus(); };

  data.date = toISO(data.date);
  if (!data.date) return fail('Tanggal wajib diisi dengan format DD-MM-YYYY.', 'date');
  for (const k of ['start', 'end']) {
    if (data[k] && !isTime(data[k])) return fail('Jam menggunakan format 24 jam HH:MM, misalnya 14:30.', k);
  }
  if (status === 'saved') {
    const missing = ['service', 'institution', 'kloter', 'activity', 'location', 'start', 'end'].find(k => !data[k]);
    if (missing) return fail('Lengkapi semua kolom bertanda *.', missing);
  }
  if (data.start && data.end && data.end < data.start && !confirm('Jam selesai lebih awal dari jam mulai. Apakah kegiatan melewati tengah malam?')) return;

  const old = state.report && db.reports.find(r => r.id === state.report.id);
  if (state.report && !old) return fail('Laporan ini sudah dihapus.');
  if (old && !canEdit(old)) return fail('Batas waktu edit sudah lewat. Hubungi Admin.');

  state.saving = true;
  const fresh = state.files.filter(x => x.fresh);
  try {
    for (const x of fresh) await putFile(x.id, x.data);
  } catch {
    state.saving = false;
    return fail('Eviden gagal disimpan. Penyimpanan perangkat mungkin penuh.');
  }
  const report = {
    ...(old || { id: uid(), owner: user.username, officer: user.name }),
    ...data, status, updatedAt: Date.now(),
    createdAt: old?.status === 'saved' ? old.createdAt : Date.now(),
    files: state.files.map(({ id, name, type }) => ({ id, name, type }))
  };
  const removed = (old?.files || []).filter(x => !report.files.some(y => y.id === x.id)).map(x => x.id);
  const i = db.reports.findIndex(r => r.id === report.id);
  if (i < 0) db.reports.push(report); else db.reports[i] = report;
  if (status === 'saved') logActivity(old?.status === 'saved' ? 'mengubah' : 'menyimpan', report);
  if (!save()) {
    await delFiles(fresh.map(x => x.id)).catch(() => {});
    state.saving = false;
    return;
  }
  await delFiles(removed).catch(() => {});
  $('#formModal').close();
  formState = null;
  render();
  toast(status === 'draft' ? 'Draft disimpan.' : 'Laporan disimpan.');
}

/* ================= Detail & hapus ================= */
function openDetail(r) {
  const field = (label, value, full) => `<div class="${full ? 'full' : ''}"><dt>${label}</dt><dd>${esc(value) || '-'}</dd></div>`;
  $('#detailBody').innerHTML = `
    <p style="margin-bottom:12px">${badge(r.status)}</p>
    <dl class="detail">
      ${field('Nama petugas', r.officer)}${field('Instansi / pekerjaan', r.institution)}
      ${field('Jenis tugas', r.service)}${field('Kloter', r.kloter)}
      ${field('Tanggal', dmy(r.date))}${field('Waktu', `${r.start || '-'} – ${r.end || '-'}`)}
      ${field('Uraian laporan kerja', r.activity, true)}
      ${field('Tempat', r.location)}
    </dl>
    ${r.files.length ? `<h3 style="margin:16px 0 8px">Eviden</h3><ul class="files">${r.files.map(f => fileCard(f)).join('')}</ul>` : ''}`;
  fillThumbs($('#detailBody'));
  const id = esc(r.id);
  $('#detailFoot').innerHTML =
    `<button class="btn btn-ghost" data-action="print-one" data-id="${id}">${icon('print')}Cetak</button>` +
    `<button class="btn btn-ghost" data-action="pdf-one" data-id="${id}">${icon('down')}Unduh PDF</button>` +
    (canDelete(r) ? `<button class="btn btn-danger" data-action="delete" data-id="${id}">${icon('trash')}Hapus</button>` : '') +
    (canEdit(r) ? `<button class="btn btn-primary" data-action="edit" data-id="${id}">${icon('edit')}Ubah</button>` : '');
  $('#detailModal').showModal();
  $('#detailBody').scrollTop = 0;
}
async function deleteReport(r) {
  if (!confirm(`Hapus laporan ${r.officer} tanggal ${dmy(r.date)}?`)) return;
  db.reports = db.reports.filter(x => x.id !== r.id);
  if (r.status === 'saved') logActivity('menghapus', r);
  if (!save()) return;
  await delFiles(r.files.map(f => f.id)).catch(() => {});
  $('#detailModal').close();
  render();
  toast('Laporan dihapus.');
}

/* ================= Akun petugas ================= */
let editingUser = null;
function renderUsers() {
  const list = officers();
  $('#userCount').textContent = `${list.length} akun petugas`;
  const btn = (a, i, label, id) => `<button class="icon-btn" data-action="${a}" data-id="${esc(id)}" title="${label}" aria-label="${label}">${icon(i)}</button>`;
  $('#userList').innerHTML = list.map(u => `<div class="card user-card ${u.active ? '' : 'inactive'}">
    <span class="avatar">${avatarHtml(u)}</span>
    <div><strong>${esc(u.name)}</strong><small>@${esc(u.username)}${u.active ? '' : ' · Nonaktif'}<br>${esc(u.service)} · ${esc(u.institution)}</small></div>
    ${btn('edit-user', 'edit', 'Ubah akun', u.username)}${btn('del-user', 'trash', 'Hapus akun', u.username)}
  </div>`).join('');
}
function openUser(u) {
  const f = $('#userForm');
  f.reset();
  editingUser = u?.username || null;
  $('#userTitle').textContent = u ? 'Ubah Akun Petugas' : 'Tambah Akun Petugas';
  $('#passLabel').textContent = u ? 'Kata sandi baru (kosongkan jika tetap)' : 'Kata sandi *';
  $('#userError').textContent = '';
  fillSelect(f.elements.service, opt(db.services), 'Pilih jenis tugas');
  ['name', 'username', 'email', 'institution', 'service', 'kloter'].forEach(k => f.elements[k].value = u?.[k] ?? '');
  f.elements.username.readOnly = !!u;
  f.elements.active.checked = u ? u.active : true;
  $('#userModal').showModal();
}
// Email harus unik dan nama pengguna tidak boleh mengandung @ agar login tidak ambigu
const emailTaken = (email, except) => email && db.users.some(u => u.username !== except && u.email?.toLowerCase() === email);
function submitUser(e) {
  e.preventDefault();
  if (!isAdmin()) return;
  const f = e.target;
  const v = {};
  ['name', 'username', 'email', 'institution', 'service', 'kloter', 'password'].forEach(k => v[k] = f.elements[k].value.trim());
  v.username = v.username.toLowerCase();
  v.email = v.email.toLowerCase();
  v.password = f.elements.password.value;
  const fail = m => $('#userError').textContent = m;
  if (!v.name || !v.institution || !v.service) return fail('Lengkapi nama, instansi, dan jenis tugas.');
  if (!/^[a-z0-9._-]{3,30}$/.test(v.username)) return fail('Nama pengguna 3-30 karakter: huruf, angka, titik, garis.');
  if (v.email && !f.elements.email.checkValidity()) return fail('Format email tidak valid.');
  if (emailTaken(v.email, editingUser)) return fail('Email sudah dipakai akun lain.');
  if ((!editingUser || v.password) && v.password.length < 6) return fail('Kata sandi minimal 6 karakter.');
  if (!editingUser && (db.users.some(u => u.username === v.username) || db.reports.some(r => r.owner === v.username)))
    return fail('Nama pengguna sudah dipakai.');
  if (!v.password) delete v.password;
  v.active = f.elements.active.checked;
  if (editingUser) Object.assign(db.users.find(u => u.username === editingUser), v);
  else db.users.push({ ...v, role: 'petugas', phone: '' });
  if (!save()) return;
  $('#userModal').close();
  render();
  toast('Akun disimpan.');
}

/* ================= Data master ================= */
const MASTER = { services: 'service', institutions: 'institution' };
function renderMaster() {
  Object.keys(MASTER).forEach(key => {
    $('#m-' + key).innerHTML = db[key].map((v, i) => `<li><span>${esc(v)}</span>
      <button class="icon-btn" data-action="ren-master" data-id="${key}:${i}" aria-label="Ubah ${esc(v)}">${icon('edit')}</button>
      <button class="icon-btn" data-action="del-master" data-id="${key}:${i}" aria-label="Hapus ${esc(v)}">${icon('trash')}</button></li>`).join('');
  });
  $('#policyForm').elements.editDays.value = db.editDays;
  $('#policyForm').elements.startDate.value = db.startDate || '';
}
const nameTaken = (key, v, except) => db[key].some((x, i) => i !== except && x.toLowerCase() === v.toLowerCase());
function changeMaster(action, id) {
  const [key, index] = id.split(':');
  const i = Number(index), old = db[key][i], prop = MASTER[key];
  if (action === 'del-master') {
    if (db.users.some(u => u.role === 'petugas' && u[prop] === old)) return toast('Masih dipakai akun petugas. Pindahkan dahulu.');
    if (!confirm(`Hapus "${old}"? Laporan lama tetap mencantumkannya.`)) return;
    db[key].splice(i, 1);
  } else {
    const next = prompt('Nama baru:', old)?.trim();
    if (!next || next === old) return;
    if (nameTaken(key, next, i)) return toast('Nama sudah ada.');
    db[key][i] = next;
    [...db.users, ...db.reports].forEach(x => { if (x[prop] === old) x[prop] = next; });
  }
  if (save()) renderMaster();
}

/* ================= Profil ================= */
function renderProfile() {
  const f = $('#profileForm');
  ['name', 'email', 'kloter', 'phone'].forEach(k => f.elements[k].value = user[k] || '');
  renderPhoto();
}
// Dipisah agar ganti foto tidak menimpa isian profil yang belum disimpan
function renderPhoto() {
  $('#avatar').innerHTML = $('#profileAvatar').innerHTML = avatarHtml(user);
  $('#removePhoto').hidden = !user.photo;
}
async function changePhoto(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  if (!/^image\/(png|jpeg)$/.test(file.type)) return toast('Gunakan foto JPG atau PNG.');
  try {
    const data = await compressImage(file, 320); // kecil agar hemat penyimpanan
    user.photo = data;
    if (save()) { renderPhoto(); toast('Foto profil disimpan.'); }
  } catch { toast('Foto tidak dapat dibaca.'); }
}

/* ================= Cetak & ekspor ================= */
function kop(title) {
  return `<div class="kop"><div class="logo-slot">${logoSrc ? `<img src="${logoSrc}" alt="Logo Pancacita">` : ''}</div>
    <div class="kop-text"><h1>PETUGAS HAJI DAERAH PROVINSI ACEH</h1>
    <p>Sistem Informasi Pelaporan Kegiatan Harian<br>Penugasan di Arab Saudi</p></div></div><h2>${title}</h2>`;
}
// Foto disusun dalam tabel dengan kotak seukuran: 2 kolom, atau 3 kolom bila lebih dari 4 foto
function photoTable(list) {
  if (!list.length) return '';
  const cols = list.length > 4 ? 3 : 2;
  const size = list.length <= 2 ? 'besar' : list.length <= 4 ? 'sedang' : list.length <= 9 ? 'kecil' : 'mini';
  const cell = (p, i) => p ? `<td><div class="kotak"><img src="${esc(p.data)}" alt="Foto ${i + 1}"></div><small>Foto ${i + 1}</small></td>` : '<td></td>';
  let rows = '';
  for (let i = 0; i < list.length; i += cols) rows += `<tr>${Array.from({ length: cols }, (_, k) => cell(list[i + k], i + k)).join('')}</tr>`;
  return `<table class="foto ${size}"><thead><tr><th colspan="${cols}">Dokumentasi</th></tr></thead><tbody>${rows}</tbody></table>`;
}
function signature(officer) {
  return `<div class="sign"><div>${dmy(today())}<br>Petugas PHD<div class="space"></div>(${officer ? esc(officer) : '..............................'})</div></div>`;
}
// Tampilkan pratinjau dulu; dialog cetak dibuka langsung dari ketukan tombol
let previewPdf = null;
function doPrint(html, pdf) {
  previewPdf = pdf;
  $('#printArea').innerHTML = html;
  $('#printPreview').innerHTML = html;
  $('#printModal').showModal();
  $('#printModal .modal-body').scrollTop = 0;
}
function printList() {
  const list = filtered().slice().reverse();
  if (!list.length) return toast('Tidak ada laporan untuk dicetak.');
  const names = [...new Set(list.map(r => r.officer))];
  doPrint(kop('REKAPITULASI LAPORAN KEGIATAN HARIAN') + `<table><thead><tr><th>No</th><th>Tanggal/Jam</th><th>Petugas</th><th>Layanan</th><th>Kegiatan</th><th>Eviden</th></tr></thead><tbody>` +
    list.map((r, i) => `<tr><td>${i + 1}</td><td>${dmy(r.date)}\n${esc(r.start)}–${esc(r.end)}</td><td>${esc(r.officer)}\n${esc(r.institution)}</td><td>${esc(r.service)}</td><td>${esc(r.activity)}${r.status === 'draft' ? '\n(DRAFT)' : ''}</td><td>${r.files.length}</td></tr>`).join('') +
    '</tbody></table>' + signature(names.length === 1 ? names[0] : ''), pdfList);
}
async function printOne(r) {
  const row = (k, v) => `<tr class="${String(v ?? '').length > 600 ? 'long' : ''}"><th>${k}</th><td>${esc(v) || '-'}</td></tr>`;
  const photos = await Promise.all(r.files.filter(f => f.type !== 'application/pdf')
    .map(async f => ({ data: await getFile(f.id).catch(() => null) })));
  const pdfs = r.files.filter(f => f.type === 'application/pdf').length;
  doPrint(kop('LAPORAN KEGIATAN HARIAN') + '<table class="info"><tbody>' +
    row('Nama petugas', r.officer) + row('Instansi / pekerjaan', r.institution) + row('Jenis tugas', r.service) + row('Kloter', r.kloter) +
    row('Tanggal', dmy(r.date)) + row('Jam', `${r.start} – ${r.end}`) + row('Uraian laporan kerja', r.activity) +
    row('Tempat', r.location) + (pdfs ? row('Lampiran PDF', pdfs + ' berkas') : '') +
    row('Status', STATUS[r.status]) + '</tbody></table>' +
    `<div class="closing">${photoTable(photos.filter(p => p.data))}` +
    signature(r.officer) + '</div>', () => pdfOne(r));
}
function download(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function exportCsv() {
  const list = filtered();
  if (!list.length) return toast('Tidak ada data untuk diekspor.');
  const head = ['Tanggal', 'Jam Mulai', 'Jam Selesai', 'Petugas', 'Instansi Asal', 'Jenis Layanan', 'Kegiatan', 'Tempat', 'Kloter', 'Jumlah Foto', 'Status'];
  // Awalan ' mencegah teks dibaca sebagai rumus oleh Excel
  const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const rows = list.map(r => [dmy(r.date), r.start, r.end, r.officer, r.institution, r.service, r.activity, r.location, r.kloter, r.files.length, STATUS[r.status]]);
  download(`laporan-phd-${today()}.csv`, '\uFEFF' + [head, ...rows].map(x => x.map(cell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
}

/* ================= Unduh PDF ================= */
// Berkas lokal (file://) tidak dapat dibaca skrip; untuk kasus itu logo harus diunggah di Profil
function logoData() {
  if (!logoSrc) return null;
  if (logoSrc.startsWith('data:')) return logoSrc;
  try {
    const img = $('.logo-slot img');
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    return c.toDataURL('image/png');
  } catch { return null; }
}
function newPdf(title) {
  if (!window.jspdf) { toast('Komponen PDF tidak termuat. Pastikan folder "vendor" ikut disalin.'); return null; }
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
  const logo = logoData();
  if (logo) {
    const p = doc.getImageProperties(logo);
    const k = Math.min(20 / p.width, 24 / p.height);
    doc.addImage(logo, p.fileType, 14, 10, p.width * k, p.height * k);
  } else if (logoSrc) {
    toast('PDF dibuat tanpa logo. Unggah logo di menu Profil & Data.');
  }
  doc.setFont('helvetica', 'bold').setFontSize(14).text('PETUGAS HAJI DAERAH PROVINSI ACEH', 105, 17, { align: 'center' });
  doc.setFont('helvetica', 'normal').setFontSize(10).text(['Sistem Informasi Pelaporan Kegiatan Harian', 'Penugasan di Arab Saudi'], 105, 23, { align: 'center' });
  doc.setLineWidth(0.8).line(14, 36, 196, 36);
  doc.setFont('helvetica', 'bold').setFontSize(12).text(title, 105, 44, { align: 'center' });
  return doc;
}
const PAGE_BOTTOM = 284, SIGN_HEIGHT = 36;
const PDF_TABLE = {
  startY: 49, theme: 'grid', rowPageBreak: 'avoid', showHead: 'everyPage', margin: { left: 14, right: 14, bottom: 16 },
  styles: { font: 'helvetica', fontSize: 10, textColor: 0, lineColor: 0, lineWidth: 0.2, overflow: 'linebreak' },
  headStyles: { fillColor: [0, 107, 63], textColor: 255 }
};
function pdfSignature(doc, y, officer) {
  if (y + SIGN_HEIGHT > PAGE_BOTTOM) { doc.addPage(); y = 20; }
  doc.setFont('helvetica', 'normal').setFontSize(10);
  doc.text([dmy(today()), 'Petugas PHD'], 160, y + 8, { align: 'center' });
  doc.text(`(${officer || '..............................'})`, 160, y + 32, { align: 'center' });
}
function pageNumbers(doc) {
  const total = doc.getNumberOfPages();
  if (total < 2) return;
  for (let i = 1; i <= total; i++) {
    doc.setPage(i).setFont('helvetica', 'normal').setFontSize(8).text(`Halaman ${i} dari ${total}`, 196, 290, { align: 'right' });
  }
}
// Ukuran foto mengikuti sisa ruang agar laporan muat satu halaman bila memungkinkan
function pdfPhotos(doc, y, photos) {
  if (!photos.length) return y;
  const cols = photos.length > 4 ? 3 : 2;
  const rows = Math.ceil(photos.length / cols);
  const cellW = 182 / cols, HEAD = 7, LABEL = 6;
  const ideal = photos.length <= 2 ? 70 : photos.length <= 4 ? 50 : 40;
  let cellH = Math.min(ideal, (PAGE_BOTTOM - SIGN_HEIGHT - y - HEAD) / rows);
  if (cellH < 27) cellH = ideal; // tidak muat: lanjut ke halaman berikutnya dengan ukuran wajar
  const header = () => {
    doc.setFillColor(0, 107, 63).setDrawColor(0).setLineWidth(0.2).rect(14, y, 182, HEAD, 'FD');
    doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(255).text('Dokumentasi', 105, y + 4.8, { align: 'center' });
    doc.setTextColor(0).setFont('helvetica', 'normal').setFontSize(8);
    y += HEAD;
  };
  for (let row = 0; row < rows; row++) {
    const need = cellH + (row === rows - 1 ? SIGN_HEIGHT : 0); // baris terakhir bersama tanda tangan
    if (y + need + (row ? 0 : HEAD) > PAGE_BOTTOM) { doc.addPage(); y = 15; header(); }
    else if (!row) header();
    for (let col = 0; col < cols; col++) {
      const x = 14 + col * cellW, i = row * cols + col;
      doc.rect(x, y, cellW, cellH);
      if (!photos[i]) continue;
      const p = doc.getImageProperties(photos[i]);
      const boxW = cellW - 4, boxH = cellH - LABEL - 2;
      const k = Math.min(boxW / p.width, boxH / p.height);
      doc.addImage(photos[i], 'JPEG', x + (cellW - p.width * k) / 2, y + 2 + (boxH - p.height * k) / 2, p.width * k, p.height * k);
      doc.text(`Foto ${i + 1}`, x + cellW / 2, y + cellH - 2, { align: 'center' });
    }
    y += cellH;
  }
  return y;
}
const fileSafe = s => String(s).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'petugas';
async function pdfOne(r) {
  const doc = newPdf('LAPORAN KEGIATAN HARIAN');
  if (!doc) return;
  const pdfs = r.files.filter(f => f.type === 'application/pdf').length;
  const rows = [
    ['Nama petugas', r.officer], ['Instansi / pekerjaan', r.institution], ['Jenis tugas', r.service], ['Kloter', r.kloter],
    ['Tanggal', dmy(r.date)], ['Jam', `${r.start} - ${r.end}`], ['Uraian laporan kerja', r.activity],
    ['Tempat', r.location], ...(pdfs ? [['Lampiran PDF', pdfs + ' berkas']] : []), ['Status', STATUS[r.status]]
  ].map(([k, v]) => [k, v || '-']);
  doc.autoTable({ ...PDF_TABLE, rowPageBreak: 'auto', body: rows, columnStyles: { 0: { cellWidth: 45, fontStyle: 'bold' } } });
  const photos = [];
  for (const f of r.files.filter(x => x.type !== 'application/pdf')) {
    const data = await getFile(f.id).catch(() => null);
    if (data) photos.push(data);
  }
  const y = pdfPhotos(doc, doc.lastAutoTable.finalY + 5, photos);
  pdfSignature(doc, y, r.officer);
  pageNumbers(doc);
  doc.save(`laporan-${fileSafe(r.officer)}-${dmy(r.date)}.pdf`);
}
function pdfList() {
  const list = filtered().slice().reverse();
  if (!list.length) return toast('Tidak ada laporan untuk diunduh.');
  const doc = newPdf('REKAPITULASI LAPORAN KEGIATAN HARIAN');
  if (!doc) return;
  doc.autoTable({
    ...PDF_TABLE,
    styles: { ...PDF_TABLE.styles, fontSize: 8.5 },
    head: [['No', 'Tanggal/Jam', 'Petugas', 'Layanan', 'Kegiatan', 'Eviden']],
    body: list.map((r, i) => [i + 1, `${dmy(r.date)}\n${r.start}-${r.end}`, `${r.officer}\n${r.institution}`, r.service,
      r.activity + (r.status === 'draft' ? '\n(DRAFT)' : ''), r.files.length]),
    columnStyles: { 0: { cellWidth: 9 }, 1: { cellWidth: 23 }, 2: { cellWidth: 34 }, 3: { cellWidth: 30 }, 5: { cellWidth: 14 } }
  });
  const names = [...new Set(list.map(r => r.officer))];
  pdfSignature(doc, doc.lastAutoTable.finalY, names.length === 1 ? names[0] : '');
  pageNumbers(doc);
  doc.save(`rekap-laporan-phd-${dmy(today())}.pdf`);
}

/* ================= Cadangan ================= */
async function backupData() {
  const reports = visible();
  const files = {};
  for (const f of reports.flatMap(r => r.files)) files[f.id] = await getFile(f.id).catch(() => undefined);
  download(`cadangan-phd-${user.username}-${today()}.json`, JSON.stringify({ reports, files }), 'application/json');
}
const SAFE_ID = /^[a-z0-9]{6,40}$/;
const SAFE_DATA = /^data:(image\/jpeg|application\/pdf);base64,[A-Za-z0-9+/=]+$/;
function cleanReport(r, files) {
  if (!r || !SAFE_ID.test(r.id) || !STATUS[r.status] || !toISO(dmy(String(r.date)))) return null;
  const out = {};
  ['id', 'owner', 'officer', 'kloter', 'status', ...FIELDS].forEach(k => out[k] = String(r[k] ?? ''));
  out.createdAt = Number(r.createdAt) || 0;
  out.updatedAt = Number(r.updatedAt) || 0;
  out.files = (Array.isArray(r.files) ? r.files : []).slice(0, MAX_FILES)
    .filter(f => f && SAFE_ID.test(f.id) && SAFE_DATA.test(files?.[f.id]))
    .map(f => ({ id: f.id, name: String(f.name), type: files[f.id].startsWith('data:application/pdf') ? 'application/pdf' : 'image/jpeg' }));
  return out.owner ? out : null;
}
async function restoreData(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.reports)) throw new Error('format');
    let n = 0;
    for (const raw of data.reports) {
      const r = cleanReport(raw, data.files);
      if (r) r.service = OLD_SERVICES[r.service] || r.service;
      if (!r || (isAdmin() ? r.status !== 'saved' : r.owner !== user.username)) continue;
      const i = db.reports.findIndex(x => x.id === r.id);
      if (i >= 0 && r.updatedAt <= db.reports[i].updatedAt) continue;
      // petugas tidak boleh menimpa laporan yang sudah terkunci
      if (i >= 0 && !isAdmin() && !canEdit(db.reports[i])) continue;
      for (const f of r.files) await putFile(f.id, data.files[f.id]);
      if (i < 0) db.reports.push(r); else db.reports[i] = r;
      if (isAdmin()) {
        if (r.service && !nameTaken('services', r.service)) db.services.push(r.service);
        if (r.institution && !nameTaken('institutions', r.institution)) db.institutions.push(r.institution);
      }
      n++;
    }
    if (!save()) return;
    render();
    toast(`${n} laporan diimpor atau diperbarui.`);
  } catch { toast('File cadangan tidak valid atau penyimpanan penuh.'); }
}

/* ================= Event ================= */
function handleAction(el) {
  const { action, id } = el.dataset;
  if (action === 'new-at') return openForm(null, null, id);
  if (action === 'fill-date') return openForm(null, id);
  if (action === 'new') {
    try { return openForm(); }
    catch (e) { console.error(e); return toast('Formulir gagal dibuka: ' + e.message); }
  }
  if (isAdmin()) {
    if (action === 'add-user') return openUser();
    if (action === 'edit-user') return openUser(officers().find(u => u.username === id));
    if (action === 'del-user') {
      if (!confirm(`Hapus akun @${id}? Laporannya tetap tersimpan.`)) return;
      db.users = db.users.filter(u => u.username !== id || u.role === 'admin');
      if (save()) { render(); toast('Akun dihapus.'); }
      return;
    }
    if (action === 'ren-master' || action === 'del-master') return changeMaster(action, id);
  }
  const r = findReport(id); // hanya laporan yang boleh dilihat akun ini
  if (!r) return;
  if (action === 'view') openDetail(r);
  if (action === 'print-one') printOne(r);
  if (action === 'pdf-one') pdfOne(r);
  if (action === 'edit' && canEdit(r)) { $('#detailModal').close(); openForm(r); }
  if (action === 'delete' && canDelete(r)) deleteReport(r);
}
// Format otomatis saat mengetik: DD-MM-YYYY dan HH:MM
function mask(input, sizes, sep) {
  let digits = input.value.replace(/\D/g, '');
  const parts = [];
  sizes.forEach(n => { if (digits) { parts.push(digits.slice(0, n)); digits = digits.slice(n); } });
  input.value = parts.join(sep);
}

// Cadangan untuk peramban ponsel lama yang belum mendukung <dialog>
function dialogFallback() {
  $$('dialog').forEach(d => {
    if (typeof d.showModal === 'function') return;
    d.classList.add('no-dialog');
    d.showModal = () => d.setAttribute('open', '');
    d.close = () => d.removeAttribute('open');
  });
}

function init() {
  dialogFallback();
  loadLogo();
  save();

  $('#loginForm').addEventListener('submit', login);
  $('#togglePass').addEventListener('click', () => showPassword($('#loginForm').elements.password.type === 'password'));
  $('#logout').addEventListener('click', logout);
  $$('.filter-toggle').forEach(b => b.addEventListener('click', () => {
    b.setAttribute('aria-expanded', b.nextElementSibling.classList.toggle('open'));
  }));
  $('#openMenu').addEventListener('click', () => toggleMenu(true));
  $('#closeMenu').addEventListener('click', () => toggleMenu(false));
  $('#overlay').addEventListener('click', () => toggleMenu(false));
  $('#nav').addEventListener('click', () => toggleMenu(false));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') toggleMenu(false); });
  window.addEventListener('hashchange', route);

  // harus dipasang sebelum listener filter agar nilai sudah terformat
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.matches('[data-date]') && !e.inputType?.startsWith('delete')) mask(t, [2, 2, 4], '-');
    if (t.matches('[data-time]') && !e.inputType?.startsWith('delete')) mask(t, [2, 2], ':');
  }, true);
  $$('.datebox').forEach(box => {
    const text = $('[data-date]', box), picker = $('input[type=date]', box);
    picker.addEventListener('click', () => {
      picker.value = toISO(text.value);
      try { picker.showPicker(); } catch {}
    });
    picker.addEventListener('change', () => {
      text.value = dmy(picker.value);
      text.dispatchEvent(new Event('input', { bubbles: true }));
    });
  });

  document.addEventListener('click', e => {
    const file = e.target.closest('[data-file]');
    if (file) return openFile(file.dataset.file, file.dataset.name);
    const remove = e.target.closest('[data-remove]');
    if (remove) {
      formState.files = formState.files.filter(f => f.id !== remove.dataset.remove);
      return renderFiles();
    }
    if (e.target.closest('[data-cancel]')) return cancelForm();
    const close = e.target.closest('[data-close]');
    if (close) return close.closest('dialog').close();
    const el = e.target.closest('[data-action]');
    if (el && user) handleAction(el);
  });

  $('#reportForm').addEventListener('submit', submitReport);
  $('#formReset').addEventListener('click', () => { if (confirm('Kembalikan isian formulir ke kondisi awal?')) fillForm(); });
  $('#formModal').addEventListener('cancel', e => { e.preventDefault(); cancelForm(); });
  $('#fileInput').addEventListener('change', e => addFiles(e.target));
  $('#cameraInput').addEventListener('change', e => addFiles(e.target));

  $$('[data-page="dash-admin"] .filters input').forEach(el => el.addEventListener('input', renderAdmin));
  $('#dReset').addEventListener('click', () => { $$('[data-page="dash-admin"] .filters input').forEach(i => i.value = ''); renderAdmin(); });
  $$('[data-page="laporan"] .filters :is(input,select)').forEach(el => el.addEventListener('input', renderReports));
  $('#fReset').addEventListener('click', () => {
    $$('[data-page="laporan"] .filters input').forEach(i => i.value = '');
    $$('[data-page="laporan"] .filters select').forEach(i => i.selectedIndex = 0);
    renderReports();
  });
  $('#exportCsv').addEventListener('click', exportCsv);
  $('#printList').addEventListener('click', printList);
  $('#previewPrint').addEventListener('click', () => {
    if (typeof window.print === 'function') window.print();
    else toast('Peramban ini tidak mendukung cetak. Gunakan Unduh PDF.');
  });
  $('#previewPdf').addEventListener('click', () => previewPdf?.());
  $('#pdfList').addEventListener('click', pdfList);
  $('#logoInput').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type) || file.size > 1024 * 1024) return toast('Gunakan PNG atau JPG, maksimal 1 MB.');
    db.logo = await readDataURL(file);
    if (save()) { logoSrc = db.logo; setLogo(); toast('Logo disimpan.'); }
  });
  $('#userForm').addEventListener('submit', submitUser);
  $('#photoInput').addEventListener('change', e => changePhoto(e.target));
  $('#removePhoto').addEventListener('click', () => {
    if (!confirm('Hapus foto profil?')) return;
    delete user.photo;
    if (save()) { renderPhoto(); toast('Foto profil dihapus.'); }
  });

  $$('[data-master]').forEach(form => form.addEventListener('submit', e => {
    e.preventDefault();
    if (!isAdmin()) return;
    const key = form.dataset.master, v = form.elements.v.value.trim();
    if (!v) return toast('Isi nama terlebih dahulu.');
    if (nameTaken(key, v)) return toast('Nama sudah ada.');
    db[key].push(v);
    if (save()) { form.reset(); renderMaster(); }
  }));
  $('#policyForm').addEventListener('submit', e => {
    e.preventDefault();
    if (!isAdmin()) return;
    db.editDays = Number(e.target.elements.editDays.value);
    db.startDate = e.target.elements.startDate.value;
    if (save()) toast('Kebijakan disimpan.');
  });
  $('#profileForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    const v = {};
    ['name', 'email', 'kloter', 'phone'].forEach(k => v[k] = f.elements[k].value.trim());
    v.email = v.email.toLowerCase();
    if (!v.name) return toast('Nama wajib diisi.');
    if (v.email && !f.elements.email.checkValidity()) return toast('Format email tidak valid.');
    if (emailTaken(v.email, user.username)) return toast('Email sudah dipakai akun lain.');
    Object.assign(user, v);
    if (save()) { render(); toast('Profil disimpan.'); }
  });
  $('#passForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    if (f.elements.old.value !== user.password) return toast('Kata sandi lama salah.');
    if (f.elements.new.value.length < 6) return toast('Kata sandi minimal 6 karakter.');
    user.password = f.elements.new.value;
    if (save()) { f.reset(); toast('Kata sandi diganti.'); }
  });
  $('#backup').addEventListener('click', backupData);
  $('#restore').addEventListener('change', e => {
    if (e.target.files[0]) restoreData(e.target.files[0]);
    e.target.value = '';
  });
  $('#wipe').addEventListener('click', async () => {
    if (!isAdmin() || !confirm('Hapus SEMUA laporan dan eviden di perangkat ini? Tidak dapat dibatalkan.')) return;
    db.reports = [];
    db.log = [];
    if (!save()) return;
    await fileTx('readwrite', s => { s.clear(); }).catch(() => {});
    render();
    toast('Semua laporan dihapus.');
  });
  // sinkron antar-tab
  window.addEventListener('storage', e => {
    if (e.key !== DB_KEY) return;
    db = load();
    user = db.users.find(u => u.username === session.get() && u.active) || null;
    if (user) render(); else logout();
  });

  showApp();
}
init();
