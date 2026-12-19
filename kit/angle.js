import { defaultAngle, poses, poseFor } from './catalog.js';

const route='#creative/angle';
const key='creative.view-angle';
const clamp=(degrees,limit)=>Math.max(-limit,Math.min(limit,Math.round(degrees)));
function degrees(raw,limit,fallback){
  return raw!=null && String(raw).trim() && Number.isFinite(Number(raw))
    ?clamp(Number(raw),limit):fallback;
}

export function parseAngle(hash,previous=defaultAngle){
  if(hash===route)return previous;
  if(!hash.startsWith(route+'?'))return null;
  const params=new URLSearchParams(hash.slice(route.length+1));
  const pose=poseFor(params.get('pose'));
  return {
    ...(pose?{pose:pose.id}:{}),
    turn:degrees(params.get('turn'),180,defaultAngle.turn),
    tilt:degrees(params.get('tilt'),35,defaultAngle.tilt)
  };
}
export function angleHash({turn,tilt,pose}){
  return route+'?turn='+turn+'&tilt='+tilt+(poseFor(pose)?'&pose='+pose:'');
}
function storedAngle(){
  try{return parseAngle(localStorage.getItem(key)||'')||defaultAngle;}
  catch{return defaultAngle;}
}

export function anglePicker(sheet,refresh){
  const panel=sheet.querySelector('#angle-tools');
  const bed=sheet.querySelector('.render-bed');
  const turn=panel.querySelector('#figure-turn');
  const tilt=panel.querySelector('#figure-tilt');
  const copy=panel.querySelector('.angle-copy');
  const link=panel.querySelector('.angle-link');
  const buttons=panel.querySelector('.pose-buttons');
  const list=panel.querySelector('#pose-select');
  for(const {id,label,title} of [{id:'',label:'At ease',title:'At ease'},...poses]){
    const button=document.createElement('button');
    button.type='button';
    button.value=id;
    button.textContent=label;
    button.title=title;
    button.onclick=()=>choose(id);
    buttons.append(button);
    list.add(new Option(label,id));
  }
  list.onchange=()=>choose(list.value);
  // A fresh visit always uses the published view. An explicit link to
  // the editor can still recall a private experiment from this browser.
  let saved=defaultAngle, value=saved, available=true, drag, addressTimer, noticeTimer;
  const editing=()=>!panel.hidden;
  const replace=hash=>history.replaceState(history.state,'',hash);

  function readout(input,n,negative,positive){
    const text=Math.abs(n)+'°'+(n?' '+(n<0?negative:positive):'');
    input.value=n;
    input.setAttribute('aria-valuetext',text);
    input.nextElementSibling.value=text;
  }
  function display(next){
    value=next;
    list.value=value.pose||'';
    for(const button of buttons.children)button.setAttribute('aria-pressed',String(button.value===list.value));
    readout(turn,value.turn,'left','right');
    readout(tilt,value.tilt,'down','up');
    copy.textContent='Copy link';
    link.hidden=true;
    clearTimeout(noticeTimer);
    clearTimeout(addressTimer);
  }
  function show(next){
    panel.hidden=!next;
    sheet.classList.toggle('adjusting',!!next);
    drag=null;
    sheet.classList.remove('dragging');
    display(next||saved);
  }
  function sync(){
    if(available)show(location.hash===route?storedAngle():parseAngle(location.hash));
  }
  function finish(keep){
    if(!editing())return;
    if(keep){
      saved=value;
      try{localStorage.setItem(key,angleHash(saved));}catch{/* Keep it for this visit. */}
    }
    replace('#creative');
    show(null);
    refresh(true);
    sheet.querySelector('.zoom-control').focus({preventScroll:true});
  }
  function update(next){
    display(next);
    refresh(false);
    // A long drag is one edit and must not flood the browser history.
    addressTimer=setTimeout(()=>replace(angleHash(value)),180);
  }
  function choose(pose){
    const {turn,tilt}=value;
    update(pose?{turn,tilt,pose}:{turn,tilt});
  }

  for(const input of [turn,tilt])input.oninput=()=>update({...value,turn:turn.valueAsNumber,tilt:tilt.valueAsNumber});
  panel.querySelector('.angle-reset').onclick=()=>update(defaultAngle);
  panel.querySelector('.angle-done').onclick=()=>finish(true);
  copy.onclick=async()=>{
    const current=value;
    const address=new URL(location.pathname,location.origin);
    address.hash=angleHash(current);
    try{
      await navigator.clipboard.writeText(address.href);
      if(!editing()||current!==value)return;
      copy.textContent='Copied!';
      clearTimeout(noticeTimer);
      noticeTimer=setTimeout(()=>copy.textContent='Copy link',1800);
    }catch{
      if(!editing()||current!==value)return;
      link.value=address.href;
      link.hidden=false;
      link.focus({preventScroll:true});
      link.select();
    }
  };

  // Only the open editor owns two-axis drags and changes the saved angle.
  bed.addEventListener('pointerdown',event=>{
    if(!editing()||!event.isPrimary||event.button!==0||!event.target.matches('canvas'))return;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,start:value};
    bed.setPointerCapture(event.pointerId);
    sheet.classList.add('dragging');
    event.preventDefault();
  });
  bed.addEventListener('pointermove',event=>{
    if(!drag||event.pointerId!==drag.id)return;
    const distance=Math.min(500,bed.clientWidth*.8);
    const yaw=drag.start.turn+(event.clientX-drag.x)*180/distance;
    const pitch=drag.start.tilt+(drag.y-event.clientY)*70/Math.min(400,bed.clientHeight*.7);
    const next={
      ...drag.start,
      turn:Math.round(Math.abs(yaw)<=180?yaw:((yaw+180)%360+360)%360-180),
      tilt:clamp(pitch,35)
    };
    if(next.turn!==value.turn||next.tilt!==value.tilt)update(next);
  });
  bed.addEventListener('lostpointercapture',()=>{
    drag=null;
    sheet.classList.remove('dragging');
  });
  return {
    get value(){return value;},
    get open(){return editing();},
    sync,finish,
    leave(){show(null);},
    unavailable(){available=false;show(null);}
  };
}
