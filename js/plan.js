// מצב מנוי של משפחה, מחושב ממסמך המשפחה (trialEndsAt / paidUntil).
// משפחה בלי trialEndsAt = ותיקה, ללא הגבלה. האכיפה האמיתית בכללי האבטחה בשרת; כאן רק תצוגה.
const DAY = 864e5;

export function toMs(v) {
  if (!v) return null;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (v instanceof Date) return v.getTime();
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  return null;
}

// state: 'legacy' | 'trial' | 'paid' | 'expired'
export function planStatus(meta, now = Date.now()) {
  const trial = toMs(meta?.trialEndsAt);
  const paid = toMs(meta?.paidUntil);
  if (trial === null) return { state: 'legacy', daysLeft: Infinity, writable: true };
  if (paid !== null && now < paid) return { state: 'paid', daysLeft: Math.ceil((paid - now) / DAY), writable: true };
  if (now < trial) return { state: 'trial', daysLeft: Math.ceil((trial - now) / DAY), writable: true };
  return { state: 'expired', daysLeft: 0, writable: false };
}

const WA_LINK = 'https://wa.me/972549460693?text=' + encodeURIComponent('שלום, אשמח להאריך את המנוי לתקתוקי');
const waButton = () => `<a class="btn" href="${WA_LINK}" target="_blank" rel="noopener">להארכה בוואטסאפ</a>`;
const inDays = n => (n <= 1 ? 'יום אחד' : n === 2 ? 'יומיים' : `${n} ימים`);

// מה נגמר: ניסיון או מנוי בתשלום
function planText(meta) {
  const p = planStatus(meta);
  const paid = toMs(meta?.paidUntil) !== null;
  if (p.state === 'expired') return { ...p, title: paid ? 'המנוי הסתיים' : 'תקופת הניסיון הסתיימה', text: 'אי אפשר לשמור שינויים, והילדים לא יכולים לסמן משימות. הנתונים שלכם שמורים.' };
  if (p.state === 'trial') return { ...p, title: `תקופת הניסיון מסתיימת בעוד ${inDays(p.daysLeft)}`, text: 'כדי שהילדים ימשיכו לסמן משימות, כדאי להאריך לפני הסיום.' };
  if (p.state === 'paid') return { ...p, title: `המנוי מסתיים בעוד ${inDays(p.daysLeft)}`, text: 'כדי שהילדים ימשיכו לסמן משימות, כדאי לחדש לפני הסיום.' };
  return { ...p, title: '', text: '' };
}

// הודעה קצרה להורים בראש המסך (או '' כשאין מה להציג)
export function planBannerHtml(meta) {
  const p = planText(meta);
  if (p.state !== 'expired' && !(p.daysLeft <= 7)) return '';
  return `<div class="plan-banner ${p.state === 'expired' ? 'expired' : ''}">${p.state === 'expired' ? '⏰' : '⏳'} ${p.title}. ${p.text}<br><a href="${WA_LINK}" target="_blank" rel="noopener">להארכה בוואטסאפ</a></div>`;
}

// חלונית קופצת להורים, פעם ביום במכשיר: 2 ימים לפני סוף ניסיון, 7 ימים לפני סוף מנוי, ואחרי הסיום.
export function showPlanPopup(meta) {
  const p = planText(meta);
  const due = p.state === 'expired' || (p.state === 'trial' && p.daysLeft <= 2) || (p.state === 'paid' && p.daysLeft <= 7);
  if (!due) return;
  const key = 'planpop:' + meta.id;
  const today = new Date().toDateString();
  try {
    if (localStorage.getItem(key) === today) return;
    localStorage.setItem(key, today);
  } catch {}
  const el = document.createElement('div');
  el.className = 'modal-backdrop';
  el.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" style="text-align:center;">
      <h3>⏰ ${p.title}</h3>
      <p>${p.text}</p>
      ${waButton()}
      <button class="btn ghost-btn" type="button" data-close>הבנתי</button>
    </div>`;
  el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-close]')) el.remove(); });
  document.body.appendChild(el);
}
