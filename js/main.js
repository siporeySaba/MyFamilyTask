import { getCatalogTask } from './taskCatalog.js';
import { SHOP_ITEMS, getShopItem } from './shopCatalog.js';
import { taskTimeState, earlyBonusNow, ownTasks } from './taskTimer.js';
import { FAMILY_GOAL, familyGoalState } from './familyGoal.js';
import { planStatus } from './plan.js';
import { mountMascot, unmountMascot, say, speak, pickCheer, preloadMascot, setVoice, EVENING_MSG, ALL_DONE_MSG, MORNING_MSG } from './mascot.js';

const EVENING_HOUR = 19; // ברירת המחדל לתזכורת הערב; ההורים משנים ב-remindHour (0 = בלי תזכורת)
const MORNING_UNTIL = 9;  // עד השעה הזאת תקתוקי מברך בבוקר טוב

// מצב הדגמה מקומי לבדיקות בלבד (localhost?demo) – לא נוגע בנתונים אמיתיים
const DEMO = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('demo');
const api = DEMO ? await import('./demoDb.js') : await import('./db.js');
const { getFamilyMeta, getKids, getKid, toggleTask, pointsOf, watchDay, getSipureiSabaConfig, todayStr, touchActivity } = api;

// חיסכון בקריאות Firestore: נתונים שכמעט לא משתנים (רשימת ילדים, משפחה, הגדרות כלליות)
// נשמרים בזיכרון לזמן קצר. נקודות ומשימות של ילד נטענות טרי בכל כניסה אליו.
const cache = new Map();
function cached(key, ttlMs, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return Promise.resolve(hit.value);
  return load().then(value => { cache.set(key, { at: Date.now(), value }); return value; });
}
let stopDayWatch = null; // עצירת ההאזנה למסמך היום כשיוצאים ממסך המשימות
function stopWatching() { if (stopDayWatch) { stopDayWatch(); stopDayWatch = null; } }

const app = document.getElementById('app');
const IDLE_MS = 3 * 60 * 1000; // חזרה למסך "מי זה?" אחרי 3 דקות בלי מגע

let currentFamilyId = null;
let authUser = null, redeeming = false, deviceConnect = null;
const DEV_KEY = 'tk-device';
const deviceWasPaired = () => { try { return !!localStorage.getItem(DEV_KEY); } catch { return false; } };
let screen = { name: 'loading', kidId: null, date: todayStr() };
let idleTimer = null;
let timerTick = null;

app.innerHTML = loadingHtml();

function loadingHtml() {
  return '<div class="loading"><div class="spinner"></div></div>';
}

if (DEMO) {
  currentFamilyId = 'demo';
  showKidSelect();
} else {
  const authApi = await import('./auth.js');
  const { onAuthChange, getFamilyIdForUser } = authApi;
  onAuthChange(async (user) => {
    if (redeeming) return; // באמצע חיבור מכשיר בקוד
    authUser = user;
    if (!user) return showDeviceCode();
    const familyId = await getFamilyIdForUser(user.uid, user.isAnonymous);
    if (!familyId) return user.isAnonymous ? showDeviceCode(deviceWasPaired() ? 'revoked' : '') : showNoFamilyYet();
    currentFamilyId = familyId;
    if (user.isAnonymous) { try { localStorage.setItem(DEV_KEY, '1'); } catch { /* ignore */ } }
    showKidSelect();
  });
  deviceConnect = async (rawCode) => {
    const db = await import('./db.js');
    redeeming = true;
    try {
      let user = authUser;
      if (!user) user = (await authApi.signInAsDevice()).user;
      if (!user.isAnonymous) throw new Error('parent');
      authUser = user;
      const { familyId } = await db.redeemDeviceCode(user.uid, rawCode);
      try { localStorage.setItem(DEV_KEY, '1'); } catch { /* ignore */ }
      currentFamilyId = familyId;
      redeeming = false;
      showKidSelect();
    } catch (e) { redeeming = false; throw e; }
  };
}

// ---------- רענון אוטומטי בחצות / כשחוזרים לטאבלט ----------
function refreshIfNewDay() {
  if (!currentFamilyId) return;
  if (screen.date !== todayStr()) {
    if (screen.name === 'tasks') showTasks(screen.kidId);
    else if (screen.name === 'shop') showShop(screen.kidId);
    else showKidSelect();
  }
}
setInterval(refreshIfNewDay, 60 * 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshIfNewDay(); });

