// Units are relative to the figure's height (just under eight units).
// Wrist targets are relative to the torso, foot targets to the pelvis.
export const standing = {
  position: [0,3.95,0],
  turn: [0,0,0],
  lean: [0,0,0],
  look: [0,0,0],
  feet: [[-.54,-3.566,.02,0,0],[.54,-3.566,.02,0,0]],
  hands: [[-1.01,-.2,.23,-.12,.99,-.04,.16,.28],[1.01,-.2,.23,-.12,-.99,.04,.16,.28]]
};

export const portrait = {
  ...standing,
  turn: [0,.21,0],
  lean: [.025,-.49,-.103],
  look: [.025,.34,.267],
  hands: [[-1.35,2.388,1.012,.04,.18,-2.89,0,1],[.76,.63,.723,-.45,-.21,-.56,.16,.28]]
};

export const listening = {
  ...standing,
  position: [0,3.88,0],
  turn: [0,.33,0],
  lean: [.03,.12,.097],
  look: [.15,-.41,.11],
  feet: [[-.65,-3.496,.1,0,0],[.98,-3.496,.43,0,0]],
  hands: [[-.75,2.71,.08,-.48,.17,-2.91,.15,.24],[.84,.51,.562,-.54,-.84,-.91,.12,.34]]
};

export const mix = (a, b, t) => a + (b-a)*t;
export const clamp = n => Math.min(1, Math.max(0, n));
export function smooth(n) {
  const t = clamp(n);
  return t*t*(3-2*t);
}

export function blend(a, b, t) {
  const interpolate = (from, to) => Array.isArray(from)
    ? from.map((v, i) => interpolate(v, to[i])) : mix(from, to, t);
  return Object.fromEntries(Object.keys(a).map(k => [k, interpolate(a[k],b[k])]));
}

function planted(height, stance = .56, offset = 0) {
  return [[-stance,.384-height,offset,0,0],[stance,.384-height,-offset,0,0]];
}

const airborne = {
  position: [0,4.2,0],
  turn: [0,.58,-.33], lean: [-.31,-.11,-.13], look: [.26,.29,.19],
  feet: [[-.7,-2.55,1.34,-.15,.14],[.73,-2.89,-.94,.56,-.21]],
  hands: [[-2.2,3.33,.16,.02,.04,-2.19,0,0],[2.49,2.85,.27,.1,0,2.13,0,0]]
};

const impact = {
  ...standing,
  turn: [0,.94,0], lean: [-.3,-.11,.06], look: [.12,.45,-.15],
  hands: [[-2.67,2.81,.08,0,0,-2.11,.03,.07],[2.45,2.71,.35,0,0,2.22,0,0]],
  feet: planted(3.95,.61)
};

function lowPose(height, bend, yaw, arms) {
  return {
    position: [0,height,0], turn: [0,yaw,0], lean: [bend,0,0],
    look: [.4-bend*.28,-.13,0], feet: planted(height,.68,.21), hands: arms
  };
}
const seated = {
  ...lowPose(.51,-.3,1.01,[[-1.32,-.13,-.21,.11,.36,-.82,.04,.08],[1.35,-.13,-.23,.12,-.11,.92,.03,.08]]),
  feet: [[-.6,-.056,2.84,-.63,.07],[.62,-.068,2.42,-.52,0]]
};
const squat = lowPose(1.65, .77, .98, [[-1.23,.88,1.82,-.82,.13,-.1,.18,.2],[1.12,.64,1.87,-.72,.24,.02,.2,.29]]);
const brushIn = {
  ...standing, turn:[0,-.12,0], lean:[.01,.03,.055],look:[.39,-.68,.17],
  hands:[[-1.24,-.18,.014,0,.93,-.07,.26,.38],[-.36,2.38,.64,.17,.33,-.87,.13,.25]]
};
const brushOut = {
  ...standing, turn:[0,-.26,0], lean:[.06,-.09,.035],look:[.32,-.51,.21],
  hands:[[-1.4,-.06,.15,0,.74,-.09,.11,.2],[-.95,1.95,.48,.15,.24,-1.31,.1,.12]]
};
const ready = { ...standing, turn:[0,.23,0], look:[.03,.61,.01] };
const sampled = [
  [0,portrait], [.21,{ ...portrait, lean:[-.08,-.44,-.17], look:[-.22,.19,.29] }],
  [.64,airborne], [.87,{...airborne, turn:[0,1.17,.22],look:[.38,.03,-.11]}],
  [1.03,impact], [1.16,seated], [1.27,{...seated,lean:[-.47,0,-.05],look:[-.19,.04,.08]}],
  [1.47,seated], [1.74,squat], [1.99,{...standing,turn:[0,.21,0],lean:[-.15,0,.065]}],
  [2.1,standing], [2.27,brushIn], [2.42,brushOut], [2.57,brushIn],
  [2.72,brushOut], [2.94,ready]
];
export const walkStart = sampled.at(-1)[0];

