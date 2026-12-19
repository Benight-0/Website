import { Group, Quaternion, Vector3 } from '../models/three-gltf.js';
import { byName } from './catalog.js';
import { cm } from './scene.js';

// Local pivots in centimetres. A camera body turns about its barrel, never
// about the much larger bounding box of its shoulder strap. Slide, lift,
// reach and temporary lens clearance are fractions of the shot span.
export const exhibits={
  Headphones:{pivot:[0,1.6,6.22],span:48,width:39,tilt:6,turn:-28,roll:-9,stand:57,lift:.112},
  Notebook:{pivot:[0,.2,0],span:16,width:12.5,tilt:11,turn:-24,roll:-8,slide:.121,lift:.145,reach:.11},
  Camera:{pivot:[0,.56,3.02],span:23,width:26,tilt:15,turn:-33,roll:-3,slide:.088},
  Backpack:{pivot:[0,1.28,4.8],span:76,width:61,tilt:11,turn:32,roll:0,slide:-.075},
  MacBook:{pivot:[0,0,0],span:43,width:41,tilt:13,turn:29,roll:-7,clearance:.16},
  DS:{pivot:[0,0,.5],span:24,width:22,tilt:12,turn:-24,roll:-6,clearance:.22,reach:.31,slide:-.035},
  Paddle:{pivot:[0,-4.38,0],span:38,width:32,tilt:8,turn:24,roll:-26,clearance:.17,reach:.18},
  Ball:{pivot:[0,0,0],span:7,width:7,tilt:12,turn:-22,roll:0}
};
const rad=Math.PI/180;
const X=new Vector3(1,0,0),Y=new Vector3(0,1,0),Z=new Vector3(0,0,1);
const axis=(direction,degrees)=>new Quaternion().setFromAxisAngle(direction,degrees*rad);
const ease=(a,b,x)=>{
  const s=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return s*s*(3-2*s);
};

// Find a small set of silhouette landmarks once per accessory. The furthest
// vertices in 26 directions follow the item even when a projecting lens,
// a tilted cover or one ear cup is closer to the camera than its pivot.
function landmarks(item,sling,pads){
  const axes=[],point=new Vector3();
  for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){
    if(x||y||z)axes.push({axis:new Vector3(x,y,z),distance:-Infinity,tip:new Vector3()});
  }
  item.updateWorldMatrix(true,true);
  const local=item.matrixWorld.clone().invert();
  function sample(node){
    if(node===sling||node===pads||(node!==item&&node.userData.mount))return;
    if(node.isMesh){
      const matrix=local.clone().multiply(node.matrixWorld);
      const a=node.geometry.attributes.position;
      const step=Math.max(1,Math.floor(a.count/240));
      for(let i=0;i<a.count;i+=step){
        point.fromBufferAttribute(a,i).applyMatrix4(matrix);
        for(const edge of axes){
          const distance=point.dot(edge.axis);
          if(distance>edge.distance){edge.distance=distance;edge.tip.copy(point);}
        }
      }
    }
    for(const child of node.children)sample(child);
  }
  sample(item);
  return axes.map(edge=>edge.tip);
}

