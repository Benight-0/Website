import { byName, names } from './kit/catalog.js';
import { bag, inside, objectFor, topic, overviewLens } from './kit/director.js';
import { chosenLook, chosenBrush, lookKey, brushKey } from './kit/looks.js';
import { paperMarks } from './kit/marks.js';
import { projector } from './kit/projector.js';
import { orbitInput } from './kit/orbit.js';
import { anglePicker } from './kit/angle.js';

const page=document.querySelector('.scrapbook');
const sheet=page.querySelector('.draft-sheet');
const studio=page.closest('.studio');
const find=selector=>sheet.querySelector(selector);
const bed=find('.render-bed');
let canvas=find('canvas');
const cutout=find('.cutout');
const plate=find('.plate');
const notes=find('.notes');
const leaders=find('.leaders');
const paper=paperMarks(sheet,notes);
const focusBar=find('.shoot');
const all=find('.pull-back');
const openBag=find('.into-bag');
const destination=find('.destination');
const status=find('.sheet-status');
const zoomButton=find('.zoom-control');
const rotateButton=find('.rotate-control');
let look=chosenLook(),brush=chosenBrush();
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const links=new Map(Array.from(notes.querySelectorAll('a'),el=>[el.dataset.object||bag,el]));
const clamp=n=>Math.max(0,Math.min(1,n));
const smooth=n=>(n=clamp(n),n*n*(3-2*n));
const svg=name=>document.createElementNS('http://www.w3.org/2000/svg',name);
const guides=Array.from(sheet.querySelectorAll('.guides path'));
const compass=find('.compass');
const compassArc=compass.querySelector('[pathLength]');
const marks=[];
const ticks=find('.ticks');
let mounted=false,stage,pending,failed=false,view=null,hover=null,raf=0,then=0;
let progress=0,target=0,run=1,layoutSize,lines=[],settled=false,force=true;
let nextFocus,prepared,painting=false;
let paceUntil=0,slowFrames=0,turn=0,turnTarget=0,lastStop=-1,lastZoom=-1;
const angles=anglePicker(sheet,refreshAngle);
const navigating=()=>progress!==target||turn!==turnTarget;
const canTurn=()=>mounted&&!failed&&!view&&!angles.open&&!stage?.busy;
orbitInput(sheet,canTurn,rotate);
for(let i=0;i<72;i++){
  const tick=svg('path');
  tick.setAttribute('d','M300 107v'+(i%9===0?19:i%3===0?11:6));
  tick.setAttribute('transform','rotate('+(i*5)+' 300 500)');
  ticks.append(tick);
  marks.push(tick);
}

function construction(p){
  compass.setAttribute('transform','rotate('+(-27+85*p+turn)+' 300 500)');
  if(lastZoom===p&&!force)return;
  lastZoom=p;
  sheet.style.setProperty('--near',p);
  for(const [i,path] of guides.entries())path.style.strokeDashoffset=1-smooth((p-.056*i)/.49);
  compassArc.style.strokeDashoffset=.79-.79*smooth(p/.8);
  const stop=Math.round(p*marks.length);
  if(stop!==lastStop){
    marks.forEach((mark,i)=>mark.style.opacity=i%9===0||i<stop?1:0);
    lastStop=stop;
  }
  const far=p<=.001;
  const label=far?'Zoom':'Zoom out';
  if(zoomButton.lastElementChild.textContent!==label)zoomButton.lastElementChild.textContent=label;
  sheet.classList.toggle('close-view',!far&&!angles.open);
  if(!stage&&!view){
    const {span,at}=overviewLens(layoutSize,p);
    const scale=overviewLens(layoutSize).span/span;
    const dy=(at[1]-88)*layoutSize.height/span;
    cutout.style.transform='translate(-50%,-50%) translateY('+dy+'px) scale('+scale+')';
  }
}

function rotate(degrees){
  if(!canTurn())return;
  turnTarget+=degrees;
  // Bound the accumulated angle without reversing at a full turn.
  const laps=Math.trunc(turnTarget/360)*360;
  turn-=laps;
  turnTarget-=laps;
  pointerId++;
  bed.style.cursor='';
  markHover(null);
  schedule();
}

