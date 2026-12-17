// Our Wedding - الموقع الأساسي (العروسين + الأدمن)
import {
  app, db, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, orderBy, limit, startAfter,
  getDocs, onSnapshot, writeBatch, serverTimestamp, Timestamp
} from './firebase.js';
import {
  getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, sendPasswordResetEmail
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  $, $$, esc, rid, genPw, makeLock, imgData, okImg, thumb, toast, modal, confirmBox, askText,
  copyText, fmtDate, fmtShort, toggleTheme, themeIcon, lightbox, mountInstall, registerSW
} from './common.js';

const $app = $('#app');
registerSW();
mountInstall($('#install'));

const cfgOk = !String(window.APP_CONFIG?.firebase?.apiKey || 'PASTE').startsWith('PASTE');
if (!cfgOk) {
  $app.innerHTML = '<div class="wrap"><div class="card"><h2>⚙️ الإعدادات ناقصة</h2><p>افتح ملف <b dir="ltr">config.js</b> والصق بيانات Firebase (الدليل بيشرح الخطوات).</p></div></div>';
}

/* ====================== الحالة ====================== */
const S = {
  user: null, prof: null, tab: 'wedding', w: null, link: null, secret: null,
  rsvps: [], notes: [], subs: [], vsubs: [], creating: false, pendingName: '',
  users: [], filter: 'all', q: '', admin: { view: 'list', uid: null }
};
const pad = n => String(n).padStart(2, '0');
const dStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const tStr = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const guestUrl = id => { const u = new URL('guest.html', location.href); u.search = '?l=' + id; u.hash = ''; return u.href; };
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
const clearV = () => { S.vsubs.forEach(u => u()); S.vsubs = []; };
const clearAll = () => { S.subs.forEach(u => u()); S.subs = []; clearV(); };

function authErr(e) {
  const m = {
    'auth/invalid-credential': 'الإيميل أو كلمة السر غلط',
    'auth/wrong-password': 'الإيميل أو كلمة السر غلط',
    'auth/user-not-found': 'الإيميل أو كلمة السر غلط',
    'auth/email-already-in-use': 'الإيميل ده مسجّل قبل كده، جرّب تسجيل الدخول',
    'auth/weak-password': 'كلمة السر ضعيفة (6 حروف على الأقل)',
    'auth/invalid-email': 'الإيميل مش مكتوب صح',
    'auth/network-request-failed': 'مفيش اتصال بالإنترنت',
    'auth/too-many-requests': 'محاولات كتير، استنى شوية وجرّب تاني',
    'auth/unauthorized-domain': 'الدومين ده مش مضاف في Firebase (Authorized domains) - راجع الدليل',
    'auth/operation-not-allowed': 'لازم تفعّل Email/Password في Firebase Authentication'
  };
  return m[e?.code] || ('حصل خطأ: ' + (e?.code || e?.message || 'غير معروف'));
}

/* ====================== التشغيل ====================== */
function main() {
  const auth = getAuth(app);
  S.auth = auth;
  onAuthStateChanged(auth, user => {
    clearAll();
    S.user = user; S.prof = null; S.creating = false;
    if (!user) { viewAuth('login'); return; }
    $app.innerHTML = '<div class="splash">جاري التحميل…</div>';
    S.subs.push(onSnapshot(doc(db, 'users', user.uid), async snap => {
      if (!snap.exists()) {
        if (!S.creating) {
          S.creating = true;
          try {
            await setDoc(doc(db, 'users', user.uid), {
              name: (S.pendingName || user.displayName || (user.email || 'حساب').split('@')[0]).slice(0, 60),
              email: user.email, role: 'couple', approved: false, createdAt: serverTimestamp()
            });
          } catch (e) { S.creating = false; fatal(e); }
        }
        return;
      }
      const prev = S.prof;
      S.prof = snap.data();
      if (!prev || prev.approved !== S.prof.approved || prev.role !== S.prof.role) route();
    }, fatal));
  });
}

function fatal(e) {
  console.error(e);
  $app.innerHTML = `<div class="wrap"><div class="card"><h2>تعذّر التحميل</h2><p class="muted" dir="ltr">${esc(e?.code || e?.message || e)}</p><p>لو الرسالة فيها <b>permission-denied</b> يبقى قواعد Firestore لسه ما اتنشرتش (راجع الدليل).</p><button class="btn primary" onclick="location.reload()">إعادة المحاولة</button> <button class="btn ghost" id="lo">خروج</button></div></div>`;
  const b = $('#lo'); if (b) b.onclick = () => signOut(S.auth);
}

function route() {
  clearV();
  if (!S.prof.approved) return viewPending();
  if (S.prof.role === 'admin') return startAdmin();
  return startCouple();
}

/* ====================== الدخول والتسجيل ====================== */
function viewAuth(mode) {
  $app.innerHTML = `<main class="wrap"><div class="brand"><div class="logo">💍</div><h1>Our Wedding</h1><p>دعوة فرحك وصور الأحباب في مكان واحد</p></div>
  <div class="card"><div class="seg"><button data-m="login" class="${mode === 'login' ? 'on' : ''}">تسجيل الدخول</button><button data-m="register" class="${mode === 'register' ? 'on' : ''}">حساب جديد</button></div>
  <form id="af">
   ${mode === 'register' ? '<label>اسمكم (العريس والعروسة)<input name="name" required maxlength="60" placeholder="مثال: أحمد ومنى"></label>' : ''}
   <label>البريد الإلكتروني<input name="email" type="email" required autocomplete="email" dir="ltr"></label>
   <label>كلمة السر<input name="pw" type="password" required minlength="6" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" dir="ltr"></label>
   <button class="btn primary block" type="submit">${mode === 'login' ? 'دخول' : 'إنشاء الحساب'}</button>
   ${mode === 'login' ? '<div class="row"><button type="button" class="link" id="forgot">نسيت كلمة السر؟</button></div>' : '<p class="muted">بعد التسجيل الحساب بيستنى موافقة الأدمن قبل ما يشتغل.</p>'}
   <p class="msg" id="msg"></p></form></div></main>`;
  $$('.seg button').forEach(b => b.onclick = () => viewAuth(b.dataset.m));
  const msg = $('#msg');
  $('#af').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target); const btn = e.target.querySelector('[type=submit]');
    btn.disabled = true; msg.textContent = '';
    try {
      const email = f.get('email').trim(), pw = f.get('pw');
      if (mode === 'login') await signInWithEmailAndPassword(S.auth, email, pw);
      else { S.pendingName = f.get('name').trim(); await createUserWithEmailAndPassword(S.auth, email, pw); }
    } catch (err) { msg.textContent = authErr(err); btn.disabled = false; }
  };
  const fg = $('#forgot');
  if (fg) fg.onclick = async () => {
    const em = $('#af [name=email]').value.trim();
    if (!em) { msg.textContent = 'اكتب الإيميل الأول'; return; }
    try { await sendPasswordResetEmail(S.auth, em); msg.className = 'msg ok'; msg.textContent = 'بعتنا لك لينك تغيير كلمة السر على الإيميل'; }
    catch (err) { msg.className = 'msg'; msg.textContent = authErr(err); }
  };
}

