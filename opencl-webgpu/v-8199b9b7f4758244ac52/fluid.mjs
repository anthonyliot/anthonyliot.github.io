import {sessionClock} from './model.mjs';
import {frameQueue} from './julia.mjs';

export const grid=96, cells=grid*grid;
export function requireFluid(limits) {
  const requirements={maxBufferSize:16*cells,maxStorageBufferBindingSize:4*cells,
    maxComputeWorkgroupSizeX:1,maxComputeInvocationsPerWorkgroup:1,
    maxComputeWorkgroupsPerDimension:cells,maxUniformBufferBindingSize:48,
    maxStorageBuffersPerShaderStage:6,maxBindingsPerBindGroup:7,maxUniformBuffersPerShaderStage:1};
  for(const [key,n] of Object.entries(requirements))
    if(!Number.isSafeInteger(limits?.[key])||limits[key]<n)throw Error('Fluid requires '+key+' ≥ '+n);
  return requirements;
}

// Coalesce events into a single cell and two signed directions per solve.
export function brush() {
  let pointer,point,last;
  const clear=()=>{pointer=point=last=null;};
  clear();
  return {
    clear,
    update(e,box){
      if(e.type==='pointerdown'){
        if(pointer!=null||e.button!==0||e.isPrimary===false)return;
        clear();pointer=e.pointerId;
      }
      if(pointer!==e.pointerId)return;
      const x=Math.floor(grid*(e.clientX-box.left)/box.width);
      const y=Math.floor(grid*(1-(e.clientY-box.top)/box.height));
      if(!Number.isInteger(x)||!Number.isInteger(y)||x<2||x>=95||y<2||y>=95)point=last=null;
      else {point=[x,y];last??=point;}
      if(e.type==='pointerup')pointer=null;
      if(e.type==='pointercancel')clear();
    },
    sample(){
      if(!point)return 0;
      const [x,y]=point;
      const code=1+x+grid*y+cells*(4+Math.sign(x-last[0])+3*Math.sign(y-last[1]));
      last=point;
      if(pointer==null)clear();
      return code;
    }
  };
}

