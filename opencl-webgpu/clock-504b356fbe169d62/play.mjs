import {frameQueue} from './julia.mjs';
import {rasterDisplay} from './rgba.mjs';
const $=s=>document.querySelector(s);
const cfg=await fetch("config.json").then(r=>r.json()).catch(()=>null);
import {beaconStudy as sizes} from './resolution.mjs';
const canvas=$('canvas'),status=$('output'),grid=$('#grid');
for(const item of sizes.entries)grid.add(new Option(item.label,String(item.width)));
grid.value='256';
let active=sizes.get(256),pending=active;
const report=globalThis.clockReport={config:cfg,commands:0,resets:0,browser:navigator.userAgent,errors:[],waits:0,frames:0,dispatches:0};
function presentationSlot(){
  let epoch=0,issued=0,held=null;
  const stats={deferred:0,recovered:0,discarded:0,peakHeldBytes:0};
  return {
    stats,
    invalidate(){epoch++;},
    begin(){
      if(held)throw Error('Unretired presentation');
      issued=epoch;
    },
    finish(data,ms,hidden){
      if(held)throw Error('Overlapping presentation');
      if(issued===epoch&&!hidden)return false;
      held={data,ms};
      stats.deferred++;
      stats.peakHeldBytes=Math.max(stats.peakHeldBytes,data.byteLength);
      return true;
    },
    take(cancel){
      if(!held)return null;
      const job=held;held=null;
      if(cancel){stats.discarded++;return null}
      stats.recovered++;return job;
    }
  };
}
const fence=presentationSlot();
report.presentation=fence.stats;
const c={stop:false,paused:false};
let last,average;
let display,previous,action=1,elapsed=0,drag,manualPause=false,done=false;
const queue=frameQueue(c,requestAnimationFrame.bind(window),cancelAnimationFrame.bind(window),()=>1);
function stop(){
  c.stop=true;fence.take(true);queue.wake();
}
function fail(error){
  report.errors.push(String(error));status.textContent=String(error);stop();
}
function visibility(){
  c.paused=manualPause||document.hidden;
  if(c.paused)drag=null;
  last=previous=undefined;queue.wake();
}
addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
document.addEventListener('visibilitychange',()=>{fence.invalidate();visibility()});
addEventListener('pagehide',stop);
$('#pause').onclick=()=>{
  manualPause=!manualPause;visibility();$('#pause').textContent=manualPause?'Resume':'Pause';
};
function command(ch){
  if(c.stop||action===32&&ch!==' ')return;
  action=ch.charCodeAt(0);
  if(ch===' '&&manualPause)$('#pause').click();
}
$('#reset').onclick=()=>{drag=null;$('#rate').value='1';command(' ');};
for(const b of document.querySelectorAll('[data-step]'))
  b.onclick=()=>{if(!c.paused&&!c.stop)command(b.dataset.step);};
