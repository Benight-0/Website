import { byName, things, overview, frameFor, defaultAngle } from './catalog.js';

export const bag='bag';
export const inside=name=>name===bag || byName(name)?.inside;
export const topic=name=>name===bag?bag:byName(name)?.page;
export function objectFor(page) {
  if(page===bag)return bag;
  return things.find(item=>item.page===page)?.name||null;
}
const mix=(a,b,f)=>a+(b-a)*f;
const clamp=n=>Math.max(0,Math.min(1,n));
const smooth=n=>(n=clamp(n),n*n*(3-2*n));
const glide=t=>t*t*t*(10+t*(-15+6*t));
function nearestYaw(from,to) {
  const d=((to-from)%360+540)%360-180;
  return from+(d===-180?180:d);
}

// Change magnification linearly with the scroll distance. Raise the point
// of interest as we approach, so the head stays in the composition. Leave
// clearance for the two columns of drawings, including on tall phones.
export function overviewLens({width,height,model},zoom=0,turn=0){
  const wide=overview.span*height/model;
  const stacked=width<=850||width/height<=1.2;
  const clearance=width<=600?116:stacked?128:169;
  const near=Math.min(wide,Math.max(98,clearance*height/width));
  const span=wide/mix(1,wide/near,clamp(zoom));
  const travel=wide>near?(wide-span)/(wide-near):0;
  const y=mix(overview.at[1],Math.max(overview.at[1],176-near*.36),travel);
  // In profile the pack extends behind the shoulder. Follow the centre
  // of the combined silhouette to keep the side drawings unobstructed.
  const z=travel?-8*travel*Math.sin(turn*Math.PI/180)**2:0;
  return {at:[0,y,z],span};
}

export function framing(name,{width,height,model,angle=defaultAngle,zoom=0}) {
  const aspect=width/height;
  const subject=byName(name);
  let preset;
  if(name===bag) preset={at:[0,123,-29],span:69,width:55,yaw:180,pitch:30,fov:27};
  else if(!subject)preset={...overview,...overviewLens({width,height,model},zoom,angle.turn),yaw:-angle.turn,pitch:-angle.tilt};
  else preset={...subject,span:subject.span*1.1,width:subject.width*1.14};
  const cam=frameFor(preset,aspect);
  const piece=name&&name!==bag?name:null;
  return {...cam,zip:inside(name)?1:0,idle:name?0:1,piece,release:piece?1:0,
    lifts:things.map(item=>item===subject?item.lift||0:0)};
}

// Follow the authored wrist and cloth keys until the fingers clear the
// pocket. A plain cross-fade from the tucked pose goes through the fabric.
export function gestureExit(seconds) {
  const t=seconds%32;
  const pocket=t>=12.15&&t<18.34;
  if(!pocket&&(t<3.34||t>=6.3))return;
  const end=pocket?(t<13.67?12.15:18.34):(t<4.59?3.34:6.3);
  const hold=pocket&&end>t&&t<16.54;
  return u=>{
    // Compress just the pause with the hand in the pouch, preserving the
    // approach to the opening and the sweep of the cuff past its seam.
    const time=hold?(u<.17?mix(t,16.54,u/.17):mix(16.54,end,(u-.17)/.83)):mix(t,end,u);
    return {time,weight:1-smooth((u-.58)/.42)};
  };
}

// Dolly out on the way around the shoulder, then settle into the new
// composition. Distances are interpolated logarithmically, so a tight
// detail and a full-length shot feel like the same camera.
function move(start,end,t,arc,posed) {
  const u=glide(t);
  const swing=arc*Math.sin(Math.PI*u);
  const a=arc>0?smooth((t-.04)/.88):u;
  const lens=Math.sin(t*Math.PI)**2;
  const useDepth=start.span>end.span;
  const dolly=smooth(useDepth?t**1.18:t**.83);
  return {
    yaw:mix(start.yaw,end.yaw,a)+swing,
    pitch:mix(start.pitch,end.pitch,u)+lens*(Math.abs(arc)>1?3.3:0),
    span:Math.exp(mix(Math.log(start.span),Math.log(end.span),dolly)),
    fov:mix(start.fov,end.fov,u),
    at:start.at.map((n,i)=>mix(n,end.at[i],u)),
    zip:mix(start.zip,end.zip,t),
    // Full poses have eased contact paths of their own. Let the stance
    // unwind while the shot is still wide, before the final close-up.
    idle:mix(start.idle,end.idle,posed?clamp(start.idle>end.idle?t/.86:(t-.14)/.86)
      :smooth(start.idle>end.idle?t/.71:(t-.58)/.42)),
    lifts:start.lifts.map((n,i)=>mix(n,end.lifts[i],smooth((t-.06)/.86))),
    piece:end.piece||start.piece,
    release:mix(start.release,end.release,t)
  };
}

