// עריכת החנות והמשימות האישיות של המשפחה (פריטים, מחירים, משימות נוספות).
import { onAuthChange, getFamilyIdForUser, signInWithGoogle, showDeviceNotice } from '../js/auth.js';
import { heroHtml, footHtml, tkToast } from '../js/brand.js';
import { addHelp, welcomeOnce } from '../js/help.js';
import { requireParentPin } from '../js/adminPin.js';
import { getFamilyMeta, getKids, updateFamilyMeta, updateKid } from '../js/db.js';
import { SHOP_ITEMS, DEFAULT_SHOP_ITEMS } from '../js/shopCatalog.js';
import { TASK_CATALOG, DEFAULT_TASKS } from '../js/taskCatalog.js';
import { cleanShopItems, cleanCustomTasks, newId, LIMITS } from '../js/familyCatalog.js';

const app = document.getElementById('app');
let familyId = null;
let shop = [];      // [{id, name, emoji, cost}]
let tasks = [];     // משימות אישיות בלבד [{id, name, emoji}]
let originalTaskIds = new Set();

const attr = s => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

onAuthChange(async user => {
  if (!user) {
    app.innerHTML = `
      <div style="text-align:center; max-width:560px; margin:24px auto; padding:0 16px;">
      ${heroHtml({ mascot: 'gift', badge: 'ניהול להורים', title: 'החנות והמשימות שלי', sub: 'מתחברים עם חשבון Google של המשפחה.' })}
        <p>כדי לערוך, יש להתחבר עם חשבון Google.</p>
        <button class="btn" id="signin">התחברות עם Google</button>
      </div>`;
    document.getElementById('signin').addEventListener('click', () => signInWithGoogle().catch(e => alert('ההתחברות נכשלה: ' + e.message)));
    return;
  }
  if (user.isAnonymous) return showDeviceNotice(app);
  familyId = await getFamilyIdForUser(user.uid);
  if (!familyId) { location.href = '../setup/index.html'; return; }
  const fam = await getFamilyMeta(familyId); // טוען את הקטלוגים של המשפחה
  await requireParentPin(app, familyId, fam);
  shop = SHOP_ITEMS.map(i => ({ ...i }));
  const defaultIds = new Set(DEFAULT_TASKS.map(t => t.id));
  tasks = TASK_CATALOG.filter(t => !defaultIds.has(t.id)).map(t => ({ id: t.id, name: t.name, emoji: t.emoji }));
  originalTaskIds = new Set(tasks.map(t => t.id));
  render();
});

function shopRow(it, i) {
  return `<div class="cat-row" data-i="${i}">
    <input class="c-emoji" data-f="emoji" value="${attr(it.emoji)}" maxlength="${LIMITS.emoji}" aria-label="אימוג'י">
    <input class="c-name" data-f="name" value="${attr(it.name)}" maxlength="${LIMITS.name}" placeholder="שם הפריט" aria-label="שם">
    <input class="c-cost" data-f="cost" type="number" min="1" max="${LIMITS.maxCost}" inputmode="numeric" value="${attr(it.cost)}" aria-label="מחיר בנקודות"><span class="cat-unit">נק׳</span>
    <button class="btn ghost c-del" data-del-shop="${i}" aria-label="מחיקה">🗑️</button>
  </div>`;
}

function taskRow(t, i) {
  return `<div class="cat-row" data-i="${i}">
    <input class="c-emoji" data-f="emoji" value="${attr(t.emoji)}" maxlength="${LIMITS.emoji}" aria-label="אימוג'י">
    <input class="c-name" data-f="name" value="${attr(t.name)}" maxlength="${LIMITS.name}" placeholder="שם המשימה" aria-label="שם">
    <button class="btn ghost c-del" data-del-task="${i}" aria-label="מחיקה">🗑️</button>
  </div>`;
}

