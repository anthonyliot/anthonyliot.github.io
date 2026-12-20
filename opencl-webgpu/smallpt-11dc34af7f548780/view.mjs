// Each run owns a fresh Emscripten realm. Only a verified retirement can
// release that realm and start the latest requested settings.
import {deadlines} from './deadline.mjs';
const $=id=>document.getElementById(id);
const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d',{alpha:false});
const sha=async a=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',a)),v=>v.toString(16).padStart(2,'0')).join('');
const say=s=>$('state').textContent=s;
const programs=new Map();
const trace={runs:[],errors:[],hidden:0,visible:0,started:Date.now()};
const signal=()=>{wake?.();wake=null};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let cfg,presets,active=false,pending,selected,wake,paused=false,revision=0,pointer,failed=false;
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
 for(const control of document.querySelectorAll('aside button,aside select'))control.disabled=true;
 dispatchEvent(new CustomEvent('transport-error',{detail:trace.errors[0]}));
}
const limits=[1,2,4,8,16,32,64];
function closeUp([,depth,material,pose]){
 return depth===2&&material===3&&pose===24;
}
function syncQuality(){
 const count=$('samples'),max=selected.hashes.length;
 if(Number(count.value)>max)count.value=String(max);
 for(const option of count.options)option.disabled=Number(option.value)>max;
 for(const [key,[width,n]] of Object.entries(presets)){
   const active=closeUp(selected.args)&&selected.args[0]===width&&Number(count.value)===n;
   $(key).setAttribute('aria-pressed',String(active));
 }
}
function initializePresets(){
 const tiled=cfg.cases.some(c=>c.args[0]===512);
 if(tiled!==Boolean(cfg.ultra)||tiled!==Boolean(cfg.loaders.ultra))throw Error('Incomplete Ultra package');
 const seen=new Set();
 for(const {args,hashes} of cfg.cases){
   if(!Array.isArray(args)||args.length!==4||!args.every(Number.isInteger)||
      ![64,128,256,512].includes(args[0])||!Array.isArray(hashes)||
      ![8,16,32,64].includes(hashes.length)||seen.has(args.join())||
      (args[0]===512&&(!closeUp(args)||hashes.length!==64)))
     throw Error('Invalid scene contract');
   seen.add(args.join());
 }
 presets={standard:[64,8],high:[tiled?256:128,32],ultra:[tiled?512:256,64]};
 for(const [key,[width,n]] of Object.entries(presets)){
   if(!cfg.cases.some(c=>closeUp(c.args)&&c.args[0]===width&&c.hashes.length>=n))
     throw Error('Unavailable preset');
   $(key).querySelector('span').textContent=width+' × '+(width*9/16);
 }
}
function preset(key){
 const [width,n]=presets[key];
 options(true,width);$('samples').value=String(n);queue();
}
function options(first=false,width){
 let cases=cfg.cases;
 const adjustments=[];
 const preferred=[width??(matchMedia('(max-width:850px)').matches?64:128),2,3,24];
 for(const [id,col,label] of fields){
   const field=$(id),old=first?preferred[col]:Number(field.value);
   const keys=[...new Set(cases.map(c=>c.args[col]))].sort((a,b)=>a-b);
   field.replaceChildren(...keys.map(k=>new Option(label(k),k)));
   field.value=keys.includes(old)?old:keys.includes(preferred[col])?preferred[col]:keys.at(-1);
   if(!first&&Number(field.value)!==old)
     adjustments.push(({pose:'camera',depth:'bounces',width:'resolution'})[id]+' → '+label(Number(field.value)));
   field.disabled=keys.length===1;
   cases=cases.filter(c=>c.args[col]===Number(field.value));
   field.onchange=()=>{options();queue(true)};
 }
 selected=cases[0];
 const max=selected.hashes.length;
 if(!first&&Number($('samples').value)>max)adjustments.push('samples per pixel → '+max);
 $('availability').textContent=adjustments.length?'Adjusted for this scene · '+adjustments.join(' · '):
   'Up to '+max+' samples per pixel for this view.';
}
function queue(adapt=false){
 if(failed||!selected)return;
 syncQuality();
 if(!limits.includes(Number($('samples').value)))return fail('Invalid sample count');
 pending={id:++revision,choice:selected,limit:Number($('samples').value),adapt};
 paused=false;$('pause').textContent='Pause';$('pause').disabled=$('stop').disabled=false;
 say(active?'Finishing current work…':'Preparing scene…');
 signal();pump().catch(fail);
}
async function ready(id,band=false){
 while(id===revision&&(paused||document.hidden)){
   say(band?'Paused at a band boundary':'Paused at a sample boundary');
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
   const tiled=w===512,bands=tiled?4:1;
   const module=programs.get(tiled?'ultra':limit>8?'refine':'probe');
   if(!module||limit>choice.hashes.length)return reject(Error('Unsupported scene and sample count'));
   const {program,wasm,loader}=module;
   const r={id,preview,limit,wasm,args:choice.args,frames:[],bands,tiles:0,waits:0,ends:0,max:0,start:performance.now()};
   trace.runs.push(r);if(trace.runs.length>12)trace.runs.shift();
   const slot=document.createElement('iframe');
   slot.style='position:absolute;width:1px;height:1px;border:0;pointer-events:none;opacity:0';
   slot.setAttribute('aria-hidden','true');slot.tabIndex=-1;document.body.append(slot);
   const realm=slot.contentWindow;
   let sample=-1,band=0,start,ms=0,work=Promise.resolve();
   const timers=deadlines(realm);
   realm.runtimeTrace={adapter:a=>{
     r.adapter={...a};if(a.isFallbackAdapter!==false)fail('Hardware WebGPU required');
   },begin:op=>{timers.begin();r.operation=op;r.waits++;r.max=Math.max(r.max,r.waits-r.ends)},end:ok=>{timers.end(ok);r.ends++;if(!ok)fail('GPU wait failed during '+r.operation+' after '+r.frames.length+' samples')},error:fail};
   realm.paths={args:tiled?[w,d,m,x,0,limit,72]:[w,d,m,x,0,limit],
     async next(i){
       await work;
       if(!await ready(id)||id!==revision)return 0;
       if(i!==sample+1||i!==r.frames.length||i>=limit){fail('Unexpected sample sequence');return 0}
       sample=i;band=0;ms=0;
       say(preview?'Rendering interaction preview…':'Tracing sample '+(i+1)+' of '+limit+'…');
       start=performance.now();return 1;
     },
     async tile(i,t,count){
       // One callback before each band. Yield to input and suspension here,
       // without publishing partial images or retaining an extra pixel buffer.
       if(!tiled||i!==sample||i!==r.frames.length||count!==bands||t!==band||t>=bands){
         fail('Unexpected band sequence');return 0;
       }
       if(t)ms+=performance.now()-start;
       await sleep(0);
       if(!await ready(id,true)||id!==revision)return 0;
       band++;r.tiles++;
       say('Tracing sample '+(i+1)+' of '+limit+' · band '+band+' of '+bands);
       start=performance.now();return 1;
     },
     frame(i,raw,dispatches,bytes,heap){
       ms+=performance.now()-start;
       work=(async()=>{
         const hash=await sha(raw);
         if(i!==sample||i!==r.frames.length||(tiled&&band!==bands)||
             hash!==choice.hashes[i]||raw.length!==w*h||!r.adapter)
           throw Error('Unexpected output at sample '+(i+1));
         r.frames.push({i,hash,ms,dispatches,bytes,heap,readback:raw.byteLength+bands*4});
         // Hash completed work immediately. Hold its immutable copy while
         // hidden. A superseding selection or stop wakes and discards it.
         if(await ready(id)&&id===revision&&!document.hidden)show(raw,w,h,r);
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
     if(!installed||status||!retired||r.deadlines!==r.ends||r.max>1||!r.release||(!r.canceled&&(r.frames.length!==limit||(tiled&&r.tiles!==limit*bands))))
       return reject(Error('Incomplete execution or cleanup'));
     resolve();
   }};
   // Job changes and reset must also work after the network goes away.
   const js=realm.document.createElement('script');
   const url=URL.createObjectURL(loader);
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
 paused=!paused;$('pause').textContent=paused?'Resume':'Pause';if(paused)say('Pausing after current work…');signal();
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
 if(failed||!selected||!down||e.pointerId!==down.id||Math.abs(e.clientX-down.x)<24)return;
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
 initializePresets();
 for(const [key,wasm] of [['probe',cfg.wasm],['refine',cfg.refined],...(cfg.ultra?[['ultra',cfg.ultra]]:[])]){
   const source=await (await fetch(key+'.js')).arrayBuffer();
   if(await sha(source)!==cfg.loaders[key])throw Error('Wrong runtime loader');
   const bytes=await (await fetch(key+'.wasm')).arrayBuffer();
   if(await sha(bytes)!==wasm)throw Error('Wrong renderer binary');
   programs.set(key,{wasm,program:await WebAssembly.compile(bytes),loader:new Blob([source],{type:'text/javascript'})});
 }
 for(const key of Object.keys(presets)){
   $(key).onclick=()=>preset(key);$(key).disabled=false;
 }
 $('samples').disabled=$('reset').disabled=false;
 const key=new URLSearchParams(location.search).get('quality');
 if(Object.hasOwn(presets,key))preset(key);
 else{options(true);queue()}
}catch(e){fail(e)}
