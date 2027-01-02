import { onAuthChange, getFamilyIdForUser, signInWithGoogle, linkUserToFamily, showDeviceNotice } from '../js/auth.js';
import { heroHtml, footHtml } from '../js/brand.js';
import { addHelp, welcomeOnce } from '../js/help.js';
import { requireParentPin, pinFields, validPin, markUnlocked } from '../js/adminPin.js';
import { getFamilyMeta, getKids, createFamily, checkInvite, updateFamilyMeta, addKid, updateKid, deleteKid, setParentPinDoc } from '../js/db.js';
import { fileToResizedDataUrl } from '../js/imageUtil.js';
import { TASK_CATALOG } from '../js/taskCatalog.js';

const app = document.getElementById('app');
app.innerHTML = '<p style="text-align:center; margin-top:60px;">טוען...</p>';

let currentUser = null;
let familyId = null; // null = משפחה חדשה שעוד לא נוצרה
let state = { name: '', kids: [] };
let removedKidIds = [];
let termsOk = false; // אישור התנאים בהרשמה, נשמר בין רינדורים
// קוד הזמנה: אפשר להגיע עם קישור ‎?code=XXXX-XXXX-XXXX‎ והשדה יתמלא לבד
let inviteCode = new URLSearchParams(location.search).get('code') || '';
// כפתורי ניווט מוסברים, כמו במסך הניהול. לפני שהמשפחה נשמרה מוצג רק מה שנפתח בלשונית חדשה.
const NAV_LINKS = [
  { href: '../admin/index.html', icon: '⚙️', title: 'מסך הניהול', text: 'סימוני המשימות, הנקודות, מימוש פרסים וחיבור הטאבלט של הילדים.' },
  { href: '../catalog/index.html', icon: '🛍️', title: 'חנות הפרסים ומשימות משלי', text: 'עריכת הפרסים ומחיריהם, והוספת משימות משלכם.' },
  { href: '../about/index.html', icon: 'ℹ️', title: 'איך משתמשים', text: 'מדריך קצר לצעדים הראשונים.', blank: true },
];
const openKids = new WeakSet(); // אילו חלוניות ילדים פתוחות, נשמר בין רינדורים

onAuthChange(async (user) => {
  currentUser = user;
  if (!user) {
    showSignIn();
    return;
  }
  if (user.isAnonymous) return showDeviceNotice(app);
  familyId = await getFamilyIdForUser(user.uid);
  if (familyId) {
    const meta = await getFamilyMeta(familyId);
    await requireParentPin(app, familyId, meta);
    const kids = await getKids(familyId);
    const validIds = new Set(TASK_CATALOG.map(t => t.id));
    state = {
      name: meta?.name || '',
      kids: kids.map(k => ({
        ...k,
        selectedTasks: (k.selectedTasks || []).filter(st => validIds.has(st.taskId)),
      })),
    };
  }
  render();
});

function showSignIn() {
  app.innerHTML = `
    <div style="text-align:center; max-width:560px; margin:24px auto; padding:0 16px;">
      ${heroHtml({ mascot: 'wave', badge: 'הגדרת המשפחה', title: 'ברוכים הבאים', sub: 'כדי להתחיל, מתחברים עם חשבון Google.' })}
      <button class="btn" id="google-signin">התחברות עם Google</button>
      <p><a href="../about/index.html?start">ℹ️ פעם ראשונה? איך מתחילים</a></p>
      <p style="font-size:.9rem;"><a href="../terms/index.html" target="_blank">תנאי השימוש</a> · <a href="../privacy/index.html" target="_blank">מדיניות הפרטיות</a></p>
    </div>
  `;
  document.getElementById('google-signin').addEventListener('click', async () => {
    try {
      await signInWithGoogle();
    } catch (err) {
      alert('ההתחברות נכשלה: ' + err.message);
    }
  });
}

