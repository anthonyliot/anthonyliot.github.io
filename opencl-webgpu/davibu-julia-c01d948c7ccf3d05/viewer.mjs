import {frameQueue} from './julia.mjs';
import {rasterDisplay} from './mandel.mjs';
const cfg=await (await fetch('config.json')).json();
const $=q=>document.querySelector(q),canvas=$('canvas'),status=$('output');
const bulb=cfg.app==='bulb',toys=cfg.app==='toys',title=bulb?'MandelbulbGPU':'JuliaGPU';
document.title=title+(toys?' · OCLToys':' · Davibu');
$('#title').textContent=title;$('#version').textContent=toys?'OCLToys 1.0':bulb?'v1.0':'v1.2';
if(toys){
  $('footer').firstChild.textContent='OCLToys authors · 1998–2013 ';
  $('#samples').firstElementChild.textContent='Single (0, 0)';
  $('#samples').lastElementChild.textContent='2 × 2 progressive';
}
const mobile=matchMedia('(pointer:coarse), (max-width:760px)').matches;
const report={app:title,wasm:cfg.wasm,shader:cfg.shader,browser:navigator.userAgent,
  frame:0,partial:0,rejected:0,waits:0,errors:[],maxPending:0,id:cfg.id};
if(bulb){
  $('#param').textContent='Fractal constant';
  $('#samples').lastElementChild.remove();
  $('#samples').disabled=true;
  $('#muHelp').textContent='Drag to change the constant. W is retained in the record. Single samples only while numerical outliers are under review.';
}
const controls={paused:false,stop:false},clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const queue=frameQueue(controls,requestAnimationFrame.bind(window),cancelAnimationFrame.bind(window),job=>job);
let display,mu,eye,target,light,pending,last,userPause=false,done=false,serial=0,check;
const pointers=new Map();
function stop(){controls.stop=true;queue.wake();}
function fail(e){
  const reason=String(e).slice(0,300);
  if(report.errors.length<6)report.errors.push(reason);
  status.textContent=reason;status.className='warn';stop();
}
let cached=false;
const pads=new Map();
function clearContacts(){pointers.clear();pads.clear();}
function pause(){
  controls.paused=cached||userPause||document.hidden;
  if(controls.paused)clearContacts();
  queue.wake();
  $('#pause').textContent=userPause?'Resume':'Pause';
}
function render(){
  if(done||controls.stop)return;
  for(const [selector,i] of [['#a',0],['#b',2]]){
    const dot=$(selector+' i');
    dot.style.left=(mu[i]+1.5)*100/3+'%';
    dot.style.top=(1.5-mu[i+1])*100/3+'%';
    $(selector+'v').textContent=mu.slice(i,i+2).map(x=>x.toFixed(3)).join('  ');
  }
  const w=Number($('#grid').value),side=Number($('#samples').value);
  if(![144,288,510].includes(w)||!(side===1||side===2&&!bulb))return fail('Unsupported workload');
  queue.render({serial:++serial,data:[w,w*2/3,side,+$('#shadow').checked,...mu,...eye,...target,...light]});
}
function reset(){
  clearContacts();
  eye=[1,2,8];target=[0,0,0];light=[5,10,15];mu=bulb?[-.188,.413,-.263,.6]:[-.2,.4,-.4,-.4];
  $('#grid').value=mobile?'144':'288';$('#samples').value=bulb||mobile?'1':'2';
  $('#shadow').checked=true;render();
}
const diff=(a,b)=>a.map((x,i)=>x-b[i]);
function rotate(dx,dy,lamps=false,zoom=1){
  const center=lamps?[0,0,0]:target;
  const [x,y,z]=diff(lamps?light:eye,center);
  const radius=clamp(Math.hypot(x,y,z)*zoom,2.2,20);
  const yaw=Math.atan2(x,z)+dx,pitch=clamp(Math.atan2(y,Math.hypot(x,z))+dy,-1.4,1.4);
  const v=[Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)]
    .map((x,i)=>x*radius+center[i]);
  if(lamps)light=v;else eye=v;
  render();
}
function move(k){
  const d=diff(target,eye),len=Math.hypot(...d);
  const axes={w:d,s:d,a:[-d[2],0,d[0]],d:[-d[2],0,d[0]],r:[0,len,0],f:[0,len,0]};
  if(!axes[k])return;
  const delta=axes[k].map(x=>x*('saf'.includes(k)?-.25:.25)/len);
  const to=target.map((x,i)=>x+delta[i]);
  if(Math.hypot(...to)>6)return;
  target=to;eye=eye.map((x,i)=>x+delta[i]);render();
}
function capture(el,e){if(el.hasPointerCapture(e.pointerId)||!e.isTrusted)return;el.setPointerCapture(e.pointerId);}
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onpointerdown=e=>{capture(canvas,e);pointers.set(e.pointerId,[e.clientX,e.clientY,e.button]);};
canvas.onpointermove=e=>{
  const prev=pointers.get(e.pointerId);
  if(!prev)return;
  const dx=e.clientX-prev[0],dy=e.clientY-prev[1];
  const other=Array.from(pointers.values()).find(p=>p!==prev);
  if(other){
    const a=Math.hypot(other[0]-prev[0],other[1]-prev[1]);
    const b=Math.hypot(other[0]-e.clientX,other[1]-e.clientY);
    if(a>4&&b>4)rotate(0,0,false,a/b);
  }else rotate(-dx*.009,dy*.009,prev[2]===2);
  pointers.set(e.pointerId,[e.clientX,e.clientY,prev[2]]);
};
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>pointers.delete(e.pointerId);
canvas.addEventListener('wheel',e=>{e.preventDefault();rotate(0,0,false,Math.exp(clamp(e.deltaY*.002,-.25,.25)));},{passive:false});
for(const [sel,i] of [['#a',0],['#b',2]]){
  const pad=$(sel);
  const pick=e=>{
    const r=pad.getBoundingClientRect();
    mu[i]=clamp((e.clientX-r.left)*3/r.width-1.5,-1.5,1.5);
    mu[i+1]=clamp(1.5-(e.clientY-r.top)*3/r.height,-1.5,1.5);render();
  };
  pad.onpointerdown=e=>{if(!pads.has(pad)){capture(pad,e);pads.set(pad,e.pointerId);pick(e);}};
  pad.onpointermove=e=>{if(pads.get(pad)===e.pointerId)pick(e);};
  pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=e=>{
    if(pads.get(pad)===e.pointerId)pads.delete(pad);
  };
}
$('#in').onclick=()=>rotate(0,0,false,.85);
$('#out').onclick=()=>rotate(0,0,false,1/.85);
$('#pause').onclick=()=>{userPause=!userPause;pause();};
$('#reset').onclick=reset;$('#stop').onclick=stop;
$('#full').hidden=!canvas.requestFullscreen;
$('#full').onclick=()=>canvas.requestFullscreen().catch(e=>{status.textContent=e.message;});
for(const k of ['grid','samples','shadow'])$('#'+k).onchange=render;
function save(url,ext){
  const a=document.createElement('a');a.href=url;a.download=title+'.'+ext;a.click();
}
$('#save').onclick=()=>save(canvas.toDataURL(),'png');
$('#report').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
  save(url,'json');setTimeout(()=>URL.revokeObjectURL(url),2000);
};
addEventListener('keydown',e=>{
  if(done||e.metaKey||e.altKey||e.ctrlKey||e.target.tagName==='SELECT')return;
  const k=e.key.toLowerCase();
  if(k==='l')$('#shadow').click();
  else if(k==='p')$('#save').click();
  else if(k==='q')stop();
  else if(k===' ')render();
  else if(k==='+'||k==='=')$('#in').click();
  else if(k==='-')$('#out').click();
  else move(k);
});
addEventListener('pagehide',e=>{
  if(!e.persisted)return stop();
  cached=true;pause();
});
addEventListener('pageshow',()=>{cached=false;pause();});
document.addEventListener('visibilitychange',pause);
addEventListener('error',e=>fail(e.message));
addEventListener('unhandledrejection',e=>fail(e.reason));
globalThis.runtimeTrace={begin:()=>report.waits++,end:ok=>{if(!ok)fail('Wait failed');},
  adapter:a=>{report.adapter=a;$('#gpu').textContent=a.vendor||'WebGPU';},limits:l=>report.limits=l,error:fail};
