// הסברים של תקתוקי במסך ההורים: חלון קופץ עם טקסט והקלטה, וכפתור "?" קטן ליד כל נושא.
// match: טקסט מתוך הכותרת שלידה מוסיפים את הכפתור. ההקלטה: assets/help/<id>.mp3
export const HELP = [
  { id: 'welcome', title: 'ברוכים הבאים', text: 'היי! אני תקתוקי. ברוכים הבאים למסך ההורים. ליד כל נושא חשוב יש כפתור קטן עם סימן שאלה. לוחצים עליו, ואני מסביר.' },
  { id: 'agent', match: 'תנו לתקתוקי', title: 'תקתוקי עובד בשבילכם', text: 'כאן כותבים לי במשפט אחד מה לעשות, למשל: תסמן לדני שיעורי בית. אני מראה מה הבנתי, ושום דבר לא קורה עד שמאשרים.' },
  { id: 'report', match: 'הדוח השבועי', title: 'הדוח השבועי', text: 'זה הדוח השבועי. בכל יום שישי הוא מתחלף. רואים בו כמה כל ילד צבר והוציא, ואיזה משימות היו לו קשות. אפשר גם להדפיס אותו.' },
  { id: 'kid', title: 'הכרטיס של הילד', text: 'זה הכרטיס של הילד. לוחצים עליו ונפתחים הנקודות, המשימות של היום, שיעורי הבית והבונוסים.' },
  { id: 'points', title: 'הנקודות', text: 'יש שלושה מספרים. היום, זה מה שהילד צבר היום. יתרה, זה מה שאפשר לקנות איתו. וסך הכול, כל מה שצבר מההתחלה.' },
  { id: 'timed', match: 'משימות היום', title: 'משימות היום', text: 'כאן רואים את המשימות של היום. אפשר להפעיל טיימר בדקות, לנעול משימה, לפתוח אותה, לסמן שבוצעה, או לבטל סימון.' },
  { id: 'orders', match: 'מחנות ההפתעות', title: 'מחכה למסירה', text: 'כאן מחכות ההפתעות שהילד קנה בחנות. אחרי שנתתם לו אותן, לוחצים: נמסר.' },
  { id: 'redeem', match: 'מימוש תגמול –', title: 'מימוש תגמול', text: 'מימוש תגמול מוריד נקודות מהיתרה. בוחרים הפתעה מהרשימה, או כותבים כמה נקודות, ולוחצים על הכפתור.' },
  { id: 'grant', match: 'בונוס –', title: 'בונוס', text: 'רוצים לפרגן? כאן מוסיפים נקודות בונוס. הן נכנסות מיד ליתרה של הילד.' },
  { id: 'homework', match: 'שיעורי בית להיום', title: 'שיעורי בית', text: 'כאן כותבים את שיעורי הבית של היום. הילד רואה אותם במסך שלו.' },
  { id: 'goal', match: 'היעד המשפחתי', title: 'היעד המשפחתי', text: 'זה היעד המשפחתי. כשהילדים צוברים יחד מאה ועשרים נקודות, כל הבית מקבל פרס. אתם בוחרים מה הפרס.' },
  { id: 'stock', match: 'מלאי בחנות', title: 'מלאי בחנות', text: 'נגמר משהו בבית? מסמנים אותו ולוחצים: אזל מהמלאי. הילדים לא יוכלו לקנות אותו, עד שתחזירו אותו.' },
  { id: 'blessing', match: 'מילה מאבא ואמא', title: 'מילה מאבא ואמא', text: 'כאן כותבים מילה טובה מאבא ואמא. היא מופיעה לכל הילדים במסך הראשי.' },
  { id: 'devices', match: 'מכשירי ילדים', title: 'מכשירי ילדים', text: 'כאן מחברים את הטאבלט של הילדים. כותבים למי המכשיר, לוחצים: הוספת מכשיר, ומקלידים בטאבלט את הקוד שמקבלים.' },
  { id: 'referral', match: 'חבר מביא חבר', title: 'חבר מביא חבר', text: 'אהבתם? שתפו את הקוד שלכם עם חברים. על כל שלוש משפחות שמצטרפות ומשלמות, מקבלים חודש חינם.' },
  { id: 'pin', match: 'שינוי קוד הורים', title: 'קוד הורים', text: 'קוד ההורים פותח את מסך הניהול. כאן אפשר להחליף אותו. בחרו קוד שהילדים לא יודעים.' },
  { id: 'delete', match: 'מחיקת המשפחה', title: 'מחיקת המשפחה', text: 'זהירות! הכפתור כאן מוחק את המשפחה ואת כל הנתונים לתמיד. אי אפשר לשחזר.' },
  { id: 'nav', match: 'עוד באפשרותכם', title: 'עוד מסכים', text: 'כאן יש עוד מסכים: הוספת ילדים ומשימות, שינוי הפרסים בחנות, מחירון להדפסה ומדריך.' },
];

