import {frameQueue} from './julia.mjs';
import {pointBudget,sessionClock} from './model.mjs';
import {pointRenderer} from './points.mjs';

// Only the returning C main calls next(). UI events change intent, never enter Wasm.
export function startPoints(canvas,r,controls,draw,finish,fail,module){
  const f=r.frames={count:0,steps:0,fps:null,gpuMs:null,readBytes:0,uploadBytes:0};
  const clock=sessionClock(f);
  r.numerics={policy:'relaxed-fp32-v1',dt:Math.fround(.01),ignoredNoContraction:1};
  let owner=false,started,windowStart,base=0,lastDisplay=0,renderer;
  const queue=frameQueue(controls,requestAnimationFrame.bind(window),cancelAnimationFrame.bind(window),()=>{
    owner=true;
    started=performance.now();
    return 1;
  });
  controls.wake=()=>{
    controls.parked=controls.paused;
    clock(controls.paused||controls.stop);
    if(controls.paused){windowStart=null;f.fps=null;}
    queue.wake();
  };
  const lost=()=>fail('WebGL context lost. Reset the session.');
  canvas.addEventListener('webglcontextlost',lost);
  module.printErr=fail;
  module.onOpenCLComplete=(installed,status,clean)=>{
    clock(true);
    canvas.removeEventListener('webglcontextlost',lost);
    if(renderer)renderer.release();
    else r.glReleased=true;
    const ok=installed&&status===0&&f.count>0;
    queueMicrotask(()=>finish(ok,clean&&r.glReleased,ok?null:'Particle host stopped with status '+status));
  };
  globalThis.points={
    admit(){
      try{
        if(!r.limits||r.adapter?.isFallbackAdapter!==false)throw Error('Hardware WebGPU limits unavailable');
        r.memory=pointBudget(r.size,r.limits);
        renderer=pointRenderer(canvas,r.size,r);
        return r.size;
      }catch(e){fail(e);return 0;}
    },
    next(){
      if(owner){fail('Overlapping simulation step');return 0;}
      queue.render(true);
      return queue.next();
    },
    draw(heap,p,c,n,step){
      try{
        if(!owner||n!==r.size||step!==f.steps+1)throw Error('Unexpected readback size or order');
        f.computeReadMs=performance.now()-started;
        f.steps=step;
        f.readBytes+=r.memory.readBytes;
        r.heapBytes=heap.byteLength;
        const ratio=Math.min(2,devicePixelRatio,1280/Math.max(1,canvas.clientWidth,canvas.clientHeight));
        const w=Math.max(1,Math.round(canvas.clientWidth*ratio)),h=Math.max(1,Math.round(canvas.clientHeight*ratio));
        if(w!==canvas.width||h!==canvas.height){canvas.width=w;canvas.height=h;}
        r.camera=renderer.paint(heap,p,c);
        r.display=[w,h];
        f.count++;
        f.uploadBytes+=r.memory.vbo;
        const now=performance.now();
        f.frameMs=now-started;
        if(windowStart==null){windowStart=now;base=f.count;}
        else if(now-windowStart>=500){
          f.fps=1000*(f.count-base)/(now-windowStart);
          windowStart=now;base=f.count;
        }
        clock(controls.paused||controls.stop);
        if(step===1||now-lastDisplay>=200){draw();lastDisplay=now;}
        return 1;
      }catch(e){fail(e);return 0;}
      finally{owner=false;}
    }
  };
}
