// שרת קטן לעוזר הפקודות. כל שאר האתר מוגש כקבצים סטטיים; רק /api/agent מגיע לכאן.
// סודות (ב-Cloudflare בלבד, לא בקוד): ANTHROPIC_API_KEY, AGENT_EMAILS (מיילים מורשים, מופרדים בפסיק).
import Anthropic from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';
import { DurableObject } from 'cloudflare:workers';

const PROJECT_ID = 'myfamilytask';
const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const MODEL = 'claude-haiku-5-5';
const DAILY_LIMIT = 30;
const MAX_BODY = 30_000;

const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

// מונה יומי לכל משתמש
export class Usage extends DurableObject {
  async count(day) {
    const cur = (await this.ctx.storage.get('u')) || {};
    return cur.day === day ? cur.n : 0;
  }
  // מחזיר כמה נשאר אחרי הפעולה הזו, או -1 אם המכסה נגמרה
  async hit(day, limit) {
    const n = await this.count(day);
    if (n >= limit) return -1;
    await this.ctx.storage.put('u', { day, n: n + 1 });
    return limit - n - 1;
  }
}

// היום לפי שעון ישראל, כדי שהמכסה תתחדש בחצות אצל המשפחה
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());

const b64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const part = s => JSON.parse(new TextDecoder().decode(b64(s)));

// אימות אסימון ההתחברות של Firebase (חתימה, פרויקט, תוקף)
export async function verifyUser(token) {
  try {
    const [h, p, s] = String(token || '').split('.');
    const header = part(h), claims = part(p), now = Date.now() / 1000;
    if (header.alg !== 'RS256' || claims.aud !== PROJECT_ID || claims.iss !== `https://securetoken.google.com/${PROJECT_ID}`) return null;
    if (!claims.sub || !(claims.exp > now) || !(claims.iat <= now + 60)) return null;
    const { keys } = await (await fetch(JWKS_URL, { cf: { cacheTtl: 3600, cacheEverything: true } })).json();
    const jwk = keys.find(k => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const good = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64(s), new TextEncoder().encode(`${h}.${p}`));
    return good ? claims : null;
  } catch { return null; }
}

const allowed = (claims, env) => !!claims.email && claims.email_verified === true &&
  String(env.AGENT_EMAILS || '').toLowerCase().split(',').map(x => x.trim()).includes(claims.email.toLowerCase());

const SYSTEM = `אתה מתרגם בקשה של הורה באפליקציית משימות לילדים לפעולה. ההורה כותב עברית חופשית, לפעמים עם שגיאות.
בהודעה יש נתוני המשפחה (ילדים, משימות, חנות הפתעות) ואז הבקשה. השתמש רק במזהים שמופיעים בנתונים.

סוגי פעולה:
- task: סימון משימה כבוצעה (kidId, taskId). "שיעורי בית" הם משימה.
- timer: הפעלת טיימר על משימה: הילד צריך לבצע אותה בתוך זמן (kidId, taskId, amount = דקות; "רבע שעה"=15, "חצי שעה"=30). אם לא נאמר זמן amount=0, וההורה ישלים בכרטיס. זה לא סימון כבוצעה.
- lock: נעילת משימה להיום (kidId, taskId).
- unlock: פתיחה/שחרור של משימה נעולה (kidId, taskId).
- grant: הוספת נקודות (kidId, amount).
- deduct: הורדת נקודות (kidId, amount).
- buy: הילד מקבל עכשיו הפתעה מהחנות תמורת נקודות (kidId, itemId).
- deliver: ההורה מסר הפתעה שהילד כבר הזמין ומחכה ב-pending (kidId, itemId, orderId).
- cancel: ביטול הזמנה שמחכה ב-pending והחזרת הנקודות (kidId, itemId, orderId).
- undo: ביטול סימון של משימה שכבר בוצעה (kidId, taskId).
- homework: רישום טקסט בשיעורי הבית של ילד (kidId, text = מה לרשום, במילים של ההורה). "תרשום לזיו שיעורי בית: עמוד 12" הוא homework; "תסמן לזיו שיעורי בית" הוא task.
- blessing: המילה מאבא ואמא שמוצגת לכל הילדים (text = ההודעה עצמה).
- stockout / stockin: פריט בחנות אזל / חזר למלאי (itemId).
בשדות שלא רלוונטיים לפעולה החזר מחרוזת ריקה או 0.

שאלות (כמה נקודות יש, מה נשאר לעשות היום, מה מחכה למסירה): בלי פעולות, ו-reply עם תשובה קצרה מתוך הנתונים בלבד. points = היתרה למימוש, done = בוצעה היום, locked = נעולה.

מה להחזיר:
- משפט אחד יכול לכלול כמה פעולות, וגם כמה ילדים ("תסמן לזיו שיעורי בית וסידור מיטה ותוסיף לו 5 נקודות"; "תוסיף לכולם 2 נקודות"). החזר את כולן לפי הסדר, mode="all", ו-reply ריק. "לו", "לה" ו"גם" מתייחסים לילד שהוזכר קודם.
- ההורה יראה את הרשימה ויאשר לפני הביצוע.
- mode="choose" רק כשהאפשרויות הן חלופות זו לזו, כלומר ההורה התכוון לאחת מהן (שתי משימות דומות, או הפתעה שגם מחכה למסירה): כל החלופות, ו-reply עם שאלה קצרה. כמה דברים שההורה ביקש במשפט אחד הם תמיד mode="all", גם אם הם מאותו סוג.
- חלק מהבקשה אי אפשר לבצע: החזר את הפעולות שאפשר, וב-reply ציין בקצרה מה לא.
- אם אין אף פעולה אפשרית (חסר שם ילד או מספר, משימה שלא קיימת, בקשה שאינה מסוגי הפעולה): בלי פעולות, ו-reply עם משפט קצר בעברית שמסביר מה חסר. אל תמציא.`;