function render() {
  app.innerHTML = `
    ${heroHtml({ mascot: 'focus', badge: 'הגדרת המשפחה', title: 'מתארגנים יחד', sub: 'כמה דקות, והילדים מתחילים לתקתק.' })}

    ${familyId ? '' : `
    <div class="card">
      <div class="field">
        <label>🔑 קוד הזמנה</label>
        <input id="invite-code" type="text" dir="ltr" placeholder="קוד הזמנה או קוד חבר" autocomplete="off" value="${escapeAttr(inviteCode)}">
        <p style="color:var(--muted); margin:4px 0 0; font-size:.9rem;">חבר המליץ? מזינים את הקוד שלו (TK-...). אין קוד? כתבו TK-START ומתחילים ניסיון חינם.</p>
      </div>
      <div class="field">
        <label>🔒 קוד הורים (4 ספרות)</label>
        <input id="pin1" type="password" inputmode="numeric" maxlength="4" autocomplete="off" style="width:7em; text-align:center; letter-spacing:.3em;" placeholder="••••">
        <input id="pin2" type="password" inputmode="numeric" maxlength="4" autocomplete="off" style="width:7em; text-align:center; letter-spacing:.3em;" placeholder="שוב">
        <p style="color:var(--muted); margin:4px 0 0; font-size:.9rem;">הקוד נדרש בכל כניסה למסכי הניהול, כדי שהילדים לא ייכנסו אליהם. בחרו קוד שהם לא מכירים.</p>
      </div>
    </div>`}

    <div class="card">
      <div class="field">
        <label>שם המשפחה</label>
        <input id="fam-name" type="text" placeholder="למשל: משפחת כהן" value="${escapeAttr(state.name)}">
      </div>
    </div>

    <div class="card">
      <h2>הילדים</h2>
      <div class="tk-say" style="margin-bottom:8px;"><img src="../assets/taktuki/s/focus.png" alt=""><p><b>לא מחויבים לרשימה!</b> בשלב הזה בוחרים משימות מוכנות וקובעים זמנים. אחר כך, במסך הניהול, אפשר להוסיף <b>משימות משלכם</b> ולהגדיר בחנות <b>הפתעות משלכם</b>.</p></div>
      <div id="kids-list"></div>
      <button class="btn secondary" id="add-kid-btn">+ הוספת ילד/ה</button>
    </div>

    <div class="tk-say"><img src="../assets/taktuki/s/wave.png" alt=""><p>לא חייבים להגדיר הכול עכשיו. במסך הניהול אפשר לשנות, להוסיף <b>משימות משלכם</b> ולהגדיר <b>הפתעות משלכם</b> בחנות.</p></div>
    ${familyId ? '' : `
    <label class="card" style="display:flex; gap:10px; align-items:flex-start; cursor:pointer;">
      <input type="checkbox" id="terms-ok" ${termsOk ? 'checked' : ''} style="width:22px; height:22px; flex:none; margin-top:2px;">
      <span>אני הורה או אפוטרופוס, קראתי ואני מאשר/ת את <a href="../terms/index.html" target="_blank">תנאי השימוש</a> ואת <a href="../privacy/index.html" target="_blank">מדיניות הפרטיות</a>.</span>
    </label>`}
    <button class="btn" id="save-btn" style="display:block; width:100%;">${familyId ? 'שמירה והמשך ←' : 'שמירה ומעבר לניהול ←'}</button>
    <nav class="nav-cards" aria-label="עוד מסכים">
      ${(familyId ? NAV_LINKS : NAV_LINKS.filter(l => l.blank)).map(l => `
      <a class="nav-card" href="${l.href}${!familyId && l.blank ? '?start' : ''}"${l.blank ? ' target="_blank"' : ''}>
        <span class="nav-ico" aria-hidden="true">${l.icon}</span>
        <span class="nav-txt"><strong>${l.title}</strong><span>${l.text}</span></span>
        <span class="nav-go" aria-hidden="true">←</span>
      </a>`).join('')}
    </nav>
    ${footHtml()}
  `;

  document.getElementById('fam-name').addEventListener('input', e => state.name = e.target.value);
  document.getElementById('invite-code')?.addEventListener('input', e => inviteCode = e.target.value);
  document.getElementById('add-kid-btn').addEventListener('click', () => {
    const kid = { id: null, name: '', photoUrl: '', selectedTasks: [], dailyBonus: 5 };
    state.kids.push(kid);
    openKids.add(kid);
    renderKids();
    document.querySelector('#kids-list .kid-panel:last-of-type')?.scrollIntoView({ block: 'start' });
  });
  document.getElementById('terms-ok')?.addEventListener('change', e => termsOk = e.target.checked);
  document.getElementById('save-btn').addEventListener('click', onSave);

  renderKids();
  welcomeOnce('setup-welcome');
}