export function fluidViewer(canvas,r,controls,draw,finish,fail) {
  const pen=brush(), interval=r.mobile?100:50;
  const deadline=controls.pacing==='deadline';
  const f=r.frames={pacing:deadline?'deadline':'raf',count:0,steps:0,elapsedMs:0,fps:null,stepsPerSecond:null,readBytes:0,uploadBytes:0,
    writeBytes:0,dispatches:0,pressureSweeps:20,frameMs:0,gpuMs:null};
  const clock=sessionClock(f);
  r.grid={width:96,height:96,depth:1,dt:Math.fround(.1),H:1,global:cells,local:1};
  r.numerics={noContractionIgnored:284,validation:'Bounded input and finite fields. No CPU simulation in viewer.'};
  let timer,finished=false,ready=false,start,lastFrames=0,lastSteps=0,lastDraw=0,stepStart=0;
  let view=controls.view??0,vectors=!!controls.vectors;
  const queue=frameQueue(controls,requestAnimationFrame.bind(window),cancelAnimationFrame.bind(window),()=>{
    r.busy=true;
    stepStart=performance.now();
    return 2+pen.sample();
  },!deadline);
  function schedule(){
    if(finished||controls.stop)return;
    // render() only records intent until the serialized C loop calls next().
    // No timer debt, catch-up ticks or second Asyncify owner.
    if(!deadline)return queue.render(true);
    clearTimeout(timer);
    timer=setTimeout(()=>queue.render(true),Math.max(0,interval+stepStart-performance.now()));
  }
  function resize(){if(ready&&!finished)queue.resize();}
  function lost(){fail('WebGL context lost. Reset the session.');}
  function input(e){
    if(controls.stop||controls.paused||finished)return;
    pen.update(e,canvas.getBoundingClientRect());
    if(e.type==='pointerdown'&&e.isPrimary&&e.button===0&&canvas.hasPointerCapture(e.pointerId)===false&&e.isTrusted)
      canvas.setPointerCapture(e.pointerId);
  }
  const events=['pointerdown','pointermove','pointerup','pointercancel'];
  for(const name of events)canvas.addEventListener(name,input);
  canvas.addEventListener('webglcontextlost',lost);
  addEventListener('resize',resize);
  controls.wake=()=>{
    clock(controls.paused||controls.stop);
    if(controls.paused||controls.stop){
      pen.clear();start=null;
      if(!controls.stop)f.fps=f.stepsPerSecond=null;
    }
    if(controls.stop)clearTimeout(timer);
    queue.wake();
  };
  controls.display=(mode,lines)=>{
    if(!Number.isInteger(mode)||mode<0||mode>2)return fail('Unsupported Fluid view');
    view=mode;vectors=!!lines;resize();
  };
  globalThis.fluid={
    admit(){
      try{
        r.required=requireFluid(r.limits);
        if(controls.stop)return false;
        queue.render(true);
        return true;
      }catch(error){fail(error);return false;}
    },
    next:queue.next,
    reject:fail,
    extent(){
      const side=canvas.getBoundingClientRect().width;
      r.pixelRatio=devicePixelRatio;
      return Math.max(1,Math.min(r.mobile?768:1024,Math.round(side*devicePixelRatio)));
    },
    style:()=>view+(vectors?4:0),
    present(heap,ptr,p,old,steps,advance,stepMs,submitMs,completionMs,frameMs){
      const now=performance.now();
      if(!ready){
        const gl=canvas.getContext('webgl2');
        if(!gl||gl.isContextLost())return lost();
        r.webgl={available:true,version:gl.getParameter(gl.VERSION),renderer:gl.getParameter(gl.RENDERER),
          maxTexture:gl.getParameter(gl.MAX_TEXTURE_SIZE),maxViewport:Array.from(gl.getParameter(gl.MAX_VIEWPORT_DIMS))};
        ready=true;
      }
      if(steps!==f.steps+Number(advance)||!Number.isSafeInteger(steps)||ptr+cells*16>heap.byteLength)
        return fail('Invalid Fluid frame or output range');
      r.extent=[canvas.width,canvas.height];
      r.view=['density','divergence','signed'][view];
      r.vectors=vectors;
      r.busy=false;
      if(start==null){start=now;lastFrames=f.count;lastSteps=f.steps;}
      f.count++;
      f.frameMs=frameMs;
      if(advance){
        Object.assign(f,{steps,stepMs,submitMs,dispatchFinishMs:completionMs,
          dispatches:steps*25,readBytes:steps*10*cells*4,writeBytes:steps*11*cells*4,uploadBytes:steps*cells*16});
        f.meanStepMs=(f.meanStepMs??0)+(stepMs-(f.meanStepMs??0))/steps;
        f.meanDispatchFinishMs=(f.meanDispatchFinishMs??0)+(completionMs-(f.meanDispatchFinishMs??0))/steps;
        f.meanFrameMs=(f.meanFrameMs??0)+(frameMs-(f.meanFrameMs??0))/steps;
        clock(controls.paused||controls.stop);
        schedule();
      }
      if(now-start>=500){
        f.fps=1000*(f.count-lastFrames)/(now-start);
        f.stepsPerSecond=1000*(steps-lastSteps)/(now-start);
        start=now;lastFrames=f.count;lastSteps=steps;
      }
      if(!advance||f.count===1||now-lastDraw>200){draw();lastDraw=now;}
    },
    finish(line,clean,released){
      clock(true);finished=true;clearTimeout(timer);
      removeEventListener('resize',resize);
      for(const name of events)canvas.removeEventListener(name,input);
      canvas.removeEventListener('webglcontextlost',lost);
      r.busy=false;r.glReleased=released;
      finish(!line&&clean&&released,clean&&released,line?'Fluid host failed at check '+line:null);
    }
  };
}
