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
})(...["cornell","clock","<a class=\"art\" href=\"@index.html\"><img alt=\"Mechanical Juggling WebGPU capture\" src=\"@capture.jpg\"></a><div class=\"copy\"><div class=\"eyebrow\">18 / RAY TRACING</div><h2>Mechanical Juggling</h2><p>Watch two brass paddles juggle three balls. Slow the mechanism down and turn the camera to see the paths cross.</p><small>WebGPU · Experimental<br>Up to 1024 × 640 · 84 spheres</small><div class=\"links\"><a class=\"launch\" href=\"@index.html\">Launch <span>↗</span></a><a href=\"@source.tar.gz\" download>Source</a><a href=\"@CHANGES.txt\">Credits</a></div></div>"]);
