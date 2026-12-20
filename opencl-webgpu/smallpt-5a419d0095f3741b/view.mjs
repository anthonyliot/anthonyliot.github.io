// Each run owns a fresh Emscripten realm. Only a verified retirement can
// release that realm and start the latest requested settings.
import {deadlines} from './deadline.mjs';
const $=id=>document.getElementById(id);
const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d',{alpha:false});
const sha=async a=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',a)),v=>v.toString(16).padStart(2,'0')).join('');
const say=s=>$('state').textContent=s;
const loaders=new Map();
const trace={runs:[],errors:[],hidden:0,visible:0,started:Date.now()};
const signal=()=>{wake?.();wake=null};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let cfg,compiled,refined,active=false,pending,selected,wake,paused=false,revision=0,pointer,failed=false;
const materials=['Diffuse','Mirror','Glass','Mirror + glass'];
const fields=[
 ['material',2,x=>materials[x]],['pose',3,x=>x===24?'Close-up':x?'Shift right':'Wide'],
 ['depth',1,x=>x||'Direct only'],['width',0,x=>x+' × '+x*9/16]
];
function fail(e){
 if(failed)return;
 failed=true;revision++;pending=null;signal();
 trace.errors.push(String(e).slice(0,220));
 $('state').className='warn';say(trace.errors[0]+' · Reload to retry.');
 for(const b of ['reset','stop','pause'])$(b).disabled=true;
 dispatchEvent(new CustomEvent('transport-error',{detail:trace.errors[0]}));
}
const presets={standard:[64,8],high:[128,32],ultra:[256,64]};
function syncQuality(){
 const extended=selected.hashes.length===64;
 const count=$('samples');
 if(!extended && Number(count.value)>8)count.value='8';
 for(const option of count.options)option.disabled=Number(option.value)>selected.hashes.length;
 for(const [key,[width,n]] of Object.entries(presets)){
   const active=extended && selected.args[0]===width && Number(count.value)===n;
   $(key).setAttribute('aria-pressed',String(active));
 }
}
function preset(key){
 const [width,n]=presets[key];
 options(true,width);$('samples').value=String(n);queue();
}
function options(first=false,width){
 let cases=cfg.cases;
 const preferred=[width??(matchMedia('(max-width:850px)').matches?64:128),2,3,24];
 for(const [id,col,label] of fields){
   const field=$(id),old=first?preferred[col]:Number(field.value);
   const keys=[...new Set(cases.map(c=>c.args[col]))].sort((a,b)=>a-b);
   field.replaceChildren(...keys.map(k=>new Option(label(k),k)));
   field.value=keys.includes(old)?old:keys.includes(preferred[col])?preferred[col]:keys.at(-1);
   field.disabled=keys.length===1;
   cases=cases.filter(c=>c.args[col]===Number(field.value));
   field.onchange=()=>{options();queue(true)};
 }
 selected=cases[0];
}
function queue(adapt=false){
 if(failed||!selected)return;
 syncQuality();
 if(![1,2,4,8,16,32,64].includes(Number($('samples').value)))return fail('Invalid sample count');
 pending={id:++revision,choice:selected,limit:Number($('samples').value),adapt};
 paused=false;$('pause').textContent='Pause';$('pause').disabled=$('stop').disabled=false;
 say(active?'Finishing the current sample…':'Preparing scene…');
 signal();pump().catch(fail);
}
async function ready(id){
 while(id===revision&&(paused||document.hidden)){
   say('Paused at a sample boundary');
   await new Promise(r=>wake=r);
 }
 return id===revision;
}
async function pump(){
 if(active)return;
 active=true;
 try{
   while(pending&&!failed){
     const job=pending;pending=null;
     const {id,choice,limit,adapt}=job;
     if(adapt){
       await sleep(110);
       const low=cfg.cases.find(c=>c.args[0]===64&&c.args.slice(1).every((v,i)=>v===choice.args[i+1]));
       if(choice.args[0]>64&&low&&await ready(id))await run(id,low,1,true);
     }
     if(await ready(id))await run(id,choice,limit,false);
   }
   if(!failed){
     $('pause').disabled=$('stop').disabled=true;
     const last=trace.runs.at(-1);
     say((last?.id===revision?'Verified':'Stopped')+' · Resources released');
     dispatchEvent(new CustomEvent('transport-idle',{detail:last}));
   }
 }finally{active=false}
}
function show(raw,w,h,run){
 const image=ctx.createImageData(w,h);
 for(let p=0;p<raw.length;p++){
   const v=raw[p],j=4*((h-1-Math.floor(p/w))*w+p%w);
   image.data[j]=v&255;image.data[j+1]=v>>>8&255;image.data[j+2]=v>>>16&255;image.data[j+3]=255;
 }
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 ctx.putImageData(image,0,0);canvas.hidden=false;$('still').hidden=true;
 const {frames,limit,preview,adapter}=run;
 const n=frames.length,{ms,bytes,readback,dispatches}=frames.at(-1),total=frames.reduce((a,b)=>a+b.ms,0);
 $('badge').textContent=(preview?'Preview · ':'')+w+' × '+h+' · '+materials[run.args[2]];
 $('meter').max=limit;$('meter').value=n;
 $('count').textContent=n+' / '+limit;$('time').textContent=Math.round(ms)+' ms';
 $('rate').textContent=(1000*n/total).toFixed(2);$('total').textContent=(total/1000).toFixed(2)+' s';
 $('facts').textContent=(adapter.vendor||'Hardware WebGPU')+' · '+dispatches.toLocaleString()+' dispatches per sample · '+(bytes/1048576).toFixed(2)+' MiB fields · '+readback.toLocaleString()+' bytes read per sample';
 $('save').disabled=false;
 dispatchEvent(new CustomEvent('transport-frame',{detail:run}));
}
function run(id,choice,limit,preview){
 return new Promise((resolve,reject)=>{
   const [w,d,m,x]=choice.args,h=w*9/16;
   const extended=limit>8;
   if(limit>choice.hashes.length)return reject(Error('Unsupported scene and sample count'));
   const program=extended?refined:compiled;
   const r={id,preview,limit,wasm:extended?cfg.refined:cfg.wasm,args:choice.args,frames:[],waits:0,ends:0,max:0,start:performance.now()};
   trace.runs.push(r);if(trace.runs.length>12)trace.runs.shift();
   const slot=document.createElement('iframe');
   slot.style='position:absolute;width:1px;height:1px;border:0;pointer-events:none;opacity:0';
   slot.setAttribute('aria-hidden','true');slot.tabIndex=-1;document.body.append(slot);
   const realm=slot.contentWindow;
   let start,work=Promise.resolve();
   const timers=deadlines(realm);
   realm.runtimeTrace={adapter:a=>{
     r.adapter={...a};if(a.isFallbackAdapter!==false)fail('Hardware WebGPU required');
   },begin:op=>{timers.begin();r.operation=op;r.waits++;r.max=Math.max(r.max,r.waits-r.ends)},end:ok=>{timers.end(ok);r.ends++;if(!ok)fail('GPU wait failed during '+r.operation+' after '+r.frames.length+' samples')},error:fail};
   realm.paths={args:[w,d,m,x,0,limit],
     async next(i){
       await work;
       if(!await ready(id)||id!==revision)return 0;
       say(preview?'Rendering interaction preview…':'Tracing sample '+(i+1)+' of '+limit+'…');
       start=performance.now();return 1;
     },
     frame(i,raw,dispatches,bytes,heap){
       const ms=performance.now()-start;
       work=(async()=>{
         const hash=await sha(raw);
         if(i!==r.frames.length||hash!==choice.hashes[i]||raw.length!==w*h||!r.adapter)
           throw Error('Unexpected output at sample '+(i+1));
         r.frames.push({i,hash,ms,dispatches,bytes,heap,readback:raw.byteLength+4});
         // Hash completed work immediately. Hold its immutable copy while
         // hidden. A superseding selection or stop wakes and discards it.
         if(id===revision&&(!document.hidden||await ready(id))&&id===revision&&!document.hidden)
           show(raw,w,h,r);
         await sleep(0);
       })().catch(fail);
     }};
   realm.addEventListener('error',e=>fail(e.message));
   realm.addEventListener('unhandledrejection',e=>fail(e.reason));
   realm.Module={instantiateWasm(imports,accept){
     WebAssembly.instantiate(program,imports).then(instance=>accept(instance,program)).catch(reject);return {};
   },print:s=>{
     if(s.startsWith('PASS '))r.release=s;
     if(s.startsWith('pool '))r.pool=s;
   },printErr:fail,onAbort:reject,
   async onOpenCLComplete(installed,status,clean){
     await work;
     Object.assign(r,{installed,status,clean,deadlines:timers.retired,elapsed:performance.now()-r.start,canceled:id!==revision});
     // Even a rejected command may retire cleanly. Only detach after
     // the runtime confirms retirement and the last wait has returned.
     const retired=clean&&r.waits===r.ends;
     if(retired){await sleep(0);slot.remove()}
     if(!installed||status||!retired||r.deadlines!==r.ends||r.max>1||!r.release||(!r.canceled&&r.frames.length!==limit))
       return reject(Error('Incomplete execution or cleanup'));
     resolve();
   }};
   // Job changes and reset must also work after the network goes away.
   const js=realm.document.createElement('script');
   const url=URL.createObjectURL(loaders.get(extended?'refine':'probe'));
   js.src=url;
   js.onload=()=>URL.revokeObjectURL(url);
   js.onerror=()=>{URL.revokeObjectURL(url);slot.remove();reject(Error('Loader unavailable'))};
   realm.document.head.append(js);
 });
}
function download(url,ext){
 const link=document.createElement('a');link.download='SmallptGPU.'+ext;link.href=url;link.click();
}
$('report').onclick=()=>{
 const u=URL.createObjectURL(new Blob([JSON.stringify(trace,null,2)],{type:'application/json'}));
 download(u,'json');setTimeout(()=>URL.revokeObjectURL(u),1500);
};
$('save').onclick=()=>download(canvas.toDataURL(),'png');
$('samples').onchange=()=>queue();
$('pause').onclick=()=>{
 paused=!paused;$('pause').textContent=paused?'Resume':'Pause';if(paused)say('Pausing after the current sample…');signal();
};
$('reset').onclick=()=>queue();
$('stop').onclick=()=>{pending=null;++revision;signal();say('Releasing resources…')};
$('stage').onpointerdown=e=>{
 if(!e.isPrimary||pointer){pointer=null;return}
 pointer={id:e.pointerId,x:e.clientX};
 if(e.isTrusted)$('stage').setPointerCapture(e.pointerId);
};
$('stage').onpointercancel=$('stage').onlostpointercapture=()=>pointer=null;
$('stage').onpointerup=e=>{
 const down=pointer;pointer=null;
 if(!selected||!down||e.pointerId!==down.id||Math.abs(e.clientX-down.x)<24)return;
 const pose=$('pose'),n=pose.options.length;
 if(n>1){pose.selectedIndex=(pose.selectedIndex+(e.clientX>down.x?1:-1)+n)%n;options();queue(true)}
};
document.addEventListener('visibilitychange',()=>{
 pointer=null;trace[document.hidden?'hidden':'visible']++;signal();
});
addEventListener('pagehide',e=>{pointer=null;if(!e.persisted){pending=null;++revision}signal()});
addEventListener('pageshow',signal);
try{
 if(!navigator.gpu||!isSecureContext)throw Error('Secure WebGPU unavailable');
 cfg=await (await fetch('config.json')).json();trace.wasm=cfg.wasm;
 for(const key of ['probe','refine']){
   const source=await (await fetch(key+'.js')).arrayBuffer();
   if(await sha(source)!==cfg.loaders[key])throw Error('Wrong runtime loader');
   loaders.set(key,new Blob([source],{type:'text/javascript'}));
 }
 const bytes=await (await fetch('probe.wasm')).arrayBuffer();
 if(await sha(bytes)!==cfg.wasm)throw Error('Wrong binary');
 compiled=await WebAssembly.compile(bytes);
 const extra=await (await fetch('refine.wasm')).arrayBuffer();
 if(await sha(extra)!==cfg.refined)throw Error('Wrong refinement binary');
 refined=await WebAssembly.compile(extra);
 for(const key of Object.keys(presets))$(key).onclick=()=>preset(key);
 const key=new URLSearchParams(location.search).get('quality');
 if(Object.hasOwn(presets,key))preset(key);
 else{options(true);queue()}
}catch(e){fail(e)}