function resetIdle() {
  clearTimeout(idleTimer);
  if (screen.name === 'tasks' || screen.name === 'shop') idleTimer = setTimeout(showKidSelect, IDLE_MS);
}
['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, resetIdle, { passive: true }));

// ---------- מסכים ----------
// מסך חיבור מכשיר ילדים בקוד (בלי חשבון Google). הקוד נוצר אצל ההורה: ניהול ← מכשירי ילדים.
function showDeviceCode(reason = '') {
  unmountMascot();
  stopWatching();
  screen = { name: 'signin', date: todayStr() };
  app.innerHTML = `
    <div class="empty-state">
      <img class="app-logo" src="assets/taktuki/brand/logo-light.png" alt="תקתוקי" width="200" height="70">
      <h2>חיבור מכשיר ילדים</h2>
      ${reason === 'revoked' ? '<p style="color:#c0392b">המכשיר נותק על ידי ההורים. אפשר להקליד קוד חדש.</p>' : ''}
      <p>הורים: במסך הניהול, בכרטיס "מכשירי ילדים", מקבלים קוד. מקלידים אותו כאן.</p>
      <input id="dev-code" type="text" dir="ltr" maxlength="9" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX"
        style="font-size:1.8rem; text-align:center; letter-spacing:.15em; width:11em; max-width:90%; padding:8px;">
      <button class="btn" id="dev-go" style="margin-top:8px;">חיבור</button>
      <p id="dev-msg" style="color:#c0392b; min-height:1.3em; margin:6px 0;"></p>
      <a class="btn ghost" href="admin/index.html">כניסת הורים (עם Google)</a>
      <p><a href="welcome/index.html">מה זה תקתוקי? ←</a></p>
    </div>`;
  const input = document.getElementById('dev-code'), go = document.getElementById('dev-go'), msg = document.getElementById('dev-msg');
  input.addEventListener('input', () => {
    const c = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    input.value = c.length > 4 ? c.slice(0, 4) + '-' + c.slice(4) : c;
  });
  const submit = async () => {
    if (input.value.replace('-', '').length !== 8) { msg.textContent = 'הקוד הוא 8 תווים (4-4).'; return; }
    go.disabled = true; msg.textContent = 'מתחבר...'; msg.style.color = 'var(--muted)';
    try { await deviceConnect(input.value); }
    catch (e) {
      go.disabled = false; msg.style.color = '#c0392b';
      msg.textContent = ({
        bad: 'הקוד לא נמצא. בדקו שהוקלד נכון.',
        used: 'הקוד כבר נוצל או נמחק. אפשר לבקש קוד חדש מההורים.',
        expired: 'פג תוקף הקוד (24 שעות). אפשר לבקש קוד חדש מההורים.',
        parent: 'המכשיר מחובר כהורה. התנתקו ממסך הניהול ונסו שוב.',
      })[e.message] || 'החיבור נכשל. בדקו אינטרנט ונסו שוב.';
    }
  };
  go.addEventListener('click', submit);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });
}

function showNoFamilyYet() {
  unmountMascot();
  screen = { name: 'nofamily', date: todayStr() };
  app.innerHTML = `
    <div class="empty-state">
      <div class="big-emoji">🏡</div>
      <h2>עוד לא הוגדרה משפחה</h2>
      <a class="btn" href="setup/index.html">להגדרת המשפחה</a>
    </div>
  `;
}