export class Director {
  constructor(size) {
    this.size=size;
    this.pose=framing(null,size);
    this.goal=null;
    this.steps=[];
    this.elapsed=0;
  }
  get busy(){return this.steps.length>0;}
  resize(size) {
    this.size=size;
    // Mobile browser chrome can change the visible height on every frame.
    // Refitting the last shot must not restart a turn or rewind the zip.
    const end=framing(this.goal,size);
    if(!this.busy){this.pose=end;return;}
    const last=this.steps.at(-1);
    last.end.span=end.span;
    if(last.action==='present')last.start.span=end.span;
    if(!this.goal){
      last.end.yaw=nearestYaw(last.start.yaw,end.yaw);
      last.end.pitch=end.pitch;
      last.end.at=end.at;
    }
  }
  go(name,instant=false) {
    const final=framing(name,this.size);
    const end={...final,release:0};
    const previous=this.goal;
    if(!this.busy&&previous===name)return;
    this.goal=name;
    this.elapsed=0;
    this.steps.length=0;
    if(instant||(!name&&!previous&&this.pose.idle===1)){this.pose=final;return;}
    let start=this.pose;
    const leg=(finish,duration,arc=0,action='orbit')=>{
      const target={...finish,yaw:nearestYaw(start.yaw,finish.yaw)};
      const posed=!!this.size.posed&&start.idle!==target.idle;
      if(posed)duration=Math.max(duration,1720*Math.abs(start.idle-target.idle));
      this.steps.push({start,end:target,duration,arc,action,posed});
      start=target;
    };
    // Put the piece back on its mount before a change of view. A reversal
    // partway through an extraction starts at that exact frame.
    if(start.release>0)leg({...start,release:0,piece:null},Math.max(120,780*start.release),0,'dock');
    const open=framing(bag,this.size);
    const shut={...open,zip:0,pitch:17,at:[0,122,-25],span:open.span*1.16};
    const unload={...open,zip:start.zip};
    const rear=Boolean(inside(name));
    const oppositeToGoal=Math.abs(nearestYaw(start.yaw,end.yaw)-start.yaw)>84;
    const hasItem=start.lifts.some(v=>v>0);
    if(start.zip>0 && (!rear||hasItem)) {
      if(hasItem || (start.zip===1 && (Math.abs(start.span-open.span)>4 || start.yaw!==nearestYaw(start.yaw,180))))
        leg(unload,hasItem?540:190,0,'stow');
      if(!rear)leg(shut,Math.max(300,920*start.zip),0,'close');
    }
    if(rear && start.zip<1) {
      // The sliders stay still until the lens is directly behind the pack.
      if(!start.zip) {
        if(start.span<shut.span*.86 && oppositeToGoal)
          leg({...framing(null,this.size),yaw:start.yaw,pitch:overview.pitch,idle:0,at:[0,118,0],span:Math.max(123,shut.span)},580);
        const delta=Math.abs(nearestYaw(start.yaw,180)-start.yaw);
        leg(shut,delta>85?1480:560,delta>85?7:0);
      }
      leg(open,Math.max(230,1410*(1-start.zip)),0,'unzip');
    }
    if(rear) {
      if(name!==bag || !this.steps.length)leg(end,860,0,'detail');
    } else {
      const turn=Math.abs(nearestYaw(start.yaw,end.yaw)-start.yaw);
      if(turn>84 && Math.min(start.span,end.span)<67)
        leg({...framing(null,this.size),at:[0,115,0],span:Math.max(122,shut.span),yaw:start.yaw,pitch:overview.pitch,idle:0},590);
      const arc=(turn>78?6:11)*(end.yaw<start.yaw?-1:1);
      leg(end,turn>95?1480:previous&&name?920:1130,arc);
    }
    if(final.piece){
      // Begin lifting the notebook during the dolly. The other objects
      // separate near the end of their close-up, after the zip has opened.
      const approach=this.steps.at(-1);
      const overlap=name==='Notebook'?410:rear?315:245;
      const duration=rear?1230:1160;
      approach.lead=overlap;
      approach.end.release=overlap/duration;
      leg({...start,release:1},duration-overlap,0,'present');
    }
  }
  advance(delta) {
    this.elapsed+=delta;
    while(this.busy) {
      const {start,end,duration,arc,posed,lead}=this.steps[0];
      if(this.elapsed<duration) {
        this.pose=move(start,end,this.elapsed/duration,arc,posed);
        if(lead)this.pose.release=end.release*clamp(1-(duration-this.elapsed)/lead);
        break;
      }
      this.pose=end;
      this.steps.shift();
      this.elapsed-=duration;
    }
    return this.pose;
  }
}
