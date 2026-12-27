// קוד הורים (4 ספרות) למסכי הניהול. נשמר כ-hash עם salt (לא כטקסט גלוי):
// הורים: במסמך פרטי families/{id}/private/admin (מכשיר ילדים לא קורא אותו; במשפחות ותיקות הועבר ממסמך המשפחה בכניסה הראשונה),
// ניהול-על: במסמך app_config/adminPin.
// מטרה: למנוע מילד שפותח את כתובת הניהול באותו מכשיר להיכנס. זו לא הגנה מפני מי שמתעסק בקוד הדפדפן.
import { updateFamilyMeta, getAdminPinConfig, setAdminPinConfig, getParentPinDoc, setParentPinDoc, removeField } from './db.js';
import { heroHtml, footHtml, tkToast } from './brand.js';

const OK_KEY = 'tk-pin-ok-';
const FAIL_KEY = 'tk-pin-fail-';
const OK_MS = 15 * 60 * 1000;     // 15 דקות מהפעילות האחרונה, גם אחרי סגירת המסך
const MAX_FAILS = 5;
const LOCK_MS = 5 * 60 * 1000;

export const validPin = p => /^\d{4}$/.test(String(p));

async function sha(text) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
const newSalt = () => [...crypto.getRandomValues(new Uint8Array(8))].map(x => x.toString(16).padStart(2, '0')).join('');

export async function pinFields(pin) {
  const salt = newSalt();
  return { adminPinSalt: salt, adminPinHash: await sha(salt + ':' + pin) };
}