async function showKidSelect() {
  clearTimeout(idleTimer);
  stopWatching();
  clearInterval(timerTick);
  screen = { name: 'kids', date: todayStr() };
  app.innerHTML = loadingHtml();
  try {
    const [kids, family, sipureiSaba] = await Promise.all([
      cached('kids', 2 * 60 * 1000, () => getKids(currentFamilyId)),
      cached('family', 2 * 60 * 1000, () => getFamilyMeta(currentFamilyId)),
      cached('sipurei', 30 * 60 * 1000, () => getSipureiSabaConfig()),
    ]);
    const goal = familyGoalState(family?.familyPoints);
    touchActivity(currentFamilyId, family);
    const expired = planStatus(family).state === 'expired';
    app.innerHTML = `
      ${expired ? `<div class="plan-banner expired">⏰ המנוי הסתיים, ולכן אי אפשר לסמן משימות. אפשר לבקש מההורים לבדוק.</div>` : ''}
      <header class="hello">
        <img class="app-logo" src="assets/taktuki/brand/logo-light.png" alt="תקתוקי" width="240" height="84">
        <h1>שלום! מי זה? 👋</h1>
        <div class="family-goal ${goal.ready ? 'ready' : ''}">
          <div>🏡 <span class="num">${goal.total}</span> נקודות משפחתיות</div>
          <div class="goal-bar"><span style="width:${goal.percent}%"></span></div>
          ${family?.familyPrize ? `<div class="goal-prize">🎁 הפרס: ${escapeHtml(family.familyPrize)}</div>` : ''}
          <div class="goal-note">${goal.ready
            ? `🎉 הגעתם ליעד! בקשו מאבא או אמא את הפרס${goal.extra ? ` · ועוד ${goal.extra} לפרס הבא` : ''}`
            : `עוד ${goal.missing} נקודות מתוך ${FAMILY_GOAL} לפרס המשפחתי`}</div>
        </div>
      </header>
      <div class="kid-grid">
        ${kids.map((kid, i) => `
          <button class="kid-card" data-kid="${kid.id}" style="--i:${i}">
            <div class="kid-avatar">${kid.photoUrl ? `<img src="${kid.photoUrl}" alt="">` : '🙂'}</div>
            <div class="kid-name">${escapeHtml(kid.name)}</div>
          </button>
        `).join('')}
      </div>
      <div class="bless-row">
        <div class="saba-dock"></div>
      ${family?.blessingText ? `
        <div class="blessing-corner">
          <div class="blessing-icon">💌</div>
          <p>${escapeHtml(family.blessingText)}</p>
        </div>
      ` : ''}
      </div>
      <aside class="saba-banner${sipureiSaba.announcement ? ' has-note' : ''}">
        <div class="saba-top">
          ${sipureiSaba.logoUrl
            ? `<img class="saba-logo" src="${sipureiSaba.logoUrl}" alt="סיפורי סבא">`
            : `<span class="saba-logo">📖</span>`}
          <h2>רוצים לשמוע סיפורים ערכיים וחינוכיים?</h2>
        </div>
        <p>עשרות סיפורי סבא מחכים לכם ביוטיוב, בספוטיפיי ובאתר "סיפורי סבא".</p>
        <div class="saba-search">🔎 חפשו אותנו ביוטיוב: "סיפורי סבא"</div>
        ${sipureiSaba.announcement ? `<div class="saba-note">📣 ${escapeHtml(sipureiSaba.announcement)}</div>` : ''}
      </aside>
    `;
    preloadMascot();
    setVoice(!family?.voiceOff);
    mountMascot('wave', 'היי! מי משחק היום?', 3600,
      matchMedia('(min-width: 700px)').matches ? app.querySelector('.saba-dock') : null);
    app.querySelectorAll('.kid-card').forEach(el => {
      el.addEventListener('click', () => showTasks(el.dataset.kid));
    });
  } catch (err) {
    showError(err, showKidSelect);
  }
}

