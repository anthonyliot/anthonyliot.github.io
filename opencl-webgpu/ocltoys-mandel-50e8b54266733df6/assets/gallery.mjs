import {mandelStudy as sizesPlan} from './resolution.mjs';
import {demos,initial,mobile,requireGPU,pointBudget,workload,lifecycle,diagnostic,startupBudget} from './model.mjs';
const $=id=>document.getElementById(id);
const base=new URL('.',import.meta.url);
const file=name=>new URL(name,base).href;
let catalog;
try {
  const response=await fetch(file('catalog.json'));
  if(!response.ok) throw Error('Catalog HTTP '+response.status);
  catalog=await response.json();
  $('version').textContent='v'+catalog.version+' · '+catalog.revision.slice(0,9)+' · '+catalog.channel;
  const id=new URL(location.href).searchParams.get('demo');
  if(location.pathname.endsWith('demo.html')) demo(id);
  else home();
  $('loading').hidden=true;
} catch(e) { $('loading').textContent='Unable to load demo. '+e.message; }
function home(){
  $('gallery').hidden=false;
  for(const id of ['hello','mm1','mm2','lorenz','qjulia','fluid','particles','mandel']) {
    const d=demos[id];
    const entry=catalog.demos[id];
    if(!entry)continue;
    const card=document.createElement('article');
    const link='./demo.html?demo='+id;
    card.className=['lorenz','qjulia','fluid','particles','mandel'].includes(id)?'feature '+id:'';
    card.innerHTML=(entry.enabled?'<a class="art" href="'+link+'"><img alt="'+d.name+' GPU output" src="'+file(entry.preview)+'"></a>':'')+
      '<div class="copy"><div class="eyebrow">'+d.label+'</div><h2>'+d.name+'</h2><p>'+d.summary+
      '</p><small>'+d.requires+'<br>'+d.range+'</small><div class="links">'+
      (entry.enabled?'<a class="launch" href="'+link+'">Launch <span>↗</span></a>':'<span>Local only · rights pending</span>')+
      '<a href="#'+id+'">Notes</a></div></div>';
    $('cards').append(card);
    const note=document.createElement('details');
    note.id=id;
    note.innerHTML='<summary>'+d.name+'</summary><p>'+d.detail+'</p>';
    $('notes').append(note);
  }
  function jump(){
    const el=$(location.hash.slice(1));
    if (el?.tagName==='DETAILS') { el.open=true; el.scrollIntoView(); }
  }
  addEventListener('hashchange',jump);jump();
}
function demo(id) {
  const entry=catalog.demos[id], d=demos[id];
  if(!Object.hasOwn(catalog.demos,id) || !entry.enabled) throw Error('Unavailable in this distribution.');
  const small=mobile(navigator), points=id==='particles',moving=id==='lorenz'||points, julia=id==='qjulia', fluid=id==='fluid', mandel=id==='mandel', graphical=moving||julia||fluid||mandel;
  const life=lifecycle();
  let frame,controls,report,paused=false,cached=false,startup,logTime=0;
  const probe=graphical?document.createElement('canvas').getContext('webgl2'):null;
  const webgl=graphical?{available:!!probe, maxVertexAttribs:probe?.getParameter(probe.MAX_VERTEX_ATTRIBS),
    maxViewport:probe?Array.from(probe.getParameter(probe.MAX_VIEWPORT_DIMS)):[]}:null;
  document.title=d.name+' · OpenCL → WebGPU';
  if(entry.version)$('version').textContent='v'+entry.version+' · '+entry.revision.slice(0,9)+' · '+catalog.channel;
  $('demo').hidden=false;
  $('title').textContent=d.name;
  $('label').textContent=d.label;
  $('description').textContent=d.summary;
  $('poster').src=file(entry.preview);
  $('presetLabel').hidden=!julia;
  if(julia)$('run').textContent='Render';
  $('hint').textContent=points?'Drag to rotate. Scroll or drag with the right button to zoom. Timings include OpenCL readback.':julia?'Fixed camera · nearest sampling. Resize to scale the view. Timings are wall clock and include readback.':moving?'Timings are wall clock. Drag to rotate and lift the camera. Move the pointer to steer respawns. Escape stops.':
    id==='hello'?'Square above, cube below. Bar height uses a square-root scale.':'Output heatmap · darker cells have smaller values. Timings are wall clock.';
  if(mandel)$('hint').textContent='Drag to pan. Pinch, scroll or right-drag to zoom. Focus the image for arrow keys, Page Up / Down zoom, + / − iterations and Home to recenter.';
  $('fluidPanel').hidden=!fluid;
  $('size').parentElement.hidden=fluid;
  if(fluid){
    $('hint').textContent='Drag with one finger or the mouse. Signed divergence shows positive in cyan and negative in orange. '+
      'Pause to take a break. Reset to clear the fields. If a field exceeds its safe range, reset and start again.';
    $('view').onchange=$('vectors').onchange=()=>controls?.display?.(Number($('view').value),$('vectors').checked);
  }
  $('info').href='./NOTICE.txt';
  $('wide').hidden=!graphical;
  $('modeLabel').hidden=!entry.debug;
  if(!entry.debug) $('mode').querySelector('[value=debug]').remove();
  $('mode').value=entry.debug && new URL(location.href).searchParams.has('debug')?'debug':'production';
  for (const size of d.sizes) {
    const opt=new Option(mandel?sizesPlan.get(size).label:points?size.toLocaleString()+' particles':julia?size.replace('x',' × '):moving?size+'³ · '+(size**3).toLocaleString()+' particles':id==='hello'?'16 lanes · all counts':size+' × '+size,size);
    if (moving && size===128) {opt.disabled=true;opt.text+=' · unverified';}
    else if (moving&&!points) try {workload(size,small);} catch {opt.disabled=true;opt.text+=' · exceeds budget';}
    $('size').add(opt);
  }
  $('size').value=initial(id,small);
  const display=v=>v==null?'—':v.toLocaleString(undefined,{maximumFractionDigits:2});
  function makeReport(){
    const mode=$('mode').value, size=julia?$('size').value:Number($('size').value), files=entry[mode];
    return {demo:id,name:d.name,mode,size,preset:julia?$('preset').value:undefined,mobile:small,version:entry.version??catalog.version,revision:entry.revision??catalog.revision,
      bundle:base.pathname.split('/').at(-2),toolchain:catalog.toolchain,wasm:files['main.wasm'],shader:entry.shader,
      browser:navigator.userAgent,platform:navigator.platform,webgpu:!!navigator.gpu,secure:isSecureContext,
      webgl,
      memory:points?pointBudget(size):moving?workload(size,small):null,waits:0,compilation:[],errors:[],cleanup:null,pass:null};
  }
  function trace(){
    if(report.mode!=='debug')return null;
    const source=frame?.contentWindow?.clDiagnostic;
    if(!fluid||!source)return source;
    return {snapshot(){
      const snapshot=source.snapshot(), pipelines=new Map();
      const commands=[];
      for(const e of snapshot.records){
        if(e.category!=='WEBGPU')continue;
        if(e.action==='pipeline')pipelines.set(e.args.id,e.name);
        if(e.action!=='dispatch')continue;
        const kernel=pipelines.get(e.args.pipeline);
        commands.push({kernel,command:e.command,groups:e.args.x,
          sweep:kernel==='pressure_solve'?commands.length-2:undefined});
        if(commands.length===25)break;
      }
      report.firstSolve=commands;
      return snapshot;
    }};
  }
  function updateLog(){
    if (!$('debug').open) return;
    const text=diagnostic(report,trace(),$('filter').value);
    const f=report.frames;
    if((fluid||moving)&&f){
      const s=Math.floor(f.elapsedMs/1000);
      const time=[Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':');
      $('log').textContent='Active '+time+' · '+f.steps+' simulation steps\n\n';
    }else $('log').textContent='';
    $('log').textContent+=text.length>32000?text.slice(0,32000)+'… Export for all captured records.':text;
  }
  function draw(){
    const running=life.phase==='running', busy=running || life.phase==='retiring';
    const f=report.frames, m=report.matrix;
    if(startup){
      if(!running||f?.count||controls.stop)cancelStartup();
      else startup.update(!controls.paused);
    }
    $('run').hidden=julia?life.phase==='retiring':busy;
    if(julia)$('run').disabled=!!report.errors.length || (running && (report.busy||!f?.count||controls.paused));
    $('preset').disabled=life.phase==='retiring';
    $('reset').disabled=!frame || life.phase==='retiring' || (busy && !julia && (!(moving||fluid||mandel) || !f?.count));
    $('pause').hidden=!running || !graphical || !f?.count;
    $('pause').textContent=paused?'Resume':'Pause';
    for (const key of ['mode','size','stacks']) $(key).disabled=busy && !(julia && running && key==='size');
    $('stacksLabel').hidden=$('filterLabel').hidden=report.mode!=='debug';
    const status=report.errors[0] || (life.phase==='retiring'?'Finishing in-flight work…':
      running && julia?(controls?.paused?'Paused':report.busy?'Rendering…':f?.count?'Rendered · ready':'Starting GPU work…'):
      running?(controls?.parked?'Paused':f?.count?'Running':'Starting GPU work…'):
      report.pass?(moving||fluid?'Stopped · cleanup verified':'Verified · cleanup complete'):
      report.memory?'Estimated peak '+display(report.memory.peak/2**20)+' MiB · capacity checked at start':'Ready');
    if ($('state').value!==status) $('state').value=status;
    $('state').className=report.errors.length?'error':'';
    $('device').textContent=[d.requires,report.adapter?.vendor,report.adapter?.architecture,report.webgl?.version].filter(Boolean).join(' · ');
    const values=mandel?[
      ['Renders',f?.count],['Zoom',report.camera?3.5/report.camera.scale:null],['Iterations',report.camera?.limit],
      ['Compute + read · ms',f?.computeMs],['Frame · ms',f?.frameMs],['Upload · B/frame',report.grid?.bytes]]:
      fluid?[
      ['Rendered FPS',f?.fps],['Steps / s',f?.stepsPerSecond],['Steps',f?.steps],
      ['Frame · ms',f?.frameMs],['Step · ms',f?.stepMs],['Dispatch + finish · ms',f?.dispatchFinishMs],
      ['Grid','96 × 96'],['Sweeps / step',f?.pressureSweeps],['Dispatches',f?.dispatches],
      ['Read · B/step',f?.steps?f.readBytes/f.steps:null],['GL upload · B/step',f?.steps?f.uploadBytes/f.steps:null],['Renders',f?.count]]:
      julia?[['Renders',f?.count],['Frame · ms',f?.frameMs],['Dispatch submit · ms',f?.submitMs],
      ['Compute + read · ms',f?.computeMs],['Read · B/frame',report.grid?.bytes],['Upload · B/frame',report.grid?.bytes]]:
      moving?[['Rendered FPS',f?.fps],['Frame · ms',f?.frameMs],[points?'Compute + read · ms':'Dispatch + finish · ms',points?f?.computeReadMs:f?.dispatchFinishMs],
      ['Particles',report.memory.particles],['Read · B/frame',f?.count?f.readBytes/f.count:null],['GL upload · B/frame',f?.count?f.uploadBytes/f.count:null]]:
      id==='hello'?[['Original squares',report.checks?.original],['Comparisons',report.comparisons],['Events',report.checks?.events]]:
      [['Elements verified',report.comparisons],['Dispatch + finish · ms',m?.dispatchFinishMs],['Max abs. error',m?.maxError],
       ['Upload + alloc · ms',m?.allocationUploadMs],['Readback · ms',m?.readbackMs],['Host total · ms',m?.totalMs]];
    $('metrics').innerHTML=values.map(([key,v])=>'<div>'+key+'<strong>'+display(v)+'</strong></div>').join('');
    if (f?.count || report.comparisons) $('mount').style.visibility='visible';
    if(!running || ($('debug').open && performance.now()-logTime>1000)) {
      logTime=performance.now();updateLog();
    }
  }
  function configure(){
    report=makeReport();
    try {
      requireGPU(report.secure,report.webgpu);
      if (graphical && !webgl.available) throw Error('WebGL 2 is unavailable on this device.');
      if (graphical && (webgl.maxVertexAttribs<2 || webgl.maxViewport.some(n=>n<1024)))
        throw Error('WebGL 2 viewport or vertex inputs are insufficient.');
    } catch(e) { report.errors.push(e.message); }
    $('run').disabled=!!report.errors.length;
    draw();
  }
  function cancelStartup(){
    startup?.cancel();
    startup=null;
  }
  function clear(){
    cancelStartup();
    frame?.remove();frame=null;controls=null;paused=false;
    $('mount').style.visibility='hidden';
    configure();
  }
  $('mode').onchange=clear;
  const render=()=>{
    if(controls?.render)controls.render($('size').value,$('preset').value);
    else if(controls) {report.size=$('size').value; report.preset=$('preset').value;}
  };
  $('size').onchange=$('preset').onchange=()=>{
    if(julia && life.phase==='running')render();
    else if(life.phase!=='retiring')clear();
  };
  $('run').onclick=()=>{
    if(julia && life.phase==='running')return render();
    if (!life.start()) return;
    clear();
    life.visibility(cached||document.hidden);
    const owner=controls={paused:life.paused,stop:false};
    if(fluid)Object.assign(controls,{view:Number($('view').value),vectors:$('vectors').checked});
    frame=document.createElement('iframe');
    frame.title=d.name+' output';
    frame.onload=()=>{
      if(owner!==controls)return;
      frame.onload=null;
      if(!frame?.contentWindow?.execute) return done('Unable to load the demo engine');
      frame.contentWindow.execute({r:report,controls,draw,done,stacks:$('stacks').checked,files:entry[report.mode]});
    };
    function done(error){
      if(owner!==controls)return;
      cancelStartup();
      if(error)report.errors.push(error);
      const reset=life.phase==='retiring';
      life.finish();
      draw();
      if(reset) $('mount').style.visibility='hidden';
    }
    startup=startupBudget(45000,()=>{
      if (owner===controls && !report.frames?.count && life.phase==='running') {
        report.errors.push('Startup delayed. Waiting for outstanding GPU work to retire.');
        controls.stop=true;controls.wake?.();draw();
      }
    });
    frame.src=file('engine.html');
    $('mount').append(frame);
    draw();
  };
  function sync(){
    life.visibility(cached||document.hidden);
    if(controls){controls.paused=life.paused;if(fluid||points||mandel)controls.parked=controls.paused;controls.wake?.();draw();}
  }
  document.addEventListener('visibilitychange',sync);
  addEventListener('pagehide',e=>{
    cached=true;
    if(controls&&!e.persisted)controls.stop=true;
    sync();
  });
  addEventListener('pageshow',()=>{cached=false;sync();});
  $('pause').onclick=()=>{paused=!paused;life.pause(paused);sync();draw();};
  $('reset').onclick=()=>{
    if (life.stop()) { controls.stop=true;controls.wake?.();draw(); }
    else clear();
  };
  addEventListener('keydown',e=>{if(e.key==='Escape' && controls && graphical && !document.fullscreenElement){controls.stop=true;controls.wake?.();}});
  $('wide').onclick=async()=>{
    const stage=$('stage');
    if(document.fullscreenElement) return document.exitFullscreen();
    if(stage.requestFullscreen && !stage.classList.contains('expanded'))
      try {await stage.requestFullscreen();return;} catch { /* use the in-page control on iOS */ }
    $('wide').textContent=stage.classList.toggle('expanded')?'Exit full screen':'Full screen';
  };
  document.onfullscreenchange=()=>{$('wide').textContent=document.fullscreenElement?'Exit full screen':'Full screen';};
  $('debug').ontoggle=$('filter').onchange=updateLog;
  $('save').onclick=()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([diagnostic(report,trace(),$('filter').value)],{type:'application/json'}));
    a.download=id+'-'+catalog.revision.slice(0,9)+'.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
  configure();
}
