import { DataTexture, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter,
  Mesh, PlaneGeometry, Scene, ShaderMaterial, Vector2, WebGLRenderTarget } from '../models/three-gltf.js';

// Six small, repeatable paint loads. Model each as neighbouring clumps of
// bristles with different pickup, length and pressure. The channels carry
// coverage, pigment variation, and the height of the wet paint on the tip.
function tips(){
  const w=192,h=64,rows=6;
  const data=new Uint8Array(w*h*rows*4);
  let seed=48391;
  function random(){
    seed=seed*16807%2147483647;
    return seed/2147483647;
  }
  const channel=f=>Math.round(255*Math.max(0,Math.min(1,f)));
  for(let i=0;i<rows;i++){
    let start,end,load,high,width=0;
    for(let j=0;j<h;j++){
      const y=2*(j+.5)/h-1;
      if(--width<=0){
        width=1+Math.floor(random()*5);
        start=random()*.105;
        end=random()*.26;
        load=random();
        high=random();
      }
      const contact=Math.sqrt(Math.max(0,1-1.17*y*y));
      const foot=(i%3===0?.12:i%3===1?.315:.22)*(1-contact);
      const from=.018+foot+start*(.28+Math.abs(y))+random()*.022;
      const to=.99-foot*.68-end*(.29+Math.abs(y))-random()*.043;
      const rich=.84+load*.245+random()*.16;
      const ridge=high*.66+random()*.34;
      for(let k=0;k<w;k++){
        const x=(k+.5)/w;
        const t=(x-from)/(to-from);
        const f=Math.max(0,Math.min(1,12*t,7*(1-t),contact*2.9));
        const drop=i%2===0?.22:.53;
        const body=f*(rich-.12*random()-Math.max(t-.26,0)*drop*(1.45-load));
        const a=4*((i*h+j)*w+k);
        data[a]=channel(body);
        data[a+1]=channel(.7*load+.3*ridge+.07*random()-.035);
        data[a+2]=channel(f*(.23+.64*ridge+.08*random())*(1-.38*t));
        data[a+3]=255;
      }
    }
  }
  const texture=new DataTexture(data,w,h*rows);
  texture.generateMipmaps=true;
  texture.minFilter=LinearMipmapLinearFilter;
  texture.magFilter=LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

const grid=`
  uniform sampler2D photo;
  uniform vec2 pixel;
  uniform float stride,layer,bold,painterly;
  vec3 sourceColour(vec4 c){
    vec3 rgb=max(vec3(0.),c.rgb/max(.02,c.a));
    return painterly>.5?rgb:sqrt(rgb);
  }
  vec3 roll(vec2 p){
    vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.xxy+q.yzz)*q.zyx);
  }
  vec2 centre(vec2 cell,vec3 rnd,vec3 loadBias){
    return (cell+.5+(rnd.xy-.5)*.84+.19*loadBias.xy)*stride*pixel;
  }
`;

// Store two small records per dab, independent of the paint it eventually
// covers. A neighbouring brush never inherits the pigment of the last one.
const fieldShader=`
  ${grid}
  uniform sampler2D surface,priorInk,priorFlow;
  uniform float hold;
  layout(location=1) out highp vec4 flowOut;
  float tone(vec3 c){return dot(c,vec3(.26,.61,.13));}
  vec3 readColour(vec2 p){
    vec4 raw=textureLod(photo,p,0.);
    return sourceColour(raw);
  }
  void main(){
    vec2 cell=floor(gl_FragCoord.xy);
    vec3 rnd=roll(cell+layer*23.57);
    vec3 form=roll(cell.yx+21.44+layer*3.25);
    vec3 loadBias=roll(cell+layer*33.)-.5;
    vec2 p=centre(cell,rnd,loadBias);
    gl_FragColor=flowOut=vec4(0.);
    vec4 raw=textureLod(photo,p,0.);
    if(raw.a<.29||any(greaterThan(p,vec2(1.))))return;
    vec4 paint=textureLod(surface,p,0.)/max(raw.a,.08);
    vec3 lit=sourceColour(raw);
    vec2 spread=pixel*stride*.82;
    vec3 l=readColour(p-vec2(spread.x,0.));
    vec3 r=readColour(p+vec2(spread.x,0.));
    vec3 d=readColour(p-vec2(0.,spread.y));
    vec3 u=readColour(p+vec2(0.,spread.y));
    vec2 grad=vec2(tone(r-l),tone(u-d));
    float delta=max(length(grad),2.*abs(tone(lit-(l+r+d+u)*.25)));
    float detail=smoothstep(.021,.147,delta);
    if(layer>1.5&&detail<.035)return;

    // Follow the local form. In flat regions sweep the brush in loose arcs.
    vec2 field=mix(cell*.2,p/(pixel*136.),bold);
    float flow=1.19+.85*sin(field.x*1.05+field.y*.85)+.53*cos(1.55*field.y);
    if(bold>.5){
      // Larger brush follows the gradient across several nearby marks,
      // including the reflected light in dark hair and clothing.
      vec2 radius=spread*1.93;
      vec2 dx=vec2(radius.x,0.),dy=vec2(0.,radius.y);
      vec2 light=vec2(textureLod(surface,p+dx,0.).a-textureLod(surface,p-dx,0.).a,
                      textureLod(surface,p+dy,0.).a-textureLod(surface,p-dy,0.).a);
      grad=grad+.31*light;
    }
    vec2 dir=vec2(cos(flow),sin(flow));
    vec2 tangent=vec2(-grad.y,grad.x);
    if(dot(dir,tangent)<0.)tangent=-tangent;
    float follow=mix(detail,smoothstep(.017,.13,length(grad)),bold);
    dir=normalize(mix(dir,tangent/max(length(grad),.001),follow*.96));
    float angle=(form.z-.5)*(.98-detail*.58)+.24*loadBias.z;
    if(painterly>.5)angle*=.49;
    angle*=1.-.45*bold;
    dir=dir*cos(angle)+vec2(-dir.y,dir.x)*sin(angle);
    if(form.x<.5)dir=-dir;

    // Each loaded brush has its own constant warmth and shade.
    vec3 base=mix(lit,paint.rgb,.42);
    float y=tone(base);
    vec3 wash=mix(vec3(.019,.031,.084),vec3(.091,.035,-.005),smoothstep(.12,.70,y));
    vec3 colour=mix(vec3(y),base,1.23)+wash;
    float shade=(rnd.z-.5)*.119+.028*loadBias.z;
    vec3 warmth=vec3(.048,.008,-.055)*(form.y-.5);
    vec3 ink=colour+(shade+warmth)*(1.-.51*detail)+.107*(paint.a-.68);
    if(bold>.5){
      float v=clamp(paint.a+.32*(tone(lit)-tone(paint.rgb)),0.,1.);
      vec3 shadow=colour*vec3(.655,.644,.82)+vec3(.059,.014,.064);
      vec3 sun=colour*vec3(1.06,.994,.92)+vec3(.006,.025,.027);
      vec3 plane=mix(shadow,sun,.48*smoothstep(.52,.595,v)+.52*smoothstep(.433,.82,v));
      vec3 cool=vec3(-.026,.021,.04)*(1.-smoothstep(.072,.28,y));
      ink=plane+cool+(.88*shade+1.28*warmth)*(1.-.50*detail);
    }

    if(painterly>.5){
      // Broken colour. The ground already contains light and shade. Glaze
      // neighbouring strokes in ochre, blue-green, lavender and red earth.
      vec3 hue=form.z<.25?vec3(.072,.041,-.061):
               form.z<.5?vec3(-.052,.026,.054):
               form.z<.75?vec3(.020,-.026,.078):vec3(.067,-.023,-.022);
      float value=tone(lit);
      float t=value*11.;
      float block=(floor(t)+smoothstep(.22,.78,fract(t)))/11.;
      float pressure=layer<.5?.75:layer<1.5?.63:1.;
      pressure+=.16*(1.-smoothstep(.18,.39,y));
      pressure+=.30*smoothstep(.35,.40,abs(loadBias.y));
      ink=lit+.54*(block-value)+(.62*shade+.71*hue)*pressure;
    }

    // When a different surface crosses this centre, pick up fresh paint.
    // Ease small shifts in shade, angle and pressure at that cell only.
    // Coverage and edge rejection always come from the current exposure.
    if(hold>0.){
      ivec2 index=ivec2(cell);
      vec4 last=texelFetch(priorInk,index,0);
      vec4 old=texelFetch(priorFlow,index,0);
      float change=max(abs(tone(lit)-last.a),length(ink-last.rgb)*.5);
      float keep=hold*old.a*(1.-smoothstep(.052,.175,change));
      vec2 heading=old.xy*2.-1.;
      if(dot(dir,heading)<0.)heading=-heading;
      // Keep the weighted vector until stamping. Re-normalising the stored
      // 8-bit direction every frame can turn even a stationary brush.
      dir=mix(dir,heading,keep);
      ink=mix(ink,last.rgb,keep);
      detail=mix(detail,old.b,keep);
    }
    gl_FragColor=vec4(ink,tone(lit));
    flowOut=vec4(.5*dir+.5,detail,1.);
  }`;

const vertexShader=`
  ${grid}
  uniform sampler2D paintMap,flowMap;
  uniform vec2 cells;
  varying vec3 ink,pickup;
  varying vec2 home;
  varying vec4 shape;
  varying vec2 tip;
  void main(){
    float id=float(gl_InstanceID);
    vec2 cell=vec2(mod(id,cells.x),floor(id/cells.x));
    vec4 flow=texelFetch(flowMap,ivec2(cell),0);
    gl_Position=vec4(-2.,-2.,0.,1.);
    if(flow.a<.5)return;
    vec3 rnd=roll(cell+layer*23.57);
    vec3 form=roll(cell.yx+21.44+layer*3.25);
    vec3 loadBias=roll(cell+layer*33.)-.5;
    vec2 p=centre(cell,rnd,loadBias);
    vec4 raw=textureLod(photo,p,0.);
    home=p;
    pickup=sourceColour(raw);
    ink=texelFetch(paintMap,ivec2(cell),0).rgb;
    vec2 dir=normalize(flow.xy*2.-1.);
    float detail=flow.b;
    float lengthwise=(2.12+.88*form.x)*(1.-detail*.33);
    float across=(.83+.53*form.y)*(1.-detail*.4);
    if(bold>.5){
      lengthwise=(2.06+1.34*form.x)*(1.-detail*.41);
      across=(.78+.315*form.y)*(1.-detail*.49);
    }
    if(painterly>.5){
      lengthwise=(2.86+form.x*1.48)*(1.-detail*.26);
      across=(.75+.44*form.y)*(1.-detail*.36);
      if(layer>1.5)across*=.92;
    }
    vec2 offset=dir*position.x*lengthwise+vec2(-dir.y,dir.x)*position.y*across;
    gl_Position=vec4((p+offset*pixel*stride)*2.-1.,0.,1.);
    tip=position.xy;
    float alpha=layer<.5?.91:layer<1.5?.81:detail*.97;
    if(bold>.5)alpha=layer<1.5?.98:.95*pow(detail,1.5);
    if(painterly>.5)alpha=layer<.5?.60:layer<1.5?.43+.16*detail:.69*detail;
    shape=vec4(floor(rnd.z*6.),form.z-.5,alpha,rnd.x-.5);
  }`;

const fragmentShader=`
  uniform sampler2D bristles,photo;
  uniform float layer,bold,spill,painterly;
  varying vec3 ink,pickup;
  varying vec2 home;
  varying vec4 shape;
  varying vec2 tip;
  void main(){
    vec2 q=tip;
    q.y+=shape.y*(q.x*q.x-.36)*.8;
    if(painterly>.5){
      q.y+=(.5+shape.w*1.45)*(q.x*q.x-.34);
      q.x+=q.y*shape.y*.32;
    }
    q.y*=1.10+q.x*shape.w*.19;
    vec3 dab=texture2D(bristles,vec2(.5+.5*q.x,(shape.x+.5+.5*clamp(q.y,-.98,.98))/6.)).rgb;
    float alpha=dab.r*shape.z*(1.-smoothstep(.88,1.,abs(q.y)));
    if(alpha<.008)discard;
    if(bold>.5)alpha=smoothstep(.03,.82,dab.r)*shape.z*(1.-smoothstep(.88,1.,abs(q.y)));
    if(painterly>.5)alpha=shape.z*smoothstep(.24,.69,dab.r)*smoothstep(.0,.24,1.-abs(q.y));
    // Feather the clear paper at the end of each individual stroke. The
    // direction back to the centre of that stroke determines where the
    // loaded tip lifts. Preserve strong colour changes inside the subject.
    vec2 at=gl_FragCoord.xy/vec2(textureSize(photo,0));
    vec4 paper=textureLod(photo,at,0.);
    vec3 local=max(vec3(0.),paper.rgb/max(paper.a,.02));
    if(painterly<.5)local=sqrt(local);
    float same=1.-smoothstep(.115,.334,length(local-pickup));
    if(painterly>.5)same=1.-smoothstep(.024,.186,length(local-pickup));
    float reach=spill*(.86+.26*shape.w);
    if(painterly>.5)reach*=layer<.5?.50:.72;
    float wet=textureLod(photo,mix(at,home,reach),0.).a;
    float amount=layer<.5?.115+.56*smoothstep(.48,.96,reach):layer<1.5?.90:.84;
    float edge=wet*amount*smoothstep(0.,.38,spill);
    alpha*=mix(edge,.025+.975*same,smoothstep(.07,.91,paper.a));
    float tipLight=(dab.g-.5)*.103+(dab.b-.46)*.063-.021*q.y;
    if(bold>.5)tipLight=.51*tipLight+.037*max(0.,q.x)+.052*smoothstep(.58,.88,dab.b);
    vec3 colour=ink+tipLight*(layer>1.5?.52:1.);
    if(painterly>.5){
      // One loaded edge and one dry, cut end on each flat brush.
      float cut=smoothstep(.39,.69,dab.b+.14*q.x+.13*q.y);
      float glint=(.012+.104*step(.39,shape.w))*cut*step(.5,layer);
      float fleck=step(1.5,layer)*step(.318,shape.y)*smoothstep(.42,.64,dab.r);
      glint+=fleck*.112;
      colour=ink+.24*tipLight+glint*vec3(1.,.83,.54);
    }
    gl_FragColor=vec4(colour,alpha);
  }`;

export function brushScale(width,height){
  return Math.min(1.42,Math.max(.61,Math.min(height,1.55*width)/820));
}

// A 90 ms half-life at any playback rate. Start fresh after a long gap.
export function paintRetention(seconds){
  return seconds>0&&seconds<.18 ? 0.5**(seconds/.09) : 0;
}

// Stamp from a broad underpainting down to small marks where the face,
// folds or hardware need them. The normal studio and ID buffers stay intact.
export function brushes(renderer,camera,source){
  const canvases=new Map();
  const fields=new Scene();
  const scene=new Scene();
  const quad=new PlaneGeometry(2,2);
  const shared={photo:{value:null},surface:source.surface,pixel:source.pixel,painterly:{value:0},
    bold:{value:0},spill:{value:0},bristles:{value:tips()}};
  const input={priorInk:{value:null},priorFlow:{value:null},hold:{value:0},
    stride:{value:0},layer:{value:0},...shared};
  const plot=new Mesh(quad,new ShaderMaterial({
    uniforms:input,depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:fieldShader
  }));
  plot.frustumCulled=false;
  fields.add(plot);
  const coats=[0,1,2].map(layer=>{
    const uniforms={...shared,paintMap:{value:null},flowMap:{value:null},
      stride:{value:0},layer:{value:layer},cells:{value:new Vector2()}};
    const geometry=new InstancedBufferGeometry().copy(quad);
    const material=new ShaderMaterial({uniforms,vertexShader,fragmentShader,
      depthTest:false,depthWrite:false,transparent:true,toneMapped:false});
    const mesh=new Mesh(geometry,material);
    mesh.frustumCulled=false;
    mesh.renderOrder=layer;
    scene.add(mesh);
    return {geometry,uniforms,layer};
  });
  // One texel per stroke, per layer. Read the last set while writing the
  // next, so a close-up never needs a stack of full-resolution images.
  const field=()=>new WebGLRenderTarget(1,1,{count:2,depthBuffer:false});
  function draw(style,stroke,spill,exposure,delta){
    if(!canvases.has(style))canvases.set(style,{
      canvas:new WebGLRenderTarget(1,1,{depthBuffer:false}),
      buffers:coats.map(()=>[field(),field()])
    });
    const state=canvases.get(style);
    const {canvas,buffers}=state;
    // Moving a divider, highlighting an item or changing edge spill must
    // never advance the paint. A hidden style can miss entire exposures.
    const sameGrid=state.stroke===stroke;
    const reuse=sameGrid&&state.exposure===exposure;
    if(reuse&&state.spill===spill)return canvas.texture;
    const hold=sameGrid&&state.exposure===exposure-1?paintRetention(delta):0;
    const painterly=style==='painterly';
    const bold=style==='brush'||painterly;
    shared.photo.value=painterly?source.wash.value:source.photo.value;
    shared.painterly.value=Number(painterly);
    shared.bold.value=Number(bold);
    shared.spill.value=spill/100;
    const pitches=painterly?[29,13.4,3.56]:bold?[17,9.3,2.38]:[12,5.4,2.2];
    const {x:w,y:h}=renderer.getDrawingBufferSize(new Vector2());
    canvas.setSize(w,h);
    // Stroke width is measured in CSS pixels on the final sheet. It never
    // depends on lens distance, model bounds, DPR or the selected pose.
    const scale=brushScale(1/source.pixel.value.x,1/source.pixel.value.y);
    try{
      for(const {geometry,uniforms,layer} of coats){
        const size=stroke/100;
        const stride=Math.max(1.52,pitches[layer]*scale*(layer===2?Math.sqrt(size):size));
        const cells=uniforms.cells.value;
        cells.set(Math.ceil(1/(stride*source.pixel.value.x)),Math.ceil(1/(stride*source.pixel.value.y)));
        geometry.instanceCount=cells.x*cells.y;
        uniforms.stride.value=stride;
        if(!reuse){
          const [last,next]=buffers[layer];
          next.setSize(cells.x,cells.y);
          input.hold.value=hold;
          input.stride.value=stride;
          input.layer.value=layer;
          input.priorInk.value=hold?last.textures[0]:null;
          input.priorFlow.value=hold?last.textures[1]:null;
          renderer.setRenderTarget(next);
          renderer.render(fields,camera);
          buffers[layer].reverse();
        }
        const current=buffers[layer][0];
        uniforms.paintMap.value=current.textures[0];
        uniforms.flowMap.value=current.textures[1];
      }
      renderer.setRenderTarget(canvas);
      renderer.render(scene,camera);
    }finally{renderer.setRenderTarget(null);}
    state.stroke=stroke;
    state.spill=spill;
    state.exposure=exposure;
    return canvas.texture;
  }
  return {draw};
}
