import { action, arrowWidth, clamp, gripX, mix, portrait, smooth, walkStart } from './character/poses.js';

const entry = document.querySelector('.entry');
const paper = entry.querySelector('.print');
const cutout = paper.querySelector('.subject');
const greeting = entry.querySelector('.welcome');
const buttonArt = greeting.querySelector('.play-link img');
const stage = document.querySelector('.stage');
const lettering = stage.querySelector('.flying-letters');
const trail = stage.querySelector('.ink-trail');
const skip = stage.querySelector('.skip-movie');
const shadow = stage.querySelector('.floor-shadow');
const arrow = stage.querySelector('.down');
const impact = stage.querySelector('.impact');
const studio = document.querySelector('.studio');
const translate = (x,y) => 'translate3d('+x+'px,'+y+'px,0)';

// Browsers without WebGL play baked poses of the very same model, while
// motion across the viewport and the interactive arrow still run live.
async function prepareActor() {
  let rig;
  try {
    const canvas = document.createElement('canvas');
    if (canvas.getContext('webgl2',{ alpha:true, antialias:true })) {
      const {makeStudio} = await import('./character/studio.js');
      rig = makeStudio(canvas);
      const size = Math.round(Math.min(1100,innerHeight*devicePixelRatio));
      rig.frame(size,size,11);
      rig.render(portrait);
      return { ...rig, canvas };
    }
  } catch {
    rig?.dispose();
  }
  // A WebGL canvas cannot change to a 2D context if initialization failed.
  const canvas = document.createElement('canvas');
  const sheet = new Image();
  sheet.src = 'assets/art/motion.webp';
  await sheet.decode();
  const ctx = canvas.getContext('2d');
  const side = canvas.width = canvas.height = sheet.naturalWidth/11;
  return {
    canvas,
    render(_, time, duration) {
      const seconds = time < walkStart ? time : walkStart +
        (time < walkStart+duration ? (time-walkStart)*1.2/duration : time-walkStart-duration+1.2);
      const i = Math.min(102,Math.round(seconds*16));
      ctx.clearRect(0,0,side,side);
      ctx.drawImage(sheet, i%11*side, Math.floor(i/11)*side, side, side, 0, 0, side, side);
    },
    dispose() {}
  };
}

function burst(x, y, scale, dust = false) {
  for (let i = 0; i < (dust ? 6 : 11); i++) {
    const bit = document.createElement('i');
    const angle = dust ? 3.3 + i*.29 : .14 + i*.28;
    const r = scale * (1.35 + (i*7%4)*.28);
    const dx = r*Math.cos(angle), dy = (dust?1:-1)*r*Math.sin(angle);
    const width = scale * (dust ? .14 : .15);
    Object.assign(bit.style, {
      left:x+'px',top:y+'px',width:width+'px',height:(dust?width*1.36:scale*.69)+'px',
      backgroundColor:['#19191a','#f34428','#ffca0a','#173bbf'][i%4]
    });
    impact.append(bit);
    const rotate = ' rotate('+(Math.atan2(dy,dx)-Math.PI/2)+'rad)';
    const anim = bit.animate([
      {transform:translate(dx*.36,dy*.36)+rotate+' scale(.4)',opacity:0},
      {transform:translate(dx,dy)+rotate+' scale(1)',opacity:1,offset:.32},
      {transform:translate(dx*1.48,dy*1.28 + (dust?scale:0))+rotate+' scale(.25)',opacity:0}
    ], {duration: 370 + i%3*38, easing:'ease-out'});
    anim.onfinish = () => bit.remove();
  }
}

function dimensions() {
  const w = innerWidth, h = innerHeight;
  const unit = Math.min(64, h*.048, w*.059);
  const floor = h - unit*.33;
  const end = w/2 - gripX*unit;
  const start = Math.max(unit*3.2,Math.min(w*.263, end - 2.48*unit, end - Math.min(9*unit,w*.16)));
  const distance = (end-start)/unit;
  const steps = Math.max(2,Math.ceil(distance/1.55));
  const duration = Math.min(1.8, Math.max(.84,steps*.282));
  return { w, h, unit, floor, start, end, distance, steps, duration };
}

