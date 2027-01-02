import { onAuthChange, getFamilyIdForUser, signInWithGoogle, signOutUser, showDeviceNotice } from '../js/auth.js';
import { getFamilyMeta, getKids, getKid, getDay, pointsOf, setHomeworkText, redeemPoints, setBlessingText, getRecentDays, setOrderStatus, buyItem, grantPoints, toggleTask, unlockTask, updateFamilyMeta, touchActivity, deleteMyFamily, listDeviceCodes, addDeviceCode, removeDevice, renameDevice, deviceLimitOf, redeemFamilyGoal, ensureRefCode, getDays } from '../js/db.js';
import { reportDates, kidReport } from '../js/report.js';
import { addHelp, welcomeOnce } from '../js/help.js';
import { BLESSINGS } from '../js/blessings.js';
import { referralCardHtml, shareText } from '../js/referral.js';
import { FAMILY_GOAL, PRIZE_MAX, familyGoalState } from '../js/familyGoal.js';
import { planBannerHtml, showPlanPopup } from '../js/plan.js';
import { tipCardHtml, bindTipCard } from '../js/tips.js';
import { heroHtml, footHtml, sayHtml, tkToast } from '../js/brand.js';
import { requireParentPin, changePinCardHtml, bindChangePin } from '../js/adminPin.js';
import { taskTimeState, deadlineMin, nowMin, fromMin } from '../js/taskTimer.js';
import { getCatalogTask } from '../js/taskCatalog.js';
import { SHOP_ITEMS, getShopItem } from '../js/shopCatalog.js';
import { mountAgent } from '../js/agent.js';
import { agentStatus, agentContext, interpret, runAction } from '../js/agentAdmin.js';

const app = document.getElementById('app');
app.innerHTML = '<p style="text-align:center; margin-top:60px;">טוען...</p>';

let familyId = null;
const debounceTimers = {};
const openKids = new Set(); // חלוניות ילדים פתוחות, נשמר בין רינדורים
let agentCard = null; // עוזר הפקודות: נבנה פעם אחת ונשמר בין רינדורים, כדי שהתשובה לא תיעלם

onAuthChange(async (user) => {
  if (!user) {
    showSignIn();
    return;
  }
  if (user.isAnonymous) return showDeviceNotice(app);
  familyId = await getFamilyIdForUser(user.uid);
  if (!familyId) {
    location.href = '../setup/index.html';
    return;
  }
  render(user);
});