$('#stop').onclick=stop;
$('#report').onclick=()=>{
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
  a.download='Tide Clock-report.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
$('#full').hidden=!canvas.requestFullscreen;
$('#full').onclick=()=>canvas.requestFullscreen().catch(e=>status.textContent=e.message);
addEventListener('keydown',e=>{
  if(e.target.closest?.('select'))return;
  if(e.target.closest?.('button,a')&&e.key===' ')return;
  if(c.stop||e.altKey||e.ctrlKey||e.metaKey)return;
  const k=e.key.toLowerCase();
  const ch=({arrowleft:'j',arrowright:'l',arrowup:'i',arrowdown:'k',pageup:'i',pagedown:'k'})[k]||k;
  if(['a','s','w','d','r','f','i','j','k','l',' '].includes(ch))command(ch);
  else if(k==='escape'||k==='q')stop();
  else return;
  e.preventDefault();
});
canvas.onpointerdown=e=>{
  if(!e.isPrimary||c.paused||c.stop)return;
  drag=e;if(e.isTrusted)canvas.setPointerCapture(e.pointerId);
};
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{
  if(drag?.pointerId===e.pointerId)drag=null;
};
canvas.onpointermove=e=>{
  if(!drag||drag.pointerId!==e.pointerId)return;
  const x=e.clientX-drag.clientX,y=e.clientY-drag.clientY;
  if(Math.max(Math.abs(x),Math.abs(y))<5)return;
  command(Math.abs(x)>Math.abs(y)?x>0?'l':'j':y>0?'k':'i');drag=e;
};
function complete(error){
  if(done)return;done=true;
  if(error)fail(error);
  $('#rate').disabled=true;grid.disabled=true;display?.release();
  report.glReleased=!!display;
  document.querySelectorAll('button:not(#report)').forEach(b=>b.disabled=true);
  status.hidden=false;
  status.textContent=report.errors[0]||(report.clean&&report.status===0?'Stopped · resources released':'Shutdown error');
  $('#restart').hidden=false;
}
addEventListener('error',e=>fail(e.message));
addEventListener('unhandledrejection',e=>fail(e.reason));
globalThis.runtimeTrace={adapter:a=>report.adapter=a,limits:l=>report.limits=l,error:fail,
  begin:()=>report.waits++,end:ok=>{if(!ok)fail('GPU wait failed');}};
globalThis.juggler={
  width(){return pending.width;},
  async next(heap,p){
    do{
      queue.render(true);
      if(!await queue.next()){fence.take(true);return 0;}
    }while(document.hidden||c.paused);
    if(c.stop){fence.take(true);return 0;}
    // This is the same serialized request as before. Retire the completed
    // readback before changing the committed grid or starting new work.
    const held=fence.take(action===32||Number(grid.value)!==pending.width);
    if(held&&!globalThis.juggler.paint(held.data,held.ms))return 0;
    fence.begin();
    const t=performance.now();
    const speed=Number($('#rate').value);
    if(![.25,.5,1,1.5].includes(speed)){fail('Invalid rate');return 0;}
    if(previous!=null)elapsed+=Math.min(100,t-previous)*speed/1000;
    report.elapsed=elapsed;report.speed=speed;
    previous=t;heap[p/8]=elapsed;
    try{
      pending=sizes.dispatch(Number(grid.value),16,report.limits);
      if(report.limits.maxStorageBuffersPerShaderStage<2)throw Error('Two storage buffers required');
    }catch(e){fail(e);return 0;}
    const key=action;action=1;
    if(key===32)report.resets++;else if(key!==1)report.commands++;
    return key;
  },
  draw(heap,p,size,frame,kind,ms){
    try{
      if(kind||size!==pending.bytes)throw Error('Frame size');
      const data=heap.slice(p,p+size);
      report.dispatches++;
      if(fence.finish(data,ms,document.hidden)){
        if(c.stop)fence.take(true);
        return 1;
      }
      return globalThis.juggler.paint(data,ms);
    }catch(e){fail(e);return 0;}
  },
  paint(data,ms){
    try{
      if(active.width!==pending.width){
        display.release();display=undefined;
        display=rasterDisplay(canvas,pending.width,pending.height);
        previous=last=average=undefined;
      }
      active=pending;
      report.grid=active;
      display.paint(data);report.frames++;
      const t=performance.now();
      if(last!=null)average=average==null?t-last:average*.9+(t-last)*.1;
      last=t;
      report.frameMs=ms;
      report.fps=average>0?1000/average:0;
      status.textContent=(report.adapter?.vendor||'WebGPU')+' · '+active.width+' × '+active.height+' · '+report.frames+' frames · '+report.fps.toFixed(1)+' fps · '+ms.toFixed(1)+' ms compute + copy (wall)';
      return 1;
    }catch(e){fail(e);return 0;}
  }
};
try{
  if(!navigator.gpu)throw Error('WebGPU is required');
  display=rasterDisplay(canvas,active.width,active.height);
  visibility();
  if(cfg?.app!=='clock'||cfg.width!==active.width||cfg.height!==active.height||JSON.stringify(cfg.grids)!==JSON.stringify(sizes.entries))throw Error('Invalid Tide Clock configuration');
  const response=await fetch('viewer.wasm');
  const wasmBinary=new Uint8Array(await response.arrayBuffer());
  if(!response.ok||new Uint8Array(await crypto.subtle.digest('SHA-256',wasmBinary)).toHex()!==cfg.wasm)throw Error('Wasm integrity failure');
  globalThis.Module={wasmBinary,onAbort:complete,printErr:fail,onOpenCLComplete(installed,status,clean){
    Object.assign(report,{installed,status,clean});complete();
  }};
  const script=document.createElement('script');script.src='viewer.js';script.onerror=()=>complete('Wasm loader missing');
  document.head.append(script);
}catch(e){complete(e)}
