const grid=document.getElementById('cards'), watch=new MutationObserver(add);
watch.observe(grid,{childList:true});add();
function add(){
  if(!grid.querySelector('#splitlight'))return;
  watch.disconnect();
  const item=document.createElement('article');
  item.className='feature mandel';item.id='cornell';
  item.innerHTML="<a class=\"art\" href=\"@index.html\"><img alt=\"SmallptGPU 2.0 WebGPU capture\" src=\"@capture.png\"></a><div class=\"copy\"><div class=\"eyebrow\">17 / PATH TRACING</div><h2>SmallptGPU 2.0</h2><p>Trace seven surface interactions in Cornell Large. Slide between the first and refined images.</p><small>WebGPU · Experimental<br>129 × 73 · 1–4 samples per pixel</small><div class=\"links\"><a class=\"launch\" href=\"@index.html\">Launch <span>↗</span></a><a href=\"@NOTICE.txt\">Credits</a></div></div>";
  for(const node of item.querySelectorAll('a,img')){
    const key=node.tagName==='A'?'href':'src';
    node[key]=new URL(node.getAttribute(key).slice(1),import.meta.url);
  }
  grid.append(item);
}
