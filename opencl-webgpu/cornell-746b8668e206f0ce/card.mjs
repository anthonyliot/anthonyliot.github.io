// Copyright 2026 Anthony Liot · MIT · gallery navigation
(function insert(previous,id,html){
  const grid=document.getElementById('cards'),watch=new MutationObserver(add);
  watch.observe(grid,{childList:true});add();
  function add(){
    if(!grid.querySelector('#'+previous))return;
    watch.disconnect();
    const item=document.createElement('article');
    item.className='feature mandel';item.id=id;item.innerHTML=html;
    for(const node of item.querySelectorAll('a,img')){
      const key=node.tagName==='A'?'href':'src';
      node[key]=new URL(node.getAttribute(key).slice(1),import.meta.url);
    }
    grid.append(item);
  }
})(...["splitlight","cornell","<a class=\"art\" href=\"@index.html\"><img alt=\"SmallptGPU 2.0 · Cornell Large WebGPU capture\" src=\"@capture.png\"></a><div class=\"copy\"><div class=\"eyebrow\">17 / PATH TRACING</div><h2>SmallptGPU 2.0 · Cornell Large</h2><p>Compare the first ray sample with the refined view of a glass sphere and its mirrored neighbor.</p><small>WebGPU · Experimental<br>516 × 292 · 32 samples or 258 × 146 · 64 samples</small><div class=\"links\"><a class=\"launch\" href=\"@index.html\">Launch <span>↗</span></a><a href=\"@NOTICE.txt\">Credits</a></div></div>"]);
