import { AnimationMixer, DirectionalLight, HemisphereLight, PerspectiveCamera, PCFSoftShadowMap,
  Scene, Texture, Vector3, WebGLRenderer, GLTFLoader, DataTexture, EquirectangularReflectionMapping,
  SRGBColorSpace, RepeatWrapping } from '../models/three-gltf.js';
import { MeshoptDecoder } from '../models/meshopt.js';
import { settleArm } from './pose.js';

const radians = Math.PI / 180;
const bodyURL = new URL('../models/proportions/color/pants.glb',import.meta.url);
export const cm = ([x,y,z]) => new Vector3(x/100,y/100,z/100);

function studioMap() {
  // The two windows and a narrow overhead strip give the glass and
  // polished parts distinct reflections as the camera rounds the shoulder.
  const w=256, h=128, data=new Uint8Array(w*h*4);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const u=x/w, v=y/h;
    let a=36+v*66;
    if ((Math.abs(u-.3)<.064 || Math.abs(u-.83)<.098) && Math.abs(v-.61)<.185) a=244;
    if ((Math.abs(u-.05)<.026 && v>.32 && v<.74) || (v>.76 && v<.82)) a=255;
    data.set([a*.96,a*.98,a,255],4*(x+y*w));
  }
  const env=new DataTexture(data,w,h);
  env.mapping=EquirectangularReflectionMapping;
  env.colorSpace=SRGBColorSpace;
  env.needsUpdate=true;
  return env;
}

function loaderFor(renderer) {
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  // All textures are embedded. Decode directly under the preview's img-src policy.
  loader.register(parser=>({
    name:'Packed wardrobe textures',
    loadTexture(index) {
      const image = parser.json.images[parser.json.textures[index].source];
      if(image.bufferView==null) return null;
      return parser.getDependency('bufferView',image.bufferView).then(async bytes=>{
        const bitmap=await createImageBitmap(new Blob([bytes],{type:image.mimeType}), {
          premultiplyAlpha:'none',colorSpaceConversion:'none'
        });
        const texture=new Texture(bitmap);
        texture.flipY=false;
        const sampler=parser.json.samplers?.[parser.json.textures[index].sampler];
        // glTF omits the default REPEAT value. Preserve the edge clamping
        // of the original portrait atlas and tile the accessory fabrics.
        const kit=parser.json.nodes.some(node=>node.extras?.mount);
        if((sampler?.wrapS ?? (kit?10497:33071))===10497)texture.wrapS=RepeatWrapping;
        if((sampler?.wrapT ?? (kit?10497:33071))===10497)texture.wrapT=RepeatWrapping;
        texture.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
        texture.needsUpdate=true;
        return texture;
      });
    }
  }));
  return loader;
}

function shadows(mesh) {
  if (!mesh.isMesh) return;
  const wisps=mesh.material.name==='Feathered strands';
  mesh.castShadow=!wisps;
  mesh.receiveShadow=true;
  if (wisps) {
    mesh.material.depthWrite=false;
    mesh.material.forceSinglePass=true;
  }
}

