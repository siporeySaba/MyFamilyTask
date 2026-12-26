import { auth, googleProvider, db } from './firebaseInit.js';
import {
  signInWithPopup, signOut, onAuthStateChanged, signInAnonymously
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  doc, getDoc, setDoc
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

export function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

// מכשיר ילדים: חיבור אנונימי (בלי חשבון Google). נוצר רק כשמקלידים קוד.
export function signInAsDevice() {
  return signInAnonymously(auth);
}

// מכשיר ילדים (חיבור אנונימי) שנכנס לאזור ההורים: הודעה במקום המסך.
export function showDeviceNotice(el) {
  el.innerHTML = `<div style="text-align:center; margin:60px 16px 0;">
    <h2>🔒 אזור להורים</h2>
    <p>המכשיר הזה מחובר כמכשיר ילדים (בקוד). כניסה לניהול דורשת חשבון Google של הורה.</p>
    <p><a class="btn" href="../index.html">‹ למסך הילדים</a></p>
    <p><button class="btn ghost" id="dev-parent">כניסה כהורה (מנתק את מצב מכשיר הילדים)</button></p></div>`;
  el.querySelector('#dev-parent').addEventListener('click', async () => {
    if (!confirm('להתחבר כהורה? המכשיר יפסיק להיות מכשיר ילדים, ויהיה צריך לנתק אותו ולחבר מחדש בקוד.')) return;
    try { await signInWithGoogle(); } catch (e) { alert('ההתחברות נכשלה: ' + e.message); }
  });
}

export function signOutUser() {
  return signOut(auth);
}

// קורא ל-callback עם המשתמש הנוכחי (או null) בכל שינוי מצב התחברות,
// כולל מיד עם טעינת הדף (Firebase משחזר session שמור אוטומטית).
export function onAuthChange(callback) {
  return onAuthStateChanged(auth, callback);
}

// מחזיר את ה-familyId ששייך למשתמש הזה, או null אם עדיין אין לו משפחה (חדש).
// ה-familyId של משתמש לא משתנה אחרי שנקבע, ולכן נשמר במכשיר וחוסך קריאה בכל טעינת דף.
// (אם הערך לא נכון, כללי האבטחה חוסמים את הגישה ממילא.)
export async function getFamilyIdForUser(uid, isAnonymous = false) {
  if (isAnonymous) { // מכשיר ילדים: תמיד בודקים מול השרת (ייתכן שהמכשיר נותק)
    const s = await getDoc(doc(db, 'users', uid));
    return s.exists() ? s.data().familyId : null;
  }
  const key = 'fid:' + uid;
  try { const saved = localStorage.getItem(key); if (saved) return saved; } catch { /* localStorage חסום */ }
  const snap = await getDoc(doc(db, 'users', uid));
  const fid = snap.exists() ? snap.data().familyId : null;
  if (fid) { try { localStorage.setItem(key, fid); } catch { /* ignore */ } }
  return fid;
}

// מקשר בין משתמש שהתחבר לראשונה לבין המשפחה שנוצרה עבורו ב-setup.
export async function linkUserToFamily(uid, familyId) {
  await setDoc(doc(db, 'users', uid), { familyId });
}
