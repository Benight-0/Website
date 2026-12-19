import { startPlayer, stopPlayer, showPlaylist } from './music.js';
import { playlists } from './music-library.js';
import { mountDrawing, unmountDrawing } from './blueprint.js';
export { prepareDrawing as prepareCreative } from './blueprint.js';

const studio = document.querySelector('.studio');
const pages = new Map(Array.from(studio.querySelectorAll('[data-creative]'),
  page => [page.dataset.creative, page]));
// In a script-free visit the fragments are native document anchors.
pages.forEach(page => page.removeAttribute('id'));
export const creativeRoutes = new Set(pages.keys());
for (const node of studio.querySelectorAll('[data-album]')) creativeRoutes.add('photography/' + node.dataset.album);
for (const node of studio.querySelectorAll('[data-country]')) creativeRoutes.add('travel/' + node.dataset.country);
for (const entry of playlists) creativeRoutes.add('music/' + entry.slug);
creativeRoutes.add('photography/shuffle');

const back = studio.querySelector('.back');
const parentNames = { blog: 'Blog', travel: 'Atlas', photography: 'Albums', music: 'Playlists' };
const destinations = {
  photography: () => import('./photography.js'),
  travel: () => import('./travel.js'),
  games: () => import('./games.js')
};
let currentPage, section, session;

export function hideCreative(leaving = true) {
  session?.abort();
  if (section === 'music') stopPlayer();
  if (leaving || section === 'creative') unmountDrawing(leaving);
  currentPage = section = null;
}

export function showCreative(route) {
  if (currentPage === route) return;
  const [key, subpage] = route.split('/');
  const keepPlaying = section === 'music' && key === 'music';
  if (keepPlaying) session.abort();
  else hideCreative(false);
  session = new AbortController();
  const { signal } = session;
  currentPage = route;
  section = key;
  const page = pages.get(key);
  const home = key === 'creative';
  const parent = page.matches('.story') ? 'blog' : subpage ? key : '';
  pages.forEach(node => node.hidden = node !== page);
  studio.classList.toggle('front', home);
  studio.dataset.section = page.matches('.story') ? 'blog' : key;
  studio.dataset.view = subpage || '';
  back.toggleAttribute('data-home',home);
  back.href = home ? './' : parent ? '#' + parent : '#creative';
  back.lastChild.textContent = home ? ' Home' : parent ? ' ' + parentNames[parent] : ' Creative';
  const title = { creative: 'Creative', blog: 'Blog', games: 'Games', projects: 'Projects' }[key]
    || page.querySelector('h1').textContent;
  document.title = title + ' — Savyasachi Singh';
  if (home) mountDrawing();
  if (key === 'music') {
    showPlaylist(subpage);
    if (!keepPlaying) startPlayer();
  }
  if (parent) document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.defaultPrevented && !event.repeat) back.click();
  }, {signal});
  if (destinations[key]) {
    const error = page.querySelector('.load-error');
    error?.remove();
    page.setAttribute('aria-busy', 'true');
    destinations[key]().then(module => {
      if (!signal.aborted) module.mount(page, subpage, signal);
    }).catch(reason => {
      if (signal.aborted) return;
      console.error(reason);
      const retry = document.createElement('button');
      retry.className = 'load-error';
      retry.textContent = 'Unable to load this page. Reload';
      retry.onclick = () => location.reload();
      page.prepend(retry);
    }).finally(() => {
      if (!signal.aborted) page.removeAttribute('aria-busy');
    });
  }
}