function viewPending() {
  $app.innerHTML = `<main class="wrap"><div class="brand"><div class="logo">⏳</div><h1>في انتظار الموافقة</h1></div>
  <div class="card"><p>أهلاً <b>${esc(S.prof.name)}</b> 💐</p><p>حسابكم اتسجّل بنجاح، وبيستنى موافقة الأدمن. أول ما يتفعّل هتلاقوا الموقع جاهز هنا من غير ما تعملوا حاجة (الصفحة بتتحدث لوحدها).</p>
  <div class="row"><button class="btn ghost" id="lo">تسجيل الخروج</button><button class="btn ghost" id="th">${themeIcon()}</button></div></div></main>`;
  $('#lo').onclick = () => signOut(S.auth);
  $('#th').onclick = () => { toggleTheme(); $('#th').textContent = themeIcon(); };
}

/* ====================== هيكل الصفحات ====================== */
function shell(title, tabs) {
  $app.innerHTML = `<div class="topbar"><div class="in"><div class="t">💍 ${esc(title)}</div>
    <button class="icon" id="th" title="الوضع">${themeIcon()}</button>
    <button class="icon" id="lo" title="خروج">⎋</button></div></div>
    <main class="wrap" id="tab"></main>
    ${tabs ? `<nav class="nav">${tabs.map(t => `<button data-t="${t.id}"><b>${t.i}</b>${t.l}<span class="badge" id="b-${t.id}" hidden></span></button>`).join('')}</nav>` : ''}`;
  $('#th').onclick = () => { toggleTheme(); $('#th').textContent = themeIcon(); };
  $('#lo').onclick = () => signOut(S.auth);
}

/* ====================== العروسين ====================== */
const COUPLE_TABS = [
  { id: 'wedding', i: '💒', l: 'الفرح' }, { id: 'rsvp', i: '🙋', l: 'الحضور' },
  { id: 'wall', i: '📸', l: 'الصور' }, { id: 'notes', i: '🔔', l: 'الإشعارات' }
];

async function startCouple() {
  const uid = S.user.uid;
  S.tab = 'wedding';
  shell('Our Wedding', COUPLE_TABS);
  $('#tab').innerHTML = '<div class="splash">جاري التحميل…</div>';
  try { await loadWedding(); } catch (e) { return fatal(e); }
  $$('.nav button').forEach(b => b.onclick = () => { S.tab = b.dataset.t; renderTab(); });
  S.vsubs.push(onSnapshot(query(collection(db, 'users', uid, 'notifications'), orderBy('createdAt', 'desc'), limit(60)), snap => {
    S.notes = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    badges();
    if (S.tab === 'notes') renderTab();
  }, () => {}));
  subRsvps();
  subLink();
  S.vsubs.push(() => { if (linkUnsub) { linkUnsub(); linkUnsub = null; } });
  renderTab();
}

async function loadWedding() {
  const uid = S.user.uid;
  const w = await getDoc(doc(db, 'weddings', uid));
  S.w = w.exists() ? w.data() : null; S.link = null; S.secret = null;
  if (S.w?.linkId) {
    const [l, s] = await Promise.all([getDoc(doc(db, 'links', S.w.linkId)), getDoc(doc(db, 'linkSecrets', S.w.linkId))]);
    S.link = l.exists() ? l.data() : null; S.secret = s.exists() ? s.data() : null;
  }
}

let rsvpUnsub = null;
function subRsvps() {
  if (rsvpUnsub) { rsvpUnsub(); rsvpUnsub = null; }
  S.rsvps = [];
  if (!S.w?.linkId) return;
  rsvpUnsub = onSnapshot(query(collection(db, 'links', S.w.linkId, 'rsvps'), orderBy('createdAt', 'desc'), limit(500)), snap => {
    const seen = new Set(); const out = [];
    snap.docs.forEach(d => { const r = d.data(); if (!seen.has(r.gk)) { seen.add(r.gk); out.push(r); } });
    S.rsvps = out;
    if (S.tab === 'rsvp') renderTab();
  }, () => {});
  S.vsubs.push(() => { if (rsvpUnsub) { rsvpUnsub(); rsvpUnsub = null; } });
}

let linkUnsub = null;
// حالة اللينك لحظية: لو الأدمن قفل أو فتح، بتتحدّث عند العروسين من غير ما يعملوا Refresh
function subLink() {
  if (linkUnsub) { linkUnsub(); linkUnsub = null; }
  if (!S.w?.linkId) return;
  linkUnsub = onSnapshot(doc(db, 'links', S.w.linkId), snap => {
    if (!snap.exists()) return;
    S.link = snap.data();
    const el = $('#linkcard');
    if (S.tab === 'wedding' && el) { el.innerHTML = linkCardHTML(); bindLink(); }
  }, () => {});
}

function badges() {
  const n = S.notes.filter(x => !x.read).length;
  const b = $('#b-notes'); if (b) { b.hidden = !n; b.textContent = n > 99 ? '99+' : n; }
}

