import { db } from './firebaseInit.js';
import { getShopItem } from './shopCatalog.js';
import { applyFamilyCatalog } from './familyCatalog.js';
import { taskTimeState, earlyBonusNow, ownTasks } from './taskTimer.js';
import { FAMILY_GOAL } from './familyGoal.js';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc,
  collection, getDocs, addDoc, serverTimestamp, query, where, increment, runTransaction, onSnapshot, writeBatch, deleteField
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

export function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ---------- משפחה ----------
export async function getFamilyMeta(familyId) {
  const snap = await getDoc(doc(db, 'families', familyId));
  if (!snap.exists()) return null;
  const meta = { id: snap.id, ...snap.data() };
  applyFamilyCatalog(meta); // החנות והמשימות האישיות של המשפחה נטענות לקטלוגים
  return meta;
}

export const TRIAL_DAYS = 5;
export const normalizeInvite = s => String(s || '').trim().toUpperCase().replace(/\s+/g, '');

// קוד חבר (TK-XXXXXX): קבוע לכל משפחה, פותח הרשמה למשפחות נוספות ורושם מי הביא אותן
export const isRefCode = code => normalizeInvite(code).startsWith('TK-');
// הקוד הפתוח מדף הנחיתה: הרשמה לניסיון בלי הזמנה (אינו קוד של משפחה)
export const OPEN_CODE = 'TK-START';

export async function ensureRefCode(familyId) {
  const code = 'TK-' + newDeviceCode().replace('-', '').slice(0, 6);
  const batch = writeBatch(db);
  batch.set(doc(db, 'refCodes', code), { familyId, createdAt: serverTimestamp() });
  batch.update(doc(db, 'families', familyId), { refCode: code });
  await batch.commit();
  return code;
}

// בדיקת קוד הזמנה לפני יצירת משפחה: 'ok' | 'used' | 'missing'
export async function checkInvite(code) {
  code = normalizeInvite(code);
  if (!/^[A-Z0-9-]{8,40}$/.test(code)) return 'missing';
  if (code === OPEN_CODE) return 'ok';
  if (isRefCode(code)) return (await getDoc(doc(db, 'refCodes', code))).exists() ? 'ok' : 'missing';
  const snap = await getDoc(doc(db, 'invites', code));
  if (!snap.exists()) return 'missing';
  return snap.data().usedBy ? 'used' : 'ok';
}

// הרשמה בהזמנה בלבד: יצירת המשפחה וצריכת הקוד בכתיבה אחת (batch).
export async function createFamily(uid, name, inviteCode, email) {
  const code = normalizeInvite(inviteCode);
  const ref = doc(collection(db, 'families'));
  const batch = writeBatch(db);
  // ניסיון קצר מרגע ההרשמה (הכללים מאמתים שהתאריך הוא בערך 5 ימים קדימה). מנהל העל מאריך ל-14/30 יום אחרי שמסדרים תשלום.
  batch.set(ref, { name, ownerUid: uid, createdAt: serverTimestamp(), ...(isRefCode(code) ? { referredBy: code } : { inviteCode: code }), trialEndsAt: new Date(Date.now() + TRIAL_DAYS * 864e5), ...(email ? { ownerEmail: email } : {}) });
  if (!isRefCode(code)) batch.update(doc(db, 'invites', code), { usedBy: uid, familyId: ref.id, usedAt: serverTimestamp() });
  await batch.commit();
  return ref.id;
}

// פעילות אחרונה: כתיבה אחת ביום למכשיר (למדידה בלבד; נחסמת בשקט אם הניסיון הסתיים)
// email (אופציונלי, ממסך ההורים): משלים את מייל ההורה במשפחות ותיקות, ליצירת קשר
export async function touchActivity(familyId, meta, email) {
  const today = todayStr();
  const key = 'act:' + familyId;
  try {
    const needEmail = email && !meta?.ownerEmail;
    if (!needEmail && (localStorage.getItem(key) === today || meta?.lastActiveAt === today)) return;
    await updateFamilyMeta(familyId, { lastActiveAt: today, ...(needEmail ? { ownerEmail: email } : {}) });
    localStorage.setItem(key, today);
  } catch { /* לא קריטי */ }
}

