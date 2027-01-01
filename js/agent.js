// עוזר הפקודות להורים: משפט חופשי -> הצעת פעולה -> אישור של ההורה -> ביצוע.
// interpret(text, ctx) מחזיר { mode, actions, reply }: mode='all' = לבצע את כולן באישור אחד; 'choose' = לבחור אחת; אפס פעולות = רק תשובה.
// ה-AI רק מציע. כל פעולה נבדקת כאן מול הנתונים, ומבוצעת בהרשאות ההורה המחובר.
//
// ctx: { kids:[{id, name, points, homework, tasks:[{id, name, done, locked}], pending:[{id, itemId, cost}]}], shop:[{id, name, emoji, cost, out}], blessing }
// action: { type, kidId, taskId?, amount?, itemId?, orderId?, text? }
// type: task | undo | timer | lock | unlock | homework | grant | deduct | buy | deliver | cancel | blessing | stockout | stockin
// ב-timer ה-amount הוא דקות; 0 = לא נאמרו, וההורה משלים אותן בכרטיס האישור.

const TASK_ACTIONS = ['task', 'undo', 'timer', 'lock', 'unlock'];
const textOk = t => typeof t === 'string' && t.trim().length > 0 && t.length <= 300;

// מחזיר את הסיבה שאי אפשר לבצע, או null אם הפעולה תקינה
export function problem(a, ctx) {
  const item = ctx.shop.find(i => i.id === a?.itemId);
  if (a?.type === 'blessing') return textOk(a.text) ? null : 'מה לכתוב לילדים?';
  if (a?.type === 'stockout' || a?.type === 'stockin') {
    if (!item) return 'לא מצאתי את ההפתעה בחנות.';
    if (a.type === 'stockout') return item.out ? `${item.name} כבר מסומנת כאזלה.` : null;
    return item.out ? null : `${item.name} כבר במלאי.`;
  }
  const kid = ctx.kids.find(k => k.id === a?.kidId);
  if (!kid) return 'לא מצאתי את הילד.';
  if (TASK_ACTIONS.includes(a.type)) {
    const t = kid.tasks.find(x => x.id === a.taskId);
    if (!t) return `המשימה לא משויכת ל${kid.name}.`;
    if (a.type === 'undo') return t.done ? null : `"${t.name}" לא מסומנת היום.`;
    if (t.done) return `"${t.name}" כבר מסומנת היום.`;
    if (t.parentOnly && a.type !== 'task') return `"${t.name}" היא משימה שרק אתם מסמנים, ואין לה טיימר או נעילה.`;
    return a.type === 'timer' && a.amount && !(a.amount >= 1 && a.amount <= 600) ? 'טיימר אפשר להפעיל ל-1 עד 600 דקות.' : null;
  }
  if (a.type === 'homework') return textOk(a.text) ? null : 'מה לרשום בשיעורי הבית?';
  if (a.type === 'grant' || a.type === 'deduct') {
    if (!Number.isInteger(a.amount) || a.amount < 1 || a.amount > 1000) return 'כמות הנקודות צריכה להיות בין 1 ל-1000.';
    return a.type === 'deduct' && a.amount > kid.points ? `ל${kid.name} יש רק ${kid.points} נקודות.` : null;
  }
  if (a.type === 'buy') {
    if (!item) return 'לא מצאתי את ההפתעה בחנות.';
    if (item.out) return `${item.name} אזל מהמלאי.`;
    return kid.points < item.cost ? `${item.name} עולה ${item.cost} נקודות, ול${kid.name} יש ${kid.points}.` : null;
  }
  if (a.type === 'deliver' || a.type === 'cancel') return item && kid.pending.some(o => o.id === a.orderId && o.itemId === a.itemId) ? null : 'לא מצאתי הזמנה שמחכה.';
  return 'עוד לא יודע לעשות את זה.';
}

