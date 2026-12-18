export * from './base-model.mjs';
import {demos} from './base-model.mjs';
Object.assign(demos.mandel,{
  name:'OCLToys MandelGPU',label:'09 / OCLTOYS',
  summary:'Explore escape time. Drag to pan, pinch to zoom and change the iteration limit to reveal fine detail.',
  detail:'OCLToys 1.0 · scalar kernel, one orbit per invocation. Iterations are bounded from 32 to 256. RGBA8 replaces the old luminance copy. Boundary pixels can vary under relaxed FP32. See Credits and Source for GPL terms and modifications.'
});
