// Returning OpenCL host with the Facets single-owner handoff. One pending
// camera request, one outstanding frame. Stop drains the host before reload.
const $=id=>document.getElementById(id),canvas=document.querySelector('canvas');
const ui=message=>$('state').textContent=message;
const sizes=await fetch('grids.json').then(r=>r.json()).catch(error=>{
  ui('Grid settings unavailable. Reload to try again.');throw error;
});
const selected=new URL(location.href).searchParams.get('size');
const {width:w,height:h,wasm,loader,digest}=sizes.find(g=>String(g.width)===selected)||sizes[0];
const ctx=canvas.getContext('2d',{alpha:false});
canvas.width=w;canvas.height=h;
$('size').value=String(w);
const stats={grid:[w,h],wasm:digest,start:Date.now(),frames:0,waits:0,ends:0,max:0,
  recent:[],errors:[],suspensions:0,fieldBytes:20*w*h+20,readbackBytes:4*w*h+20,dispatchesPerFrame:49};
$('memory').textContent=(stats.fieldBytes/1048576).toFixed(2)+' MiB';
const emit=(type,detail)=>dispatchEvent(new CustomEvent('ridge-'+type,{detail}));
let target=0,dirty=true,running=false,ticket,ready,issued,drag,last=0,closed=false,changing,retired=false;
// A moving control coalesces requests without invalidating a completed
// draw. Hard transitions fence off work already in flight.
let generation=0,issuedGeneration=-1;
function halt(){
  closed=true;drag=null;cancelAnimationFrame(ticket);
  for(const el of document.querySelectorAll('.controls button, select, input'))el.disabled=true;
  const r=ready;ready=null;r?.(-1);
}
function fail(error){
  if(!stats.errors.length){
    stats.errors.push(String(error).slice(0,200));
    ui(stats.errors[0]+' · Reload to try again.');emit('error',stats.errors[0]);
  }
  halt();
}
function complete(installed,status,clean){
  if(retired)return;
  retired=true;halt();
  Object.assign(stats,{installed,status,clean,elapsed:Date.now()-stats.start});
  if(!installed||status||!clean||stats.ends!==stats.waits||stats.max>1||!stats.adapter)
    fail('Session did not close cleanly');
  if(stats.errors.length)return;
  ui('Stopped · GPU resources released.');
  $('stop').disabled=false;$('stop').textContent='Start';
  emit('idle',structuredClone(stats));
  if(changing)location.replace('index.html?size='+changing);
}
function wake(){
  if(ticket!==undefined||!ready||closed||document.hidden||(!dirty&&!running))return;
  ticket=requestAnimationFrame(now=>{
    ticket=undefined;
    if(!ready||closed||document.hidden)return;
    if(!dirty){
      if(!running)return;
      if(now-last<30)return wake();
      target=(target+1)%96;
    }
    last=now;issued=target;issuedGeneration=generation;dirty=false;
    const r=ready;ready=null;r(issued);
  });
}
function play(flag){
  running=flag;$('spin').textContent=running?'Pause':'Play';
  $('spin').setAttribute('aria-pressed',String(running));wake();
}
function view(n,moving=false){
  if(closed)return;
  if(!moving)generation++;
  target=(n%96+96)%96;dirty=true;play(false);
}
$('stop').onclick=()=>{
  if(retired)return location.reload();
  ui('Finishing outstanding draws…');halt();
};
$('size').onchange=()=>{
  if(!closed&&sizes.some(g=>String(g.width)===$('size').value)){
    changing=$('size').value;ui('Releasing this grid…');halt();
  }
};
$('spin').onclick=()=>{drag=null;play(!running);};
$('forward').onclick=()=>view(target+1);
$('back').onclick=()=>view(target-1);
$('reset').onclick=()=>{drag=null;view(0);};
$('orbit').oninput=e=>view(+e.target.value,true);
canvas.onpointerdown=e=>{
  if(closed||drag||!e.isPrimary)return;
  drag={id:e.pointerId,x:e.clientX,base:target};
  if(e.isTrusted)canvas.setPointerCapture(e.pointerId);
  play(false);
};
canvas.onpointermove=e=>{
  if(drag?.id!==e.pointerId||!canvas.clientWidth)return;
  const next=drag.base+Math.round((e.clientX-drag.x)*72/canvas.clientWidth);
  if((next%96+96)%96!==target)view(next,true);
};
canvas.onpointercancel=canvas.onlostpointercapture=canvas.onpointerup=e=>{
  if(e.pointerId===drag?.id)drag=null;
};
addEventListener('keydown',e=>{
  if(e.target.matches?.('input,select')||e.ctrlKey||e.metaKey||e.altKey)return;
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
    e.preventDefault();view(target+(e.key==='ArrowRight'?1:-1));
  }
});
document.addEventListener('visibilitychange',()=>{
  drag=null;
  if(document.hidden){
    ++stats.suspensions;generation++;
    cancelAnimationFrame(ticket);ticket=undefined;
  }
  wake();
});
addEventListener('pagehide',e=>{drag=null;if(!e.persisted)halt();});
addEventListener('pageshow',wake);
function download(data,ext){
  if(!data)return;
  const a=document.createElement('a');a.href=URL.createObjectURL(data);a.download='Ridge.'+ext;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
$('save').onclick=()=>canvas.toBlob(blob=>download(blob,'png'));
$('report').onclick=()=>download(new Blob([JSON.stringify(stats,null,2)],{type:'application/json'}),'json');
globalThis.ridge={
  next(){return closed?-1:new Promise(r=>{ready=r;wake();});},
  present(pixels,pose,ms){
    if(closed)return 1;
    try{
      if(pixels.length!==4*w*h||pose!==issued||!stats.adapter)throw Error('Unexpected frame');
      if(document.hidden||issuedGeneration!==generation){dirty=true;return 1;}
      // The host cannot mutate or grow this private Wasm readback until
      // present returns. putImageData consumes it synchronously. No frame
      // or typed array view is kept while the next dispatch is in flight.
      const bytes=new Uint8ClampedArray(pixels.buffer,pixels.byteOffset,pixels.byteLength);
      ctx.putImageData(new ImageData(bytes,w,h),0,0);
      if(pose===target)dirty=false;
      canvas.hidden=false;
      const entry={pose,ms,frame:++stats.frames};
      stats.recent.push(entry);if(stats.recent.length>120)stats.recent.shift();
      $('orbit').value=target;$('frame').textContent=w+' × '+h;
      $('angle').textContent='View '+(pose+1)+' / 96';
      $('total').textContent=stats.frames;$('time').textContent=ms.toFixed(1)+' ms';
      $('save').disabled=false;
      ui('WebGPU · '+(stats.adapter.vendor||'Hardware')+' · 49 dispatches per frame');
      emit('frame',entry);return 1;
    }catch(e){fail(e);return 0;}
  }
};
globalThis.runtimeTrace={
  adapter:a=>{if(a?.isFallbackAdapter!==false)fail('Hardware WebGPU required');else stats.adapter=a;},
  begin(){stats.max=Math.max(stats.max,++stats.waits-stats.ends);},
  end(ok){++stats.ends;if(!ok)fail('OpenCL wait failed');},error:fail,
  diagnostic:(text,error)=>{if(error)fail(text);}
};
globalThis.Module={onOpenCLComplete:complete,printErr:m=>console.error(m),onAbort:fail};
try{
  if(!navigator.gpu||!ctx)throw Error('Hardware WebGPU and a working canvas are required');
  const response=await fetch(wasm);
  if(!response.ok)throw Error('Renderer download failed');
  const bytes=await response.arrayBuffer();
  const key=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
  if(key!==digest)throw Error('Renderer version mismatch');
  const compiled=await WebAssembly.compile(bytes);
  Module.instantiateWasm=(imports,accept)=>{
    WebAssembly.instantiate(compiled,imports).then(instance=>accept(instance,compiled)).catch(fail);
    return {};
  };
  const script=document.createElement('script');
  script.src=loader;script.onerror=()=>fail('Loader unavailable');document.head.append(script);
}catch(e){fail(e);}
