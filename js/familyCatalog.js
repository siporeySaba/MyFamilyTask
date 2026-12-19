// קטלוגים אישיים לכל משפחה: חנות (פריטים ומחירים) ומשימות נוספות.
// נשמרים על מסמך המשפחה: shopItems (רשימה מלאה; אם אין - ברירת המחדל) ו-customTasks (נוספות לקטלוג הקבוע).
import { DEFAULT_SHOP_ITEMS, SHOP_ITEMS } from './shopCatalog.js';
import { DEFAULT_TASKS, TASK_CATALOG } from './taskCatalog.js';

export const LIMITS = { shopItems: 60, customTasks: 40, name: 40, emoji: 8, maxCost: 9999 };

// הסרת תווים שמסוכנים ב-HTML, כדי שאפשר יהיה להציג טקסט של משפחה בכל מקום בבטחה.
const clean = (s, n) => String(s ?? '').replace(/[<>&"'`]/g, '').trim().slice(0, n);
const cleanId = s => String(s ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);

export function cleanShopItems(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const it of list.slice(0, LIMITS.shopItems)) {
    const id = cleanId(it?.id), name = clean(it?.name, LIMITS.name);
    const cost = Math.round(Number(it?.cost));
    if (!id || !name || seen.has(id) || !(cost >= 1) || cost > LIMITS.maxCost) continue;
    seen.add(id);
    out.push({ id, name, emoji: clean(it?.emoji, LIMITS.emoji) || '🎁', cost });
  }
  return out;
}

export function cleanCustomTasks(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set(DEFAULT_TASKS.map(t => t.id));
  const out = [];
  for (const t of list.slice(0, LIMITS.customTasks)) {
    const id = cleanId(t?.id), name = clean(t?.name, LIMITS.name);
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name, emoji: clean(t?.emoji, LIMITS.emoji) || '⭐' });
  }
  return out;
}

// נקרא אחרי טעינת מסמך המשפחה (db.getFamilyMeta). בלי shopItems = חנות ברירת המחדל.
export function applyFamilyCatalog(meta) {
  const shop = Array.isArray(meta?.shopItems) ? cleanShopItems(meta.shopItems) : DEFAULT_SHOP_ITEMS;
  SHOP_ITEMS.splice(0, SHOP_ITEMS.length, ...shop);
  TASK_CATALOG.splice(0, TASK_CATALOG.length, ...DEFAULT_TASKS, ...cleanCustomTasks(meta?.customTasks));
}

export function newId(prefix) {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
}