// מחיקת המשפחה וכל הנתונים שלה: ימים, ילדים, המשפחה, וקישור המשתמש (בסדר הזה בגלל כללי האבטחה)
export async function deleteMyFamily(familyId, uid) {
  const kids = await getDocs(collection(db, 'families', familyId, 'kids'));
  for (const k of kids.docs) {
    const days = await getDocs(collection(db, 'families', familyId, 'kids', k.id, 'days'));
    for (const d of days.docs) await deleteDoc(d.ref);
    await deleteDoc(k.ref);
  }
  // מכשירי ילדים: מוחקים את הקודים ואת קישורי המכשירים (לפני המשפחה, כי הכללים בודקים אותה)
  try {
    for (const dv of await listDeviceCodes(familyId)) {
      if (dv.boundUid) await deleteDoc(doc(db, 'users', dv.boundUid));
      await deleteDoc(doc(db, 'deviceCodes', dv.code));
    }
    await deleteDoc(doc(db, 'families', familyId, 'private', 'admin'));
  } catch { /* לא חוסם את המחיקה */ }
  await deleteRefCode(familyId);
  await deleteDoc(doc(db, 'families', familyId));
  await deleteDoc(doc(db, 'users', uid));
}

async function deleteRefCode(familyId) {
  try {
    const code = (await getDoc(doc(db, 'families', familyId))).data()?.refCode;
    if (code) await deleteDoc(doc(db, 'refCodes', code));
  } catch { /* לא חוסם את המחיקה */ }
}

// ---------- ניהול משפחות ומנויים (מנהל על) ----------
// מחיקה מלאה של משפחה ע"י מנהל העל: ימים, ילדים, מכשירים וקישורי החשבונות שלהם, קוד הורים, המשפחה וחשבון המשתמש.
// (יומן התשלומים וקוד ההזמנה נשארים, אלא אם מבקשים אחרת.)
export async function adminDeleteFamily(familyId, ownerUid) {
  const kids = await getDocs(collection(db, 'families', familyId, 'kids'));
  for (const k of kids.docs) {
    const days = await getDocs(collection(db, 'families', familyId, 'kids', k.id, 'days'));
    for (const d of days.docs) await deleteDoc(d.ref);
    await deleteDoc(k.ref);
  }
  for (const dv of await listDeviceCodes(familyId)) {
    if (dv.boundUid) await deleteDoc(doc(db, 'users', dv.boundUid));
    await deleteDoc(doc(db, 'deviceCodes', dv.code));
  }
  await deleteDoc(doc(db, 'families', familyId, 'private', 'admin'));
  await deleteRefCode(familyId);
  await deleteDoc(doc(db, 'families', familyId));
  if (ownerUid) await deleteDoc(doc(db, 'users', ownerUid));
}
export async function deletePayment(id) {
  await deleteDoc(doc(db, 'payments', id));
}

export async function listFamilies() {
  const snap = await getDocs(collection(db, 'families'));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}
export const removeField = () => deleteField();
export async function setFamilyPlan(familyId, patch) {
  await updateDoc(doc(db, 'families', familyId), patch);
}
// יומן תשלומים (קולקציה נפרדת, נשמרת גם אחרי מחיקת משפחה)
export async function addPayment(p) {
  await addDoc(collection(db, 'payments'), {
    familyId: p.familyId, familyName: String(p.familyName || '').slice(0, 60), amount: Number(p.amount) || 0,
    method: String(p.method || '').slice(0, 30), note: String(p.note || '').slice(0, 200),
    months: Number(p.months) || 0, at: new Date(),
  });
}
export async function listPayments() {
  const snap = await getDocs(collection(db, 'payments'));
  return snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.at?.seconds || 0) - (a.at?.seconds || 0));
}

