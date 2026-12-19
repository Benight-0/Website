import {
  DoubleSide, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial,
  Vector2, WebGLRenderTarget
} from '../models/three-gltf.js';

// A hidden-line drawing of the detached prop. Sample view normals, depth,
// material boundaries and the original inscriptions, never triangle edges.
const recordVertex=`
  varying vec3 facing;
  varying vec2 coords;
  varying float depth;
  uniform float distanceToCentre, span;
  void main(){
    vec4 pt=modelViewMatrix*vec4(position,1.);
    facing=normalMatrix*normal;
    coords=uv;
    depth=.5+(-pt.z-distanceToCentre)*.5/span;
    gl_Position=projectionMatrix*pt;
  }`;
const recordFragment=`
  varying vec3 facing;
  varying vec2 coords;
  varying float depth;
  uniform float index, printed, fine;
  uniform sampler2D art;
  uniform mat3 artMatrix;
  layout(location=1) out highp vec4 part;
  void main(){
    vec3 n=normalize(facing)*(gl_FrontFacing?1.:-1.);
    gl_FragColor=vec4(n*.5+.5,1.);
    float z=clamp(depth,.0,.99999)*255.;
    float mark=0.;
    if(printed>0.){
      vec3 pigment=texture2D(art,(artMatrix*vec3(coords,1.)).xy).rgb;
      mark=sqrt(dot(pigment,vec3(.26,.61,.13)));
    }
    part=vec4(floor(z)/255.,fract(z),index,.48*mark+.52*fine);
  }`;

const printVertex=`
  varying vec2 spot;
  void main(){spot=uv;gl_Position=vec4(position.xy,0.,1.);}
`;
const printFragment=`
  varying vec2 spot;
  uniform sampler2D form,parts;
  uniform vec2 stroke;
  uniform float reveal,scale,small;
  float hash(vec2 p){
    vec3 v=fract(p.xyx*vec3(.1031,.103,.0973));
    v+=dot(v,v.yzx+33.33);
    return fract((v.x+v.y)*v.z);
  }
  vec3 edge(vec4 normal,vec4 features,vec2 d){
    vec4 neighbour=texture2D(form,spot+d);
    vec4 other=texture2D(parts,spot+d);
    float outline=abs(normal.a-neighbour.a);
    float fold=length(normal.rgb-neighbour.rgb);
    float z=abs(dot(features.xy-other.xy,vec2(1.,1./255.)));
    float seam=abs(features.z-other.z);
    float rim=max(smoothstep(.052,.31,fold),smoothstep(.006,.033,z));
    float line=max(smoothstep(.006,.048,seam),smoothstep(.018,.14,abs(features.w-other.w)));
    return vec3(outline,rim,line);
  }
  float hatch(float v){
    float dist=abs(fract(v)-.5);
    return 1.-smoothstep(.025,.17,dist);
  }
  void main(){
    vec4 formHere=texture2D(form,spot);
    vec4 part=texture2D(parts,spot);
    vec2 a=vec2(stroke.x,0.),b=vec2(0.,stroke.y);
    vec3 e=max(max(edge(formHere,part,a),edge(formHere,part,-a)),
               max(edge(formHere,part,b),edge(formHere,part,-b)));
    float edgeOfPaper=e.x;
    if(max(edgeOfPaper,formHere.a)<.002)discard;
    vec3 n=2.*formHere.rgb-1.;
    float light=dot(n,vec3(-.46,.62,.59));
    float curve=pow(1.-clamp(n.z,0.,1.),3.);
    vec2 p=gl_FragCoord.xy/scale;
    float tooth=hash(floor(gl_FragCoord.xy))-.5;
    float strokes=hatch((p.x-p.y*.71)*.227+tooth*.023);
    float crosscut=hatch((p.y+p.x*.53)*.166);
    float tone=smoothstep(-.52,.81,light);
    float shading=(1.-smoothstep(-.72,.53,light))*(.37*strokes+.15*crosscut);
    float etch=max(e.y*.86,e.z*.89);
    etch=max(etch,curve*.42);
    etch=max(etch,shading);
    etch*=mix(1.,.57,step(.51,part.w));
    float paper=.042+.112*tone+.046*part.w;
    float pigment=mix(paper,1.,etch);
    pigment=mix(pigment,1.,edgeOfPaper);
    pigment+=tooth*.037;
    vec3 tint=mix(vec3(.059,.17,.354),vec3(.35,.645,.853),smoothstep(.0,.5,pigment));
    vec3 ink=mix(tint,vec3(.974,.992,1.),smoothstep(.27,.91,pigment));
    float alpha=max(formHere.a*(.91+.09*etch),edgeOfPaper);
    if(small>.5){
      // The small transparent plates sit directly on the printed grid.
      alpha=max(edgeOfPaper,formHere.a*(.11+.15*tone+etch*1.09));
      ink=mix(vec3(.48,.77,.98),vec3(1.),smoothstep(.12,.74,pigment));
    }
    if(reveal<1.){
      float head=spot.y+.06*(.5-spot.x)+tooth*.025+reveal*1.18-1.09;
      alpha*=smoothstep(-.056,.028,head);
      ink+=vec3(.45,.36,.19)*(1.-smoothstep(.0,.064,abs(head)));
    }
    gl_FragColor=vec4(ink,alpha);
  }`;

