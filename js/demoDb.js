import { getShopItem } from './shopCatalog.js';
import { taskTimeState, earlyBonusNow, fromMin, nowMin, ownTasks } from './taskTimer.js';
// נתוני הדגמה בזיכרון בלבד – לבדיקות מקומיות (localhost?demo). לא נוגע ב-Firebase.
export function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const wait = (ms = 150) => new Promise(r => setTimeout(r, ms));
const family = { name: 'משפחת הדגמה', familyPoints: 95, familyPrize: 'ערב מדורה', blessingText: 'אנחנו גאים בכם! ❤️', outOfStock: ['can', 'bamba'] };
const kids = {
  a: { id: 'a', name: 'נועה', photoUrl: '', dailyBonus: 5,
       selectedTasks: ['brush-teeth', 'make-bed', 'homework', 'read-book', 'set-table', 'pajamas'].map(taskId => ({ taskId, points: 3 })),       points: { lifetime: 40, redeemable: 250, daily: 0, dailyDate: todayStr() } },
  b: { id: 'b', name: 'איתי', photoUrl: '', dailyBonus: 5,
       selectedTasks: ['brush-teeth', 'get-dressed', 'tidy-toys'].map(taskId => ({ taskId, points: 2 })),
       points: { lifetime: 15, redeemable: 100, daily: 0, dailyDate: todayStr() } },
};
// הדגמת נעילה: משימה אחת כבר נעולה, אחת עם 8 דקות + בונוס זריזות, אחת עם 40 דקות
{ const t = kids.a.selectedTasks, n = nowMin();
  Object.assign(t[0], { deadline: fromMin(n - 5) });
  Object.assign(t[1], { deadline: fromMin(n + 8), earlyBy: fromMin(n + 5), earlyBonus: 2 });
  Object.assign(t[3], { deadline: fromMin(n + 40) }); }
// הדגמת משימה שרק ההורים מסמנים
Object.assign(kids.a.selectedTasks[4], { parentOnly: true, points: 10 });
const days = {};
const dayOf = (kidId, date = todayStr()) => (days[kidId + date] ||= { completed: {}, homeworkText: 'חוברת חשבון עמ׳ 12–13' });

export async function getFamilyMeta() { await wait(); return { id: 'demo', ...family }; }
export async function getKids() { await wait(); return Object.values(kids).map(k => ({ ...k })); }
export async function getKid(_f, kidId) { await wait(); return kids[kidId] ? { ...kids[kidId] } : null; }
export async function getDay(_f, kidId, date) { await wait(); return { ...dayOf(kidId, date) }; }
export async function getPoints(_f, kidId) { await wait(); return { ...kids[kidId].points }; }
export async function touchActivity() {}
export const normalizeInvite = s => String(s || '').trim().toUpperCase();
export async function checkInvite() { return 'ok'; }
export function pointsOf(kid) { return { ...(kid?.points || { lifetime: 0, redeemable: 0, daily: 0 }) }; }
// בדמו אין עדכונים חיים: רק הערך ההתחלתי
export function watchDay(_f, kidId, date, onData) {
  const t = setTimeout(() => onData({ ...dayOf(kidId, date) }), 100);
  return () => clearTimeout(t);
}
export async function getFamilyPoints() { await wait(); return family.familyPoints; }
export async function getSipureiSabaConfig() { await wait(); return { logoUrl: '', caption: '', announcement: 'היום עולה פרק חדש!' }; }

export async function unlockTask(_f, kidId, taskId, value) {
  await wait(); const day = dayOf(kidId); day.unlocked = { ...(day.unlocked || {}), [taskId]: value };
}

export async function toggleTask(_f, kidId, taskId, forceDone, _d, { byParent = false } = {}) {
  await wait(300);
  const kid = kids[kidId], day = dayOf(kidId);
  const was = !!day.completed[taskId], now = forceDone === undefined ? !was : forceDone;
  if (was === now) return { done: now, points: { ...kid.points }, changed: false, bonusChange: 0 };
  const task = kid.selectedTasks.find(t => t.taskId === taskId);
  if (!byParent && task?.parentOnly) throw new Error('parent');
  if (now && !byParent && task && taskTimeState(task, day).state === 'locked') throw new Error('locked');
  day.completed[taskId] = now;
  const early = now && !byParent && task ? earlyBonusNow(task) : 0;
  const prevEarly = day.early?.[taskId] || 0;
  day.early = { ...(day.early || {}), [taskId]: early };
  let delta = (now ? 1 : -1) * (task?.points || 0) + (now ? early : -prevEarly);
  const allDone = ownTasks(kid.selectedTasks).every(t => day.completed[t.taskId]);
  let fam = 0;
  if (allDone && !day.bonusAwarded) { delta += kid.dailyBonus; fam = kid.dailyBonus; day.bonusAwarded = true; }
  else if (!allDone && day.bonusAwarded) { delta -= kid.dailyBonus; fam = -kid.dailyBonus; day.bonusAwarded = false; }
  kid.points = { ...kid.points, daily: kid.points.daily + delta, lifetime: kid.points.lifetime + delta };
  family.familyPoints += fam;
  return { done: now, points: { ...kid.points }, changed: true, bonusChange: fam, early };
}

export async function buyItem(_f, kidId, itemId) {
  await wait(300);
  const kid = kids[kidId], item = getShopItem(itemId);
  if (kid.points.redeemable < item.cost) throw new Error('not-enough');
  const order = { id: Date.now().toString(36), itemId, name: item.name, emoji: item.emoji, cost: item.cost, at: Date.now(), status: 'pending' };
  kid.points = { ...kid.points, redeemable: kid.points.redeemable - item.cost };
  kid.shopOrders = [...(kid.shopOrders || []), order];
  return { points: { ...kid.points }, order };
}

export async function setOrderStatus(_f, kidId, orderId, status) {
  await wait(200);
  const kid = kids[kidId], o = (kid.shopOrders || []).find(x => x.id === orderId);
  if (!o || o.status !== 'pending') return { points: { ...kid.points }, changed: false };
  o.status = status;
  if (status === 'cancelled') kid.points = { ...kid.points, redeemable: kid.points.redeemable + o.cost };
  return { points: { ...kid.points }, changed: true };
}
