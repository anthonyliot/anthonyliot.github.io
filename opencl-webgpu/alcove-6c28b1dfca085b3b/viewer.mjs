// Exactly one host owns Asyncify. A view change only replaces a pending
// request. The next pass always starts at zero for a new generation.
const $=id=>document.getElementById(id),canvas=document.querySelector('canvas');
const query=new URL(location.href).searchParams;
const ultra=query.get('size')==='1024',stem=ultra?'ultra':'alcove';
canvas.width=ultra?1024:512;canvas.height=ultra?640:320;
$('grid').textContent=canvas.width+' × '+canvas.height;
$('size').value=String(canvas.width);
const ctx=canvas.getContext('2d',{alpha:false}),w=canvas.width,h=canvas.height;
const state=text=>$('state').textContent=text;
const emit=(name,detail)=>dispatchEvent(new CustomEvent('alcove-'+name,{detail}));
const stats={experimental:true,grid:[w,h],start:Date.now(),frames:0,samples:0,discarded:0,dispatches:0,
  suspensions:0,waits:0,ends:0,max:0,bytes:16*(w*h+1),readback:0,recent:[],errors:[]};
const requested=Number(query.get('view'));
let replacement=null;
let view=query.has('view')&&Number.isInteger(requested)&&requested>=0&&requested<21?requested:10,pass=0,generation=0,ready,ticket,issued,drag,touring=false,paused=false,step=1;
let nextPan=0,closed=false,retired=false;
function stop(){
  closed=true;drag=null;cancelAnimationFrame(ticket);
  for(const el of document.querySelectorAll('.controls button,select,input'))el.disabled=true;
  const finish=ready;ready=null;finish?.(-1);
}
function fail(e){
  if(!stats.errors.length){
    stats.errors.push(String(e).slice(0,220));state(stats.errors[0]+' · Reload to try again.');
    emit('error',stats.errors[0]);
  }
  stop();
}
function complete(installed,status,clean){
  if(retired)return;
  retired=true;stop();Object.assign(stats,{installed,status,clean,elapsed:Date.now()-stats.start});
  if(!installed||status||!clean||stats.max>1||stats.ends!==stats.waits||!stats.adapter)
    fail('The OpenCL session did not retire cleanly');
  if(stats.errors.length)return;
  state('Stopped · GPU resources released.');emit('idle',structuredClone(stats));
  if(replacement){
    location.replace('index.html?size='+replacement+'&view='+view);
    return;
  }
  $('stop').disabled=false;$('stop').textContent='Start';
}
function info(){
  $('pan').value=String(view%7);$('number').textContent=(view%7+1)+' / 7';
  $('light').value=String(Math.floor(view/7));
  for(const [id,flag,text] of [['tour',touring,'Stop tour'],['pause',paused,'Resume']]){
    $(id).setAttribute('aria-pressed',String(flag));$(id).textContent=flag?text:id==='tour'?'Play':'Pause';
  }
  if(closed)return;
  state(paused?'Paused · Resume to continue.':pass===4?'WebGPU · Refinement complete.':'Rendering on WebGPU…');
}
function wake(){
  cancelAnimationFrame(ticket);
  if(!ready||closed||document.hidden||paused||(pass===4&&!touring))return;
  ticket=requestAnimationFrame(now=>{
    if(!ready||closed||document.hidden||paused)return;
    if(pass===4){
      if(!touring)return;
      if(now<nextPan)return wake();
      if(view%7===6)step=-1;if(view%7===0)step=1;
      view+=step;pass=0;generation++;info();
    }
    issued={generation,command:view*4+pass};
    const submit=ready;ready=null;submit(issued.command);
  });
}
function change(id){
  if(closed||!Number.isInteger(id)||id<0||id>=21)return;
  view=id;pass=0;++generation;touring=false;paused=false;info();wake();
}
$('size').onchange=()=>{
  if(closed||!['512','1024'].includes($('size').value)||+$('size').value===w)return;
  replacement=$('size').value;
  state('Releasing the current grid…');stop();
};
info();
$('tour').onclick=()=>{touring=!touring;paused=false;nextPan=0;info();wake()};
$('pause').onclick=()=>{paused=!paused;drag=null;info();wake()};
$('reset').onclick=()=>{drag=null;step=1;change(10)};
$('stop').onclick=()=>{
  if(retired)return location.reload();
  state('Finishing the current sample…');stop();
};
$('pan').oninput=e=>change(view-view%7+Number(e.target.value));
$('light').onchange=e=>change(7*Number(e.target.value)+view%7);
canvas.onpointerdown=e=>{
  if(closed||drag||!e.isPrimary)return;
  drag={id:e.pointerId,x:e.clientX,base:view};
  if(e.isTrusted)canvas.setPointerCapture(e.pointerId);
  touring=false;info();wake();
};
canvas.onpointermove=e=>{
  if(e.pointerId!==drag?.id||!canvas.clientWidth)return;
  const next=drag.base-drag.base%7+Math.min(6,Math.max(0,drag.base%7+Math.round(10*(e.clientX-drag.x)/canvas.clientWidth)));
  if(view!==next)change(next);
};
canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>{
  if(e.pointerId===drag?.id)drag=null;
};
document.addEventListener('keydown',e=>{
  if(e.target.matches('input,select')||e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
    e.preventDefault();change(view-view%7+(view%7+(e.key==='ArrowRight'?1:6))%7);
  }
});
document.addEventListener('visibilitychange',()=>{
  drag=null;if(document.hidden)++stats.suspensions;
  wake();
});
addEventListener('pagehide',e=>{drag=null;if(!e.persisted)stop()});
addEventListener('pageshow',wake);
function download(blob,extension){
  if(!blob)return;
  const link=document.createElement('a'),url=URL.createObjectURL(blob);
  link.href=url;link.download='Alcove.'+extension;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}
