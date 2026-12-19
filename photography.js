const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
const palettes = new Map();
// Clockwise from the top left. The same vectors drive colour sampling,
// grid positions and the direction of a shuffle transition.
const vectors = {
  'up-left': [-1,-1], up: [0,-1], 'up-right': [1,-1], right: [1,0],
  'down-right': [1,1], down: [0,1], 'down-left': [-1,1], left: [-1,0]
};
const directions = Object.keys(vectors);
const pad = n => String(n).padStart(2,'0');

function jacket(frame) {
  const image = new Image();
  image.alt = '';
  image.decoding = 'async';
  image.src = frame.dataset.jacket || frame.querySelector('img').src;
  return image;
}

function covers(page,albums) {
  const volumes = page.querySelector('.volumes');
  if (volumes.childElementCount > 1) return;
  const montage = volumes.querySelector('.collage');
  const examplesOnly = albums.every(a => a.hasAttribute('data-example'));
  page.querySelector('.editions-count').textContent = examplesOnly ? 'Example albums' : 'The album collection';
  for (const [index,album] of albums.entries()) {
    const link = document.createElement('a');
    link.href = '#photography/' + album.dataset.album;
    link.className = 'issue';
    const photos = album.querySelectorAll('[data-photo]');
    const cover = jacket(photos[0]);
    if (index > 1) cover.loading = 'lazy';
    link.innerHTML = '<div class="jacket"><div class="cover-top"><span></span><span></span></div>' +
      '<span class="cover-title"></span><span class="cover-detail"></span></div>' +
      '<div class="album-info"><span></span><span>↗</span></div>';
    link.firstChild.prepend(cover);
    link.querySelector('.cover-top span').textContent = 'Vol. ' + pad(index + 1);
    link.querySelector('.cover-top span + span').textContent = album.dataset.location;
    link.querySelector('.cover-title').textContent = album.querySelector('h2').textContent;
    link.querySelector('.cover-detail').textContent = 'Photographic studies';
    const tag = !examplesOnly && album.hasAttribute('data-example') ? 'Example · ' : '';
    link.querySelector('.album-info span').textContent = tag + photos.length + (photos.length === 1 ? ' photograph' : ' photographs');
    volumes.append(link);
  }
  const all = albums.flatMap(a => [...a.querySelectorAll('[data-photo]')]);
  if (all.length) {
    const tiles = [0,2,1,3].map(i => jacket(all[i % all.length]));
    // Reveal the collage in one pass instead of four disconnected quadrants.
    Promise.allSettled(tiles.map(tile => tile.decode())).then(() => montage.append(...tiles));
  }
}

// Keep the hue nearest each edge, with alternating tints and shades
// so even a photograph of a single colour has eight distinct fields.
export function palette(pixels, size) {
  const tones = [.42,.08,.32,-.12,.24,-.38,.16,-.22];
  const used = new Set();
  return Object.values(vectors).map(([dx,dy],i) => {
    const u = (dx+1)/2, v = (dy+1)/2;
    let r = 0, g = 0, b = 0, weight = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const p = (x + y*size)*4;
      const [red, green, blue] = [pixels[p], pixels[p + 1], pixels[p + 2]];
      const chroma = Math.max(red,green,blue) - Math.min(red,green,blue);
      const dist = (x/(size-1) - u)**2 + (y/(size-1) - v)**2;
      const w = Math.exp(-dist*18) * (1+chroma/40);
      r += red*w;
      g += green*w;
      b += blue*w;
      weight += w;
    }
    const mean = (r + g + b) / (3*weight);
    const tone = tones[i];
    const rgb = [r,g,b].map(c => {
      const local = 16 + .86*mean + 1.1*(c/weight - mean);
      const shade = local*(1-Math.abs(tone)) + (tone > 0 ? 255*tone : 0);
      return Math.round(Math.max(8,Math.min(248,shade)));
    });
    // Reserve a dark field directly under the print for the white label.
    if (dy === 1 && dx === 0) {
      const scale = Math.min(1,98/Math.max(...rgb));
      rgb.forEach((c,j) => rgb[j] = Math.round(c*scale));
    }
    while (used.has(rgb.join(' '))) rgb[0]++;
    const color = rgb.join(' ');
    used.add(color);
    return 'rgb(' + color + ')';
  });
}

function backdrop(mount, image) {
  let colors = palettes.get(image.src);
  if (!colors) {
    const swatch = document.createElement('canvas');
    swatch.width = swatch.height = 42;
    const ctx = swatch.getContext('2d');
    try {
      ctx.drawImage(image,0,0,42,42);
      colors = palette(ctx.getImageData(0,0,42,42).data,42);
      palettes.set(image.src,colors);
    } catch {
      // Cross-origin or unavailable prints still have eight usable margins.
      colors = palette(new Uint8Array(16).fill(100),2);
    }
  }
  colors.forEach((color,i) => mount.style.setProperty('--p' + i,color));
  mount.classList.add('pigment');
}

