// أدوات مشتركة بين الموقع الأساسي وصفحة الضيوف
const cfg = () => window.APP_CONFIG;

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const ALPHA = 'abcdefghijklmnopqrstuvwxyz0123456789';
const PW_ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789'; // من غير الحروف المتشابهة
function randFrom(alpha, n) {
  const a = new Uint32Array(n);
  crypto.getRandomValues(a);
  return [...a].map(x => alpha[x % alpha.length]).join('');
}
export const rid = (n = 20) => randFrom(ALPHA, n);
export const genPw = () => { const p = randFrom(PW_ALPHA, 8); return p.slice(0, 4) + '-' + p.slice(4); };

/* ---------- حماية الباسورد (من غير سيرفر) ----------
   الباسورد بيتحوّل بـ PBKDF2 لـ 512 bit:
   - أول 256 bit = مفتاح AES يفك "check" الموجود في اللينك (للتأكد إن الباسورد صح)
   - آخر 256 bit = "proof" بتتبعت مع أي كتابة، وقواعد Firestore بتقارنها بالمحفوظ في linkSecrets */
const enc = new TextEncoder();
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
export const normPw = p => String(p).toLowerCase().replace(/[\s-]/g, '');

async function derive(pw, saltB64) {
  const k = await crypto.subtle.importKey('raw', enc.encode(normPw(pw)), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: unb64(saltB64), iterations: 150000, hash: 'SHA-256' }, k, 512));
}

export async function makeLock(pw) {
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  const bits = await derive(pw, salt);
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode('ok'));
  return { salt, check: b64(iv) + '.' + b64(ct), proof: hex(bits.slice(32)) };
}

export async function openLock(pw, link) {
  try {
    const bits = await derive(pw, link.salt);
    const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['decrypt']);
    const [iv, ct] = link.check.split('.');
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, unb64(ct));
    if (new TextDecoder().decode(pt) === 'ok') return hex(bits.slice(32));
  } catch (e) { /* باسورد غلط */ }
  return null;
}

/* ---------- الصور ---------- */
function loadImg(file) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(file);
    const i = new Image();
    i.onload = () => { URL.revokeObjectURL(u); res(i); };
    i.onerror = () => { URL.revokeObjectURL(u); rej(new Error('img')); };
    i.src = u;
  });
}

// بيصغّر الصورة (أقصى 1800px) ويحفظها JPEG عادي بيتفتح في أي مكان
export async function compress(file, max = 1800, q = 0.8) {
  try {
    let src;
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) { src = await loadImg(file); }
    const w = src.width, h = src.height;
    const s = Math.min(1, max / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * s); c.height = Math.round(h * s);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(src, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
    if (blob && (blob.size < file.size || file.type !== 'image/jpeg')) return blob;
    return file;
  } catch (e) {
    return file; // لو فشل الضغط نرفع الأصلية
  }
}

// بيحوّل الصورة لـ JPEG مصغّر كنص (data URL) عشان يتخزن في Firestore
export async function imgData(file, max = 1600, q = 0.72) {
  let src;
  try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch (e) { src = await loadImg(file); }
  const s = Math.min(1, max / Math.max(src.width, src.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(src.width * s)); c.height = Math.max(1, Math.round(src.height * s));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(src, 0, 0, c.width, c.height);
  if (src.close) src.close();
  let out = c.toDataURL('image/jpeg', q);
  for (let qq = q - 0.1; out.length > 650000 && qq >= 0.4; qq -= 0.1) out = c.toDataURL('image/jpeg', qq);
  return out;
}
export const okImg = u => /^data:image\/(jpeg|png|webp);base64,/.test(u || '');
export const thumb = u => u;
export const dlUrl = u => u;

/* ---------- واجهة ---------- */
export function toast(msg, kind = '') {
  let box = $('#toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.append(box); }
  const t = document.createElement('div');
  t.className = 'toast ' + kind; t.textContent = msg;
  box.append(t);
  setTimeout(() => t.classList.add('out'), 3200);
  setTimeout(() => t.remove(), 3700);
}

export function modal(html, cls = '') {
  const o = document.createElement('div');
  o.className = 'overlay';
  o.innerHTML = `<div class="sheet ${cls}">${html}</div>`;
  const close = () => o.remove();
  o.addEventListener('click', e => { if (e.target === o) close(); });
  document.body.append(o);
  o.close = close;
  return o;
}

export function confirmBox(msg, okText = 'تأكيد', danger = false) {
  return new Promise(res => {
    const m = modal(`<p>${esc(msg)}</p><div class="row"><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(okText)}</button><button class="btn ghost" data-no>إلغاء</button></div>`);
    m.querySelector('[data-ok]').onclick = () => { m.close(); res(true); };
    m.querySelector('[data-no]').onclick = () => { m.close(); res(false); };
  });
}

export function askText(title, value = '', placeholder = '', multiline = false) {
  return new Promise(res => {
    const field = multiline
      ? `<textarea rows="4" maxlength="1000" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`
      : `<input value="${esc(value)}" placeholder="${esc(placeholder)}" maxlength="200">`;
    const m = modal(`<h3>${esc(title)}</h3>${field}<div class="row"><button class="btn primary" data-ok>حفظ</button><button class="btn ghost" data-no>إلغاء</button></div>`);
    const f = m.querySelector('input,textarea'); f.focus();
    m.querySelector('[data-ok]').onclick = () => { const v = f.value.trim(); m.close(); res(v || null); };
    m.querySelector('[data-no]').onclick = () => { m.close(); res(null); };
  });
}

export async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast('تم النسخ ✓'); }
  catch (e) {
    const a = document.createElement('textarea'); a.value = t; document.body.append(a); a.select();
    try { document.execCommand('copy'); toast('تم النسخ ✓'); } catch (e2) { toast('انسخه يدوي', 'err'); }
    a.remove();
  }
}

