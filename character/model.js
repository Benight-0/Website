import * as T from './three.js';

const vec = (...xyz) => new T.Vector3(...xyz);
const up = vec(0, 1, 0);
const tau = 2 * Math.PI;
const material = (color, roughness = .56, metalness = 0) =>
  new T.MeshStandardMaterial({ color, roughness, metalness });

// Seamless grain running along the turned pieces, with darker ring boundaries.
function maple() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const data = ctx.createImageData(512, 512);
  let seed = 187;
  const noise = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let y = 0; y < 512; y++) {
    const v = y / 512 * tau;
    for (let x = 0; x < 512; x++) {
      const u = x / 512 * tau;
      const w = u * 26 + 2 * Math.sin(u * 4 + .6 * Math.sin(v)) + Math.cos(v + u * 3)
        + .3 * Math.sin(16 * u - v) + .25 * Math.sin(2 * v + u * 4);
      const shade = 5 * Math.sin(w) - 12 * Math.pow((Math.sin(w * 2) + 1) / 2, 6)
        + 3 * Math.cos(w * 4) + 15 * (noise() - .5) + 4 * Math.sin(u * 3);
      const i = (y * 512 + x) * 4;
      data.data[i] = 235 + shade;
      data.data[i+1] = 180 + shade;
      data.data[i+2] = 119 + shade;
      data.data[i+3] = 255;
    }
  }
  ctx.putImageData(data, 0, 0);
  const map = new T.CanvasTexture(canvas);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.colorSpace = T.SRGBColorSpace;
  return new T.MeshStandardMaterial({ map, roughness: .5, bumpMap: map, bumpScale: .035 });
}

function group(parent, x = 0, y = 0, z = 0) {
  const node = new T.Group();
  parent.add(node);
  node.position.set(x, y, z);
  return node;
}

function mesh(parent, geometry, paint, x = 0, y = 0, z = 0) {
  const node = new T.Mesh(geometry, paint);
  node.castShadow = node.receiveShadow = true;
  node.position.set(x, y, z);
  parent.add(node);
  return node;
}

function oval(parent, paint, position, rx, ry = rx, rz = rx) {
  const node = mesh(parent, new T.SphereGeometry(1, 28, 20), paint, ...position);
  node.scale.set(rx, ry, rz);
  return node;
}

function block(parent, paint, position, size, radius) {
  return mesh(parent, new T.RoundedBoxGeometry(...size, 2, radius), paint, ...position);
}

function wire(parent, paint, points, radius) {
  const curve = new T.CatmullRomCurve3(points.map(p => vec(...p)));
  return mesh(parent, new T.TubeGeometry(curve, points.length * 4, radius, 8, false), paint);
}

function disc(parent, paint, position, radius, depth) {
  const node = mesh(parent, new T.CylinderGeometry(radius, radius, depth, 40), paint, ...position);
  node.rotation.x = Math.PI / 2;
  return node;
}