// In the weighted stream the first k passes already sum k/4 of a frame.
// Normalize only the displayed copy. The next pass reads the original GPU bytes.
function present(heap,start,w,h,weight){
  const pixels=new Uint8Array(4*w*h);
  for(let p=0;p<w*h;p++){
    for(let k=0;k<3;k++)pixels[4*p+k]=Math.round(heap[start+3*p+k]*255/weight);
    pixels[4*p+3]=255;
  }
  if(!display||last!==w){
    display?.release();display=rasterDisplay(canvas,w,h);last=w;
    canvas.style.removeProperty('width');canvas.style.removeProperty('height');
    canvas.style.width='100%';canvas.style.height='100%';
  }
  display.paint(pixels);
  return pixels;
}
globalThis.march={
  progress(heap,start,count,k,invalid){
    try{
      const [w,h,side]=pending.data;
      if(!toys||side!==2||count!==w*h||k!==++pending.completed||k>3)throw Error('Unexpected sample');
      if(controls.stop||controls.paused||pending.serial!==serial||invalid)return 1;
      const pixels=present(heap,start,w,h,k/4);
      pending.uploads++;report.partial++;
      status.textContent='Rendering · '+k+' / 4 samples';
      check?.progress?.(pixels,display.gl);
      return 1;
    }catch(e){fail(e);return 0;}
  },
  async next(heap,offset){
    if(pending)throw Error('Overlapping callbacks');
    pending=await queue.next();
    if(!pending)return 0;
    pending.completed=0;pending.uploads=0;
    report.maxPending=1;
    heap.set(pending.data,offset);
    return 1;
  },
  paint(heap,start,count,samples,elapsed,invalid){
    try{
      const job=pending;pending=null;
      const [w,h,n]=job.data;
      if(count!==w*h||samples!==n*n||toys&&job.completed!==samples-1)throw Error('Invalid frame');
      if(controls.stop||job.serial!==serial)return 1;
      if(toys&&controls.paused){queue.render(job);return 1;}
      if(invalid){
        report.rejected++;status.className='warn';
        const examples=[];
        for(let i=0;i<3*count&&examples.length<8;i+=3){
          const rgb=heap.slice(start+i,start+i+3);
          if(!rgb.every(x=>x>=0&&x<=(toys?1:samples)))examples.push({pixel:i/3,rgb:Array.from(rgb)});
        }
        report.lastRejected={inputs:job.data,invalid,examples};
        status.textContent='Outside the numerical range. Last valid image retained. Adjust μ or reset.';
        check?.rejected();return 1;
      }
      const pixels=present(heap,start,w,h,toys?1:samples);
      report.frame++;
      report.last={inputs:job.data,samples,dispatchAndReadMs:elapsed,
        readBytes:(Math.ceil(count/8)*8+1)*12*(1+job.completed),uploadBytes:pixels.length*(1+job.uploads)};
      status.textContent=(bulb?'Experimental single sample':'GPU image ready')+' · '+samples+' sample'+(samples>1?'s':'')+' per pixel';
      status.className='';$('#size').textContent=w+' × '+h;$('#time').textContent=elapsed.toFixed(1)+' ms';
      $('#count').textContent=report.frame;
      check?.frame(pixels,display.gl,job.data);
      return 1;
    }catch(e){fail(e);return 0;}
  }
};
async function complete(installed,code,clean){
  if(done)return;
  done=true;stop();display?.release();display=null;
  Object.assign(report,{installed,code,clean});
  for(const el of document.querySelectorAll('button:not(#report),select,input'))el.disabled=true;
  status.textContent=report.errors[0]||(clean&&code===0?'Stopped · resources released':'Shutdown error');
  if(check)await check.finish();
}
try{
  if(cfg.test)check=(await import('./interaction.mjs')).verify(report,stop,fail,cfg);
  if(cfg.test&&cfg.mode.startsWith('debug')){
    report.dispatches=0;
    const trace=(await import('./trace.mjs')).createTrace({grab:false,print:false,level:2});
    const emit=trace.emit;
    trace.emit=(...args)=>{if(args[1]==='dispatch')report.dispatches++;emit(...args);};
    globalThis.clDiagnostic=trace;
  }
  if(!navigator.gpu||!canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,preserveDrawingBuffer:true}))
    throw Error('WebGPU and WebGL 2 are required');
  globalThis.Module={onAbort:e=>{fail(e);complete(false,1,false);},printErr:fail,onOpenCLComplete:complete};
  const s=document.createElement('script');s.src='march.js';s.onerror=()=>{fail('Wasm loader failed');complete(false,1,false);};document.head.append(s);
  pause();reset();
}catch(e){fail(e);complete(false,1,false);}
