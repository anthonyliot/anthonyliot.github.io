// Editable viewer. The only renderer is the installed OpenCL port in probe.wasm.
const $=id=>document.getElementById(id);
const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d',{alpha:false});
const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
  v=>v.toString(16).padStart(2,'0')).join('');
const info={runs:[],errors:[],hidden:0,visible:0,agent:navigator.userAgent};
const say=(label,text)=>{$('activity').textContent=label;$('status').textContent=text};
const settings={size:matchMedia('(max-width:760px)').matches?256:512,fog:1,samples:4};
const values={size:[256,512],fog:[1,2],samples:[1,2,4]};
let cfg,module,pending,revision=0,active=false,paused=false,wake,broken=false;
let reference;
// Each qualified device produced a distinct first image for every grid and
// atmosphere. Lock the entire document to one sequence, including after resets.
// A step cannot switch references or admit a new digest at runtime.
function verifySample(config,prior,width,fog,step,digest){
  if(!prior&&step!==1)throw Error('Missing initial reference');
  const choices=prior?[prior]:config.m5?['sizes','m5']:['sizes'];
  const matches=choices.filter(k=>config[k]?.[width]?.[fog-1]?.[step-1]===digest);
  if(matches.length!==1||!/^[0-9a-f]{64}$/.test(digest))throw Error('Output differs from the verified WebGPU frame');
  return matches[0];
}
const yieldTurn=()=>new Promise(ok=>setTimeout(ok,0));
function signal(){wake?.();wake=null}
function fail(reason){
  if(broken)return;
  broken=true;++revision;pending=null;signal();
  const text=String(reason).slice(0,210);
  info.errors.push(text);say('Stopped',text+' · Reload to retry');
  $('status').classList.add('warn');
  for(const key of ['fog','size','samples','reset','pause','stop'])$(key).disabled=true;
  dispatchEvent(new CustomEvent('vista-error',{detail:text}));
}
function select(key,value){
  if(!values[key].includes(value))throw Error('Unsupported render setting');
  settings[key]=value;
  for(const b of $(key).querySelectorAll('button'))b.setAttribute('aria-pressed',String(Number(b.value)===value));
}
for(const key of Object.keys(values)){
  select(key,settings[key]);
  for(const b of $(key).querySelectorAll('button'))b.onclick=()=>{
    if(broken||settings[key]===Number(b.value))return;
    select(key,Number(b.value));
    if(module)queue();
  };
}
function queue(){
  if(broken||!module)return;
  pending={id:++revision,...settings};
  paused=false;$('pause').textContent='Pause';
  $('reset').disabled=$('stop').disabled=$('pause').disabled=false;
  $('bar').max=settings.samples;$('bar').value=0;
  $('steps').textContent='0 / '+settings.samples+(settings.samples===1?' sample':' samples');
  if(!canvas.hidden)$('badge').textContent='Previous frame';
  say('Starting',active?'Retiring the previous render…':'Preparing the scene…');
  signal();runLatest().catch(fail);
}
function stop(){
  if(broken)return;
  ++revision;pending=null;signal();paused=false;
  $('pause').disabled=$('stop').disabled=true;
  $('pause').textContent='Pause';
  if(active)say('Stopping','Checking buffers and finishing queued work…');
}
async function ready(id){
  while(id===revision&&(paused||document.hidden)){
    say('Paused',document.hidden?'Waiting for the page to return':'Paused · Resume to continue');
    await new Promise(resolve=>wake=resolve);
  }
  return id===revision;
}
async function runLatest(){
  if(active)return;
  active=true;
  try{
    while(pending&&!broken){
      const job=pending;pending=null;
      await yieldTurn();
      if(await ready(job.id)&&job.id===revision)await render(job);
    }
    if(!broken){
      $('stop').disabled=$('pause').disabled=true;
      $('pause').textContent='Pause';
      const last=info.runs.at(-1);
      const finished=last?.id===revision;
      say(finished?'Complete':'Stopped',finished?'Image verified · Buffers released':'Stopped · Buffers released');
      document.body.dataset.state=finished?'complete':'stopped';
      dispatchEvent(new CustomEvent('vista-idle',{detail:last}));
    }
  }finally{active=false}
  if(pending&&!broken)await runLatest();
}