// Rings run from bottom to top. Independent width, depth and centre give the
// chest, chin, knit cap, and tapered limbs different silhouettes.
function turned(parent, paint, rings, ribs = 0) {
  const sides = ribs ? ribs * 5 : 48;
  const positions = [], uv = [], indices = [];
  rings.forEach(([y, width, depth = width, z = 0, x = 0], row) => {
    const v = (y - rings[0][0]) / (rings.at(-1)[0] - rings[0][0]);
    for (let col = 0; col <= sides; col++) {
      const u = col / sides * tau;
      const f = ribs ? 1 - .009 * (1 + Math.sin(u * ribs + v * .8)) : 1;
      positions.push(x + width * Math.sin(u) * f, y, z + depth * Math.cos(u) * f);
      uv.push(col / sides, v);
      if (!col || !row) continue;
      const d = row * (sides + 1) + col, a = d - sides - 2;
      indices.push(a, a + 1, d, a, d, d - 1);
    }
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // Average seam normals to keep the front of the wood continuous.
  const normal = geometry.getAttribute('normal');
  for (let row = 0; row < rings.length; row++) {
    const i = row * (sides + 1);
    const n = vec().fromBufferAttribute(normal, i).add(vec().fromBufferAttribute(normal, i + sides)).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
    normal.setXYZ(i + sides, n.x, n.y, n.z);
  }
  return mesh(parent, geometry, paint);
}

// Bake details belonging to the same moving part together for small GPUs.
function batch(parent) {
  const buckets = new Map();
  parent.updateWorldMatrix(true, true);
  const inverse = parent.matrixWorld.clone().invert();
  parent.traverse(item => {
    if (!item.isMesh) return;
    const bucket = buckets.get(item.material) ?? [];
    const flat = item.geometry.index ? item.geometry.toNonIndexed() : item.geometry;
    bucket.push(flat.applyMatrix4(inverse.clone().multiply(item.matrixWorld)));
    buckets.set(item.material, bucket);
  });
  parent.clear();
  for (const [paint, parts] of buckets) {
    mesh(parent, T.mergeGeometries(parts), paint);
    parts.forEach(part => part.dispose());
  }
}

function head(node, p) {
  turned(node, p.maple, [
    [.055, .02], [.07, .19, .21, .08], [.12, .29, .31, .08], [.24, .4, .41, .05],
    [.41, .485, .49, .025], [.65, .54, .545], [.85, .54, .55], [1.05, .48, .45],
    [1.2, .25], [1.25, .01]
  ]);
  const cap = group(node, 0, .93, -.01);
  cap.rotation.z = -.08;
  turned(cap, p.red, [
    [0, .54], [.12, .6], [.27, .56, .57, -.04], [.38, .5, .52, -.075, -.02],
    [.5, .39, .44, -.13, -.05], [.59, .285, .32, -.195, -.11],
    [.66, .14, .16, -.215, -.14], [.68, .035, .04, -.22, -.145], [.675, 0]
  ], 68);
  turned(cap, p.tomato, [
    [-.14, .52], [-.14, .602], [-.125, .643], [-.095, .665],
    [.09, .665], [.15, .657], [.17, .634], [.176, .59]
  ], 76);
  const patch = group(cap, .21, -.01, .628);
  patch.rotation.y = .32;
  block(patch, p.cream, [0,0,0], [.19,.155,.027], .012);
  wire(patch, p.ink, [[-.073,-.026,.02],[-.023,.026,.02],[.013,-.011,.02],[.034,.009,.02],[.069,-.026,.02]], .012);
  for (const s of [-1,1]) {
    const eye = group(node, s * .272, .605, .494);
    eye.rotation.y = s * .345;
    disc(eye, p.ink, [0,0,0], .248, .066);
    disc(eye, p.lens, [0,0,.033], .207, .016);
    wire(eye, p.glint, [[-.138,.073,.047],[-.095,.123,.047],[-.035,.149,.047]], .014);
    wire(node, p.ink, [[s*.472,.653,.4],[s*.55,.661,.211],[s*.548,.61,-.14]], .034);
  }
  wire(node, p.ink, [[-.081,.655,.577],[0,.674,.602],[.081,.655,.577]], .033);
  p.combine(node);
}

function chest(node, p) {
  turned(node, p.maple, [
    [.46,.36,.27], [.475,.51,.33],[.52,.56,.365],[.8,.6,.36],[1.12,.69,.415,.02],
    [1.52,.84,.46,.034],[1.72,.875,.474,.035],[1.94,.8,.421,.02],
    [2.08,.64,.35],[2.19,.39,.29],[2.2,.21,.21]
  ]);
  oval(node, p.joint, [0,2.28,0], .255,.29,.255);
  // Woven camera strap with a narrow stripe, curved over the shoulders.
  for (const s of [-1,1]) {
    const path = [[s*.36,2.09,-.21],[s*.395,2.18,.07],[s*.41,2.07,.339],
      [s*.445,1.76,.495],[s*.51,1.35,.532],[s*.52,1.23,.55]];
    wire(node, p.ink, path, .06);
    wire(node, p.brick, path.map(([x,y,z]) => [x,y+.012,z+.049]), .021);
  }
  const camera = group(node, .01, 1.04, .562);
  camera.name = 'photography';
  camera.rotation.z = -.085;
  block(camera, p.ink, [0,0,0], [1.05,.62,.34], .07);
  block(camera, p.silver, [0,.198,0], [1.055,.198,.364], .042);
  block(camera, p.silver, [0,-.258,0], [1.055,.092,.34], .024);
  block(camera, p.ink, [.31,.21,.186], [.27,.125,.02], .01);
  block(camera, p.lens, [.31,.21,.201], [.19,.075,.008], .003);
  block(camera, p.ink, [-.402,.315,0], [.163,.059,.202], .02);
  block(camera, p.red, [-.402,.354,0], [.107,.026,.122], .01);
  disc(camera, p.red, [-.379,.158,.188], .043,.028);
  disc(camera, p.ink, [0,-.014,.218], .247,.16);
  disc(camera, p.silver, [0,-.014,.314], .224,.051);
  disc(camera, p.ink, [0,-.014,.35], .197,.05);
  disc(camera, p.lens, [0,-.014,.373], .136,.014);
  oval(camera, p.glint, [-.049,.028,.383], .031,.024,.008);
  p.combine(node);
}

function hinge(node, paint, side, radius, y) {
  const pin = group(node, 0, y, 0);
  pin.rotation.y = side * Math.PI / 2;
  disc(pin, paint.edge, [0,0,radius * .94], .46 * radius, .02);
  disc(pin, paint.brass, [0,0,radius], .34 * radius, .02);
  block(pin, paint.edge, [0,0,radius+.011], [.47*radius,.019,.008], .003).rotation.z = .7;
}

function piece(node, p, side, length, start, end, swell) {
  oval(node, p.joint, [0,0,0], start);
  hinge(node, p, side, start, 0);
  const a = start * .63, b = length - end * .68;
  turned(node, p.maple, [
    [a, start * .55], [a, start * .96], [a + .046, start * 1.05],
    [a + (b-a) * .34, swell], [b - .14, end * 1.18], [b - .035, end * 1.12],
    [b, end * 1.04], [b, end * .54]
  ]);
  p.combine(node);
}

function hand(node, p, side) {
  oval(node, p.joint, [0,0,0], .125);
  block(node, p.maple, [0,-.153,0], [.315,.31,.172], .083);
  const thumb = oval(node,p.maple,[-side*.159,-.17,.06],.065,.119,.071);
  thumb.rotation.z = -side * .52;
  p.combine(node);
  return [.346,.383,.336,.276].map((length, i) => {
    const finger = group(node, (i - 1.5) * side * .078, -.276, .018);
    oval(finger, p.maple, [0,-length*.4,.007], .045, length*.57, .052);
    return finger;
  });
}

function shoe(node, p, side) {
  oval(node, p.joint, [0,0,0], .166);
  block(node,p.blue,[0,-.113,.107],[.453,.37,.721],.14);
  block(node,p.blue,[0,-.175,.33],[.465,.25,.5],.105);
  block(node,p.cream,[0,-.246,.517],[.469,.186,.264],.09);
  block(node,p.cream,[0,-.303,.182],[.508,.138,.972],.067);
  block(node,p.ink,[0,-.368,.182],[.49,.032,.941],.016);
  for (const z of [.214,.296,.378]) {
    wire(node,p.cream,[[-.129,.062-z*.31,z],[0,.128-z*.39,z],[.129,.062-z*.31,z]],.021);
  }
  wire(node,p.cream,[[side*.219,-.067,-.103],[side*.238,-.142,.039],[side*.236,-.114,.224]],.032);
  p.combine(node);
}

// Solve the two bone chain toward a wrist or ankle, constraining lengths.
// The pole keeps each knee pointing forward and elbows clear of the torso.
function bend(start, end, pole, upper, lower, a, b) {
  const axis = end.clone().sub(start);
  const distance = Math.min(a + b - .001, Math.max(Math.abs(a-b)+.001, axis.length()));
  axis.normalize();
  const along = (a*a - b*b + distance*distance) / (2*distance);
  const perp = pole.addScaledVector(axis, -axis.dot(pole)).normalize();
  const pivot = start.clone().addScaledVector(axis, along).addScaledVector(perp, Math.sqrt(Math.max(0, a*a-along*along)));
  end.copy(start).addScaledVector(axis, distance);
  upper.position.copy(start);
  upper.quaternion.setFromUnitVectors(up, pivot.clone().sub(start).normalize());
  lower.position.copy(pivot);
  lower.quaternion.setFromUnitVectors(up, end.clone().sub(pivot).normalize());
}

export function buildModel({separateParts = false} = {}) {
  const p = {
    // The drafting tool needs the contour of each separate turned part.
    combine: separateParts ? () => {} : batch,
    maple: maple(), joint: material(0xbd8050), edge: material(0x71391c),
    brass: material(0xcd9559,.32,.45), cream: material(0xfff9e8),
    ink: material(0x181a22,.36), lens: material(0x25334e,.18,.2),
    glint: material(0xabdeff,.26), red: material(0xe32d12,.84), tomato: material(0xff4218,.81),
    brick: material(0xff6333), blue: material(0x3546a8), silver: material(0xbdbfc4,.35,.3)
  };
  const root = new T.Group();
  const hips = group(root);
  const body = group(root);
  const face = group(body, 0, 2.32, 0);
  head(face, p);
  chest(group(body), p);
  turned(hips,p.maple,[[-.414,.13,.18],[-.35,.44,.32],[-.157,.616,.417],[.14,.639,.405],[.21,.613,.4],[.259,.534,.348],[.26,.27,.19]]);
  oval(hips,p.joint,[0,.348,0],.47,.29,.334);
  p.combine(hips);
  const limbs = [-1,1].map(side => {
    const thigh = group(root), shin = group(root), foot = group(root);
    const arm = group(body), forearm = group(body), palm = group(body);
    piece(thigh,p,side,1.76,.296,.228,.343);
    piece(shin,p,side,1.72,.228,.165,.27);
    shoe(foot,p,side);
    piece(arm,p,side,1.105,.282,.191,.242);
    piece(forearm,p,side,1.008,.191,.122,.22);
    const fingers = hand(palm,p,side);
    return { side, thigh, shin, foot, arm, forearm, palm, fingers };
  });

  function pose(frame) {
    root.position.set(...frame.position);
    root.rotation.set(...frame.turn, 'YXZ');
    body.rotation.set(...frame.lean, 'ZXY');
    face.rotation.set(...frame.look, 'YXZ');
    limbs.forEach(({side, thigh, shin, foot, arm, forearm, palm, fingers}, i) => {
      const leg = frame.feet[i], reach = frame.hands[i];
      const ankle = vec(...leg);
      bend(vec(side*.373,-.139,0),ankle,vec(.16*side,0,1),thigh,shin,1.76,1.72);
      foot.position.copy(ankle);
      foot.rotation.set(leg[3], side*.114, leg[4]);
      const wrist = vec(...reach);
      const across = Math.min(1,Math.max(0,(.8 - side*wrist.x)*1.65));
      bend(vec(side*.894,1.839,0),wrist,vec(side*.58,-1.46,-.46+across*2.2),arm,forearm,1.105,1.008);
      palm.position.copy(wrist);
      palm.rotation.set(reach[3],reach[4],reach[5],'ZXY');
      fingers.forEach((finger,j) => {
        const curl = j < 2 ? reach[6] : reach[7];
        finger.rotation.x = -.055 - curl * 2.5;
        finger.rotation.z = side * ((j-1.5)*.046 + (j===0 ? -.25 : .24) * Math.max(0,reach[7]-reach[6]));
      });
    });
  }
  return { root, pose, face, limbs };
}
