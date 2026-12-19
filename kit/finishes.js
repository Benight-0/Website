import { paintGroup, underpainting } from './painterly.js';
import { paperTones } from './looks.js';

const paperStock=paperTones.map(({colours})=>{
  const rgb=colours.map(hex=>hex.slice(1).match(/../g).map(n=>parseInt(n,16)).join(','));
  return 'mat3('+rgb.join(',')+')/255.';
});

// The second attachment travels with the colour buffer. Both views get the
// same deformed surface, base pigment and soft directional light in one draw.
// Use the smooth geometry normal, before the fabric's normal map and clearcoat.
export function paintSurface(material,painting,faceGlaze){
  const previous=material.onBeforeCompile;
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    shader.uniforms.painting=painting;
    shader.uniforms.faceGlaze=faceGlaze;
    shader.uniforms.paintGroup={value:paintGroup(material.name)};
    shader.fragmentShader=underpainting+`
      layout(location=1) out highp vec4 pigment;
      layout(location=3) out highp vec4 portrait;
    `+shader.fragmentShader
      .replace('#include <normal_fragment_begin>',`
        #include <normal_fragment_begin>
        vec3 paintNormal=normal;
      `)
      .replace('#include <opaque_fragment>',`
        #include <opaque_fragment>
        vec3 baseInk=sRGBTransferOETF(vec4(diffuseColor.rgb,1.)).rgb;
        float lightness=.5+.5*dot(paintNormal,vec3(-.467,.624,.626));
        // Only translucent strands need the second output's alpha for blending.
        pigment=vec4(baseInk,mix(diffuseColor.a,lightness,step(.999,diffuseColor.a)));
        // Match the actual skin and eyes, even alongside warm leather and
        // brass. The mask is antialiased with the same samples as the face.
        vec4 areas=vec4(float(paintGroup==1||paintGroup==5),float(paintGroup==4),0.,gl_FragColor.a);
        if(painting){
          vec3 litInk=sRGBTransferOETF(vec4(max(outgoingLight,vec3(0.)),1.)).rgb;
          vec2 coords=vec2(0.);
          #ifdef USE_MAP
            coords=vMapUv;
          #endif
          ground=vec4(layColour(baseInk,litInk,paintNormal,coords),gl_FragColor.a);
          portrait=areas;
        }else ground=areas;
      `);
  };
}