function renderTab() {
  $$('.nav button').forEach(b => b.classList.toggle('on', b.dataset.t === S.tab));
  const el = $('#tab');
  if (S.tab === 'wedding') { el.innerHTML = weddingHTML(); bindWedding(); }
  else if (S.tab === 'rsvp') { el.innerHTML = rsvpHTML(S.rsvps); }
  else if (S.tab === 'wall') wallTab(el);
  else if (S.tab === 'notes') { el.innerHTML = notesHTML(); markRead(); }
  badges();
}

/* ---- تفاصيل الفرح ---- */
function weddingHTML() {
  const w = S.w || {}; const dt = w.dateTime?.toDate?.();
  return `<form id="wf" class="card"><h2>تفاصيل الفرح</h2>
   <label>اسم العريس والعروسة<input name="names" required maxlength="80" value="${esc(w.names)}" placeholder="مثال: أحمد ومنى"></label>
   <div class="row"><label class="grow">تاريخ الفرح<input type="date" name="date" required value="${dt ? dStr(dt) : ''}"></label>
   <label class="grow">الساعة<input type="time" name="time" required value="${dt ? tStr(dt) : ''}"></label></div>
   <label>اسم المكان<input name="place" maxlength="120" value="${esc(w.place)}" placeholder="مثال: قاعة النيل - المعادي"></label>
   <label>لينك اللوكيشن (خرائط جوجل)<input name="map" type="url" dir="ltr" maxlength="500" value="${esc(w.mapUrl)}" placeholder="https://maps.google.com/..."></label>
   <label>رسالة ترحيب للضيوف<textarea name="welcome" maxlength="600" placeholder="مثال: هنستناكم عشان نفرح سوا 💕">${esc(w.welcome)}</textarea></label>
   <label>صورة دعوة الفرح<input type="file" name="inv" accept="image/*"></label>
   <img class="invite" id="invprev" ${w.invitationUrl ? `src="${esc(thumb(w.invitationUrl, 900))}"` : 'hidden'} alt="">
   <button class="btn primary block" type="submit" style="margin-top:12px">حفظ التفاصيل</button><p class="msg" id="wmsg"></p></form>
   <div id="linkcard">${linkCardHTML()}</div>`;
}

function linkCardHTML() {
  if (!S.w?.linkId || !S.link) {
    return `<div class="card"><h2>لينك الضيوف</h2><p class="muted">احفظ تفاصيل الفرح الأول، وبعدها اضغط «إنشاء لينك». هيتولّد لينك وباسورد عشوائي تبعتهم للضيوف.</p>
    <button class="btn gold block" id="mkLink" ${S.w ? '' : 'disabled'}>✨ إنشاء لينك</button><p class="msg" id="lmsg"></p></div>`;
  }
  const l = S.link, url = guestUrl(S.w.linkId), pw = S.secret?.password || '—';
  return `<div class="card"><h2>لينك الضيوف</h2>
   <p class="muted">انسخ اللينك والباسورد وابعتهم للناس اللي عايزهم يحضروا ويشاركوا صورهم:</p>
   <div class="code" id="lurl">${esc(url)}</div>
   <p class="muted" style="margin:10px 0 4px">الباسورد:</p><div class="code pw">${esc(pw)}</div>
   <div class="row"><button class="btn primary small" id="cpAll">نسخ رسالة جاهزة</button>
   <a class="btn ghost small" id="wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(shareText())}">واتساب</a>
   <button class="btn ghost small" id="cpUrl">نسخ اللينك</button><button class="btn ghost small" id="cpPw">نسخ الباسورد</button>
   <a class="btn ghost small" href="${esc(url)}" target="_blank" rel="noopener">معاينة</a></div>
   <hr style="border:0;border-top:1px solid var(--line);margin:16px 0">
   <div class="row between"><span>حالة اللينك: ${l.adminLocked ? '<span class="pill bad">موقوف من الأدمن</span>' : l.active ? '<span class="pill ok">شغّال</span>' : '<span class="pill bad">متوقف</span>'}</span><button class="btn ghost small" id="tgActive" ${l.adminLocked ? 'disabled' : ''}>${l.active ? 'إيقاف اللينك' : 'تشغيل اللينك'}</button></div>
   <div class="row between"><span>رفع الصور والتهاني: ${l.adminUploadsLocked ? '<span class="pill bad">مقفول من الأدمن</span>' : l.uploadsClosed ? '<span class="pill bad">مقفول</span>' : '<span class="pill ok">مفتوح بعد الفرح</span>'}</span><button class="btn ghost small" id="tgUp" ${l.adminUploadsLocked ? 'disabled' : ''}>${l.uploadsClosed ? 'فتح الرفع' : 'قفل الرفع'}</button></div>
   ${l.adminLocked || l.adminUploadsLocked ? '<p class="note">الأدمن مفعّل قفل على اللينك (أو الرفع)، وده ما ينفعش تغيّره من عندك. تواصل مع الأدمن لو محتاج.</p>' : ''}
   <p class="muted">بعد الفرح بأسبوع أو اتنين اقفل الرفع: اللينك هيفضل شغال بس محدش هيقدر يرفع حاجة جديدة.</p>
   <div class="row"><button class="btn ghost small" id="chgPw">🔑 تغيير الباسورد</button></div><p class="msg" id="lmsg"></p></div>`;
}

function shareText() {
  const pw = S.secret?.password || '';
  return `أهلاً بيكم 💍\n${S.w.names} بيعزموكم على فرحهم.\nافتحوا اللينك ده وأكدوا حضوركم، وبعد الفرح شاركونا صوركم وتهانيكم:\n${guestUrl(S.w.linkId)}\nالباسورد: ${pw}`;
}

