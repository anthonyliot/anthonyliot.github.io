// Copyright 2026 Anthony Liot. MIT. Standalone gallery navigation.
const grid=document.querySelector('#cards');
const url=name=>new URL(name,import.meta.url).href;
const watch=new MutationObserver(add);
watch.observe(grid,{childList:true});
add();
function add(){
  if(!grid.querySelector('#ocltoys-julia'))return;
  watch.disconnect();
  const card=document.createElement('article');
  card.id='beacon';
  card.className='feature mandel';
  card.innerHTML='<a class="art" href="'+url('index.html')+'"><img alt="Clockwork keeper with three orbs, rendered in WebGPU" src="'+url('capture.jpg')+'"></a>'+
    '<div class="copy"><div class="eyebrow">12 / RAY TRACING</div><h2>Beacon</h2>'+
    '<p>Move the camera around a clockwork keeper. Watch the spheres reflect each other as three orbs fly between its hands.</p>'+
    '<small>WebGPU + WebGL 2<br>128 × 80 through 512 × 320 · 84 spheres</small>'+
    '<div class="links"><a class="launch" href="'+url('index.html')+'">Launch <span>↗</span></a>'+
    '<a href="'+url('source.tar.gz')+'" download>Source</a><a href="'+url('CHANGES.txt')+'">Credits</a></div></div>';
  grid.append(card);
}