function movePrint(before, after, direction, random, step) {
  if (!before) return;
  if (reduced.matches) { before.remove(); return; }
  const [dx,dy] = vectors[direction];
  const enter = 'translate(' + dx*110 + '%, ' + dy*110 + '%)';
  const exit = 'translate(' + -dx*110 + '%, ' + -dy*110 + '%)';
  const clip = [dy,-dx,-dy,dx].map(n => n > 0 ? '100%' : '0').join(' ');
  const edge = ((dx + 1)*50) + '% ' + ((dy + 1)*50) + '%';
  const sequence = random ? step % 4 : 0;
  const styles = [
    [{ transform:enter }, { transform:exit }],
    [{ clipPath:'inset(' + clip + ')',transform:'scale(1.09)' }, {transform:'scale(.92)',opacity:0}],
    [{ transform:'scale(.9) translate(' + dx*20 + '%,' + dy*20 + '%)',opacity:0 }, {transform:'scale(1.12)',opacity:0}],
    [{ clipPath:'circle(0% at ' + edge + ')' }, { transform:'scale(.94)',opacity:0 }]
  ];
  const [from, to] = styles[sequence];
  const enterEnd = sequence === 3 ? {clipPath:'circle(155% at ' + edge + ')'} :
    sequence === 1 ? {clipPath:'inset(0 0 0 0)',transform:'none'} : {transform:'none',opacity:1};
  const timing = {duration:random ? 690 : 540,easing:'cubic-bezier(.24,.79,.19,1)'};
  before.setAttribute('aria-hidden','true');
  before.animate([{transform:'none',opacity:1},to],{...timing,fill:'both'}).finished.then(() => before.remove());
  after.animate([from,enterEnd],timing);
}

// Shuffle all frames exactly once before refilling, with no repeat across the seam.
export function nextFrame(count, bag, last, random = Math.random) {
  if (!bag.length) {
    for (let i = 0; i < count; i++) bag.push(i);
    for (let i = count-1; i > 0; i--) {
      const j = Math.floor(random()*(i+1));
      [bag[i],bag[j]] = [bag[j],bag[i]];
    }
    if (count > 1 && bag.at(-1) === last) [bag[0],bag[count-1]] = [bag[count-1],bag[0]];
  }
  return bag.pop();
}

