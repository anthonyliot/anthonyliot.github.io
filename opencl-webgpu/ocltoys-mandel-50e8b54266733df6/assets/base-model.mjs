import {mandelStudy as sizesPlan} from './resolution.mjs';
import {grids} from './julia.mjs';
export const demos = {
  lorenz: {
    name: 'Lorenz Attractor', label: '04 / PARTICLES', target: 'lorenz', requires: 'WebGPU + WebGL 2',
    sizes: [16,32,64,128], range: '4,096 – 262,144 particles',
    summary: 'Steer a cloud of particles through a chaotic flow. OpenCL updates the simulation and OpenGL draws each frame.',
    detail: 'Andrey Tuganov’s 2013 attractor, adapted for WebGPU and WebGL 2. Each 64-lane group updates position, color and lifetime. Two readbacks feed two vertex buffers. The fixed step is 1/60 s. Only short FP32 sequences have a numerical bound. Long trajectories diverge.'
  },
  qjulia: {
    name:'Quaternion Julia', label:'05 / QUATERNION FRACTAL', target:'qjulia',requires:'WebGPU + WebGL 2',
    sizes:grids,range:'32 × 32 – 128 × 128 · two presets',
    summary:'Trace a slice of a four-dimensional Julia set. Switch between two fixed fractals to compare their shapes and lighting.',
    detail:'Apple’s 2008 QJulia Copying example. The original OpenCL kernel writes RGBA8 pixels in 8 × 32 groups. A blocking read feeds a nearest-filtered WebGL texture. The eye is fixed and epsilon is 0.003. Preset C uses the initial orbit and blue material. A uses the second tested orbit and a warm material. Only these finite samples have been checked. Strict floating-point rounding is unsupported.'
  },
  hello: {
    name: 'Hello OpenCL', label: '01 / ARITHMETIC', target: 'hello', requires: 'WebGPU',
    sizes: [16], range: '16 lanes · 4 counts',
    summary: 'Compare square and cube kernels, from the first input to the last untouched lane.',
    detail: 'The original host checks 16,384 squares. The smaller run checks counts 0, 1, 10 and 16 for both kernels, including the untouched guard values. Two intentional build failures test exact-source admission and option rejection.'
  },
  mm1: {
    name: 'Matrix multiplication', label: '02 / MM1', target: 'matrix', requires: 'WebGPU · 256 threads',
    sizes: [16,32,64,128,256,512], range: '16² – 512² elements',
    summary: 'Compute one dot product per lane and compare every element with a CPU reference.',
    detail: 'MM1 uses 16 × 16 workgroups and global memory. This driver runs the original square counter inputs. Exact products and partial sums require exact output. Otherwise the binary64 comparison uses a dot-product bound scaled by the sum of absolute products.'
  },
  mm2: {
    name: 'Tiled multiplication', label: '03 / MM2', target: 'matrix', requires: 'WebGPU · 2 KiB shared',
    sizes: [16,32,64,128,256,512], range: '16² – 512² elements',
    summary: 'Reuse two 16 × 16 tiles in workgroup memory with synchronized loads and reads.',
    detail: 'MM2 retains uniform local-memory barriers and 256 lanes per group. Square workloads satisfy the audited M ≥ K ≥ N stride restriction. Every result is checked with the MM1 numerical policy.'
  },
  fluid: {
    name:'Fluid Simulation', label:'06 / FLUID DYNAMICS', target:'fluid', requires:'WebGPU + WebGL 2',
    sizes:[96], range:'96 × 96 · 20 pressure sweeps',
    summary:'Drag to stir the dye. Follow the flow with velocity vectors or inspect where the fluid converges and spreads.',
    detail:'Adapted from Kristofer Schlachter’s OpenCLFluids and Anthony Liot’s WebCLTranslator. Each step submits 25 kernels, alternating pressure buffers through 20 Jacobi sweeps to avoid the original in-place race. A WebGL texture displays the newest dye and velocity with pre-projection divergence. Only bounded scripted histories have numerical checks. The simulation runs until you stop it or a field leaves the checked range. Reset clears the fields.'
  },
  particles: {
    name:'Particles',label:'07 / ADVENTURES IN OPENCL',target:'particles',requires:'WebGPU + WebGL 2',
    sizes:[4096,16384],range:'4,096 or 16,384 particles',
    summary:'Tilt a ring of red sparks. Gravity pulls each spark back as it fades and returns to its starting point.',
    detail:'Ian Johnson’s Part 2 tutorial from WebCLTranslator. Five float4 arrays carry position, color, velocity and respawn data. The original update uses two explicit FP32 literals here. OpenCL computes each step at dt = 0.01. WebGL draws two completed readbacks as translucent points. Numerical comparisons cover 120 steps per preset.'
  },
  mandel: {
    name:'MandelGPU',label:'08 / ESCAPE TIME',target:'mandel',requires:'WebGPU + WebGL 2',
    sizes:sizesPlan.entries.map(e=>e.width),range:'127 × 128 through 1020 × 1024 · up to 256 iterations',
    summary:'Explore the edge of the Mandelbrot set. Brighter contours mark points that take longer to escape.',
    detail:'David Bucciarelli’s MandelGPU v1.3, scalar path. One work item advances one orbit. WebGL displays the completed RGBA readback. The original palette maps both immediate escape and the iteration limit to black. Relaxed FP32 can shift fine boundaries. See Credits for the original MIT license.'
  }
};
export function mobile(nav) {
  return /Android|iPhone|iPod|iPad|Mobile/i.test(nav.userAgent) || (nav.platform==='MacIntel' && nav.maxTouchPoints>1);
}
export function initial(id, small) {
  if(id==='mandel')return small?127:255;
  if(id==='particles')return small?4096:16384;
  if(id==='fluid')return 96;
  if(id==='qjulia')return small?'64x64':'128x128';
  return id==='hello'?16:id==='lorenz'?(small?16:32):64;
}
export function requireGPU(secure, gpu) {
  if (!secure) throw Error('WebGPU requires HTTPS or a secure loopback address.');
  if (!gpu) throw Error('WebGPU is unavailable. Use a browser and device with WebGPU enabled.');
}
export function pointBudget(count,limits) {
  if(!demos.particles.sizes.includes(count))throw Error('Unsupported particle count');
  const bytes=(count+1)*16;
  // Both compiled variants must be legal. Reserve for the smaller divisor, too.
  const required={maxBufferSize:bytes,maxStorageBufferBindingSize:bytes,
    maxComputeWorkgroupSizeX:64,maxComputeInvocationsPerWorkgroup:64,
    maxComputeWorkgroupsPerDimension:count/16,maxStorageBuffersPerShaderStage:5,
    maxUniformBufferBindingSize:16,maxUniformBuffersPerShaderStage:1,maxBindingsPerBindGroup:6};
  if(limits)for(const [name,min] of Object.entries(required))
    if(!Number.isSafeInteger(limits[name])||limits[name]<min)throw Error(name+' must be at least '+min);
  return {particles:count,allocatedHostFields:5*16*(16384+1),gpuFields:5*bytes,
    readBytes:2*bytes,vbo:32*count,required};
}
export function workload(side, small, limits) {
  if (!demos.lorenz.sizes.includes(side)) throw Error('Unsupported cube side');
  const particles=side**3, groups=particles/64, vector=16*particles;
  const host=36*particles, gpu=host, vbo=32*particles, mapped=vector, upload=32*particles;
  // Reserve space for the runtime, transient host copies, staging and canvas.
  // No portable API reports the amount of device memory still free.
  const heap=Math.max(48*2**20, host + upload + 16*2**20);
  const budget=(small?128:512)*2**20;
  const peak=heap+gpu+vbo+mapped+upload+32*2**20;
  if (![peak,heap,groups,vector].every(Number.isSafeInteger) || heap>160*2**20 || peak>budget)
    throw Error('Workload exceeds the conservative memory budget. Select a smaller cube.');
  const required={maxBufferSize:vector,maxStorageBufferBindingSize:vector,
    maxComputeWorkgroupSizeX:64,maxComputeInvocationsPerWorkgroup:64,
    maxComputeWorkgroupsPerDimension:groups,maxStorageBuffersPerShaderStage:3,
    maxUniformBufferBindingSize:80,maxUniformBuffersPerShaderStage:1,maxBindingsPerBindGroup:4};
  if (limits) for (const [name,min] of Object.entries(required))
    if (!Number.isSafeInteger(limits[name]) || limits[name]<min) throw Error(name+' must be at least '+min);
  return {particles,groups,host,gpu,vbo,mapped,upload,heap,peak,budget,required};
}
export function lifecycle() {
  let phase='idle', paused=false, hidden=false;
  return {
    get phase(){ return phase; },
    get paused(){ return hidden || paused; },
    start(){ if (phase==='running'||phase==='retiring') return false;
      phase='running'; paused=false; return true; },
    pause(value){ if (phase==='running') paused=value; },
    visibility(value){ hidden=value; },
    stop(){ if (phase!=='running') return false; phase='retiring'; return true; },
    finish(){ phase='finished'; }
  };
}
export async function asset(url, expected) {
  const response=await fetch(url);
  const name=new URL(url).pathname.split('/').pop();
  if (!response.ok) throw Error(name+' HTTP '+response.status);
  const bytes=new Uint8Array(await response.arrayBuffer());
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
    b=>b.toString(16).padStart(2,'0')).join('');
  if (hash!==expected) throw Error(name+' failed integrity verification. Reload the gallery.');
  return bytes;
}
export function diagnostic(report, trace, category) {
  const snapshot=trace?.snapshot();
  if (snapshot && category!=='ALL') snapshot.records=snapshot.records.filter(r=>r.category===category);
  return JSON.stringify({...report,trace:snapshot,filter:snapshot?category:undefined},null,2);
}

// Monotonic active time from the first completed step. Visibility and user
// pauses can overlap. Each fresh module owns its own clock.
export function sessionClock(frames,now=()=>performance.now()){
  let since;
  frames.elapsedMs=0;
  return function update(suspended){
    const at=now();
    if(since!=null)frames.elapsedMs+=at-since;
    since=suspended||!frames.steps?undefined:at;
  };
}

// A suspended page cannot deliver its first animation frame. Count only
// foreground work. A queued callback must also belong to the live interval.
export function startupBudget(ms,expire,clock=globalThis) {
  let remaining=ms, active, finished=false;
  function suspend() {
    if(!active)return;
    clock.clearTimeout(active.id);
    remaining=Math.max(0,remaining-(clock.performance.now()-active.at));
    active=null;
  }
  return {
    update(eligible){
      if(!eligible)return suspend();
      if(finished||active)return;
      const ticket=active={at:clock.performance.now()};
      ticket.id=clock.setTimeout(()=>{
        if(active!==ticket)return;
        active=null;
        finished=true;
        expire();
      },remaining);
    },
    cancel(){finished=true;suspend();}
  };
}
