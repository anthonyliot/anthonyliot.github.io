// Keep the original iteration keys and the gallery's zoom and touch gestures.
document.addEventListener('keydown',e=>{
  if(e.target.tagName!=='CANVAS'||e.metaKey||e.ctrlKey||e.altKey)return;
  const key={'+':']','1':']','-':'[','0':'['}[e.key];
  if(!key)return;
  e.preventDefault();e.stopImmediatePropagation();
  e.target.dispatchEvent(new KeyboardEvent('keydown',{key}));
},true);
