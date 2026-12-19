import { typeGreeting } from './typewriter.js';
import { showCreative, hideCreative, creativeRoutes, prepareCreative } from './creative.js';

const pages = Object.fromEntries(Array.from(document.querySelectorAll('[data-page]'),
  page => [page.dataset.page, page]));
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const entry = pages.home;
const print = entry.querySelector('.print');
const photo = print.querySelector('.photograph');
const portrait = pages.professional.querySelector('.home-portrait');
const panels = new Map(Array.from(pages.professional.querySelectorAll('[data-professional]'),
  panel => [panel.dataset.professional, panel]));
const ribbonLinks = pages.professional.querySelectorAll('.ribbon-sections a');
const skip = pages.professional.querySelector('.skip');
const editor = () => new URLSearchParams(location.search).get('wordmark') === 'edit';
let current, transition, timeline, preloaded, reader;
let stopTyping = () => {};
history.scrollRestoration = 'manual';

function professionalPanel(route) {
  if (panels.has(route)) return route;
  if (route.startsWith('event-') && document.getElementById(route)?.matches('.timeline > li')) return 'timeline';
}

function fromLocation() {
  const hash = location.hash.slice(1);
  if (hash === 'intro' || editor()) return 'professional';
  if (hash === 'profile') return 'timeline';
  if (professionalPanel(hash)) return hash;
  if (hash.startsWith('creative/')) return 'creative';
  return creativeRoutes.has(hash) ? hash : 'home';
}

// Fetch the two destinations in parallel while the greeting is typing.
// A preload doesn't start the timeline, evaluate Three.js or create a GPU context.
function preloadDestinations() {
  if (preloaded || navigator.connection?.saveData) return;
  preloaded = true;
  const modules = ['timeline.js'];
  if (!motion.matches) {
    modules.push('entrance.js', 'character/poses.js');
    if (window.WebGL2RenderingContext) {
      modules.push('character/studio.js', 'character/model.js', 'character/three.js');
    }
  }
  for (const href of modules) {
    const link = document.createElement('link');
    Object.assign(link, { rel: 'modulepreload', href, fetchPriority: 'low' });
    document.head.append(link);
  }
}

function selectPanel(name) {
  for (const [key, panel] of panels) panel.hidden = key !== name;
  const main = panels.get(name).querySelector('main') || panels.get(name);
  skip.hash = main.id;
  for (const link of ribbonLinks) {
    if (link.hash === '#' + name) {
      link.setAttribute('aria-current', 'page');
      document.title = 'Savyasachi Singh — ' + link.textContent;
    } else link.removeAttribute('aria-current');
  }
  return main;
}

function show(route, focus = true) {
  const panel = professionalPanel(route);
  const section = panel ? 'professional' : creativeRoutes.has(route) ? 'creative' : route;
  for (const [key, page] of Object.entries(pages)) {
    page.hidden = key !== section && !page.classList.contains('in-flight');
    page.inert = key !== section;
  }
  const leavingStudio = section !== 'creative' && creativeRoutes.has(current);
  if (leavingStudio) hideCreative();
  current = route;
  const target = panel ? selectPanel(panel) : pages[section];
  window.scrollTo(0, panel && panel !== 'timeline' ? history.state?.scrollY || 0 : 0);
  if (focus) {
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }
  if (panel === 'timeline') {
    if (timeline) timeline.showTimeline(route);
    else import('./timeline.js').then(module => {
      timeline = module;
      if (current === route) timeline.showTimeline(route);
    });
  } else {
    timeline?.measureTimeline();
    if (panel === 'resume' && !reader) {
      target.classList.add('reading');
      reader = import('./resume.js').catch(() => target.classList.remove('reading'));
    } else if (section === 'creative') showCreative(route);
    else if (section === 'home') {
      document.title = 'Savyasachi Singh';
      preloadDestinations();
    }
  }
}

