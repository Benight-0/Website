import { Texture } from '../models/three-gltf.js';

// Group the existing materials without touching the meshes or the lighting
// used by the other studies. Keep the eyes and mouth small, dark and sharp.
export function paintGroup(name){
  if(name==='Face')return 5;
  if(['Skin','Ear inner','Complexion'].includes(name))return 1;
  if(['Hair','Roots','Feathered strands','Filament','Fine dark'].includes(name))return 2;
  if(['Black loopback','Rib knit','Seam tape','Pocket','Hood lining','Drawcord',
      'Nylon shell','Felled seam','Welt','Elastic hem','Stitch','Binding'].includes(name))return 3;
  if(['Lash line','Brow','Waterline','Iris','Sclera','Inner lip','Oral cavity','Tongue','Tongue tip'].includes(name))return 4;
  return 0;
}

// Paint directly on the posed surfaces. A raking light from the upper left
// describes the planes. The studio exposure supplies local colour and deep
// occlusion, including shadows cast by the moving hair, arms and straps.
export const underpainting=`
  uniform bool painting;
  uniform int paintGroup;
  uniform sampler2D faceGlaze;
  layout(location=2) out highp vec4 ground;
  float paintValue(vec3 c){return dot(c,vec3(.26,.61,.13));}
  vec3 layColour(vec3 pigment,vec3 exposure,vec3 n,vec2 uv){
    float value=paintValue(pigment);
    float seen=paintValue(exposure);
    float bounce=clamp((seen-value)/(.19+value),-.6,.39);
    float incidence=dot(n,normalize(vec3(-.76,.53,.40)));
    float light=incidence+.4*bounce;
    float turn=smoothstep(.06,.32,light);
    float plane=smoothstep(.44,.67,light);
    float sun=smoothstep(.72,.97,light);
    float sky=smoothstep(.42,.94,dot(n,vec3(.82,.57,-.09)));
    float rim=smoothstep(.56,.94,dot(n,vec3(-.89,.16,-.23)));
    float halfLight=turn*(1.-plane);
    vec3 local=mix(pigment,min(exposure,vec3(1.)),.40);
    vec3 body=local-paintValue(local);
    vec3 result;
    if(paintGroup==1||paintGroup==5){
      // A red earth ground, with lavender penumbrae, ochre in the light
      // and narrow patches of chalk on the most exposed facets.
      float v=paintValue(local);
      float rise=.066*turn+.047*plane+.039*sun+.065*light;
      rise+=.041*smoothstep(.56,.64,light);
      vec3 complexion=vec3(.767*v+rise-.026+.12*bounce)+body*1.00;
      complexion+=mix(vec3(.055,.013,.067),vec3(.065,.029,-.012),turn);
      complexion+=halfLight*vec3(.044,-.009,.047)+plane*vec3(.028,.025,.014);
      result=mix(complexion,vec3(1.,.905,.71),sun*.146);
      result+=vec3(.083,.104,.172)*sky+vec3(.175,.111,.064)*rim;
      if(paintGroup==5){
        vec3 glaze=texture2D(faceGlaze,uv).rgb-vec3(128./255.);
        result+=glaze*mix(.49,.56,turn);
      }
    }else if(paintGroup==2||paintGroup==3){
      bool hair=paintGroup==2;
      float v=paintValue(local);
      float fall=.034*light+.024*turn+.025*plane+.041*sun;
      vec3 charcoal=mix(vec3(.069,.053,.103),vec3(.087,.076,.103),turn);
      result=charcoal+v*(hair?.65:.60)+body*.90+fall+.051*bounce;
      result+=mix(vec3(.002,.004,.013),vec3(.066,.021,-.019),plane);
      result+=vec3(.065,.117,.187)*sky+vec3(.179,.136,.09)*rim;
      if(!hair){
        result+=vec3(-.033,.008,.037);
        result+=vec3(.043,.032,.079)*smoothstep(.68,.77,light);
        result+=vec3(.108,.086,.025)*smoothstep(.87,.94,light);
        result+=vec3(.025,.001,.045)*(1.-smoothstep(-.15,.08,light));
      }else{
        // Long chisel-shaped sweeps in the coordinates of each hair lock.
        float u=uv.x, v=uv.y;
        float w=fract(2.08*u+.062*sin(5.*v));
        float taper=smoothstep(.07,.38,v)*(1.-smoothstep(.72,.98,v));
        float top=smoothstep(.31,.59,v)*(1.-smoothstep(.67,.92,v));
        float ribbon=smoothstep(.16,.21,w)*(1.-smoothstep(.45,.50,w));
        float slip=smoothstep(.15,.19,w)*(1.-smoothstep(.195,.218,w));
        vec3 sheen=mix(vec3(.078,.08,.151),vec3(.186,.131,.043),smoothstep(.36,.52,u));
        result+=taper*(sheen*ribbon-.043*(1.-ribbon)+.076*slip);
        float facet=smoothstep(.51,.57,w)*(1.-smoothstep(.89,.97,w));
        result+=top*vec3(.072,.061,.135)*facet-.035;
      }
    }else if(paintGroup==4){
      result=local*.83+vec3(.093,.055,.098)+.020*turn+vec3(.055,.063,.087)*smoothstep(.36,.70,seen);
    }else{
      float v=paintValue(local);
      vec3 dark=vec3(.053,.052,.098)+.04*light;
      vec3 shadow=vec3(.067,.009,.027)+vec3(.042,.025,-.061)*turn;
      result=vec3(.863*v+.047*turn+.039*plane+.039*sun+.043*light)+body*.98;
      result+=mix(dark,shadow,smoothstep(.16,.48,value))+.074*bounce;
      result+=vec3(.05,.127,.184)*sky+vec3(.16,.097,.063)*rim;
      result+=vec3(.085,.075,.027)*smoothstep(.83,.94,light);
      result+=vec3(.006,.023,.062)*smoothstep(.59,.70,light)*(1.-smoothstep(.73,.78,light));
    }
    return clamp(result,.022,1.);
  }
`;