// ---------- מכשירי ילדים (חיבור בקוד) ----------
// ההורה יוצר קוד (מסמך deviceCodes/{code} + הקוד נכנס לרשימת deviceCodes במסמך המשפחה, באותו batch).
// מכשיר אנונימי מממש אותו פעם אחת. הרשימה מוגבלת ל-deviceLimit (ברירת מחדל 2; מנהל העל מעלה עד 5).
export const DEVICE_LIMIT_DEFAULT = 2;
export const deviceLimitOf = family => Number(family?.deviceLimit) || DEVICE_LIMIT_DEFAULT;
export function newDeviceCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const s = Array.from(bytes, b => chars[b % chars.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4, 8)}`;
}
export function normalizeDeviceCode(s) {
  const c = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : '';
}
export async function listDeviceCodes(familyId) {
  const snap = await getDocs(query(collection(db, 'deviceCodes'), where('familyId', '==', familyId)));
  return snap.docs.map(d => ({ code: d.id, ...d.data() }));
}
// purge: קודים שפג תוקפם ולא מומשו – נמחקים באותה פעולה כדי לפנות מקום ברשימה
export async function addDeviceCode(familyId, name, currentCodes, purge = []) {
  const code = newDeviceCode();
  const batch = writeBatch(db);
  batch.set(doc(db, 'deviceCodes', code), {
    familyId, name: String(name || '').trim().slice(0, 30) || 'מכשיר', createdAt: serverTimestamp(),
    expiresAt: new Date(Date.now() + 24 * 36e5 - 120000), boundUid: null,
  });
  for (const c of purge) batch.delete(doc(db, 'deviceCodes', c));
  batch.update(doc(db, 'families', familyId), { deviceCodes: [...currentCodes.filter(c => !purge.includes(c)), code] });
  await batch.commit();
  return code;
}
// ניתוק מכשיר (או מחיקת קוד שלא מומש): מוחק את הקוד, את קישור המכשיר, ומסיר מהרשימה
export async function removeDevice(familyId, device, currentCodes) {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'deviceCodes', device.code));
  if (device.boundUid) batch.delete(doc(db, 'users', device.boundUid));
  batch.update(doc(db, 'families', familyId), { deviceCodes: currentCodes.filter(c => c !== device.code) });
  await batch.commit();
}
export async function renameDevice(code, name) {
  await updateDoc(doc(db, 'deviceCodes', code), { name: String(name || '').trim().slice(0, 30) || 'מכשיר' });
}
// צד המכשיר: מחזיר { familyId } או זורק Error עם message: 'bad' | 'used' | 'expired'
export async function redeemDeviceCode(uid, rawCode) {
  const code = normalizeDeviceCode(rawCode);
  if (!code) throw new Error('bad');
  let snap;
  try { snap = await getDoc(doc(db, 'deviceCodes', code)); } catch { throw new Error('used'); } // קוד שנוצל חסום לקריאה
  if (!snap.exists()) throw new Error('bad');
  const d = snap.data();
  if (d.boundUid) throw new Error('used');
  if ((d.expiresAt?.toMillis?.() ?? 0) < Date.now()) throw new Error('expired');
  const batch = writeBatch(db);
  batch.update(doc(db, 'deviceCodes', code), { boundUid: uid, boundAt: serverTimestamp() });
  batch.set(doc(db, 'users', uid), { familyId: d.familyId, role: 'device', code });
  try { await batch.commit(); } catch { throw new Error('used'); }
  return { familyId: d.familyId };
}

// ---------- קוד הורים (hash): מסמך פרטי שמכשיר ילדים לא קורא ----------
export async function getParentPinDoc(familyId) {
  try {
    const snap = await getDoc(doc(db, 'families', familyId, 'private', 'admin'));
    return snap.exists() ? snap.data() : null;
  } catch { return null; }
}
export async function setParentPinDoc(familyId, fields) {
  await setDoc(doc(db, 'families', familyId, 'private', 'admin'), { adminPinHash: fields.adminPinHash, adminPinSalt: fields.adminPinSalt });
}
export async function deleteParentPinDoc(familyId) {
  await deleteDoc(doc(db, 'families', familyId, 'private', 'admin'));
}

// ---------- קודי הזמנה (מנהל על) ----------
export function newInviteCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // בלי תווים מבלבלים (O/0, I/1)
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const s = Array.from(bytes, b => chars[b % chars.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}
export async function createInvite(note) {
  const code = newInviteCode();
  await setDoc(doc(db, 'invites', code), { usedBy: null, note: String(note || '').slice(0, 80), createdAt: serverTimestamp() });
  return code;
}
export async function listInvites() {
  const snap = await getDocs(collection(db, 'invites'));
  return snap.docs.map(d => ({ code: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
}
export async function deleteInvite(code) {
  await deleteDoc(doc(db, 'invites', code));
}

export async function updateFamilyMeta(familyId, patch) {
  await updateDoc(doc(db, 'families', familyId), patch);
}

// פינת "מילה מאבא/אמא" - הודעה אחת שמוצגת לכל הילדים במסך הראשי.
export async function setBlessingText(familyId, text) {
  await updateFamilyMeta(familyId, { blessingText: text });
}

// ---------- ילדים ----------
export async function getKids(familyId) {
  const snap = await getDocs(collection(db, 'families', familyId, 'kids'));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function addKid(familyId, kidData) {
  const ref = await addDoc(collection(db, 'families', familyId, 'kids'), {
    name: kidData.name,
    photoUrl: kidData.photoUrl || '',
    selectedTasks: kidData.selectedTasks || [],
    dailyBonus: kidData.dailyBonus || 0,
    points: { lifetime: 0, redeemable: 0, daily: 0, dailyDate: todayStr() },
  });
  return ref.id;
}

export async function updateKid(familyId, kidId, patch) {
  await updateDoc(doc(db, 'families', familyId, 'kids', kidId), patch);
}

export async function deleteKid(familyId, kidId) {
  await deleteDoc(doc(db, 'families', familyId, 'kids', kidId));
}

export async function getKid(familyId, kidId) {
  const snap = await getDoc(doc(db, 'families', familyId, 'kids', kidId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

// ---------- ימים (השלמות משימות + שיעורי בית) ----------
export async function getDay(familyId, kidId, date = todayStr()) {
  const snap = await getDoc(doc(db, 'families', familyId, 'kids', kidId, 'days', date));
  return snap.exists() ? snap.data() : { completed: {}, homeworkText: '' };
}

// האזנה למסמך היום של ילד: קריאה אחת בהתחלה, ואחר כך רק כשהמסמך באמת משתנה
// (במקום בדיקה כל 20 שניות). מחזירה פונקציה לעצירת ההאזנה.
export function watchDay(familyId, kidId, date, onData, onError) {
  return onSnapshot(
    doc(db, 'families', familyId, 'kids', kidId, 'days', date),
    snap => onData(snap.exists() ? snap.data() : { completed: {}, homeworkText: '' }),
    err => onError && onError(err),
  );
}

export async function setDayField(familyId, kidId, patch, date = todayStr()) {
  await setDoc(doc(db, 'families', familyId, 'kids', kidId, 'days', date), patch, { merge: true });
}

export async function toggleTaskDone(familyId, kidId, taskId, date = todayStr()) {
  const day = await getDay(familyId, kidId, date);
  const nowDone = !day.completed?.[taskId];
  const completed = { ...(day.completed || {}), [taskId]: nowDone };
  await setDayField(familyId, kidId, { completed }, date);
  await ensureDailyRollover(familyId, kidId, date);
  return nowDone;
}

export async function setHomeworkText(familyId, kidId, text, date = todayStr()) {
  await setDayField(familyId, kidId, { homeworkText: text }, date);
}

// ---------- נקודות: 3 מונים, נשמרים ישירות על מסמך הילד ----------
// lifetime: מצטבר לנצח. redeemable: ההורה מנכה ממנה את עלות התגמול. daily: מתאפסת בחצות ומצטרפת ל-redeemable.
function rolledPoints(p, currentDate) {
  const base = { lifetime: 0, redeemable: 0, daily: 0, dailyDate: currentDate, ...(p || {}) };
  if (base.dailyDate === currentDate) return base;
  return { ...base, redeemable: (base.redeemable || 0) + (base.daily || 0), daily: 0, dailyDate: currentDate };
}

// הנקודות להצגה מתוך מסמך הילד שכבר נטען (בלי קריאה נוספת): כולל מעבר יום בזיכרון.
// הכתיבה של המעבר נעשית ממילא בתוך כל טרנזקציה שמשנה נקודות (rolledPoints).
export function pointsOf(kid, currentDate = todayStr()) {
  return rolledPoints(kid?.points, currentDate);
}

// טרנזקציה: גם אם שני מכשירים נכנסים יחד אחרי חצות, היתרה מתעדכנת פעם אחת בלבד.
async function ensureDailyRollover(familyId, kidId, currentDate = todayStr()) {
  const kidRef = doc(db, 'families', familyId, 'kids', kidId);
  await runTransaction(db, async tx => {
    const snap = await tx.get(kidRef);
    if (!snap.exists()) return;
    const p = snap.data().points;
    if (p && p.dailyDate === currentDate) return;
    tx.update(kidRef, { points: rolledPoints(p, currentDate) });
  });
}

// סימון/ביטול משימה + נקודות + בונוס יום מלא – הכול בטרנזקציה אחת.
// כך לחיצות מהירות או שני מכשירים במקביל לא דורסים זה את זה ולא מאבדים נקודות.
// forceDone: true/false לקביעת מצב מפורש, או undefined להפיכת המצב.
// byParent: סימון ממסך ההורים – עוקף נעילה ולא נותן בונוס זריזות.
export async function toggleTask(familyId, kidId, taskId, forceDone, date = todayStr(), { byParent = false } = {}) {
  const kidRef = doc(db, 'families', familyId, 'kids', kidId);
  const dayRef = doc(db, 'families', familyId, 'kids', kidId, 'days', date);
  const famRef = doc(db, 'families', familyId);
  return runTransaction(db, async tx => {
    const kidSnap = await tx.get(kidRef);
    const daySnap = await tx.get(dayRef);
    if (!kidSnap.exists()) throw new Error('kid not found');
    const kid = kidSnap.data();
    const day = daySnap.exists() ? daySnap.data() : {};
    const completed = { ...(day.completed || {}) };
    const wasDone = !!completed[taskId];
    const nowDone = forceDone === undefined ? !wasDone : !!forceDone;
    let p = rolledPoints(kid.points, date);
    if (nowDone === wasDone) return { done: nowDone, points: p, changed: false, bonusChange: 0 };

    const tasks = kid.selectedTasks || [];
    const task = tasks.find(t => t.taskId === taskId);
    if (!byParent && task?.parentOnly) throw new Error('parent');
    if (nowDone && !byParent && task && taskTimeState(task, day).state === 'locked') throw new Error('locked');
    completed[taskId] = nowDone;
    const taskPts = Number(task?.points) || 0;
    let delta = nowDone ? taskPts : -taskPts;

    // בונוס זריזות: ניתן בסימון לפני השעה, ונלקח בחזרה אם הסימון בוטל
    const prevEarly = Number(day.early?.[taskId]) || 0;
    const early = nowDone && !byParent && task ? earlyBonusNow(task) : 0;
    delta += nowDone ? early : -prevEarly;

    const bonus = Number(kid.dailyBonus) || 0;
    const allDone = tasks.length > 0 && ownTasks(tasks).every(t => completed[t.taskId]);
    let awarded = !!day.bonusAwarded, famDelta = 0;
    if (bonus > 0 && allDone && !awarded) { delta += bonus; famDelta = bonus; awarded = true; }
    else if (bonus > 0 && !allDone && awarded) { delta -= bonus; famDelta = -bonus; awarded = false; }

    p = { ...p, daily: Math.max(0, p.daily + delta), lifetime: Math.max(0, p.lifetime + delta) };
    tx.set(dayRef, { completed: { [taskId]: nowDone }, early: { [taskId]: early }, bonusAwarded: awarded }, { merge: true });
    tx.update(kidRef, { points: p });
    if (famDelta) tx.update(famRef, { familyPoints: increment(famDelta) });
    return { done: nowDone, points: p, changed: true, bonusChange: famDelta, early };
  });
}

// שחרור משימה נעולה ע"י ההורה: 'open' = פתוחה עד סוף היום, 'HH:MM' = שעת יעד חדשה
export async function unlockTask(familyId, kidId, taskId, value, date = todayStr()) {
  await setDayField(familyId, kidId, { unlocked: { [taskId]: value } }, date);
}

export async function getPoints(familyId, kidId) {
  await ensureDailyRollover(familyId, kidId);
  const kid = await getKid(familyId, kidId);
  return kid?.points || { lifetime: 0, redeemable: 0, daily: 0, dailyDate: todayStr() };
}

export async function addPoints(familyId, kidId, amount) {
  await ensureDailyRollover(familyId, kidId);
  const kid = await getKid(familyId, kidId);
  const p = kid.points;
  await updateKid(familyId, kidId, {
    points: { ...p, daily: p.daily + amount, lifetime: p.lifetime + amount },
  });
}

export async function removePoints(familyId, kidId, amount) {
  await ensureDailyRollover(familyId, kidId);
  const kid = await getKid(familyId, kidId);
  const p = kid.points;
  await updateKid(familyId, kidId, {
    points: { ...p, daily: Math.max(0, p.daily - amount), lifetime: Math.max(0, p.lifetime - amount) },
  });
}

// ההורה מנכה ממונה #2 (redeemable) רק את עלות התגמול שהילד בחר - לא את כל היתרה.
// lifetime ו-daily לא נוגעים. מחזיר את הסכום שנוכה בפועל (לא יותר מהיתרה).
// יומן קצר של נקודות שההורה הוסיף או הוריד ידנית, בשביל הדוח השבועי (קניות בחנות נשמרות ב-shopOrders)
const addLog = (kid, type, amount) => [...(kid?.pointsLog || []), { type, amount, at: Date.now() }].slice(-100);

export async function redeemPoints(familyId, kidId, amount) {
  const kidRef = doc(db, 'families', familyId, 'kids', kidId);
  return runTransaction(db, async tx => {
    const snap = await tx.get(kidRef);
    const p = rolledPoints(snap.data()?.points, todayStr());
    const deduct = Math.min(Math.max(0, Math.floor(Number(amount) || 0)), p.redeemable);
    tx.update(kidRef, { points: { ...p, redeemable: p.redeemable - deduct }, ...(deduct ? { pointsLog: addLog(snap.data(), 'redeem', deduct) } : {}) });
    return deduct;
  });
}

// ---------- חנות ההפתעות ----------
// ההזמנות נשמרות על מסמך הילד (shopOrders), כך שהקנייה והורדת הנקודות קורות יחד בטרנזקציה אחת.
// status: 'pending' (מחכה להורה) | 'delivered' (נמסר) | 'cancelled' (בוטל, הנקודות הוחזרו).
function trimOrders(orders) {
  const pending = orders.filter(o => o.status === 'pending');
  const rest = orders.filter(o => o.status !== 'pending').slice(-30);
  return [...rest, ...pending].sort((a, b) => a.at - b.at);
}

export async function buyItem(familyId, kidId, itemId) {
  const item = getShopItem(itemId);
  if (!item) throw new Error('unknown item');
  const kidRef = doc(db, 'families', familyId, 'kids', kidId);
  return runTransaction(db, async tx => {
    const snap = await tx.get(kidRef);
    if (!snap.exists()) throw new Error('kid not found');
    const kid = snap.data();
    const p = rolledPoints(kid.points, todayStr());
    if (p.redeemable < item.cost) throw new Error('not-enough');
    const order = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      itemId: item.id, name: item.name, emoji: item.emoji, cost: item.cost,
      at: Date.now(), status: 'pending',
    };
    const points = { ...p, redeemable: p.redeemable - item.cost };
    tx.update(kidRef, { points, shopOrders: trimOrders([...(kid.shopOrders || []), order]) });
    return { points, order };
  });
}

// סימון הזמנה כנמסרה, או ביטול שלה עם החזרת הנקודות ליתרה (רק אם עדיין מחכה).
export async function setOrderStatus(familyId, kidId, orderId, status) {
  const kidRef = doc(db, 'families', familyId, 'kids', kidId);
  return runTransaction(db, async tx => {
    const snap = await tx.get(kidRef);
    if (!snap.exists()) throw new Error('kid not found');
    const kid = snap.data();
    const orders = [...(kid.shopOrders || [])];
    const i = orders.findIndex(o => o.id === orderId);
    let p = rolledPoints(kid.points, todayStr());
    if (i < 0 || orders[i].status !== 'pending') return { points: p, changed: false };
    orders[i] = { ...orders[i], status, doneAt: Date.now() };
    if (status === 'cancelled') p = { ...p, redeemable: p.redeemable + (Number(orders[i].cost) || 0) };
    tx.update(kidRef, { points: p, shopOrders: trimOrders(orders) });
    return { points: p, changed: true };
  });
}

// בונוס מההורה: נכנס מיד ליתרה (אפשר לממש כבר היום) וגם לסה"כ. טרנזקציה אחת.
export async function grantPoints(familyId, kidId, amount) {
  const add = Math.max(0, Math.floor(Number(amount) || 0));
  const kidRef = doc(db, 'families', familyId, 'kids', kidId);
  return runTransaction(db, async tx => {
    const snap = await tx.get(kidRef);
    if (!snap.exists()) throw new Error('kid not found');
    const p = rolledPoints(snap.data().points, todayStr());
    const points = { ...p, redeemable: p.redeemable + add, lifetime: p.lifetime + add };
    tx.update(kidRef, { points, ...(add ? { pointsLog: addLog(snap.data(), 'grant', add) } : {}) });
    return points;
  });
}

// ימים אחרונים (לגרף שבועי במסך ההורים)
export async function getRecentDays(familyId, kidId, n = 7) {
  const dates = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    dates.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  const days = await Promise.all(dates.map(date => getDay(familyId, kidId, date)));
  return dates.map((date, i) => ({ date, ...days[i] }));
}

export async function getDays(familyId, kidId, dates) {
  return Promise.all(dates.map(date => getDay(familyId, kidId, date)));
}

// ---------- מונה משפחתי ----------
// כשילד משלים את כל המשימות שלו ביום נתון, בונוס היום המלא שלו (dailyBonus)
// נזקף גם למונה המשפחתי המשותף - כדי לעודד תמיכה הדדית בין הילדים.
export async function getFamilyPoints(familyId) {
  const family = await getFamilyMeta(familyId);
  return family?.familyPoints || 0;
}

// מימוש היעד המשפחתי: מורידים 120 מהמונה, והעודף נשאר לפרס הבא. מחזיר את המונה החדש.
export async function redeemFamilyGoal(familyId) {
  const famRef = doc(db, 'families', familyId);
  return runTransaction(db, async tx => {
    const points = Number((await tx.get(famRef)).data()?.familyPoints) || 0;
    if (points < FAMILY_GOAL) throw new Error('not-enough');
    tx.update(famRef, { familyPoints: points - FAMILY_GOAL });
    return points - FAMILY_GOAL;
  });
}

// בודק אם כל המשימות של הילד הושלמו היום; אם כן ועדיין לא ניתן בונוס - מעניק
// אותו (לילד + למונה המשפחתי) פעם אחת. אם בוטלה השלמה מלאה אחרי שהבונוס כבר
// ניתן - מבטל אותו (גם אצל הילד וגם במשפחתי), כדי שהמונים תמיד יהיו עקביים.
export async function syncDailyBonus(familyId, kidId, date = todayStr()) {
  const kid = await getKid(familyId, kidId);
  const taskIds = kid.selectedTasks || [];
  if (taskIds.length === 0) return;
  const day = await getDay(familyId, kidId, date);
  const allDone = taskIds.every(t => day.completed?.[t.taskId]);
  const alreadyAwarded = !!day.bonusAwarded;
  const bonus = kid.dailyBonus || 0;

  if (allDone && !alreadyAwarded && bonus > 0) {
    await addPoints(familyId, kidId, bonus);
    await updateFamilyMeta(familyId, { familyPoints: increment(bonus) });
    await setDayField(familyId, kidId, { bonusAwarded: true }, date);
  } else if (!allDone && alreadyAwarded && bonus > 0) {
    await removePoints(familyId, kidId, bonus);
    await updateFamilyMeta(familyId, { familyPoints: increment(-bonus) });
    await setDayField(familyId, kidId, { bonusAwarded: false }, date);
  }
}

// ---------- קונפיגורציה גלובלית (לא של משפחה ספציפית) ----------
// פינת "סיפורי סבא" - לוגו, כיתוב קבוע, והודעה מתחלפת (למשל "פרק חדש היום").
// מנוהל רק ע"י super admin (ראו js/adminConfig.js + superadmin/).
const SIPUREI_SABA_DOC = doc(db, 'app_config', 'sipureiSaba');

// קוד כניסה של מנהל העל (hash). קריאה: כל מחובר; כתיבה: מנהל העל בלבד (לפי ה-Rules של app_config).
const ADMIN_PIN_DOC = doc(db, 'app_config', 'adminPin');
export async function getAdminPinConfig() {
  const snap = await getDoc(ADMIN_PIN_DOC);
  return snap.exists() ? snap.data() : null;
}
export async function setAdminPinConfig(fields) {
  await setDoc(ADMIN_PIN_DOC, fields);
}

export async function getSipureiSabaConfig() {
  const snap = await getDoc(SIPUREI_SABA_DOC);
  return snap.exists() ? snap.data() : { logoUrl: '', caption: '', announcement: '' };
}

export async function setSipureiSabaConfig(patch) {
  await setDoc(SIPUREI_SABA_DOC, patch, { merge: true });
}
