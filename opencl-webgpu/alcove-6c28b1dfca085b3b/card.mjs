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
})(...["clock","alcove","<a class=\"art\" href=\"@index.html\"><img alt=\"Alcove WebGPU capture\" src=\"@capture.png\"></a><div class=\"copy\"><div class=\"eyebrow\">19 / LIGHTING</div><h2>Alcove</h2><p>Move around a folded crane at dawn. Shift the light to see the shadows of the paper wings settle across the hills.</p><small>WebGPU · Experimental<br>512 × 320 or 1024 × 640 · 4 samples per pixel</small><div class=\"links\"><a class=\"launch\" href=\"@index.html\">Launch <span>↗</span></a><a href=\"@NOTICE.txt\">Credits</a></div></div>"]);
