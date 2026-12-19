import {
  Color, DoubleSide, Mesh, MeshBasicMaterial, NearestFilter, NoBlending, OrthographicCamera,
  PlaneGeometry, Scene, ShaderMaterial, SRGBColorSpace, Vector2, WebGLRenderTarget
} from '../models/three-gltf.js';
import { names } from './catalog.js';
import { brushes } from './brushes.js';
import { faceAccents } from './painterly.js';
import { finishes, paintSurface } from './finishes.js';
import { lightPaper, paperLabels } from './paper.js';
import { defaultLook, lookIndex, paperIndex, defaults, isPaint } from './looks.js';

const vertexShader=`
  varying vec2 spot;
  void main(){
    spot=uv;
    gl_Position=vec4(position.xy,0.,1.);
  }`;
const fragmentShader=`
  ${finishes}
  uniform sampler2D labels,strokes,dabs,study,wash;
  uniform float first,second,focus,weight,split;
  uniform bool paperIds;
  uniform int style,reference,layoutMode;
  varying vec2 spot;
  void main(){
    // Reuse one exposure for the left and right panels, even mid-gesture.
    vec2 p=spot;
    bool left=layoutMode==1?spot.x<.5:layoutMode==2&&spot.x<split;
    int key=left?reference:style;
    if(layoutMode==1)p.x+=left?.25:-.25;
    vec4 raw=texture2D(photo,p);
    float alpha=raw.a;
    bool brushed=key==8||key==9||key==10;
    vec4 marks=vec4(0.);
    if(brushed)marks=key==10?texture2D(study,p):key==9?texture2D(strokes,p):texture2D(dabs,p);
    if(max(alpha,marks.a)<.003){gl_FragColor=vec4(0.);return;}
    vec4 paint=clamp(texture2D(surface,p)/max(alpha,.01),0.,1.);
    vec3 lit=displayInk(raw);
    vec3 rgb=finishColour(key,paint.rgb,lit,paint.a,p,p/(pixel*density),left?paperA:paperB);
    if(brushed){
      // Lay down a toned ground, then the accumulated premultiplied paint.
      // Never trim tips to the source alpha. Broken ends expose the actual
      // sheet underneath, including its paper texture and registration grid.
      vec3 ground=key==10?texture2D(wash,p).rgb/max(alpha,.003):mix(lit,cel(paint.rgb,lit,paint.a),.48);
      float tooth=hash21(floor(p/pixel*1.8))-.5;
      float cover=marks.a+alpha*(1.-marks.a);
      rgb=(marks.rgb+ground*alpha*(1.-marks.a))/max(cover,.003);
      if(key==10){
        // A light, broken weave is most visible on the middle values.
        vec2 fibre=mat2(.83,.56,-.56,.83)*(p/pixel)*1.93;
        float weave=sin(fibre.x+tooth*3.)*cos(fibre.y-tooth*2.);
        rgb+=.009*weave+.036*tooth;
      }else rgb+=tooth*.027;
      alpha=cover*(.976+tooth*.039);
    }
    if(weight>.001) {
      float id=paperIds?texture2D(portrait,p).b:texture2D(labels,p).r;
      float here=1.-step(paperIds?.002:.032,min(abs(id-first),abs(id-second)));
      rgb=mix(rgb,rgb*vec3(.65,.70,.81),weight*focus*(1.-here));
      vec3 sunlit=rgb*vec3(1.04,.89,.64)+vec3(.26,.17,.018);
      rgb=mix(rgb,sunlit,weight*here);
    }
    gl_FragColor=vec4(clamp(rgb,0.,1.)*alpha,alpha);
  }`;

