// מיתוג תקתוקי במסכי ההורים: ראש מסך, סיום עם הסיסמה, ובועת הודעה קצרה.
const base = new URL('../assets/taktuki/', import.meta.url).href;
const pose = name => `${base}s/${name}.png`;

export function heroHtml({ mascot, title, sub = '', badge = '', top = '' }) {
  return `
    <header class="tk-hero${top ? ' has-top' : ''}">
      ${top ? `<div class="tk-hero-top">${top}</div>` : ''}
      <div class="tk-hero-txt">
        <img class="tk-hero-logo" src="${base}brand/logo-light.png" alt="תקתוקי" width="150" height="52">
        ${badge ? `<span class="tk-badge">${badge}</span>` : ''}
        <h1>${title}</h1>
        ${sub ? `<p>${sub}</p>` : ''}
      </div>
      <img class="tk-hero-pose" src="${pose(mascot)}" alt="">
    </header>`;
}

export const footHtml = () => '<p class="tk-foot">עושים · מסמנים · חוגגים</p>';

// תקתוקי עם משפט קצר, למצבים ריקים ולרגעי הצלחה בתוך כרטיס.
export const sayHtml = (mascot, text) =>
  `<div class="tk-say"><img src="${pose(mascot)}" alt=""><p>${text}</p></div>`;

let timer = null;
export function tkToast(text, mascot = 'cheer') {
  document.querySelector('.tk-toast')?.remove();
  clearTimeout(timer);
  const el = document.createElement('div');
  el.className = 'tk-toast';
  el.setAttribute('role', 'status');
  el.innerHTML = `<img src="${pose(mascot)}" alt=""><span></span>`;
  el.querySelector('span').textContent = text;
  document.body.appendChild(el);
  timer = setTimeout(() => el.remove(), 2800);
}