export function drafter({scene,camera,renderer},exhibit){
  const target=new WebGLRenderTarget(1,1,{count:2,samples:2});
  const sheets=new Map(), originals=new Map();
  const uniform={form:{value:target.texture},parts:{value:target.textures[1]},
    stroke:{value:new Vector2()},scale:{value:1},reveal:{value:1},small:{value:0}};
  const projector=new OrthographicCamera(-1,1,1,-1,0,1);
  const page=new Scene();
  const overlay=new ShaderMaterial({uniforms:uniform,vertexShader:printVertex,fragmentShader:printFragment,
    transparent:true,depthTest:false,depthWrite:false,toneMapped:false});
  const plane=new Mesh(new PlaneGeometry(2,2),overlay);
  plane.frustumCulled=false;
  page.add(plane);
  const span={value:1},distanceToCentre={value:1};
  const record={side:DoubleSide,toneMapped:false,vertexShader:recordVertex,fragmentShader:recordFragment};
  // The stand is empty during setup. Use its real lights and targets for
  // a one-pixel trial print, before the first accessory starts to move.
  // Some drivers finish linking only when the program is actually drawn.
  async function compile(){
    const proxy=new Mesh(plane.geometry,new ShaderMaterial(record));
    proxy.frustumCulled=false;
    const print=renderer.compileAsync(page,projector);
    const visible=exhibit.wearer.visible;
    const shadows=renderer.shadowMap.enabled;
    try{
      exhibit.wearer.visible=false;
      renderer.shadowMap.enabled=false;
      renderer.setRenderTarget(target);
      await Promise.all([print,renderer.compileAsync(proxy,camera,scene)]);
      scene.add(proxy);
      renderer.render(scene,camera);
      renderer.setRenderTarget(null);
      renderer.setScissor(0,0,1,1);
      renderer.setScissorTest(true);
      renderer.render(page,projector);
    }finally{
      scene.remove(proxy);
      exhibit.wearer.visible=visible;
      renderer.setRenderTarget(null);
      renderer.setScissorTest(false);
      renderer.shadowMap.enabled=shadows;
    }
  }
  function material(source){
    source=source.userData.print||source;
    if(!sheets.has(source)){
      const map=source.map;
      map?.updateMatrix();
      const printed=map&&!/nylon|twill|rubber|Velour|Kraft|ply|Headband|Grip|pebble|stain/i.test(source.name);
      const index=((sheets.size+1)*67%251)/255;
      sheets.set(source,new ShaderMaterial({
        uniforms:{span,distanceToCentre,index:{value:index},printed:{value:printed?1:0},
          fine:{value:Number(/Fine knurl|Pale ruling|Wire binding|Lockstitch/.test(source.name))},
          art:{value:map},artMatrix:{value:map?.matrix||[1,0,0,0,1,0,0,0,1]}},
        ...record
      }));
    }
    return sheets.get(source);
  }
  function replace(node){
    if(!node.isMesh)return;
    originals.set(node,node.material);
    node.material=Array.isArray(node.material)?node.material.map(material):material(node.material);
  }
  const size=new Vector2();
  function draw(height,progress=1,small=false){
    renderer.getDrawingBufferSize(size);
    target.setSize(size.x,size.y);
    const ratio=renderer.getPixelRatio();
    const line=small?1.31:Math.max(.83,.69*ratio);
    uniform.stroke.value.set(line/size.x,line/size.y);
    uniform.scale.value=small?1.85:ratio;
    uniform.reveal.value=progress;
    uniform.small.value=Number(small);
    span.value=height/100;
    distanceToCentre.value=span.value/(2*Math.tan(camera.fov*Math.PI/360));
    const visible=exhibit.wearer.visible, shadows=renderer.shadowMap.enabled;
    const clear=renderer.autoClear;
    try{
      exhibit.wearer.visible=false;
      renderer.shadowMap.enabled=false;
      exhibit.stand.traverse(replace);
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      renderer.setRenderTarget(null);
      renderer.autoClear=progress===1;
      renderer.render(page,projector);
    }finally{
      renderer.autoClear=clear;
      renderer.shadowMap.enabled=shadows;
      exhibit.wearer.visible=visible;
      for(const [object,original]of originals)object.material=original;
      originals.clear();
      renderer.setRenderTarget(null);
    }
  }
  // Alpha in the first attachment is the actual visible silhouette, including
  // the ball and the far corners of a tilted cover. Sample a small touch pad.
  function hit(x,y,radius){
    const ratio=renderer.getPixelRatio();
    const px=Math.floor(x*ratio),py=target.height-1-Math.floor(y*ratio);
    const r=Math.ceil((radius+1)*ratio);
    const left=Math.max(0,px-r),bottom=Math.max(0,py-r);
    const width=Math.min(target.width,px+r+1)-left;
    const height=Math.min(target.height,py+r+1)-bottom;
    if(width<1||height<1)return false;
    const pixels=new Uint8Array(width*height*4);
    renderer.readRenderTargetPixels(target,left,bottom,width,height,pixels);
    for(let j=3;j<pixels.length;j+=4)if(pixels[j]>0)return true;
    return false;
  }
  return {compile,draw,hit};
}
