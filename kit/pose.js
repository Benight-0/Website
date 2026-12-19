import { Quaternion, Vector3 } from '../models/three-gltf.js';
const x=new Vector3(1,0,0), z=new Vector3(0,0,1);

// The sling rests outside the left hip. Keep the hand just behind it,
// with the original arm lengths and wrist bend.
export function settleArm(body) {
  const arm=body.getObjectByName('LeftArm');
  const parent=arm.parent.getWorldQuaternion(new Quaternion());
  const turn=new Quaternion().setFromAxisAngle(z,2.1*Math.PI/180)
    .multiply(new Quaternion().setFromAxisAngle(x,10.6*Math.PI/180));
  arm.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent));
  body.updateMatrixWorld(true);
}
