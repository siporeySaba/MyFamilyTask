import { onAuthChange, signInWithGoogle, signOutUser } from '../js/auth.js';
import { getSipureiSabaConfig, setSipureiSabaConfig, createInvite, listInvites, deleteInvite, listFamilies, setFamilyPlan, addPayment, listPayments, removeField } from '../js/db.js';
import { planStatus, toMs } from '../js/plan.js';
import { requireSuperPin } from '../js/adminPin.js';
import { fileToResizedDataUrl } from '../js/imageUtil.js';

const app = document.getElementById('app');
app.innerHTML = '<p style="text-align:center; margin-top:60px;">טוען...</p>';

const debounceTimers = {};

// חשוב: אין כאן שום בדיקת מייל בקוד הלקוח (זה תמיד גלוי לכל אחד שפותח את
// האתר). מי שבאמת מורשה לשמור נקבע אך ורק ע"י Firestore Security Rules,
// שרצות בשרת ולא נחשפות לדפדפן. מי שאינו מורשה יראה את הטופס אך תישמר
// שגיאה בלחיצה על שמירה.
onAuthChange(async (user) => {
  if (!user) {
    showSignIn();
    return;
  }
  render(user);
});

function showSignIn() {
  app.innerHTML = `
    <div style="text-align:center; margin-top:60px;">
      <h2>ניהול-על 🔐</h2>
      <button class="btn" id="google-signin">התחברות עם Google</button>
    </div>
  `;
  document.getElementById('google-signin').addEventListener('click', async () => {
    try { await signInWithGoogle(); }
    catch (err) { alert('ההתחברות נכשלה: ' + err.message); }
  });
}

// בדיקת הרשאה בשרת (רשימת קודים מותרת רק למנהל העל): חשבון אחר רואה רק הודעת "אין הרשאה".
async function render(user) {
  try {
    await listInvites();
    await requireSuperPin(app);
  } catch (err) {
    if (err.code === 'permission-denied') {
      app.innerHTML = `
        <div style="text-align:center; margin-top:60px;">
          <h2>אין לך הרשאה לדף הזה 🔒</h2>
          <p style="color:var(--muted)">הדף מיועד למנהל המערכת בלבד. אם נכנסת עם חשבון לא נכון, אפשר להתנתק ולהתחבר מחדש.</p>
          <button class="btn" id="signout-btn">התנתקות</button>
        </div>`;
      document.getElementById('signout-btn').addEventListener('click', () => signOutUser());
      return;
    }
  }
  renderAdmin(user);
}

