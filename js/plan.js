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

// הודעה קצרה להורים (או '' כשאין מה להציג)
export function planBannerHtml(meta) {
  const p = planStatus(meta);
  if (p.state === 'expired') {
    return `<div class="plan-banner expired">⏰ תקופת הניסיון הסתיימה, ולכן אי אפשר לשמור שינויים. הנתונים שלכם שמורים. להמשך שימוש יש ליצור קשר.</div>`;
  }
  if (p.state === 'trial' && p.daysLeft <= 7) {
    return `<div class="plan-banner">⏳ נשארו ${p.daysLeft} ימים לתקופת הניסיון. להמשך שימוש יש ליצור קשר.</div>`;
  }
  if (p.state === 'paid' && p.daysLeft <= 7) {
    return `<div class="plan-banner">⏳ המנוי מסתיים בעוד ${p.daysLeft} ימים.</div>`;
  }
  return '';
}
