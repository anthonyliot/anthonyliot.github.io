import {asset,workload,sessionClock} from './model.mjs';
const canvas=document.querySelector('canvas');
function plot(values,side) {
  canvas.width=canvas.height=side;
  const ctx=canvas.getContext('2d');
  let max=0;
  for (const v of values) max=Math.max(max,Math.abs(v));
  for (const [i,v] of values.entries()) {
    ctx.fillStyle='hsl('+(180+90*v/max)+' 80% '+(12+62*Math.abs(v)/max)+'%)';
    ctx.fillRect(i%side,Math.floor(i/side),1,1);
  }
  canvas.style.imageRendering='pixelated';
}
async function helloSetup(r,bytes,finish) {
  const {input,sentinel,counts,reference}=await import('./hello-cases.mjs');
  const tests=r.tests=[], checks=r.checks={};
  r.buildErrors=[];
  globalThis.hello={report:r,input,sentinel,shader:await bytes('hello.wgsl'),
    record(kernel,count,actual) {
      const expected=reference(kernel,count);
      const pass=counts.includes(count) && actual.length===16 && actual.every((x,i)=>x===expected[i]);
      tests.push({kernel,count,actual,pass});
    },
    finish(error) {
      const ok=!error && tests.length===8 && tests.every(t=>t.pass) && checks.original===16384 &&
        checks.events===8 && checks.pendingAfterRelease===8 && r.buildErrors.length===2;
      if (ok) {
        r.comparisons=128;
        const ctx=canvas.getContext('2d');
        ctx.fillStyle='#060808';ctx.fillRect(0,0,512,512);
        ctx.font='18px monospace';
        for (const [j,t] of tests.filter(t=>t.count===16).entries()) {
          ctx.fillStyle=['#bbf782','#76d6fe'][j];
          ctx.fillText(t.kernel+'   ·   16 lanes',25,50+j*240);
          for (const [i,v] of t.actual.entries())
            ctx.fillRect(24+i*29,199+j*240,23,-Math.sign(v)*Math.sqrt(Math.abs(v/t.actual[15]))*125);
        }
      }
      finish(ok,checks.cleanup,error);
    }};
}
function particles(r,controls,draw,finish,fail) {
  const p=globalThis.particles={side:r.size,errors:r.errors,dispatch:[],readBytes:0,uploadBytes:0};
  const stats=r.frames={count:0,steps:0,fps:null,frameMs:0,dispatchFinishMs:0,readBytes:0,uploadBytes:0,gpuMs:null};
  const clock=sessionClock(stats);
  controls.wake=()=>clock(controls.paused||document.hidden||controls.stop);
  let since, samples=0, lastDraw=0, drag, cursor=[.5,.5];
  const resize=()=>{
    const box=canvas.getBoundingClientRect();
    controls.extent=Math.max(256,Math.min(1024,Math.round(box.width*devicePixelRatio)));
    [controls.x,controls.y]=cursor.map(x=>x*controls.extent);
  };
  Object.assign(controls,{azimuth:0,altitude:0,isPaused(){
    const paused=controls.paused || document.hidden;
    if(paused) { drag=null; since=null; samples=0; stats.fps=null; }
    if(controls.parked!==paused) { controls.parked=paused; draw(); }
    return paused;
  }});
  resize();
  addEventListener('resize',resize);
  canvas.onpointerdown=e=>{
    if(controls.stop||controls.paused||document.hidden||drag)return;
    // Safari may retire a contact before capture. A stale pointer is not
    // an application error and must not abort the live Wasm instance.
    try{canvas.setPointerCapture(e.pointerId);}
    catch(error){if(error.name==='NotFoundError')return;throw error;}
    drag=[e.clientX,e.clientY,e.pointerId];
    canvas.onpointermove(e);
  };
  canvas.onpointermove=e=>{
    const box=canvas.getBoundingClientRect();
    if(!box.width||!box.height||drag&&drag[2]!==e.pointerId)return;
    if (drag) {
      controls.azimuth+=(e.clientX-drag[0])*5/box.width;
      controls.altitude=Math.max(-30,Math.min(30,controls.altitude+(e.clientY-drag[1])*70/box.height));
      drag=[e.clientX,e.clientY,e.pointerId];
    }
    cursor=[(e.clientX-box.left)/box.width,(e.clientY-box.top)/box.height].map(v=>Math.min(1,Math.max(0,v)));
    [controls.x,controls.y]=cursor.map(x=>x*controls.extent);
  };
  canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=e=>{if(drag?.[2]===e.pointerId)drag=null;};
  canvas.addEventListener('webglcontextlost',()=>fail('WebGL context lost'));
  addEventListener('keydown',e=>{if(e.key==='Escape') controls.stop=true;});
  globalThis.admitParticles=()=>{
    try {
      if (!r.limits) throw Error('Missing WebGPU device limits');
      r.memory=workload(r.size,r.mobile,r.limits);
      return !controls.stop;
    } catch(e) {fail(e);return false;}
  };
  globalThis.inspectParticles=(x,y,z)=>{
    r.ray=[x,y,z]; r.extent=canvas.width;
    if (r.webgl?.version) return;
    const gl=canvas.getContext('webgl2');
    if (!gl || gl.isContextLost()) return fail('WebGL 2 context unavailable');
    r.webgl={available:true,version:gl.getParameter(gl.VERSION),renderer:gl.getParameter(gl.RENDERER),
      maxVertexAttribs:gl.getParameter(gl.MAX_VERTEX_ATTRIBS),maxViewport:Array.from(gl.getParameter(gl.MAX_VIEWPORT_DIMS))};
  };
  globalThis.frameDone=ms=>{
    const now=performance.now();
    if (since==null) since=now;
    else if ((samples+=1)>0 && now-since>=500) {
      stats.fps=1000*samples/(now-since); samples=0; since=now;
    }
    stats.steps=++stats.count;
    controls.wake();
    stats.frameMs=ms;
    stats.meanFrameMs=(stats.meanFrameMs??0)+(ms-(stats.meanFrameMs??0))/stats.count;
    stats.dispatchFinishMs=p.dispatch.pop();
    stats.meanDispatchFinishMs=(stats.meanDispatchFinishMs??0)+
      (stats.dispatchFinishMs-(stats.meanDispatchFinishMs??0))/stats.count;
    stats.readBytes=p.readBytes; stats.uploadBytes=p.uploadBytes;
    if (stats.count===1 || now-lastDraw>200) { draw(); lastDraw=now; }
    return !controls.stop;
  };
  globalThis.finishParticles=clean=>{clock(true);finish(clean && stats.count>0,clean);};
}
globalThis.execute=async ({r,controls,files,draw,done,stacks})=>{
  let ended=false;
  const finish=(ok,clean,reason)=>{
    if (ended) return;
    ended=true;
    if(reason) r.errors.push(String(reason));
    r.cleanup=clean??null;
    r.pass=!!(ok && clean && r.adapter?.isFallbackAdapter===false && !r.errors.length);
    if (!r.pass && !r.errors.length) r.errors.push('GPU execution, validation or cleanup failed');
    done();
  };
  function fail(msg) {
    controls.stop=true;
    controls.wake?.();
    r.errors.push(String(msg));
    draw();
  }
  function abort(msg) {fail(msg);finish(false,null);}
  globalThis.controls=controls;
  globalThis.runtimeTrace={
    adapter(info){ r.adapter=info; },
    limits(info){ r.limits=info; },
    begin(){ r.waits++; },
    end(ok){ if(!ok) fail('WebGPU wait failed'); },
    diagnostic(message,error){ r.compilation.push({message,error});if(error)fail(message); },
    error:fail
  };
  addEventListener('error',e=>abort(e.message||'Script failed'));
  addEventListener('unhandledrejection',e=>abort(e.reason));
  const bytes=name=>asset(new URL('./'+files.path+'/'+name,import.meta.url),files[name]);
  try {
    if(r.mode==='debug') {
      const {createTrace}=await import('./trace.mjs');
      const trace=globalThis.clDiagnostic=createTrace({level:2,stacks:stacks?'both':'none',grab:true,print:false});
      const audit=JSON.parse(new TextDecoder().decode(await bytes(r.demo+'.json')));
      for(const a of audit) trace.emit('COMPILER','audit',a.name,0,0,a.args);
    }
    if (r.demo==='fluid') {
      const {fluidViewer}=await import('./fluid.mjs');
      fluidViewer(canvas,r,controls,draw,finish,fail);
    } else if (r.demo==='qjulia') {
      const {juliaViewer}=await import('./julia.mjs');
      juliaViewer(canvas,r,controls,draw,finish,fail);
    } else if (r.demo==='lorenz') particles(r,controls,draw,finish,fail);
    else if (r.demo==='hello') await helloSetup(r,bytes,finish);
    else if(!['particles','mandel'].includes(r.demo)){
      globalThis.sample={kernel:r.demo,size:r.size};
      globalThis.matrixImage=values=>plot(values,r.size);
      globalThis.completeSample=ok=>{
        r.matrix=globalThis.sample;
        r.comparisons=r.matrix.comparisons;
        finish(ok,ok?true:null);
      };
    }
    const wasmBinary=await bytes('main.wasm');
    globalThis.Module={wasmBinary,onAbort:abort};
    if(['particles','mandel'].includes(r.demo)){
      const start=r.demo==='mandel'?(await import('./mandel.mjs')).startRaster:(await import('./particles.mjs')).startPoints;
      // The external port exposes instantiateWasm. Never fetch an unhashed fallback.
      const compiled=await WebAssembly.compile(wasmBinary);
      Module.instantiateWasm=(imports,ready)=>{
        const instance=new WebAssembly.Instance(compiled,imports);
        ready(instance,compiled);
        return instance.exports;
      };
      start(canvas,r,controls,draw,finish,fail,Module);
    }
    if(['fluid','lorenz','qjulia'].includes(r.demo))globalThis.Module.canvas=canvas;
    const script=document.createElement('script');
    script.src='./'+files.path+'/main.js';
    script.integrity='sha256-'+btoa(String.fromCharCode(...files['main.js'].match(/../g).map(x=>parseInt(x,16))));
    script.onerror=()=>abort('main.js unavailable or integrity mismatch');
    document.head.append(script);
  } catch(e) {abort(e);}
};