export async function studio(canvas, names, {animated=false,buffers}={}) {
  const context=canvas.getContext('webgl2',{antialias:true,alpha:true});
  if(!context) throw new Error('WebGL unavailable');
  const renderer=new WebGLRenderer({canvas,context,alpha:true,antialias:true});
  renderer.setClearColor(0,0);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=PCFSoftShadowMap;
  const loader=loaderFor(renderer);
  const scene=new Scene();
  const camera=new PerspectiveCamera(26,1,.035,8);
  const target=cm([0,88,0]);
  const items=new Map();
  const source=animated?new URL('relaxed.glb',import.meta.url):bodyURL;
  async function load(url) {
    // All nine GLBs are self-contained. The sheet may already have fetched
    // them during the intro. The inspector also works with an ordinary URL.
    const bytes=await buffers?.get(url.href);
    if(bytes)return loader.parseAsync(bytes,'');
    return loader.loadAsync(url.href);
  }
  const [figure,...parts]=await Promise.all([source,...names.map(name=>new URL(name.toLowerCase()+'.glb',import.meta.url))].map(load));
  // Independent files can each contain an anonymous "mesh_8". Bind each
  // shape track to its original mesh before parenting anything to the rig.
  for(const {animations,scene} of [figure,...parts]){
    for(const clip of animations)for(const track of clip.tracks){
      const dot=track.name.lastIndexOf('.');
      const node=scene.getObjectByName(track.name.slice(0,dot));
      if(node)track.name=node.uuid+track.name.slice(dot);
    }
  }
  const body=figure.scene;
  scene.add(body);
  body.updateMatrixWorld(true);
  for(const [i,part] of parts.entries()) {
    const name=names[i];
    const item=part.scene.getObjectByName(name);
    if (!item?.userData.mount) throw new Error('Missing mount for '+name);
    const mount=item.userData.mount;
    if (mount==='Backpack') items.get(mount).add(item);
    else {
      const anchor=animated && ({Backpack:'Seat', Camera:'SlingAnchor', Notebook:'NotebookAnchor'})[name];
      (anchor && body.getObjectByName(anchor) || body.getObjectByName(mount)).attach(item);
    }
    items.set(name,item);
  }
  body.traverse(shadows);
  body.updateMatrixWorld(true);
  if(!animated && items.has('Camera'))settleArm(body);
  // A selected item rises just far enough to clear its pocket. Retain each
  // attachment's exact packed transform for a clean return to the backpack.
  const packed=new Map([...items].map(([key,obj])=>[key,obj.position.clone()]));
  function lift(name,height) {
    const part=items.get(name);
    if(!part)return;
    part.position.copy(packed.get(name));
    part.position.y+=height/100;
  }

  const sky=new HemisphereLight(0xfff9f3,0xc9cedf,1.53);
  const key=new DirectionalLight(0xfff2e7,2.02);
  const fill=new DirectionalLight(0xe5efff,.74);
  const rim=new DirectionalLight(0xe6eeff,2.1);
  const edge=new DirectionalLight(0xffeddf,.93);
  key.castShadow=true;
  const shadow=key.shadow;
  shadow.mapSize.setScalar((globalThis.innerWidth||canvas.width)<=660 ? 1024:1536);
  Object.assign(shadow.camera,{top:1.06,bottom:-1.06,left:-1.06,right:1.06,near:3,far:10});
  shadow.bias=-.00032;
  shadow.normalBias=.0022;
  shadow.intensity=.44;
  key.target.position.y=.92;
  scene.add(sky,key,key.target,fill,rim,edge);
  scene.environment=studioMap();
  scene.environmentIntensity=.67;
  const up=new Vector3(0,1,0);

  function resize(width,height,pixelRatio=Math.min(devicePixelRatio||1,1.75)) {
    if(!width||!height) return;
    camera.aspect=width/height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width,height,false);
  }
  // The point of interest stays stationary while the camera moves along
  // a spherical arc. The span is the height in cm at that point.
  function aim({at,yaw=0,pitch=0,span=193,fov=26}) {
    target.copy(cm(at));
    const a=yaw*radians, p=pitch*radians;
    const radius=span/(200*Math.tan(fov*radians*.5));
    camera.fov=fov;
    camera.near=Math.max(.008,Math.min(.1,radius*.055));
    camera.far=radius+3;
    camera.position.set(Math.sin(a)*Math.cos(p),Math.sin(p),Math.cos(a)*Math.cos(p))
      .multiplyScalar(radius).add(target);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    key.position.set(-2.8,4.3,5.1).applyAxisAngle(up,a).add(key.target.position);
    fill.position.set(3.6,1.2,2.3).applyAxisAngle(up,a);
    rim.position.set(1.3,2.9,-3.5).applyAxisAngle(up,a);
    edge.position.set(-2.2,1,-2.5).applyAxisAngle(up,a);
  }
  function track(name,clipName) {
    const source=name?parts[names.indexOf(name)]:figure;
    const clip=source.animations.find(c=>c.name===clipName);
    if(!clip) throw new Error('Missing clip '+clipName);
    const mixer=new AnimationMixer(name?items.get(name):body);
    // A removable item can carry a matching take, e.g. the sling easing
    // over two hands in the pouch. Sample both with one clock and weight.
    const takes=[clip];
    if(!name)for(const part of parts){
      const companion=part.animations.find(a=>a.name===clipName);
      if(companion)takes.push(companion);
    }
    const actions=takes.map(take=>mixer.clipAction(take).play());
    for(const action of actions)action.paused=true;
    let prev,prevWeight;
    return (fraction,weight=1)=>{
      if(prev===fraction && prevWeight===weight) return;
      for(const action of actions){
        action.setEffectiveWeight(weight);
        action.time=name?Math.min(1,Math.max(0,fraction))*clip.duration:fraction%clip.duration;
      }
      mixer.update(0);
      prev=fraction; prevWeight=weight;
    };
  }
  return {scene,camera,renderer,body,items,aim,track,resize,lift,animations:figure.animations,
    draw:()=>renderer.render(scene,camera)};
}