export function inking({scene,camera,renderer,items},initialLook) {
  const painting={value:false},faceGlaze={value:null};
  function exposureTarget(w,h,count){
    const target=new WebGLRenderTarget(w,h,{samples:2,count,colorSpace:SRGBColorSpace});
    for(let i=1;i<count;i++)target.textures[i].colorSpace='';
    return target;
  }
  let colour=exposureTarget(2,2,2);
  const mask=new WebGLRenderTarget(2,2);
  // Nearest filtering avoids inventing ids between the objects.
  mask.texture.minFilter=mask.texture.magFilter=NearestFilter;
  const ids=new Map(names.map((name,i)=>[name,(i+1)*.1]));
  const labels=new Map(names.map((name,i)=>[name,paperLabels[i]/255]));
  const paints=[0,...ids.values()].map(v=>new MeshBasicMaterial({
    color:new Color().setRGB(v,0,0),side:DoubleSide,toneMapped:false,blending:NoBlending
  }));
  const roles=new Map([...items].map(([name,obj])=>[obj,names.indexOf(name)+1]));
  const layers=[];
  function map(obj,role) {
    const id=roles.get(obj)||role;
    if(obj.isMesh)layers.push([obj,obj.material,paints[id],id]);
    for(const node of obj.children)map(node,id);
  }
  map(scene,0);
  for(const material of new Set(layers.flatMap(([,m])=>m)))paintSurface(material,painting,faceGlaze);
  // The style comparison needs the complete studio exposure. On the live
  // sheet a paper finish can skip both the studio map and the ID redraw.
  const studio=scene.environment,prints=new Map();
  let paperIds=false;
  function usePaper(enabled){
    if(enabled===paperIds)return;
    paperIds=enabled;
    scene.environment=enabled?null:studio;
    for(const [obj,material,,id]of layers){
      const convert=m=>{
        if(!prints.has(m))prints.set(m,lightPaper(m,id));
        return prints.get(m);
      };
      obj.material=!enabled?material:Array.isArray(material)?material.map(convert):convert(material);
    }
  }
  usePaper(paperIndex(initialLook)>=0);
  const plane=new Scene();
  const ortho=new OrthographicCamera(-1,1,1,-1,0,1);
  const uniform={photo:{value:colour.texture},surface:{value:colour.textures[1]},
    strokes:{value:null},dabs:{value:null},study:{value:null},wash:{value:null},
    portrait:{value:null},paperA:{value:-1},paperB:{value:-1},
    labels:{value:mask.texture},paperIds:{value:false},pixel:{value:new Vector2()}};
  for(const key of ['first','second','weight','focus','density','style','reference','layoutMode','split'])uniform[key]={value:0};
  const paper=new ShaderMaterial({uniforms:uniform,vertexShader,fragmentShader,depthTest:false,depthWrite:false,
    transparent:true,blending:NoBlending,toneMapped:false});
  const page=new Mesh(new PlaneGeometry(2,2),paper);
  page.frustumCulled=false;
  plane.add(page);
  let stale=true,dirty=true,brush,exposure=0;
  function resize(w,h,model) {
    const size=renderer.getDrawingBufferSize(new Vector2());
    colour.setSize(size.x,size.y);
    mask.setSize(Math.max(1,Math.round(w)),Math.max(1,Math.round(h)));
    uniform.pixel.value.set(1/w,1/h);
    uniform.density.value=Math.min(1.36,Math.max(.69,model/820));
    stale=dirty=true;
  }
  function redrawMask() {
    if(!stale||paperIds)return;
    const shadows=renderer.shadowMap.enabled;
    renderer.shadowMap.enabled=false;
    try {
      for(const [obj,,plain]of layers)obj.material=plain;
      renderer.setRenderTarget(mask);
      renderer.render(scene,camera);
      stale=false;
    } finally {
      for(const [obj,material]of layers)obj.material=material;
      renderer.setRenderTarget(null);
      renderer.shadowMap.enabled=shadows;
    }
  }
  async function compile() {
    // Three selects a different output colour space for an offscreen target.
    // Compile for that target before the first frame and first ID lookup.
    const jobs=[renderer.compileAsync(plane,ortho)];
    const shadows=renderer.shadowMap.enabled;
    try{
      renderer.setRenderTarget(colour);
      jobs.push(renderer.compileAsync(scene,camera));
      if(!paperIds){
        renderer.shadowMap.enabled=false;
        renderer.setRenderTarget(mask);
        for(const [obj,,plain] of layers)obj.material=plain;
        jobs.push(renderer.compileAsync(scene,camera));
      }
    }finally{
      if(!paperIds)for(const [obj,material]of layers)obj.material=material;
      renderer.setRenderTarget(null);
      renderer.shadowMap.enabled=shadows;
    }
    await Promise.all(jobs);
  }
  function draw({changed,selected,focus=0,weight=0,pair,
                 style=defaultLook,reference='original',layout='solo',split=.5,delta=0,
                 stroke=defaults.stroke,spill=defaults.spill}) {
    const compare=layout!=='solo';
    // Cut paper and Painterly share a third output. Only their direct
    // comparison needs both the portrait mask and underpainting at once.
    const paint=style==='painterly'||(compare&&reference==='painterly');
    uniform.paperA.value=compare?paperIndex(reference):-1;
    uniform.paperB.value=paperIndex(style);
    usePaper(!!initialLook&&!compare&&uniform.paperB.value>=0);
    uniform.paperIds.value=paperIds;
    const needsMask=uniform.paperA.value>=0||uniform.paperB.value>=0;
    const count=2+Number(paint)+Number(needsMask);
    if(colour.textures.length<count){
      const previous=colour;
      colour=exposureTarget(previous.width,previous.height,count);
      previous.dispose();
      uniform.photo.value=colour.texture;
      uniform.surface.value=colour.textures[1];
      dirty=true;
    }
    if(paint!==painting.value)dirty=true;
    painting.value=paint;
    if(paint)faceGlaze.value??=faceAccents();
    uniform.wash.value=paint?colour.textures[2]:null;
    uniform.portrait.value=needsMask?colour.textures[paint?3:2]:null;
    if(changed||dirty) {
      renderer.setRenderTarget(colour);
      renderer.render(scene,camera);
      renderer.setRenderTarget(null);
      stale=true;
      if(dirty)delta=0;
      exposure++;
      dirty=false;
    }
    for(const finish of compare&&style!==reference?[style,reference]:[style]){
      if(!isPaint(finish))continue;
      brush??=brushes(renderer,ortho,uniform);
      const layer=finish==='brush'?'strokes':finish==='dabs'?'dabs':'study';
      uniform[layer].value=brush.draw(finish,stroke,spill,exposure,delta);
    }
    if(selected&&weight>0)redrawMask();
    const keys=paperIds?labels:ids;
    uniform.first.value=keys.get(selected)??-1;
    uniform.second.value=pair?keys.get('Ball'):-1;
    uniform.focus.value=focus;
    uniform.weight.value=selected?weight:0;
    uniform.style.value=lookIndex(style);
    uniform.reference.value=lookIndex(reference);
    uniform.layoutMode.value=layout==='pair'?1:layout==='split'?2:0;
    uniform.split.value=split;
    renderer.render(plane,ortho);
  }
  async function pick(x,y,r=1) {
    redrawMask();
    const target=paperIds?colour:mask;
    const w=target.width,h=target.height;
    const ratio=paperIds?renderer.getPixelRatio():1;
    const px=Math.round(x*ratio),py=h-1-Math.round(y*ratio);
    r=Math.ceil(r*ratio);
    const a=Math.max(0,px-r),b=Math.max(0,py-r);
    const cols=Math.min(w,px+r+1)-a,rows=Math.min(h,py+r+1)-b;
    if(cols<1||rows<1)return;
    const bytes=new Uint8Array(4*cols*rows);
    // A pointer can cross many pixels while the camera is moving. Queue
    // the read and let the renderer keep drawing during the GPU transfer.
    const packed=paperIds;
    await renderer.readRenderTargetPixelsAsync(target,a,b,cols,rows,bytes,undefined,packed?2:0);
    let closest=Infinity,name;
    for(let i=0;i<cols*rows;i++) {
      const object=names[packed?paperLabels.indexOf(bytes[4*i+2]):Math.round(bytes[4*i]/25.5)-1];
      if(!object)continue;
      const distance=(a+i%cols-px)**2+(b+Math.floor(i/cols)-py)**2;
      if(distance<closest){name=object;closest=distance;}
    }
    return name;
  }
  return {resize,compile,draw,pick};
}
