// עוזר הפקודות להורים (אב-טיפוס): משפט חופשי -> פעולה -> אישור -> ביצוע.
// interpret() כאן הוא מפענח זמני שמבין משפטים פשוטים בלבד. בשלב הבא הוא יוחלף בקריאה לשרת עם AI,
// שיחזיר את אותו מבנה: { action } | { question, options:[{label, action}] } | { message }.
//
// ctx: { kids:[{id, name, points, tasks:[{id, name, done}], pending:[{id, itemId}]}], shop:[{id, name, emoji, cost}] }
// action: { type:'task'|'grant'|'deduct'|'buy'|'deliver', kidId, taskId?, amount?, itemId?, orderId? }

const clean = s => String(s || '').replace(/[^\u05d0-\u05ea0-9a-zA-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
// מילה בלי תחיליות נפוצות ("לדוד" -> "דוד", "לטוס" -> "טוס")
const forms = w => [w, w.replace(/^(ו|ש)/, ''), w.replace(/^(ו|ש)?(של|ל|ה|את)/, '')].filter(f => f.length > 1);
const wordSet = text => new Set(clean(text).split(' ').flatMap(forms));
const has = (words, name) => clean(name).split(' ').filter(w => w.length > 1).every(w => forms(w).some(f => words.has(f)));

const VERB_ADD = /(תוסיף|תוסיפי|הוסף|להוסיף|תן|תני|לתת)/;
const VERB_SUB = /(תוריד|תורידי|הורד|להוריד|תחסיר|תפחית)/;
const VERB_MARK = /(תסמן|תסמני|סמן|לסמן|סיים|סיימה|עשה|עשתה|ביצע|ביצעה)/;

export function interpret(text, ctx) {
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

export function describe(a, ctx) {
  const kid = ctx.kids.find(k => k.id === a.kidId);
  const item = ctx.shop.find(i => i.id === a.itemId);
  if (a.type === 'task') return `לסמן ל${kid.name} ש"${kid.tasks.find(t => t.id === a.taskId).name}" בוצעה?`;
  if (a.type === 'grant') return `להוסיף ל${kid.name} ${a.amount} נקודות? (יהיו ${kid.points + a.amount})`;
  if (a.type === 'deduct') return `להוריד ל${kid.name} ${a.amount} נקודות? (יישארו ${kid.points - a.amount})`;
  if (a.type === 'buy') return `לתת ל${kid.name} ${item.emoji} ${item.name} תמורת ${item.cost} נקודות? (יישארו ${kid.points - item.cost})`;
  return `לסמן ש${item.emoji} ${item.name} נמסרה ל${kid.name}?`;
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// כרטיס העוזר. getContext() מחזיר ctx עדכני; execute(action) מבצע בפועל (בניהול: פונקציות db.js).
export function mountAgent(el, { getContext, execute, examples = [] }) {
  el.innerHTML = `
    <h2>💬 ספרו לתקתוקי מה לעשות</h2>
    <form style="display:flex; flex-wrap:wrap; gap:8px;">
      <input type="text" aria-label="מה לעשות" maxlength="200" placeholder="למשל: תסמן לזיו שיעורי בית" style="flex:1; min-width:200px;">
      <button class="btn" type="submit">שליחה</button>
    </form>
    <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:8px;">${examples.map(x => `<button type="button" class="chip-btn" data-ex="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    <div role="status" aria-live="polite" data-out></div>`;
  const form = el.querySelector('form'), input = el.querySelector('input'), out = el.querySelector('[data-out]');
  const box = (html) => { out.innerHTML = `<div style="margin-top:12px; padding:12px; border:2px solid var(--primary-soft); border-radius:16px;">${html}</div>`; };
  const say = text => box(`<p style="margin:0">${esc(text)}</p>`);
  const buttons = list => `<div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:10px;">${list}</div>`;

  function confirmAction(action) {
    box(`<p style="margin:0; font-weight:700">${esc(describe(action, getContext()))}</p>${buttons('<button class="btn" data-ok>אישור ✓</button><button class="btn ghost" data-no>ביטול</button>')}`);
    out.querySelector('[data-no]').onclick = () => say('בוטל. לא שונה כלום.');
    out.querySelector('[data-ok]').onclick = async e => {
      e.target.disabled = true;
      try { await execute(action); say('בוצע! ✓'); input.value = ''; }
      catch (err) { console.error(err); say('השמירה נכשלה. נסו שוב.'); }
    };
  }
  function run(text) {
    const r = interpret(text, getContext());
    if (r.action) return confirmAction(r.action);
    if (!r.question) return say(r.message);
    box(`<p style="margin:0; font-weight:700">${esc(r.question)}</p>${buttons(r.options.map((o, i) => `<button class="btn ghost" data-opt="${i}">${esc(o.label)}</button>`).join(''))}`);
    out.querySelectorAll('[data-opt]').forEach(b => b.onclick = () => {
      const o = r.options[b.dataset.opt];
      o.retry ? run(o.retry) : confirmAction(o.action);
    });
  }
  form.onsubmit = e => { e.preventDefault(); run(input.value); };
  el.querySelectorAll('[data-ex]').forEach(b => b.onclick = () => { input.value = b.dataset.ex; run(input.value); });
}
