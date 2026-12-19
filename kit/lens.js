// GPU setup, skinned drawing and the object ID pass stay together.
// The main thread owns the browser, text and accessibility controls.
import { createStage } from './stage.js';
import { names } from './catalog.js';

let stage,surface;
const anchors=[...names,'bag'];
self.onmessage=async({data:{id,method,args}})=>{
  try{
    if(method==='surface'){
      [surface]=args;
      if(!surface.getContext('webgl2',{antialias:true,alpha:true}))throw new Error('Worker WebGL unavailable');
      surface.addEventListener('webglcontextlost',()=>self.postMessage({error:'Lost 3D context'}));
      self.postMessage({id});
    }else if(method==='start'){
      stage=await createStage(surface,...args);
      // Compile both passes offscreen before the first pointer interaction.
      stage.paint(0,0,'Headphones',true);
      stage.paint(0,0,null,true);
      self.postMessage({id});
    }else if(method==='paint'){
      const more=stage.paint(...args);
      const points=stage.showingFigure?Object.fromEntries(anchors.map(key=>[key,stage.project(key)])):null;
      self.postMessage({id,value:{more,busy:stage.busy,points,cue:stage.cue}});
    }else if(method==='pick'){
      self.postMessage({id,value:await stage.pick(...args)});
    }else if(method==='go'||method==='resize'){
      stage[method](...args);
    }
  }catch(error){
    self.postMessage({error:error.message||'3D rendering failed'});
  }
};
