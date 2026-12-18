// Copyright 2026 Anthony Liot. MIT. Standalone gallery navigation.
const grid=document.querySelector('#cards');
const url=name=>new URL(name,import.meta.url).href;
const watch=new MutationObserver(add);
watch.observe(grid,{childList:true});
add();
function add(){
  if(!grid.querySelector('#davibu-julia'))return;
  watch.disconnect();
  const card=document.createElement('article');
  card.id='ocltoys-julia';
  card.className='feature mandel';
  card.innerHTML='<a class="art" href="'+url('index.html')+'"><img alt="Julia set above a checkerboard, rendered in WebGPU" src="'+url('capture.jpg')+'"></a>'+
    '<div class="copy"><div class="eyebrow">11 / OCLTOYS</div><h2>JuliaGPU · Progressive</h2>'+
    '<p>Drag to orbit the Julia set. Switch to 2 × 2 sampling to watch four passes refine the edges.</p>'+
    '<small>WebGPU + WebGL 2<br>144 × 96 or 288 × 192 · 1 or 4 samples</small>'+
    '<div class="links"><a class="launch" href="'+url('index.html')+'">Launch <span>↗</span></a>'+
    '<a href="'+url('source.tar.gz')+'" download>Source</a><a href="'+url('CHANGES.txt')+'">Credits</a></div></div>';
  grid.append(card);
}