async function showTasks(kidId) {
  screen = { name: 'tasks', kidId, date: todayStr() };
  clearInterval(timerTick);
  resetIdle();
  app.innerHTML = loadingHtml();
  stopWatching();
  let kid, day, points, family;
  let onDayChange = () => {};
  try {
    // קריאה אחת למסמך הילד; מסמך היום נטען בהאזנה (קריאה אחת, ואחר כך רק כשההורה משנה משהו)
    const dayDate = todayStr();
    [family, kid, day] = await Promise.all([
      // מהמטמון של מסך הבחירה, בשביל הגדרות הקול
      cached('family', 2 * 60 * 1000, () => getFamilyMeta(currentFamilyId)).catch(() => null),
      getKid(currentFamilyId, kidId),
      new Promise((resolve, reject) => {
        let first = true;
        stopDayWatch = watchDay(currentFamilyId, kidId, dayDate, d => {
          if (first) { first = false; resolve(d); } else onDayChange(d);
        }, err => { if (first) { first = false; reject(err); } });
      }),
    ]);
    points = pointsOf(kid);
  } catch (err) {
    stopWatching();
    return showError(err, () => showTasks(kidId));
  }
  if (!kid) { stopWatching(); return showKidSelect(); }
  let homeworkText = day.homeworkText || '';
  const taskIds = kid.selectedTasks || [];
  const completed = { ...(day.completed || {}) };

  app.innerHTML = `
    <div class="top-bar">
      <button class="back-btn" id="back-btn">→ החלפת ילד</button>
      <div class="kid-head">
        <div class="kid-avatar small">${kid.photoUrl ? `<img src="${kid.photoUrl}" alt="">` : '🙂'}</div>
        <h2>${escapeHtml(kid.name)}</h2>
      </div>
    </div>
    <div class="points-row">
      <div class="points-chip today">⭐ <span class="num" id="p-daily">${points.daily}</span><small>היום</small></div>
      <div class="points-chip">🎁 <span class="num" id="p-redeem">${points.redeemable}</span><small>ליתרה</small></div>
      <div class="points-chip">🏆 <span class="num" id="p-life">${points.lifetime}</span><small>סה"כ</small></div>
    </div>
    <button class="shop-btn" id="shop-btn">🎁 חנות ההפתעות</button>
    <div class="progress">
      <div class="progress-bar-wrap"><div class="progress-bar-fill" id="prog"></div></div>
      <div class="progress-label" id="prog-label"></div>
    </div>
    <div class="task-grid">
      ${taskIds.map((t, i) => {
        const cat = getCatalogTask(t.taskId);
        const done = !!completed[t.taskId];
        return `
          <button class="task-tile ${done ? 'done' : ''} ${t.parentOnly ? 'parent' : ''}" data-task="${t.taskId}" style="--i:${i}">
            <div class="icon">${cat ? cat.emoji : '❓'}</div>
            <div class="label">${cat ? cat.name : escapeHtml(t.taskId)}</div>
            <div class="pts">+${Number(t.points) || 0}</div>
            <div class="timer" hidden></div>
          </button>
        `;
      }).join('')}
    </div>
    <div id="homework-modal-slot"></div>
    <div id="celebrate" class="celebrate" hidden>🎉</div>
  `;

  const openLeft = taskIds.some(t => !t.parentOnly && !completed[t.taskId] && taskTimeState(t, { completed, unlocked: day.unlocked || {} }).state !== 'locked');
  setVoice(!family?.voiceOff);
  const hour = new Date().getHours(), remind = family?.remindHour ?? EVENING_HOUR;
  if (openLeft && remind && hour >= remind) {
    mountMascot('message', EVENING_MSG, 6000);
    speak(EVENING_MSG);
  } else if (openLeft && hour >= 5 && hour < MORNING_UNTIL) {
    mountMascot('wave', MORNING_MSG, 5000);
    speak(MORNING_MSG);
  } else mountMascot('idle', points.daily > 0 ? 'ממשיכים! איזו משימה עכשיו?' : 'קדימה, בואו נתחיל! איזו משימה קודם?', 3600);
  const hurried = new Set();
  const updateProgress = () => {
    const mine = ownTasks(taskIds);
    const doneCount = mine.filter(t => completed[t.taskId]).length;
    const pct = mine.length ? Math.round((doneCount / mine.length) * 100) : 0;
    document.getElementById('prog').style.width = pct + '%';
    document.getElementById('prog-label').textContent =
      doneCount === mine.length && mine.length ? 'כל הכבוד! סיימת הכול 🎉' : `${doneCount} מתוך ${mine.length}`;
  };
  const setPoints = p => {
    document.getElementById('p-daily').textContent = p.daily;
    document.getElementById('p-redeem').textContent = p.redeemable;
    document.getElementById('p-life').textContent = p.lifetime;
  };
  updateProgress();

  // שעון: ספירה לאחור, צבע אזהרה, נעילה ובונוס זריזות – מתעדכן כל 20 שניות
  const unlocked = { ...(day.unlocked || {}) };
  const paintTimers = () => {
    for (const t of taskIds) {
      const tile = app.querySelector(`.task-tile[data-task="${t.taskId}"]`);
      if (!tile) continue;
      const badge = tile.querySelector('.timer');
      const st = taskTimeState(t, { completed, unlocked });
      const early = st.state === 'open' ? earlyBonusNow(t) : 0;
      tile.classList.toggle('locked', st.state === 'locked');
      tile.classList.toggle('warn', st.state === 'open' && st.left !== null && st.left <= 10 && st.left > 3);
      tile.classList.toggle('hurry', st.state === 'open' && st.left !== null && st.left <= 3);
      if (st.state === 'open' && st.left !== null && st.left <= 3 && !hurried.has(t.taskId)) {
        hurried.add(t.taskId);
        say('run', 'רגע, הזמן עומד להיגמר! קדימה!', 3600);
      }
      let txt = '';
      if (t.parentOnly) txt = completed[t.taskId] ? '👨‍👩‍👧 ההורים אישרו' : '🔒 ההורים מסמנים';
      else if (st.state === 'locked') txt = '🔒 נגמר הזמן';
      else if (st.state === 'open' && st.left !== null) {
        txt = st.left > 60 ? `⏰ עד ${st.deadline}` : `⏰ עוד ${Math.ceil(st.left)} דק׳`;
      }
      if (early) txt += `${txt ? ' · ' : ''}⚡ +${early} לזריזים`;
      badge.textContent = txt;
      badge.hidden = !txt;
    }
  };
  paintTimers();
  // כל 20 שניות רק מצייר מחדש את הספירה לאחור (מקומי, בלי רשת)
  timerTick = setInterval(() => {
    if (screen.name !== 'tasks' || screen.kidId !== kidId) return clearInterval(timerTick);
    paintTimers();
  }, 20 * 1000);
  // כשההורה מפעיל טיימר, נועל, משחרר, מסמן או מבטל מהטלפון: מגיע מההאזנה, ללא בדיקה חוזרת
  onDayChange = async fresh => {
    if (screen.name !== 'tasks' || screen.kidId !== kidId) return;
    homeworkText = fresh.homeworkText || '';
    Object.assign(unlocked, fresh.unlocked || {});
    if (!app.querySelector('.task-tile:disabled')) {
      const changed = taskIds.filter(t => !!fresh.completed?.[t.taskId] !== !!completed[t.taskId]);
      for (const { taskId } of changed) {
        completed[taskId] = !!fresh.completed?.[taskId];
        app.querySelector(`.task-tile[data-task="${taskId}"]`)?.classList.toggle('done', completed[taskId]);
      }
      if (changed.length) {
        updateProgress();
        try { setPoints(pointsOf(await getKid(currentFamilyId, kidId))); } catch {}
      }
    }
    paintTimers();
  };

  document.getElementById('back-btn').addEventListener('click', showKidSelect);
  document.getElementById('shop-btn').addEventListener('click', () => showShop(kidId));

  let edits = 0;

  // סימון מהיר: המסך מתעדכן מיד, השמירה רצה ברקע. אם נכשלה – חוזר אחורה.
  async function setTask(taskId, forceDone) {
    const tile = app.querySelector(`.task-tile[data-task="${taskId}"]`);
    const before = !!completed[taskId];
    const target = forceDone === undefined ? !before : forceDone;
    if (target === before) return;
    edits++;
    completed[taskId] = target;
    tile.classList.toggle('done', target);
    if (target) tile.classList.add('pop');
    updateProgress();
    tile.disabled = true;
    paintTimers();
    try {
      const res = await toggleTask(currentFamilyId, kidId, taskId, target);
      setPoints(res.points);
      const allDone = target && taskIds.length && ownTasks(taskIds).every(t => completed[t.taskId]);
      if (res.bonusChange > 0) { celebrate(); say('cheer', 'יום מלא! קיבלת בונוס 🌟', 3600); speak('יום מלא! קיבלת בונוס'); }
      else if (allDone) { say('cheer', ALL_DONE_MSG, 4500); speak(ALL_DONE_MSG); }
      else if (res.early > 0) say('cheer', `⚡ איזה זריז! עוד ${res.early} נקודות בונוס`, 3200);
      else if (target) say('cheer', pickCheer(), 1900);
    } catch (err) {
      console.error(err);
      completed[taskId] = before;
      tile.classList.toggle('done', before);
      updateProgress();
      if (err.message === 'locked') say('stop', LOCKED_MSG, 3800);
      else {
        // שרת שדוחה כתיבה אחרי סוף המנוי נראה כמו תקלה; בודקים כדי לומר את הסיבה האמיתית
        const meta = err.code === 'permission-denied' ? await getFamilyMeta(currentFamilyId).catch(() => null) : null;
        if (meta && planStatus(meta).state === 'expired') say('oops', 'המנוי הסתיים, ולכן אני לא יכול לשמור. ספרו להורים 🙏', 4500);
        else say('oops', 'אופס, לא נשמר. בדקו את האינטרנט 🙏', 3600);
      }
    } finally {
      paintTimers();
      tile.disabled = false;
      setTimeout(() => tile.classList.remove('pop'), 500);
    }
  }

  app.querySelectorAll('.task-tile').forEach(tile => {
    tile.addEventListener('click', () => {
      const taskId = tile.dataset.task;
      if (tile.classList.contains('locked')) return say('stop', LOCKED_MSG, 3800);
      const cat = getCatalogTask(taskId);
      const parentOnly = tile.classList.contains('parent');
      if (cat && cat.special === 'homework') return openHomeworkModal(kid.name, !!completed[taskId], setTask, homeworkText, parentOnly);
      if (parentOnly) return say('stop', PARENT_MSG, 3800);
      setTask(taskId);
    });
  });
}

