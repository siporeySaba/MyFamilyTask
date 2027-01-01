// חיבור עוזר הפקודות למסך הניהול: איסוף הנתונים, קריאה לשרת וביצוע דרך db.js.
import { auth } from './firebaseInit.js';
import { pointsOf, toggleTask, grantPoints, redeemPoints, buyItem, setOrderStatus, unlockTask, setHomeworkText, getDay, setBlessingText, updateFamilyMeta, getFamilyMeta } from './db.js';
import { fromMin, nowMin, taskTimeState } from './taskTimer.js';
import { getCatalogTask } from './taskCatalog.js';
import { SHOP_ITEMS } from './shopCatalog.js';

const headers = async () => ({ authorization: 'Bearer ' + await auth.currentUser.getIdToken() });

// השרת עונה רק למשפחות מורשות; בכל מקרה אחר (כולל אתר בלי שרת) הכרטיס לא מוצג.
// מחזיר { left, limit } – כמה פעולות נשארו היום – או null.
export async function agentStatus() {
  try {
    const res = await fetch('/api/agent', { headers: await headers() });
    const data = res.ok ? await res.json() : null;
    return data?.enabled === true ? { left: data.left, limit: data.limit } : null;
  } catch { return null; }
}

export async function interpret(text, ctx) {
  const res = await fetch('/api/agent', {
    method: 'POST', headers: { ...await headers(), 'content-type': 'application/json' }, body: JSON.stringify({ text, ctx }),
  });
  if (!res.ok) throw new Error(res.status === 429 ? 'limit' : 'agent ' + res.status);
  return res.json();
}

// רק מה שצריך כדי להבין את הבקשה: שמות, משימות, נקודות, חנות. בלי תמונות, מייל או היסטוריה.
export function agentContext({ family, kids, days }) {
  const out = new Set(family?.outOfStock || []);
  return {
    kids: kids.map(k => ({
      id: k.id, name: k.name, points: pointsOf(k).redeemable,
      homework: String(days[k.id]?.homeworkText || '').slice(0, 300),
      tasks: (k.selectedTasks || []).map(t => ({ id: t.taskId, name: getCatalogTask(t.taskId)?.name || t.taskId, parentOnly: !!t.parentOnly, done: !!days[k.id]?.completed?.[t.taskId], locked: taskTimeState(t, days[k.id]).state === 'locked' })),
      pending: (k.shopOrders || []).filter(o => o.status === 'pending').map(o => ({ id: o.id, itemId: o.itemId, cost: Number(o.cost) || 0 })),
    })),
    shop: SHOP_ITEMS.map(i => ({ id: i.id, name: i.name, emoji: i.emoji, cost: i.cost, out: out.has(i.id) })),
    blessing: String(family?.blessingText || '').slice(0, 300),
    familyPoints: Number(family?.familyPoints) || 0,
  };
}

export async function runAction(familyId, a) {
  const text = String(a.text || '').trim();
  if (a.type === 'undo') return toggleTask(familyId, a.kidId, a.taskId, false, undefined, { byParent: true });
  if (a.type === 'homework') {
    // מוסיפים לסוף מה שכבר רשום, לא מוחקים
    const old = String((await getDay(familyId, a.kidId)).homeworkText || '').trim();
    return setHomeworkText(familyId, a.kidId, old ? old + '\n' + text : text);
  }
  if (a.type === 'blessing') return setBlessingText(familyId, text);
  if (a.type === 'stockout' || a.type === 'stockin') {
    const out = new Set((await getFamilyMeta(familyId))?.outOfStock || []);
    a.type === 'stockout' ? out.add(a.itemId) : out.delete(a.itemId);
    return updateFamilyMeta(familyId, { outOfStock: [...out] });
  }
  if (a.type === 'cancel') return setOrderStatus(familyId, a.kidId, a.orderId, 'cancelled');
  if (a.type === 'task') return toggleTask(familyId, a.kidId, a.taskId, true, undefined, { byParent: true });
  // כמו הכפתורים בכרטיס הילד: טיימר = שעת יעד חדשה להיום, נעילה = שעת יעד עכשיו
  if (a.type === 'timer') return unlockTask(familyId, a.kidId, a.taskId, fromMin(Math.ceil(nowMin()) + a.amount));
  if (a.type === 'lock') return unlockTask(familyId, a.kidId, a.taskId, fromMin(Math.floor(nowMin())));
  if (a.type === 'unlock') return unlockTask(familyId, a.kidId, a.taskId, 'open');
  if (a.type === 'grant') return grantPoints(familyId, a.kidId, a.amount);
  if (a.type === 'deduct') return redeemPoints(familyId, a.kidId, a.amount);
  if (a.type === 'deliver') return setOrderStatus(familyId, a.kidId, a.orderId, 'delivered');
  const { order } = await buyItem(familyId, a.kidId, a.itemId);
  return setOrderStatus(familyId, a.kidId, order.id, 'delivered');
}
