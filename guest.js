// Our Wedding - صفحة الضيوف (من غير حساب، بلينك + باسورد)
import { db, doc, getDoc, collection, writeBatch, serverTimestamp } from './firebase.js';
import {
  $, $$, esc, rid, imgData, okImg, thumb, toast, confirmBox, fmtDate, fmtShort,
  openLock, lightbox, toggleTheme, themeIcon
} from './common.js';

const $app = $('#app');
const linkId = new URLSearchParams(location.search).get('l');
const ls = {
  get(k) { try { return localStorage.getItem(`ow:${linkId}:${k}`); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(`ow:${linkId}:${k}`, v); } catch (e) {} },
  del(k) { try { localStorage.removeItem(`ow:${linkId}:${k}`); } catch (e) {} }
};
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
let link = null, proof = null, name = '';
const gk = (() => { let k = ls.get('gk'); if (!k) { k = rid(24); ls.set('gk', k); } return k; })();


function msgView(icon, title, text) {
  $app.innerHTML = `<main class="wrap"><div class="brand"><div class="logo">${icon}</div><h1 style="font-size:1.4rem">${esc(title)}</h1><p>${esc(text)}</p></div></main>`;
}

async function boot() {
  if (!linkId) return msgView('🔗', 'اللينك مش مظبوط', 'تأكد إنك نسخت اللينك كامل.');
  try {
    const s = await getDoc(doc(db, 'links', linkId));
    if (!s.exists()) return msgView('🔗', 'اللينك مش موجود', 'اتأكد من اللينك اللي وصلك.');
    link = s.data();
  } catch (e) { console.error(e); return msgView('📡', 'تعذّر التحميل', 'اتأكد من الإنترنت وجرّب تاني.'); }
  document.title = `${link.names} - دعوة فرح`;
  if (!link.active || link.adminLocked) return msgView('🔒', 'اللينك متوقف', 'صاحب الدعوة أوقف اللينك ده.');
  const saved = ls.get('pw');
  if (saved) { proof = await openLock(saved, link); if (!proof) ls.del('pw'); }
  if (!proof) return pwView();
  name = ls.get('name') || '';
  if (!name) return nameView();
  mainView();
}

function pwView() {
  $app.innerHTML = `<main class="wrap"><div class="brand"><div class="logo">💌</div><h1 style="font-size:1.5rem">دعوة فرح ${esc(link.names)}</h1><p>اكتب الباسورد اللي وصلك مع اللينك</p></div>
  <div class="card"><form id="f"><label>الباسورد<input name="pw" dir="ltr" autocomplete="off" autocapitalize="off" required placeholder="xxxx-xxxx"></label>
  <button class="btn primary block" type="submit">دخول</button><p class="msg" id="m"></p></form></div></main>`;
  $('#f').onsubmit = async e => {
    e.preventDefault();
    const pw = e.target.pw.value, btn = e.target.querySelector('button'), m = $('#m');
    btn.disabled = true; btn.textContent = 'جاري التحقق…'; m.textContent = '';
    const p = await openLock(pw, link);
    if (!p) { m.textContent = 'الباسورد غلط، جرّب تاني'; btn.disabled = false; btn.textContent = 'دخول'; return; }
    proof = p; ls.set('pw', pw);
    name = ls.get('name') || '';
    name ? mainView() : nameView();
  };
}

function nameView() {
  $app.innerHTML = `<main class="wrap"><div class="brand"><div class="logo">👋</div><h1 style="font-size:1.5rem">أهلاً بيك!</h1><p>اكتب اسمك عشان ${esc(link.names)} يعرفوا مين اللي بعت</p></div>
  <div class="card"><form id="f"><label>اسمك<input name="n" required maxlength="60" value="${esc(name)}" placeholder="مثال: محمد علي"></label>
  <button class="btn primary block" type="submit">متابعة</button></form></div></main>`;
  $('#f').onsubmit = e => { e.preventDefault(); name = e.target.n.value.trim().slice(0, 60); if (!name) return; ls.set('name', name); mainView(); };
}