function transferPhoto(signal) {
  // Measure both frames in the same paint. The picture, unlike the stationery
  // around it, stays completely opaque all the way into the introduction.
  print.classList.add('is-frozen');
  const start = photo.getBoundingClientRect();
  const angle = getComputedStyle(print).transform;
  const shot = photo.cloneNode(true);
  shot.classList.add('floating-shot');
  shot.setAttribute('aria-hidden','true');
  photo.style.visibility = 'hidden';
  entry.classList.add('in-flight');
  pages.professional.hidden = false;
  pages.professional.inert = true;
  selectPanel('professional');
  window.scrollTo(0,0);
  const end = portrait.getBoundingClientRect();
  portrait.classList.add('in-flight');
  Object.assign(shot.style, { width: end.width+'px', top: end.top+'px', left: end.left+'px' });
  document.body.append(shot);
  // Ease from the uncropped print to the close group framing.
  const timing = {duration: 840, easing:'cubic-bezier(.63,0,.18,1)',fill:'both'};
  shot.animate([{height:end.width*.75+'px'}, {height:end.height+'px'}], timing);
  const crop = portrait.querySelector('img').getBoundingClientRect();
  shot.querySelector('img').style.height = 'auto';
  shot.querySelector('img').animate([
    {width:'100%',left:'0%',top:'0px'}, {width:crop.width+'px',left:(crop.left-end.left)+'px',top:(crop.top-end.top)+'px'}
  ], timing);
  const dx = start.left + start.width/2 - end.left - end.width/2;
  const dy = start.top + start.height/2 - end.top - end.height/2;
  const initial = 'translate('+dx+'px,'+dy+'px) '+angle+' scale('+photo.offsetWidth/end.width+')';
  const move = shot.animate([{ transform: initial },{ transform:'translate(0,0) rotate(0deg) scale(1)' }],
    timing);
  const words = entry.querySelector('.welcome').animate(
    [{opacity:1,transform:'none'},{opacity:0,transform:'translateY(-12px)'}],
    {duration:200, easing:'ease-out',fill:'both'});
  const frame = print.animate([{opacity:1},{opacity:0}], {duration:244,fill:'both'});
  const out = entry.animate([{opacity:1},{opacity:0}], {delay:220,duration:465,easing:'ease-in-out',fill:'both'});
  function cleanup() {
    shot.remove();
    move.cancel();
    out.cancel();
    words.cancel();
    frame.cancel();
    print.classList.remove('is-frozen');
    entry.classList.remove('in-flight');
    photo.style.visibility = '';
    portrait.classList.remove('in-flight');
  }
  signal.addEventListener('abort',cleanup,{once:true});
  return move.finished;
}

function interrupt() {
  transition?.abort();
  transition = null;
  document.documentElement.classList.remove('in-transit');
  print.classList.remove('is-frozen');
}

function finish() {
  interrupt();
  show(fromLocation());
}

async function navigate(route) {
  stopTyping();
  interrupt();
  const url = new URL(location.pathname, location.origin);
  if (route !== 'home') url.hash = route;
  if (creativeRoutes.has(route)) url.search = location.search;
  if (url.href !== location.href) {
    if (panels.has(current) && current !== 'timeline') {
      history.replaceState({ scrollY: window.scrollY }, '', location.href);
    }
    history.pushState(null, '', url);
  }
  if (current !== 'home' || motion.matches || !['professional', 'creative'].includes(route)) {
    show(route);
    return;
  }
  const sequence = new AbortController();
  transition = sequence;
  document.documentElement.classList.add('in-transit');
  entry.inert = true;
  try {
    if (route === 'professional') await transferPhoto(sequence.signal);
    else {
      prepareCreative(sequence.signal);
      const { enterCreative } = await import('./entrance.js');
      if (!sequence.signal.aborted) {
        await enterCreative(sequence.signal, () => show('creative', false));
      }
    }
  } catch (error) {
    if (!sequence.signal.aborted) console.error('Unable to play entrance', error);
  } finally {
    if (!sequence.signal.aborted) finish();
  }
}

document.addEventListener('click', event => {
  if (event.defaultPrevented || event.button || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
  const link = event.target.closest('a');
  if (!link || editor() || !link.hasAttribute('href')) return;
  const target = new URL(link.getAttribute('href'), location.href);
  if (target.search !== location.search) return;
  if (link === skip) {
    event.preventDefault();
    document.getElementById(skip.hash.slice(1)).focus();
    return;
  }
  if (link.hasAttribute('data-replay')) {
    event.preventDefault();
    if (transition || motion.matches) return;
    show('home',false);
    navigate('creative');
    return;
  }
  const route = link.hasAttribute('data-home') ? 'home' : target.hash.slice(1);
  if (target.origin !== location.origin || target.pathname !== location.pathname ||
      !(route === 'home' || professionalPanel(route) || creativeRoutes.has(route))) return;
  event.preventDefault();
  if (!transition && current !== route) navigate(route);
});
window.addEventListener('popstate', () => {
  if (!transition && current === fromLocation()) return;
  stopTyping();
  finish();
});
window.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (transition) finish();
  else stopTyping();
});
motion.addEventListener('change', () => {
  if (!motion.matches) return;
  stopTyping();
  if (transition) finish();
});
window.addEventListener('resize', () => {
  if (transition && fromLocation() === 'professional') finish();
});

const first = fromLocation();
show(first, false);
if (first === 'home' && !motion.matches) stopTyping = typeGreeting(entry);
entry.classList.remove('starting');
if (editor()) import('./wordmark-editor.js');
