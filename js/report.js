// הדוח השבועי להורים: שישי עד חמישי שלפניו. נפתח ביום שישי ונשאר עד שישי הבא.
// מחושב מהנתונים שכבר שמורים (ימים, הזמנות מהחנות ויומן הנקודות של ההורה), בלי לשמור דוח.
import { getCatalogTask } from './taskCatalog.js';

const key = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// שבעת התאריכים של הדוח הנוכחי: משישי ועד חמישי האחרון שהסתיים
export function reportDates(now = new Date()) {
  const fri = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  fri.setDate(fri.getDate() - ((fri.getDay() + 2) % 7)); // יום שישי האחרון (כולל היום)
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(fri); d.setDate(d.getDate() - 7 + i); return key(d); });
}

// kid: מסמך הילד. days: מסמכי הימים לפי אותו סדר של dates.
export function kidReport(kid, days, dates) {
  const tasks = kid.selectedTasks || [];
  const ids = tasks.map(t => t.taskId);
  // ימים פעילים: ימים שבהם סומן משהו (כך שבת וימים בלי שימוש לא נספרים ככישלון)
  const active = days.filter(d => ids.some(id => d.completed?.[id]));
  const counts = tasks.map(t => ({ id: t.taskId, done: active.filter(d => d.completed[t.taskId]).length, pts: Number(t.points) || 0 }));
  const done = counts.reduce((n, c) => n + c.done, 0);
  const fromTasks = counts.reduce((n, c) => n + c.done * c.pts, 0);
  const early = days.reduce((n, d) => n + ids.reduce((m, id) => m + (d.completed?.[id] ? Number(d.early?.[id]) || 0 : 0), 0), 0);
  const dayBonus = days.filter(d => d.bonusAwarded).length * (Number(kid.dailyBonus) || 0);

  const inWeek = t => dates.includes(key(new Date(t)));
  const log = (kid.pointsLog || []).filter(e => inWeek(e.at));
  const sum = list => list.reduce((n, e) => n + (Number(e.amount ?? e.cost) || 0), 0);
  const granted = sum(log.filter(e => e.type === 'grant'));
  const redeemed = sum(log.filter(e => e.type === 'redeem'));
  const bought = (kid.shopOrders || []).filter(o => o.status !== 'cancelled' && inWeek(o.at));

  return {
    name: kid.name,
    activeDays: active.length,
    done,
    percent: active.length && ids.length ? Math.round(done / (active.length * ids.length) * 100) : 0,
    // עד 3 משימות שהכי פחות בוצעו; משימה שבוצעה בכל הימים הפעילים לא נחשבת מורכבת
    hard: active.length ? counts.filter(c => c.done < active.length).sort((a, b) => a.done - b.done).slice(0, 3)
      .map(c => ({ name: getCatalogTask(c.id)?.name || c.id, done: c.done })) : [],
    fromTasks, bonus: early + dayBonus, granted,
    earned: fromTasks + early + dayBonus + granted,
    bought: bought.map(o => ({ name: `${o.emoji || ''} ${o.name}`.trim(), cost: o.cost })),
    redeemed,
    spent: sum(bought) + redeemed,
  };
}
