// This module lives beside the independent OCLToys viewer, outside the
// original eight-demo bundle. Keep the old MandelGPU route intact.
const cards=document.querySelector('#cards');
const route=new URL('demo.html?demo=mandel',import.meta.url).href;
function append(){
  if(cards.querySelectorAll('a.launch').length!==8)return;
  observer.disconnect();
  const card=document.createElement('article');
  card.id='toys-mandel';
  card.className='feature mandel';
  card.innerHTML='<a class="art" href="'+route+'"><img src="'+new URL('assets/navigation.jpg',import.meta.url).href+'" alt="MandelGPU spiral from a WebGPU render"></a>'+
    '<div class="copy"><div class="eyebrow">09 / OCLTOYS</div><h2>OCLToys MandelGPU</h2>'+
    '<p>Explore David Bucciarelli’s OCLToys edition of the Mandelbrot set. Drag to pan and pinch to zoom into the spiral.</p>'+
    '<small>WebGPU + WebGL 2<br>127 × 128 through 1020 × 1024 · 32–256 iterations</small>'+
    '<div class="links"><a class="launch" href="'+route+'">Launch <span>↗</span></a>'+
    '<a href="'+new URL('source.tar.gz',import.meta.url).href+'" download>GPL source ↓</a></div></div>';
  cards.append(card);
}
const observer=new MutationObserver(append);
observer.observe(cards,{childList:true});
append();