function schedule(){
  if(!mounted||document.hidden||raf||painting)return;
  then=performance.now();
  raf=requestAnimationFrame(frame);
}
async function frame(now) {
  raf=0;
  if(!mounted||document.hidden)return;
  const ms=Math.min(175,Math.max(1,now-then));
  // Do not let one slow shader warm-up cap every subsequent camera move.
  const moving=stage?.busy||navigating();
  if(moving&&!force&&ms>48){
    if(++slowFrames===3){paceUntil=now+1400;slowFrames=0;}
  }else if(ms>12)slowFrames=0;
  const interval=moving&&now>=paceUntil?13:29;
  if(!force&&ms<interval){
    raf=requestAnimationFrame(frame);
    return;
  }
  then=now;
  if(force||navigating()){
    const follow=reduced.matches?1:1-Math.exp(-ms/54);
    progress+=(target-progress)*follow;
    turn+=(turnTarget-turn)*follow;
    if(Math.abs(target-progress)<.001)progress=target;
    if(Math.abs(turnTarget-turn)<.035)turn=turnTarget;
    construction(progress);
  }
  force=false;
  let more=false;
  if(stage) {
    try{
      painting=true;
      more=await stage.paint(ms,angles.open?0:progress,hover,reduced.matches,turn);
      sheet.classList.remove('inspection-fallback','quick-print');
      sheet.classList.add('ready-3d');
      paper.pop(stage.cue,layoutSize);
    }catch(error){still(error);}
    finally{painting=false;}
    if(!mounted||document.hidden)return;
  }
  if(!settled&&!stage?.busy&&(!view||stage||failed))arrive();
  if(!notes.hidden)pinLines();
  if(!raf&&(more||navigating()||force||stage?.busy))raf=requestAnimationFrame(frame);
}

function markHover(name) {
  if(hover===name)return;
  hover=name;
  for(const [key,link]of links)link.classList.toggle('active',key===name||(name==='Ball'&&key==='Paddle'));
  for(const {key,group}of lines)group.classList.toggle('active',name===key||(name==='Ball'&&key==='Paddle'));
  force=true;
  schedule();
}
function layoutLines(animate=false) {
  leaders.replaceChildren();
  lines=[];
  if(notes.hidden)return;
  const w=layoutSize.width;
  const choices=view===bag?['MacBook','DS','Paddle']:[...links.keys()];
  const box=sheet.getBoundingClientRect();
  for(const [i,key]of choices.entries()){
    const el=links.get(key);
    const rect=el.querySelector('.caption').getBoundingClientRect();
    const side=rect.left+rect.width/2<box.left+w/2?-1:1;
    const x=(side<0?rect.right+9:rect.left-9)-box.left;
    const y=rect.top+rect.height*.48-box.top;
    const group=svg('g');
    const path=svg('path'),hit=svg('path'),pin=svg('g');
    hit.classList.add('hit');
    path.setAttribute('pathLength',1);
    for(const [idx,r]of (w<=600?[6.9,2.7]:[8.5,3.3]).entries()){
      const circle=svg('circle');
      circle.setAttribute('r',r);
      if(idx)circle.classList.add('dot');
      pin.append(circle);
    }
    group.append(path,hit,pin);
    leaders.append(group);
    hit.addEventListener('click',()=>select(key));
    hit.addEventListener('pointerenter',()=>markHover(key));
    hit.addEventListener('pointerleave',()=>markHover(null));
    if(animate&&!reduced.matches){
      path.animate([{strokeDasharray:1,strokeDashoffset:1},{strokeDasharray:1,strokeDashoffset:0}],
        {duration:470,delay:60*i,fill:'backwards',easing:'ease-in-out'});
    }
    group.classList.toggle('active',hover===key);
    lines.push({key,group,path,pin,hit,x,y,side});
  }
  pinLines();
}
function pinLines() {
  const {width:w,height:h}=layoutSize;
  for(const {key,group,pin,hit,path,x,y,side}of lines) {
    if(!view&&!group.classList.contains('active'))continue;
    const pinKey=!view&&inside(key)?bag:key;
    let xy=stage?.project(pinKey);
    // null is a hidden accessory. Undefined means the renderer is still loading.
    if(xy===null){group.style.display='none';continue;}
    if(group.style.display)group.style.display='';
    if(!xy){
      const [cx,cy]=pinKey===bag?[-13.3,126]:byName(key).pin;
      const lens=overviewLens(layoutSize,progress);
      xy=[w/2+cx*h/lens.span,h/2-(cy-lens.at[1])*h/lens.span];
    }
    const [ax,ay]=xy.map(v=>Math.round(v*2)/2);
    const dx=Math.abs(x-ax),dy=Math.abs(y-ay);
    const bend=Math.min(dx*.66,dy*.92);
    const start='M'+ax+' '+ay;
    // On a tall screen the Sports label sits below the rack. Turn the
    // leader beside the paddle, leaving the ball and its pocket clear.
    const d=key==='Paddle'&&w<=600&&dy>dx
      ?start+' H'+(x-14)+' L'+x+' '+(ay+14)+' V'+y
      :start+' L'+(ax+side*bend)+' '+y+' H'+x;
    if(path.getAttribute('d')!==d){
      path.setAttribute('d',d);
      hit.setAttribute('d',d);
      pin.setAttribute('transform','translate('+ax+' '+ay+')');
    }
  }
}
function refreshAngle(layoutChanged){
  if(!mounted)return;
  if(layoutChanged){
    turn=turnTarget=0;
    markHover(null);
    bed.style.cursor='';
    measure();
    return;
  }
  layoutSize={...layoutSize,angle:angles.value};
  stage?.resize(layoutSize);
  force=true;
  schedule();
}
function measure() {
  if(!mounted)return;
  layoutSize={width:bed.clientWidth,height:bed.clientHeight,model:plate.offsetHeight,dpr:devicePixelRatio,
    angle:angles.value,adjusting:angles.open,look,...brush};
  if(!layoutSize.width||!layoutSize.height)return;
  const distance=Math.max(1,page.offsetHeight-sheet.offsetHeight);
  if(run!==distance&&run>1)window.scrollTo(0,Math.round(distance*target));
  run=distance;
  stage?.resize(layoutSize);
  layoutLines();
  force=true;
  schedule();
}
function arrive() {
  settled=true;
  studio.classList.remove('returning');
  notes.hidden=!!view&&view!==bag;
  destination.hidden=!view||view===bag;
  openBag.hidden=!(view==='Backpack'||(view&&view!==bag&&inside(view)));
  openBag.firstChild.textContent=view==='Backpack'?'Look inside ':'Inside the bag ';
  if(!notes.hidden)layoutLines(true);
  if(!destination.hidden&&!reduced.matches)
    destination.animate([{opacity:0,translate:'0 10px'},{opacity:1,translate:'0 0'}],{duration:200});
  nextFocus?.focus({preventScroll:true});
  nextFocus=null;
  status.textContent=failed&&location.hash.startsWith('#creative/angle')?'View angle requires WebGL.':'';
}