function showSignIn() {
  app.innerHTML = `
    <div style="text-align:center; max-width:560px; margin:24px auto; padding:0 16px;">
      ${heroHtml({ mascot: 'wave', badge: 'ניהול להורים', title: 'כניסת הורים', sub: 'מתחברים עם חשבון Google של המשפחה.' })}
      <button class="btn" id="google-signin">התחברות עם Google</button>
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

// חיסכון בקריאות Firestore: טוענים הכול פעם אחת בכניסה (משפחה, ילדים, והיום של כל ילד).
// אחרי פעולה מרעננים רק את הילד שהשתנה (2 קריאות) ומציירים מחדש מהזיכרון, בלי רשת.
let state = { family: null, kids: [], days: {}, weeks: {}, devices: [], newCode: null };

const NAV_LINKS = [
  { href: '../setup/index.html', icon: '👨‍👩‍👧', title: 'ילדים ומשימות',
    text: 'הוספת ילד, שם ותמונה, בחירת המשימות היומיות של כל ילד, הנקודות והבונוס.',
    need: 'כשרוצים לשנות מה כל ילד צריך לעשות.' },
  { href: '../catalog/index.html', icon: '🛍️', title: 'חנות הפרסים ומשימות משלי',
    text: 'עריכת הפרסים בחנות ומחיריהם, והוספת משימות שלא קיימות ברשימה.',
    need: 'כשרוצים להתאים את הפרסים והמשימות למשפחה שלכם.' },
  { href: '../shop/print.html', icon: '🖨️', title: 'מחירון להדפסה', blank: true,
    text: 'דף מעוצב עם כל הפרסים והמחירים, להדפסה ולתלייה בבית.',
    need: 'כדי שהילדים יראו למה הם חוסכים גם בלי המסך.' },
  { href: '../about/index.html', icon: 'ℹ️', title: 'איך משתמשים',
    text: 'מדריך קצר: צעדים ראשונים, מה יש באפליקציה וחיבור טאבלט של הילדים.',
    need: 'כשמתחילים, או כשמשהו לא ברור.' },
];

async function render(user) {
  app.innerHTML = '<p style="text-align:center; margin-top:60px;">טוען...</p>';
  const family0 = await getFamilyMeta(familyId);
  await requireParentPin(app, familyId, family0);
  app.innerHTML = '<p style="text-align:center; margin-top:60px;">טוען...</p>';
  const [family, kids] = await Promise.all([getFamilyMeta(familyId), getKids(familyId)]);
  const dayList = await Promise.all(kids.map(k => getDay(familyId, k.id)));
  const devices = await listDeviceCodes(familyId).catch(() => []);
  state = { family, kids, days: Object.fromEntries(kids.map((k, i) => [k.id, dayList[i]])), weeks: {}, devices, newCode: null };
  touchActivity(familyId, family, user.email);
  if (family && !family.refCode) family.refCode = await ensureRefCode(familyId).catch(() => undefined);
  draw(user);
  showPlanPopup(family);
  agentStatus().then(quota => { if (quota) { agentCard = createAgentCard(user, quota); draw(user); } });
}

// הדוח נטען רק כשפותחים אותו (7 קריאות לכל ילד), ונשאר בזיכרון עד סוף השבוע
let reportCard;
function mountReport() {
  const slot = document.getElementById('report-slot');
  if (!slot || !state.kids.length) return;
  const dates = reportDates();
  if (reportCard?.dataset.week !== dates[0]) reportCard = createReportCard(dates);
  slot.replaceWith(reportCard);
}

const shortDate = s => new Date(s + 'T12:00').toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });

function createReportCard(dates) {
  const el = document.createElement('details');
  el.className = 'card kid-panel adm report';
  el.dataset.id = 'report';
  el.dataset.week = dates[0];
  el.innerHTML = `<summary><span class="kid-title">📋 הדוח השבועי<small class="rep-range">${shortDate(dates[0])} עד ${shortDate(dates[6])}</small></span></summary><div></div>`;
  const body = el.lastElementChild;
  let loaded = false;
  el.addEventListener('toggle', async () => {
    if (!el.open || loaded) return;
    loaded = true;
    body.innerHTML = '<p>מכין את הדוח...</p>';
    try {
      const reports = await Promise.all(state.kids.map(async k => kidReport(await getKid(familyId, k.id), await getDays(familyId, k.id, dates), dates)));
      body.innerHTML = reportHtml(reports, dates);
      body.querySelector('[data-print]').addEventListener('click', () => {
        printReport(body, reports.length);
      });
    } catch (err) {
      console.error(err);
      loaded = false;
      body.innerHTML = '<p>הדוח לא נטען. סגרו ופתחו שוב.</p>';
    }
  });
  return el;
}

// להדפסה: עותק של הדוח ישירות תחת body, וכל השאר לא מודפס (הסתרה רגילה השאירה עמודים ריקים).
// עד 6 ילדים: מקטינים לפי הצורך כך שהכול נכנס בדף אחד. יותר מזה: גולש לדף הבא.
// העותק נשאר בדף (מוסתר) כי בחלק מהטלפונים afterprint מגיע לפני שהתצוגה לדפוס נבנית.
const PRINT_PAGE_PX = 960; // גובה A4 / Letter פחות שוליים
function printReport(body, kidCount) {
  document.getElementById('print-sheet')?.remove();
  const sheet = document.createElement('div');
  sheet.id = 'print-sheet';
  sheet.innerHTML = body.innerHTML;
  sheet.querySelectorAll('button').forEach(b => b.remove());
  document.body.append(sheet);
  document.body.classList.add('printing-report');
  if (kidCount <= 6 && sheet.scrollHeight > PRINT_PAGE_PX) sheet.style.zoom = (PRINT_PAGE_PX / sheet.scrollHeight).toFixed(3);
  window.print();
}

function reportHtml(reports, dates) {
  const total = f => reports.reduce((n, r) => n + r[f], 0);
  const tile = (n, label) => `<div class="rep-tile"><b>${n}</b><span>${label}</span></div>`;
  const line = (label, n) => n ? `<li>${label}: <b>${n}</b></li>` : '';
  return `
    <h3 class="rep-title">${esc(state.family?.name || 'המשפחה שלנו')} · ${shortDate(dates[0])} עד ${shortDate(dates[6])}</h3>
    <div class="rep-tiles">${tile(total('done'), 'משימות בוצעו')}${tile(total('earned'), 'נקודות נצברו')}${tile(total('spent'), 'נקודות נוצלו')}</div>
    ${reports.map(r => `
      <section class="rep-kid">
        <h4>${esc(r.name)}</h4>
        ${r.activeDays ? `<p>${r.done} משימות ב-${r.activeDays} ימים פעילים (${r.percent}%)</p>` : '<p>לא סומנה אף משימה בשבוע הזה.</p>'}
        <div class="rep-tiles">${tile(r.earned, 'צבר')}${tile(r.spent, 'הוציא')}</div>
        <ul>${line('ממשימות', r.fromTasks)}${line('בונוסים על משימות', r.bonus)}${line('בונוס מההורים', r.granted)}${line('מימוש או הורדה ידנית', r.redeemed)}
          ${r.bought.map(b => `<li>קנה ${esc(b.name)}: <b>${b.cost}</b></li>`).join('')}</ul>
        ${r.hard.length ? `<p class="rep-sub">מה היה מאתגר</p><ul>${r.hard.map(h => `<li>${esc(h.name)}: ${h.done} מתוך ${r.activeDays}</li>`).join('')}</ul>`
          : r.activeDays ? '<p class="rep-sub">כל המשימות בוצעו בכל הימים הפעילים. כל הכבוד!</p>' : ''}
      </section>`).join('')}
    <button type="button" class="btn rep-print" data-print>🖨️ הדפסה / שמירה כ-PDF</button>`;
}

function voiceCardHtml(family) {
  const hour = family?.remindHour ?? 19;
  return `
    <div class="card">
      <h2>🔊 הקול של תקתוקי</h2>
      <label style="display:flex; gap:10px; align-items:center; cursor:pointer;">
        <input type="checkbox" id="voice-on" ${family?.voiceOff ? '' : 'checked'} style="width:22px; height:22px; flex:none;">
        <span>תקתוקי מדבר במסך הילדים</span>
      </label>
      <label for="remind-hour" style="display:block; margin-top:12px;">תזכורת ערב על משימות שלא סומנו</label>
      <select id="remind-hour" style="max-width:220px;">
        <option value="0" ${hour ? '' : 'selected'}>בלי תזכורת</option>
        ${[14, 15, 16, 17, 18, 19, 20, 21, 22].map(h => `<option value="${h}" ${h === hour ? 'selected' : ''}>משעה ${h}:00</option>`).join('')}
      </select>
      <p id="voice-msg" role="status" style="color:#c0392b; margin:6px 0 0;"></p>
    </div>`;
}

function bindVoice() {
  const save = async patch => {
    const msg = document.getElementById('voice-msg');
    try {
      await updateFamilyMeta(familyId, patch);
      state.family = { ...state.family, ...patch };
      msg.textContent = '';
      tkToast('נשמר!');
    } catch (err) { console.error(err); msg.textContent = 'לא נשמר. בדקו את האינטרנט ונסו שוב.'; }
  };
  document.getElementById('voice-on')?.addEventListener('change', e => save({ voiceOff: !e.target.checked }));
  document.getElementById('remind-hour')?.addEventListener('change', e => save({ remindHour: Number(e.target.value) }));
}

// כל לחיצה מביאה את המשפט הבא ושומרת אותו, כמו הקלדה
let blessingIdx = Math.floor(Math.random() * BLESSINGS.length);
function bindBlessingIdea() {
  document.getElementById('blessing-idea')?.addEventListener('click', () => {
    const box = document.getElementById('blessing-text');
    blessingIdx = (blessingIdx + 1) % BLESSINGS.length;
    box.value = BLESSINGS[blessingIdx];
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function createAgentCard(user, quota) {
  const el = document.createElement('details');
  el.className = 'card kid-panel adm';
  el.dataset.id = 'agent';
  el.innerHTML = '<summary><span class="kid-title">💬 תנו לתקתוקי לעבוד בשבילכם</span></summary><div></div>';
  const first = state.kids[0]?.name || '';
  mountAgent(el.lastElementChild, {
    getContext: () => agentContext(state),
    interpret,
    quota,
    chips: [
      { label: '✓ סימון משימה', text: `תסמן ל${first} ` },
      { label: '⏱️ טיימר', text: `תפעיל ל${first} טיימר 10 דקות על ` },
      { label: '⭐ נקודות', text: `תוסיף 5 נקודות ל${first}` },
      { label: '📚 שיעורי בית', text: `תרשום ל${first} שיעורי בית: ` },
      { label: '🛍️ חנות', text: `תן ל${first} ` },
    ],
    execute: async a => {
      await runAction(familyId, a);
      if (a.kidId) await refreshKid(a.kidId, a.type === 'task' || a.type === 'undo');
      else state.family = await getFamilyMeta(familyId);
      draw(user);
    },
  });
  return el;
}

// ---------- מכשירי ילדים (חיבור בקוד, בלי חשבון Google) ----------
const devExpired = d => !d.boundUid && (d.expiresAt?.toMillis?.() ?? 0) < Date.now();
function goalCardHtml(family) {
  const g = familyGoalState(family?.familyPoints);
  return `
    <div class="card">
      <h2>🏡 היעד המשפחתי</h2>
      <p style="color:var(--muted); margin-top:0;">כל ${FAMILY_GOAL} נקודות משפחתיות הן פרס לכל הבית. אתם קובעים מה הפרס.</p>
      <label for="family-prize">מה הפרס?</label>
      <input id="family-prize" type="text" maxlength="${PRIZE_MAX}" placeholder="למשל: ערב מדורה, ערב סרט, טאבון בחוץ, מסעדה" value="${esc(family?.familyPrize || '')}">
      <p id="prize-msg" style="color:#c0392b; margin:4px 0 0;"></p>
      <div class="goal-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${FAMILY_GOAL}" aria-valuenow="${Math.min(g.total, FAMILY_GOAL)}"><span style="width:${g.percent}%"></span></div>
      <p><strong>${g.ready
        ? `🎉 הגעתם ליעד!${g.ready > 1 ? ` ${g.ready} פרסים מחכים.` : ''} נצברו ${g.total} נקודות`
        : `${g.total} מתוך ${FAMILY_GOAL} · חסרות ${g.missing}`}</strong></p>
      ${g.ready ? sayHtml('cheer', 'כל הכבוד לכל הבית! הפרס מחכה לכם.') : ''}
      <button class="btn" id="goal-redeem" ${g.ready ? '' : 'disabled'}>מימוש ${FAMILY_GOAL} נקודות 🎉</button>
      ${g.ready ? `<p style="color:var(--muted); margin-bottom:0;">אחרי המימוש יישארו ${g.total - FAMILY_GOAL} נקודות לפרס הבא.</p>` : ''}
    </div>`;
}

function bindGoal(user) {
  const input = document.getElementById('family-prize');
  input.addEventListener('input', () => {
    state.family = { ...state.family, familyPrize: input.value };
    clearTimeout(debounceTimers.prize);
    debounceTimers.prize = setTimeout(async () => {
      const msg = document.getElementById('prize-msg');
      try { await updateFamilyMeta(familyId, { familyPrize: input.value.trim() }); if (msg) msg.textContent = '';
        if (input.value.trim()) tkToast('הפרס נשמר!'); }
      catch (err) { console.error(err); if (msg) msg.textContent = 'הפרס לא נשמר. בדקו את האינטרנט ונסו שוב.'; }
    }, 600);
  });
  const btn = document.getElementById('goal-redeem');
  btn.addEventListener('click', async () => {
    if (!confirm(`לממש את הפרס המשפחתי? יירדו ${FAMILY_GOAL} נקודות משפחתיות.`)) return;
    btn.disabled = true;
    try {
      state.family = { ...state.family, familyPoints: await redeemFamilyGoal(familyId) };
      draw(user);
      tkToast('תיקתקתם! זמן לפרס המשפחתי 🎉');
    } catch (err) {
      btn.disabled = false;
      alert(err.message === 'not-enough' ? 'אין מספיק נקודות משפחתיות.' : 'השמירה נכשלה: ' + err.message);
    }
  });
}

function devicesCardHtml(family) {
  const limit = deviceLimitOf(family);
  const rows = state.devices.map(d => {
    const status = d.boundUid ? '<b style="color:#1e8449">✓ מחובר</b>'
      : devExpired(d) ? '<span style="color:#c0392b">פג תוקף (אפשר למחוק וליצור קוד חדש)</span>'
      : `ממתין לחיבור · קוד: <b class="num" dir="ltr" style="letter-spacing:.12em">${esc(d.code)}</b>`;
    return `<div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center; padding:8px 0; border-top:1px solid #eee;">
      <div style="flex:1; min-width:180px;"><b>${esc(d.name || 'מכשיר')}</b><br><small>${status}</small></div>
      <button class="btn ghost" data-dev-rename="${esc(d.code)}">✏️ שם</button>
      <button class="btn ghost" data-dev-del="${esc(d.code)}">${d.boundUid ? '⛔ ניתוק' : '🗑️ מחיקה'}</button>
    </div>`;
  }).join('');
  const nc = state.newCode;
  return `<div class="card" id="devices-card">
    <h2>📱 מכשירי ילדים</h2>
    <p style="color:var(--muted); margin-top:0;">טאבלט או טלפון של ילד מתחבר בקוד, בלי חשבון Google של ההורים. אפשר עד ${limit} מכשירים; ניתוק מנתק את המכשיר מיד.</p>
    ${nc ? `<div style="background:#eafaf1; border:2px solid #1e8449; border-radius:12px; padding:12px; margin:8px 0; text-align:center;">
      <div>הקוד של <b>${esc(nc.name)}</b> (תקף 24 שעות, למכשיר אחד):</div>
      <div class="num" dir="ltr" style="font-size:2rem; font-weight:800; letter-spacing:.15em; margin:6px 0;">${esc(nc.code)}</div>
      <div style="font-size:.9rem;">במכשיר של הילד פותחים את <b dir="ltr">${esc(location.origin + location.pathname.replace(/admin\/.*$/, ''))}</b> ומקלידים את הקוד.</div>
    </div>` : ''}
    <div id="dev-list">${rows || sayHtml('message', 'עדיין אין מכשירים. נחבר את הטאבלט של הילדים?')}</div>
    <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:10px;">
      <input id="dev-name" type="text" maxlength="30" placeholder="למי המכשיר? (למשל: הטאבלט של דני)" style="flex:1; min-width:200px;">
      <button class="btn" id="dev-add">➕ הוספת מכשיר</button>
    </div>
  </div>`;
}
function bindDevices(user) {
  const reload = async () => { state.devices = await listDeviceCodes(familyId).catch(() => state.devices); draw(user); };
  const listCodes = () => state.family?.deviceCodes || [];
  document.getElementById('dev-add')?.addEventListener('click', async () => {
    const name = document.getElementById('dev-name').value.trim();
    if (!name) return alert('כתבו למי המכשיר, למשל "הטאבלט של דני".');
    const known = new Set(state.devices.map(d => d.code));
    // מפנים מקום: קודים שפג תוקפם ולא מומשו, וקודים ברשימה בלי מסמך
    const purge = [...state.devices.filter(devExpired).map(d => d.code), ...listCodes().filter(c => !known.has(c))];
    const active = listCodes().filter(c => !purge.includes(c)).length;
    if (active >= deviceLimitOf(state.family)) return alert(`אפשר עד ${deviceLimitOf(state.family)} מכשירים. כדי להוסיף עוד, נתקו מכשיר קיים או פנו אלינו.`);
    const btn = document.getElementById('dev-add'); btn.disabled = true;
    try {
      const code = await addDeviceCode(familyId, name, listCodes(), purge);
      state.family.deviceCodes = [...listCodes().filter(c => !purge.includes(c)), code];
      state.newCode = { code, name };
      await reload();
    } catch (err) { btn.disabled = false; alert('לא הצלחנו ליצור קוד: ' + err.message); }
  });
  document.querySelectorAll('[data-dev-del]').forEach(b => b.addEventListener('click', async () => {
    const d = state.devices.find(x => x.code === b.dataset.devDel); if (!d) return;
    if (!confirm(d.boundUid ? `לנתק את "${d.name}"? המכשיר יחזור למסך הקוד.` : `למחוק את הקוד של "${d.name}"?`)) return;
    try {
      await removeDevice(familyId, d, listCodes());
      state.family.deviceCodes = listCodes().filter(c => c !== d.code);
      state.newCode = null;
      await reload();
    } catch (err) { alert('הפעולה נכשלה: ' + err.message); }
  }));
  document.querySelectorAll('[data-dev-rename]').forEach(b => b.addEventListener('click', async () => {
    const d = state.devices.find(x => x.code === b.dataset.devRename); if (!d) return;
    const n = prompt('שם המכשיר:', d.name || ''); if (n === null || !n.trim()) return;
    try { await renameDevice(d.code, n); await reload(); } catch (err) { alert('לא נשמר: ' + err.message); }
  }));
}

// רענון ילד אחד אחרי פעולה. withFamily: כשהפעולה יכולה לשנות את המונה המשפחתי (בונוס יום מלא).
async function refreshKid(kidId, withFamily = false) {
  const [kid, day, family] = await Promise.all([
    getKid(familyId, kidId),
    getDay(familyId, kidId),
    withFamily ? getFamilyMeta(familyId) : Promise.resolve(state.family),
  ]);
  const i = state.kids.findIndex(k => k.id === kidId);
  if (kid && i >= 0) state.kids[i] = kid;
  state.days[kidId] = day;
  delete state.weeks[kidId];
  state.family = family;
}

function draw(user) {
  const scrollY = window.scrollY;
  queueMicrotask(() => bindTipCard(family));
  queueMicrotask(() => document.getElementById('ref-copy')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(shareText(state.family.refCode)); tkToast('הועתק! אפשר להדביק בסטטוס'); }
    catch { prompt('העתיקו את הטקסט:', shareText(state.family.refCode)); }
  })); // פעולה לא מקפיצה לראש העמוד
  const { family, kids } = state;

  const outOfStock = new Set(family?.outOfStock || []);
  const kidCards = kids.map(kid => kidCardHtml(kid, outOfStock));

  app.innerHTML = `
    ${heroHtml({ mascot: 'wave', badge: 'ניהול להורים', title: esc(family?.name || 'המשפחה שלנו'), sub: 'כיף שבאתם. כאן מנהלים את היום של הילדים.', top: `<span>${new Date().toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}<br><bdi>${esc(user.email)}</bdi></span><button type="button" class="tk-hero-action" id="signout-btn">התנתקות</button>` })}
    <p style="margin:0 0 8px"><a class="btn ghost" href="../index.html">‹ למסך הילדים</a></p>
    ${planBannerHtml(family)}
    <div id="agent-slot"></div>
    ${tipCardHtml(family)}
    ${kidCards.join('') || `<div class="card">${sayHtml('idle', 'עדיין אין כאן ילדים. מוסיפים אותם ב"ילדים ומשימות" שבתחתית הדף.')}</div>`}

    ${stockHtml(outOfStock)}

    <div class="card">
      <h2>מילה מאבא ואמא 💌</h2>
      <p style="color:var(--muted); margin-top:0;">מוצג לכל הילדים במסך הראשי.</p>
      <textarea id="blessing-text" rows="3" placeholder="למשל: אנחנו גאים בכם היום! ❤️">${esc(family?.blessingText || '')}</textarea>
      <button type="button" class="btn ghost" id="blessing-idea">✨ הציעו לי משפט</button>
    </div>

    <div id="report-slot"></div>

    ${goalCardHtml(family)}

    ${voiceCardHtml(family)}

    ${devicesCardHtml(family)}

    ${referralCardHtml(family?.refCode)}

    ${changePinCardHtml()}

    <details class="card" style="border:1px solid #f1c0c0;">
      <summary style="cursor:pointer; color:#c0392b; font-weight:700;">🗑️ מחיקת המשפחה והנתונים</summary>
      <p style="color:var(--muted)">מוחק לצמיתות את המשפחה, הילדים, התמונות, הנקודות וההיסטוריה. אי אפשר לשחזר.</p>
      <input id="del-confirm" type="text" placeholder="כדי לאשר, הקלידו את שם המשפחה">
      <button class="btn ghost" id="del-family" style="margin-top:8px;" disabled>מחיקה סופית</button>
    </details>

    <nav class="nav-cards" aria-label="עוד מסכים">
      <h2>עוד באפשרותכם</h2>
      ${NAV_LINKS.map(l => `
      <a class="nav-card" href="${l.href}"${l.blank ? ' target="_blank"' : ''}>
        <span class="nav-ico" aria-hidden="true">${l.icon}</span>
        <span class="nav-txt"><strong>${l.title}</strong><span>${l.text}</span><em>${l.need}</em></span>
        <span class="nav-go" aria-hidden="true">←</span>
      </a>`).join('')}
    </nav>
    ${footHtml()}
  `;

  mountReport();


  if (agentCard) document.getElementById('agent-slot').replaceWith(agentCard);
  addHelp(app);
  welcomeOnce();
  bindBlessingIdea();
  bindVoice();
  window.scrollTo(0, scrollY);
  document.getElementById('signout-btn').addEventListener('click', () => signOutUser());

  // מחיקת משפחה: דורש הקלדת שם המשפחה ואישור נוסף
  bindChangePin(familyId, f => Object.assign(state.family, f));
  bindDevices(user);
  const delInput = document.getElementById('del-confirm'), delBtn = document.getElementById('del-family');
  delInput.addEventListener('input', () => { delBtn.disabled = !delInput.value.trim() || delInput.value.trim() !== (family?.name || '').trim(); });
  delBtn.addEventListener('click', async () => {
    if (!confirm('למחוק לצמיתות את המשפחה וכל הנתונים שלה? אי אפשר לשחזר.')) return;
    delBtn.disabled = true; delBtn.textContent = 'מוחק...';
    try {
      await deleteMyFamily(familyId, user.uid);
      try { localStorage.removeItem('fid:' + user.uid); } catch {}
      alert('המשפחה נמחקה.');
      location.href = '../welcome/index.html';
    } catch (err) {
      delBtn.disabled = false; delBtn.textContent = 'מחיקה סופית';
      alert('המחיקה נכשלה: ' + err.message);
    }
  });

  // מלאי בחנות: מסמנים כמה פריטים ומעדכנים את כולם בבת אחת
  const picks = [...app.querySelectorAll('.stock-pick')];
  const stockBtns = [...app.querySelectorAll('[data-stock-act]')];
  const syncStockBtns = () => { const none = !picks.some(p => p.checked); stockBtns.forEach(b => b.disabled = none); };
  picks.forEach(p => p.addEventListener('change', syncStockBtns));
  app.querySelectorAll('[data-stock-select]').forEach(btn => btn.addEventListener('click', () => {
    picks.forEach(p => p.checked = btn.dataset.stockSelect === 'all');
    syncStockBtns();
  }));
  stockBtns.forEach(btn => btn.addEventListener('click', async () => {
    const next = new Set(outOfStock);
    picks.filter(p => p.checked).forEach(p => btn.dataset.stockAct === 'out' ? next.add(p.value) : next.delete(p.value));
    stockBtns.forEach(b => b.disabled = true);
    try {
      await updateFamilyMeta(familyId, { outOfStock: [...next] });
      state.family = { ...state.family, outOfStock: [...next] };
      draw(user);
    } catch (err) {
      syncStockBtns();
      alert('השמירה נכשלה: ' + err.message);
    }
  }));

  app.querySelectorAll('.kid-panel, .adm-timed').forEach(el => el.addEventListener('toggle', () => {
    if (el.open) openKids.add(el.dataset.id); else openKids.delete(el.dataset.id);
  }));

  bindGoal(user);

  const blessingTa = document.getElementById('blessing-text');
  blessingTa.addEventListener('input', () => {
    state.family = { ...state.family, blessingText: blessingTa.value };
    clearTimeout(debounceTimers.blessing);
    debounceTimers.blessing = setTimeout(() => setBlessingText(familyId, blessingTa.value), 600);
  });

  app.querySelectorAll('[data-order-act]').forEach(btn => btn.addEventListener('click', async () => {
    const { kid: kidId, order, orderAct } = btn.dataset;
    const kid = kids.find(k => k.id === kidId);
    const o = (kid?.shopOrders || []).find(x => x.id === order);
    if (!o) return;
    if (orderAct === 'cancelled' && !confirm(`לבטל את ${o.name} ולהחזיר ל${kid.name} ${o.cost} נקודות?`)) return;
    btn.disabled = true;
    try {
      await setOrderStatus(familyId, kidId, order, orderAct);
      await refreshKid(kidId);
      draw(user);
    } catch (err) {
      btn.disabled = false;
      alert('השמירה נכשלה: ' + err.message);
    }
  }));

  // משימות עם שעת נעילה: שחרור להיום, הארכה ברבע שעה, או סימון כבוצע
  app.querySelectorAll('[data-tt-act]').forEach(btn => btn.addEventListener('click', async () => {
    const { kid: kidId, task: taskId, ttAct } = btn.dataset;
    const kid = kids.find(k => k.id === kidId);
    const task = (kid?.selectedTasks || []).find(t => t.taskId === taskId);
    if (!task) return;
    btn.disabled = true;
    try {
      if (ttAct === 'open') await unlockTask(familyId, kidId, taskId, 'open');
      else if (ttAct === 'lock') await unlockTask(familyId, kidId, taskId, fromMin(Math.floor(nowMin())));
      else if (ttAct === 'timer') {
        const mins = Math.floor(Number(document.getElementById(`tt-min-${kidId}-${taskId}`).value));
        if (!mins || mins < 1) { btn.disabled = false; return alert('נא להזין כמה דקות.'); }
        await unlockTask(familyId, kidId, taskId, fromMin(Math.ceil(nowMin()) + mins));
      } else if (ttAct === 'undo') {
        if (!confirm(`לבטל את הסימון? הנקודות על המשימה (וגם בונוס יום מלא, אם ניתן) יירדו מ${kid.name}.`)) { btn.disabled = false; return; }
        await toggleTask(familyId, kidId, taskId, false, undefined, { byParent: true });
      } else if (ttAct === 'done') {
        if (!confirm(`לסמן ש${kid.name} ביצע/ה את המשימה ולתת את הנקודות?`)) { btn.disabled = false; return; }
        await toggleTask(familyId, kidId, taskId, true, undefined, { byParent: true });
      }
      await refreshKid(kidId, ttAct === 'done' || ttAct === 'undo');
      draw(user);
    } catch (err) {
      btn.disabled = false;
      alert('השמירה נכשלה: ' + err.message);
    }
  }));

  kids.forEach(kid => {
    const ta = document.getElementById('hw-' + kid.id);
    app.querySelectorAll(`[data-week="${kid.id}"]`).forEach(b => b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        state.weeks[kid.id] = await getRecentDays(familyId, kid.id, 7);
        draw(user);
      } catch (err) {
        b.disabled = false;
        alert('הטעינה נכשלה: ' + err.message);
      }
    }));
    ta.addEventListener('input', () => {
      state.days[kid.id] = { ...state.days[kid.id], homeworkText: ta.value };
      clearTimeout(debounceTimers[kid.id]);
      debounceTimers[kid.id] = setTimeout(() => setHomeworkText(familyId, kid.id, ta.value), 600);
    });

    const redeemBtn = document.getElementById('redeem-' + kid.id);
    const amountInput = document.getElementById('redeem-amount-' + kid.id);
    const itemSelect = document.getElementById('redeem-item-' + kid.id);
    const hint = document.getElementById('redeem-hint-' + kid.id);
    const hintDefault = hint.textContent;
    // מראה מראש כמה יישאר לילד אחרי ההורדה
    const updateHint = () => {
      const amount = Math.floor(Number(amountInput.value));
      const available = Number(amountInput.max) || 0;
      if (!amount) { hint.textContent = hintDefault; hint.classList.remove('bad'); return; }
      const left = available - amount;
      hint.textContent = left >= 0
        ? `יורדות ${amount} נקודות · יישארו ל${kid.name} ${left} נקודות`
        : `ליתרה של ${kid.name} יש רק ${available} נקודות (חסרות ${-left})`;
      hint.classList.toggle('bad', left < 0);
    };
    amountInput.addEventListener('input', updateHint);
    itemSelect.addEventListener('change', () => {
      const it = getShopItem(itemSelect.value);
      amountInput.value = it ? it.cost : '';
      updateHint();
    });

    const grantInput = document.getElementById('grant-amount-' + kid.id);
    const grantBtn = document.getElementById('grant-' + kid.id);
    app.querySelectorAll(`[data-grant-quick="${kid.id}"]`).forEach(b =>
      b.addEventListener('click', () => { grantInput.value = b.dataset.n; }));
    grantBtn.addEventListener('click', async () => {
      const amount = Math.floor(Number(grantInput.value));
      if (!amount || amount < 1) return alert('נא להזין כמה נקודות להוסיף.');
      if (amount > 1000 && !confirm(`${amount} נקודות זה הרבה. להמשיך?`)) return;
      if (!confirm(`להוסיף ל${kid.name} ${amount} נקודות בונוס?`)) return;
      grantBtn.disabled = true;
      try {
        await grantPoints(familyId, kid.id, amount);
        await refreshKid(kid.id);
        draw(user);
        tkToast(`${amount} נקודות בונוס ל${kid.name}!`);
      } catch (err) {
        grantBtn.disabled = false;
        alert('השמירה נכשלה: ' + err.message);
      }
    });
    redeemBtn.addEventListener('click', async () => {
      const it = getShopItem(itemSelect.value);
      // נבחרה הפתעה מהחנות והסכום לא שונה ידנית: נרשם גם בהיסטוריה ("נמסר לאחרונה")
      if (it && Number(amountInput.value) === it.cost) {
        if (!confirm(`לקנות ל${kid.name} ${it.name} ב-${it.cost} נקודות?`)) return;
        redeemBtn.disabled = true;
        try {
          const { order } = await buyItem(familyId, kid.id, it.id);
          await setOrderStatus(familyId, kid.id, order.id, 'delivered');
          await refreshKid(kid.id);
          draw(user);
          tkToast(`${it.name} ל${kid.name}. תתחדשו!`, 'gift');
        } catch (err) {
          redeemBtn.disabled = false;
          alert(err.message === 'not-enough' ? `ליתרה של ${kid.name} אין מספיק נקודות.` : 'השמירה נכשלה: ' + err.message);
        }
        return;
      }
      const amount = Math.floor(Number(amountInput.value));
      const available = Number(amountInput.max) || 0;
      if (!amount || amount < 1) {
        alert('נא להזין כמה נקודות להוריד (המחיר של התגמול).');
        return;
      }
      if (amount > available) {
        alert(`ליתרה של ${kid.name} יש רק ${available} נקודות.`);
        return;
      }
      if (confirm(`להוריד ${amount} נקודות מהיתרה של ${kid.name}? יישארו ${available - amount}.`)) {
        await redeemPoints(familyId, kid.id, amount);
        await refreshKid(kid.id);
        draw(user);
        tkToast(`התגמול של ${kid.name} נרשם`, 'gift');
      }
    });
  });
}

// גרף השבוע לא נטען אוטומטית (7 קריאות לכל ילד); נטען רק בלחיצה על "הצגת השבוע האחרון".
function weekHtml(kid, week) {
  const ids = (kid.selectedTasks || []).map(t => t.taskId);
  const dayNames = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
  const bars = week.map((d, i) => {
    const done = ids.filter(id => d.completed?.[id]).length;
    const pct = ids.length ? Math.round((done / ids.length) * 100) : 0;
    const wd = dayNames[new Date(d.date + 'T12:00').getDay()];
    return `<div class="wk-day${i === week.length - 1 ? ' today' : ''}" title="${done}/${ids.length}">
        <div class="wk-bar"><span style="height:${pct}%" class="${pct === 100 ? 'full' : ''}"></span></div>
        <div class="wk-lbl">${wd}</div>
      </div>`;
  }).join('');
  return `<div class="wk-row">${bars}</div>`;
}

function kidCardHtml(kid, outOfStock) {
  const day = state.days[kid.id] || { completed: {}, homeworkText: '' };
  const points = pointsOf(kid);
  const week = state.weeks[kid.id];
  const pending = (kid.shopOrders || []).filter(o => o.status === 'pending').length;
  return `
    <details class="card kid-panel adm" data-id="${kid.id}" ${openKids.has(kid.id) ? 'open' : ''}>
      <summary>
        <span class="kid-avatar small">${kid.photoUrl ? `<img src="${esc(kid.photoUrl)}" alt="">` : '🙂'}</span>
        <span class="kid-title">${esc(kid.name)}</span>
        <span class="kid-count">${pending ? `🛍️ ${pending} למסירה · ` : ''}🎁 ${points.redeemable}</span>
      </summary>
      <div class="week" data-week-box="${kid.id}">
        ${week ? `<div class="week-title">השבוע האחרון</div>${weekHtml(kid, week)}`
               : `<button class="chip-btn" data-week="${kid.id}">📊 הצגת השבוע האחרון</button>`}
      </div>
      <div class="points-row">
        <div class="points-chip">🏆 <span class="num">${points.lifetime}</span> סה"כ (לא מתאפס)</div>
        <div class="points-chip">🎁 <span class="num">${points.redeemable}</span> ליתרה</div>
        <div class="points-chip">⭐ <span class="num">${points.daily}</span> היום</div>
      </div>
      ${timedHtml(kid, day)}
      ${ordersHtml(kid)}
      <div class="pts-box redeem">
        <div class="pts-box-title">🎁 מימוש תגמול – <b>הורדת</b> נקודות מהיתרה</div>
        <div class="pts-box-row">
          <select id="redeem-item-${kid.id}" style="max-width:260px;">
            <option value="">בחירת הפתעה מהחנות…</option>
            ${[...SHOP_ITEMS].sort((a, b) => a.cost - b.cost).map(it => `
              <option value="${it.id}" ${outOfStock.has(it.id) || it.cost > points.redeemable ? 'disabled' : ''}>
                ${it.emoji} ${esc(it.name)} – ${it.cost}${outOfStock.has(it.id) ? ' (אזל במלאי)' : it.cost > points.redeemable ? ` (חסרות ${it.cost - points.redeemable})` : ''}
              </option>`).join('')}
          </select>
          <input type="number" id="redeem-amount-${kid.id}" min="1" max="${points.redeemable}" inputmode="numeric"
                 placeholder="כמה נקודות להוריד?" style="max-width:180px;">
          <button class="btn secondary" id="redeem-${kid.id}">מימוש תגמול 🎉</button>
        </div>
        <div class="pts-hint" id="redeem-hint-${kid.id}">בוחרים הפתעה או מקלידים את המחיר שלה בנקודות. הסכום הזה יורד מהיתרה.</div>
      </div>
      <div class="pts-box grant">
        <div class="pts-box-title">⭐ בונוס – <b>הוספת</b> נקודות</div>
        <div class="pts-box-row">
          ${[5, 10, 20, 50].map(n => `<button class="chip-btn" data-grant-quick="${kid.id}" data-n="${n}">+${n}</button>`).join('')}
          <input type="number" id="grant-amount-${kid.id}" min="1" inputmode="numeric" placeholder="כמה נקודות להוסיף?" style="max-width:180px;">
          <button class="btn" id="grant-${kid.id}">הוספת נקודות ⭐</button>
        </div>
        <div class="pts-hint">הנקודות נכנסות מיד ליתרה (אפשר לממש כבר היום) וגם לסה"כ.</div>
      </div>

      <div class="field" style="margin-top:18px;">
        <label>שיעורי בית להיום</label>
        <textarea id="hw-${kid.id}" rows="4" placeholder="למשל: 5 עמודים בחוברת חשבון, לקרוא פרק בספר...">${esc(day.homeworkText || '')}</textarea>
      </div>
    </details>
  `;
}

// מלאי חנות ההפתעות: פריט שאזל מוצג לילדים כ"אזל" ואי אפשר לממש אותו
function stockHtml(outOfStock) {
  const items = [...SHOP_ITEMS].sort((a, b) => a.cost - b.cost);
  const count = items.filter(it => outOfStock.has(it.id)).length;
  return `
    <details class="card kid-panel adm" data-id="stock" ${openKids.has('stock') ? 'open' : ''}>
      <summary>
        <span class="kid-title">🛍️ מלאי בחנות</span>
        <span class="kid-count">${count === 1 ? 'פריט אחד אזל' : count ? `${count} אזלו` : 'הכול במלאי'}</span>
      </summary>
      <p style="color:var(--muted); margin-top:0;">מסמנים כמה פריטים שרוצים, ואז לוחצים על אחד משני הכפתורים למטה.</p>
      <div class="stock-row">
        <button class="chip-btn" data-stock-select="all">סימון הכול</button>
        <button class="chip-btn" data-stock-select="none">ניקוי הסימון</button>
      </div>
      <div class="stock-grid">
        ${items.map(it => `
          <label class="stock-item ${outOfStock.has(it.id) ? 'out' : ''}">
            <input type="checkbox" class="stock-pick" value="${it.id}">
            <span>${it.emoji} ${esc(it.name)}</span>
            ${outOfStock.has(it.id) ? '<b>אזל</b>' : ''}
          </label>`).join('')}
      </div>
      <div class="stock-row">
        <button class="btn secondary" data-stock-act="out" disabled>אזל מהמלאי</button>
        <button class="btn" data-stock-act="in" disabled>חזר למלאי</button>
      </div>
    </details>`;
}

// כל המשימות של היום: מצב + טיימר בדקות / נעילה / פתיחה / סימון כבוצע (גובר על ההגדרה הקבועה, להיום בלבד)
function timedHtml(kid, day) {
  const tasks = kid.selectedTasks || [];
  if (!tasks.length) return '';
  let lockedCount = 0, timedCount = 0, waitCount = 0;
  const rows = [...tasks].sort((a, b) => !!b.parentOnly - !!a.parentOnly).map(t => {
    const cat = getCatalogTask(t.taskId);
    const st = taskTimeState(t, day);
    if (st.state === 'locked') lockedCount++;
    if (st.state === 'open' && st.left !== null) timedCount++;
    if (t.parentOnly && st.state !== 'done') waitCount++;
    const status = st.state === 'done' ? '<span class="st done">✓ בוצע</span>'
      : st.state === 'locked' ? '<span class="st locked">🔒 נעול</span>'
      : st.left !== null ? `<span class="st">⏰ עד ${st.deadline} (עוד ${Math.ceil(st.left)} דק׳)</span>`
      : t.parentOnly ? '<span class="st parent">👨‍👩‍👧 מחכה לסימון שלכם</span>'
      : '<span class="st">🔓 פתוח</span>';
    const b = (act, label) => `<button class="chip-btn" data-tt-act="${act}" data-kid="${kid.id}" data-task="${t.taskId}">${label}</button>`;
    const ctrls = st.state === 'done' ? `<div class="ctrls">${b('undo', '↩ ביטול הסימון')}</div>` : t.parentOnly ? `<div class="ctrls">${b('done', '✓ בוצע')}</div>` : `
      <div class="ctrls">
        <input type="number" id="tt-min-${kid.id}-${t.taskId}" min="1" inputmode="numeric" placeholder="דק׳">
        ${b('timer', '⏱️ טיימר')}
        ${st.state === 'locked' || st.left !== null ? b('open', '🔓 פתיחה') : ''}
        ${st.state !== 'locked' ? b('lock', '🔒 נעילה') : ''}
        ${b('done', '✓ בוצע')}
      </div>`;
    return `<div class="adm-timed-row"><span class="what">${cat ? cat.emoji + ' ' + esc(cat.name) : esc(t.taskId)}</span>${status}${ctrls}</div>`;
  }).join('');
  const summary = [waitCount && `מחכות לסימון שלכם: ${waitCount}`, lockedCount && `${lockedCount} נעולות`, timedCount && `${timedCount} עם טיימר`].filter(Boolean).join(' · ');
  return `<details class="adm-timed" data-id="tt-${kid.id}"${openKids.has('tt-' + kid.id) || lockedCount || timedCount || waitCount ? ' open' : ''}>
    <summary class="adm-timed-title">⏱️ משימות היום – טיימר, נעילה, סימון וביטול${summary ? ` (${summary})` : ''}</summary>
    ${rows}
  </details>`;
}

// הזמנות מחנות ההפתעות: מה שמחכה למסירה + היסטוריה קצרה
function ordersHtml(kid) {
  const orders = kid.shopOrders || [];
  const pending = orders.filter(o => o.status === 'pending');
  const recent = orders.filter(o => o.status === 'delivered').slice(-3).reverse();
  const when = t => new Date(t).toLocaleString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
  if (!pending.length && !recent.length) return '';
  return `
    <div class="adm-orders">
      <div class="adm-orders-title">🛍️ מחנות ההפתעות${pending.length ? ` – מחכה למסירה (${pending.length})` : ''}</div>
      ${pending.map(o => `
        <div class="adm-order">
          <span class="what">${o.emoji} ${esc(o.name)} · ${o.cost} נק׳</span>
          <span class="when">${when(o.at)}</span>
          <button class="ok" data-order-act="delivered" data-kid="${kid.id}" data-order="${o.id}">✓ נמסר</button>
          <button class="undo" data-order-act="cancelled" data-kid="${kid.id}" data-order="${o.id}">ביטול והחזר נקודות</button>
        </div>`).join('')}
      ${recent.length ? `<div class="adm-history">נמסר לאחרונה: ${recent.map(o => `${o.emoji} ${esc(o.name)}`).join(' · ')}</div>` : ''}
    </div>`;
}

function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