function present(r,rgb){
  const {size:w,fog,samples,frames}=r,h=w*9/16,step=frames.length;
  const next=ctx.createImageData(w,h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const pos=(y*w+x)*3,index=((h-1-y)*w+x)*4;
    next.data[index]=rgb[pos];next.data[index+1]=rgb[pos+1];next.data[index+2]=rgb[pos+2];next.data[index+3]=255;
  }
  if(canvas.width!==w){canvas.width=w;canvas.height=h}
  ctx.putImageData(next,0,0);
  canvas.hidden=false;$('still').hidden=true;
  $('png').disabled=$('zoom').disabled=false;
  $('steps').textContent=step+' / '+samples+(samples===1?' sample':' samples');
  $('badge').textContent=w+' × '+h+' · '+(fog===1?'Light haze':'Dense fog');
  $('bar').value=step;
  const {ms,bytes,dispatches}=frames.at(-1);
  const total=frames.reduce((a,v)=>a+v.ms,0);
  $('time').textContent=ms.toFixed(1)+' ms';
  $('rate').textContent=(step*1000/Math.max(.001,total)).toFixed(1);
  $('dispatches').textContent=dispatches.toLocaleString();
  $('storage').textContent=(bytes/1048576).toFixed(1)+' MiB';
  $('device').textContent=(r.adapter.vendor||'Hardware')+' · WebGPU · '+w+' × '+h+
    ' pixels · '+(rgb.length*4+4*r.bands).toLocaleString()+' bytes read per sample';
  dispatchEvent(new CustomEvent('vista-frame',{detail:r}));
}

function render(job){
  return new Promise((resolve,reject)=>{
    const {id,fog,size:w,samples}=job;
    document.body.dataset.state='rendering';
    const r={...job,frames:[],waits:0,ends:0,max:0,bands:(w/256)**2,submitted:0,start:performance.now()};
    info.runs.push(r);if(info.runs.length>16)info.runs.shift();
    const el=document.createElement('iframe');
    el.setAttribute('aria-hidden','true');el.tabIndex=-1;
    el.style='position:absolute;left:0;top:0;width:1px;height:1px;opacity:0;border:0;pointer-events:none';
    document.body.append(el);
    const realm=el.contentWindow;
    let work=Promise.resolve(),band=0,ms=0,dispatches=0,start=0;
    const rgb=new Uint8Array(w*(w*9/16)*3);
    realm.runtimeTrace={
      adapter:a=>{r.adapter={...a};if(a.isFallbackAdapter!==false)fail('Hardware WebGPU required')},
      begin:()=>{r.max=Math.max(r.max,++r.waits-r.ends)},
      end:ok=>{++r.ends;if(!ok)fail('A GPU wait failed')},error:fail
    };
    realm.vista={
      audit:false,width:w,
      async next(step){
        await work;
        if(step===samples||id!==revision)return -1;
        if(step!==r.frames.length||band){fail('Incorrect sample order');return -1}
        if(!await ready(id)||id!==revision)return -1;
        return step?0:fog;
      },
      async ready(index,bands){
        if(id!==revision)return 0;
        if(index!==band||bands!==r.bands){fail('Incorrect band order');return 0}
        await yieldTurn();
        if(!await ready(id)||id!==revision)return 0;
        say('Rendering','Tracing sample '+(r.frames.length+1)+' of '+samples+'…');
        start=performance.now();return 1;
      },
      frame(step,codes,mean,count,bytes){
        ms+=performance.now()-start;r.submitted+=count;
        if(id!==revision)return;
        if(!r.adapter||mean!==null||step!==r.frames.length+1||codes.length!==110592||
           codes.some(v=>v>255)||count!==(step===1?466:468)){
          fail('Incomplete OpenCL readback');return;
        }
        rgb.set(codes,band*110592);dispatches+=count;
        if(++band!==r.bands)return;
        band=0;
        work=(async()=>{
          const digest=await sha(rgb);
          reference=verifySample(cfg,reference,w,fog,step,digest);
          r.reference=reference;
          if(!await ready(id)||id!==revision)return;
          r.frames.push({step,digest,ms,dispatches,bytes,readback:r.bands*442372});
          ms=0;dispatches=0;
          present(r,rgb);
        })().catch(fail);
      }
    };
    realm.addEventListener('error',e=>fail(e.message));
    realm.addEventListener('unhandledrejection',e=>fail(e.reason));
    realm.Module={
      instantiateWasm(imports,accept){
        WebAssembly.instantiate(module,imports).then(instance=>accept(instance,module)).catch(reject);
        return {};
      },
      print:s=>{if(/^vista closed /.test(s))r.release=s},printErr:fail,onAbort:reject,
      async onOpenCLComplete(installed,status,clean){
        await work;
        Object.assign(r,{installed,status,clean,ms:performance.now()-r.start});
        if(!installed||status||!clean||r.waits!==r.ends||r.max>1||!r.release||
           (id===revision&&r.frames.length!==samples)){
          reject(Error('Incomplete execution or cleanup'));return;
        }
        await yieldTurn();el.remove();resolve();
      }
    };
    const script=realm.document.createElement('script');
    script.src=new URL('probe.js',location.href).href;
    script.integrity='sha256-'+btoa(String.fromCharCode(...cfg.js.match(/../g).map(x=>parseInt(x,16))));
    script.onerror=()=>reject(Error('Loader verification failed'));
    realm.document.head.append(script);
  });
}

