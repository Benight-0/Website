// The marks live on the paper. Only their anchor and scale come from the
// moving 3D point, so the strokes stay sharp on a high-density screen.
const svg=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
const clamp=n=>Math.min(1,Math.max(0,n));
const ease=n=>(n=clamp(n),n*n*(3-2*n));
function path(root,d,colour){
  const mark=svg('path');
  mark.setAttribute('d',d);
  if(colour)mark.setAttribute('fill',colour);
  root.append(mark);
  return mark;
}
function scratch(root,i){
  const lines=svg('svg');
  lines.classList.add('strike');
  lines.setAttribute('viewBox','0 0 230 100');
  lines.setAttribute('preserveAspectRatio','none');
  // Broad hand-drawn sweeps with tight turns at the ends, alternating hands.
  const stroke=path(lines,`M42 18 Q54 9 147 5 Q201 1 130 8
      C86 13 -15 34 21 29 S206 3 199 12
      C195 17 -8 51 16 49 Q87 37 191 25 Q248 19 207 28
      C163 35 -1 67 24 62 C91 49 216 39 214 42
      Q215 44 31 76 Q-2 83 38 79 L188 59
      C220 56 202 61 158 70 S31 98 62 92 L174 77
      Q198 73 173 81 L119 94`);
  stroke.setAttribute('transform',(i%2?'translate(230 0) scale(-1 1) ':'')+'rotate('+(i%3-1)*3+' 115 50)');
  stroke.setAttribute('pathLength','1');
  root.append(lines);
  return stroke;
}

export function paperMarks(sheet,notes){
  const burst=sheet.querySelector('.burst');
  let ghosts,subject;
  const waves=[];
  function clear(){
    ghosts?.remove();
    ghosts=null;
    burst.setAttribute('hidden','');
    subject=null;
  }
  function erase(chosen){
    ghosts=document.createElement('div');
    ghosts.className=sheet.classList.contains('in-bag')?'erasing in-bag':'erasing';
    ghosts.inert=true;
    ghosts.setAttribute('aria-hidden','true');
    // Leave the real, keyboard-accessible links in the navigation. Only these
    // temporary prints are crossed off, even if Escape interrupts the move.
    const rect=sheet.getBoundingClientRect();
    const copies=[];
    for(const link of notes.querySelectorAll('[data-object]')){
      const {width,height,top,left}=link.getBoundingClientRect();
      if(!width||!height)continue;
      const print=document.createElement('div');
      print.className='note-link';
      print.dataset.object=link.dataset.object;
      for(const child of link.children)print.append(child.cloneNode(true));
      Object.assign(print.style,{width:width+'px',height:height+'px',top:(top-rect.top)+'px',left:(left-rect.left)+'px',transform:'none'});
      ghosts.append(print);
      if(print.dataset.object===chosen)copies.push(print);
      else copies.unshift(print);
    }
    sheet.append(ghosts);
    const group=ghosts;
    const motions=copies.map((print,i)=>{
      const delay=24+i*44;
      const stroke=scratch(print,i);
      stroke.animate([{strokeDasharray:1,strokeDashoffset:1},{strokeDasharray:1,strokeDashoffset:0}],
        {duration:270,delay,fill:'both',easing:'cubic-bezier(.3,0,.5,1)'});
      const a='polygon(-12% -10%,112% -10%,112% 110%,-12% 110%)';
      const b='polygon(-12% 128%,112% 110%,112% 110%,-12% 110%)';
      return print.animate([{clipPath:a,opacity:1},{clipPath:b,opacity:.02}],
        {duration:285,delay:delay+168,fill:'forwards',easing:'ease-in'}).finished;
    });
    Promise.allSettled(motions).then(()=>{
      group.remove();
      if(group===ghosts)ghosts=null;
    });
  }
  // Tapered ribbons, with the darker print slipped slightly below the
  // pale one. The bends are intentionally unequal, like a loaded brush.
  const ribbon=`M0 0 C4 -1 5 -4.8 9 -4.2 C13 -3.9 13.6 .9 17.4 .2
    C20.2 -.3 22 -4.2 25.6 -3.5 C29.6 -3 30.5 2.1 34.6 1.7
    Q37 1.5 42 -.7 C38.4 1.8 36.7 4 33.6 4 C29.1 4 27.8 -.8 24.8 -.5
    C21.5 0 20.3 4.5 15.8 3.6 C11.3 2.7 11 -1.6 7.8 -1.7 Q5.5 -1.9 0 0Z`;
  const light=`M0 0 C4 -1 5 -4.8 9 -4.2 C13 -3.9 13.6 .9 17.4 .2
    C20.2 -.3 22 -4.2 25.6 -3.5 C29.6 -3 30.5 2.1 34.6 1.7
    Q37 1.5 42 -.7 Q36 3.3 33.9 3 C29 2.6 29.4 -1.8 24.9 -2
    C21.5 -2 19.3 3.4 16 2 C12.3 .9 11.8 -3.4 8.5 -3.3 Q6.4 -3.5 0 0Z`;
  function cut(name){
    burst.replaceChildren();
    waves.length=0;
    subject=name;
    // Keep the actor's face open while the headphones lift.
    for(const [i,angle] of [155,189,222,253,291,319,351,23].entries()){
      if(name==='Headphones'&&(i===3||i===4))continue;
      const g=svg('g');
      burst.append(g);
      path(g,ribbon,'#a93548').setAttribute('transform','translate(-.4 .85)');
      path(g,ribbon,'#ff796d');
      path(g,light,'#ffceb1');
      waves.push({g,angle,length:[.94,1,.9,1.02,.88,.96,.95,.91][i],
        flip:i%3===1?-1:1,delay:(i*3%5)*.014});
    }
  }
  function pop(cue,size){
    if(!cue||cue.progress>=.96){
      if(subject){burst.setAttribute('hidden','');subject=null;}
      return;
    }
    const {name,progress:p,points}=cue;
    if(name!==subject){
      cut(name);
      burst.removeAttribute('hidden');
    }
    let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
    for(const [x,y] of points){
      left=Math.min(left,x);right=Math.max(right,x);
      top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    const x=(left+right)/2,y=(top+bottom)/2;
    const extent=Math.min(Math.max(right-left,bottom-top),Math.min(size.width,size.height)*.86);
    Object.assign(burst.style,{left:x+'px',top:y+'px',opacity:ease(p/.12)*(1-ease((p-.63)/.33))});
    for(const {g,angle,length,flip,delay}of waves){
      const open=ease((p-delay)/.19),fade=ease((p-.57-delay)/.34);
      const a=angle+flip*Math.sin((p-delay)*Math.PI*3)*1.7;
      const dx=Math.cos(a*Math.PI/180),dy=Math.sin(a*Math.PI/180);
      // Start outside the actual silhouette. Shorten just the strokes
      // approaching an edge during the zoom, keeping the other side full.
      let reach=0;
      for(const [u,v] of points)reach=Math.max(reach,(u-x)*dx+(v-y)*dy);
      const r=reach+extent*(.034+open*.032+fade*.078);
      const limit=Math.min(((dx>0?size.width:0)-x)/dx,((dy>0?size.height:0)-y)/dy)-r-10;
      const line=Math.max(0,Math.min(extent*.29*length*(.36+.64*open-.58*fade),limit*.91));
      const w=line/42,h=flip*w*.82*(1-.38*fade);
      g.setAttribute('transform','rotate('+a+') translate('+r+' 0) scale('+w+' '+h+')');
      g.setAttribute('display',line<6?'none':'inline');
    }
  }
  return {clear,erase,pop};
}