// הכניסה זכורה ב-localStorage (שורדת סגירת המסך) ומתחדשת בכל פעילות. פג תוקף אחרי OK_MS בלי פעילות.
function isUnlocked(id) {
  try {
    const t = Number(localStorage.getItem(OK_KEY + id) || 0);
    return !!t && Date.now() - t < OK_MS;
  } catch { return false; }
}
export function markUnlocked(id) {
  try { localStorage.setItem(OK_KEY + id, String(Date.now())); } catch { /* ignore */ }
}
const alive = new Set();
function keepAlive(id) {
  if (alive.has(id)) return;
  alive.add(id);
  let last = 0;
  const bump = () => {
    if (!isUnlocked(id)) { location.reload(); return; } // פג תוקף בזמן שהמסך פתוח: חזרה למסך הקוד
    const n = Date.now(); if (n - last > 20000) { last = n; markUnlocked(id); }
  };
  ['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, bump, { passive: true }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !isUnlocked(id)) location.reload(); });
}

function failState(id) {
  try { return JSON.parse(localStorage.getItem(FAIL_KEY + id) || '{}'); } catch { return {}; }
}
function setFail(id, v) {
  try { localStorage.setItem(FAIL_KEY + id, JSON.stringify(v)); } catch { /* ignore */ }
}

function shell(app, inner, label) {
  app.innerHTML = `
    ${heroHtml({ mascot: 'stop', badge: label, title: 'רגע, מי שם?', sub: 'כאן נכנסים רק ההורים.' })}
    <div class="card" style="max-width:380px; margin:30px auto; text-align:center;">${inner}</div>
    <p style="text-align:center"><a class="btn ghost" href="../index.html">‹ למסך הילדים</a></p>
    ${footHtml()}`;
}

const pinInput = (id, label) =>
  `<label style="display:block; margin:10px 0 4px;">${label}</label>
   <input id="${id}" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off"
     style="width:9em; text-align:center; font-size:1.6rem; letter-spacing:.4em;">`;

// cfg: { hash, salt, save(fields), label, forgot }
function requirePin(app, id, cfg) {
  if (isUnlocked(id)) { markUnlocked(id); keepAlive(id); return Promise.resolve(); }
  return new Promise(resolve => {
    const done = () => { markUnlocked(id); keepAlive(id); resolve(); };
    if (!cfg.hash) showSet(app, id, cfg, done);
    else showEnter(app, id, cfg, done);
  });
}

// הורים: family = מסמך המשפחה (עם adminPinHash אם הוגדר).
export async function requireParentPin(app, familyId, family) {
  if (isUnlocked(familyId)) { markUnlocked(familyId); keepAlive(familyId); return; }
  const priv = await getParentPinDoc(familyId);
  const legacy = !priv && family?.adminPinHash ? family : null; // משפחה ותיקה: הקוד עדיין במסמך המשפחה
  const src = priv || legacy;
  await requirePin(app, familyId, {
    hash: src?.adminPinHash,
    salt: src?.adminPinSalt,
    label: 'אזור להורים',
    forgot: 'שכחתם את הקוד? פנו אלינו ונאפס אותו.',
    save: async f => { await setParentPinDoc(familyId, f); await dropLegacyPin(familyId, family); },
  });
  // העברה למסמך הפרטי אחרי כניסה מוצלחת
  if (legacy) {
    try { await setParentPinDoc(familyId, { adminPinHash: legacy.adminPinHash, adminPinSalt: legacy.adminPinSalt }); await dropLegacyPin(familyId, family); } catch { /* יישאר במסמך המשפחה עד הכניסה הבאה */ }
  }
}
async function dropLegacyPin(familyId, family) {
  if (!family?.adminPinHash) return;
  await updateFamilyMeta(familyId, { adminPinHash: removeField(), adminPinSalt: removeField() });
  delete family.adminPinHash; delete family.adminPinSalt;
}

// מנהל-על: הקוד נשמר ב-app_config/adminPin (כתיבה רק למנהל העל, לפי ה-Rules).
export async function requireSuperPin(app) {
  if (isUnlocked('super')) { markUnlocked('super'); keepAlive('super'); return; }
  const c = (await getAdminPinConfig()) || {};
  return requirePin(app, 'super', {
    hash: c.adminPinHash,
    salt: c.adminPinSalt,
    label: 'ניהול-על',
    forgot: 'שכחת? מוחקים את המסמך app_config/adminPin בקונסולת Firebase.',
    save: async f => { await setAdminPinConfig(f); },
  });
}

function showSet(app, id, cfg, done) {
  shell(app, `
    <h2 style="margin-top:0">🔒 קוד כניסה</h2>
    <p style="color:var(--muted)">בוחרים קוד בן 4 ספרות. רק מי שמכיר אותו ייכנס. כדאי לבחור קוד שהילדים לא מכירים.</p>
    ${pinInput('pin1', 'קוד חדש')}
    ${pinInput('pin2', 'שוב, לאישור')}
    <p><button class="btn" id="pin-save" style="margin-top:14px;">שמירה והמשך</button></p>
    <p id="pin-msg" style="color:#c0392b; min-height:1.2em; margin:0;"></p>`, cfg.label);
  const msg = t => { document.getElementById('pin-msg').textContent = t; };
  document.getElementById('pin1').focus();
  document.getElementById('pin-save').addEventListener('click', async () => {
    const a = document.getElementById('pin1').value, b = document.getElementById('pin2').value;
    if (!validPin(a)) return msg('הקוד חייב להיות 4 ספרות.');
    if (a !== b) return msg('שני הקודים לא זהים.');
    try {
      await cfg.save(await pinFields(a));
      done();
    } catch (err) {
      msg('לא הצלחנו לשמור את הקוד: ' + err.message);
    }
  });
}

function showEnter(app, id, cfg, done) {
  shell(app, `
    <h2 style="margin-top:0">🔒 כניסה</h2>
    <p style="color:var(--muted)">הקלידו את הקוד (4 ספרות).</p>
    ${pinInput('pin', 'קוד')}
    <p><button class="btn" id="pin-go" style="margin-top:14px;">כניסה</button></p>
    <p id="pin-msg" style="color:#c0392b; min-height:1.2em; margin:0;"></p>
    <p style="color:var(--muted); font-size:.85rem;">${cfg.forgot}</p>`, cfg.label);
  const input = document.getElementById('pin');
  const msg = t => { document.getElementById('pin-msg').textContent = t; };
  input.focus();
  const go = async () => {
    const st = failState(id);
    if (st.until && Date.now() < st.until) {
      return msg(`יותר מדי ניסיונות. נסו שוב בעוד ${Math.ceil((st.until - Date.now()) / 60000)} דקות.`);
    }
    const pin = input.value;
    if (!validPin(pin)) return msg('הקוד הוא 4 ספרות.');
    const h = await sha(cfg.salt + ':' + pin);
    if (h === cfg.hash) {
      setFail(id, {});
      return done();
    }
    const n = ((st.until && Date.now() >= st.until) ? 0 : (st.n || 0)) + 1;
    if (n >= MAX_FAILS) { setFail(id, { n: 0, until: Date.now() + LOCK_MS }); msg('יותר מדי ניסיונות. נסו שוב בעוד 5 דקות.'); }
    else { setFail(id, { n }); msg(`קוד שגוי (${n}/${MAX_FAILS}).`); }
    input.value = '';
    input.focus();
  };
  document.getElementById('pin-go').addEventListener('click', go);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
}

// כרטיס "שינוי קוד" לתוך מסך הניהול של ההורים.
export function changePinCardHtml() {
  return `<details class="card">
    <summary style="cursor:pointer; font-weight:700;">🔒 שינוי קוד הורים</summary>
    <p style="color:var(--muted)">קוד חדש בן 4 ספרות.</p>
    <input id="newpin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" style="width:7em; text-align:center; font-size:1.2rem; letter-spacing:.3em;">
    <button class="btn ghost" id="newpin-save" style="margin-right:8px;">שמירה</button>
  </details>`;
}
export function bindChangePin(familyId, onChanged) {
  const btn = document.getElementById('newpin-save');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    const v = document.getElementById('newpin').value;
    if (!validPin(v)) { alert('הקוד חייב להיות 4 ספרות.'); return; }
    try {
      const f = await pinFields(v);
      await setParentPinDoc(familyId, f);
      try { await updateFamilyMeta(familyId, { adminPinHash: removeField(), adminPinSalt: removeField() }); } catch { /* אין מה להסיר */ }
      onChanged(f);
      document.getElementById('newpin').value = '';
      tkToast('הקוד עודכן ✓', 'focus');
    } catch (err) { alert('לא נשמר: ' + err.message); }
  });
}
