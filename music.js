import { playlists } from './music-library.js';

// A small original instrumental, available on demand when no live song is
// being shared. Synthesize once locally so nothing autoplays or streams.
function makeLoop(audio) {
  const rate = 32000;
  const beat = 60/92;
  const pcm = audio.createBuffer(1,Math.round(beat*16*rate),rate);
  const samples = pcm.getChannelData(0);
  const tau = Math.PI*2;
  const frequency = midi => 440*2**((midi-69)/12);
  function hit(at, duration, amp, synth) {
    const first = Math.round(at*beat*rate);
    for (let i=0; i < duration*rate; i++) {
      const t = i/rate;
      const fade = Math.min(1, t*480, (duration-t)*20);
      samples[(first+i)%samples.length] += synth(t)*fade*amp;
    }
  }
  function note(at, midi, volume, length) {
    const f = tau*frequency(midi);
    hit(at,length,volume,t => Math.exp(-3.6*t/length) * (
      Math.sin(f*t + .48*Math.exp(-9*t)*Math.sin(2*f*t)) +
      .18*Math.sin(2.006*f*t)+.11*Math.sin(3*f*t)));
  }
  const chords = [[36,52,59,62,67],[33,52,55,59,64],[38,53,60,64,69],[31,50,55,59,64]];
  chords.forEach(([bass,...keys],bar) => {
    const offset = 4*bar;
    keys.forEach((n,i) => {
      note(offset+.04+i*.028,n,.043,1.4);
      note(offset+2.56+i*.018,n,.026,.66);
    });
    note(offset,bass,.125,1.25);
    note(offset+1.775,bass+7,.065,.48);
    note(offset+2.5,bass,.095,.93);
    for (const pos of [0,1.76,2.5]) {
      hit(offset+pos,.37,.245,t=>Math.sin(tau*(46*t+3.7*(1-Math.exp(-29*t))))*Math.exp(-13*t));
    }
    for (const pos of [1.025,3.025]) {
      hit(offset+pos,.18,.057,t=>(Math.random()-.5+.46*Math.sin(tau*175*t))*Math.exp(-24*t));
    }
    for (let i=0;i<8;i++) {
      hit(offset+i*.5+(i%2)*.047,.075,i%2 ? .036 : .024,t=>(Math.random()-.5)*Math.exp(-58*t));
    }
  });
  for (const [at,n] of [[.56,79],[1.31,76],[1.76,74],[3.6,71],[4,72],[5.56,76],[7.1,71],
    [8.05,69],[9.55,72],[10,74],[11.2,76],[12.58,74],[13.06,71],[14.63,67],[15.57,71]]) {
    note(at,n,.052,.77);
    note(at+.75,n,.013,.52);
  }
  return pcm;
}

const player = document.querySelector('.deck');
const button = player.querySelector('.beat');
const spotify = player.querySelector('.spotify');
const title = player.querySelector('.track-name');
const artist = player.querySelector('.track-artist');
const progress = player.querySelector('.playhead');
const Context = window.AudioContext || window.webkitAudioContext;
let audio, music, source;
let last = {state:'loading'};
let connection, pollTimer, progressTimer;
const active = () => last.state === 'playing' && /^[a-zA-Z0-9]{22}$/.test(last.id);

const cover = player.querySelector('.live-cover');
const coverLink = player.querySelector('.cover-link');
const elapsed = player.querySelector('.at-time');
const total = player.querySelector('.end-time');
const status = player.querySelector('.deck-label');
const list = player.querySelector('.track-list');
const crate = player.querySelector('.crates');
const label = player.querySelector('#crate-title');
let received, loopStart;

const clock = ms => Math.floor(ms/60000) + ':' + String(Math.floor(ms/1000)%60).padStart(2,'0');
const validId = id => /^[a-zA-Z0-9]{22}$/.test(id);
function textNode(tag, value) {
  const el = document.createElement(tag);
  el.textContent = value;
  return el;
}

export function showPlaylist(slug) {
  const current = playlists.find(p => p.slug === slug);
  const external = crate.querySelector('.list-spotify');
  label.textContent = current ? current.name : 'Playlists';
  external.hidden = !validId(current?.spotifyId);
  if (!external.hidden) external.href = 'https://open.spotify.com/playlist/' + current.spotifyId;
  else external.removeAttribute('href');
  crate.classList.toggle('browsing', Boolean(current));
  list.replaceChildren();
  list.scrollTop = 0;
  if (current) {
    document.title = current.name + ' \u2014 Music \u2014 Savyasachi Singh';
    const embed = document.createElement('iframe');
    embed.src = 'https://open.spotify.com/embed/playlist/' + current.spotifyId;
    embed.title = current.name + ' on Spotify';
    embed.allow = 'encrypted-media; fullscreen; picture-in-picture';
    embed.style.cssText = 'width:100%;height:100%;min-height:360px;border:0';
    list.append(embed);
    return;
  }
  for (const item of playlists) {
    const row = document.createElement('a');
    row.href = '#music/' + item.slug;
    const image = new Image(92,92);
    image.src = item.cover;
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    const details = document.createElement('span');
    details.append(textNode('strong',item.name));
    const action = textNode('span','\u2192');
    action.className = 'listen-action';
    row.append(image,details,action);
    list.append(row);
  }
}

