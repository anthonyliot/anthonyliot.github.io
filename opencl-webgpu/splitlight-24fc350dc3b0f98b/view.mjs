// Each run owns a fresh Emscripten realm. Only a verified retirement can
// release that realm and start the latest requested settings.
import {deadlines} from './deadline.mjs';
const $=id=>document.getElementById(id);
const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d',{alpha:false});
const sha=async a=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',a)),v=>v.toString(16).padStart(2,'0')).join('');
const say=s=>$('state').textContent=s;
const trace={runs:[],errors:[],hidden:0,visible:0,started:Date.now()};
const signal=()=>{wake?.();wake=null};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let cfg,compiled,active=false,pending,selected,wake,paused=false,revision=0,pointer,failed=false;
const materials=['Diffuse','Mirror','Glass','Mirror + glass'];
const fields=[
 ['pose',3,x=>x===24?'Close-up':x?'Shift right':'Wide'],
 ['width',0,x=>({64:'Compact',128:'Standard',192:'High',256:'Ultra',512:'Max'})[x]+' · '+x+' × '+x*9/16]
];
function fail(e){
 if(failed)return;
 failed=true;revision++;pending=null;signal();
 trace.errors.push(String(e).slice(0,220));
 $('state').className='warn';say(trace.errors[0]+' · Reload to retry.');
 for(const b of ['reset','stop','pause'])$(b).disabled=true;
 dispatchEvent(new CustomEvent('transport-error',{detail:trace.errors[0]}));
}
function options(first=false){
 let cases=cfg.cases;
 const preferred=[matchMedia('(max-width:850px)').matches?64:128,2,3,0];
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
 const samples=$('samples'),limit=selected.hashes.length,old=Number(samples.value);
 samples.replaceChildren(...[1,2,4,8].filter(n=>n<=limit).map(n=>new Option(n,n)));
 samples.value=Math.min(old,limit);
}
function queue(adapt=false){
 if(failed||!selected)return;
 const limit=Number($('samples').value);
 if(![1,2,4,8].includes(limit)||limit>selected.hashes.length)return fail('Unavailable sample count');
 pending={id:++revision,choice:selected,limit,adapt};
 paused=false;$('pause').textContent='Pause';$('pause').disabled=$('stop').disabled=false;
 say(active?'Finishing the current band…':'Preparing scene…');
 signal();pump().catch(fail);
}
async function ready(id){
 while(id===revision&&(paused||document.hidden)){
   say('Paused at a band boundary');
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
     for(const bar of $('bands').children)bar.classList.remove('active');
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
   const bands=w===512?4:3;
   $('bands').replaceChildren(...Array.from({length:bands},()=>document.createElement('i')));
   const r={id,preview,limit,args:choice.args,frames:[],waits:0,ends:0,max:0,start:performance.now()};
   trace.runs.push(r);if(trace.runs.length>12)trace.runs.shift();
   const slot=document.createElement('iframe');
   slot.style='position:absolute;width:1px;height:1px;border:0;pointer-events:none;opacity:0';
   slot.setAttribute('aria-hidden','true');slot.tabIndex=-1;document.body.append(slot);
   const realm=slot.contentWindow;
   let start,work=Promise.resolve();
   const deadlinesForRun=deadlines(realm);
   realm.runtimeTrace={adapter:a=>{
     r.adapter={...a};if(a.isFallbackAdapter!==false)fail('Hardware WebGPU required');
   },begin:()=>{deadlinesForRun.begin();r.waits++;r.max=Math.max(r.max,r.waits-r.ends)},end:ok=>{deadlinesForRun.end(ok);r.ends++;if(!ok)fail('GPU wait failed')},error:fail};
   realm.paths={args:[w,d,m,x,0,limit],
     async tile(i,t,n){
       if(n!==bands||t!==(i%2?bands-1-r.band:r.band))throw Error('Unexpected band');
       r.band++;
       if(!await ready(id))return 0;
       for(const [index,bar] of [...$('bands').children].entries())bar.classList.toggle('active',index===t);
       say('Tracing sample '+(i+1)+' of '+limit+' · band '+r.band+' of '+bands);
       return id===revision?1:0;
     },
     async next(i){
       await work;
       r.band=0;
       if(!await ready(id)||id!==revision)return 0;
       say(preview?'Rendering interaction preview…':'Tracing sample '+(i+1)+' of '+limit+'…');
       start=performance.now();return 1;
     },
     frame(i,raw,dispatches,bytes,heap){
       const ms=performance.now()-start;
       work=(async()=>{
         const hash=await sha(raw);
         if(r.band!==bands||i!==r.frames.length||hash!==choice.hashes[i]||raw.length!==w*h||!r.adapter)
           throw Error('Unexpected output at sample '+(i+1));
         r.frames.push({i,hash,ms,dispatches,bytes,heap,readback:raw.byteLength+4*bands});
         // Visibility can change during the last band or its digest. The host
         // supplied a private HEAPU32.slice. Keep this one completed sample
         // until visible, or discard presentation on Stop, Reset or page exit.
         if(await ready(id)&&id===revision)show(raw,w,h,r);
         await sleep(0);
       })().catch(fail);
     }};
   realm.addEventListener('error',e=>fail(e.message));
   realm.addEventListener('unhandledrejection',e=>fail(e.reason));
   realm.Module={instantiateWasm(imports,accept){
     WebAssembly.instantiate(compiled,imports).then(instance=>accept(instance,compiled)).catch(reject);return {};
   },print:s=>{
     if(s.startsWith('PASS '))r.release=s;
     if(s.startsWith('pool '))r.pool=s;
   },printErr:fail,onAbort:reject,
   async onOpenCLComplete(installed,status,clean){
     await work;
     Object.assign(r,{installed,status,clean,deadlines:deadlinesForRun.retired,elapsed:performance.now()-r.start,canceled:id!==revision});
     if(!installed||status||!clean||r.waits!==r.ends||r.deadlines!==r.ends||r.max>1||!r.release||(!r.canceled&&r.frames.length!==limit))
       return reject(Error('Incomplete execution or cleanup'));
     await sleep(0);slot.remove();resolve();
   }};
   const js=realm.document.createElement('script');js.integrity='sha256-R9NhwJWZh09lazkrYXT6nabHpeW1Mm31Q4sgV8ZRY6Q=';
   js.src=new URL('probe.js',import.meta.url).href;
   js.onerror=()=>reject(Error('Loader unavailable'));realm.document.head.append(js);
 });
}
function download(url,ext){
 const link=document.createElement('a');link.download='Splitlight.'+ext;link.href=url;link.click();
}
$('report').onclick=()=>{
 const u=URL.createObjectURL(new Blob([JSON.stringify(trace,null,2)],{type:'application/json'}));
 download(u,'json');setTimeout(()=>URL.revokeObjectURL(u),1500);
};
$('save').onclick=()=>download(canvas.toDataURL(),'png');
$('samples').onchange=()=>queue();
$('pause').onclick=()=>{
 paused=!paused;$('pause').textContent=paused?'Resume':'Pause';if(paused)say('Pausing after this band…');signal();
};
$('reset').onclick=()=>{pointer=null;queue()};
$('stop').onclick=()=>{pointer=null;pending=null;++revision;signal();say('Releasing resources…')};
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
 const menu=cfg.cases.map(c=>[...c.args,c.hashes.length]);
 if(JSON.stringify(menu)!=='[[64,2,3,0,8],[128,2,3,0,8],[192,2,3,0,8],[256,2,3,0,8],[512,2,3,0,8],[64,2,3,12,8]]')throw Error('Invalid rendering options');
 const bytes=await (await fetch('probe.wasm')).arrayBuffer();
 if(await sha(bytes)!==cfg.wasm)throw Error('Wrong binary');
 compiled=await WebAssembly.compile(bytes);
 options(true);queue();
}catch(e){fail(e)}
