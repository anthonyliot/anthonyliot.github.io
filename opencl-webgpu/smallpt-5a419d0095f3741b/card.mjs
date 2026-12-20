const grid=document.querySelector('#cards'),url=name=>new URL(name,import.meta.url).href;
const watch=new MutationObserver(add);
watch.observe(grid,{childList:true});
add();
function add(){
 if(!grid.querySelector('#beacon'))return;
 watch.disconnect();
 const card=document.createElement('article');
 card.id='smallpt';card.className='feature mandel';
 card.innerHTML='<a class="art" href="'+url('index.html')+'"><img alt="Path-traced spheres" src="'+url('capture.png')+'"></a>'+
   '<div class="copy"><div class="eyebrow">13 / PATH TRACING</div><h2>SmallptGPU</h2>'+
   '<p>Explore light bouncing between diffuse, mirror and glass surfaces. Watch the image refine sample by sample.</p>'+
   '<small>WebGPU · Experimental<br>Up to 256 × 144 · 64 samples per pixel</small>'+
   '<div class="links"><a class="launch" href="'+url('index.html')+'">Launch <span>↗</span></a>'+
   '<a href="'+url('NOTICE.txt')+'">Credits</a></div></div>';
 grid.append(card);
}