const byId = id => HELP.find(h => h.id === id);
const asset = p => new URL('../assets/' + p, import.meta.url).href;
const SEEN = 'tk-help-welcome';
let audio;

const stop = () => { audio?.pause(); audio = null; };

export function openHelp(id, { autoplay = true } = {}) {
  const h = byId(id);
  if (!h) return;
  stop();
  document.querySelector('dialog.tk-help')?.remove();
  const d = document.createElement('dialog');
  d.className = 'tk-help';
  d.innerHTML = `
    <img src="${asset('taktuki/s/wave.png')}" alt="" width="110" height="110">
    <h3></h3><p></p>
    <div class="tk-help-actions">
      <button type="button" class="btn" data-play></button>
      <button type="button" class="btn ghost" data-close>הבנתי</button>
    </div>`;
  d.querySelector('h3').textContent = h.title;
  d.querySelector('p').textContent = h.text;
  const play = d.querySelector('[data-play]');
  const label = on => { play.textContent = on ? '⏸️ עצירה' : '▶️ שמעו את תקתוקי'; };
  label(false);
  const start = () => {
    stop();
    const a = audio = new Audio(asset(`help/${id}.mp3`));
    a.onended = a.onpause = () => label(false);
    // דפדפן עלול לחסום ניגון אוטומטי; אז נשאר כפתור ההשמעה
    a.play().then(() => label(true)).catch(() => label(false));
  };
  play.onclick = () => audio && !audio.paused ? stop() : start();
  d.querySelector('[data-close]').onclick = () => d.close();
  d.onclick = e => { if (e.target === d) d.close(); };
  d.onclose = () => { stop(); d.remove(); };
  document.body.append(d);
  d.showModal();
  if (autoplay) start();
}

const helpButton = id => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'tk-q';
  b.dataset.help = id;
  b.textContent = '?';
  b.setAttribute('aria-label', 'הסבר: ' + byId(id).title);
  // בתוך כותרת של חלונית: לא לפתוח או לסגור אותה
  b.onclick = e => { e.preventDefault(); e.stopPropagation(); openHelp(id); };
  return b;
};

// מוסיף כפתורי "?" אחרי כל ציור של המסך (בטוח להריץ שוב ושוב)
export function addHelp(root) {
  const put = (el, id) => { if (el && !el.querySelector(':scope > .tk-q')) el.append(helpButton(id)); };
  const titles = [...root.querySelectorAll('h2, summary, label, .pts-box-title, .adm-orders-title')]
    .filter(el => !el.closest('.stock-grid, .report > div'));
  for (const h of HELP) {
    if (!h.match) continue;
    for (const el of titles) {
      if (!el.textContent.includes(h.match)) continue;
      put(el.querySelector(':scope > .kid-title') || el, h.id);
    }
  }
  root.querySelectorAll('.kid-panel.adm').forEach(p => {
    if (['agent', 'report', 'stock'].includes(p.dataset.id)) return;
    put(p.querySelector(':scope > summary > .kid-title'), 'kid');
    put(p.querySelector('.points-row'), 'points');
  });
}

export function welcomeOnce() {
  try {
    if (localStorage.getItem(SEEN)) return;
    localStorage.setItem(SEEN, '1');
  } catch { return; }
  openHelp('welcome');
}
