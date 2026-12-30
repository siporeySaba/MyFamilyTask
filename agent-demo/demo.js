import { mountAgent } from '../js/agent.js';
import { parse } from './parser.js';
import { DEFAULT_SHOP_ITEMS as shop } from '../js/shopCatalog.js';

const task = (id, name) => ({ id, name, done: false });
const hw = () => task('homework', 'שיעורי בית'), teeth = () => task('brush-teeth', 'צחצוח שיניים');
const kids = [
  { id: 'd', name: 'דוד', points: 180, tasks: [hw(), teeth(), task('custom-space', 'לטוס לחלל')], pending: [] },
  { id: 'z', name: 'זיו', points: 95, tasks: [hw(), teeth()], pending: [] },
  { id: 'm', name: 'משה', points: 260, tasks: [teeth()], pending: [{ id: 'o1', itemId: 'kinder' }] },
];
const getContext = () => ({ kids, shop });

function draw() {
  document.getElementById('kids').innerHTML = kids.map(k => `
    <p style="margin:10px 0"><b>${k.name}</b> · 🎁 ${k.points} נקודות<br>
    <small>${k.tasks.map(t => `${t.done ? '✅' : '⬜'} ${t.name}`).join(' · ')}${k.pending.length ? ' · 🛍️ ביצת קינדר מחכה למסירה' : ''}</small></p>`).join('');
}

async function execute(a) {
  const kid = kids.find(k => k.id === a.kidId);
  if (a.type === 'task') kid.tasks.find(t => t.id === a.taskId).done = true;
  if (a.type === 'grant') kid.points += a.amount;
  if (a.type === 'deduct') kid.points -= a.amount;
  if (a.type === 'buy') kid.points -= shop.find(i => i.id === a.itemId).cost;
  if (a.type === 'deliver') kid.pending = kid.pending.filter(o => o.id !== a.orderId);
  draw();
}

mountAgent(document.getElementById('agent'), {
  getContext, execute, interpret: parse,
  quota: { left: 30, limit: 30 },
  chips: ['תסמן לזיו שיעורי בית', 'תוסיף 20 נקודות לדוד', 'תוריד למשה ביצת קינדר', 'תסמן לדוד לטוס לחלל'].map(t => ({ label: t, text: t, run: true })),
});
draw();