function mainView() {
  const wd = link.dateTime?.toDate?.();
  const started = wd && wd <= new Date();
  $app.innerHTML = `<main class="wrap">
   <div class="row between" style="margin:0"><span class="muted">أهلاً ${esc(name)} <button class="link" id="chn">تغيير الاسم</button></span><button class="icon" id="th">${themeIcon()}</button></div>
   <div class="hero"><div style="font-size:2rem">💍</div><h1>${esc(link.names)}</h1><div class="date">${fmtDate(link.dateTime)}</div>${link.place ? `<div class="muted">📍 ${esc(link.place)}</div>` : ''}</div>
   ${link.invitationUrl ? `<div class="card"><img class="invite" id="inv" src="${esc(thumb(link.invitationUrl, 900))}" alt="دعوة الفرح" style="cursor:zoom-in"></div>` : ''}
   ${link.welcome ? `<div class="card soft"><p style="margin:0;white-space:pre-wrap">${esc(link.welcome)}</p></div>` : ''}
   ${safeUrl(link.mapUrl) ? `<a class="btn gold block" style="margin-bottom:14px" href="${esc(safeUrl(link.mapUrl))}" target="_blank" rel="noopener">📍 افتح اللوكيشن</a>` : ''}
   <div class="card"><h2>هتحضر؟</h2><div id="rs" class="muted"></div>
    <div class="choice"><button class="btn primary" data-s="yes">✅ جاي إن شاء الله</button><button class="btn ghost" data-s="no">❌ مش هقدر</button></div>
    <form id="rf" hidden style="margin-top:12px"></form><p class="msg" id="rm"></p></div>
   <div class="card" id="postcard"></div>
   <div id="sent"></div>
  </main>`;
  $('#th').onclick = () => { toggleTheme(); $('#th').textContent = themeIcon(); };
  $('#chn').onclick = nameView;
  const inv = $('#inv'); if (inv) inv.onclick = () => lightbox(link.invitationUrl);
  rsvpUI(); postUI(started); loadSent();
}

/* ---------- تأكيد الحضور ---------- */
function rsvpUI() {
  const last = JSON.parse(ls.get('rsvp') || 'null');
  $('#rs').textContent = last ? (last.status === 'yes' ? `✓ سجّلنا ردك: جاي${last.count > 1 ? ' (' + last.count + ')' : ''}. تقدر تغيّره.` : '✓ سجّلنا ردك: مش هتقدر تحضر. تقدر تغيّره.') : '';
  $$('[data-s]').forEach(b => b.onclick = () => {
    const st = b.dataset.s, f = $('#rf'); f.hidden = false;
    f.innerHTML = st === 'yes'
      ? `<label>عددكم (بما فيهم حضرتك)<input name="c" type="number" min="1" max="30" value="1" inputmode="numeric"></label><button class="btn primary block" type="submit">تأكيد الحضور</button>`
      : `<label>العذر (اختياري)<textarea name="x" maxlength="300" placeholder="مثال: مسافر للأسف، ألف مبروك 💐"></textarea></label><button class="btn primary block" type="submit">إرسال</button>`;
    f.onsubmit = async e => {
      e.preventDefault();
      const btn = f.querySelector('button'); btn.disabled = true; $('#rm').textContent = '';
      const count = st === 'yes' ? Math.max(1, Math.min(30, parseInt(f.c.value) || 1)) : 0;
      const excuse = st === 'no' ? (f.x.value || '').trim().slice(0, 300) : '';
      const text = st === 'yes' ? `${name} هيحضر${count > 1 ? ` (عددهم ${count})` : ''} ✅` : `${name} اعتذر عن الحضور${excuse ? ': ' + excuse.slice(0, 150) : ''}`;
      try {
        const b = writeBatch(db);
        b.set(doc(db, 'links', linkId, 'rsvps', rid(20)), { name, status: st, excuse, count, gk, proof, createdAt: serverTimestamp() });
        b.set(doc(collection(db, 'users', link.ownerId, 'notifications')), { type: 'rsvp', text, linkId, proof, createdAt: serverTimestamp(), read: false });
        await b.commit();
        ls.set('rsvp', JSON.stringify({ status: st, count }));
        f.hidden = true; rsvpUI(); toast('وصل ردك ✓');
      } catch (er) { console.error(er); $('#rm').textContent = 'تعذّر الإرسال، جرّب تاني. (' + (er.code || '') + ')'; btn.disabled = false; }
    };
  });
}

/* ---------- الصور والتهاني ---------- */
// لو الإرسال فشل في النص، اللي اتبعت قبل كده مش بيتكرر عند إعادة المحاولة
const sentKeys = new Set(); let msgSent = false, notified = false;

