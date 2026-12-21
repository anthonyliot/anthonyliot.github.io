// One app instance owns all pending callbacks until the port acknowledges
// shutdown. Only complete, verified frames can replace the visible image.
import {deadlines} from './deadline.mjs';
const $=id=>document.getElementById(id),canvas=document.querySelector('canvas');
const ctx=canvas.getContext('2d',{alpha:false});
const sizes={standard:[129,73,1],high:[258,146,2],ultra:[516,292,8]};
const caps={standard:[8,16,32,64],high:[8,16,32],ultra:[8]};
function limits(quality,value){
 const list=caps[quality];
 $('limit').replaceChildren(...list.map(n=>new Option(n+' samples per pixel',String(n))));
 $('limit').value=list.includes(Number(value))?value:'8';
 $('limit').disabled=list.length===1;
 $('cost').textContent=(list.length===1?'Ultra traces 8 samples. ':'Changing a setting restarts the trace. ')+
    'Pause and stop take effect after the current tile.';
}
let width=129,height=73,settings,stopping=false;
const binaries=new Map();
const hash=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
const say=text=>$('state').textContent=text;
const sleep=()=>new Promise(r=>setTimeout(r,0));
const check=(b,text)=>{if(!b)throw Error(text)};
const receipt={variant:'Haze Orbit • split mean • experimental',runs:[],errors:[],visibility:[]};
let drag=null,wake,revision=0,active=false,pending,paused=false,failed=false,first,current,code;
function signal(){wake?.();wake=null}
function fail(e){
 if(failed)return;
 receipt.errors.push(String(e).slice(0,200));failed=true;revision++;pending=null;signal();
 $('state').dataset.error='true';say(receipt.errors[0]+' · Reload to retry.');
 for(const id of ['reset','pause','stop','limit','quality'])$(id).disabled=true;
 dispatchEvent(new CustomEvent('haze-error',{detail:receipt.errors[0]}));
}
function paint(){
 if(!current)return;
 const n=Number($('wipe').value);
 $('empty').hidden=true;
 $('marker').hidden=n===0||n===width;
 $('marker').style.left=(100*n/width)+'%';
 $('wipe').setAttribute('aria-valuetext',Math.round(100*n/width)+'% first sample');
 ctx.putImageData(current,0,0);
 if(n)ctx.putImageData(first,0,0,0,0,n,height);
}
function show(raw,run){
 const img=ctx.createImageData(width,height);
 for(let i=0;i<raw.length;i++){
   const d=4*((height-1-Math.floor(i/width))*width+i%width);
   img.data[d]=raw[i]&255;img.data[d+1]=(raw[i]>>>8)&255;img.data[d+2]=(raw[i]>>>16)&255;img.data[d+3]=255;
 }
 const n=run.frames.length,f=run.frames.at(-1);
 if(n===1){drag=null;first=img;$('wipe').value=0}
 current=img;paint();
 $('wipe').disabled=n===1;$('latest').textContent='Sample '+n;
 $('progress').value=n;$('count').textContent=n+' / '+run.limit;
 $('time').textContent=Math.round(f.ms)+' ms';
 $('fields').textContent=(f.bytes/1048576).toFixed(2)+' MiB';
 $('adapter').textContent=run.adapter.vendor||'Hardware WebGPU';
 $('save').disabled=false;run.shown++;
 dispatchEvent(new CustomEvent('haze-frame',{detail:run}));
}
async function eligible(id){
 while(id===revision&&(document.hidden||paused)){
   say('Paused · pending output held');
   await new Promise(r=>wake=r);
 }
 return id===revision;
}
function execute({id,limit,quality}){
 return new Promise((resolve,reject)=>{
   const r={id,limit,quality,width,height,tiles:sizes[quality][2],wasm:code.wasm,blocks:0,frames:[],shown:0,waits:0,ends:0,max:0,start:performance.now()};
   receipt.runs.push(r);if(receipt.runs.length>10)receipt.runs.shift();
   const slot=document.createElement('iframe');
   slot.style='position:absolute;width:1px;height:1px;border:0;pointer-events:none;opacity:0';
   slot.setAttribute('aria-hidden','true');slot.tabIndex=-1;document.body.append(slot);
   const child=slot.contentWindow,timers=deadlines(child);
   let start=0,sample=-1,ready=Promise.resolve();
   child.runtimeTrace={adapter(a){r.adapter={...a};if(a.isFallbackAdapter!==false)fail('Hardware WebGPU required')},
     error:fail,begin(op){timers.begin();r.op=op;r.waits++;r.max=Math.max(r.max,r.waits-r.ends)},
     end(ok){timers.end(ok);r.ends++;if(!ok)fail('GPU wait failed during '+r.op)}};
   child.haze={limit,width,
     async next(i){
       await ready;
       if(!await eligible(id)||id!==revision)return 0;
       if(i!==sample+1||i!==r.frames.length||i>=limit){fail('Unexpected sample sequence');return 0}
       sample=i;say('Tracing sample '+(i+1)+' of '+limit+'…');start=performance.now();return 1;
     },
     async tile(i,k){
       if(!await eligible(id)||id!==revision)return 0;
       if(sample!==i||k<0||k>=r.tiles||r.blocks!==sample*r.tiles+k){fail('Unexpected tile sequence');return 0}
       r.blocks++;
       say('Sample '+(i+1)+' of '+limit+' · tile '+(k+1)+' of '+r.tiles);
       dispatchEvent(new CustomEvent('haze-tile',{detail:{i,k,width,id}}));
       return 1;
     },
     accept(i,raw,dispatches,bytes,heap){
       const ms=performance.now()-start;
       ready=(async()=>{
         check(sample===i&&r.frames.length===i&&raw.length===width*height&&r.adapter,'Incomplete sample');
         check(r.blocks===(i+1)*r.tiles,'Incomplete tile set');
         const digest=await hash(raw);
         check(code.frames[i]===digest,'Unexpected GPU result at sample '+(i+1));
         r.frames.push({i,ms,dispatches,bytes,heap,digest});
         if(await eligible(id)&&id===revision&&!document.hidden)show(raw,r);
         await sleep();
       })().catch(fail);
     }
   };
   child.addEventListener('error',e=>fail(e.message));
   child.addEventListener('unhandledrejection',e=>fail(e.reason));
   child.Module={instantiateWasm(imports,accept){
     WebAssembly.instantiate(code.program,imports).then(v=>accept(v,code.program)).catch(reject);return {};
   },print:s=>{if(s.startsWith('PASS '))r.release=s},printErr:fail,onAbort:reject,
   async onOpenCLComplete(installed,status,clean){
     await ready;
     Object.assign(r,{installed,status,clean,retired:timers.retired,elapsed:performance.now()-r.start,canceled:id!==revision});
     const safe=clean&&r.waits===r.ends;
     if(safe){await sleep();slot.remove()}
     if(!installed||status||!safe||r.max>1||r.retired!==r.ends||!r.release||
       (!r.canceled&&(r.frames.length!==limit||r.shown!==limit)))return reject(Error('Incomplete rendering or cleanup'));
     dispatchEvent(new CustomEvent('haze-retired',{detail:r}));
     resolve();
   }};
   const js=child.document.createElement('script'),url=URL.createObjectURL(code.loader);
   js.src=url;js.onload=()=>URL.revokeObjectURL(url);
   js.onerror=()=>{URL.revokeObjectURL(url);slot.remove();reject(Error('Loader unavailable'))};
   child.document.head.append(js);
 });
}
async function pump(){
 if(active)return;
 active=true;
 try{
  while(pending&&!failed){
   const job=pending;pending=null;
   if(!await eligible(job.id)||job.id!==revision)continue;
   const [w,h]=sizes[job.quality];
   const loaded=await renderer(job.quality);
   if(!await eligible(job.id)||job.id!==revision)continue;
   code=loaded;width=w;height=h;
   $('grid').textContent=width+' × '+height;
   if(canvas.width!==width){
     first=null;current=null;canvas.width=width;canvas.height=height;
     $('wipe').value='0';$('wipe').max=String(width);$('wipe').disabled=true;
     $('empty').hidden=false;$('marker').hidden=true;$('save').disabled=true;
     $('latest').textContent='Latest sample';$('time').textContent='—';$('fields').textContent='—';
   }
   receipt.wasm=code.wasm;
   $('count').textContent='0 / '+job.limit;$('progress').max=job.limit;$('progress').value=0;
   await execute(job);
   if(!failed&&!pending)say(job.id===revision?'Complete · resources released':'Stopped · resources released');
  }
 }finally{
   active=false;
   if(stopping&&!failed&&!pending)say('Stopped · resources released');
   $('pause').disabled=$('stop').disabled=true;
 }
}
function queue(){
 const limit=Number($('limit').value);
 const quality=$('quality').value;
 if(!Object.hasOwn(sizes,quality))return fail('Unsupported quality');
 if(!caps[quality].includes(limit))return fail('Invalid sample count');
 stopping=false;pending={id:++revision,limit,quality};paused=false;drag=null;
 $('pause').setAttribute('aria-pressed','false');
 $('pause').textContent='Pause';$('pause').disabled=$('stop').disabled=false;
 say(active?'Finishing pending work…':'Preparing scene…');signal();pump().catch(fail);
}
function download(blob,file){
 const a=document.createElement('a');a.download=file;a.href=URL.createObjectURL(blob);a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
$('wipe').oninput=paint;
function position(e){
 if(e.pointerId!==drag)return;
 const rect=canvas.getBoundingClientRect();
 if(rect.width<=0)return;
 $('wipe').value=String(Math.max(0,Math.min(width,Math.round((e.clientX-rect.left)*width/rect.width))));
 paint();
}
canvas.onpointerdown=e=>{
 if(!e.isPrimary||e.button!==0||drag!==null||$('wipe').disabled)return;
 canvas.setPointerCapture(e.pointerId);drag=e.pointerId;position(e);
};
canvas.onpointermove=position;
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(drag===e.pointerId)drag=null};
$('save').onclick=()=>canvas.toBlob(b=>download(b,'haze-orbit-refined.png'));
$('report').onclick=()=>download(new Blob([JSON.stringify(receipt,null,2)],{type:'application/json'}),'haze-refine.json');
$('pause').onclick=()=>{
 paused=!paused;$('pause').setAttribute('aria-pressed',String(paused));$('pause').textContent=paused?'Resume':'Pause';
 say(paused?'Pausing after current work…':'Resuming…');signal();
};
$('stop').onclick=()=>{
 $('pause').textContent='Pause';$('pause').setAttribute('aria-pressed','false');
 stopping=true;pending=null;revision++;paused=false;$('pause').disabled=$('stop').disabled=true;
 say('Stopping after current work…');signal();
};
$('reset').onclick=$('limit').onchange=queue;
$('quality').onchange=()=>{
 if(!Object.hasOwn(caps,$('quality').value))return fail('Unsupported quality');
 limits($('quality').value,$('limit').value);queue();
};
document.addEventListener('visibilitychange',()=>{
 drag=null;receipt.visibility.push([performance.now(),document.visibilityState]);
 if(receipt.visibility.length>16)receipt.visibility.shift();signal();
});
addEventListener('pageshow',e=>{if(e.persisted&&code&&!failed)queue()});
async function asset(name){
 const res=await fetch(name);check(res.ok,'Failed to load '+name);return res.arrayBuffer();
}
async function renderer(quality){
 const [w,h,tiles]=sizes[quality],filename='probe-refine';
 const spec=settings,grid=spec.grids[w];
 check(grid.frames.length===caps[quality].at(-1)&&grid.height===h&&grid.tiles===tiles,'Unknown configuration');
 if(!binaries.has(filename)){
   const [js,wasm]=await Promise.all([asset(filename+'.js'),asset(filename+'.wasm')]);
   check(await hash(js)===spec.js&&await hash(wasm)===spec.wasm,'Renderer integrity check failed');
   binaries.set(filename,{wasm:spec.wasm,program:await WebAssembly.compile(wasm),loader:new Blob([js],{type:'text/javascript'})});
 }
 return {...binaries.get(filename),frames:grid.frames};
}
async function start(){
 $('report').disabled=false;
 check(isSecureContext&&navigator.gpu,'Use a secure browser with WebGPU');
 const params=new URLSearchParams(location.search);
 const quality=params.get('quality')??'standard',samples=params.get('samples')??'8';
 check(params.getAll('quality').length<=1&&Object.hasOwn(sizes,quality),'Choose Standard, High or Ultra');
 check(params.getAll('samples').length<=1&&caps[quality].map(String).includes(samples),'Choose an available sample count for this grid');
 settings=JSON.parse(new TextDecoder().decode(await asset('refine-config.json')));
 check(settings.app==='haze-refine','Unexpected viewer');
 $('quality').value=quality;limits(quality,samples);
 $('quality').disabled=$('reset').disabled=false;queue();
}
start().catch(fail);
