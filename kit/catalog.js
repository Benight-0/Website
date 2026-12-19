// Measurements are in cm in the saved relaxed-fit pose. Positive yaw
// moves the camera around the figure's left shoulder.
export const overview = {at:[0,88,0], span:199, yaw:0, pitch:1, fov:23};
// In the blueprint, positive values turn the figure right or aim the lens up.
export const defaultAngle = {turn:1, tilt:-7};
export const poses = [
  {id:'pocket', clip:'Both hands', title:'Both hands in pocket', label:'Pockets'}
];
export const poseFor = id=>poses.find(pose=>pose.id===id);
export const holdTime = 4;
export const things = [
  {name:'Headphones', title:'Headphones', page:'music', label:'Music',
    at:[0,141,9.2], span:34, width:34, yaw:29, pitch:10, fov:30, pin:[-5.8,138,17.4],
    isolate:{at:[0,142,6],span:29,width:28,yaw:25,pitch:18,fov:28}},
  {name:'Backpack', title:'Backpack', page:'travel', label:'Travel',
    at:[0,123,-26], span:62, width:54, yaw:-155, pitch:15, fov:29, pin:[14.5,132,10.2]},
  {name:'Camera', title:'Camera', page:'photography', label:'Photography',
    at:[18.53,84.95,8.37], span:29, width:29, yaw:26, pitch:-23, fov:26, pin:[20,82,8.6],
    isolate:{at:[0,115,0], span:86, width:60, yaw:23, pitch:4, fov:27}},
  {name:'Notebook', title:'Notebook', page:'blog', label:'Blog',
    at:[11.4,110.8,9.8], span:18, width:18, yaw:26, pitch:12, fov:25, pin:[12.2,111,10.3],
    isolate:{at:[8.49,108.57,9.52],span:16,width:16,yaw:23,pitch:4,fov:24}},
  {name:'MacBook', title:'MacBook', page:'projects', label:'Projects', inside:true, lift:11.65,
    at:[0,139,-21.7], span:36, width:33, yaw:177, pitch:12, fov:25, pin:[3,135,-21.54],
    isolate:{at:[0,123.31,-20.91],span:39,width:33,yaw:157,pitch:10,fov:24}},
  {name:'DS', title:'Nintendo DS', page:'games', label:'Games', inside:true, lift:1.32,
    at:[5.34,125.8,-24.8], span:21.7, width:22, yaw:158, pitch:16, fov:29, pin:[5.34,127.4,-25.25],
    isolate:{at:[5.34,124.18,-24.8],span:19.8,width:19.8,yaw:156,pitch:12,fov:24}},
  {name:'Paddle', title:'Paddle', page:'sports', label:'Sports', inside:true, lift:3.4,
    at:[-5.3,127.3,-27.6],span:34,width:28,yaw:182,pitch:17,fov:26,pin:[-6.2,127.6,-28.4],
    isolate:{at:[-5,123,-27],span:31,width:23,yaw:151,pitch:12,fov:26}},
  {name:'Ball', title:'Ball', page:'sports', label:'Sports', inside:true, lift:.55,
    at:[-8.9,117.5,-30],span:12.4,width:12,yaw:171,pitch:26,fov:31,pin:[-9,116.7,-32.1],
    isolate:{at:[-8.96,116.66,-30.07],span:7,width:6.4,yaw:172,pitch:24,fov:31}},
];
export const names = things.map(thing=>thing.name);
export const byName = name=>things.find(thing=>thing.name===name);
export function frameFor(item,aspect) {
  const {at,span,width,yaw,pitch,fov}=item;
  return {at,span:Math.max(span,(width||82)/aspect),yaw,pitch,fov};
}
