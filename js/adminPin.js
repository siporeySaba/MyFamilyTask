// קוד הורים (4 ספרות) למסכי הניהול. נשמר במסמך המשפחה כ-hash עם salt (לא כטקסט גלוי).
// מטרה: למנוע מילד שפותח את כתובת הניהול באותו מכשיר להיכנס. זו לא הגנה מפני מי שמתעסק בקוד הדפדפן.
import { updateFamilyMeta } from './db.js';

const OK_KEY = 'tk-pin-ok-';
const FAIL_KEY = 'tk-pin-fail-';
const OK_MS = 60 * 60 * 1000;     // שעה מהפתיחה האחרונה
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

export function isUnlocked(familyId) {
  try {
    const t = Number(sessionStorage.getItem(OK_KEY + familyId) || 0);
    return t && Date.now() - t < OK_MS;
  } catch { return false; }
}
export function markUnlocked(familyId) {
  try { sessionStorage.setItem(OK_KEY + familyId, String(Date.now())); } catch { /* ignore */ }
}

function failState(familyId) {
  try { return JSON.parse(localStorage.getItem(FAIL_KEY + familyId) || '{}'); } catch { return {}; }
}
function setFail(familyId, v) {
  try { localStorage.setItem(FAIL_KEY + familyId, JSON.stringify(v)); } catch { /* ignore */ }
}

function shell(app, inner) {
  app.innerHTML = `
    <div class="adm-brand"><img src="../assets/taktuki/brand/logo-light.png" alt="תקתוקי" width="150" height="52"><span>אזור להורים</span></div>
    <div class="card" style="max-width:380px; margin:30px auto; text-align:center;">${inner}</div>
    <p style="text-align:center"><a class="btn ghost" href="../index.html">‹ למסך הילדים</a></p>`;
}

const pinInput = (id, label) =>
  `<label style="display:block; margin:10px 0 4px;">${label}</label>
   <input id="${id}" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off"
     style="width:9em; text-align:center; font-size:1.6rem; letter-spacing:.4em;">`;

// מחזיר Promise שמסתיים כשהכניסה מאושרת. family = מסמך המשפחה (עם adminPinHash אם הוגדר).
export function requireParentPin(app, familyId, family) {
  if (isUnlocked(familyId)) return Promise.resolve();
  return new Promise(resolve => {
    if (!family?.adminPinHash) showSet(app, familyId, family, resolve);
    else showEnter(app, familyId, family, resolve);
  });
}

function showSet(app, familyId, family, done) {
  shell(app, `
    <h2 style="margin-top:0">🔒 קוד הורים</h2>
    <p style="color:var(--muted)">בוחרים קוד בן 4 ספרות. רק מי שמכיר אותו ייכנס למסכי הניהול. כדאי לבחור קוד שהילדים לא מכירים.</p>
    ${pinInput('pin1', 'קוד חדש')}
    ${pinInput('pin2', 'שוב, לאישור')}
    <p><button class="btn" id="pin-save" style="margin-top:14px;">שמירה והמשך</button></p>
    <p id="pin-msg" style="color:#c0392b; min-height:1.2em; margin:0;"></p>`);
  const msg = t => { document.getElementById('pin-msg').textContent = t; };
  document.getElementById('pin1').focus();
  document.getElementById('pin-save').addEventListener('click', async () => {
    const a = document.getElementById('pin1').value, b = document.getElementById('pin2').value;
    if (!validPin(a)) return msg('הקוד חייב להיות 4 ספרות.');
    if (a !== b) return msg('שני הקודים לא זהים.');
    try {
      const f = await pinFields(a);
      await updateFamilyMeta(familyId, f);
      Object.assign(family || {}, f);
      markUnlocked(familyId);
      done();
    } catch (err) {
      msg('לא הצלחנו לשמור את הקוד: ' + err.message);
    }
  });
}

function showEnter(app, familyId, family, done) {
  shell(app, `
    <h2 style="margin-top:0">🔒 כניסה להורים</h2>
    <p style="color:var(--muted)">הקלידו את קוד ההורים (4 ספרות).</p>
    ${pinInput('pin', 'קוד')}
    <p><button class="btn" id="pin-go" style="margin-top:14px;">כניסה</button></p>
    <p id="pin-msg" style="color:#c0392b; min-height:1.2em; margin:0;"></p>
    <p style="color:var(--muted); font-size:.85rem;">שכחתם את הקוד? פנו אלינו ונאפס אותו.</p>`);
  const input = document.getElementById('pin');
  const msg = t => { document.getElementById('pin-msg').textContent = t; };
  input.focus();
  const go = async () => {
    const st = failState(familyId);
    if (st.until && Date.now() < st.until) {
      return msg(`יותר מדי ניסיונות. נסו שוב בעוד ${Math.ceil((st.until - Date.now()) / 60000)} דקות.`);
    }
    const pin = input.value;
    if (!validPin(pin)) return msg('הקוד הוא 4 ספרות.');
    const h = await sha(family.adminPinSalt + ':' + pin);
    if (h === family.adminPinHash) {
      setFail(familyId, {});
      markUnlocked(familyId);
      return done();
    }
    const n = ((st.until && Date.now() >= st.until) ? 0 : (st.n || 0)) + 1;
    if (n >= MAX_FAILS) { setFail(familyId, { n: 0, until: Date.now() + LOCK_MS }); msg('יותר מדי ניסיונות. נסו שוב בעוד 5 דקות.'); }
    else { setFail(familyId, { n }); msg(`קוד שגוי (${n}/${MAX_FAILS}).`); }
    input.value = '';
    input.focus();
  };
  document.getElementById('pin-go').addEventListener('click', go);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
}

// כרטיס "שינוי קוד" לתוך מסך הניהול. onChanged מקבל את השדות החדשים.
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
      await updateFamilyMeta(familyId, f);
      onChanged(f);
      document.getElementById('newpin').value = '';
      alert('הקוד עודכן ✓');
    } catch (err) { alert('לא נשמר: ' + err.message); }
  });
}