function render() {
  app.innerHTML = `
    ${heroHtml({ mascot: 'gift', badge: 'ניהול להורים', title: 'החנות והמשימות שלי', sub: 'בוחרים אילו הפתעות ומשימות מחכות לילדים.' })}
    <p style="margin:0 0 8px"><a class="btn ghost" href="../admin/index.html">‹ למסך הניהול</a></p>

    <div class="card">
      <h2>חנות ההפתעות</h2>
      <p class="cat-note">שם, אימוג'י ומחיר בנקודות לכל פריט. פריט שמחקתם נעלם מהחנות; הזמנות קודמות נשארות בהיסטוריה. עד ${LIMITS.shopItems} פריטים.</p>
      <div id="shop-rows">${shop.map(shopRow).join('') || '<p class="cat-note">אין פריטים בחנות.</p>'}</div>
      <div class="cat-actions">
        <button class="btn secondary" id="add-shop" ${shop.length >= LIMITS.shopItems ? 'disabled' : ''}>+ פריט חדש</button>
        <button class="btn ghost" id="reset-shop">↺ חזרה לחנות ברירת המחדל</button>
      </div>
    </div>

    <div class="card">
      <h2>משימות משלי</h2>
      <p class="cat-note">משימות נוספות לבחירה, לצד הקטלוג הרגיל. אחרי ההוספה בוחרים אותן לכל ילד במסך "עריכת ילדים ומשימות". מחיקת משימה מסירה אותה מהילדים. עד ${LIMITS.customTasks} משימות.</p>
      <div id="task-rows">${tasks.map(taskRow).join('') || '<p class="cat-note">עדיין לא הוספתם משימות משלכם.</p>'}</div>
      <div class="cat-actions">
        <button class="btn secondary" id="add-task" ${tasks.length >= LIMITS.customTasks ? 'disabled' : ''}>+ משימה חדשה</button>
      </div>
    </div>

    <button class="btn" id="save">שמירה</button>
    <p id="msg" class="cat-note" style="text-align:center;"></p>
    ${footHtml()}
  `;

  app.querySelectorAll('#shop-rows input').forEach(el => el.addEventListener('input', e => {
    const row = shop[e.target.closest('.cat-row').dataset.i];
    row[e.target.dataset.f] = e.target.value;
  }));
  app.querySelectorAll('#task-rows input').forEach(el => el.addEventListener('input', e => {
    const row = tasks[e.target.closest('.cat-row').dataset.i];
    row[e.target.dataset.f] = e.target.value;
  }));
  app.querySelectorAll('[data-del-shop]').forEach(b => b.addEventListener('click', () => { shop.splice(+b.dataset.delShop, 1); render(); }));
  app.querySelectorAll('[data-del-task]').forEach(b => b.addEventListener('click', () => { tasks.splice(+b.dataset.delTask, 1); render(); }));
  document.getElementById('add-shop').addEventListener('click', () => { shop.push({ id: newId('s'), name: '', emoji: '🎁', cost: 100 }); render(); });
  document.getElementById('add-task').addEventListener('click', () => { tasks.push({ id: newId('c'), name: '', emoji: '⭐' }); render(); });
  document.getElementById('reset-shop').addEventListener('click', () => {
    if (!confirm('להחליף את החנות במחירון ברירת המחדל? פריטים ומחירים שערכתם יימחקו (רק לאחר שמירה).')) return;
    shop = DEFAULT_SHOP_ITEMS.map(i => ({ ...i }));
    render();
  });
  document.getElementById('save').addEventListener('click', save);
  addHelp(app, 'catalog');
  welcomeOnce('catalog-welcome');
}

async function save() {
  const msg = document.getElementById('msg');
  const btn = document.getElementById('save');
  const badShop = shop.find(i => !String(i.name).trim() || !(Math.round(Number(i.cost)) >= 1));
  if (badShop) { msg.textContent = 'לכל פריט בחנות צריכים להיות שם ומחיר (מספר חיובי).'; return; }
  const badTask = tasks.find(t => !String(t.name).trim());
  if (badTask) { msg.textContent = 'לכל משימה צריך להיות שם.'; return; }

  const shopItems = cleanShopItems(shop);
  const customTasks = cleanCustomTasks(tasks);
  btn.disabled = true; msg.textContent = 'שומר…';
  try {
    await updateFamilyMeta(familyId, { shopItems, customTasks });
    // משימה אישית שנמחקה: להסיר אותה מהילדים
    const kept = new Set(customTasks.map(t => t.id));
    const removed = [...originalTaskIds].filter(id => !kept.has(id));
    if (removed.length) {
      const kids = await getKids(familyId);
      for (const kid of kids) {
        const sel = kid.selectedTasks || [];
        const next = sel.filter(s => !removed.includes(s.taskId));
        if (next.length !== sel.length) await updateKid(familyId, kid.id, { selectedTasks: next });
      }
    }
    originalTaskIds = new Set(customTasks.map(t => t.id));
    shop = shopItems; tasks = customTasks;
    render();
    document.getElementById('msg').textContent = 'נשמר ✓';
    tkToast('החנות והמשימות נשמרו!');
  } catch (err) {
    btn.disabled = false;
    msg.textContent = 'השמירה נכשלה: ' + err.message;
  }
}
