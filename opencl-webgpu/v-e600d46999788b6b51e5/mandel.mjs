import {mandelStudy as sizesPlan} from './resolution.mjs';
import {frameQueue} from './julia.mjs';

export function budget(width,limits){
  if(![127,255].includes(width))throw Error('Unsupported raster width');
  const height=width+1,bytes=width*height*4,groups=width*height/64;
  for(const [key,n] of Object.entries({maxBufferSize:bytes+4,maxStorageBufferBindingSize:bytes+4,
    maxComputeWorkgroupSizeX:64,maxComputeInvocationsPerWorkgroup:64,maxComputeWorkgroupsPerDimension:groups,
    maxUniformBufferBindingSize:16,maxStorageBuffersPerShaderStage:1,maxBindingsPerBindGroup:2})){
    if(!Number.isSafeInteger(limits?.[key])||limits[key]<n)throw Error('Insufficient '+key);
  }
  return {width,height,bytes,groups};
}

// OpenCL row zero and the WebGL framebuffer origin are both at the bottom.
// No filtering or automatic color conversion during the copy.
export function rasterDisplay(canvas,w,h){
  canvas.width=w; canvas.height=h;
  canvas.style.setProperty('width','min(100vw, '+100*w/h+'dvh)','important');
  canvas.style.setProperty('height','min('+100*h/w+'vw, 100dvh)','important');
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,preserveDrawingBuffer:true});
  if(!gl)throw Error('WebGL 2 unavailable');
  const tex=gl.createTexture(),fb=gl.createFramebuffer();
  function release(){gl.deleteFramebuffer(fb);gl.deleteTexture(tex);}
  gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,w,h);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,fb);
  gl.framebufferTexture2D(gl.READ_FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
  if(!tex||!fb||gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE){
    release();throw Error('RGBA framebuffer unavailable');
  }
  return {gl,release,paint(data){
    if(data.length!==w*h*4||gl.isContextLost())throw Error('Invalid display or pixel count');
    function check(stage){
      const code=gl.getError();
      if(code!==gl.NO_ERROR)throw Error('RGBA '+stage+' failed (GL '+code+')');
    }
    check('setup');
    gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
    check('upload');
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,fb);
    gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT,gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,null);
    check('blit');
  }};
}

export function navigate(canvas,send){
  const initial=()=>({scale:3.5,x:-.5,y:0,limit:256});
  let view=initial();
  const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
  function move(dx=0,dy=0,factor=1,iterations=0){
    const {scale,x,y,limit}=view;
    if(![dx,dy,factor].every(Number.isFinite)||factor<=0)return;
    view={scale:clamp(scale*factor,1/1024,4),x:clamp(x+dx*scale,-3,3),
      y:clamp(y+dy*scale,-3,3),limit:clamp(limit+iterations,32,256)};
    send(view);
  }
  const contacts=new Map();
  const distance=()=>{const [p,q]=contacts.values();return Math.hypot(p.clientX-q.clientX,p.clientY-q.clientY);};
  canvas.tabIndex=0;
  canvas.oncontextmenu=e=>e.preventDefault();
  canvas.onpointerdown=e=>{
    if(contacts.size===2)return;
    canvas.focus({preventScroll:true});
    if(canvas.hasPointerCapture(e.pointerId)||e.isTrusted)canvas.setPointerCapture(e.pointerId);
    contacts.set(e.pointerId,e);
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>contacts.delete(e.pointerId);
  canvas.onpointermove=e=>{
    const p=contacts.get(e.pointerId);
    if(!p)return;
    const d=contacts.size===2?distance():0;
    contacts.set(e.pointerId,e);
    const dy=(e.clientY-p.clientY)/canvas.clientHeight;
    if(contacts.size===2)move(0,0,d/distance());
    else if(e.buttons===2)move(0,0,Math.exp(2*dy));
    else move((p.clientX-e.clientX)/canvas.clientWidth,dy);
  };
  canvas.onwheel=e=>{e.preventDefault();move(0,0,e.deltaY<0?.9:1.1);};
  const keys={ArrowLeft:[-.025],ArrowRight:[.025],ArrowUp:[0,.025],ArrowDown:[0,-.025],
    PageUp:[0,0,.9],PageDown:[0,0,1.1],'+':[0,0,.9],'-':[0,0,1.1],
    ']':[0,0,1,32],'[':[0,0,1,-32]};
  canvas.onkeydown=e=>{
    if(e.key==='Home'){view=initial();send(view);}
    else if(Object.hasOwn(keys,e.key))move(...keys[e.key]);
    else return;
    e.preventDefault();
  };
  send(view);
  return ()=>contacts.clear();
}

export function startRaster(canvas,r,controls,draw,finish,fail,module){
  const f=r.frames={count:0,readBytes:0,uploadBytes:0,gpuMs:null};
  r.numerics={policy:'relaxed-fp32-v1',ignoredNoContraction:13,limit:256};
  let display,job,started,clearContacts;
  const q=frameQueue(controls,requestAnimationFrame.bind(window),cancelAnimationFrame.bind(window),view=>{
    job=view;started=performance.now();
    return view.limit;
  });
  controls.wake=()=>{controls.parked=controls.paused;if(controls.paused)clearContacts?.();q.wake();};
  const lost=()=>fail('WebGL context lost. Reset the session.');
  canvas.addEventListener('webglcontextlost',lost);
  module.printErr=fail;
  module.onOpenCLComplete=(installed,status,clean)=>{
    canvas.removeEventListener('webglcontextlost',lost);
    clearContacts?.();display?.release();r.glReleased=true;
    queueMicrotask(()=>finish(installed&&!status&&f.count,clean,status?'Raster host status '+status:null));
  };
  globalThis.raster={
    admit(){
      try{
        if(r.adapter?.isFallbackAdapter!==false)throw Error('Hardware adapter required');
        const {width,height}=r.grid=sizesPlan.dispatch(r.size,64,r.limits);
        display=rasterDisplay(canvas,width,height);
        clearContacts=navigate(canvas,v=>{if(!controls.stop&&!controls.paused)q.render(v);});
        return width;
      }catch(e){fail(e);return 0;}
    },
    async next(heap,p){
      if(job){fail('Overlapping request');return 0;}
      const limit=await q.next();
      if(limit)heap.set([job.scale,job.x,job.y],p/4);
      return limit;
    },
    draw(heap,p,n){
      try{
        if(!job||n!==r.grid.bytes||p+n>heap.length)throw Error('Unexpected readback');
        f.computeMs=performance.now()-started;
        if(!controls.stop){
          display.paint(heap.subarray(p,p+n));
          r.camera=Object.fromEntries(Object.entries(job).map(([k,v])=>[k,Math.fround(v)]));
          f.frameMs=performance.now()-started;f.count++;f.readBytes+=n+4;f.uploadBytes+=n;
          draw();
        }
        return 1;
      }catch(e){fail(e);return 0;}
      finally{job=null;}
    }
  };
}
