const cards=document.querySelector('#cards');
const observe=new MutationObserver(add);
observe.observe(cards,{childList:true});
add();
function add(){
  if(cards.querySelectorAll('a.launch').length!==9)return;
  observe.disconnect();
  const url=p=>new URL(p,import.meta.url).href;
  const card=document.createElement('article');
  card.id='davibu-julia';
  card.className='feature mandel';
  card.innerHTML='<a class="art" href="'+url('index.html')+'"><img src="'+url('capture.jpg')+'" alt="WebGPU rendering of a quaternion Julia set"></a>'+
    '<div class="copy"><div class="eyebrow">10 / DAVIBU</div><h2>JuliaGPU</h2>'+
    '<p>Orbit a quaternion fractal. Drag the parameter controls to reshape it, then zoom in to see the surface.</p>'+
    '<small>WebGPU + WebGL 2<br>144 × 96 through 510 × 340 · 1 or 4 samples</small>'+
    '<div class="links"><a class="launch" href="'+url('index.html')+'">Launch <span>↗</span></a>'+
    '<a href="'+url('NOTICE.txt')+'">Notices</a></div></div>';
  cards.append(card);
}