function bindWedding() {
  const f = $('#wf'); if (!f) return;
  f.inv.onchange = () => {
    const file = f.inv.files[0]; const p = $('#invprev');
    if (file) { p.src = URL.createObjectURL(file); p.hidden = false; }
  };
  f.onsubmit = async e => {
    e.preventDefault();
    const msg = $('#wmsg'), btn = f.querySelector('[type=submit]');
    msg.className = 'msg'; msg.textContent = '';
    const fd = new FormData(f); const uid = S.user.uid;
    const file = f.inv.files[0];
    if (!file && !S.w?.invitationUrl) { msg.textContent = 'ارفع صورة دعوة الفرح الأول'; return; }
    const dt = new Date(`${fd.get('date')}T${fd.get('time')}`);
    if (isNaN(dt)) { msg.textContent = 'التاريخ أو الساعة مش صح'; return; }
    const map = (fd.get('map') || '').trim();
    if (map && !safeUrl(map)) { msg.textContent = 'لينك اللوكيشن لازم يبدأ بـ https://'; return; }
    btn.disabled = true; btn.textContent = 'جاري الحفظ…';
    try {
      let invitationUrl = S.w?.invitationUrl || '';
      if (file) { btn.textContent = 'جاري رفع الدعوة…'; invitationUrl = await imgData(file, 1280, 0.75); }
      const pub = {
        names: fd.get('names').trim(), dateTime: Timestamp.fromDate(dt), place: (fd.get('place') || '').trim(),
        mapUrl: map, welcome: (fd.get('welcome') || '').trim(), invitationUrl
      };
      const b = writeBatch(db);
      b.set(doc(db, 'weddings', uid), { ...pub, ownerId: uid, updatedAt: serverTimestamp() }, { merge: true });
      if (S.w?.linkId) b.update(doc(db, 'links', S.w.linkId), pub);
      await b.commit();
      await loadWedding();
      toast('تم الحفظ ✓');
      renderTab();
    } catch (err) {
      console.error(err);
      msg.textContent = 'تعذّر الحفظ: ' + (err.message || err.code);
      btn.disabled = false; btn.textContent = 'حفظ التفاصيل';
    }
  };
  bindLink();
}

function bindLink() {
  const mk = $('#mkLink');
  if (mk) mk.onclick = async () => {
    mk.disabled = true; mk.textContent = 'جاري الإنشاء…';
    try { await createLink(); toast('تم إنشاء اللينك ✓'); renderTab(); }
    catch (e) { console.error(e); $('#lmsg').textContent = 'تعذّر الإنشاء: ' + (e.code || e.message); mk.disabled = false; mk.textContent = '✨ إنشاء لينك'; }
  };
  if (!S.link) return;
  $('#cpAll').onclick = () => copyText(shareText());
  $('#cpUrl').onclick = () => copyText(guestUrl(S.w.linkId));
  $('#cpPw').onclick = () => copyText(S.secret?.password || '');
  $('#tgActive').onclick = async () => {
    if (S.link.adminLocked) return;
    const on = !S.link.active;
    if (!on && !await confirmBox('إيقاف اللينك هيمنع أي حد من الدخول (تأكيد حضور أو رفع). تكمل؟', 'إيقاف', true)) return;
    await updateDoc(doc(db, 'links', S.w.linkId), { active: on }); S.link.active = on; renderTab();
  };
  $('#tgUp').onclick = async () => {
    if (S.link.adminUploadsLocked) return;
    const closed = !S.link.uploadsClosed;
    if (closed && !await confirmBox('بعد قفل الرفع محدش هيقدر يبعت صور أو رسائل جديدة. اللي اتبعت قبل كده هيفضل موجود. تكمل؟', 'قفل الرفع', true)) return;
    await updateDoc(doc(db, 'links', S.w.linkId), { uploadsClosed: closed }); S.link.uploadsClosed = closed; renderTab();
  };
  $('#chgPw').onclick = changePw;
}

async function createLink() {
  const uid = S.user.uid, w = S.w, id = rid(24), pw = genPw(), lock = await makeLock(pw);
  const b = writeBatch(db);
  b.set(doc(db, 'links', id), {
    ownerId: uid, names: w.names, dateTime: w.dateTime, place: w.place || '', mapUrl: w.mapUrl || '',
    welcome: w.welcome || '', invitationUrl: w.invitationUrl, salt: lock.salt, check: lock.check,
    active: true, uploadsClosed: false, createdAt: serverTimestamp()
  });
  b.set(doc(db, 'linkSecrets', id), { ownerId: uid, password: pw, proof: lock.proof });
  b.update(doc(db, 'weddings', uid), { linkId: id });
  await b.commit();
  await loadWedding(); subRsvps(); subLink();
}

function changePw() {
  const m = modal(`<h3>تغيير الباسورد</h3><p class="muted">الباسورد القديم هيبطل يشتغل مع الضيوف. الصور والرسائل اللي اتبعتت قبل كده مش هتتأثر.</p>
   <label>باسورد جديد (6 حروف/أرقام على الأقل)<input id="npw" dir="ltr" maxlength="40" autocomplete="off"></label>
   <div class="row"><button class="btn ghost small" id="gen">🎲 توليد عشوائي</button></div>
   <div class="row"><button class="btn primary" id="ok">حفظ</button><button class="btn ghost" id="no">إلغاء</button></div><p class="msg" id="pm"></p>`);
  $('#gen', m).onclick = () => { $('#npw', m).value = genPw(); };
  $('#no', m).onclick = () => m.close();
  $('#ok', m).onclick = async () => {
    const pw = $('#npw', m).value.trim();
    if (pw.replace(/[\s-]/g, '').length < 6) { $('#pm', m).textContent = 'الباسورد قصير'; return; }
    try {
      const lock = await makeLock(pw), id = S.w.linkId, b = writeBatch(db);
      b.update(doc(db, 'links', id), { salt: lock.salt, check: lock.check });
      b.update(doc(db, 'linkSecrets', id), { password: pw, proof: lock.proof });
      await b.commit(); await loadWedding(); m.close(); toast('تم تغيير الباسورد ✓'); renderTab();
    } catch (e) { $('#pm', m).textContent = 'تعذّر التغيير: ' + (e.code || e.message); }
  };
}

