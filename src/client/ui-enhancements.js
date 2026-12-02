const pageClass = 'concept-off-page';

function addPager(list, size, label) {
  if (!list) return;
  const bar = document.createElement('nav');
  bar.className = 'concept-pager';
  bar.setAttribute('aria-label', `${label} pages`);
  const previous = document.createElement('button');
  const count = document.createElement('span');
  const next = document.createElement('button');
  previous.type = next.type = 'button';
  previous.textContent = '←';
  next.textContent = '→';
  previous.className = 'pager-arrow-btn';
  next.className = 'pager-arrow-btn';
  previous.setAttribute('aria-label', `Previous ${label.toLowerCase()} page`);
  next.setAttribute('aria-label', `Next ${label.toLowerCase()} page`);
  previous.title = 'Previous';
  next.title = 'Next';
  count.setAttribute('aria-live', 'polite');
  bar.append(previous, count, next);
  list.parentElement.insertBefore(bar, list.nextSibling);
  let page = 0;
  const render = () => {
    const entries = [...list.children];
    const pageSize = typeof size === 'function' ? Math.max(1, size(list, bar)) : size;
    const pages = Math.max(1, Math.ceil(entries.length / pageSize));
    page = Math.max(0, Math.min(page, pages - 1));
    entries.forEach((entry, i) => entry.classList.toggle(pageClass, Math.floor(i / pageSize) !== page));
    count.textContent = `${page + 1} / ${pages}`;
    previous.disabled = page === 0;
    next.disabled = page === pages - 1;
    bar.hidden = entries.length <= pageSize || list.classList.contains('hidden');
  };
  previous.addEventListener('click', () => {
    if (page <= 0) return;
    page--;
    render();
  });
  next.addEventListener('click', () => {
    const entries = [...list.children];
    const pageSize = typeof size === 'function' ? Math.max(1, size(list, bar)) : size;
    const pages = Math.max(1, Math.ceil(entries.length / pageSize));
    if (page >= pages - 1) return;
    page++;
    render();
  });
  new MutationObserver(render).observe(list, { childList: true });
  new ResizeObserver(render).observe(list.parentElement);
  new ResizeObserver(render).observe(list);
  window.addEventListener('resize', render);
  const tabs = list.closest('.stable-modal-card, .standings-modal-card, .standings-page-card')?.querySelectorAll('[role="tab"]');
  tabs?.forEach(tab => tab.addEventListener('click', () => { page = 0; }));
  render();
}

addPager(document.querySelector('#stable-acc-grid'), (list, bar) => {
  const content = list.parentElement;
  const columns = getComputedStyle(list).gridTemplateColumns.split(' ').filter(Boolean).length || 1;
  const first = [...list.children].find(child => child.getBoundingClientRect().height > 0);
  const rowHeight = first?.getBoundingClientRect().height || 98;
  const available = Math.max(0, content.clientHeight - 16 - (bar.hidden ? 36 : bar.offsetHeight));
  const rows = Math.max(1, Math.floor((available + 7) / (rowHeight + 7)));
  return columns * rows;
}, 'Shop items');
addPager(document.querySelector('#standings-list'), (list) => {
  const available = list.clientHeight;
  if (available <= 0) return 10;
  const first = [...list.children].find(child => child.getBoundingClientRect().height > 0);
  const rowHeight = first?.getBoundingClientRect().height || 24;
  const gap = parseFloat(getComputedStyle(list).rowGap || getComputedStyle(list).gap || '2') || 2;
  const fitted = Math.floor((available + gap) / (rowHeight + gap));
  return Math.max(10, fitted);
}, 'Standings');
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
  const context = document.querySelector('#hero-weather-note')?.textContent?.trim();
  const credit = document.querySelector('#hero-stable-credit:not(.hidden)')?.textContent?.trim();
  bioDialog.querySelector('p').textContent = [context, credit, bio.dataset.fullBio].filter(Boolean).join(' · ');
  bioDialog.classList.remove('hidden');
  bioDialog.querySelector('button').focus();
});


const studio = document.querySelector('.mod-studio-body');
if (studio) {
const studioLeft = studio.querySelector('.mod-studio-left');
const studioRight = studio.querySelector('.mod-studio-right');
const [nameField, coatField, riderField, independent] = studioRight.children;
const [eyeStyle, eyeColor, boots] = independent.querySelectorAll('.mod-field');
const sections = [
  ['Name', [nameField]],
  ['Coat', [coatField]],
  ['Silks', [riderField]],
  ['Eyes', [independent, eyeStyle, eyeColor]],
  ['Hooves', [independent, boots]],
];
const tabs = document.createElement('div');
tabs.className = 'concept-studio-tabs';
tabs.setAttribute('role', 'tablist');
tabs.setAttribute('aria-label', 'Horse studio sections');
studio.before(tabs);
function showSection(index) {
  const active = sections[index][1];
  [nameField, coatField, riderField, independent, eyeStyle, eyeColor, boots]
    .forEach(node => node.classList.toggle(pageClass, !active.includes(node)));
  [...tabs.children].forEach((button, i) => button.setAttribute('aria-selected', String(i === index)));
  [...tabs.children].forEach((button, i) => button.tabIndex = i === index ? 0 : -1);
}
sections.forEach(([name], index) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.role = 'tab';
  button.textContent = name;
  button.addEventListener('click', () => showSection(index));
  tabs.append(button);
});
showSection(0);


}
