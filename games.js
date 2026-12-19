import { games, sessions } from './game-library.js';

const day = 86400000;
const key = date => date.toISOString().slice(0,10);
const format = (date, opts) => date.toLocaleDateString('en-GB', {timeZone:'UTC',...opts});
const month = date => format(date,{month:'short'});
function today() {
  const local = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata'}).format(new Date());
  return new Date(local+'T00:00Z');
}
export function time(minutes) {
  const h = Math.floor(minutes/60), m = minutes%60;
  return [h && h + 'h',m && m + 'm'].filter(Boolean).join(' ') || '0m';
}

export function report(range, library, entries, now = today()) {
  const annual = range === 365;
  const count = annual ? 12 : range;
  const buckets = [], totals = new Map(library.map(g => [g.id,0]));
  for (let i = 0; i < count; i++) {
    const diff = i-count+1;
    const d = annual ? new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+diff,1)) :
      new Date(+now + day*diff);
    buckets.push({
      id: key(d).slice(0,annual ? 7 : 10),
      name: format(d,annual ? {month:'long',year:'numeric'} : {day:'numeric',month:'long'}),
      short: annual ? month(d) : range === 7 ? format(d,{weekday:'short'}) :
        i%5 === 0 || i === count-1 ? String(d.getUTCDate()) : '',
      date:d, minutes:0, games:new Map()
    });
  }
  const lookup = new Map(buckets.map(b => [b.id,b]));
  let minutes = 0;
  for (const {game, date, minutes:play} of entries) {
    if (!totals.has(game) || !Number.isInteger(play) || play <= 0 || date > key(now)) continue;
    totals.set(game,totals.get(game) + play);
    const bucket = lookup.get(annual ? date.slice(0,7) : date);
    if (!bucket) continue;
    bucket.games.set(game, (bucket.games.get(game) || 0) + play);
    bucket.minutes += play;
    minutes += play;
  }
  const label = annual ? {month:'short',year:'numeric'} : {day:'numeric',month:'short'};
  return { buckets, minutes, totals,
    period:format(buckets[0].date,label) + ' – ' + format(now,label) };
}
function node(tag, text, color) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (color) el.style.setProperty('--game',color);
  return el;
}

export function mount(page) {
  const library = page.querySelector('.shelf');
  page.querySelector('.no-games').hidden = !!games.length;
  page.querySelector('.shelf-size').textContent = games.length || '';
  library.replaceChildren();
  for (const game of games) {
    const item = node('article');
    const cover = node('div',game.name.split(/[^a-z0-9]+/i).filter(Boolean).map(word=>word[0]).join('').toUpperCase().slice(0,4),game.color);
    cover.setAttribute('aria-hidden','true');
    if (game.cover) {
      const art = new Image();
      art.alt = '';
      art.loading = 'lazy';
      art.src = game.cover;
      art.onerror = () => art.remove();
      cover.append(art);
    }
    item.append(cover,node('h3',game.name));
    library.append(item);
  }
}
