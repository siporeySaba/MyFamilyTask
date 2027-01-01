// נעילת משימות לפי שעה + בונוס זריזות.
// בהגדרת המשימה של הילד (selectedTasks): deadline: 'HH:MM' – אחרי השעה הזאת משימה שלא סומנה ננעלת להיום.
// earlyBy: 'HH:MM' + earlyBonus: מספר – מי שמסיים לפני earlyBy מקבל נקודות נוספות.
// במסמך היום (days/<date>): unlocked[taskId] = 'open' (פתוח כל היום) או 'HH:MM' (שעת יעד חדשה שההורה האריך).

export const toMin = hhmm => {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
export const fromMin = min => {
  const m = Math.min(Math.max(0, Math.round(min)), 23 * 60 + 59);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
export const nowMin = (d = new Date()) => d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;

// שעת היעד בפועל להיום (בדקות מחצות), או null אם אין נעילה
export function deadlineMin(task, day) {
  if (task.parentOnly) return null;
  const u = day?.unlocked?.[task.taskId];
  if (u === 'open') return null;
  if (u) return toMin(u);
  return toMin(task.deadline);
}

// מצב המשימה עכשיו: done | locked | open, ועוד כמה דקות נשארו
export function taskTimeState(task, day, now = nowMin()) {
  if (day?.completed?.[task.taskId]) return { state: 'done', left: null };
  const dl = deadlineMin(task, day);
  if (dl === null) return { state: 'open', left: null };
  const left = dl - now;
  return left <= 0 ? { state: 'locked', left: 0 } : { state: 'open', left, deadline: fromMin(dl) };
}

// המשימות שהילד מסמן בעצמו. לפיהן נקבעים "סיימתי הכול" ובונוס יום מלא; אם כולן של ההורים, לפי כולן.
export function ownTasks(tasks) {
  const own = tasks.filter(t => !t.parentOnly);
  return own.length ? own : tasks;
}

// בונוס זריזות שאפשר עדיין לקבל עכשיו (0 אם אין או שהזמן עבר)
export function earlyBonusNow(task, now = nowMin()) {
  const by = toMin(task.earlyBy), bonus = Number(task.earlyBonus) || 0;
  return by !== null && bonus > 0 && now < by ? bonus : 0;
}
