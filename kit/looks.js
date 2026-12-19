// Cut paper uses one shader for all these prints. Swatches and the shader
// share the same shadow, middle and sunlit paper colours in display space.
export const paperTones=[
  {id:'paper',tone:'Honey',colours:['#ae6852','#c87d54','#d99061']},
  {id:'paper-peach',tone:'Peach',colours:['#b87561','#cf8e69','#e2a57c']},
  {id:'paper-ochre',tone:'Ochre',colours:['#ab6646','#c58149','#df9d59']},
  {id:'paper-copper',tone:'Copper',colours:['#9f5143','#bc6c4b','#d3865f']},
  {id:'paper-clay',tone:'Clay',colours:['#8f534b','#af6953','#c78461']},
  {id:'paper-classic',tone:'Classic',colours:['#7a3d3a','#7a3d3a','#d58757']}
];
const paper=paperTones.map(t=>({...t,title:'Cut paper',note:'Broad pieces of colour with minimal shading.'}));

// IDs are also used by shared links, thumbnail filenames and the shader.
export const looks=[
  {id:'original', title:'Original', note:'Studio lighting, fabric and reflections.'},
  {id:'cel', title:'Cel paint', note:'Flat colours with a few soft shadow shapes.'},
  paper[0],
  {id:'soft', title:'Airbrush', note:'Soft transitions and diffused highlights.'},
  {id:'gouache', title:'Gouache', note:'Uneven brush dabs and a matte paper grain.'},
  {id:'comic', title:'Halftone', note:'Printed dots in the midtones and shadows.'},
  {id:'riso', title:'Risograph', note:'Indigo, vermilion and warm paper.'},
  {id:'blue', title:'Cyanotype', note:'Deep blue shadows and sun-bleached highlights.'},
  {id:'dabs', title:'Oil dabs', note:'Soft marks made with small, loaded brush tips.'},
  {id:'brush', title:'Brushstrokes', note:'Layered strokes follow the light and change with each gesture.'},
  {id:'painterly', title:'Painterly', note:'Broad gouache strokes, amber light and cool violet shadows.'},
  ...paper.slice(1)
];
export const defaultLook='paper-clay';
export const isPaint=id=>id==='brush'||id==='dabs'||id==='painterly';
export const brushKey='creative.brush';
export const defaults={stroke:100,spill:65};

export function readBrush(q){
  function bounded(name,min,max){
    const raw=q.get(name);
    if(!raw?.trim()||!Number.isFinite(+raw))return defaults[name];
    return Math.min(max,Math.max(min,Math.round(+raw)));
  }
  return {stroke:bounded('stroke',60,160),spill:bounded('spill',0,100)};
}
export function chosenBrush(){
  const q=new URLSearchParams(location.search);
  if(q.has('look')||q.has('stroke')||q.has('spill'))return readBrush(q);
  try{return readBrush(new URLSearchParams(localStorage.getItem(brushKey)||''));}
  catch{return {...defaults};}
}
export function lookQuery(style,{stroke,spill}){
  const params=new URLSearchParams({look:style});
  if(stroke!=null&&stroke!==defaults.stroke)params.set('stroke',stroke);
  if(spill!=null&&spill!==defaults.spill)params.set('spill',spill);
  return params;
}

export const lookKey='creative.figure-style';
export const lookFor=id=>looks.find(look=>look.id===id);
export function lookIndex(id){
  const look=lookFor(id)||lookFor(defaultLook);
  return looks.indexOf(look.tone?paper[0]:look);
}
export const paperIndex=id=>id==='paper-classic'?-1:paperTones.findIndex(t=>t.id===id);
export function chosenLook(){
  const preview=lookFor(new URLSearchParams(location.search).get('look'));
  if(preview)return preview.id;
  try{return lookFor(localStorage.getItem(lookKey))?.id||defaultLook;}
  catch{return defaultLook;}
}