/* ---- الحضور ---- */
function rsvpHTML(list) {
  if (!S.w?.linkId) return '<div class="card"><p class="muted">أنشئ لينك الضيوف الأول من تبويب «الفرح».</p></div>';
  const yes = list.filter(r => r.status === 'yes'), no = list.filter(r => r.status === 'no');
  const people = yes.reduce((a, r) => a + (r.count || 1), 0);
  const row = r => `<li><b>${esc(r.name)}</b> ${r.status === 'yes' ? `<span class="pill ok">جاي${r.count > 1 ? ' (' + r.count + ')' : ''}</span>` : '<span class="pill bad">مش جاي</span>'}${r.excuse ? `<div class="muted">${esc(r.excuse)}</div>` : ''}<div class="muted">${fmtShort(r.createdAt)}</div></li>`;
  return `<div class="stats"><div class="stat"><b>${people}</b><span>عدد الحاضرين</span></div><div class="stat"><b>${yes.length}</b><span>ردوا بـ جاي</span></div><div class="stat"><b>${no.length}</b><span>اعتذروا</span></div></div>
  <div class="card">${list.length ? `<ul class="list">${list.map(row).join('')}</ul>` : '<p class="muted">لسه محدش أكّد حضوره.</p>'}</div>`;
}

/* ---- الإشعارات ---- */
function notesHTML() {
  if (!S.notes.length) return '<div class="card"><p class="muted">مفيش إشعارات لسه 🔔</p></div>';
  const ic = { rsvp: '🙋', post: '📸', admin: '📢' };
  return `<div class="card"><ul class="list">${S.notes.map(n => `<li><div class="note ${n.read ? '' : 'unread'}">${ic[n.type] || '🔔'} ${n.type === 'admin' ? '<b>رسالة من الأدمن:</b> ' : ''}${esc(n.text)}<div class="muted">${fmtShort(n.createdAt)}</div></div></li>`).join('')}</ul></div>`;
}
async function markRead() {
  const un = S.notes.filter(n => !n.read && n.id);
  if (!un.length) return;
  const b = writeBatch(db);
  un.slice(0, 400).forEach(n => b.update(doc(db, 'users', S.user.uid, 'notifications', n.id), { read: true }));
  try { await b.commit(); } catch (e) {}
}

/* ---- حائط الصور ---- */
function wallTab(el) {
  if (!S.w?.linkId) { el.innerHTML = '<div class="card"><p class="muted">أنشئ لينك الضيوف الأول من تبويب «الفرح».</p></div>'; return; }
  const open = S.w.dateTime?.toDate?.() <= new Date();
  el.innerHTML = `<div class="row between" style="margin:0 0 12px"><h2 style="margin:0">حائط الصور والتهاني</h2><button class="btn gold small" id="dlAll">⬇ تحميل كل الصور</button></div>
   ${open ? '' : '<div class="note" style="margin-bottom:12px">الضيوف هيقدروا يرفعوا صورهم بعد ميعاد الفرح. الصور هتظهر هنا.</div>'}<div id="wallbox"></div>`;
  $('#dlAll').onclick = () => downloadAll(S.w.linkId);
  mountWall($('#wallbox'), S.w.linkId, { canReply: true, replyFrom: S.w.names });
}

async function mountWall(el, linkId, opt) {
  el.innerHTML = '<div class="splash">جاري التحميل…</div>';
  const replies = {}; let last = null, done = false;
  try { (await getDocs(collection(db, 'links', linkId, 'replies'))).forEach(d => replies[d.id] = d.data()); } catch (e) {}
  el.innerHTML = '<div class="posts"></div><div class="row"><button class="btn ghost block" id="more" hidden>عرض المزيد</button></div>';
  const box = $('.posts', el), more = $('#more', el);
  const card = (id, p) => {
    const r = replies[id];
    const photos = (p.photos || []).filter(ph => okImg(ph.t)).map(ph => `<img src="${esc(ph.t)}" data-pid="${esc(ph.id)}" alt="">`).join('');
    return `<article class="post" data-id="${id}" data-ph="${esc((p.photos || []).map(x => x.id).join(','))}"><header><strong>${esc(p.name)}</strong><time>${fmtShort(p.createdAt)}</time></header>
      ${p.message ? `<p class="msgtxt">${esc(p.message)}</p>` : ''}${photos ? `<div class="grid">${photos}</div>` : ''}
      ${r ? `<div class="rbox"><small class="muted">الرد:</small> ${esc(r.text)}</div>` : ''}
      ${opt.canReply ? `<form class="rform"><input placeholder="${r ? 'عدّل ردك…' : 'اكتب ردك على ' + esc(p.name) + '…'}" maxlength="1000" required><button class="btn primary small">${r ? 'تحديث' : 'رد'}</button></form>` : ''}
      ${opt.canDelete ? '<div class="row"><button class="btn danger small del">حذف من الموقع</button></div>' : ''}</article>`;
  };
  async function load() {
    more.disabled = true;
    try {
      const snap = await getDocs(query(collection(db, 'links', linkId, 'posts'), orderBy('createdAt', 'desc'), ...(last ? [startAfter(last)] : []), limit(20)));
      snap.docs.forEach(d => box.insertAdjacentHTML('beforeend', card(d.id, d.data())));
      if (snap.docs.length) last = snap.docs[snap.docs.length - 1];
      done = snap.size < 20;
      if (!box.children.length) box.innerHTML = '<div class="card"><p class="muted">لسه مفيش صور أو تهاني 📭</p></div>';
    } catch (e) { toast('تعذّر تحميل الصور', 'err'); }
    more.hidden = done; more.disabled = false;
  }
  more.onclick = load;
  el.onclick = async e => {
    const img = e.target.closest('img[data-pid]');
    if (img) {
      toast('جاري تحميل الصورة…');
      try { const d = await getDoc(doc(db, 'links', linkId, 'photos', img.dataset.pid)); if (d.exists() && okImg(d.data().d)) return lightbox(d.data().d); } catch (er) {}
      return toast('تعذّر تحميل الصورة', 'err');
    }
    const del = e.target.closest('.del');
    if (del) {
      const art = del.closest('.post');
      if (!await confirmBox('هيتمسح البوست ده بصوره ورسالته نهائياً. تكمل؟', 'حذف', true)) return;
      try {
        const b = writeBatch(db);
        (art.dataset.ph || '').split(',').filter(Boolean).forEach(pid => b.delete(doc(db, 'links', linkId, 'photos', pid)));
        b.delete(doc(db, 'links', linkId, 'posts', art.dataset.id));
        await b.commit(); art.remove(); toast('تم الحذف');
      } catch (er) { toast('تعذّر الحذف', 'err'); }
    }
  };
  el.onsubmit = async e => {
    const f = e.target.closest('.rform'); if (!f) return;
    e.preventDefault();
    const art = f.closest('.post'), id = art.dataset.id, text = f.querySelector('input').value.trim();
    if (!text) return;
    try {
      await setDoc(doc(db, 'links', linkId, 'replies', id), { text, from: opt.replyFrom || '', createdAt: serverTimestamp() });
      replies[id] = { text }; toast('تم إرسال الرد ✓');
      const old = art.querySelector('.rbox'); if (old) old.remove();
      f.insertAdjacentHTML('beforebegin', `<div class="rbox"><small class="muted">الرد:</small> ${esc(text)}</div>`);
      f.querySelector('input').value = '';
    } catch (er) { toast('تعذّر إرسال الرد', 'err'); }
  };
  load();
}

