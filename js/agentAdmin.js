// חיבור עוזר הפקודות למסך הניהול: איסוף הנתונים, קריאה לשרת וביצוע דרך db.js.
import { auth } from './firebaseInit.js';
import { pointsOf, toggleTask, grantPoints, redeemPoints, buyItem, setOrderStatus, unlockTask } from './db.js';
import { fromMin, nowMin } from './taskTimer.js';
import { getCatalogTask } from './taskCatalog.js';
import { SHOP_ITEMS } from './shopCatalog.js';

const headers = async () => ({ authorization: 'Bearer ' + await auth.currentUser.getIdToken() });

// השרת עונה רק למשפחות מורשות; בכל מקרה אחר (כולל אתר בלי שרת) הכרטיס לא מוצג
export async function agentEnabled() {
  try {
    const res = await fetch('/api/agent', { headers: await headers() });
    return res.ok && (await res.json()).enabled === true;
  } catch { return false; }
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
      tasks: (k.selectedTasks || []).map(t => ({ id: t.taskId, name: getCatalogTask(t.taskId)?.name || t.taskId, done: !!days[k.id]?.completed?.[t.taskId] })),
      pending: (k.shopOrders || []).filter(o => o.status === 'pending').map(o => ({ id: o.id, itemId: o.itemId })),
    })),
    shop: SHOP_ITEMS.map(i => ({ id: i.id, name: i.name, emoji: i.emoji, cost: i.cost, out: out.has(i.id) })),
  };
}

export async function runAction(familyId, a) {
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