function renderKids() {
  queueMicrotask(() => addHelp(app, 'setup'));
  const list = document.getElementById('kids-list');
  list.innerHTML = state.kids.map((kid, idx) => `
    <details class="card kid-panel" data-idx="${idx}" ${openKids.has(kid) ? 'open' : ''}>
      <summary>
        <span class="kid-avatar small">${kid.photoUrl ? `<img src="${kid.photoUrl}" alt="">` : '🙂'}</span>
        <span class="kid-title">${escapeAttr(kid.name) || 'ילד/ה חדש/ה'}</span>
        <span class="kid-count">${kid.selectedTasks.length} משימות</span>
      </summary>
      <div class="field">
        <label>שם הילד/ה</label>
        <input type="text" class="kid-name" data-idx="${idx}" value="${escapeAttr(kid.name)}" placeholder="למשל: נועה">
      </div>
      <div class="field">
        <label>תמונה</label>
        <div style="display:flex; align-items:center; gap:14px;">
          <div class="kid-avatar" style="width:70px;height:70px;font-size:1.8rem;">
            ${kid.photoUrl ? `<img src="${kid.photoUrl}" alt="">` : '🙂'}
          </div>
          <label class="file-btn">📷 ${kid.photoUrl ? 'החלפת תמונה' : 'הוספת תמונה'}<input type="file" accept="image/*" class="kid-photo-file" data-idx="${idx}"></label>
        </div>
      </div>

      <div class="field">
        <label>בחירת משימות (עד 15 משימות לכל ילד) + נקודות לכל משימה</label>
        <p style="color:var(--muted); margin:4px 0 0; font-size:.9rem;">אפשר גם להגדיר שעת נעילה: אם המשימה לא סומנה עד השעה הזאת, היא ננעלת לאותו יום (ואפשר לשחרר אותה ממסך ההורים). שדות ריקים = בלי נעילה. משימה שסומנה "רק הורים מסמנים" (למשל תרגול) הילד רואה אבל לא יכול לסמן: אתם מסמנים אותה במסך ההורים.</p>
        <div class="task-pick-grid" data-kid-idx="${idx}">
          ${TASK_CATALOG.map(t => {
            const picked = kid.selectedTasks.find(st => st.taskId === t.id);
            return `
              <div class="task-pick ${picked ? 'selected' : ''}" data-task="${t.id}" data-idx="${idx}">
                <div class="icon">${t.emoji}</div>
                <div class="name">${t.name}</div>
                ${picked ? `<label class="pts-box">⭐ נקודות<input type="number" class="task-points" data-task="${t.id}" data-idx="${idx}" value="${picked.points}" min="0"></label>
                  <div class="time-row">
                    <label class="parent-only"><input type="checkbox" class="task-parent" data-task="${t.id}" data-idx="${idx}" ${picked.parentOnly ? 'checked' : ''}> 👨‍👩‍👧 רק הורים מסמנים</label>
                    ${picked.parentOnly ? '' : `<label>🔒 ננעל בשעה
                      <input type="time" class="task-time" data-field="deadline" data-task="${t.id}" data-idx="${idx}" value="${picked.deadline || ''}">
                    </label>
                    <label>⚡ בונוס לזריזים עד
                      <span class="early">
                        <input type="time" class="task-time" data-field="earlyBy" data-task="${t.id}" data-idx="${idx}" value="${picked.earlyBy || ''}">
                        <input type="number" class="task-time" data-field="earlyBonus" data-task="${t.id}" data-idx="${idx}" value="${picked.earlyBonus || ''}" min="0" placeholder="+נק׳">
                      </span>
                    </label>`}
                  </div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div class="field">
        <label>בונוס נקודות ליום מלא</label>
        <input type="number" class="kid-bonus" data-idx="${idx}" value="${kid.dailyBonus}" min="0" style="max-width:120px;">
      </div>

      <button class="btn ghost remove-kid" data-idx="${idx}">הסרת ילד/ה</button>
    </details>
  `).join('') || '<p style="color:var(--muted)">עדיין לא נוספו ילדים.</p>';

  list.querySelectorAll('.kid-name').forEach(el => el.addEventListener('input', e => {
    state.kids[e.target.dataset.idx].name = e.target.value;
    e.target.closest('.kid-panel').querySelector('.kid-title').textContent = e.target.value || 'ילד/ה חדש/ה';
  }));
  list.querySelectorAll('.kid-panel').forEach(el => el.addEventListener('toggle', () => {
    const kid = state.kids[el.dataset.idx];
    if (el.open) openKids.add(kid); else openKids.delete(kid);
  }));
  list.querySelectorAll('.kid-photo-file').forEach(el => el.addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file) return;
    const idx = e.target.dataset.idx;
    try {
      state.kids[idx].photoUrl = await fileToResizedDataUrl(file, 400, 0.85);
      renderKids();
    } catch (err) {
      alert('שגיאה בטעינת התמונה: ' + err.message);
    }
  }));
  list.querySelectorAll('.kid-bonus').forEach(el => el.addEventListener('input', e => {
    state.kids[e.target.dataset.idx].dailyBonus = Number(e.target.value) || 0;
  }));
  list.querySelectorAll('.remove-kid').forEach(el => el.addEventListener('click', e => {
    const idx = Number(e.target.dataset.idx);
    const removed = state.kids[idx];
    if (removed.id) removedKidIds.push(removed.id);
    state.kids.splice(idx, 1);
    renderKids();
  }));
  list.querySelectorAll('.task-pick').forEach(el => el.addEventListener('click', e => {
    if (e.target.closest('input, .pts-box, .time-row')) return;
    const idx = Number(el.dataset.idx);
    const taskId = el.dataset.task;
    const kid = state.kids[idx];
    const existingPick = kid.selectedTasks.find(st => st.taskId === taskId);
    if (existingPick) {
      kid.selectedTasks = kid.selectedTasks.filter(st => st.taskId !== taskId);
    } else {
      if (kid.selectedTasks.length >= 15) {
        alert('ניתן לבחור עד 15 משימות לכל ילד.');
        return;
      }
      kid.selectedTasks.push({ taskId, points: 5 });
    }
    renderKids();
  }));
  list.querySelectorAll('.task-parent').forEach(el => el.addEventListener('change', e => {
    const { idx, task } = e.target.dataset;
    const pick = state.kids[Number(idx)].selectedTasks.find(st => st.taskId === task);
    if (!pick) return;
    // למשימת הורים אין שעת נעילה או בונוס זריזות
    if (e.target.checked) { pick.parentOnly = true; delete pick.deadline; delete pick.earlyBy; delete pick.earlyBonus; }
    else delete pick.parentOnly;
    renderKids();
  }));
  list.querySelectorAll('.task-time').forEach(el => el.addEventListener('input', e => {
    const { idx, task, field } = e.target.dataset;
    const pick = state.kids[Number(idx)].selectedTasks.find(st => st.taskId === task);
    if (!pick) return;
    const v = field === 'earlyBonus' ? (Number(e.target.value) || 0) : e.target.value;
    if (v) pick[field] = v; else delete pick[field];
  }));
  list.querySelectorAll('.task-points').forEach(el => el.addEventListener('input', e => {
    const idx = Number(e.target.dataset.idx);
    const taskId = e.target.dataset.task;
    const kid = state.kids[idx];
    const pick = kid.selectedTasks.find(st => st.taskId === taskId);
    if (pick) pick.points = Number(e.target.value) || 0;
  }));
}