export function fmtDate(v, withTime = true) {
  const d = v?.toDate ? v.toDate() : (v instanceof Date ? v : (v ? new Date(v) : null));
  if (!d || isNaN(d)) return '';
  return d.toLocaleString('ar-EG', withTime ? { dateStyle: 'full', timeStyle: 'short' } : { dateStyle: 'full' });
}
export function fmtShort(v) {
  const d = v?.toDate ? v.toDate() : (v ? new Date(v) : null);
  if (!d || isNaN(d)) return '';
  return d.toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' });
}

export function toggleTheme() {
  const cur = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = cur;
  try { localStorage.setItem('ow-theme', cur); } catch (e) {}
  const m = document.querySelector('meta[name=theme-color]');
  if (m) m.content = cur === 'dark' ? '#1a1317' : '#8c2f4b';
}
export const themeIcon = () => document.documentElement.dataset.theme === 'dark' ? '☀️' : '🌙';

export function lightbox(url) {
  const o = document.createElement('div');
  o.className = 'lb';
  o.innerHTML = `<img src="${esc(thumb(url, 1600))}" alt=""><div class="lbbar"><a class="btn primary small" href="${esc(dlUrl(url))}" download="photo.jpg">⬇ تحميل</a><button class="btn ghost small" data-x>إغلاق</button></div>`;
  o.addEventListener('click', e => { if (e.target === o || e.target.dataset.x !== undefined) o.remove(); });
  document.body.append(o);
}

/* ---------- زرار تثبيت التطبيق (PWA) ---------- */
let deferred = null, justInstalled = false;
const subs = new Set();
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; subs.forEach(f => f()); });
window.addEventListener('appinstalled', () => { deferred = null; justInstalled = true; toast('تم تثبيت التطبيق ✓'); subs.forEach(f => f()); });

const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function mountInstall(el) {
  const render = () => {
    if (isStandalone()) { el.innerHTML = ''; return; }
    if (justInstalled) { el.innerHTML = '<div class="installbar ok">تم تثبيت التطبيق ✓</div>'; return; }
    el.innerHTML = '<div class="installbar"><button class="btn gold small" id="instbtn">📲 تثبيت التطبيق</button></div>';
    $('#instbtn', el).onclick = async () => {
      if (deferred) {
        deferred.prompt();
        try { await deferred.userChoice; } catch (e) {}
        deferred = null; render();
      } else if (isIOS()) {
        modal('<h3>تثبيت التطبيق على الآيفون</h3><ol class="steps"><li>افتح الموقع في <b>Safari</b>.</li><li>اضغط زرار المشاركة <b>⬆︎</b> اللي تحت.</li><li>اختار <b>«إضافة إلى الشاشة الرئيسية»</b>.</li><li>اضغط <b>إضافة</b>.</li></ol><button class="btn primary" onclick="this.closest(\'.overlay\').remove()">تمام</button>');
      } else {
        modal('<h3>تثبيت التطبيق</h3><p>من قائمة المتصفح (⋮) اختار <b>«تثبيت التطبيق»</b> أو <b>«إضافة إلى الشاشة الرئيسية»</b>.</p><button class="btn primary" onclick="this.closest(\'.overlay\').remove()">تمام</button>');
      }
    };
  };
  subs.add(render);
  render();
}

export function registerSW() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