// Flat brush accents in Portrait 09's texture coordinates. Neutral grey
// leaves the paint alone. These shapes follow expressions and head turns.
// Build the glaze only for this look, in the worker or on the main thread.
export function faceAccents(){
  const canvas=typeof OffscreenCanvas==='function'
    ?new OffscreenCanvas(768,768):document.createElement('canvas');
  canvas.width=canvas.height=768;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#808080';
  ctx.fillRect(0,0,768,768);
  function dab(colour,alpha,path){
    ctx.globalAlpha=alpha;
    ctx.fillStyle=colour;
    ctx.fill(new Path2D(path));
  }
  const chalk='#fff8d6',gold='#ebc361',cool='#78b1d4',violet='#9865df',rose='#e0688c',olive='#81a058';
  // Unequal planes at the brow, lid, cheekbone and reflected cheek.
  for(let side=0;side<2;side++){
    ctx.save();
    if(side){ctx.translate(767,8);ctx.scale(-1,1);}
    dab(violet,.31,'M213 229L280 209 327 223 303 238 264 231Z');
    dab(olive,.53,'M228 228Q261 212 296 216L259 225 276 228 228 233Z');
    dab(rose,.42,'M257 257L279 242 319 251 290 250Z');
    dab(gold,.64,'M258 260Q276 241 303 252L318 260Q292 250 258 260Z');
    dab(chalk,.85,'M277 252Q290 248 301 253L305 256 286 253 278 255Z');
    dab(violet,.91,'M246 266Q278 252 317 266L296 262 263 265 241 271Z');
    dab('#455acc',.88,'M240 273L254 265 285 262 268 265 249 271Z');
    dab('#ff86a3',.67,'M250 284L281 288 261 292 268 289 243 286Z');
    dab(cool,.38,'M242 293L301 298 323 293 317 300 275 307 285 304Z');
    dab(violet,.48,'M220 281L260 288 244 293 228 289 233 287Z');
    dab(chalk,.8,'M283 291L296 288 290 294 278 293Z');
    dab(rose,.29,'M219 309L259 290 249 298 298 308 270 323 218 326Z');
    dab('#91b852',.54,'M268 313L302 305 274 317 304 335 268 324Z');
    dab(chalk,.24,'M246 317L272 312 308 328 294 329 308 337 241 326Z');
    dab('#c4b6ff',.38,'M256 301L276 298 261 307 274 310 245 312Z');
    dab(gold,.4,'M265 322L295 328 301 334 280 327Z');
    dab('#625add',.71,'M215 283L246 282 237 285 265 289 242 289 228 286Z');
    dab('#516f37',.68,'M231 316L262 319 255 324 248 321 244 328Z');
    dab('#5160c1',.81,'M257 263L252 265 263 264 271 266 267 261Z');
    dab(cool,.24,'M205 345L233 347 256 342 259 354 249 351 202 361Z');
    dab(violet,.21,'M218 431Q264 478 286 493L266 492 230 452Z');
    ctx.restore();
  }
  // Light catches on the bridge, the tip and the lower lip.
  dab(olive,.34,'M340 208L361 214 393 205 386 220 360 224 366 219Z');
  dab(cool,.46,'M345 196L401 189 380 200 370 198Z');
  dab(chalk,.42,'M321 181L353 151 391 169 374 190 350 198Z');
  dab(violet,.33,'M362 244L381 234 375 279 356 310 368 264Z');
  dab(chalk,.74,'M362 351L373 285 373 315 369 328 369 339Z');
  dab('#9c87e6',.56,'M365 340L371 322 374 300 378 312Z');
  dab(gold,.54,'M356 353L361 337 362 348 373 355Z');
  dab(cool,.46,'M351 374L373 362 391 366 382 371Z');
  dab(chalk,.85,'M363 369L374 364 388 367 375 367 370 372Z');
  dab(violet,.8,'M375 377L389 376 394 371 389 380Z');
  dab('#8fb985',.36,'M391 290L417 356 404 356 410 366 396 348Z');
  dab(violet,.36,'M324 410L365 404 379 417 367 414 356 409Z');
  dab(chalk,.51,'M342 457Q367 444 380 453L368 451 356 457Z');
  dab('#995b90',.47,'M294 466L331 459 343 469 323 466 301 473Z');
  dab(rose,.43,'M345 509L397 519 447 509 405 531 368 527Z');
  dab(chalk,.80,'M353 516L376 520 380 524 366 522Z');
  dab('#edb343',.72,'M349 512L357 517 350 517 344 513Z');
  dab('#584dc0',.71,'M395 376L408 375 402 378 407 380Z');
  dab(gold,.71,'M383 521L408 517 399 523 381 525Z');
  dab('#7068be',.50,'M288 461L317 456 298 464 282 480Z');
  dab(cool,.25,'M410 536L445 527 419 538 425 539 392 546Z');
  dab(olive,.22,'M407 404L436 392 463 412 443 406 449 420Z');
  dab(violet,.25,'M349 578L401 563 421 599 388 591 382 596Z');
  dab(chalk,.38,'M323 573L358 581 354 589 339 586Z');
  const map=new Texture(canvas);
  map.flipY=false;
  map.needsUpdate=true;
  return map;
}
