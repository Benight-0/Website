import { poses, poseFor, holdTime } from './catalog.js';

// Between idle loops the hands tuck into the pouch and return to neutral.
export function performanceAt(elapsed,choice,still=false) {
  const fixed=poseFor(choice);
  if(fixed)return {pose:fixed, time:still?holdTime:2.5+(elapsed+1.5)%3};
  const phase=still?0:elapsed%40;
  if(phase<32)return {time:phase};
  return {pose:poses[0], time:phase-32};
}

// Shorten the quiet part of the hold, never the steps or the tuck.
// The release is the reverse contact path on the other side of the clip.
export function contactTime(seconds,amount) {
  const entry=Math.min(seconds,8-seconds);
  const t=entry<=2.5 ? amount*entry :
    amount<.9 ? amount*2.5/.9 : 2.5+(amount-.9)*10*(entry-2.5);
  return seconds<=4?t:8-t;
}

export function createPerformance(kit) {
  const rest=kit.track(null,'At ease');
  const clips=new Map(poses.map(p=>[p,kit.track(null,p.clip)]));
  const chest=kit.body.getObjectByName('Spine2');
  let sample=rest;
  return (take,amount)=>{
    const next=clips.get(take.pose)||rest;
    // All takes meet at the exact settled rig, including fabric shapes,
    // fingers, camera and notebook. Release the old tracks before switching.
    if(next!==sample){sample(0);sample=next;}
    if(!take.pose){sample(take.time,amount);return 0;}
    sample(contactTime(take.time,amount));
    // Measure the actual chest direction so pins and camera moves also work
    // on intermediate frames, including a turn interrupted by a topic click.
    chest.updateWorldMatrix(true,false);
    const m=chest.matrixWorld.elements;
    return Math.atan2(m[8],m[10])*180/Math.PI;
  };
}