const PARENT_MSG = 'את המשימה הזאת אבא או אמא מסמנים, אחרי שיראו שעשית 🙂';
const LOCKED_MSG = 'הזמן למשימה הזאת נגמר 🔒 אפשר לבקש מאבא או אמא לפתוח';

// הטקסט מגיע מההאזנה למסמך היום (כבר נטען), בלי קריאה נוספת
function openHomeworkModal(kidName, isDone, setTask, homeworkText, parentOnly) {
  const slot = document.getElementById('homework-modal-slot');
  const day = { homeworkText };
  slot.innerHTML = `
    <div class="modal-backdrop" id="hw-backdrop">
      <div class="modal">
        <button class="close-x" id="hw-close" aria-label="סגירה">✕</button>
        <h3>שיעורי בית של ${escapeHtml(kidName)} 📚</h3>
        <p class="hw-text">${day.homeworkText ? escapeHtml(day.homeworkText) : 'לא הוזנו שיעורי בית להיום.'}</p>
        ${parentOnly
          ? `<p class="hw-text">🔒 את המשימה הזאת אבא או אמא מסמנים.</p>`
          : isDone
          ? `<button class="btn ghost-btn" id="hw-toggle">↩ עוד לא סיימתי</button>`
          : `<button class="btn secondary" id="hw-toggle">סיימתי! ✓</button>`}
      </div>
    </div>
  `;
  const close = () => { slot.innerHTML = ''; };
  document.getElementById('hw-close').addEventListener('click', close);
  document.getElementById('hw-backdrop').addEventListener('click', e => { if (e.target.id === 'hw-backdrop') close(); });
  document.getElementById('hw-toggle')?.addEventListener('click', () => {
    close();
    setTask('homework', !isDone);
  });
}