$('reset').onclick=queue;
$('stop').onclick=stop;
$('pause').onclick=()=>{
  paused=!paused;$('pause').textContent=paused?'Resume':'Pause';
  if(paused)say('Pausing','Finishing the current band…');
  signal();
};
function download(url,name){
  const a=document.createElement('a');a.href=url;a.download=name;a.click();
}
$('png').onclick=()=>download(canvas.toDataURL(),'vista-'+canvas.width+'.png');
$('json').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(info,null,2)],{type:'application/json'}));
  download(url,'vista.json');setTimeout(()=>URL.revokeObjectURL(url),1500);
};

const stage=$('stage');let pointer;
function clearPointer(){pointer=null}
$('zoom').onclick=()=>{
  clearPointer();
  const zoom=stage.classList.toggle('zoomed');
  stage.style.removeProperty('--x');stage.style.removeProperty('--y');
  $('zoom').setAttribute('aria-pressed',String(zoom));
  $('zoom').textContent=zoom?'1×':'2×';
  $('zoom').setAttribute('aria-label',zoom?'Show full image':'Magnify image');
};
function pan(e){
  if(e.pointerId!==pointer)return;
  const box=stage.getBoundingClientRect();
  for(const [k,p] of [['x',(e.clientX-box.left)/box.width],['y',(e.clientY-box.top)/box.height]]){
    stage.style.setProperty('--'+k,Math.min(100,Math.max(0,p*100))+'%');
  }
}
stage.onpointerdown=e=>{
  if(!e.isPrimary||e.target.closest('button')||!stage.classList.contains('zoomed'))return;
  pointer=e.pointerId;
  if(e.isTrusted)stage.setPointerCapture(pointer);
  pan(e);
};
stage.onpointermove=pan;
stage.onlostpointercapture=stage.onpointercancel=stage.onpointerup=clearPointer;
if(document.fullscreenEnabled&&stage.requestFullscreen){
  $('expand').hidden=false;
  $('expand').onclick=async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else await stage.requestFullscreen()}
    catch{$('expand').hidden=true}
  };
}
document.addEventListener('visibilitychange',()=>{
  info[document.hidden?'hidden':'visible']++;clearPointer();signal();
});
addEventListener('pagehide',e=>{clearPointer();if(!e.persisted)stop();else signal()});
addEventListener('pageshow',signal);
try{
  if(!navigator.gpu||!isSecureContext)throw Error('Secure hardware WebGPU unavailable');
  cfg=await (await fetch('config.json')).json();
  const bytes=await (await fetch('probe.wasm')).arrayBuffer();
  if(await sha(bytes)!==cfg.wasm)throw Error('Wasm digest mismatch');
  info.wasm=cfg.wasm;
  module=await WebAssembly.compile(bytes);
  queue();
}catch(e){fail(e)}
