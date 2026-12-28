import { onAuthChange, signInWithGoogle, signOutUser } from '../js/auth.js';
import { getSipureiSabaConfig, setSipureiSabaConfig, createInvite, listInvites, deleteInvite, listFamilies, setFamilyPlan, addPayment, listPayments, removeField, deleteParentPinDoc, deviceLimitOf, adminDeleteFamily, deletePayment, OPEN_CODE } from '../js/db.js';
import { REF_PER_MONTH } from '../js/referral.js';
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
    <style>
      .sa-tiles { display:grid; grid-template-columns:repeat(auto-fill,minmax(120px,1fr)); gap:8px; }
      .sa-tile { background:#fff8ee; border:1px solid #f3dfc0; border-radius:14px; padding:10px 8px; text-align:center; display:grid; gap:2px; }
      .sa-tile b { font-size:1.5rem; line-height:1.1; } .sa-tile span { font-size:.8rem; color:var(--muted); }
      .sa-tile.blue { background:#eaf3ff; border-color:#c9defa; } .sa-tile.green { background:#eafaf1; border-color:#bfe8cf; } .sa-tile.red { background:#fdeeee; border-color:#f3c9c9; }
      .sa-fam { background:#fff; border:1px solid #eadfcf; border-right:6px solid #bbb; border-radius:14px; margin:10px 0; box-shadow:0 2px 6px rgba(0,0,0,.04); }
      .sa-fam.sa-trial { border-right-color:#3b82f6; } .sa-fam.sa-paid { border-right-color:#1e9e5a; } .sa-fam.sa-expired { border-right-color:#d64545; } .sa-fam.sa-legacy { border-right-color:#999; }
      .sa-fam > summary { list-style:none; cursor:pointer; padding:12px 14px; }
      .sa-fam > summary::-webkit-details-marker { display:none; }
      .sa-fam > summary::after { content:'▾'; float:left; color:var(--muted); font-size:1.2rem; }
      .sa-fam[open] > summary::after { content:'▴'; }
      .sa-top { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
      .sa-name { font-size:1.15rem; }
      .sa-chip { font-size:.8rem; padding:2px 10px; border-radius:999px; background:#eee; }
      .sa-trial .sa-chip { background:#dbeafe; } .sa-paid .sa-chip { background:#d5f5e3; } .sa-expired .sa-chip { background:#fbd5d5; }
      .sa-meta { display:flex; flex-wrap:wrap; gap:4px 16px; margin-top:6px; font-size:.9rem; color:#444; }
      .sa-body { padding:4px 14px 14px; border-top:1px dashed #eadfcf; }
      .sa-info { color:var(--muted); font-size:.88rem; margin:8px 0; }
      .sa-pay { font-size:.9rem; margin-bottom:6px; }
      .sa-group { margin-top:10px; } .sa-gt { font-size:.8rem; font-weight:700; color:var(--muted); margin-bottom:4px; }
      .sa-row { display:flex; flex-wrap:wrap; gap:8px; }
      .sa-btn { font-family:inherit; font-size:.95rem; min-height:44px; padding:8px 14px; border-radius:12px; border:1px solid #d9cbb5; background:#fffaf2; cursor:pointer; }
      .sa-btn:hover { background:#fff0d9; } .sa-btn:active { transform:translateY(1px); }
      .sa-btn.ok { background:#e3f7ec; border-color:#9fd8b8; } .sa-btn.warn { background:#fff3d6; border-color:#e8c46a; } .sa-btn.bad { background:#fde8e8; border-color:#e49a9a; color:#a32020; }
      .sa-danger { margin-top:14px; padding-top:10px; border-top:1px dashed #f0c0c0; }
      .sa-grp { margin-top:14px; } .sa-grp > summary { cursor:pointer; font-weight:700; padding:10px 4px; color:#a32020; }
      .sa-empty { color:var(--muted); text-align:center; padding:16px; }
      #fam-search, #fam-filter, #fam-sort { min-height:44px; border-radius:12px; }
    </style>
    <div class="top-bar">
      <h1>ניהול-על – תקתוקי</h1>
      <button class="btn ghost" id="signout-btn">התנתקות</button>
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
          <option value="archived">🗄️ ארכיון</option>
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

    <h2 style="margin:18px 0 0">📖 פינת "סיפורי סבא"</h2>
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

  `;

  // ---- משפחות ומנויים ----
  const DAY = 864e5;
  const fmt = ms => ms ? new Date(ms).toLocaleDateString('he-IL') : '-';
  const label = { legacy: '♾️ חינמית / ותיקה', trial: '🆓 ניסיון', paid: '💳 משלמת', expired: '⛔ פג', archived: '🗄️ בארכיון' };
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
      if (flt === 'archived') return !!f.archivedAt && (!q || `${f.name || ''} ${f.ownerEmail || ''} ${f.adminNote || ''}`.toLowerCase().includes(q));
      if (f.archivedAt) return false;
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

  // ---- כרטיס משפחה: סגור כברירת מחדל, עם סיכום בשורה; הכפתורים בפנים, לפי קבוצות ----
  const openFams = new Set(); // חלוניות פתוחות נשמרות בין רענונים
  const agoText = iso => {
    if (!iso) return 'עוד לא היה';
    const d = Math.round((new Date(new Date().toISOString().slice(0, 10)) - new Date(iso)) / DAY);
    return d <= 0 ? 'היום' : d === 1 ? 'אתמול' : `לפני ${d} ימים`;
  };
  const btn = (act, id, text, cls = '') => `<button class="sa-btn ${cls}" data-act="${act}" data-id="${esc(id)}">${text}</button>`;

  // חבר מביא חבר: נספרות רק משפחות שנרשמו עם הקוד ויש להן תשלום ביומן
  function refStats(f) {
    const brought = f.refCode ? fams.filter(x => x.referredBy === f.refCode && x.id !== f.id) : [];
    const paying = brought.filter(x => payments.some(p => p.familyId === x.id && p.amount > 0)).length;
    const due = Math.max(0, Math.floor(paying / REF_PER_MONTH) - (f.refMonthsGiven || 0));
    return { brought: brought.length, paying, due };
  }

  function familyRow(f) {
    const ref = refStats(f);
    const by = f.referredBy ? fams.find(x => x.refCode === f.referredBy) : null;
    const mine = payments.filter(p => p.familyId === f.id);
    const paidTotal = mine.reduce((s, p) => s + (p.amount || 0), 0);
    const inv = inviteNotes[f.inviteCode];
    const st = f.st.state, id = f.id, arch = !!f.archivedAt;
    const endMs = st === 'legacy' ? null : (st === 'paid' ? toMs(f.paidUntil) : toMs(f.trialEndsAt));
    const ends = st === 'legacy' ? 'ללא הגבלה' : `${fmt(endMs)} (${st === 'expired' ? 'פג' : 'עוד ' + f.st.daysLeft + ' ימים'})`;
    const email = f.ownerEmail ? esc(f.ownerEmail) : '<i>אין מייל</i>';
    return `
      <details class="sa-fam sa-${arch ? 'expired' : st}" data-fid="${esc(id)}" ${openFams.has(id) ? 'open' : ''}>
        <summary>
          <div class="sa-top"><b class="sa-name">${esc(f.name || '(בלי שם)')}</b><span class="sa-chip">${arch ? label.archived : label[st]}</span></div>
          <div class="sa-meta">
            <span>✉️ ${email}</span>
            <span>📅 ${st === 'paid' ? 'שולם עד' : st === 'trial' ? 'ניסיון עד' : st === 'expired' ? 'הסתיים ב' : 'מנוי'}: <b>${ends}</b></span>
            <span>👶 <b>${f.kidCount ?? '-'}</b> ילדים</span>
            <span>🕒 שימוש אחרון: <b>${agoText(f.lastActiveAt)}</b></span>
            ${ref.due && !arch ? `<span>🎁 <b>מגיע חודש חינם</b></span>` : ''}
          </div>
        </summary>
        <div class="sa-body">
          <div class="sa-info">נרשמה ${fmt(f.created)}${inv ? ` · 🔑 הוזמנה: ${esc(inv)}` : ''}${f.adminNote ? ` · 📝 ${esc(f.adminNote)}` : ''}${f.referredBy ? ` · 🤝 הגיעה דרך: ${esc(f.referredBy === OPEN_CODE ? 'דף הנחיתה' : by?.name || f.referredBy)}` : ''}${ref.brought ? ` · 👥 הביאה ${ref.brought}, משלמות ${ref.paying}, חודשי מתנה שניתנו ${f.refMonthsGiven || 0}` : ''}${f.paidUntil ? ` · שולם עד ${fmt(toMs(f.paidUntil))}` : ''}</div>
          ${mine.length ? `<details class="sa-pay"><summary>💰 ${mine.length} תשלומים · סה"כ ${paidTotal} ₪</summary>${mine.map(p => `<div>${fmt(toMs(p.at))} · ${p.amount} ₪ · ${esc(p.method)} · ${p.months} חודשים${p.note ? ' · ' + esc(p.note) : ''}</div>`).join('')}</details>` : ''}
          ${arch ? `<div class="sa-group"><div class="sa-gt">🗄️ ארכיון${f.archivedAt ? ' מ-' + fmt(toMs(f.archivedAt)) : ''}: המשפחה לא יכולה לשמור שינויים, הנתונים נשמרים.</div><div class="sa-row">${btn('restore', id, '↩️ שחזור מהארכיון', 'ok')}</div></div>
          <div class="sa-group sa-danger"><div class="sa-row">${btn('delFamily', id, '🗑️ מחיקה סופית של כל הנתונים', 'bad')}</div></div>` : `
          <div class="sa-group"><div class="sa-gt">🆓 ניסיון</div><div class="sa-row">
            ${st === 'legacy'
              ? btn('trialStart14', id, 'ניסיון 14 יום מהיום') + btn('trialStart30', id, 'ניסיון 30 יום מהיום')
              : btn('trial5', id, '+5 ימים') + btn('trial14', id, '+14 יום') + btn('trial30', id, '+30 יום')}
          </div></div>
          <div class="sa-group"><div class="sa-gt">💳 תשלום</div><div class="sa-row">
            ${btn('paid1', id, 'שילמה: חודש', 'ok')} ${btn('paid12', id, 'שילמה: שנה', 'ok')}
            ${ref.due && st !== 'legacy' ? btn('refMonth', id, '🎁 חודש חינם (חבר מביא חבר)', 'ok') : ''}
          </div></div>
          <div class="sa-group"><div class="sa-gt">✏️ פרטים</div><div class="sa-row">
            ${btn('email', id, '✉️ מייל')} ${btn('note', id, '📝 הערה')}
            ${btn('devLimit', id, `📱 מכשירי ילדים ${(f.deviceCodes || []).length}/${deviceLimitOf(f)}`)} ${btn('pinReset', id, '🔓 איפוס קוד הורים')}
          </div></div>
          <div class="sa-group"><div class="sa-gt">⚙️ מצב המנוי</div><div class="sa-row">
            ${st === 'legacy' ? '' : btn('free', id, '♾️ חינמית ללא הגבלה')}
            ${btn('stop', id, '⛔ השעיה (סיים עכשיו)', 'warn')}
          </div></div>
          <div class="sa-group sa-danger"><div class="sa-row">
            ${btn('archive', id, '🗄️ העברה לארכיון', 'warn')}
          </div></div>`}
        </div>
      </details>`;
  }

  function drawFamilies() {
    const stats = document.getElementById('family-stats'), box = document.getElementById('family-list');
    const live0 = fams.filter(f => !f.archivedAt);
    const count = s => live0.filter(f => f.st.state === s).length;
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    const monthSum = payments.filter(p => toMs(p.at) >= monthStart.getTime()).reduce((s, p) => s + (p.amount || 0), 0);
    const totalSum = payments.reduce((s, p) => s + (p.amount || 0), 0);
    const tile = (n, t, cls = '') => `<div class="sa-tile ${cls}"><b>${n}</b><span>${t}</span></div>`;
    stats.innerHTML = `<div class="sa-tiles">
      ${tile(live0.length, 'משפחות')}${tile(count('trial'), 'בניסיון', 'blue')}${tile(count('paid'), 'משלמות', 'green')}${tile(count('expired'), 'פג תוקף', 'red')}${tile(count('legacy'), 'ותיקות')}
      ${tile(live0.filter(f => (f.kidCount || 0) > 0).length, 'הגדירו ילדים')}${tile(live0.filter(f => (f.lastActiveAt || '') >= weekAgo()).length, 'פעילות ב-7 ימים')}
      ${tile(monthSum + ' ₪', 'הכנסות החודש', 'green')}${tile(totalSum + ' ₪', 'סה"כ הכנסות')}</div>`;
    const list = visibleFamilies();
    // כשמציגים "הכול": משפחות שפג תוקפן יורדות לקבוצה סגורה נפרדת
    const flt = document.getElementById('fam-filter').value;
    const expired = flt === 'all' ? list.filter(f => f.st.state === 'expired') : [];
    const live = flt === 'all' ? list.filter(f => f.st.state !== 'expired') : list;
    const archived = flt === 'all' ? fams.filter(f => f.archivedAt) : [];
    box.innerHTML = (live.map(familyRow).join('') || (expired.length ? '<p class="sa-empty">אין משפחות פעילות.</p>' : '<p class="sa-empty">אין משפחות שמתאימות.</p>'))
      + (expired.length ? `<details class="sa-grp" data-g="__expired" ${openFams.has('__expired') ? 'open' : ''}><summary>⛔ פג תוקף (${expired.length})</summary>${expired.map(familyRow).join('')}</details>` : '')
      + (archived.length ? `<details class="sa-grp" data-g="__archived" ${openFams.has('__archived') ? 'open' : ''}><summary>🗄️ ארכיון (${archived.length})</summary>${archived.map(familyRow).join('')}</details>` : '');
    box.querySelectorAll('details.sa-fam').forEach(d => d.addEventListener('toggle', () => { d.open ? openFams.add(d.dataset.fid) : openFams.delete(d.dataset.fid); }));
    box.querySelectorAll('details.sa-grp').forEach(g => g.addEventListener('toggle', e => { if (e.target !== g) return; g.open ? openFams.add(g.dataset.g) : openFams.delete(g.dataset.g); }));
    box.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', async ev => {
      ev.preventDefault();
      const f = fams.find(x => x.id === b.dataset.id), now = Date.now();
      const base = ms => Math.max(now, ms || 0);
      let patch, pay = null;
      const act = b.dataset.act;
      const legacy = f.st.state === 'legacy';
      if (act === 'trial5' || act === 'trial14' || act === 'trial30') patch = { trialEndsAt: new Date(base(toMs(f.trialEndsAt)) + Number(act.slice(5)) * DAY) };
      else if (act === 'trialStart14' || act === 'trialStart30') { const n = Number(act.slice(10)); if (!confirm(`להתחיל למשפחה הזאת ניסיון של ${n} יום? אחריו היא תהיה בקריאה בלבד עד שתשלם.`)) return; patch = { trialEndsAt: new Date(now + n * DAY) }; }
      else if (act === 'stop') { if (!confirm('להשעות את המשפחה? היא תהיה בקריאה בלבד עד שתפעיל ניסיון או מנוי.')) return; patch = { trialEndsAt: new Date(now - 1000), paidUntil: new Date(now - 1000) }; }
      else if (act === 'paid1' || act === 'paid12') {
        const months = act === 'paid1' ? 1 : 12;
        const amount = prompt(`כמה שולם (₪)? (${months} חודשים)`, '');
        if (amount === null) return;
        const method = prompt('באיזה אופן? (ביט / פייבוקס / העברה / מזומן...)', 'ביט');
        if (method === null) return;
        const note = prompt('הערה לתשלום (אופציונלי):', '') || '';
        const newPaid = new Date(base(toMs(f.paidUntil)) + months * 30.5 * DAY);
        patch = { paidUntil: newPaid, ...(legacy ? { trialEndsAt: new Date(now - DAY) } : {}) }; // משפחה ותיקה עוברת למנוי: הניסיון נחסב שנגמר
        pay = { familyId: f.id, familyName: f.name, amount: Number(amount) || 0, method, note, months };
      } else if (act === 'free') { if (!confirm('להעביר למשפחה הזאת מצב חינמי ללא הגבלה?')) return; patch = { trialEndsAt: removeField(), paidUntil: removeField() }; }
      else if (act === 'refMonth') { if (!confirm(`לתת ל"${f.name}" חודש חינם על חברים שהביאה?`)) return; patch = { paidUntil: new Date(Math.max(now, toMs(f.paidUntil) || 0, toMs(f.trialEndsAt) || 0) + 30 * DAY), refMonthsGiven: (f.refMonthsGiven || 0) + 1 }; }
      else if (act === 'archive') { if (!confirm(`להעביר את "${f.name}" לארכיון? היא תושעה (קריאה בלבד) ותרד מהרשימה. הנתונים והתשלומים נשמרים, ואפשר לשחזר.`)) return; patch = { archivedAt: new Date(), trialEndsAt: new Date(now - 1000), paidUntil: new Date(now - 1000) }; }
      else if (act === 'restore') { const d = prompt('שחזור מהארכיון. כמה ימי ניסיון לתת? (0 = נשארת מושעית)', '5'); if (d === null) return; const n = Math.max(0, Math.min(60, Math.floor(Number(d)) || 0)); patch = { archivedAt: removeField(), ...(n ? { trialEndsAt: new Date(now + n * DAY) } : {}) }; }
      else if (act === 'delFamily') {
        const typed = prompt(`מחיקה מלאה ולצמיתות של "${f.name}": הילדים, הנקודות, ההיסטוריה, המכשירים, קוד ההורים, המשפחה והחשבון שלה. אי אפשר לשחזר.\n\nלאישור, הקלידו את שם המשפחה:`);
        if (typed === null) return;
        if (typed.trim() !== (f.name || '').trim()) return alert('השם לא תואם, לא נמחק כלום.');
        const mine = payments.filter(p => p.familyId === f.id);
        const withPay = mine.length > 0 && confirm(`ביומן התשלומים יש ${mine.length} תשלומים של המשפחה הזאת (סה"כ ${mine.reduce((s, p) => s + (p.amount || 0), 0)} ₪). הם נשמרים בדרך כלל להנהלת חשבונות.\n\nאישור = למחוק גם אותם.\nביטול = להשאיר ביומן (מומלץ).`);
        b.disabled = true; b.textContent = 'מוחק...';
        try {
          await adminDeleteFamily(f.id, f.ownerUid);
          if (withPay) for (const p of mine) await deletePayment(p.id);
          openFams.delete(f.id);
          await loadFamilies(); drawFamilies();
        } catch (err) { b.disabled = false; b.textContent = '🗑️ מחיקה מלאה של המשפחה'; alert('המחיקה נכשלה (אולי נמחק חלק): ' + err.message); }
        return;
      }
      else if (act === 'pinReset') { if (!confirm('לאפס את קוד ההורים של המשפחה? בכניסה הבאה לניהול ייבחר קוד חדש.')) return; patch = { adminPinHash: removeField(), adminPinSalt: removeField() }; try { await deleteParentPinDoc(f.id); } catch { /* אין מסמך פרטי */ } }
      else if (act === 'devLimit') { const n = Number(prompt('כמה מכשירי ילדים מותרים למשפחה? (1 עד 5)', String(deviceLimitOf(f)))); if (!n) return; if (!Number.isInteger(n) || n < 1 || n > 5) return alert('מספר שלם בין 1 ל-5.'); patch = { deviceLimit: n }; }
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
