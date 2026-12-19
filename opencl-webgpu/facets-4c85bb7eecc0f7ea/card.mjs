const grid=document.getElementById('cards'), watch=new MutationObserver(add);
watch.observe(grid,{childList:true});add();
function add(){
  if(!grid.querySelector('#smallpt'))return;
  watch.disconnect();
  const item=document.createElement('article');
  item.className='feature mandel';item.id='facets';
  item.innerHTML="<a class=\"art\" href=\"@index.html\"><img alt=\"Facets WebGPU capture\" src=\"@capture.png\"></a><div class=\"copy\"><div class=\"eyebrow\">14 / GEOMETRY</div><h2>Facets</h2><p>Turn a lighthouse island through 16 views. Compare the same triangles on two pixel grids.</p><small>WebGPU · Experimental<br>512 × 320 or 1024 × 640</small><div class=\"links\"><a class=\"launch\" href=\"@index.html\">Launch <span>↗</span></a><a href=\"@NOTICE.txt\">Credits</a></div></div>";
  for(const node of item.querySelectorAll('a,img')){
    const key=node.tagName==='A'?'href':'src';
    node[key]=new URL(node.getAttribute(key).slice(1),import.meta.url);
  }
  grid.append(item);
}
