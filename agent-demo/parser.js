// מפענח פשוט לדף ההדגמה בלבד (בלי AI ובלי שרת). בניהול האמיתי המשפט נשלח לשרת.
export async function parse(text, ctx) {
  const r = interpret(text, ctx);
  if (r.action) return { actions: [r.action], reply: '' };
  if (!r.question) return { actions: [], reply: r.message };
  if (r.options[0].retry) return { actions: [], reply: r.question + ' כתבו את שם הילד.' };
  return { mode: 'choose', actions: r.options.map(o => o.action), reply: r.question };
}

const clean = s => String(s || '').replace(/[^\u05d0-\u05ea0-9a-zA-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
// מילה בלי תחיליות נפוצות ("לדוד" -> "דוד", "לטוס" -> "טוס")
const forms = w => [w, w.replace(/^(ו|ש)/, ''), w.replace(/^(ו|ש)?(של|ל|ה|את)/, '')].filter(f => f.length > 1);
const wordSet = text => new Set(clean(text).split(' ').flatMap(forms));
const has = (words, name) => clean(name).split(' ').filter(w => w.length > 1).every(w => forms(w).some(f => words.has(f)));

const VERB_ADD = /(תוסיף|תוסיפי|הוסף|להוסיף|תן|תני|לתת)/;
const VERB_SUB = /(תוריד|תורידי|הורד|להוריד|תחסיר|תפחית)/;
const VERB_MARK = /(תסמן|תסמני|סמן|לסמן|סיים|סיימה|עשה|עשתה|ביצע|ביצעה)/;

function interpret(text, ctx) {
  const words = wordSet(text);
  const kids = ctx.kids.filter(k => has(words, k.name));
  if (!clean(text)) return { message: 'כתבו מה לעשות.' };
  if (kids.length > 1) return { message: 'בשלב הזה ילד אחד בכל משפט.' };
  if (!kids.length) {
    const tries = ctx.kids.map(k => ({ label: k.name, result: interpret(`${text} ${k.name}`, ctx) }));
    return tries.some(t => t.result.action || t.result.question)
      ? { question: 'לאיזה ילד?', options: tries.map(t => ({ label: t.label, retry: `${text} ${t.label}` })) }
      : { message: 'לא הבנתי. נסו למשל: "תסמן לזיו שיעורי בית".' };
  }
  const kid = kids[0];
  const num = Number((text.match(/\d+/) || [])[0]) || 0;

  if (/נקוד/.test(text)) {
    const type = VERB_SUB.test(text) ? 'deduct' : VERB_ADD.test(text) ? 'grant' : null;
    if (!type) return { message: 'להוסיף נקודות או להוריד?' };
    if (!num) return { message: 'כמה נקודות? כתבו מספר.' };
    if (type === 'deduct' && num > kid.points) return { message: `ל${kid.name} יש רק ${kid.points} נקודות.` };
    return { action: { type, kidId: kid.id, amount: num } };
  }

  const allTasks = [...new Map(ctx.kids.flatMap(k => k.tasks).map(t => [t.id, t])).values()];
  const tasks = allTasks.filter(t => has(words, t.name));
  if (tasks.length && (VERB_MARK.test(text) || !VERB_SUB.test(text))) {
    const mine = tasks.map(t => kid.tasks.find(x => x.id === t.id)).filter(Boolean);
    if (!mine.length) return { message: `"${tasks[0].name}" לא משויכת ל${kid.name}. אפשר להוסיף אותה ב"ילדים ומשימות".` };
    if (mine.length > 1) return { question: 'לאיזו משימה התכוונתם?', options: mine.map(t => ({ label: t.name, action: { type: 'task', kidId: kid.id, taskId: t.id } })) };
    if (mine[0].done) return { message: `"${mine[0].name}" כבר מסומנת ל${kid.name} היום.` };
    return { action: { type: 'task', kidId: kid.id, taskId: mine[0].id } };
  }

  const items = ctx.shop.filter(i => has(words, i.name));
  if (items.length) {
    const item = items[0];
    const buy = { type: 'buy', kidId: kid.id, itemId: item.id };
    const order = kid.pending.find(o => o.itemId === item.id);
    if (order) return {
      question: `ל${kid.name} כבר מחכה ${item.name} שהוזמנה. למה התכוונתם?`,
      options: [
        { label: 'מסרתי את מה שהוזמן', action: { type: 'deliver', kidId: kid.id, orderId: order.id, itemId: item.id } },
        ...(kid.points >= item.cost ? [{ label: `עוד אחת (${item.cost} נק׳)`, action: buy }] : []),
      ],
    };
    if (kid.points < item.cost) return { message: `${item.name} עולה ${item.cost} נקודות, ול${kid.name} יש ${kid.points}.` };
    return { action: buy };
  }
  return { message: 'לא מצאתי משימה או הפתעה כזו אצלכם.' };
}