export async function enterCreative(signal, reveal) {
  const previous = stage.querySelector('.actor');
  previous.hidden = true;
  let rig, frame, startTime;
  let resolve;
  const ended = new Promise(done => { resolve = done; });
  const figures = dimensions();
  const { w, h, unit, floor, start, end, distance, steps, duration } = figures;
  const lift = walkStart + duration;
  const press = lift + 1.83;
  let sweeping = false;
  function sweep() {
    if (sweeping || signal.aborted) return;
    sweeping = true;
    cancelAnimationFrame(frame);
    entry.classList.add('in-flight');
    reveal();
    const opts = {duration:740,easing:'cubic-bezier(.72,.02,.16,1)',fill:'both'};
    const animations = [
      entry.animate([{transform:'none'},{transform:'translateY(-100%)'}],opts),
      stage.animate([{transform:'none'},{transform:'translateY(-100%)'}],opts),
      studio.animate([{transform:'translateY('+h+'px)'},{transform:'translateY(0)'}],opts)
    ];
    signal.addEventListener('abort',() => animations.forEach(anim => anim.cancel()),{once:true});
    animations[2].onfinish = resolve;
  }

  // Keep cancellation independent from the render loop, including slow
  // module loads and the instant that the model hands off to the next page.
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(frame);
    rig?.dispose();
    entry.classList.remove('in-flight');
    paper.classList.remove('is-frozen');
    for (const element of [paper,cutout,greeting,shadow,arrow,buttonArt]) element.removeAttribute('style');
    stage.hidden = true;
    impact.replaceChildren();
    resolve();
  },{once:true});
  skip.addEventListener('click',resolve,{signal});
  arrow.addEventListener('click',sweep,{signal});
  window.addEventListener('keydown', event => {
    if (event.key === 'PageDown') { event.preventDefault(); sweep(); }
  },{signal});
  window.addEventListener('resize', () => {
    if (innerWidth !== w || Math.abs(innerHeight-h) > 100) resolve();
  },{signal});

  stage.hidden = false;
  lettering.hidden = true;
  trail.style.opacity = 0;
  skip.focus({preventScroll:true});
  arrow.hidden = true;
  shadow.style.opacity = 0;
  const loading = prepareActor();
  const timeout = setTimeout(resolve,10000);
  try {
    rig = await Promise.race([loading,ended.then(() => null)]);
  } finally {
    clearTimeout(timeout);
  }
  if (!rig) {
    loading.then(model => model.dispose(), () => {});
    return ended;
  }
  if (signal.aborted || sweeping) {
    rig.dispose();
    rig = null;
    return ended;
  }
  const { canvas } = rig;
  canvas.className = 'actor';
  canvas.hidden = true;
  canvas.setAttribute('aria-hidden','true');
  canvas.addEventListener('webglcontextlost', resolve, {signal});
  previous.replaceWith(canvas);

  paper.classList.add('is-frozen');
  const box = cutout.getBoundingClientRect();
  const initial = cutout.offsetHeight / 5.5;
  const tilt = parseFloat(getComputedStyle(paper).getPropertyValue('--tilt'));
  const dx = box.x + box.width/2 - initial*1.92*Math.sin(tilt*Math.PI/180);
  const dy = box.y + box.height/2 + initial*1.92*Math.cos(tilt*Math.PI/180);
  const arrowSize = arrowWidth * unit;
  const vertical = w < h*.9;
  const paperBox = paper.getBoundingClientRect();
  const centerX = paperBox.left+paperBox.width/2;
  const centerY = paperBox.top+paperBox.height/2;
  const paperScale = Math.min((vertical ? .39 : .435)*h/paper.offsetHeight,vertical ? .95 : .83);
  const paperX = (vertical ? .392 : .282)*w;
  const paperY = (vertical ? .273 : .292)*h;
  const mark = buttonArt.getBoundingClientRect();
  const markWidth = Math.min(vertical ? .81*w : .445*w,.78*h);
  const markX = (vertical ? .514 : .655)*w;
  const markY = (vertical ? .503 : .316)*h;
  const flight = (node,x,y,angle,scale) => {
    node.style.transform = translate(x,y)+' rotate('+angle+'deg) scale('+scale+')';
  };
  const trailX = w/2+unit*1.62, trailY = markY+markWidth*.16;
  const tw = Math.min(w*.38,markX+markWidth*(vertical ? .49 : .36)-trailX);
  const th = floor-trailY-unit*1.61;
  Object.assign(trail.style,{
    left:trailX+'px',top:trailY+'px',
    width:tw+'px',height:th+'px'
  });
  const [stroke,tip] = trail.children;
  // Keep the loop and arrowhead round even on a tall, narrow screen.
  const r = Math.min(tw*.26,th*.22);
  const m = tw*.56, n = th*.54;
  trail.setAttribute('viewBox','0 0 '+tw+' '+th);
  stroke.setAttribute('d',['M',tw-4,4,'C',tw,th*.59,m-r,n+1.52*r,m-r,n,'C',
    m-r,n-1.12*r,m+2*r,n,9,th-12].join(' '));
  const tipSize = Math.min(42,tw*.29);
  tip.setAttribute('d',['M',.44*tipSize,th-tipSize-6,'Q',7,th-18,3,th-9,
    'Q',.51*tipSize,th-8,tipSize,th-1].join(' '));
  lettering.hidden = false;
  lettering.style.width = markWidth+'px';
  buttonArt.style.visibility = 'hidden';
  arrow.style.width = arrowSize+'px';
  shadow.style.width = unit * 3.65+'px';
  shadow.style.height = unit*.26+'px';
  const events = [
    [1.15,()=>burst(start,floor,unit*1.13)],
    [2.39,()=>burst(start-unit*1.4,floor-unit*6.18,unit*.7,true)],
    [2.69,()=>burst(start-unit*1.4,floor-unit*6.18,unit*.7,true)],
    [press,()=>burst(w/2,floor-unit,unit*.87)]
  ];

  function draw(now) {
    startTime ??= now;
    const t = (now-startTime)/1000;
    const scene = action(t,distance,steps,duration);
    const fall = clamp((t-.18)/.85);
    const shrink = smooth((t-.175)/.615);
    const px = mix(initial,unit,shrink);
    const recoil = Math.sin(clamp(t/.45)*Math.PI);
    const actorX = mix(dx,start,shrink) + scene.travel*(end-start);
    const actorY = mix(dy-4*initial, floor-8*unit,fall**2) + 4*px - initial*.32*recoil;
    const size = 11*px;
    const angle = tilt * (1-shrink);
    const fading = smooth((t-.32)/.96);
    const opacity = smooth((t-.12)/.46);

    // The team photo stays intact behind the emerging character.
    greeting.style.opacity = 1-opacity;
    greeting.style.transform = translate(0,-opacity*34);
    flight(paper,(paperX-centerX)*fading,(paperY-centerY)*fading-initial*.13*recoil,
      tilt-fading*3, mix(1,paperScale,fading));
    const slide = smooth((t-.27)/1.12);
    const sizePop = Math.sin(slide*Math.PI)*.115;
    flight(lettering,mix(mark.left+mark.width/2,markX,slide)-markWidth/2,
      mix(mark.top+mark.height/2,markY,slide)-markWidth*329/1361/2,
      mix(-5,vertical ? -10 : -6,slide)-sizePop*50,mix(mark.width/markWidth,1,slide)+sizePop);
    trail.style.opacity = smooth((t-1.41)/.32);
    stroke.style.strokeDashoffset = 1-smooth((t-1.42)/1.35);
    tip.style.strokeDashoffset = 1-smooth((t-2.66)/.29);
    canvas.hidden = false;
    canvas.style.width = size+'px';
    canvas.style.height = size+'px';
    canvas.style.clipPath = 'inset(0 0 '+(42.45*(1-smooth((t-.21)/.5)))+'% 0)';
    canvas.style.transform = translate(actorX-size/2,actorY-size/2)+' rotate('+angle+'deg)';
    rig.render(scene.pose,t,duration);
    shadow.style.opacity = smooth((t-.74)/.29);
    shadow.style.transform = translate(actorX-1.82*unit,floor-.15*unit)+' scaleX('+(1+Math.max(0,3.95-scene.pose.position[1])*.22)+')';
    if (scene.top !== undefined && scene.top > -.5) {
      arrow.hidden = false;
      arrow.style.transform = translate(w/2-arrowSize/2,floor-scene.top*unit)+' rotate('+scene.angle+'rad)';
    }
    while (events[0]?.[0] <= t) events.shift()[1]();
    if (t >= press+.135) sweep();
    else frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(draw);
  return ended;
}
