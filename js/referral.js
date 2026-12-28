// "חבר מביא חבר": כרטיס השיתוף במסך ההורים. ההטבה עצמה מאושרת ידנית בניהול-העל.
export const REF_PER_MONTH = 3; // כמה חברים משלמים מזכים בחודש חינם

const SITE = new URL('../', import.meta.url).href;

export function shareText(code) {
  return `אנחנו משתמשים בתקתוקי, משימות ופרסים לילדים. קוד ההצטרפות שלנו: ${code}\nלהרשמה: ${SITE}setup/index.html?code=${code}\nפרטים: ${SITE}welcome/`;
}

export function referralCardHtml(code) {
  if (!code) return '';
  return `
    <div class="card">
      <h2>🎁 חבר מביא חבר</h2>
      <p style="color:var(--muted); margin-top:0;">על כל ${REF_PER_MONTH} משפחות שנרשמות עם הקוד שלכם ומשלמות על מנוי, אתם מקבלים חודש חינם.</p>
      <div class="num" dir="ltr" style="font-size:1.8rem; font-weight:800; letter-spacing:.12em; text-align:center; margin:6px 0;">${code}</div>
      <div style="display:flex; flex-wrap:wrap; gap:8px; justify-content:center; align-items:center;">
      <a class="btn" href="https://wa.me/?text=${encodeURIComponent(shareText(code))}" target="_blank" rel="noopener">שיתוף בוואטסאפ</a>
      <button class="btn ghost" type="button" id="ref-copy">העתקה לסטטוס</button>
      </div>
    </div>`;
}