// ---------- חנות ההפתעות ----------
async function showShop(kidId) {
  screen = { name: 'shop', kidId, date: todayStr() };
  resetIdle();
  app.innerHTML = loadingHtml();
  stopWatching();
  clearInterval(timerTick);
  let kid, points, family;
  try {
    [kid, family] = await Promise.all([getKid(currentFamilyId, kidId), cached('family', 2 * 60 * 1000, () => getFamilyMeta(currentFamilyId))]);
    points = pointsOf(kid);
  } catch (err) {
    return showError(err, () => showShop(kidId));
  }
  if (!kid) return showKidSelect();
  const balance = points.redeemable;
  mountMascot('gift', balance > 0 ? 'יש לך מה לקנות! מה נבחר?' : 'אוספים נקודות וקונים הפתעה!', 3600);
  const outOfStock = new Set(family?.outOfStock || []);

  app.innerHTML = `
    <div class="top-bar">
      <button class="back-btn" id="back-btn">→ למשימות</button>
      <div class="kid-head">
        <div class="kid-avatar small">${kid.photoUrl ? `<img src="${kid.photoUrl}" alt="">` : '🙂'}</div>
        <h2>${escapeHtml(kid.name)}</h2>
      </div>
    </div>
    <div class="shop-hero">
      <div class="shop-title">🎁 חנות ההפתעות</div>
      <div class="shop-balance">יש לך <span class="num">${balance}</span> נקודות לקנייה</div>
      ${points.daily > 0 ? `<div class="shop-note">⭐ עוד ${points.daily} נקודות מהיום ייכנסו ליתרה מחר</div>` : ''}
    </div>
    <div class="shop-grid">
      ${SHOP_ITEMS.filter(it => !outOfStock.has(it.id)).sort((a, b) => a.cost - b.cost).map((it, i) => {
        const missing = it.cost - balance;
        return `
          <button class="shop-item ${missing > 0 ? 'cant' : ''}" data-item="${it.id}" style="--i:${i}">
            <div class="icon">${it.emoji}</div>
            <div class="label">${escapeHtml(it.name)}</div>
            <div class="price">🪙 ${it.cost}</div>
            ${missing > 0 ? `<div class="need"><div class="need-bar"><span style="width:${Math.round(Math.max(0, balance) / it.cost * 100)}%"></span></div>עוד ${missing}</div>` : ''}
          </button>`;
      }).join('')}
    </div>
    <div id="shop-modal-slot"></div>
  `;

  document.getElementById('back-btn').addEventListener('click', () => showTasks(kidId));
  app.querySelectorAll('.shop-item').forEach(el => el.addEventListener('click', () => {
    openPriceModal(getShopItem(el.dataset.item), balance);
  }));
}