export function describe(a, ctx) {
  const kid = ctx.kids.find(k => k.id === a.kidId);
  const item = ctx.shop.find(i => i.id === a.itemId);
  if (a.type === 'blessing') return `לעדכן את המילה לילדים ל: "${a.text.trim()}"?${ctx.blessing ? ' (יחליף את הקודמת)' : ''}`;
  if (a.type === 'stockout') return `לסמן ש${item.emoji} ${item.name} אזלה מהמלאי?`;
  if (a.type === 'stockin') return `להחזיר את ${item.emoji} ${item.name} למלאי?`;
  if (a.type === 'homework') return `${kid.homework ? 'להוסיף לשיעורי הבית' : 'לרשום בשיעורי הבית'} של ${kid.name}: "${a.text.trim()}"?`;
  const task = () => kid.tasks.find(t => t.id === a.taskId).name;
  if (a.type === 'task') return `לסמן ל${kid.name} ש"${task()}" בוצעה?`;
  if (a.type === 'undo') return `לבטל ל${kid.name} את הסימון של "${task()}"? (הנקודות עליה יירדו)`;
  if (a.type === 'timer') return a.amount ? `להפעיל ל${kid.name} טיימר של ${a.amount} דקות על "${task()}"?` : `להפעיל ל${kid.name} טיימר על "${task()}"?`;
  if (a.type === 'lock') return `לנעול ל${kid.name} את "${task()}" להיום?`;
  if (a.type === 'unlock') return `לפתוח ל${kid.name} את "${task()}" להיום?`;
  if (a.type === 'grant') return `להוסיף ל${kid.name} ${a.amount} נקודות? (יהיו ${kid.points + a.amount})`;
  if (a.type === 'deduct') return `להוריד ל${kid.name} ${a.amount} נקודות? (יישארו ${kid.points - a.amount})`;
  if (a.type === 'buy') return `לתת ל${kid.name} ${item.emoji} ${item.name} תמורת ${item.cost} נקודות? (יישארו ${kid.points - item.cost})`;
  if (a.type === 'cancel') return `לבטל ל${kid.name} את ההזמנה של ${item.emoji} ${item.name} ולהחזיר ${kid.pending.find(o => o.id === a.orderId).cost} נקודות?`;
  return `לסמן ש${item.emoji} ${item.name} נמסרה ל${kid.name}?`;
}

// מעדכן עותק של הנתונים כאילו הפעולה בוצעה
function simulate(a, sim) {
  const kid = sim.kids.find(k => k.id === a.kidId), item = sim.shop.find(i => i.id === a.itemId);
  if (a.type === 'task') kid.tasks.find(t => t.id === a.taskId).done = true;
  if (a.type === 'undo') kid.tasks.find(t => t.id === a.taskId).done = false;
  if (a.type === 'homework') kid.homework = a.text;
  if (a.type === 'blessing') sim.blessing = a.text;
  if (a.type === 'stockout') item.out = true;
  if (a.type === 'stockin') item.out = false;
  if (a.type === 'grant') kid.points += a.amount;
  if (a.type === 'deduct') kid.points -= a.amount;
  if (a.type === 'buy') kid.points -= item.cost;
  if (a.type === 'cancel') kid.points += kid.pending.find(o => o.id === a.orderId).cost;
  if (a.type === 'deliver' || a.type === 'cancel') kid.pending = kid.pending.filter(o => o.id !== a.orderId);
}

