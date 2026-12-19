import * as T from './three.js';
import { buildModel } from './model.js';

// Orthographic projection keeps the paper portrait, live figure and hand
// positions in the same units. No external models or texture requests.
export function makeStudio(canvas, quality = 0, model = buildModel()) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: !!quality });
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-5, 5, 5, -5, .1, 70);
  camera.position.z = 30;
  scene.add(model.root);
  const sky = new T.HemisphereLight(0xfff9f2, 0x98b2ef, 1.79);
  const sun = new T.DirectionalLight(0xfff2d9, 2.16);
  sun.position.set(-6, 12, 6);
  sun.target.position.set(0, 4, 0);
  const rim = new T.DirectionalLight(0xfff1c7, 2.56);
  rim.position.set(4, 3, -4);
  const fill = new T.DirectionalLight(0xc2dfff,.49);
  fill.position.set(6,4,5);
  scene.add(sky, sun, sun.target, rim, fill);
  if (quality) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048,2048);
    Object.assign(sun.shadow.camera, {left:-5,right:5,top:5,bottom:-5,near:1,far:30});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -.00018;
    sun.shadow.normalBias = .009;
  }
  function frame(width, height, worldHeight, x = 0, y = 4) {
    const w = Math.round(width), h = Math.round(height);
    if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false);
    const halfWidth = worldHeight * w / h / 2;
    camera.left = x - halfWidth;
    camera.right = x + halfWidth;
    camera.top = y + worldHeight / 2;
    camera.bottom = y - worldHeight / 2;
    camera.updateProjectionMatrix();
  }
  function render(pose) {
    model.pose(pose);
    renderer.render(scene, camera);
  }
  function dispose() {
    scene.traverse(child => {
      if (!child.isMesh) return;
      child.geometry.dispose();
      child.material.map?.dispose();
      child.material.dispose();
    });
    sun.shadow.dispose();
    renderer.dispose();
  }
  return { frame, render, dispose };
}
