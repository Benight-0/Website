import { shapes } from './atlas-shapes.js';

const svg = (name, attrs) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
  return el;
};

function inset(article, key) {
  if (article.querySelector('.inset')) return;
  const art = svg('svg',{class:'inset','aria-hidden':'true'});
  const path = svg('path',{ d:shapes[key],class:'highlight' });
  art.append(svg('image',{href:'assets/art/atlas.webp',width:1600,height:800}),path);
  article.prepend(art);
  const {x,y,width,height} = path.getBBox();
  const half = Math.max(width,height)*.7;
  const size = half*2;
  art.setAttribute('viewBox',[x+width/2-half,y+height/2-half,size,size].join(' '));
}

export function mount(page,slug,signal) {
  const atlas = page.querySelector('.atlas');
  const articles = page.querySelectorAll('[data-country]');
  const journal = page.querySelector('.journeys');
  atlas.hidden = !!slug;
  journal.hidden = !slug;
  for (const article of articles) {
    article.hidden = article.dataset.country !== slug;
    if (!article.hidden) {
      document.title = article.dataset.name + ' — Travel — Savyasachi Singh';
      inset(article,slug);
    }
  }
  if (slug) return;

  const map = atlas.querySelector('.map-inlay');
  const key = atlas.querySelector('.map-key');
  const label = atlas.querySelector('.place-name');
  const viewport = atlas.querySelector('.map-scroll');
  const surface = atlas.querySelector('.map-surface');
  const zoom = atlas.querySelector('.map-scale');
  const glyphs = 'AXOQVYZ34&#%?';
  let animation;
  function clear() {
    cancelAnimationFrame(animation);
    label.hidden = true;
    atlas.querySelectorAll('.lit').forEach(el => el.classList.remove('lit'));
  }
  function highlight(name,shape,word) {
    clear();
    shape.classList.add('lit');
    word.classList.add('lit');
    const box = shape.getBBox();
    label.style.left = (box.x+box.width/2)/16 + '%';
    label.style.top = box.y/8 + '%';
    label.dataset.name = name;
    label.hidden = false;
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) {
      label.textContent = name;
      return;
    }
    const start = performance.now();
    function tick(now) {
      const elapsed = (now-start)/420;
      label.textContent = Array.from(name,(ch,i) =>
        i < Math.floor(elapsed*name.length) ? ch : glyphs[(i*7+Math.floor(now/36))%glyphs.length]
      ).join('');
      if (elapsed < 1) animation = requestAnimationFrame(tick);
    }
    animation = requestAnimationFrame(tick);
  }
  map.replaceChildren();
  key.replaceChildren();
  for (const item of articles) {
    const id = item.dataset.country;
    const name = item.dataset.name;
    const href = '#travel/' + id;
    const outline = svg('path',{d:shapes[id],class:'highlight','fill-rule':'evenodd'});
    const mapLink = svg('a',{href,'aria-label':name});
    if (id === 'singapore') {
      mapLink.append(svg('circle',{cx:1245.5,cy:443.1,r:4,fill:'#bd5428'}));
    }
    mapLink.append(outline);
    map.append(mapLink);
    const word = document.createElement('a');
    word.href = href;
    word.textContent = name + ' \u00b7 ' + item.querySelector('header span').textContent;
    key.append(word);
    for (const el of [mapLink,word]) {
      el.addEventListener('pointerenter',() => highlight(name,outline,word),{signal});
      el.addEventListener('pointerleave',clear,{signal});
      el.addEventListener('focus',() => highlight(name,outline,word),{signal});
      el.addEventListener('blur',clear,{signal});
    }
  }
  function sizeMap() {
    const full = viewport.classList.contains('whole');
    const enlarged = viewport.classList.contains('enlarged');
    zoom.textContent = full ? 'View closer +' : enlarged || surface.clientWidth > viewport.clientWidth ? 'Whole map −' : 'View closer +';
    const box = map.getBBox();
    viewport.scrollLeft = surface.clientWidth * (box.x+box.width/2)/1600 - viewport.clientWidth/2;
    viewport.scrollTop = surface.clientHeight * (box.y+box.height/2)/800 - viewport.clientHeight/2;
  }
  zoom.addEventListener('click',() => {
    const fit = surface.clientWidth > viewport.clientWidth;
    viewport.classList.toggle('whole',fit);
    viewport.classList.toggle('enlarged',!fit);
    sizeMap();
  },{signal});
  const observer = new ResizeObserver(sizeMap);
  observer.observe(viewport);
  sizeMap();
  signal.addEventListener('abort',() => {
    clear();
    observer.disconnect();
    viewport.classList.remove('whole','enlarged');
  },{once:true});
}
