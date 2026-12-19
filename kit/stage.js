import { things, names, byName, defaultAngle } from './catalog.js';
import { studio, cm } from './scene.js';
import { inking } from './ink.js';
import { Director, bag, gestureExit } from './director.js';
import { performanceAt, createPerformance } from './stances.js';
import { exhibition } from './exhibit.js';
import { drafter } from './draft.js';

export async function createStage(canvas,size,buffers) {
  const kit=await studio(canvas,names,{animated:true,buffers});
  const director=new Director(size);
  const ink=inking(kit,size.look);
  const act=createPerformance(kit);
  const display=exhibition(kit);
  const drawing=drafter(kit,display);
  let spin=0,clock=0,shot,cue,zoom=0,turn=0;
  let elapsed=0, take=performanceAt(0,size.angle?.pose,true), heading=0, origin=0;
  const zip=kit.track('Backpack','Open bag');
  const anchors=new Map();
  const addPin=(key,owner,at)=>{
    const mesh=kit.items.get(owner);
    anchors.set(key,{mesh,point:mesh.worldToLocal(cm(at))});
  };
  for(const {name,pin}of things)addPin(name,name,pin);
  addPin(bag,'Backpack',[-13.3,126,10.53]);
  addPin('otherCup','Headphones',[5.8,138,17.4]);
  addPin('sling','Camera',[3.5,110,14]);
  addPin('leftSide','Backpack',[-12,116,-27]);
  addPin('rightSide','Backpack',[12,132,-27]);
  addPin('lowerPack','Backpack',[9,116,-32]);
  addPin('upperPack','Backpack',[-9,132,-32]);
  // Follow the visible cup and pack panels as the straps turn out of view.
  // Keep the links for far-side items, but don't pin them on the person's back.
  function visiblePin(name,turn) {
    if(name==='Headphones'){
      if(Math.abs(turn)>104)return null;
      if(turn<-48)return 'otherCup';
    }
    if(name==='Notebook'&&(turn > 65||turn < -73))return null;
    if(name==='Camera'&&(turn > 77||turn < -155))return null;
    if(name===bag){
      if(turn < -60||turn > 125)return 'lowerPack';
      if(turn > 36)return 'leftSide';
    }
    if(name==='Backpack'){
      if(turn > 60||turn < -125)return 'upperPack';
      if(turn < -36)return 'rightSide';
    }
    return name;
  }
  const projected=cm([0,0,0]);
  function project(name) {
    if(!director.goal)name=visiblePin(name,((orientation()+heading)%360+540)%360-180);
    if(!name)return null;
    const {mesh,point}=anchors.get(name);
    projected.copy(point).applyMatrix4(mesh.matrixWorld).project(kit.camera);
    if(!director.goal&&projected.y<-.77){
      // In a tight crop point at the visible part of the sling, never
      // draw a leader through the footer to an offscreen camera body.
      if(name==='Camera'&&Math.abs((orientation()%360+540)%360-180)<62)return project('sling');
      return null;
    }
    return [(1+projected.x)*size.width/2,(1-projected.y)*size.height/2];
  }

  let highlight=0,lastName,dirty=true,exit,viewport;
  function orientation(){return (size.angle||defaultAngle).turn+turn;}
  function cameraSize(){
    const angle=size.angle||defaultAngle;
    return {...size,zoom,posed:!!take.pose,angle:{...angle,turn:orientation()+(take.pose?origin:0)}};
  }
  function resize(next) {
    if(next.angle?.pose!==size.angle?.pose)elapsed=0;
    size=next;
    const {width,height,model}=size;
    const ratio=Math.min(size.dpr||1,1.65,Math.sqrt(1900000/(width*height)));
    // A view edit moves the lens only. Keep the canvas and render targets
    // allocated while dragging the figure or scrubbing a slider.
    if(!viewport||viewport.width!==width||viewport.height!==height||viewport.ratio!==ratio||viewport.model!==model){
      kit.resize(width,height,ratio);
      ink.resize(width,height,model);
      viewport={width,height,ratio,model};
    }
    director.resize(cameraSize());
    dirty=true;
  }
  function go(name,instant) {
    if(!director.busy&&!director.goal){
      // Orbit from the visible side of the figure. When already looking
      // over a shoulder the trip to the backpack is only a short arc.
      origin=heading;
      director.resize(cameraSize());
    }
    if(instant||take.pose)exit=null;
    else if(name&&director.pose.idle===1)exit=gestureExit(take.time);
    director.go(name,instant);
    if(instant)spin=clock=0;
    highlight=0;
    dirty=true;
  }
  function paint(ms,magnification,hover,reduced,rotation=0) {
    if(zoom!==magnification||turn!==rotation){
      zoom=magnification;
      turn=rotation;
      director.resize(cameraSize());
      dirty=true;
    }
    const wasMoving=director.busy;
    const pose=director.advance(ms);
    const moving=director.busy;
    const target=director.goal;
    const active=target&&target!==bag?target:null;
    const selected=moving||active?null:(hover===bag?'Backpack':hover);
    if(lastName!==selected)highlight=0;
    lastName=selected;
    const strength=selected?1:0;
    highlight=reduced?strength:highlight+(strength-highlight)*(1-Math.exp(-ms/64));
    if(Math.abs(highlight-strength)<.012)highlight=strength;
    const running=!reduced&&!size.adjusting&&pose.idle>0;
    const revolving=!moving&&active&&!reduced;
    const changed=dirty||running||wasMoving||revolving;
    if(!pose.release||reduced)spin=clock=0;
    if(revolving){
      clock+=ms/1000;
      spin=(spin+ms*.021*smooth(clock/.84))%360;
    }
    if(revolving&&!dirty&&!wasMoving){
      display.show(shot,spin,clock);
    }else if(changed) {
      display.restore();
      if(exit) {
        const {time,weight}=exit(1-pose.idle);
        heading=act({time},weight);
        if(pose.idle===0||(!target&&pose.idle===1)){
          elapsed=Math.floor(elapsed/40)*40+time;
          take={time};
          exit=null;
        }
      }else{
        if(!moving&&!target){
          if(running)elapsed+=ms/1000;
          take=performanceAt(elapsed,size.angle?.pose,!running);
        }
        heading=act(take,pose.idle);
      }
      zip(pose.zip);
      for(const [i,part] of things.entries())if(part.inside)kit.lift(part.name,pose.lifts[i]);
      // The director works relative to the torso during a move. At rest
      // preserve the exact chosen camera regardless of the current stance.
      const yaw=moving||target?pose.yaw+heading:-orientation();
      shot=display.lens({...pose,yaw},size.width/size.height);
      kit.aim(shot);
      const unwind=smooth((pose.release-.4)/.6);
      display.show(shot,(spin>180?spin-360:spin)*unwind,clock);
      cue=effect(active,pose,moving&&!reduced);
      dirty=false;
    }
    const focus=(1-pose.idle);
    // Gesture time can stop or loop independently of the orbit and zipper.
    const delta=!reduced&&!size.adjusting&&(running||wasMoving)?ms/1000:0;
    const trace=smooth((pose.release-.52)/.46);
    if(trace<1)ink.draw({changed,selected,focus,weight:highlight,delta,
      style:size.look,stroke:size.stroke,spill:size.spill,pair:selected==='Paddle'});
    if(trace>0)drawing.draw(shot.span,trace);
    return running||director.busy||revolving||highlight!==strength;
  }
  function smooth(t){const n=Math.min(1,Math.max(0,t));return n*n*(3-2*n);}
  function effect(name,pose,moving){
    if(!moving||!name)return null;
    const step=director.steps[0];
    if(!step.lead&&step.action!=='present')return null;
    const t=director.elapsed/step.duration;
    if(!pose.release&&!(step.end.release>0&&t>.48))return null;
    const progress=pose.release>0?.48+.52*pose.release:.48*(t-.48)/(.52-step.lead/step.duration);
    return {name,progress,points:display.outline(name,size.width,size.height)};
  }
  async function pick(x,y,radius=4) {
    if(director.busy)return;
    if(director.pose.release===1){
      // A click through an ear loop or an edge-on cover still opens the piece.
      const span=Math.min(size.width,size.height);
      const distance=Math.hypot(x-size.width/2,y-size.height/2);
      if(distance>span*.58+radius)return;
      if(distance<span*.118+radius||drawing.hit(x,y,radius))return director.goal;
      return;
    }
    const name=await ink.pick(x,y,radius);
    if(!name)return;
    if(byName(name).inside&&director.pose.zip<.97)return;
    return name;
  }
  resize(size);
  await Promise.all([ink.compile(),drawing.compile()]);
  return {resize,go,paint,project,pick,dispose:()=>kit.renderer.dispose(),
    get busy(){return director.busy;},
    get showingFigure(){return !director.busy&&(!director.goal||director.goal===bag);},
    get cue(){return cue;}};
}
