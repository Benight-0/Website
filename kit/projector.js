// Each model is an ordinary GLB, with its byte length at offset 8. The
// wardrobe ships as one small gzip stream on the interactive sheet.
export function unpack(data,names){
  const files=new Map(),header=new DataView(data);
  let start=0;
  for(const name of ['relaxed',...names]){
    const length=header.getUint32(start+8,true);
    if(header.getUint32(start,true)!==0x46546c67||length<28||start+length>data.byteLength)
      throw new Error('Invalid GLB for '+name);
    files.set(new URL(name.toLowerCase()+'.glb',import.meta.url).href,data.slice(start,start+length));
    start+=length;
  }
  if(start!==data.byteLength)throw new Error('Unexpected model count');
  return files;
}

async function wardrobe(signal){
  if(!globalThis.DecompressionStream)return;
  const stream=new DecompressionStream('gzip');
  const response=await fetch(new URL('./creative.bin',import.meta.url),{signal});
  if(!response.ok)throw new Error('No packed outfit');
  return new Response(response.body.pipeThrough(stream)).arrayBuffer();
}

export async function outfit(names,bytes=wardrobe()){
  try{
    const data=await bytes;
    if(data)return unpack(data,names);
  }catch{/* Use the original individual model URLs through the GLTF loader. */}
}

// On a direct link begin both independent requests as soon as the head
// arrives, without waiting for the rest of the page's module graph. Other
// routes wait for an explicit trip to Creative. Nothing goes into storage.
function begin(){
  const controller=new AbortController();
  const bytes=wardrobe(controller.signal).catch(()=>null);
  const batch={controller,bytes};
  let worker;
  if(window.Worker&&window.OffscreenCanvas&&HTMLCanvasElement.prototype.transferControlToOffscreen){
    try{
      worker=new Worker(new URL('./creative-worker.js',import.meta.url),{type:'module'});
      batch.worker=worker;
      worker.onerror=()=>{worker.terminate();batch.worker=null;};
    }catch{/* The same scene also runs in the page. */}
  }
  return batch;
}
let early;
if(typeof window!=='undefined'&&/^#creative(\/|$)/.test(location.hash)){
  // :target may not match yet while the browser parses the rest of the HTML.
  document.documentElement.classList.add('blueprint-entry');
  if(window.WebGL2RenderingContext)early=begin();
}

export async function projector(canvas,size,names,signal){
  if(!window.WebGL2RenderingContext)throw new Error('WebGL unavailable');
  const {controller,bytes,worker}=early||begin();
  early=null;
  const abort=()=>controller.abort();
  signal.addEventListener('abort',abort,{once:true});
  const buffers=outfit(names,bytes);
  try{
    if(worker){
      const stage=await background(worker,canvas,size,buffers,signal);
      if(stage)return stage;
    }
    signal.throwIfAborted();
    const [api,assets]=await Promise.all([import('./stage.js'),buffers]);
    signal.throwIfAborted();
    return api.createStage(canvas,size,assets);
  }finally{
    signal.removeEventListener('abort',abort);
  }
}

// Leave the original canvas untouched until the worker has actually drawn.
// Browsers without worker WebGL can still use the same renderer on the page.
async function background(worker,canvas,size,buffers,signal) {
  const surface=canvas.cloneNode(false);
  surface.width=size.width;
  surface.height=size.height;
  const screen=surface.transferControlToOffscreen();
  let serial=0,version=0,busy=true,points,cue,error;
  const calls=new Map();
  function stop(reason) {
    error=reason;
    for(const call of calls.values())call.reject(reason);
    calls.clear();
    worker.terminate();
  }
  worker.onerror=()=>stop(new Error('Background renderer unavailable'));
  worker.onmessage=({data})=>{
    if(data.error){stop(new Error(data.error));return;}
    calls.get(data.id)?.resolve(data.value);
    calls.delete(data.id);
  };
  function ask(method,args,transfer=[]) {
    if(error)return Promise.reject(error);
    const id=++serial;
    return new Promise((resolve,reject)=>{
      calls.set(id,{resolve,reject});
      worker.postMessage({id,method,args},transfer);
    });
  }
  function update(method,args){
    version++;
    busy=true;
    if(!error)worker.postMessage({method,args});
  }
  const abandon=()=>stop(new Error('Left the intro'));
  signal.addEventListener('abort',abandon,{once:true});
  try{
    // Keep the fetch results available for a single main-thread retry on
    // devices that expose OffscreenCanvas but do not support worker WebGL.
    // Worker graphics setup can overlap the model transfer.
    const [assets]=await Promise.all([buffers,ask('surface',[screen],[screen])]);
    await ask('start',[size,assets]);
  }catch(reason){
    stop(reason);
    return;
  }finally{
    signal.removeEventListener('abort',abandon);
  }
  return {
    surface,
    dispose:abandon,
    get busy(){return busy;},
    get cue(){return cue;},
    go(...args){update('go',args);},
    resize(...args){update('resize',args);},
    project(key){return points?.[key];},
    pick(...args){return ask('pick',args);},
    async paint(...args){
      const id=version;
      const frame=await ask('paint',args);
      if(id!==version)return true;
      busy=frame.busy;
      points=frame.points;
      cue=frame.cue;
      return frame.more;
    }
  };
}