async function downloadAll(linkId) {
  toast('بجهّز قائمة الصور…');
  const items = []; let last = null;
  try {
    for (;;) {
      const snap = await getDocs(query(collection(db, 'links', linkId, 'posts'), orderBy('createdAt', 'desc'), ...(last ? [startAfter(last)] : []), limit(100)));
      snap.docs.forEach(d => { const p = d.data(); (p.photos || []).forEach(ph => items.push({ name: p.name, id: ph.id })); });
      if (snap.size < 100) break; last = snap.docs[snap.docs.length - 1];
    }
  } catch (e) { return toast('تعذّر تحميل القائمة', 'err'); }
  if (!items.length) return toast('مفيش صور لسه');
  if (!await confirmBox(`هيتم تحميل ${items.length} صورة على جهازك. المتصفح ممكن يسألك تسمح بتحميلات متعددة، وافق. نكمل؟`, 'تحميل')) return;
  let n = 0;
  for (const it of items) {
    try {
      const ph = await getDoc(doc(db, 'links', linkId, 'photos', it.id)); if (!ph.exists() || !okImg(ph.data().d)) continue;
      const b = await (await fetch(ph.data().d)).blob();
      const a = document.createElement('a'); a.href = URL.createObjectURL(b);
      a.download = `${String(it.name).replace(/[^\p{L}\p{N} _.-]/gu, '') || 'ضيف'}-${++n}.jpg`;
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) { /* نكمل */ }
    if (n % 10 === 0) toast(`تم ${n} من ${items.length}`);
    await sleep(350);
  }
  toast('خلص التحميل ✓');
}

/* ====================== الأدمن ====================== */
async function startAdmin() {
  S.admin = { view: 'list', uid: null };
  shell('Our Wedding - الأدمن', null);
  $('#tab').innerHTML = '<div class="splash">جاري التحميل…</div>';
  await loadUsers();
  renderAdmin();
}

async function loadUsers() {
  try {
    const snap = await getDocs(query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(300)));
    S.users = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch (e) { fatal(e); }
}

function renderAdmin() {
  if (S.admin.view === 'user') return adminUser(S.admin.uid);
  const pending = S.users.filter(u => !u.approved).length;
  const q = S.q.trim().toLowerCase();
  const list = S.users.filter(u => (S.filter === 'all' || (S.filter === 'pending' ? !u.approved : u.approved))
    && (!q || (u.name + ' ' + u.email).toLowerCase().includes(q)));
  $('#tab').innerHTML = `<div class="stats"><div class="stat"><b>${S.users.length}</b><span>كل الحسابات</span></div><div class="stat"><b>${pending}</b><span>في الانتظار</span></div><div class="stat"><b>${S.users.length - pending}</b><span>مفعّلة</span></div></div>
   <div class="chips">${[['all', 'الكل'], ['pending', 'في الانتظار'], ['ok', 'المفعّلة']].map(([k, l]) => `<button data-f="${k}" class="${S.filter === k ? 'on' : ''}">${l}</button>`).join('')}<button id="bc">📢 رسالة للكل</button><button id="rf">↻ تحديث</button></div>
   <input class="search" id="sq" placeholder="ابحث بالاسم أو الإيميل" value="${esc(S.q)}">
   <div class="card">${list.length ? `<ul class="list">${list.map(u => `<li><div class="row between"><div><b>${esc(u.name)}</b> ${u.role === 'admin' ? '<span class="pill warn">أدمن</span>' : ''} ${u.approved ? '<span class="pill ok">مفعّل</span>' : '<span class="pill warn">في الانتظار</span>'}<div class="muted" dir="ltr" style="text-align:right">${esc(u.email)}</div><div class="muted">${fmtShort(u.createdAt)}</div></div>
   <div class="row">${u.id !== S.user.uid ? `<button class="btn ${u.approved ? 'ghost' : 'primary'} small" data-ap="${u.id}">${u.approved ? 'إيقاف' : 'موافقة'}</button>` : ''}<button class="btn ghost small" data-open="${u.id}">فتح</button></div></div></li>`).join('')}</ul>` : '<p class="muted">مفيش نتائج.</p>'}</div>`;
  $$('[data-f]').forEach(b => b.onclick = () => { S.filter = b.dataset.f; renderAdmin(); });
  $('#sq').oninput = e => { S.q = e.target.value; const p = e.target.selectionStart; renderAdmin(); const n = $('#sq'); n.focus(); n.setSelectionRange(p, p); };
  $('#rf').onclick = async () => { await loadUsers(); renderAdmin(); toast('تم التحديث'); };
  $('#bc').onclick = broadcast;
  $$('[data-open]').forEach(b => b.onclick = () => { S.admin = { view: 'user', uid: b.dataset.open }; renderAdmin(); });
  $$('[data-ap]').forEach(b => b.onclick = async () => {
    const u = S.users.find(x => x.id === b.dataset.ap), on = !u.approved;
    if (!on && !await confirmBox(`إيقاف حساب «${u.name}»؟ مش هيقدر يدخل ولا يعدّل.`, 'إيقاف', true)) return;
    try { await updateDoc(doc(db, 'users', u.id), { approved: on }); u.approved = on; renderAdmin(); toast(on ? 'تمت الموافقة ✓' : 'تم الإيقاف'); }
    catch (e) { toast('تعذّر التنفيذ', 'err'); }
  });
}