async function onSave() {
  const isNew = !familyId; // משפחה חדשה ממשיכה למסך הניהול
  if (!familyId) {
    if (!inviteCode.trim()) { alert('נא להזין קוד הזמנה'); return; }
    try {
      const st = await checkInvite(inviteCode);
      if (st === 'missing') { alert('קוד ההזמנה לא נמצא. בדקו שהוקלד נכון.'); return; }
      if (st === 'used') { alert('קוד ההזמנה הזה כבר נוצל. אפשר לבקש קוד חדש.'); return; }
    } catch (err) {
      alert('לא הצלחנו לבדוק את הקוד: ' + err.message); return;
    }
  }
  let pinF = null;
  if (!familyId) {
    const p1 = document.getElementById('pin1').value, p2 = document.getElementById('pin2').value;
    if (!validPin(p1)) { alert('נא לבחור קוד הורים בן 4 ספרות'); return; }
    if (p1 !== p2) { alert('שני הקודים אינם זהים'); return; }
    pinF = await pinFields(p1);
  }
  if (!state.name.trim()) { alert('נא להזין שם משפחה'); return; }
  if (state.kids.length === 0) { alert('נא להוסיף לפחות ילד אחד'); return; }
  const unnamed = state.kids.find(kid => !kid.name.trim());
  if (unnamed) {
    openKids.add(unnamed);
    renderKids();
    alert('נא למלא שם לכל ילד');
    return;
  }

  if (isNew && !termsOk) { alert('כדי להמשיך צריך לאשר את תנאי השימוש ואת מדיניות הפרטיות'); document.getElementById('terms-ok').focus(); return; }

  const saveBtn = document.getElementById('save-btn');
  saveBtn.disabled = true;
  saveBtn.textContent = 'שומר...';

  try {
    if (!familyId) {
      // משפחה חדשה: קודם יוצרים את המשפחה, אח"כ מקשרים את המשתמש אליה,
      // ורק אז יוצרים ילדים (חייב להיות בסדר הזה בגלל ה-Security Rules).
      familyId = await createFamily(currentUser.uid, state.name.trim(), inviteCode, currentUser.email);
      await linkUserToFamily(currentUser.uid, familyId);
      try { await setParentPinDoc(familyId, pinF); markUnlocked(familyId); } catch { /* ייבחר בכניסה הראשונה לניהול */ }
    } else {
      await updateFamilyMeta(familyId, { name: state.name.trim() });
    }

    for (const kidId of removedKidIds) {
      await deleteKid(familyId, kidId);
    }
    for (const kid of state.kids) {
      const payload = {
        name: kid.name.trim(),
        photoUrl: kid.photoUrl || '',
        selectedTasks: kid.selectedTasks,
        dailyBonus: kid.dailyBonus,
      };
      if (kid.id) await updateKid(familyId, kid.id, payload);
      else await addKid(familyId, payload);
    }

    try { await updateFamilyMeta(familyId, { kidCount: state.kids.length }); } catch { /* למדידה בלבד */ }
    location.href = isNew ? '../admin/index.html' : '../index.html';
  } catch (err) {
    alert('שגיאה בשמירה: ' + err.message);
    saveBtn.disabled = false;
    saveBtn.textContent = isNew ? 'שמירה ומעבר לניהול ←' : 'שמירה והמשך ←';
  }
}

function escapeAttr(str) {
  return String(str || '').replace(/"/g, '&quot;');
}