// הילד רק רואה כמה עולה וכמה יישאר לו. הקנייה עצמה – אצל ההורים.
function openPriceModal(it, balance) {
  const slot = document.getElementById('shop-modal-slot');
  const left = balance - it.cost;
  slot.innerHTML = `
    <div class="modal-backdrop" id="buy-backdrop">
      <div class="modal buy-modal">
        <div class="buy-emoji">${it.emoji}</div>
        <h3>${escapeHtml(it.name)}</h3>
        <p class="buy-sum">עולה <b>${it.cost}</b> נקודות</p>
        ${left >= 0
          ? `<p class="buy-left ok">יש לך מספיק! 🎉<br>אחרי הקנייה יישארו לך <b>${left}</b> נקודות</p>
             <p class="buy-hint">רוצה לקנות? בקשו מאבא או מאמא 😊</p>`
          : `<p class="buy-left">חסרות לך עוד <b>${-left}</b> נקודות 💪</p>`}
        <button class="btn ghost-btn" id="buy-no">סגירה</button>
      </div>
    </div>`;
  const close = () => { slot.innerHTML = ''; };
  document.getElementById('buy-no').addEventListener('click', close);
  document.getElementById('buy-backdrop').addEventListener('click', e => { if (e.target.id === 'buy-backdrop') close(); });
}

function celebrate(msg = 'יום מלא! קיבלת בונוס 🌟') {
  const el = document.getElementById('celebrate');
  if (!el) return;
  el.hidden = false;
  el.classList.remove('go');
  void el.offsetWidth;
  el.classList.add('go');
  setTimeout(() => { el.hidden = true; }, 1800);
  toast(msg);
}

function showError(err, retry) {
  console.error(err);
  // מכשיר ילדים שההורים ניתקו: חוזרים למסך הקוד
  if (authUser?.isAnonymous && err?.code === 'permission-denied') {
    import('./auth.js').then(a => a.getFamilyIdForUser(authUser.uid, true)).then(fid => { if (!fid) showDeviceCode('revoked'); }).catch(() => {});
  }
  app.innerHTML = `
    <div class="empty-state">
      <div class="big-emoji">📡</div>
      <h2>לא הצלחנו לטעון</h2>
      <p>בדקו את החיבור לאינטרנט</p>
      <button class="btn" id="retry">נסו שוב</button>
    </div>`;
  document.getElementById('retry').addEventListener('click', retry);
}

let toastTimer;
function toast(msg) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}