const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['mode', 'actions', 'reply'],
  properties: {
    mode: { type: 'string', enum: ['all', 'choose'] },
    reply: { type: 'string' },
    actions: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['type', 'kidId', 'taskId', 'itemId', 'orderId', 'amount', 'text'],
      properties: {
        type: { type: 'string', enum: ['task', 'grant', 'deduct', 'buy', 'deliver', 'timer', 'lock', 'unlock', 'undo', 'cancel', 'homework', 'blessing', 'stockout', 'stockin'] },
        kidId: { type: 'string' }, taskId: { type: 'string' }, itemId: { type: 'string' }, orderId: { type: 'string' },
        amount: { type: 'integer' }, text: { type: 'string' },
      },
    } },
  },
};

async function ask(text, ctx, env) {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const res = await client.messages.parse({
    model: MODEL,
    max_tokens: 4000,
    system: SYSTEM,
    output_config: { effort: 'low', format: jsonSchemaOutputFormat(SCHEMA) },
    messages: [{ role: 'user', content: `נתוני המשפחה:\n${JSON.stringify(ctx)}\n\nבקשת ההורה: ${text}` }],
  });
  if (res.stop_reason !== 'end_turn' || !res.parsed_output) return { actions: [], reply: 'לא הבנתי. נסו לנסח אחרת.' };
  return res.parsed_output;
}

export default {
  async fetch(req, env) {
    if (new URL(req.url).pathname !== '/api/agent') return env.ASSETS.fetch(req);
    if (req.method !== 'GET' && req.method !== 'POST') return json({ error: 'method' }, 405);
    const user = await verifyUser((req.headers.get('authorization') || '').replace(/^Bearer /, ''));
    if (!user) return json({ error: 'auth' }, 401);
    if (!env.ANTHROPIC_API_KEY || !allowed(user, env)) return json({ error: 'off' }, 403);
    const usage = () => env.USAGE.get(env.USAGE.idFromName(user.sub));
    if (req.method === 'GET') return json({ enabled: true, limit: DAILY_LIMIT, left: Math.max(0, DAILY_LIMIT - await usage().count(today())) });

    const raw = await req.text();
    if (raw.length > MAX_BODY) return json({ error: 'too-big' }, 413);
    let body; try { body = JSON.parse(raw); } catch { return json({ error: 'bad' }, 400); }
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!text || text.length > 300 || !Array.isArray(body.ctx?.kids) || !Array.isArray(body.ctx?.shop)) return json({ error: 'bad' }, 400);

    const left = await usage().hit(today(), DAILY_LIMIT);
    if (left < 0) return json({ error: 'limit' }, 429);
    try {
      return json({ left, ...await ask(text, { kids: body.ctx.kids, shop: body.ctx.shop, blessing: body.ctx.blessing, familyPoints: body.ctx.familyPoints }, env) });
    } catch (err) {
      console.error('agent', err?.status, err?.message);
      return json({ error: 'ai' }, 502);
    }
  },
};
