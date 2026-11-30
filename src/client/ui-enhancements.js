import './wildcard-vote.ts';
const pageClass = 'concept-off-page';

function addPager(list, size, label) {
  const bar = document.createElement('nav');
  bar.className = 'concept-pager';
  bar.setAttribute('aria-label', `${label} pages`);
  const previous = document.createElement('button');
  const count = document.createElement('span');
  const next = document.createElement('button');
  previous.type = next.type = 'button';
  previous.textContent = '← Previous';
  next.textContent = 'Next →';
  count.setAttribute('aria-live', 'polite');
  bar.append(previous, count, next);
  list.parentElement.insertBefore(bar, list.nextSibling);
  let page = 0;
  const render = () => {
    const entries = [...list.children];
    const pages = Math.max(1, Math.ceil(entries.length / size));
    page = Math.min(page, pages - 1);
    entries.forEach((entry, i) => entry.classList.toggle(pageClass, Math.floor(i / size) !== page));
    count.textContent = `${page + 1} / ${pages}`;
    previous.disabled = page === 0;
    next.disabled = page === pages - 1;
    bar.hidden = entries.length <= size;
  };
  previous.addEventListener('click', () => { page--; render(); });
  next.addEventListener('click', () => { page++; render(); });
  new MutationObserver(render).observe(list, { childList: true });
  const tabs = list.closest('.stable-modal-card, .standings-modal-card')?.querySelectorAll('[role="tab"]');
  tabs?.forEach(tab => tab.addEventListener('click', () => { page = 0; }));
  render();
}

addPager(document.querySelector('#stable-acc-grid'), 2, 'Shop items');
addPager(document.querySelector('#standings-list'), 4, 'Standings');
addPager(document.querySelector('.rules-stack'), 2, 'Rules');

// Keep the full runner description available even in the compact paddock.
const bio = document.querySelector('#hero-bio');
const bioDialog = document.createElement('div');
bioDialog.className = 'overlay-scrim hidden';
bioDialog.setAttribute('role', 'dialog');
bioDialog.setAttribute('aria-modal', 'true');
bioDialog.setAttribute('aria-labelledby', 'concept-bio-title');
bioDialog.innerHTML = '<div class="steward-note-card"><div class="steward-note-head"><span class="brass-eyebrow">RUNNER PROFILE</span><button type="button" class="modal-close-btn" aria-label="Close runner profile">✕</button></div><h3 class="steward-note-title" id="concept-bio-title"></h3><p class="steward-note-body"></p></div>';
document.querySelector('#app').append(bioDialog);
const closeBio = () => { bioDialog.classList.add('hidden'); bio.focus(); };
bioDialog.querySelector('button').addEventListener('click', closeBio);
bioDialog.addEventListener('click', event => { if (event.target === bioDialog) closeBio(); });
bioDialog.addEventListener('keydown', event => { if (event.key === 'Escape') closeBio(); });
bio.addEventListener('click', () => {
  bioDialog.querySelector('h3').textContent = document.querySelector('#hero-name').textContent;
  bioDialog.querySelector('p').textContent = bio.textContent;
  bioDialog.classList.remove('hidden');
  bioDialog.querySelector('button').focus();
});


if (import.meta.env.DEV) {
const studio = document.querySelector('.mod-studio-body');
const studioLeft = studio.querySelector('.mod-studio-left');
const studioRight = studio.querySelector('.mod-studio-right');
const [nameField, coatField, riderField, independent, buildField] = studioRight.children;
const [eyeStyle, eyeColor, boots] = independent.querySelectorAll('.mod-field');
const sections = [
  ['Preview', [studioLeft]],
  ['Name', [nameField]],
  ['Coat', [coatField]],
  ['Rider', [riderField]],
  ['Eyes', [independent, eyeStyle, eyeColor]],
  ['Hooves', [independent, boots]],
  ['Build', [buildField]],
];
const tabs = document.createElement('div');
tabs.className = 'concept-studio-tabs';
tabs.setAttribute('role', 'tablist');
tabs.setAttribute('aria-label', 'Horse studio sections');
studio.before(tabs);
function showSection(index) {
  const active = sections[index][1];
  [studioLeft, nameField, coatField, riderField, independent, eyeStyle, eyeColor, boots, buildField]
    .forEach(node => node.classList.toggle(pageClass, !active.includes(node)));
  studioRight.classList.toggle(pageClass, index === 0);
  [...tabs.children].forEach((button, i) => button.setAttribute('aria-selected', String(i === index)));
}
sections.forEach(([name], index) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.role = 'tab';
  button.textContent = name;
  button.addEventListener('click', () => showSection(index));
  tabs.append(button);
});
showSection(1);


}