async function sendNote(uid, text) {
  await setDoc(doc(collection(db, 'users', uid, 'notifications')), { type: 'admin', text, from: 'الأدمن', createdAt: serverTimestamp(), read: false });
}

async function broadcast() {
  const text = await askText('رسالة لكل الحسابات المفعّلة', '', 'اكتب الرسالة…', true);
  if (!text) return;
  const targets = S.users.filter(u => u.approved && u.role !== 'admin');
  try {
    for (let i = 0; i < targets.length; i += 400) {
      const b = writeBatch(db);
      targets.slice(i, i + 400).forEach(u => b.set(doc(collection(db, 'users', u.id, 'notifications')), { type: 'admin', text, from: 'الأدمن', createdAt: serverTimestamp(), read: false }));
      await b.commit();
    }
    toast(`اتبعتت لـ ${targets.length} حساب ✓`);
  } catch (e) { toast('تعذّر الإرسال', 'err'); }
}

// مسح كل الوثائق في collection على دفعات
async function wipeCollection(colRef) {
  for (;;) {
    const snap = await getDocs(query(colRef, limit(300)));
    if (snap.empty) break;
    const b = writeBatch(db);
    snap.docs.forEach(d => b.delete(d.ref));
    await b.commit();
    if (snap.size < 300) break;
  }
}

// حذف حساب كامل: الفرح واللينك والصور والردود والإشعارات والحساب نفسه
async function deleteAccount(uid) {
  const ws = await getDoc(doc(db, 'weddings', uid));
  const linkId = ws.exists() ? ws.data().linkId : null;
  if (linkId) {
    for (const c of ['rsvps', 'posts', 'photos', 'replies']) await wipeCollection(collection(db, 'links', linkId, c));
    const b = writeBatch(db);
    b.delete(doc(db, 'links', linkId)); b.delete(doc(db, 'linkSecrets', linkId));
    await b.commit();
  }
  await wipeCollection(collection(db, 'users', uid, 'notifications'));
  const b2 = writeBatch(db);
  b2.delete(doc(db, 'weddings', uid)); b2.delete(doc(db, 'users', uid));
  await b2.commit();
}