async function renderAdmin(user) {
  const config = await getSipureiSabaConfig();
  app.innerHTML = `
    <div class="top-bar">
      <h1>ניהול-על – תקתוקי</h1>
      <button class="btn ghost" id="signout-btn">התנתקות</button>
    </div>
    <h2 style="margin-bottom:0">📖 פינת "סיפורי סבא"</h2>
    <p style="color:var(--muted); margin-top:4px;">משפיע על מסך הילדים בכל המשפחות באפליקציה.</p>
    <p id="access-note" style="display:none; color:#c0392b; font-weight:700;">
      אין לך הרשאה לשמור שינויים כאן.
    </p>

    <div class="card">
      <h2>לוגו</h2>
      <div style="display:flex; align-items:center; gap:14px;">
        <div id="logo-preview">
          ${config.logoUrl ? `<img src="${config.logoUrl}" alt="" style="height:80px; border-radius:10px;">` : '<span style="font-size:2.5rem;">📖</span>'}
        </div>
        <input type="file" accept="image/*" id="logo-file">
      </div>
    </div>

    <div class="card">
      <div class="field">
        <label>כיתוב קבוע</label>
        <input type="text" id="caption-text" value="${escapeAttr(config.caption || 'חפשו אותנו - "סיפורי סבא" - ביוטיוב ובספוטיפיי')}">
      </div>
      <div class="field">
        <label>הודעה מתחלפת (אופציונלי - למשל "היום עולה פרק חדש!")</label>
        <input type="text" id="announcement-text" value="${escapeAttr(config.announcement || '')}" placeholder="השאר ריק כדי לא להציג הודעה">
      </div>
    </div>

    <div class="card">
      <h2>🔑 קודי הזמנה</h2>
      <p style="color:var(--muted); margin:0 0 10px;">הרשמת משפחה חדשה אפשרית רק עם קוד. כל קוד תקף פעם אחת. משפחות קיימות לא מושפעות.</p>
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
        <input type="text" id="invite-note" placeholder="למי הקוד? (למשל: משפחת לוי)" style="flex:1; min-width:160px;">
        <button class="btn" id="invite-new">יצירת קוד</button>
      </div>
      <div id="invite-list">טוען...</div>
    </div>

    <div class="card">
      <h2>👪 משפחות ומנויים</h2>
      <div id="family-stats" style="margin-bottom:10px;">טוען...</div>
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
        <input type="search" id="fam-search" placeholder="חיפוש (שם, מייל, הערה)" style="flex:1; min-width:140px;">
        <select id="fam-filter">
          <option value="all">כל המשפחות</option>
          <option value="trial">בניסיון</option>
          <option value="ending">מסתיימות ב-7 ימים</option>
          <option value="paid">משלמות</option>
          <option value="expired">פג תוקף</option>
          <option value="legacy">חינמיות / ותיקות</option>
          <option value="inactive">לא פעילות 7 ימים</option>
        </select>
        <select id="fam-sort">
          <option value="created">חדשות ראשונות</option>
          <option value="active">פעילות לאחרונה</option>
          <option value="ends">מסתיימות קודם</option>
          <option value="name">לפי שם</option>
        </select>
        <button class="btn ghost" id="fam-csv">⬇️ ייצוא לאקסל</button>
      </div>
      <div id="family-list"></div>
    </div>
  `;

  // ---- משפחות ומנויים ----
  const DAY = 864e5;
  const fmt = ms => ms ? new Date(ms).toLocaleDateString('he-IL') : '-';
  const label = { legacy: '♾️ חינמית / ותיקה', trial: '🆓 ניסיון', paid: '💳 משלמת', expired: '⛔ פג' };
  let fams = [], payments = [], inviteNotes = {};
  const weekAgo = () => new Date(Date.now() - 7 * DAY).toISOString().slice(0, 10);
  const endsMs = f => f.st.state === 'legacy' ? Infinity : (f.st.state === 'paid' ? toMs(f.paidUntil) : toMs(f.trialEndsAt));

  async function loadFamilies() {
    const [list, pays, invs] = await Promise.all([listFamilies(), listPayments().catch(() => []), listInvites().catch(() => [])]);
    payments = pays;
    inviteNotes = Object.fromEntries(invs.map(i => [i.code, i.note || '']));
    fams = list.map(f => ({ ...f, st: planStatus(f), created: toMs(f.createdAt) }));
  }

  function visibleFamilies() {
    const q = document.getElementById('fam-search').value.trim().toLowerCase();
    const flt = document.getElementById('fam-filter').value, sort = document.getElementById('fam-sort').value;
    const soon = Date.now() + 7 * DAY;
    let out = fams.filter(f => {
      const hay = `${f.name || ''} ${f.ownerEmail || ''} ${f.adminNote || ''} ${inviteNotes[f.inviteCode] || ''}`.toLowerCase();
      if (q && !hay.includes(q)) return false;
      if (flt === 'ending') return (f.st.state === 'trial' || f.st.state === 'paid') && endsMs(f) <= soon;
      if (flt === 'inactive') return (f.lastActiveAt || '') < weekAgo();
      return flt === 'all' || f.st.state === flt;
    });
    const by = { created: (a, b) => (b.created || 0) - (a.created || 0), active: (a, b) => (b.lastActiveAt || '').localeCompare(a.lastActiveAt || ''),
      ends: (a, b) => endsMs(a) - endsMs(b), name: (a, b) => (a.name || '').localeCompare(b.name || '', 'he') };
    return out.sort(by[sort]);
  }

  function familyRow(f) {
    const mine = payments.filter(p => p.familyId === f.id);
    const paidTotal = mine.reduce((s, p) => s + (p.amount || 0), 0);
    const inv = inviteNotes[f.inviteCode];
    const email = f.ownerEmail ? `<a href="mailto:${esc(f.ownerEmail)}">${esc(f.ownerEmail)}</a>` : '<i>אין מייל</i>';
    return `
      <div style="padding:10px 0; border-top:1px solid #eee;">
        <div><b>${esc(f.name || '(בלי שם)')}</b> · ${label[f.st.state]}${f.st.state === 'legacy' ? '' : ` (${f.st.state === 'expired' ? 'פג' : 'עוד ' + f.st.daysLeft + ' ימים'})`}</div>
        <div style="font-size:.9rem;">✉️ ${email}${inv ? ` · 🔑 הוזמנה: ${esc(inv)}` : ''}</div>
        <div style="color:var(--muted); font-size:.9rem;">נרשמה ${fmt(f.created)}${f.trialEndsAt ? ` · ניסיון עד ${fmt(toMs(f.trialEndsAt))}` : ''}${f.paidUntil ? ` · שולם עד ${fmt(toMs(f.paidUntil))}` : ''} · פעילה לאחרונה ${esc(f.lastActiveAt || '-')} · ילדים ${f.kidCount ?? '-'}${f.adminNote ? ' · 📝 ' + esc(f.adminNote) : ''}</div>
        ${mine.length ? `<details style="font-size:.9rem;"><summary>💰 ${mine.length} תשלומים · סה"כ ${paidTotal} ₪</summary>${mine.map(p => `<div>${fmt(toMs(p.at))} · ${p.amount} ₪ · ${esc(p.method)} · ${p.months} חודשים${p.note ? ' · ' + esc(p.note) : ''}</div>`).join('')}</details>` : ''}
        <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:6px;">
          ${f.st.state === 'legacy'
            ? `<button class="btn ghost" data-act="trialStart" data-id="${esc(f.id)}">🆓 התחל ניסיון 30 יום</button>`
            : `<button class="btn ghost" data-act="trial14" data-id="${esc(f.id)}">+14 יום ניסיון</button>
               <button class="btn ghost" data-act="trial30" data-id="${esc(f.id)}">+30 יום ניסיון</button>`}
          <button class="btn ghost" data-act="paid1" data-id="${esc(f.id)}">💳 שילמה: חודש</button>
          <button class="btn ghost" data-act="paid12" data-id="${esc(f.id)}">💳 שילמה: שנה</button>
          ${f.st.state === 'legacy' ? '' : `<button class="btn ghost" data-act="free" data-id="${esc(f.id)}">♾️ חינמית ללא הגבלה</button>`}
          <button class="btn ghost" data-act="stop" data-id="${esc(f.id)}">⛔ השעיה (סיים עכשיו)</button>
          <button class="btn ghost" data-act="email" data-id="${esc(f.id)}">✉️ מייל</button>
          <button class="btn ghost" data-act="note" data-id="${esc(f.id)}">📝 הערה</button>
          <button class="btn ghost" data-act="pinReset" data-id="${esc(f.id)}">🔓 איפוס קוד הורים</button>
        </div>      </div>`;
  }

  function drawFamilies() {
    const stats = document.getElementById('family-stats'), box = document.getElementById('family-list');
    const count = s => fams.filter(f => f.st.state === s).length;
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    const monthSum = payments.filter(p => toMs(p.at) >= monthStart.getTime()).reduce((s, p) => s + (p.amount || 0), 0);
    const totalSum = payments.reduce((s, p) => s + (p.amount || 0), 0);
    stats.innerHTML = `סה"כ <b>${fams.length}</b> · ותיקות ${count('legacy')} · בניסיון ${count('trial')} · משלמות ${count('paid')} · ניסיון שפג ${count('expired')}<br>
      הגדירו ילדים: <b>${fams.filter(f => (f.kidCount || 0) > 0).length}</b> · פעילות ב-7 ימים: <b>${fams.filter(f => (f.lastActiveAt || '') >= weekAgo()).length}</b><br>
      הכנסות החודש: <b>${monthSum} ₪</b> · סה"כ: <b>${totalSum} ₪</b>`;
    const list = visibleFamilies();
    box.innerHTML = list.map(familyRow).join('') || 'אין משפחות שמתאימות.';
    box.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', async ev => {
      ev.preventDefault();
      const f = fams.find(x => x.id === b.dataset.id), now = Date.now();
      const base = ms => Math.max(now, ms || 0);
      let patch, pay = null;
      const act = b.dataset.act;
      const legacy = f.st.state === 'legacy';
      if (act === 'trial14' || act === 'trial30') patch = { trialEndsAt: new Date(base(toMs(f.trialEndsAt)) + (act === 'trial14' ? 14 : 30) * DAY) };
      else if (act === 'trialStart') { if (!confirm('להתחיל למשפחה הזאת ניסיון של 30 יום? אחריו היא תהיה בקריאה בלבד עד שתשלם.')) return; patch = { trialEndsAt: new Date(now + 30 * DAY) }; }
      else if (act === 'stop') { if (!confirm('להשעות את המשפחה? היא תהיה בקריאה בלבד עד שתפעיל ניסיון או מנוי.')) return; patch = { trialEndsAt: new Date(now - 1000), paidUntil: new Date(now - 1000) }; }
      else if (act === 'paid1' || act === 'paid12') {
        const months = act === 'paid1' ? 1 : 12;
        const amount = prompt(`כמה שולם (₪)? (${months} חודשים)`, months === 1 ? '' : '');
        if (amount === null) return;
        const method = prompt('באיזה אופן? (ביט / פייבוקס / העברה / מזומן...)', 'ביט');
        if (method === null) return;
        const note = prompt('הערה לתשלום (אופציונלי):', '') || '';
        const newPaid = new Date(base(toMs(f.paidUntil)) + months * 30.5 * DAY);
        patch = { paidUntil: newPaid, ...(legacy ? { trialEndsAt: new Date(now - DAY) } : {}) }; // משפחה ותיקה עוברת למנוי: הניסיון נחשב שנגמר
        pay = { familyId: f.id, familyName: f.name, amount: Number(amount) || 0, method, note, months };
      } else if (act === 'free') { if (!confirm('להעביר למשפחה הזאת מצב חינמי ללא הגבלה?')) return; patch = { trialEndsAt: removeField(), paidUntil: removeField() }; }
      else if (act === 'pinReset') { if (!confirm('לאפס את קוד ההורים של המשפחה? בכניסה הבאה לניהול ייבחר קוד חדש.')) return; patch = { adminPinHash: removeField(), adminPinSalt: removeField() }; }
      else if (act === 'email') { const em = prompt('מייל ההורה:', f.ownerEmail || ''); if (!em) return; patch = { ownerEmail: em.trim().slice(0, 120) }; }
      else { const note = prompt('הערה (עד 200 תווים):', f.adminNote || ''); if (note === null) return; patch = { adminNote: note.slice(0, 200) }; }
      try {
        await setFamilyPlan(f.id, patch);
        if (pay) await addPayment(pay);
        await loadFamilies(); drawFamilies();
      } catch (err) { alert('העדכון נכשל: ' + err.message); }
    }));
  }

  function exportCsv() {
    const rows = [['שם', 'מייל', 'מצב', 'נרשמה', 'ניסיון עד', 'שולם עד', 'פעילה לאחרונה', 'ילדים', 'הוזמנה', 'הערה', 'סה"כ שולם']];
    for (const f of visibleFamilies()) {
      const paid = payments.filter(p => p.familyId === f.id).reduce((s, p) => s + (p.amount || 0), 0);
      rows.push([f.name, f.ownerEmail, label[f.st.state].replace(/^\S+\s/, ''), fmt(f.created), fmt(toMs(f.trialEndsAt)), fmt(toMs(f.paidUntil)), f.lastActiveAt, f.kidCount, inviteNotes[f.inviteCode], f.adminNote, paid]);
    }
    const csv = '\ufeff' + rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `families-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  async function renderFamilies() {
    try { await loadFamilies(); drawFamilies(); }
    catch (err) { document.getElementById('family-stats').textContent = 'שגיאה בטעינה: ' + err.message; }
  }
  ['fam-search', 'fam-filter', 'fam-sort'].forEach(id => document.getElementById(id).addEventListener('input', () => fams.length && drawFamilies()));
  document.getElementById('fam-csv').addEventListener('click', exportCsv);
  renderFamilies();

  const SETUP_URL = new URL('../setup/index.html', location.href).href;
  async function renderInvites() {
    const box = document.getElementById('invite-list');
    try {
      const list = await listInvites();
      if (!list.length) { box.textContent = 'עדיין אין קודים.'; return; }
      const free = list.filter(i => !i.usedBy).length;
      box.innerHTML = `<p style="margin:0 0 8px;">${free} פנויים · ${list.length - free} נוצלו</p>` + list.map(i => `
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding:8px 0; border-top:1px solid #eee;">
          <code dir="ltr" style="font-weight:800;">${escapeAttr(i.code)}</code>
          <span style="flex:1; min-width:100px;">${escapeAttr(i.note || '')} ${i.usedBy ? '· ✅ נוצל' : '· ⏳ פנוי'}</span>
          ${i.usedBy ? '' : `<button class="btn ghost" data-copy="${escapeAttr(i.code)}">📋 העתקת קישור</button>
          <button class="btn ghost" data-del="${escapeAttr(i.code)}">מחיקה</button>`}
        </div>`).join('');
      box.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', async () => {
        const url = `${SETUP_URL}?code=${b.dataset.copy}`;
        try { await navigator.clipboard.writeText(url); b.textContent = '✓ הועתק'; } catch { prompt('העתק את הקישור:', url); }
      }));
      box.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
        if (!confirm('למחוק את הקוד?')) return;
        try { await deleteInvite(b.dataset.del); renderInvites(); } catch (err) { alert('המחיקה נכשלה: ' + err.message); }
      }));
    } catch (err) {
      box.textContent = err.code === 'permission-denied' ? 'אין לך הרשאה לראות קודים.' : 'שגיאה בטעינה: ' + err.message;
    }
  }
  document.getElementById('invite-new').addEventListener('click', async () => {
    const noteEl = document.getElementById('invite-note');
    try {
      await createInvite(noteEl.value);
      noteEl.value = '';
      renderInvites();
    } catch (err) {
      if (err.code === 'permission-denied') showAccessDenied(); else alert('היצירה נכשלה: ' + err.message);
    }
  });
  renderInvites();

  document.getElementById('signout-btn').addEventListener('click', () => signOutUser());

  function showAccessDenied() {
    document.getElementById('access-note').style.display = 'block';
  }

  document.getElementById('logo-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const dataUrl = await fileToResizedDataUrl(file, 400, 0.85);
      await setSipureiSabaConfig({ logoUrl: dataUrl });
      document.getElementById('logo-preview').innerHTML = `<img src="${dataUrl}" alt="" style="height:80px; border-radius:10px;">`;
    } catch (err) {
      if (err.code === 'permission-denied') showAccessDenied();
      else alert('שגיאה בהעלאת הלוגו: ' + err.message);
    }
  });

  const captionEl = document.getElementById('caption-text');
  captionEl.addEventListener('input', () => {
    clearTimeout(debounceTimers.caption);
    debounceTimers.caption = setTimeout(async () => {
      try { await setSipureiSabaConfig({ caption: captionEl.value }); }
      catch (err) { if (err.code === 'permission-denied') showAccessDenied(); }
    }, 600);
  });

  const announceEl = document.getElementById('announcement-text');
  announceEl.addEventListener('input', () => {
    clearTimeout(debounceTimers.announcement);
    debounceTimers.announcement = setTimeout(async () => {
      try { await setSipureiSabaConfig({ announcement: announceEl.value }); }
      catch (err) { if (err.code === 'permission-denied') showAccessDenied(); }
    }, 600);
  });
}

function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function escapeAttr(str) {
  return String(str || '').replace(/"/g, '&quot;');
}
