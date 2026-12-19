// The live cut-paper sheet shares shader programs across meshes. Texture,
// pigment and accent choices are uniforms, independent of the pose. Use
// the same four studio lights, animated shadow and portrait masks as the
// full comparison renderer, with a fixed fill for the reflection studio.
import { ShaderMaterial,UniformsUtils,UniformsLib,DoubleSide,BackSide } from '../models/three-gltf.js';

import { paintGroup } from './painterly.js';

// Keep the object label in the unused blue channel of the portrait mask.
// A 2x or 4x antialiased edge shared by two labels must not be mistaken
// for a third item. These codes leave all their pairwise blends clear.
export const paperLabels=[47,79,86,130,140,225,239,246];

const paperVertex=`
  varying vec3 vViewPosition;
  varying vec2 vDye;
  uniform mat3 dyeTransform;
  #include <common>
  #include <color_pars_vertex>
  #include <normal_pars_vertex>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>
  #include <shadowmap_pars_vertex>
  void main(){
    vDye=(dyeTransform * vec3(uv,1.)).xy;
    #include <color_vertex>
    #include <beginnormal_vertex>
    #include <morphnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <defaultnormal_vertex>
    #include <normal_vertex>
    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>
    #include <project_vertex>
    vViewPosition=-mvPosition.xyz;
    #include <worldpos_vertex>
    #include <shadowmap_vertex>
  }
`;
const paperFragment=`
  uniform vec3 diffuse,emissive;
  uniform float roughnessFactor,metalnessFactor,opacity;
  uniform int paintGroup;
  uniform float label;
  uniform bool both;
  varying vec3 vViewPosition;
  varying vec2 vDye;
  uniform sampler2D dye;
  uniform bool useDye;
  layout(location=1) out highp vec4 pigment;
  layout(location=2) out highp vec4 regions;
  #include <common>
  #include <packing>
  #include <color_pars_fragment>
  #include <normal_pars_fragment>
  #include <lights_pars_begin>
  #include <shadowmap_pars_fragment>
  #include <shadowmask_pars_fragment>
  void main(){
    if(!both&&!gl_FrontFacing)discard;
    vec4 texel=useDye?texture2D(dye,vDye):vec4(1.);
    vec4 diffuseColor=vec4(diffuse,opacity)*texel;
    #include <color_fragment>
    #include <normal_fragment_begin>
    vec3 totalEmissiveRadiance=emissive*texel.rgb;
    vec3 base=diffuseColor.rgb;
    vec3 ink=base*(1.-metalnessFactor);
    vec3 shine=mix(vec3(.04),base,metalnessFactor);
    vec3 v=normalize(vViewPosition);
    vec3 sky=getHemisphereLightIrradiance(hemisphereLights[0],normal);
    vec3 outgoingLight=totalEmissiveRadiance+ink*(sky*RECIPROCAL_PI+.055)+shine*.07;
    float nv=max(.0001,dot(v,normal));
    float a2=pow(max(.08,roughnessFactor),4.);
    float key=getShadowMask();
    for(int i=0;i<NUM_DIR_LIGHTS;i++){
      vec3 l=directionalLights[i].direction;
      vec3 h=normalize(l+v);
      float nl=max(0.,dot(normal,l)),nh=max(0.,dot(normal,h));
      float d=nh*nh*(a2-1.)+1.;
      float vis=nl*sqrt(a2+(1.-a2)*nv*nv)+nv*sqrt(a2+(1.-a2)*nl*nl);
      vec3 fresnel=mix(shine,vec3(1.),pow(max(0.,1.-dot(v,h)),5.));
      vec3 light=directionalLights[i].color*nl*(i==0?key:1.);
      outgoingLight+=light*RECIPROCAL_PI*(ink+fresnel*.5*a2/max(.000001,d*d*vis));
    }
    #include <opaque_fragment>
    #include <colorspace_fragment>
    float angle=.5+.5*dot(normal,vec3(-.467,.624,.626));
    pigment=vec4(sRGBTransferOETF(vec4(base,1.)).rgb,mix(diffuseColor.a,angle,step(.999,diffuseColor.a)));
    regions=vec4(float(paintGroup==1||paintGroup==5),float(paintGroup==4),label,gl_FragColor.a);
  }

`;
export function lightPaper(source,role){
  source.map?.updateMatrix();
  const {transparent,side,depthWrite,forceSinglePass}=source;
  const material=new ShaderMaterial({
    name:source.name,vertexShader:paperVertex,fragmentShader:paperFragment,
    lights:true,vertexColors:true,transparent,side:DoubleSide,depthWrite,forceSinglePass,
    uniforms:{
      ...UniformsUtils.clone(UniformsLib.lights),
      dye:{value:source.map},useDye:{value:!!source.map},
      dyeTransform:{value:source.map?.matrix||[1,0,0,0,1,0,0,0,1]},
      diffuse:{value:source.color},opacity:{value:source.opacity},
      roughnessFactor:{value:source.roughness},metalnessFactor:{value:source.metalness},
      emissive:{value:source.emissive.clone().multiplyScalar(source.emissiveIntensity)},
      label:{value:role?paperLabels[role-1]/255:0},both:{value:side===DoubleSide},
      paintGroup:{value:paintGroup(source.name)}
    }
  });
  material.shadowSide=source.shadowSide??(side===DoubleSide?DoubleSide:BackSide);
  material.userData.print=source;
  return material;
}