// משפט אחד יכול להכיל כמה פעולות: בודקים כל אחת אחרי שהקודמות "בוצעו" על עותק של הנתונים
export function plan(actions, ctx) {
  const sim = structuredClone(ctx), ok = [], lines = [], skipped = [];
  for (const a of actions.slice(0, 15)) {
    const why = problem(a, sim);
    if (why) { skipped.push(why); continue; }
    lines.push(describe(a, sim).replace('?', ''));
    ok.push(a);
    simulate(a, sim);
  }
  return { ok, lines, skipped };
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const mascot = new URL('../assets/taktuki/s/wave.png', import.meta.url).href;

// chips: [{label, text, run}] – לחיצה ממלאת את התיבה; run גם שולחת. quota: {left, limit} להצגת מה שנשאר היום.
export function mountAgent(el, { getContext, interpret, execute, chips = [], quota = null }) {
  el.innerHTML = `
    <div class="tk-ask-hero">
      <img src="${mascot}" alt="" width="96" height="96">
      <h3>מה נעשה היום?</h3>
      <p>כתבו במשפט אחד, ותקתוקי יסדר את זה.</p>
    </div>
    <form class="tk-composer">
      <textarea aria-label="מה לעשות" maxlength="300" rows="3" enterkeyhint="send" placeholder="למשל: תסמן לזיו שיעורי בית ותוסיף לו 5 נקודות"></textarea>
      <div class="tk-composer-bar">
        <span data-quota aria-live="polite"></span>
        <button type="submit" class="tk-send" aria-label="שליחה">↑</button>
      </div>
    </form>
    <div class="tk-chips">${chips.map((c, i) => `<button type="button" class="tk-chip" data-chip="${i}">${esc(c.label)}</button>`).join('')}</div>
    <div role="status" aria-live="polite" data-out></div>`;
  const form = el.querySelector('form'), input = el.querySelector('textarea'), send = el.querySelector('.tk-send'), out = el.querySelector('[data-out]');
  const showQuota = () => {
    el.querySelector('[data-quota]').textContent = !quota || !Number.isInteger(quota.left) ? ''
      : quota.left > 0 ? `נשארו ${quota.left} מתוך ${quota.limit} פעולות היום` : 'נגמרו הפעולות להיום. מחר תקתוקי חוזר.';
  };
  showQuota();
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
  const needsMin = a => a.type === 'timer' && !a.amount;
  // כמה פעולות: רשימת סימון. preset=false כשמדובר בחלופות, וההורה מסמן מה שהתכוון
  function pickActions(title, ok, lines, skipped, preset) {
    box(`<p style="margin:0 0 6px; font-weight:700">${esc(title)}</p>${lines.map((l, i) => `<label style="display:flex; gap:10px; align-items:center; flex-wrap:wrap; padding:6px 0; cursor:pointer;"><input type="checkbox" data-pick="${i}" ${preset ? 'checked' : ''} style="width:22px; height:22px; flex:none; accent-color:var(--primary);"><span style="flex:1; min-width:160px">${esc(l)}</span>${needsMin(ok[i]) ? `<input type="number" data-min="${i}" min="1" max="600" inputmode="numeric" placeholder="כמה דקות?" aria-label="כמה דקות" style="width:150px; flex:none; margin-inline-start:32px;">` : ''}</label>`).join('')}${skipped.length ? `<p style="margin:8px 0 0; color:var(--muted)">לא יבוצע: ${skipped.map(esc).join(' ')}</p>` : ''}${buttons('<button class="btn" data-ok>אישור ✓</button><button class="btn ghost" data-no>ביטול</button>')}`);
    const picks = [...out.querySelectorAll('[data-pick]')], okBtn = out.querySelector('[data-ok]');
    const mins = i => Math.floor(Number(out.querySelector(`[data-min="${i}"]`)?.value));
    const sync = () => { const n = picks.filter(p => p.checked).length; okBtn.disabled = !n || picks.some((p, i) => p.checked && needsMin(ok[i]) && !(mins(i) >= 1 && mins(i) <= 600)); okBtn.textContent = n > 1 ? `אישור ${n} פעולות ✓` : 'אישור ✓'; };
    picks.forEach(p => p.onchange = sync); out.querySelectorAll('[data-min]').forEach(m => m.oninput = sync); sync();
    out.querySelector('[data-no]').onclick = () => say('בוטל. לא שונה כלום.');
    okBtn.onclick = async () => {
      const chosen = ok.map((a, i) => needsMin(a) ? { ...a, amount: mins(i) } : a).filter((_, i) => picks[i].checked);
      okBtn.disabled = true;
      let done = 0;
      try {
        say('מבצע...');
        for (const a of chosen) {
          if (problem(a, getContext())) continue;
          await execute(a); done++;
        }
        say(done === chosen.length ? (done > 1 ? `בוצעו ${done} פעולות ✓` : 'בוצע! ✓') : `בוצעו ${done} מתוך ${chosen.length}. השאר כבר לא אפשריות.`);
        input.value = '';
      } catch (err) { console.error(err); say(`בוצעו ${done} מתוך ${chosen.length}. בשאר השמירה נכשלה.`); }
    };
  }
  async function run(text) {
    if (!text.trim() || send.disabled) return;
    send.disabled = true; say('רגע, חושב...');
    try {
      const { mode, actions = [], reply = '', left } = await interpret(text.trim(), getContext());
      if (quota && Number.isInteger(left)) { quota.left = left; showQuota(); }
      const ctx = getContext();
      if (actions.length > 1) {
        if (mode === 'choose') {
          // חלופות: כל אחת נבדקת מול המצב הנוכחי, בלי לצבור
          const ok = actions.filter(a => !problem(a, ctx));
          if (!ok.length) return say(problem(actions[0], ctx));
          return pickActions(reply || 'מה לבצע?', ok, ok.map(a => describe(a, ctx).replace('?', '')), [], false);
        }
        const p = plan(actions, ctx);
        if (!p.ok.length) return say(p.skipped.join(' '));
        if (reply) p.skipped.push(reply);
        return pickActions('מה לבצע?', p.ok, p.lines, p.skipped, true);
      }
      const ok = actions.filter(a => !problem(a, ctx));
      if (!ok.length) return say(actions.length ? problem(actions[0], ctx) : reply || 'לא הבנתי. נסו לנסח אחרת.');
      if (needsMin(ok[0])) return pickActions('כמה דקות?', ok, [describe(ok[0], ctx).replace('?', '')], [], true);
      return confirmAction(ok[0]);
    } catch (err) {
      console.error(err);
      if (err.message === 'limit' && quota) { quota.left = 0; showQuota(); }
      say(err.message === 'limit' ? 'הגעתם לכל הפעולות של היום. אפשר להמשיך ידנית, ומחר תקתוקי חוזר.' : 'העוזר לא זמין כרגע. אפשר לבצע את הפעולה ידנית.');
    } finally { send.disabled = false; }
  }
  form.onsubmit = e => { e.preventDefault(); run(input.value); };
  // Enter שולח (Shift+Enter לשורה חדשה)
  input.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); run(input.value); } };
  el.querySelectorAll('[data-chip]').forEach(b => b.onclick = () => {
    const c = chips[b.dataset.chip];
    input.value = c.text; input.focus();
    if (c.run) run(input.value);
  });
}
