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
})(...["alcove","ridge","<a class=\"art\" href=\"@index.html\"><img alt=\"Ridge WebGPU capture\" src=\"@capture.png\"></a><div class=\"copy\"><div class=\"eyebrow\">20 / TERRAIN</div><h2>Ridge</h2><p>Travel through twelve overlapping ridges and watch the setting sun reflected in the water.</p><small>WebGPU · Experimental<br>512 × 320 or 1024 × 640 · 32 views</small><div class=\"links\"><a class=\"launch\" href=\"@index.html\">Launch <span>↗</span></a><a href=\"@NOTICE.txt\">Credits</a></div></div>"]);
