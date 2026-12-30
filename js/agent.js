// עוזר הפקודות להורים: משפט חופשי -> הצעת פעולה -> אישור של ההורה -> ביצוע.
// interpret(text, ctx) מחזיר { actions, reply }: פעולה אחת = לאשר; כמה = לבחור; אפס = רק תשובה.
// ה-AI רק מציע. כל פעולה נבדקת כאן מול הנתונים, ומבוצעת בהרשאות ההורה המחובר.
//
// ctx: { kids:[{id, name, points, tasks:[{id, name, done}], pending:[{id, itemId}]}], shop:[{id, name, emoji, cost, out}] }
// action: { type:'task'|'grant'|'deduct'|'buy'|'deliver', kidId, taskId?, amount?, itemId?, orderId? }

// מחזיר את הסיבה שאי אפשר לבצע, או null אם הפעולה תקינה
export function problem(a, ctx) {
  const kid = ctx.kids.find(k => k.id === a?.kidId);
  if (!kid) return 'לא מצאתי את הילד.';
  const item = ctx.shop.find(i => i.id === a.itemId);
  if (a.type === 'task') {
    const t = kid.tasks.find(x => x.id === a.taskId);
    if (!t) return `המשימה לא משויכת ל${kid.name}.`;
    return t.done ? `"${t.name}" כבר מסומנת היום.` : null;
  }
  if (a.type === 'grant' || a.type === 'deduct') {
    if (!Number.isInteger(a.amount) || a.amount < 1 || a.amount > 1000) return 'כמות הנקודות צריכה להיות בין 1 ל-1000.';
    return a.type === 'deduct' && a.amount > kid.points ? `ל${kid.name} יש רק ${kid.points} נקודות.` : null;
  }
  if (a.type === 'buy') {
    if (!item) return 'לא מצאתי את ההפתעה בחנות.';
    if (item.out) return `${item.name} אזל מהמלאי.`;
    return kid.points < item.cost ? `${item.name} עולה ${item.cost} נקודות, ול${kid.name} יש ${kid.points}.` : null;
  }
  if (a.type === 'deliver') return item && kid.pending.some(o => o.id === a.orderId && o.itemId === a.itemId) ? null : 'לא מצאתי הזמנה שמחכה.';
  return 'עוד לא יודע לעשות את זה.';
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

export function mountAgent(el, { getContext, interpret, execute, examples = [] }) {
  el.innerHTML = `
    <h2>💬 תנו לתקתוקי לעבוד במקומכם</h2>
    <p style="color:var(--muted); margin-top:0;">כותבים במשפט אחד מה צריך, ותקתוקי מוצא את הילד והמשימה. <b style="color:var(--text)">בלי לפתוח כרטיסים ובלי לחפש כפתורים:</b> סימון משימה, נקודות או הפתעה מהחנות, באישור אחד.</p>
    <form style="display:flex; flex-wrap:wrap; gap:8px;">
      <input type="text" aria-label="מה לעשות" maxlength="200" placeholder="למשל: תסמן לזיו שיעורי בית" style="flex:1; min-width:200px;">
      <button class="btn" type="submit">שליחה</button>
    </form>
    <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:8px;">${examples.map(x => `<button type="button" class="chip-btn" data-ex="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    <div role="status" aria-live="polite" data-out></div>`;
  const form = el.querySelector('form'), input = el.querySelector('input'), send = form.querySelector('button'), out = el.querySelector('[data-out]');
  const box = html => { out.innerHTML = `<div style="margin-top:12px; padding:12px; border:2px solid var(--primary-soft); border-radius:16px;">${html}</div>`; };
  const say = text => box(`<p style="margin:0">${esc(text)}</p>`);
  const buttons = list => `<div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:10px;">${list}</div>`;

  function confirmAction(action) {
    box(`<p style="margin:0; font-weight:700">${esc(describe(action, getContext()))}</p>${buttons('<button class="btn" data-ok>אישור ✓</button><button class="btn ghost" data-no>ביטול</button>')}`);
    out.querySelector('[data-no]').onclick = () => say('בוטל. לא שונה כלום.');
    out.querySelector('[data-ok]').onclick = async e => {
      e.target.disabled = true;
      // בודקים שוב ברגע האישור: ייתכן שמשהו השתנה בינתיים
      const why = problem(action, getContext());
      if (why) return say(why);
      try { say('מבצע...'); await execute(action); say('בוצע! ✓'); input.value = ''; }
      catch (err) { console.error(err); say('השמירה נכשלה. נסו שוב.'); }
    };
  }
  async function run(text) {
    if (!text.trim() || send.disabled) return;
    send.disabled = true; say('רגע, חושב...');
    try {
      const { actions = [], reply = '' } = await interpret(text.trim(), getContext());
      const ctx = getContext();
      const ok = actions.filter(a => !problem(a, ctx));
      if (!ok.length) return say(actions.length ? problem(actions[0], ctx) : reply || 'לא הבנתי. נסו לנסח אחרת.');
      if (ok.length === 1) return confirmAction(ok[0]);
      box(`<p style="margin:0; font-weight:700">${esc(reply || 'למה התכוונתם?')}</p>${buttons(ok.map((a, i) => `<button class="btn ghost" data-opt="${i}">${esc(describe(a, ctx).replace(/\?.*$/, ''))}</button>`).join(''))}`);
      out.querySelectorAll('[data-opt]').forEach(b => b.onclick = () => confirmAction(ok[b.dataset.opt]));
    } catch (err) {
      console.error(err);
      say(err.message === 'limit' ? 'הגעתם ל-30 הפעולות של היום. אפשר להמשיך ידנית, ומחר תקתוקי חוזר.' : 'העוזר לא זמין כרגע. אפשר לבצע את הפעולה ידנית.');
    } finally { send.disabled = false; }
  }
  form.onsubmit = e => { e.preventDefault(); run(input.value); };
  el.querySelectorAll('[data-ex]').forEach(b => b.onclick = () => { input.value = b.dataset.ex; run(input.value); });
}