// Spotify returns only the currently playing item. Playlist navigation never
// restarts the connection or changes what the owner is listening to.
function renderTime() {
  const duration = source ? music.duration*1000 : active() ? last.duration : 0;
  const position = source ? (audio.currentTime - loopStart)*1000 % duration :
    active() ? Math.min(duration,last.progress + performance.now() - received) : 0;
  progress.max = duration || 1;
  progress.value = position;
  elapsed.textContent = clock(position);
  total.textContent = duration ? clock(duration) : '–:––';
}
function tick() {
  clearInterval(progressTimer);
  renderTime();
  if (!document.hidden && (source || active())) progressTimer = setInterval(renderTime,500);
}

function display() {
  const local = Boolean(source);
  const live = !local && active();
  const loading = last.state === 'loading';
  player.classList.toggle('playing',local || live);
  player.classList.toggle('site-loop',local);
  player.setAttribute('aria-busy',String(loading));
  button.hidden = live || loading || !Context;
  button.setAttribute('aria-pressed',String(local));
  button.lastChild.textContent = local ? 'Stop loop' : 'Play a loop';
  spotify.hidden = !live;
  status.textContent = local ? 'Original loop' : live ? 'Now playing' : 'On the turntable';
  const image = live && /^https:\/\/i\.scdn\.co\/image\/[a-fA-F0-9]{32,64}$/.test(last.cover) ? last.cover : '';
  if (image !== (cover.getAttribute('src') || '')) {
    coverLink.hidden = true;
    if (image) {
      cover.onload = () => { coverLink.hidden = cover.getAttribute('src') !== image; };
      cover.onerror = () => { coverLink.hidden = true; };
      cover.src = image;
    } else cover.removeAttribute('src');
  }
  if (live) {
    title.textContent = title.title = last.title;
    artist.textContent = artist.title = last.artist;
    coverLink.href = spotify.href = 'https://open.spotify.com/track/' + last.id;
  } else {
    spotify.removeAttribute('href');
    coverLink.removeAttribute('href');
    title.removeAttribute('title');
    artist.removeAttribute('title');
    const lines = local ? ['Paper Route', 'Site instrumental'] :
      loading ? ['Checking…', 'Spotify'] :
      last.state === 'idle' ? ['Nothing playing', 'Spotify'] : ['No live track', 'Spotify offline'];
    [title.textContent, artist.textContent] = lines;
  }
  tick();
}

export function stopLoop() {
  source?.stop();
  source = null;
  display();
}
button.addEventListener('click',async () => {
  if (source) return stopLoop();
  button.disabled = true;
  try {
    audio ??= new Context();
    await audio.resume();
    if (!connection || active()) return;
    music ??= makeLoop(audio);
    source = audio.createBufferSource();
    source.buffer = music;
    source.loop = true;
    source.connect(audio.destination);
    loopStart = audio.currentTime;
    source.start();
    display();
  } catch {
    stopLoop();
    artist.textContent = 'Audio unavailable';
  } finally {
    button.disabled = false;
  }
});

async function update() {
  clearTimeout(pollTimer);
  connection?.abort();
  connection = null;
  if (document.hidden) {
    clearInterval(progressTimer);
    return;
  }
  const call = connection = new AbortController();
  const timeout = setTimeout(() => call.abort(), 12000);
  try {
    const response = await fetch('now-playing.json', {signal:call.signal,cache:'no-store'});
    if (!response.ok) throw new Error('Offline');
    const track = await response.json();
    if (call !== connection) return;
    last = track;
    received = performance.now();
  } catch {
    if (call !== connection) return;
    last = {state:'offline'};
  } finally {
    clearTimeout(timeout);
  }
  if (source && active()) stopLoop();
  else display();
  const interval = active() ? Math.min(15000, Math.max(1500,last.duration-last.progress+750)) :
    last.state === 'idle' ? 15000 : 30000;
  pollTimer = setTimeout(update,interval);
}

export function startPlayer() {
  // Fetch the small original label while checking Spotify so the first
  // click on the site instrumental can spin it immediately.
  const labelArt = new Image();
  labelArt.src = 'assets/art/paper-route.svg';
  display();
  document.addEventListener('visibilitychange', update);
  update();
}
export function stopPlayer() {
  list.replaceChildren();
  document.removeEventListener('visibilitychange',update);
  connection?.abort();
  connection = null;
  clearTimeout(pollTimer);
  clearInterval(progressTimer);
  last = {state:'loading'};
  stopLoop();
}