function syncLook(event) {
  if(event?.type==='storage' && event.key && event.key!==lookKey && event.key!==brushKey)return;
  look=chosenLook();
  brush=chosenBrush();
  if(!stage)poster();
  if(mounted)measure();
}

function poster(from) {
  // A cold tap can use the actual drawing already on the sheet. It remains
  // a live link until the rotating detail is ready, even on a slow network.
  cutout.style.transform='';
  const print=!failed&&view&&links.get(view)?.querySelector('.study img');
  const src=!view?'looks/'+look:view===bag?'inside':'drawings/'+view.toLowerCase()+'-detail';
  sheet.classList.toggle('quick-print',!!print);
  cutout.src=print?print.src:'kit/'+src+'.webp';
  cutout.alt=view===bag?'Open backpack':view?byName(view).title:'Savyasachi in a black hoodie with his camera, headphones and backpack';
  sheet.classList.toggle('inspection-fallback',!!view);
  if(print&&from?.width&&!reduced.matches){
    const x=from.left+from.width/2-layoutSize.width/2;
    const y=from.top+from.height/2-layoutSize.height/2;
    cutout.animate([{translate:x+'px '+y+'px',scale:.23,rotate:'-9deg'},
      {translate:'0 0',scale:1,rotate:'0deg'}],{duration:610,easing:'cubic-bezier(.21,.8,.16,1)'});
  }
}
function still(error){
  paper.clear();
  stage?.dispose();
  stage=null;
  failed=true;
  rotateButton.hidden=true;
  turn=turnTarget=0;
  angles.unavailable();
  sheet.classList.remove('ready-3d');
  console.warn('Using the still views of the outfit.',error);
  if(!mounted)return;
  measure();
  poster();
  arrive();
}
// Fetch, unpack, compile and render in the worker during the entrance.
export function prepareDrawing(signal){
  if(stage||pending||prepared||failed)return;
  const size=mounted?layoutSize:{width:innerWidth,height:innerHeight,model:.85*innerHeight,dpr:devicePixelRatio,look,...brush};
  const controller=new AbortController();
  // Loading can finish or fail before the entrance hands off to loadStage.
  const render=projector(canvas,size,names,controller.signal).then(model=>({model}),error=>({error}));
  prepared=render;
  signal?.addEventListener('abort',()=>{
    if(prepared!==render||location.hash==='#creative')return;
    prepared=null;
    controller.abort();
    render.then(({model})=>model?.dispose());
  },{once:true});
}
function loadStage(){
  if(pending||stage||failed)return;
  prepareDrawing();
  pending=prepared.then(({model,error})=>{
    if(!model)throw error;
    if(model.surface){
      canvas.replaceWith(model.surface);
      canvas=model.surface;
    }
    stage=model;
    if(!mounted)return;
    measure();
    // If a drawing is already open, pick up its rotation in place without
    // replaying the approach or taking focus away from the destination.
    stage.go(view,settled||reduced.matches);
    force=true;
    schedule();
  }).catch(still).finally(()=>pending=null);
  prepared=null;
}