export function exhibition(kit){
  const {scene,body,items,camera}=kit;
  const wearer=new Group(), stand=new Group();
  wearer.add(body);
  scene.add(wearer,stand);
  const sling=items.get('Camera').getObjectByName('Sling');
  const pads=items.get('Backpack').getObjectByName('ShoulderPads');
  const outlines=new Map(),vertex=new Vector3();
  function outline(name,width,height){
    const item=items.get(name);
    if(!outlines.has(item))outlines.set(item,landmarks(item,sling,pads));
    item.updateWorldMatrix(true,false);
    const points=outlines.get(item).map(local=>{
      vertex.copy(local).applyMatrix4(item.matrixWorld).project(camera);
      return [(vertex.x+1)*width/2,(1-vertex.y)*height/2];
    });
    if(name==='Paddle')points.push(...outline('Ball',width,height));
    return points;
  }
  const mounts=new Map();
  const shifted=[];
  // Only the selected props leave the rig. Save the evaluated local transform,
  // including animated offsets, so a reverse or a cut never accumulates drift.
  for(const obj of [...items.values(),sling,pads]){
    mounts.set(obj,{parent:obj.parent,position:new Vector3(),rotation:new Quaternion(),scale:new Vector3()});
  }
  function save(obj){
    const m=mounts.get(obj);
    m.position.copy(obj.position);
    m.rotation.copy(obj.quaternion);
    m.scale.copy(obj.scale);
    shifted.push(obj);
  }
  function restore(){
    if(!shifted.length)return;
    for(const obj of shifted){
      const m=mounts.get(obj);
      if(obj.parent!==m.parent)m.parent.add(obj);
      obj.position.copy(m.position);
      obj.quaternion.copy(m.rotation);
      obj.scale.copy(m.scale);
    }
    shifted.length=0;
    wearer.visible=true;
    wearer.position.set(0,0,0);
    wearer.quaternion.identity();
    wearer.updateMatrixWorld(true);
  }
  function lens(pose,aspect){
    if(!pose.release)return pose;
    const subject=exhibits[pose.piece];
    const end=Math.max(subject.span,subject.width/aspect);
    const u=ease(.12,.97,pose.release);
    // Give the rising edge room to clear the top of frame as it approaches
    // the lens. This extra headroom goes away before the final tracing.
    const size=pose.span+(end-pose.span)*u;
    const clearance=subject.clearance||0;
    const lift=Math.sin(Math.PI*ease(.015,.68,pose.release));
    return {...pose,span:size*(1+clearance*lift),fov:pose.fov+(22-pose.fov)*u};
  }

  function show(pose,angle,clock){
    const {piece,release:t,span,at}=pose;
    if(!t)return;
    const spec=exhibits[piece];
    const packed=byName(piece).inside;
    const pack=piece==='Backpack';
    const cameraBody=piece==='Camera';
    const drop=piece==='Headphones'||packed;
    const rise=ease(.015,.68,t);
    const swivel=ease(packed ? .33 : .17,.86,t);
    const escape=ease(.16,.84,t);
    const toss=Math.sin(Math.PI*rise);
    const coast=escape*escape;
    const center=cm(at);
    const relative=(x,y,z)=>cm([x,y,z]).applyQuaternion(camera.quaternion);
    const bob=.012*span*Math.sin(clock*1.7)*ease(.78,1,t);
    const width=span*camera.aspect;
    // Once settled the turntable owns the object until the next camera move.
    // Keep the body at rest and leave all original mount transforms intact.
    const turning=items.get(piece).parent===stand;
    // The sling stays with the shoulder. The camera body unhooks at the hip.
    if(cameraBody&&!turning){
      save(sling);
      wearer.attach(sling);
    }
    if(pack&&!turning){
      save(pads);
      pads.scale.z*=1-.61*swivel;
      pads.scale.x*=1-.16*swivel;
    }
    function take(name,offset,spin){
      const obj=items.get(name);
      const pivot=cm(exhibits[name].pivot);
      const goal=camera.quaternion.clone()
        .multiply(axis(X,spec.tilt)).multiply(axis(Y,spec.turn+spin))
        .multiply(axis(Z,spec.roll)).multiply(axis(X,spec.stand||0));
      if(turning){
        obj.quaternion.copy(goal);
        obj.position.copy(center);
      }else{
        const rotation=obj.getWorldQuaternion(new Quaternion());
        const point=obj.localToWorld(pivot.clone());
        save(obj);
        stand.add(obj);
        obj.quaternion.copy(rotation.slerp(goal,swivel));
        obj.position.copy(point.lerp(center,rise));
      }
      obj.position.add(offset).sub(pivot.applyQuaternion(obj.quaternion));
    }
    // First clear the opening, then square up to the lens. Short overshoot
    // on the way up keeps the prop aloft as the figure falls out from under it.
    // Pull the console out towards the viewer before crossing the grab
    // handle. The computer, in the rear sleeve, slides up behind it.
    const {slide=0,lift=packed ? .133 : .055,reach=packed ? .056 : .087}=spec;
    // In portrait, limit the sideways toss to the available width.
    const travel=relative(Math.min(span,width*1.6)*slide*toss,span*lift*toss+bob,span*reach*toss);
    take(piece,travel,angle);
    if(piece==='Paddle'){
      const next=relative(8.6*rise,(-5+Math.sin(clock*2.1)*.68)*rise,1.1*rise);
      take('Ball',next.add(travel),angle);
    }
    if(turning)return;
    // Rotate around the point of contact, not the root joint at the feet.
    // Travel is in the view plane, so a custom viewing angle cannot reverse it.
    const side=pack?1:-1;
    const dx=drop?span*.065*escape:side*(width*.58+40)*escape;
    const dy=drop?-(span*.63+58)*coast:span*(.039*toss-.28*coast);
    wearer.quaternion.copy(axis(Z,side*(drop?4:10)*escape));
    wearer.position.copy(center).sub(center.clone().applyQuaternion(wearer.quaternion))
      .add(relative(dx,dy,-span*.17*escape));
    wearer.visible=t<.86;
    stand.updateMatrixWorld(true);
  }
  return {stand,wearer,lens,restore,show,outline};
}
