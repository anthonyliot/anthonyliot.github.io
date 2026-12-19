const grid=document.getElementById('cards'), watch=new MutationObserver(add);
watch.observe(grid,{childList:true});add();
function add(){
  if(!grid.querySelector('#facets'))return;
  watch.disconnect();
  const item=document.createElement('article');
  item.className='feature mandel';item.id='vista';
  item.innerHTML="<a class=\"art\" href=\"@index.html\"><img alt=\"Vista WebGPU capture\" src=\"@capture.png\"></a><div class=\"copy\"><div class=\"eyebrow\">15 / ATMOSPHERE</div><h2>Vista</h2><p>Change the haze around five reflective spheres. Watch their colors settle over four samples.</p><small>WebGPU · Experimental<br>Up to 512 × 288 · 4 samples per pixel</small><div class=\"links\"><a class=\"launch\" href=\"@index.html\">Launch <span>↗</span></a><a href=\"@NOTICE.txt\">Credits</a></div></div>";
  for(const node of item.querySelectorAll('a,img')){
    const key=node.tagName==='A'?'href':'src';
    node[key]=new URL(node.getAttribute(key).slice(1),import.meta.url);
  }
  grid.append(item);
}