// The feet have separate swing and support phases. A planted shoe travels
// backwards relative to the hips at the speed the figure crosses the screen.
function walk(t, distance, steps) {
  const phase = t * steps;
  const stride = distance / steps;
  const atContact = Math.sqrt(3.47**2 - Math.min(2.5,stride)**2)+.516;
  const height = mix(Math.min(3.73,atContact),3.92,Math.sin(phase * Math.PI)**2);
  const feet = [-1,1].map((side,i) => {
    const start = Math.floor((phase-i)/2)*2+i;
    const progress = clamp(phase - start);
    const lift = Math.sin(progress * Math.PI);
    const from = Math.max(0,start-1), to = Math.min(steps,start+1);
    const z = (mix(from,to,smooth(progress))-phase)*stride;
    return [side*.42, .384-height + .52*lift, z, lift*.41*Math.cos(progress*Math.PI),0];
  });
  const swing = -Math.cos(phase*Math.PI);
  const stridePose = {
    position: [0,height,0], turn:[0,1.44,0], lean: [.1,.1*swing,.05*swing],
    look: [-.05,-.18,-.03*swing], feet,
    hands: [-1,1].map(side=>[1.09*side,.024,.98*side*swing,-.1+.39*side*swing,-side*1.18,0,.23,.32])
  };
  return blend(ready, stridePose, smooth(Math.min(t,1-t)*steps*1.7));
}

// The arrow is independent DOM so it also works as an actual page-down
// control. Transform its grip back into the torso frame for the arm solver.
export const gripX = 2.54;
export const arrowWidth = 2.18;
const yaw = 1.28;
function reach(height, lean, grip, curl) {
  const x = .82;
  const z = (gripX - Math.cos(yaw)*x) / Math.sin(yaw);
  const y = grip - height;
  const wrist = [x, Math.cos(lean)*y + Math.sin(lean)*z, -Math.sin(lean)*y + Math.cos(lean)*z,
    -lean+.08,-.4,0,curl,.88];
  const result = lowPose(height,lean,yaw,[[-1.51,.09,-.44,-.21,.63,-.58,.13,.25],wrist]);
  result.look = [.52-lean*.39,.08,.05];
  return result;
}
// time, hip height, lean, wrist height, grip, top of the arrow, rotation
const pull = [
  [.03,3.95,.15,3.97,.36,-1.1,-.16],
  [.29,2.76,.88,2.28,.03,-1.1,-.16],
  [.53,1.26,1.54,-.43,.12,-1.1,-.16],
  [.68,1.31,1.51,-.29,.82,-.58,-.16],
  [1.09,3.42,.58,3.83,.83,3.55,.16],
  [1.31,2.97,.78,2.55,.68,2.26,0],
  [1.42,3.06,.74,2.78,.05,2.35,0],
  [1.64,3.49,.49,3.51,0,2.31,0],
  [1.83,2.76,1.03,2.22,0,1.91,.04],
  [1.97,3.15,.72,3.28,.06,2.42,-.035],
  [2.18,3.43,.27,3.34,.16,2.31,0]
];
export function action(time, distance, steps, walkDuration) {
  if (time <= walkStart) {
    for (let i=1;i<sampled.length;i++) {
      const [a, from] = sampled[i-1], [b,to] = sampled[i];
      if (time <= b) return { pose:blend(from,to,smooth((time-a)/(b-a))), travel:0 };
    }
  }
  if (time < walkStart + walkDuration) {
    const t = (time - walkStart) / walkDuration;
    return { pose: walk(t,distance,steps), travel:t };
  }
  const t = time - walkStart - walkDuration;
  const i = Math.max(1,pull.findLastIndex(row => row[0] <= t)+1);
  const a = pull[i-1], b = pull[i] ?? a;
  const values = a.map((value,j) => mix(value,b[j],smooth((t-a[0])/(b[0]-a[0] || 1))));
  const [,hip,lean,grip,curl,top,angle] = values;
  return { pose:blend(ready,reach(hip,lean,grip,curl),smooth(t/.36)),travel:1,top,angle };
}