$('save').onclick=()=>canvas.toBlob(b=>download(b,'png'));
$('report').onclick=()=>download(new Blob([JSON.stringify(stats,null,2)],{type:'application/json'}),'json');
globalThis.alcove={
  next(){return closed?-1:new Promise(r=>{ready=r;wake()})},
  present(data,command,dispatches,ms){
    try{
      const output=command%4!==2;
      if(!stats.adapter||command!==issued.command||data.length!==(output?w*h*4:0)||!Number.isFinite(ms))
        throw Error('Unexpected sample');
      ++stats.samples;stats.dispatches+=dispatches;stats.readback+=data.length+16;
      if(closed||issued.generation!==generation){stats.discarded++;return 1;}
      if(document.hidden||paused){
        ++stats.discarded;
        // Discard an unseen result and rebuild on the next explicit wake.
        pass=0;++generation;return 1;
      }
      ++pass;
      if(pass===4)nextPan=performance.now()+650;
      info();
      if(!output)return 1;
      ctx.putImageData(new ImageData(new Uint8ClampedArray(data),w,h),0,0);
      $('start').hidden=true;$('size').disabled=false;$('layers').textContent='53';$('save').disabled=false;
      $('progress').textContent=pass+' / 4';$('time').textContent=ms.toFixed(1)+' ms';
      $('total').textContent=++stats.frames;
      const sample={command,pass,view,ms,generation,dispatches,frame:stats.frames};
      stats.recent.push(sample);if(stats.recent.length>96)stats.recent.shift();
      emit('frame',sample);return 1;
    }catch(e){fail(e);return 0;}
  }
};
globalThis.runtimeTrace={
  adapter:a=>{if(a?.isFallbackAdapter===false)stats.adapter=a;else fail('Hardware WebGPU required')},
  begin(){stats.max=Math.max(stats.max,++stats.waits-stats.ends)},
  end(ok){++stats.ends;if(!ok)fail('OpenCL wait failed')},error:fail,
  diagnostic:(text,error)=>{if(error)fail(text)}
};
globalThis.Module={onOpenCLComplete:complete,onAbort:fail,printErr:m=>console.error(m)};
try{
  if(!navigator.gpu||!ctx)throw Error('Requires hardware WebGPU and canvas support');
  const response=await fetch(stem+'.wasm');
  if(!response.ok)throw Error('Renderer download failed');
  const binary=await response.arrayBuffer();
  stats.wasm=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',binary)),n=>n.toString(16).padStart(2,'0')).join('');
  if(stats.wasm!==(ultra?'cebc93ba82a66119a0e258c87f8e1d09bdd6b491c9e667a1103afce9cbf14ca5':'aeb2b4ba4afdef96880c4da5a53d7acf34fb6f902915809f7a35d3364171f5ea'))throw Error('Renderer version mismatch');
  const compiled=await WebAssembly.compile(binary);
  Module.instantiateWasm=(imports,accept)=>{
    WebAssembly.instantiate(compiled,imports).then(v=>accept(v,compiled)).catch(fail);return {};
  };
  const loader=document.createElement('script');
  loader.src=stem+'.js';loader.onerror=()=>fail('Loader unavailable');document.head.append(loader);
}catch(e){fail(e)}