function postUI(started) {
  const c = $('#postcard');
  if (!started) { c.innerHTML = `<h2>📸 الصور والتهاني</h2><p class="muted">هتقدر ترفع صورك وتكتب تهنئتك بعد بداية الفرح (${fmtDate(link.dateTime)}). ارجع لنفس اللينك وقتها.</p>`; return; }
  if (link.uploadsClosed || link.adminUploadsLocked) { c.innerHTML = '<h2>📸 الصور والتهاني</h2><p class="muted">باب رفع الصور اتقفل، شكراً ليك ♥</p>'; return; }
  c.innerHTML = `<h2>📸 شاركنا صورك وتهنئتك</h2>
   <form id="pf"><label>اختار الصور (أي عدد)<input type="file" name="f" accept="image/*" multiple></label>
   <div class="previews" id="pv"></div>
   <label>رسالة تهنئة للعروسين<textarea name="m" maxlength="1500" placeholder="ألف مبروك! ربنا يتمم لكم على خير 💕"></textarea></label>
   <button class="btn primary block" type="submit">إرسال</button>
   <div class="bar" id="bar" hidden><i></i></div><p class="muted" id="ps"></p><p class="msg" id="pm"></p>
   <p class="warn">⚠️ بعد الإرسال مش هتقدر تعدّل أو تمسح الصور أو الرسالة، راجعهم كويس قبل ما تضغط إرسال.</p></form>`;
  const f = $('#pf');
  f.f.onchange = () => {
    const fs = [...f.f.files];
    $('#pv').innerHTML = fs.slice(0, 11).map(x => `<img src="${URL.createObjectURL(x)}" alt="">`).join('') + (fs.length > 11 ? `<div class="muted" style="align-self:center">+${fs.length - 11}</div>` : '');
  };
  f.onsubmit = async e => {
    e.preventDefault();
    const files = [...f.f.files], msg = f.m.value.trim();
    const pm = $('#pm'); pm.textContent = '';
    if (!files.length && !msg) { pm.textContent = 'اختار صور أو اكتب رسالة الأول'; return; }
    if (!await confirmBox('بعد الإرسال مش هينفع تعدّل أو تمسح. متأكد؟', 'إرسال')) return;
    const btn = f.querySelector('[type=submit]'), bar = $('#bar'), ps = $('#ps');
    btn.disabled = true; bar.hidden = false;
    try {
      const keyOf = x => `${x.name}|${x.size}|${x.lastModified}`;
      const todo = files.filter(x => !sentKeys.has(keyOf(x)));
      const CH = 6, total = files.length, sentIds = [];
      const groups = []; for (let i = 0; i < todo.length; i += CH) groups.push(todo.slice(i, i + CH));
      if (!groups.length && !msgSent) groups.push([]);
      let done = total - todo.length;
      for (let gi = 0; gi < groups.length; gi++) {
        const photos = [], b = writeBatch(db), pid = rid(20), withMsg = !msgSent;
        for (const file of groups[gi]) {
          ps.textContent = `جاري تجهيز الصور ${done + 1} من ${total}…`;
          bar.firstElementChild.style.width = Math.round((done / Math.max(total, 1)) * 100) + '%';
          const d = await imgData(file, 1600, 0.72), t = await imgData(file, 320, 0.6), id = rid(20);
          b.set(doc(db, 'links', linkId, 'photos', id), { d, gk, proof, createdAt: serverTimestamp() });
          photos.push({ id, t });
          done++;
        }
        ps.textContent = 'جاري الإرسال…';
        b.set(doc(db, 'links', linkId, 'posts', pid), { name, message: withMsg ? msg : '', photos, gk, proof, createdAt: serverTimestamp() });
        if (!notified) {
          const parts = []; if (total) parts.push(`${total} صورة`); if (msg) parts.push('رسالة تهنئة');
          b.set(doc(collection(db, 'users', link.ownerId, 'notifications')), {
            type: 'post', text: `${name} أرسل ${parts.join(' و')} 💌`, linkId, proof, createdAt: serverTimestamp(), read: false
          });
        }
        await b.commit();
        notified = true; msgSent = true; groups[gi].forEach(x => sentKeys.add(keyOf(x)));
        sentIds.push({ id: pid, preview: withMsg ? msg.slice(0, 80) : '', n: photos.length, t: Date.now() });
      }
      bar.firstElementChild.style.width = '100%';
      const old = JSON.parse(ls.get('posts') || '[]');
      ls.set('posts', JSON.stringify([...sentIds, ...old].slice(0, 60)));
      sentKeys.clear(); msgSent = false; notified = false; f.reset(); $('#pv').innerHTML = ''; bar.hidden = true; ps.textContent = '';
      toast('وصلت للعروسين، شكراً ♥'); loadSent();
    } catch (er) {
      console.error(er);
      pm.textContent = 'حصلت مشكلة أثناء الإرسال: ' + (er.message || er.code) + ' — اضغط إرسال تاني وهنكمل من مكان ما وقفنا (اللي وصل قبل كده مش هيتكرر).';
      ps.textContent = '';
    }
    btn.disabled = false;
  };
}

async function loadSent() {
  const list = JSON.parse(ls.get('posts') || '[]');
  const box = $('#sent'); if (!box) return;
  if (!list.length) { box.innerHTML = ''; return; }
  const rows = await Promise.all(list.map(async p => {
    let r = null; try { const s = await getDoc(doc(db, 'links', linkId, 'replies', p.id)); if (s.exists()) r = s.data(); } catch (e) {}
    return { ...p, r };
  }));
  box.innerHTML = `<div class="card"><h3>اللي أرسلته</h3><ul class="list">${rows.map(p => `<li><div class="muted">${fmtShort(p.t)} · ${p.n ? p.n + ' صورة' : ''}</div>${p.preview ? `<div>${esc(p.preview)}</div>` : ''}${p.r ? `<div class="rbox">💬 <b>رد العروسين:</b> ${esc(p.r.text)}</div>` : ''}</li>`).join('')}</ul></div>`;
}

// تشغيل الصفحة بعد ما كل التعريفات فوق تتحمّل
if (!String(window.APP_CONFIG?.firebase?.apiKey || 'PASTE').startsWith('PASTE')) boot();
else msgView('⚙️', 'الإعدادات ناقصة', 'صاحب الموقع لسه ما ربطش Firebase.');
