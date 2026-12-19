const grid=document.getElementById('cards'), watch=new MutationObserver(add);
watch.observe(grid,{childList:true});add();
function add(){
  if(!grid.querySelector('#vista'))return;
  watch.disconnect();
  const item=document.createElement('article');
  item.className='feature mandel';item.id='splitlight';
  item.innerHTML="<a class=\"art\" href=\"@index.html\"><img alt=\"Splitlight WebGPU capture\" src=\"@capture.png\"></a><div class=\"copy\"><div class=\"eyebrow\">16 / PATH TRACING</div><h2>Splitlight</h2><p>Follow two bounces of light through mirror and glass. Watch three bands of the image converge.</p><small>WebGPU · Experimental<br>Up to 128 × 72 · 8 samples per pixel</small><div class=\"links\"><a class=\"launch\" href=\"@index.html\">Launch <span>↗</span></a><a href=\"@NOTICE.txt\">Credits</a></div></div>";
  for(const node of item.querySelectorAll('a,img')){
    const key=node.tagName==='A'?'href':'src';
    node[key]=new URL(node.getAttribute(key).slice(1),import.meta.url);
  }
  grid.append(item);
}
