// One app instance owns all pending callbacks until the port acknowledges
// shutdown. Only complete, verified frames can replace the visible image.
import {deadlines} from './deadline.mjs';
const $=id=>document.getElementById(id),canvas=document.querySelector('canvas');
const ctx=canvas.getContext('2d',{alpha:false});
let width=129,height=73;
const grids=new Map(),counts=[1,2,3,4,8,16,32,64];
const hash=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
const say=text=>$('state').textContent=text;
const sleep=()=>new Promise(r=>setTimeout(r,0));
const check=(b,text)=>{if(!b)throw Error(text)};
const receipt={variant:'Cornell Large • ordered FP32',runs:[],errors:[],visibility:[]};
let wake,revision=0,active=false,pending,paused=false,failed=false,first,current,code;
function signal(){wake?.();wake=null}
function fail(e){
 if(failed)return;
 receipt.errors.push(String(e).slice(0,200));failed=true;revision++;pending=null;signal();
 $('state').dataset.error='true';say(receipt.errors[0]+' · Reload to retry.');
 for(const id of ['reset','pause','stop','limit','size'])$(id).disabled=true;
 dispatchEvent(new CustomEvent('cornell-error',{detail:receipt.errors[0]}));
}
function paint(){
 if(!current)return;
 const n=Number($('wipe').value);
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
 if(n===1){first=img;$('wipe').value=0}
 current=img;paint();
 $('wipe').disabled=n===1;$('latest').textContent='Sample '+n;
 $('progress').value=n;$('count').textContent=n+' / '+run.limit;
 $('time').textContent=Math.round(f.ms)+' ms';
 $('elapsed').textContent=(run.frames.reduce((a,b)=>a+b.ms,0)/1000).toFixed(1)+' s';
 $('fields').textContent=(f.bytes/1048576).toFixed(2)+' MiB';
 $('adapter').textContent=run.adapter.vendor||'Hardware WebGPU';
 $('save').disabled=false;run.shown++;
 dispatchEvent(new CustomEvent('cornell-frame',{detail:run}));
}
async function eligible(id){
 while(id===revision&&(document.hidden||paused)){
   say('Paused at a sample boundary');
   await new Promise(r=>wake=r);
 }
 return id===revision;
}
function execute({id,limit}){
 return new Promise((resolve,reject)=>{
   const r={id,limit,width,height,wasm:code.wasm,parts:code.parts,frames:[],shown:0,waits:0,ends:0,max:0,start:performance.now()};
   receipt.runs.push(r);if(receipt.runs.length>10)receipt.runs.shift();
   const slot=document.createElement('iframe');
   slot.style='position:absolute;width:1px;height:1px;border:0;pointer-events:none;opacity:0';
   slot.setAttribute('aria-hidden','true');slot.tabIndex=-1;document.body.append(slot);
   const child=slot.contentWindow,timers=deadlines(child);
   let start=0,sample=-1,tile=0,ready=Promise.resolve(),skip=0;
   const progress=()=>say('Tracing sample '+(sample+1)+' of '+limit+
      (code.parts>1?' · tile '+(tile+1)+' of '+code.parts:'')+'…');
   child.runtimeTrace={adapter(a){r.adapter={...a};if(a.isFallbackAdapter!==false)fail('Hardware WebGPU required')},
     error:fail,begin(op){timers.begin();r.op=op;r.waits++;r.max=Math.max(r.max,r.waits-r.ends)},
     end(ok){timers.end(ok);r.ends++;if(!ok)fail('GPU wait failed during '+r.op)}};
   child.cornell={args:[0,0,limit],
     async next(i){
       await ready;
       if(!await eligible(id)||id!==revision)return 0;
       if(i!==sample+1||i!==r.frames.length||i>=limit){fail('Unexpected sample sequence');return 0}
       sample=i;tile=0;skip=0;progress();start=performance.now();return 1;
     },
     async more(i,j){
       const before=performance.now();
       if(i!==sample||j!==tile+1||j>=code.parts){fail('Unexpected tile sequence');return 0}
       if(!await eligible(id)||id!==revision)return 0;
       tile=j;skip+=performance.now()-before;progress();return 1;
     },
     accept(i,raw,dispatches,bytes,heap){
       const ms=performance.now()-start-skip;
       ready=(async()=>{
         check(sample===i&&tile+1===code.parts&&r.frames.length===i&&raw.length===width*height&&r.adapter,'Incomplete sample');
         check(bytes>0&&bytes<=30*1048576,'Field storage limit exceeded');
         check(dispatches===code.parts*((i+1)*code.calls-9),'Incomplete dispatch sequence');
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
     dispatchEvent(new CustomEvent('cornell-retired',{detail:r}));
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
   const next=grids.get(job.width);
   if(!await eligible(job.id)||job.id!==revision)continue;
   if(!next.program){
     const [bytes,loader]=await Promise.all([asset(next.prefix+'.wasm'),asset(next.prefix+'.js')]);
     check(await hash(bytes)===next.wasm&&await hash(loader)===next.js,'Renderer integrity check failed');
     next.program=await WebAssembly.compile(bytes);
     next.loader=new Blob([loader],{type:'text/javascript'});
   }
   if(!await eligible(job.id)||job.id!==revision)continue;
   code=next;receipt.wasm=next.wasm;
   if(width!==job.width){
     width=job.width;height=next.height;canvas.width=width;canvas.height=height;
     first=current=null;$('wipe').max=width;$('wipe').value=0;$('wipe').disabled=$('save').disabled=true;
     $('latest').textContent='Current sample';$('grid').textContent=width+' × '+height;
     for(const key of ['time','elapsed','fields'])$(key).textContent='—';
   }
   $('count').textContent='0 / '+job.limit;$('progress').max=job.limit;$('progress').value=0;
   await execute(job);
   if(!failed&&!pending)say(job.id===revision?'Complete · resources released':'Stopped · resources released');
  }
 }finally{active=false;$('pause').disabled=$('stop').disabled=true}
}
function queue(){
 if(failed)return;
 const limit=Number($('limit').value),grid=Number($('size').value),next=grids.get(grid);
 if(!next||!counts.includes(limit)||limit>next.frames.length)return fail('Invalid rendering preset');
 pending={id:++revision,limit,width:grid};paused=false;
 $('pause').textContent='Pause';$('pause').disabled=$('stop').disabled=false;
 say(active?'Finishing pending work…':'Preparing scene…');signal();pump().catch(fail);
}
function download(blob,file){
 const a=document.createElement('a');a.download=file;a.href=URL.createObjectURL(blob);a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
$('wipe').oninput=paint;
$('save').onclick=()=>canvas.toBlob(b=>download(b,'cornell-large.png'));
$('report').onclick=()=>download(new Blob([JSON.stringify(receipt,null,2)],{type:'application/json'}),'cornell.json');
$('pause').onclick=()=>{
 paused=!paused;$('pause').textContent=paused?'Resume':'Pause';
 say(paused?'Pausing after current work…':'Resuming…');signal();
};
$('stop').onclick=()=>{
 pending=null;revision++;paused=false;$('pause').disabled=$('stop').disabled=true;
 say('Stopping after current work…');signal();
};
$('reset').onclick=$('limit').onchange=queue;
$('size').onchange=()=>{
 const grid=Number($('size').value),next=grids.get(grid),old=Number($('limit').value);
 if(!next)return fail('Unknown rendering grid');
 const choices=counts.filter(n=>n<=next.frames.length);
 $('limit').replaceChildren(...choices.map(n=>new Option(String(n),String(n))));
 $('limit').value=String(choices.includes(old)?old:4);
 $('tip').textContent=grid===516?'Ultra traces five tiles per sample. The image updates after all five finish. Start with four samples for a quick preview.':
    'Each new setting restarts the same camera and seed sequence.';
 queue();
};
document.addEventListener('visibilitychange',()=>{
 receipt.visibility.push([performance.now(),document.visibilityState]);
 if(receipt.visibility.length>16)receipt.visibility.shift();signal();
});
addEventListener('pageshow',e=>{if(e.persisted&&code&&!failed)queue()});
async function asset(name){
 const res=await fetch(name);check(res.ok,'Failed to load '+name);return res.arrayBuffer();
}
async function start(){
 $('report').disabled=false;
 check(isSecureContext&&navigator.gpu,'Use a secure browser with WebGPU');
 const spec=JSON.parse(new TextDecoder().decode(await asset('config.json')));
 function register(grid,h,parts,prefix,label,info){
   const max=grid===129?4:grid===258?64:32;
   check(info.frames.length>=4&&info.frames.length<=max&&counts.includes(info.frames.length)&&
      [info.js,info.wasm,...info.frames].every(s=>/^[a-f0-9]{64}$/.test(s)),'Invalid rendering contract');
   grids.set(grid,{js:info.js,wasm:info.wasm,frames:info.frames,height:h,parts,prefix,calls:grid===129?16509:16649});
   if(grid!==129)$('size').add(new Option(label+' · '+grid+' × '+h,String(grid)));
 }
 register(129,73,1,'probe','Standard',spec);
 register(258,146,1,'high','High',spec.high);
 if(spec.ultra)register(516,292,5,'ultra','Ultra',spec.ultra);
 $('size').value='129';
 $('limit').disabled=$('reset').disabled=$('size').disabled=false;
 $('size').onchange();
}
start().catch(fail);