export function mount(page, slug, signal) {
  const index = page.querySelector('.issues');
  const albums = [...index.querySelectorAll('[data-album]')];
  const room = page.querySelector('.photo-room');
  const prints = room.querySelector('.prints');
  const mount = room.querySelector('.mount');
  index.hidden = !!slug;
  room.hidden = !slug;
  if (!slug) return covers(page,albums);
  const random = slug === 'shuffle';
  const album = albums.find(a => a.dataset.album === slug);
  const title = random ? 'Shuffle' : album.querySelector('h2').textContent;
  const frames = [...(album || index).querySelectorAll('[data-photo]')];
  const counter = room.querySelector('.frame-no');
  const caption = room.querySelector('.frame-caption');
  const comments = room.querySelector('.photo-comments');
  room.classList.toggle('shuffling',random);
  document.title = title + ' — Photography — Savyasachi Singh';
  const bag = [];
  let step = 0, current = -1, busy = false, unlock, gesture;
  // Fit the original without cropping. Extend each edge to the viewport
  // to define both the eight hit areas and the bounds of the label.
  let aspect = 1;
  function margins() {
    if (!random) return;
    const w = mount.clientWidth, h = mount.clientHeight;
    const side = Math.min(w*.09,Math.max(32,w*.045));
    const end = Math.min(h*.19,Math.max(80,h*.085));
    const width = Math.min(w - 2*side,(h - 2*end)*aspect);
    room.style.setProperty('--side-gap',(w - width)/2 + 'px');
    room.style.setProperty('--end-gap',(h - width/aspect)/2 + 'px');
  }
  const resize = new ResizeObserver(margins);
  resize.observe(mount);
  async function advance(direction) {
    if (busy || signal.aborted || (frames.length === 1 && current !== -1)) return;
    busy = true;
    const delta = direction === 'left' ? -1 : 1;
    current = random ? nextFrame(frames.length,bag,current) : (current + delta + frames.length)%frames.length;
    const source = frames[current];
    const image = source.querySelector('img').cloneNode();
    image.loading = 'eager';
    image.fetchPriority = 'high';
    const frame = document.createElement('div');
    frame.className = 'exhibit';
    frame.append(image);
    room.setAttribute('aria-busy','true');
    try { await image.decode(); }
    catch { frame.textContent = 'Photograph unavailable. ' + image.alt; }
    if (signal.aborted) return;
    room.removeAttribute('aria-busy');
    if (random) {
      aspect = image.naturalWidth / image.naturalHeight || image.width / image.height || 1;
      backdrop(mount,image);
    }
    const old = prints.lastElementChild;
    prints.append(frame);
    margins();
    movePrint(old,frame,direction,random,step++);
    counter.textContent = random ? '' : title + '   /   ' + pad(current+1) + ' — ' + pad(frames.length);
    if (source.closest('[data-example]')) {
      const tag = document.createElement('small');
      tag.textContent = random ? 'Example' : 'Example photograph';
      counter.append(tag);
    }
    caption.replaceChildren(...[...source.querySelector('figcaption').children].map(el => el.cloneNode(true)));
    if (random) {
      const place = document.createElement('span');
      place.className = 'frame-place';
      place.textContent = source.closest('[data-album]').dataset.location;
      caption.append(place);
    }
    comments.href = 'https://github.com/Benight-0/portfolio-website/issues/' + source.dataset.thread;
    if (old && !reduced.matches) unlock = setTimeout(() => {busy = false;},random ? 680 : 525);
    else busy = false;
  }
  for (const control of room.querySelectorAll('[data-direction]')) {
    const dir = control.dataset.direction;
    const [dx,dy] = vectors[dir];
    control.disabled = frames.length < 2;
    control.hidden = !random && (control.disabled || dy !== 0);
    control.textContent = random || dy !== 0 ? '' : dx < 0 ? '←' : '→';
    if (random) {
      control.style.gridArea = (dy+2) + ' / ' + (dx+2);
      control.style.setProperty('--swatch','var(--p' + directions.indexOf(dir) + ')');
    }
    control.setAttribute('aria-label',random ? 'Shuffle ' + dir : (dir === 'left' ? 'Previous' : 'Next') + ' photograph');
    control.addEventListener('click',() => advance(dir),{signal});
  }
  document.addEventListener('keydown',e => {
    if (e.metaKey || e.ctrlKey || e.altKey || !e.key.startsWith('Arrow')) return;
    const dir = e.key.slice(5).toLowerCase();
    if (!random && (dir === 'up' || dir === 'down')) return;
    e.preventDefault();
    if (!e.repeat) advance(dir);
  },{signal});
  let accumulated = 0, lastWheel = 0, stepped = false;
  room.addEventListener('wheel',e => {
    if (e.ctrlKey || e.metaKey || !e.cancelable) return;
    const horizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY);
    if (!horizontal && document.documentElement.scrollHeight > innerHeight+1) {
      // Keep the caption reachable on short screens.
      if (!random || scrollY > 0 || e.deltaY > 0) return;
    }
    e.preventDefault();
    const now = performance.now();
    if (now - lastWheel > 170) { accumulated = 0; stepped = false; }
    lastWheel = now;
    accumulated += (horizontal ? e.deltaX : e.deltaY) * (e.deltaMode === 0 ? 1 : 32);
    if (!stepped && Math.abs(accumulated) >= 24) {
      stepped = true;
      advance(horizontal || !random ? (accumulated > 0 ? 'right' : 'left') : (accumulated > 0 ? 'down' : 'up'));
    }
  },{passive:false,signal});
  mount.addEventListener('touchstart',e => {
    gesture = e.touches.length === 1 && !(window.visualViewport?.scale > 1) ? e.touches[0] : null;
  },{signal,passive:true});
  // Claim only a committed swipe. Otherwise a browser may treat the next
  // tap (for example on Albums) as stopping momentum and discard the click.
  mount.addEventListener('touchmove',e => {
    if (!gesture || !e.cancelable || e.touches.length !== 1) return;
    const dx = Math.abs(gesture.clientX - e.touches[0].clientX);
    const dy = Math.abs(gesture.clientY - e.touches[0].clientY);
    if (Math.max(dx,dy) > 8 && (random || dx > dy)) e.preventDefault();
  },{signal,passive:false});
  mount.addEventListener('touchcancel',() => {gesture = null;},{signal});
  mount.addEventListener('touchend',e => {
    if (!gesture) return;
    const dx = gesture.clientX - e.changedTouches[0].clientX;
    const dy = gesture.clientY - e.changedTouches[0].clientY;
    gesture = null;
    if (Math.max(Math.abs(dx),Math.abs(dy)) < 40) return;
    if (Math.abs(dx) > Math.abs(dy)) advance(dx > 0 ? 'right' : 'left');
    else if (random) advance(dy > 0 ? 'down' : 'up');
  },{signal,passive:true});
  signal.addEventListener('abort',() => {
    clearTimeout(unlock);
    resize.disconnect();
    room.style.removeProperty('--side-gap');
    room.style.removeProperty('--end-gap');
    mount.classList.remove('pigment');
    directions.forEach((_,i) => mount.style.removeProperty('--p' + i));
    prints.replaceChildren();
    caption.replaceChildren();
    counter.textContent = '';
    comments.removeAttribute('href');
  },{once:true});
  advance('right');
}