// These transforms work in display colour. The studio pass stays linear up
// to the initial conversion, so the reference can use its exact original light.
export const finishes=`
  uniform sampler2D photo,surface;
  uniform vec2 pixel;
  uniform float density;

  float tone(vec3 c){return dot(c,vec3(.26,.61,.13));}
  vec3 saturateBy(vec3 c,float s){return mix(vec3(tone(c)),c,s);}
  vec3 displayInk(vec4 c){
    return sRGBTransferOETF(vec4(max(c.rgb/max(c.a,.004),vec3(0.)),1.)).rgb;
  }
  float hash21(vec2 p) {
    vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float grain(vec2 p) {
    vec2 cell=floor(p),uv=fract(p);
    uv=uv*uv*(3.-2.*uv);
    return mix(mix(hash21(cell),hash21(cell+vec2(1,0)),uv.x),
               mix(hash21(cell+vec2(0,1)),hash21(cell+vec2(1)),uv.x),uv.y);
  }
  float band(float t,float at,float softness){
    return smoothstep(at-softness,at+softness,t);
  }

  // A small amount of the lit image preserves occlusion in the folds, behind
  // the ears and between the fingers. Specular glare is limited to the photo.
  vec3 cel(vec3 base,vec3 lit,float light) {
    float y=tone(base);
    float local=clamp((tone(lit)-y)/(.13+y),-.5,.36);
    float value=light+.37*local;
    float s=band(value,.52,.039);
    float h=band(value,.79,.038);
    float skin=band(base.r-base.b,.145,.115)*band(base.r,.42,.18);
    vec3 low=base*vec3(.61,.53,.68)+vec3(.028,.019,.085);
    vec3 middle=base*vec3(.91,.856,.91)+vec3(.017,.015,.04);
    vec3 high=base*vec3(1.054,1.005,.966)+vec3(.011,.01,.028);
    vec3 colour=mix(mix(low,middle,s),high,h);
    colour+=vec3(.045,.018,.002)*skin*(1.-h);
    // The charcoal cloth and camera are both dark, but their painted local
    // colours should still separate when they overlap at the hip.
    colour+=vec3(.037,.055,.071)*h*band(y,.137,.049)*(1.-band(y,.32,.08));
    return saturateBy(mix(colour,lit,.14),1.085);
  }

  const mat3 stock[${paperStock.length}]=mat3[](${paperStock.join(',')});
  uniform sampler2D portrait;
  uniform int paperA,paperB;
  vec3 paperCut(vec3 base,vec3 lit,float light,vec2 p,int palette) {
    float y=tone(base);
    float skin=band(base.r-base.b,.103,.056)*band(base.r,.305,.095);
    float shade=band(light+.33*(tone(lit)-y),.575,.024);
    float fabric=band(y,.167,.039);
    vec3 dark=mix(vec3(.048,.048,.112),vec3(.105,.136,.234),fabric);
    dark+=vec3(.063,.076,.098)*shade;
    dark+=.54*(base-vec3(y));
    vec3 facet=mix(base*vec3(.67,.65,.79),base*vec3(1.03,1.,.98),shade);
    vec3 brown=mix(vec3(.54,.238,.21),vec3(.902,.52,.315),shade);
    brown+=.64*(base-vec3(.776,.456,.295));
    vec3 print=mix(dark,facet,band(y,.326,.084));
    vec3 classic=mix(mix(print,brown,skin),lit,.065);
    if(palette<0)return classic;
    vec4 areas=texture2D(portrait,p);
    if(areas.r+areas.g<.001)return classic;

    // Three neighbouring papers, with just enough overlap to keep the
    // nose and cheek planes quiet during a turn. Keep Portrait 09's blush
    // and natural lip colour relative to the unlit skin on its atlas.
    float value=light+.28*(tone(lit)-y);
    mat3 sheets=stock[palette];
    vec3 face=mix(sheets[0],sheets[1],band(value,.525,.043));
    face=mix(face,sheets[2],band(value,.71,.036));
    face+=.70*(base-vec3(.681,.457,.333));
    face=mix(face,lit,.12);
    vec3 detail=mix(base,lit,.23)*.88+vec3(.046,.032,.071);
    detail+=vec3(.064,.048,.021)*smoothstep(.31,.74,y);
    vec3 ink=mix(face,detail,areas.g/(areas.r+areas.g));
    return mix(classic,ink,clamp((areas.r+areas.g)/max(.01,areas.a),0.,1.));
  }

  // Do not bring the transparent background into the paint at silhouettes.
  vec3 neighbour(vec2 p,vec3 fallback) {
    vec4 p0=textureLod(photo,p,0.);
    return mix(fallback,displayInk(p0),smoothstep(.35,.95,p0.a));
  }
  vec3 airbrush(vec3 base,vec3 lit,vec2 p){
    vec3 sum=lit*1.9;
    float count=1.9;
    for(int i=0;i<12;i++){
      float angle=2.39996*float(i);
      vec2 d=vec2(cos(angle),sin(angle))*sqrt(float(i)+.5)*1.32*density;
      vec3 nearInk=neighbour(p+pixel*d,lit);
      vec3 diff=nearInk-lit;
      float w=1./(1.+dot(diff,diff)*12.);
      sum+=nearInk*w;
      count+=w;
    }
    vec3 soft=mix(sum/count,base,.38);
    vec3 tint=mix(vec3(.044,.037,.093),vec3(.065,.021,.005),smoothstep(.08,.58,tone(soft)));
    return saturateBy(soft*.916+tint,1.065);
  }

  // Four overlapping neighbourhoods approximate a Kuwahara brush. Smoothly
  // favour the patch with the least tonal variation instead of drawing edges.
  vec3 gouache(vec3 base,vec3 lit,vec2 p,vec2 paper){
    mat2 skew=mat2(.83,.55,-.55,.83);
    vec2 grainUV=(skew*paper)/vec2(8.3,2.85);
    float dab=grain(grainUV+4.*grain(paper/29.))-.5;
    float dry=grain(grainUV*vec2(.86,2.37))-.5;
    float a=.65+1.5*grain(paper/29.)+.7*dab;
    mat2 dir=mat2(cos(a),sin(a),-sin(a),cos(a));
    vec3 sampleSum=vec3(0.);
    float norm=0.;
    for(int i=0;i<4;i++){
      vec2 axis=vec2(i<2?-1.:1.,i==1||i==3?1.:-1.);
      vec2 x=dir*vec2(axis.x*(2.9+dab),0.)*pixel*density;
      vec2 y=dir*vec2(0.,axis.y*(1.88+dry))*pixel*density;
      vec3 b=neighbour(p+x,lit), c=neighbour(p+y,lit), d=neighbour(p+x+y,lit);
      vec3 avg=.25*(lit+b+c+d);
      vec3 variance=.25*(lit*lit+b*b+c*c+d*d)-avg*avg;
      float w=1./(1.+420.*max(0.,tone(variance)));
      w*=w;
      sampleSum+=avg*w;
      norm+=w;
    }
    vec3 colour=mix(sampleSum/max(.000001,norm),base,.27);
    float y=tone(colour);
    float pigment=y+.033*dab+.017*dry;
    float steps=(floor(pigment*8.)+smoothstep(.34,.66,fract(pigment*8.)))/8.;
    vec3 temp=mix(vec3(.006,.033,.092),vec3(.076,.029,-.028),smoothstep(.19,.69,y));
    vec3 result=saturateBy(colour,1.19)+temp+.46*(steps-y);
    return result+.045*dab+.018*dry+.024*(hash21(floor(paper*1.7))-.5);
  }

  float dots(vec2 xy,float coverage){
    vec2 pt=fract(mat2(.927,.375,-.375,.927)*xy)-.5;
    float r=.565*sqrt(clamp(coverage,0.,1.));
    float aa=.54/(4.7*density);
    return 1.-smoothstep(r-aa,r+aa,length(pt));
  }
  vec3 comic(vec3 base,vec3 lit,float light,vec2 paper){
    float y=tone(lit);
    float value=.73*light+.27*clamp(y/(tone(base)+.025),0.,1.);
    float s=band(value,.57,.025);
    float cover=.13+.68*(1.-smoothstep(.38,.98,value));
    float dotInk=dots(paper/4.7,cover);
    vec3 warm=vec3(1.,.644,.347);
    float pigment=band(tone(base),.155,.061);
    vec3 dark=mix(vec3(.06,.044,.141),vec3(.13,.118,.32),s);
    dark+=pigment*mix(vec3(.048,.032,.119),vec3(.131,.155,.187),s);
    vec3 bright=mix(vec3(.86,.69,.62),vec3(1.,.978,.801),s);
    vec3 colour=mix(dark,bright,smoothstep(.196,.76,tone(base)));
    colour+=1.23*(base-vec3(tone(base)));
    colour=mix(colour,mix(vec3(.81,.315,.22),warm,s),
               band(base.r-base.b,.2,.14)*band(base.r,.51,.18)*.58);
    return mix(colour,vec3(.05,.035,.19),dotInk*(.29+.38*(1.-s)));
  }

  vec3 risograph(vec3 base,vec3 lit,float light,vec2 paper){
    float tooth=(hash21(floor(paper*1.35))-.5);
    float noise=(grain(paper*.54)-.5)*.072+(grain(paper*.1)-.5)*.023+tooth*.052;
    float v=mix(tone(lit),tone(base),.43)+noise+.183*(light-.68);
    vec3 indigo=mix(vec3(.048,.038,.146),vec3(.159,.116,.33),band(v,.124,.034));
    vec3 ink=mix(indigo,vec3(.305,.288,.631),band(v,.231,.043));
    ink=mix(ink,vec3(.974,.303,.205),band(v,.36,.049));
    ink=mix(ink,vec3(1.,.701,.428),band(v,.566,.051));
    ink=mix(ink,vec3(1.,.934,.781),band(v,.748,.058));
    return ink+tooth*.067;
  }
  vec3 blueprint(vec3 base,vec3 lit,float light){
    float v=mix(tone(lit),tone(base),.61)+.142*(light-.57);
    float blocks=(floor(v*7.)+smoothstep(.22,.78,fract(v*7.)))/7.;
    v=mix(v,blocks,.57);
    vec3 dark=mix(vec3(.02,.077,.229),vec3(.11,.53,.75),smoothstep(.075,.37,v));
    vec3 bright=mix(vec3(.365,.813,.918),vec3(.944,.984,.937),smoothstep(.31,.79,v));
    return mix(dark,bright,band(v,.39,.063));
  }
  vec3 finishColour(int style,vec3 base,vec3 lit,float light,vec2 p,vec2 paper,int palette){
    vec3 colour=lit;
    if(style==1)colour=cel(base,lit,light);
    else if(style==2)colour=paperCut(base,lit,light,p,palette);
    else if(style==3)colour=airbrush(base,lit,p);
    else if(style==4)colour=gouache(base,lit,p,paper);
    else if(style==5)colour=comic(base,lit,light,paper);
    else if(style==6)colour=risograph(base,lit,light,paper);
    else if(style==7)colour=blueprint(base,lit,light);
    return colour;
  }
`;
