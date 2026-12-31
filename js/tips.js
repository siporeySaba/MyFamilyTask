// טיפ היום להורים. כל משפחה מתחילה מהטיפ הראשון ביום ההרשמה שלה,
// ומשפחה שנרשמה לפני שהתכונה עלתה מתחילה ביום העלייה. אחרי הטיפ האחרון חוזרים להתחלה.
import { toMs } from './plan.js';

const FEATURE_START = new Date(2026, 11, 28).getTime();

const PRINT = { href: '../shop/print.html', label: 'להדפסת המחירון', blank: true };
const SHOP = { href: '../catalog/index.html', label: 'לעריכת החנות' };
const TASKS = { href: '../setup/index.html', label: 'להגדרת המשימות' };

export const TIPS = [
  { text: 'הקימו פינת "חנות" בבית, כדי שהילדים יראו למה הם צוברים נקודות.' },
  { text: 'הדפיסו את המחירון ותלו אותו ליד החנות.', link: PRINT },
  { text: 'בחרו לחנות דברים שהילדים באמת אוהבים. שווה לשאול אותם.', link: SHOP },
  { text: 'כתבו פרס ליעד המשפחתי, כך הילדים יעודדו זה את זה לסיים את כל המשימות.', link: { scroll: 'family-prize', label: 'לכתיבת הפרס' } },
  { text: 'קשה בבוקר? קבעו בונוס נקודות למי שמסיים את המשימה בזריזות.', link: TASKS },
  { text: 'משימה שתמיד נדחית? קבעו לה שעה אחרונה, ואחריה היא ננעלת.', link: TASKS },
  { text: 'נמרחים עם הפיג\'מה? פתחו את הילד, וב"משימות היום" הפעילו טיימר של חמש דקות.' },
  { text: 'מתחילים בקטן: 4–5 משימות שהילד באמת יכול להצליח בהן. אחרי שבוע מוסיפים.', link: TASKS },
  { text: 'כתבו מילה טובה לילדים על משהו מסוים שעשו אתמול. היא תופיע להם במסך הפתיחה.' },
  { text: 'ילד עזר בלי שביקשו? פתחו אותו ותנו "⭐ בונוס".' },
  { text: 'כדאי שיהיו בחנות גם פרסים קרובים וגם חלום גדול.', link: SHOP },
  { text: 'לא כל פרס חייב להיות ממתק: "לבחור מה אוכלים בשבת", "עוד סיפור לפני השינה".', link: SHOP },
  { text: 'הציצו ב"השבוע האחרון" אצל כל ילד, ותראו איפה הוא מצליח ואיפה נתקע.' },
  { text: 'סומן בלי שנעשה? מבטלים בנחת: "תעשה, ותסמן שוב". בלי עונש נוסף.' },
];

const dayStart = ms => new Date(ms).setHours(0, 0, 0, 0);
const seenKey = meta => `tip:${meta.id}`;

export function tipIndex(meta, now = Date.now()) {
  const start = Math.max(toMs(meta?.createdAt) || 0, FEATURE_START);
  const days = Math.max(0, Math.round((dayStart(now) - dayStart(start)) / 864e5));
  return days % TIPS.length;
}

// החלונית פתוחה רק בכניסה הראשונה של כל יום; בהמשך היום היא סגורה, ונפתחת בלחיצה.
let openNow = null; // נשמר בין ציורי מסך באותה כניסה

export function tipCardHtml(meta) {
  if (!meta) return '';
  if (openNow === null) {
    const today = String(dayStart(Date.now()));
    try { openNow = localStorage.getItem(seenKey(meta)) !== today; localStorage.setItem(seenKey(meta), today); }
    catch { openNow = false; /* בלי זיכרון: סגורה */ }
  }
  const { text, link } = TIPS[tipIndex(meta)];
  const action = !link ? ''
    : link.scroll ? `<button class="btn secondary" type="button" data-tip-scroll="${link.scroll}">${link.label}</button>`
    : `<a class="btn secondary" href="${link.href}"${link.blank ? ' target="_blank"' : ''}>${link.label}</a>`;
  return `
    <details class="card kid-panel adm" data-id="tip" id="tip-card"${openNow ? ' open' : ''} style="border:2px solid var(--primary-soft);">
      <summary><span class="kid-title">💡 טיפ היום</span><img src="../assets/taktuki/s/wave.png" alt="" width="44" height="44" style="object-fit:contain; flex:none; margin-inline-start:auto;"></summary>
      <div class="tk-say"><p>${text}</p></div>
      <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
        ${action}
        <button class="btn ghost" type="button" id="tip-ok" style="padding:6px 16px; min-height:0; font-size:.9rem; border:2px solid var(--primary); border-radius:999px; text-decoration:none; margin-inline-start:auto;">הבנתי</button>
      </div>
    </details>`;
}

export function bindTipCard() {
  const card = document.getElementById('tip-card');
  card?.addEventListener('toggle', () => { openNow = card.open; });
  document.getElementById('tip-ok')?.addEventListener('click', () => { card.open = false; });
  document.querySelector('[data-tip-scroll]')?.addEventListener('click', e => {
    const el = document.getElementById(e.currentTarget.dataset.tipScroll);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el?.focus({ preventScroll: true });
  });
}
