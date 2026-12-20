import { onAuthChange, signInWithGoogle, signOutUser } from '../js/auth.js';
import { getSipureiSabaConfig, setSipureiSabaConfig, createInvite, listInvites, deleteInvite } from '../js/db.js';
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
      <h1>ניהול-על - סיפורי סבא 📖</h1>
      <button class="btn ghost" id="signout-btn">התנתקות</button>
    </div>
    <p style="color:var(--muted)">משפיע על מסך הילדים בכל המשפחות באפליקציה.</p>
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
  `;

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

function escapeAttr(str) {
  return String(str || '').replace(/"/g, '&quot;');
}