async function adminUser(uid) {
  const u = S.users.find(x => x.id === uid);
  const el = $('#tab');
  el.innerHTML = `<button class="btn ghost small" id="back">← رجوع</button><div class="splash">جاري التحميل…</div>`;
  $('#back').onclick = () => { S.admin = { view: 'list', uid: null }; renderAdmin(); };
  let w = null, link = null, sec = null, rs = [];
  try {
    const ws = await getDoc(doc(db, 'weddings', uid)); w = ws.exists() ? ws.data() : null;
    if (w?.linkId) {
      const [l, s, r] = await Promise.all([getDoc(doc(db, 'links', w.linkId)), getDoc(doc(db, 'linkSecrets', w.linkId)),
        getDocs(query(collection(db, 'links', w.linkId, 'rsvps'), orderBy('createdAt', 'desc'), limit(500)))]);
      link = l.exists() ? l.data() : null; sec = s.exists() ? s.data() : null;
      const seen = new Set(); r.docs.forEach(d => { const x = d.data(); if (!seen.has(x.gk)) { seen.add(x.gk); rs.push(x); } });
    }
  } catch (e) { toast('تعذّر تحميل بعض البيانات', 'err'); }
  const url = w?.linkId ? guestUrl(w.linkId) : '';
  el.innerHTML = `<button class="btn ghost small" id="back">← رجوع</button>
   <div class="card" style="margin-top:12px"><h2>${esc(u?.name)} ${u?.approved ? '<span class="pill ok">مفعّل</span>' : '<span class="pill warn">في الانتظار</span>'}</h2>
    <p class="muted" dir="ltr" style="text-align:right">${esc(u?.email)}</p>
    <div class="row">${u && u.id !== S.user.uid ? `<button class="btn ${u.approved ? 'ghost' : 'primary'} small" id="ap">${u.approved ? 'إيقاف الحساب' : 'موافقة'}</button>` : ''}<button class="btn gold small" id="msgb">✉️ إرسال رسالة</button>${u && u.id !== S.user.uid && u.role !== 'admin' ? '<button class="btn danger small" id="delAcc">🗑 حذف الحساب</button>' : ''}</div></div>
   ${w ? `<div class="card"><h3>تفاصيل الفرح</h3><dl class="kv"><dt>الأسماء</dt><dd>${esc(w.names)}</dd><dt>الموعد</dt><dd>${fmtDate(w.dateTime)}</dd><dt>المكان</dt><dd>${esc(w.place)}</dd>${w.mapUrl ? `<dt>اللوكيشن</dt><dd><a href="${esc(safeUrl(w.mapUrl))}" target="_blank" rel="noopener">فتح الخريطة</a></dd>` : ''}<dt>الترحيب</dt><dd>${esc(w.welcome)}</dd></dl>
     ${w.invitationUrl ? `<img class="invite" style="margin-top:12px;cursor:zoom-in" id="inv" src="${esc(thumb(w.invitationUrl, 900))}" alt="">` : ''}</div>` : '<div class="card"><p class="muted">لسه ما أدخلش تفاصيل فرح.</p></div>'}
   ${link ? `<div class="card"><h3>اللينك</h3><div class="code">${esc(url)}</div><p class="muted" style="margin:10px 0 4px">الباسورد:</p><div class="code">${esc(sec?.password || '—')}</div>
     <p>الحالة: ${link.adminLocked ? '<span class="pill bad">موقوف من الأدمن</span>' : link.active ? '<span class="pill ok">شغّال</span>' : '<span class="pill bad">متوقف (من العروسين)</span>'} · الرفع: ${link.adminUploadsLocked ? '<span class="pill bad">مقفول من الأدمن</span>' : link.uploadsClosed ? '<span class="pill bad">مقفول (من العروسين)</span>' : '<span class="pill ok">مفتوح</span>'}</p>
     <div class="row"><button class="btn ${link.adminLocked ? 'primary' : 'danger'} small" id="admLock">${link.adminLocked ? '🔓 إلغاء إيقاف الأدمن للينك' : '🔒 إيقاف اللينك (أدمن)'}</button><button class="btn ${link.adminUploadsLocked ? 'primary' : 'danger'} small" id="admUp">${link.adminUploadsLocked ? '🔓 فتح الرفع (أدمن)' : '🔒 قفل الرفع (أدمن)'}</button></div>
     <div class="row"><a class="btn ghost small" href="${esc(url)}" target="_blank" rel="noopener">فتح صفحة الضيوف</a><button class="btn ghost small" id="cpl">نسخ اللينك</button></div></div>
     <div class="card"><h3>الحضور</h3>${rsvpMini(rs)}</div>
     <h3>الصور والتهاني</h3><div id="wallbox"></div>` : ''}`;
  $('#back').onclick = () => { S.admin = { view: 'list', uid: null }; renderAdmin(); };
  const ap = $('#ap'); if (ap) ap.onclick = async () => {
    const on = !u.approved;
    if (!on && !await confirmBox('إيقاف الحساب؟', 'إيقاف', true)) return;
    try { await updateDoc(doc(db, 'users', uid), { approved: on }); u.approved = on; toast('تم'); adminUser(uid); } catch (e) { toast('تعذّر', 'err'); }
  };
  $('#msgb').onclick = async () => {
    const t = await askText(`رسالة إلى ${u?.name}`, '', 'اكتب الرسالة…', true);
    if (!t) return;
    try { await sendNote(uid, t); toast('تم الإرسال ✓'); } catch (e) { toast('تعذّر الإرسال', 'err'); }
  };
  const delAcc = $('#delAcc');
  if (delAcc) delAcc.onclick = async () => {
    if (!await confirmBox(`هيتمسح حساب «${u.name}» نهائياً: بيانات الفرح واللينك وكل الصور والتهاني والردود والإشعارات. ومش هينفع يتسترجع. تكمل؟`, 'متابعة', true)) return;
    const typed = await askText('للتأكيد اكتب اسم الحساب بالظبط', '', u.name);
    if (typed !== u.name) { if (typed !== null) toast('الاسم مش مطابق، اتلغى الحذف', 'err'); return; }
    delAcc.disabled = true; toast('جاري الحذف… استنى لحظات');
    try {
      await deleteAccount(uid);
      S.users = S.users.filter(x => x.id !== uid);
      S.admin = { view: 'list', uid: null }; renderAdmin();
      modal('<h3>تم حذف الحساب ✓</h3><p>اتمسحت كل بيانات الحساب من الموقع.</p><p class="muted">ملحوظة: بيانات الدخول (الإيميل وكلمة السر) بتفضل في Firebase Authentication، وفرصة صاحب الحساب إنه يسجّل دخول تاني بيظهر كحساب جديد في الانتظار. لو عايز تمسحها نهائياً: Firebase Console ← Authentication ← Users ← ⋮ ← Delete account.</p><button class="btn primary" onclick="this.closest(\'.overlay\').remove()">تمام</button>');
    } catch (e) { console.error(e); toast('تعذّر الحذف: ' + (e.code || e.message), 'err'); delAcc.disabled = false; }
  };
  const inv = $('#inv'); if (inv) inv.onclick = () => lightbox(w.invitationUrl);
  const cpl = $('#cpl'); if (cpl) cpl.onclick = () => copyText(url);
  const adminToggle = (btnId, field, askOn, askOff, noteOn, noteOff) => {
    const b = $(btnId); if (!b) return;
    b.onclick = async () => {
      const on = !link[field];
      if (!await confirmBox(on ? askOn : askOff, on ? 'تأكيد' : 'إلغاء القفل', on)) return;
      try {
        await updateDoc(doc(db, 'links', w.linkId), { [field]: on });
        try { await sendNote(uid, on ? noteOn : noteOff); } catch (e) {}
        toast('تم ✓'); adminUser(uid);
      } catch (e) { toast('تعذّر التنفيذ', 'err'); }
    };
  };
  adminToggle('#admLock', 'adminLocked', 'إيقاف اللينك: محدش هيقدر يدخله، والعروسين ما يقدروش يشغّلوه تاني. تكمل؟', 'إلغاء إيقاف الأدمن للينك؟', 'الأدمن أوقف لينك الضيوف الخاص بكم.', 'الأدمن أعاد تشغيل لينك الضيوف.');
  adminToggle('#admUp', 'adminUploadsLocked', 'قفل الرفع: محدش هيقدر يبعت صور أو رسائل جديدة، والعروسين ما يقدروش يفتحوه تاني. تكمل؟', 'فتح الرفع تاني؟', 'الأدمن قفل رفع الصور والتهاني على لينك الضيوف.', 'الأدمن فتح رفع الصور والتهاني تاني.');
  if (link) mountWall($('#wallbox'), w.linkId, { canReply: false, canDelete: true });
}

function rsvpMini(list) {
  if (!list.length) return '<p class="muted">لا توجد ردود.</p>';
  const yes = list.filter(r => r.status === 'yes');
  return `<p>جاي: <b>${yes.reduce((a, r) => a + (r.count || 1), 0)}</b> شخص (${yes.length} رد) · مش جاي: <b>${list.length - yes.length}</b></p><ul class="list">${list.map(r => `<li><b>${esc(r.name)}</b> ${r.status === 'yes' ? '<span class="pill ok">جاي</span>' : '<span class="pill bad">مش جاي</span>'}${r.excuse ? `<div class="muted">${esc(r.excuse)}</div>` : ''}</li>`).join('')}</ul>`;
}

// تشغيل الموقع بعد ما كل التعريفات فوق تتحمّل
if (cfgOk) main();
