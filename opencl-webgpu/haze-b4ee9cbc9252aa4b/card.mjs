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
})(...["ridge","haze","<a class=\"art\" href=\"@index.html\"><img alt=\"Haze Orbit WebGPU capture\" src=\"@capture.png\"></a><div class=\"copy\"><div class=\"eyebrow\">21 / LIGHT TRANSPORT</div><h2>Haze Orbit</h2><p>Trace light through mist around a miniature world of matte spheres. Slide between the first and final images.</p><small>WebGPU · Experimental<br>516 × 292 · 8 samples or 129 × 73 · 64 samples</small><div class=\"links\"><a class=\"launch\" href=\"@index.html\">Launch <span>↗</span></a><a href=\"@source.tar.gz\" download>Source</a><a href=\"@CHANGES.txt\">Credits</a></div></div>"]);
