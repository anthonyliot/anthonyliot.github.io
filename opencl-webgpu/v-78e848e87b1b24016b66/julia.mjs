// The ordinal pairs below match the four source prefixes registered in Wasm.
export const grids=['32x32','64x32','64x64','128x128'];
export function juliaRequest(size,preset,limits) {
  const i=grids.indexOf(size);
  if(i<0 || !['C','A'].includes(preset)) throw Error('Unsupported QJulia resolution or preset');
  const [width,height]=size.split('x').map(Number);
  const bytes=width*height*4, groups=[width/8,height/32,1];
  const required={maxBufferSize:bytes,maxStorageBufferBindingSize:bytes,maxComputeWorkgroupSizeX:8,
    maxComputeInvocationsPerWorkgroup:256,maxComputeWorkgroupsPerDimension:Math.max(...groups),
    maxUniformBufferBindingSize:48,maxStorageBuffersPerShaderStage:1,maxUniformBuffersPerShaderStage:1,
    maxBindingsPerBindGroup:2};
  if(limits) for(const [name,n] of Object.entries(required))
    if(!Number.isSafeInteger(limits[name])||limits[name]<n) throw Error(name+' must be at least '+n);
  return {size,preset,width,height,bytes,groups,code:2+i*2+Number(preset==='A')};
}

// State changes only enqueue intent. The C owner asks for another frame
// after all Asyncify operations and the previous texture upload have retired.
export function frameQueue(controls,raf,cancel,deliver,preferRedraw=false) {
  let redrawn=false,pending,resolve,scheduled,resize=false;
  function wake() {
    if(!resolve) return;
    if(controls.stop) {
      if(scheduled!=null)cancel(scheduled);
      const end=resolve;resolve=null;end(0);return;
    }
    if(controls.paused||scheduled!=null||(!pending&&!resize))return;
    scheduled=raf(()=>{
      scheduled=null;
      if(controls.paused||controls.stop)return wake();
      const next=resolve;resolve=null;
      // Continuous viewers may service a display-only request ahead of a step.
      // Keep its pending intent and never allow two redraws to starve a solve.
      if(preferRedraw&&resize&&!redrawn){
        resize=false;redrawn=true;next(1);return;
      }
      redrawn=false;
      const job=pending;pending=null;resize=false;
      next(job?deliver(job):1);
    });
  }
  return {
    next(){if(resolve)throw Error('Overlapping frame');return new Promise(r=>{resolve=r;wake();});},
    render(job){pending=job;wake();},
    resize(){resize=true;wake();},
    wake
  };
}

export function juliaViewer(canvas,r,controls,draw,finish,fail) {
  const stats=r.frames={count:0,redraws:0,readBytes:0,uploadBytes:0,textureAllocations:0,gpuMs:null};
  let active,gl;
  const queue=frameQueue(controls,fn=>requestAnimationFrame(fn),id=>cancelAnimationFrame(id),job=>{
    try {
      if(!r.limits)throw Error('Missing WebGPU limits');
      juliaRequest(job.size,job.preset,r.limits);
      if(!gl) {
        gl=canvas.getContext('webgl2');
        if(!gl || gl.isContextLost())throw Error('WebGL 2 unavailable');
        r.webgl={available:true,version:gl.getParameter(gl.VERSION),renderer:gl.getParameter(gl.RENDERER),
          maxTexture:gl.getParameter(gl.MAX_TEXTURE_SIZE),maxViewport:Array.from(gl.getParameter(gl.MAX_VIEWPORT_DIMS))};
      }
      if(r.webgl.maxTexture<job.width || r.webgl.maxViewport.some(n=>n<1024))
        throw Error('Insufficient WebGL texture or viewport limits');
      active=job;
      r.busy=true;draw();
      return job.code;
    } catch(e) {fail(e);return 0;}
  });
  controls.wake=queue.wake;
  controls.render=(size,preset)=>{
    try {queue.render(juliaRequest(size,preset));}
    catch(e) {fail(e);queue.wake();}
  };
  controls.render(r.size,r.preset);
  addEventListener('resize',queue.resize);
  canvas.addEventListener('webglcontextlost',()=>{fail('WebGL context lost');queue.wake();});
  globalThis.julia={
    next:queue.next,
    scale(w,h) {
      const ratio=w/h;
      canvas.style.setProperty('width','min(100vw,'+ratio*100+'dvh)','important');
      canvas.style.setProperty('height','min('+(100/ratio)+'vw,100dvh)','important');
      canvas.style.cursor='default';canvas.style.imageRendering='pixelated';
      const width=Math.min(innerWidth,innerHeight*ratio)*devicePixelRatio;
      return Math.max(1,Math.min(1024/w,Math.ceil(width/w)));
    },
    present(heap,ptr,w,h,code,submitMs,computeMs,uploadMs,frameMs) {
      try {
        r.extent=[canvas.width,canvas.height];
        if(code===1){stats.redraws++;draw();return;}
        if(code!==active.code||w!==active.width||h!==active.height||ptr+active.bytes>heap.length)
          throw Error('Unexpected output extent');
        let hits=0;
        for(let j=ptr;j<ptr+active.bytes;j+=4) {
          if(heap[j+3]===255)hits++;
          else if(heap[j+3] || heap[j]!==38 || heap[j+1]!==38 || heap[j+2]!==38)
            throw Error('Invalid alpha or background pixel');
        }
        if(!hits || hits===w*h)throw Error('Missing QJulia hits or misses');
        if(r.grid?.size!==active.size)stats.textureAllocations++;
        r.grid=active;r.size=active.size;r.preset=active.preset;
        r.numerics={epsilon:Math.fround(.003),hits,misses:w*h-hits,rgba:'RGBA8',rowBytes:w*4,
          noContractionIgnored:70,validation:'Alpha and background checked. No CPU comparison in viewer.'};
        stats.count++;
        stats.readBytes+=active.bytes;stats.uploadBytes+=active.bytes;
        Object.assign(stats,{frameMs,submitMs,computeMs,uploadMs});
        r.busy=false;draw();
      } catch(e){fail(e);}
    },
    released(clean){r.glReleased=clean;},
    finish(line,clean) {
      removeEventListener('resize',queue.resize);
      r.busy=false;
      finish(clean && !line && r.glReleased,clean && r.glReleased,line?'QJulia failed at host check '+line:null);
    }
  };
}