let previewTimer;
function move(name) {
  clearTimeout(previewTimer);
  for(const animation of cutout.getAnimations())animation.cancel();
  const from=!stage&&links.get(name)?.querySelector('.study img')?.getBoundingClientRect();
  const prior=view;
  if(name){
    target=progress;
    turnTarget=turn;
  }
  if(!name&&prior)window.scrollTo(0,Math.round(run*target));
  paper.clear();
  if(name&&!notes.hidden&&!reduced.matches&&!failed)paper.erase(name);
  markHover(null);
  view=name;
  settled=false;
  const focus=!!name;
  studio.classList.toggle('inspecting',focus);
  studio.classList.remove('returning');
  sheet.classList.toggle('in-bag',name===bag);
  focusBar.hidden=!focus;
  notes.hidden=focus;
  openBag.hidden=destination.hidden=true;
  if(focus&&name!==bag){
    destination.href='#'+topic(view);
    destination.querySelector('span').textContent='Open '+byName(view).label;
  }
  if(!stage){
    // The scribble starts immediately. If the rig isn't ready by the
    // first sweep, bring the printed object forward and enable its link.
    const preview=()=>{
      if(stage||!mounted||view!==name)return;
      poster(from);
      arrive();
    };
    if(focus&&!failed&&!reduced.matches&&from?.width)previewTimer=setTimeout(preview,275);
    else preview();
  }else{
    stage.go(name,reduced.matches);
    // Wait to place the leader lines until the entire fit is in frame.
    if(!focus&&prior&&stage.busy){
      notes.hidden=true;
      studio.classList.add('returning');
    }
    status.textContent='';
  }
  bed.style.cursor='';
  force=true;
  schedule();
}
function hashObject() {
  if(!location.hash.startsWith('#creative/'))return null;
  const key=location.hash.slice(10);
  return key==='ball'?'Ball':objectFor(key);
}
function select(name) {
  if(!mounted)return;
  if(angles.open)angles.finish(true);
  if(view&&name===view&&view!==bag){
    if(!destination.hidden)destination.click();
    return;
  }
  if(name===view)return;
  if(name===null&&history.state?.fromSheet){history.back();return;}
  const hash=name?'#creative/'+(name==='Ball'?'ball':topic(name)):'#creative';
  if(!view&&name)history.pushState({fromSheet:true},'',hash);
  else history.replaceState(history.state,'',hash);
  const keyboard=document.activeElement?.matches(':focus-visible');
  nextFocus=keyboard?(name===bag?links.get('MacBook'):name?destination:links.get('Headphones')):null;
  move(name);
  if(keyboard&&name&&!settled)all.focus({preventScroll:true});
}
function restore() {
  if(!mounted||!/^#creative(\/|$)/.test(location.hash))return;
  angles.sync();
  measure();
  const next=hashObject();
  nextFocus=!next&&view&&document.activeElement?.matches(':focus-visible')
    ?links.get(view==='Ball'?'Paddle':view):null;
  move(next);
}
for(const [key,el]of links) {
  el.addEventListener('click',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.button)return;
    e.preventDefault();
    select(key);
  });
  el.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')markHover(key);});
  el.addEventListener('pointerleave',()=>markHover(null));
  el.addEventListener('focus',()=>{if(el.matches(':focus-visible'))markHover(key);});
  el.addEventListener('blur',()=>markHover(null));
}
all.onclick=()=>select(null);
openBag.onclick=()=>select(bag);
async function pointerObject(e,radius) {
  if(stage?.busy)return;
  const box=sheet.getBoundingClientRect();
  const x=e.clientX-box.left,y=e.clientY-box.top;
  const lens=overviewLens(layoutSize,progress);
  const unit=layoutSize.height/lens.span;
  if(!view&&Math.abs(x-box.width/2)>46*unit)return;
  if(!stage){
    // The fixed pose on the loading sheet has the same registration marks.
    if(view)return;
    for(const name of ['Headphones','Notebook','Camera','Backpack']){
      const [px,py]=byName(name).pin;
      const u=(x-box.width/2)/unit,v=lens.at[1]-(y-box.height/2)/unit;
      if(name==='Headphones'&&Math.abs(u)<11&&Math.abs(v-py)<7)return name;
      if(Math.hypot(u-px,v-py)<(name==='Camera'?8:5)+radius/(2*unit))return name;
    }
    return;
  }
  let object;
  try{object=await stage.pick(x,y,radius);}catch(error){still(error);return;}
  if(!mounted||stage?.busy)return;
  if(view===bag&&!inside(object))return;
  if(view&&view!==bag&&object==='Backpack'&&view!=='Backpack')return;
  return object;
}
let lastPointer=0,pointerId=0;
bed.addEventListener('pointermove',async e=>{
  if(e.buttons||angles.open||navigating()||e.pointerType!=='mouse'||e.timeStamp-lastPointer<48||stage?.busy)return;
  lastPointer=e.timeStamp;
  const event=++pointerId;
  const key=await pointerObject(e,4);
  if(event!==pointerId||!mounted||angles.open||stage?.busy)return;
  bed.style.cursor=key?'pointer':'';
  if(!view||view===bag)markHover(key||null);
});
bed.addEventListener('pointerleave',()=>{pointerId++;markHover(null);});
bed.addEventListener('click',async e=>{
  if(angles.open)return;
  const key=await pointerObject(e,e.pointerType==='touch'?15:6);
  if(key){
    if(view==='Paddle'&&key==='Ball')select(view);
    else select(key);
  }
});
cutout.addEventListener('click',()=>{if(view&&view!==bag&&!destination.hidden)destination.click();});
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();still('Graphics context lost');});
function controls(event) {
  if(event.key==='Escape'){
    if(angles.open)angles.finish(false);
    else if(view)select(null);
    else {
      if(turnTarget)rotate(-((turnTarget+540)%360-180));
      window.scrollTo({top:0,behavior:reduced.matches?'instant':'smooth'});
    }
    return;
  }
  if(!canTurn()||event.altKey||event.metaKey||event.ctrlKey||event.target.matches?.('input,select,textarea'))return;
  if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
    event.preventDefault();
    rotate(event.key==='ArrowLeft'?-15:15);
  }
}
function scroll() {
  if(!mounted||view||angles.open)return;
  target=clamp(window.scrollY/run);
  if(target!==progress){
    pointerId++;
    bed.style.cursor='';
    if(!notes.matches(':hover,:focus-within'))markHover(null);
  }
  schedule();
}
zoomButton.onclick=()=>window.scrollTo({top:target>.001?0:run,behavior:reduced.matches?'instant':'smooth'});
rotateButton.onclick=e=>rotate(e.shiftKey?-90:90);
function preference(){move(view);}
function visibility() {
  cancelAnimationFrame(raf);
  raf=0;
  schedule();
}
const observer=new ResizeObserver(measure);
export function mountDrawing() {
  if(mounted)return;
  syncLook();
  mounted=true;
  angles.sync();
  measure();
  window.scrollTo(0,Math.round(run*target));
  move(hashObject());
  loadStage();
  window.addEventListener('scroll',scroll,{passive:true});
  window.addEventListener('popstate',restore);
  window.addEventListener('pageshow',syncLook);
  window.addEventListener('storage',syncLook);
  document.addEventListener('keydown',controls);
  document.addEventListener('visibilitychange',visibility);
  reduced.addEventListener('change',preference);
  observer.observe(sheet);
  observer.observe(plate);
  document.fonts.ready.then(()=>{if(mounted)layoutLines();});
}
export function unmountDrawing(reset) {
  mounted=false;
  clearTimeout(previewTimer);
  paper.clear();
  angles.leave();
  nextFocus=null;
  studio.classList.remove('inspecting','returning');
  cancelAnimationFrame(raf);
  raf=0;
  observer.disconnect();
  window.removeEventListener('scroll',scroll);
  window.removeEventListener('popstate',restore);
  window.removeEventListener('pageshow',syncLook);
  window.removeEventListener('storage',syncLook);
  document.removeEventListener('keydown',controls);
  document.removeEventListener('visibilitychange',visibility);
  reduced.removeEventListener('change',preference);
  if(reset)progress=target=turn=turnTarget=0;
}
