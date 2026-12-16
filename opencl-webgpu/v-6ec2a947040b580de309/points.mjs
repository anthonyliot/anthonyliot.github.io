// WebGL owns persistent copies of the two completed GPU readbacks.
export function pointRenderer(canvas,count,report){
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false});
  if(!gl)throw Error('WebGL2 unavailable');
  const g=gl;
  report.webgl={version:g.getParameter(g.VERSION),renderer:g.getParameter(g.RENDERER)};
  if(g.getParameter(g.ALIASED_POINT_SIZE_RANGE)[1]<3.5)throw Error('Unsupported point size');
  const program=g.createProgram();
  function stage(kind,src){
    const shader=g.createShader(kind);
    g.shaderSource(shader,'#version 300 es\n'+src);g.compileShader(shader);
    if(!g.getShaderParameter(shader,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(shader));
    g.attachShader(program,shader);g.deleteShader(shader);
  }
  stage(g.VERTEX_SHADER,`
    layout(location=0) in vec4 position;
    layout(location=1) in vec4 color;
    uniform vec4 view;
    out lowp vec4 shade;
    void main(){
      float a=view.x, b=view.y;
      vec3 p=position.xyz;
      p.xz=mat2(cos(b),-sin(b),sin(b),cos(b))*p.xz;
      p.yz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.yz;
      p.z+=view.z;
      gl_Position=vec4(p.x/view.w,p.y,(-1000.1*p.z-200.0)/999.9,-p.z);
      gl_PointSize=3.5;
      shade=color;
    }`);
  stage(g.FRAGMENT_SHADER,`
    precision highp float;
    in lowp vec4 shade;
    out vec4 pixel;
    void main(){if(distance(gl_PointCoord,vec2(.5))>.5)discard;pixel=shade;}`);
  g.linkProgram(program);
  if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error(g.getProgramInfoLog(program));
  g.useProgram(program);g.disable(g.DEPTH_TEST);g.enable(g.BLEND);
  g.blendFunc(g.SRC_ALPHA,g.ONE_MINUS_SRC_ALPHA);
  const camera=g.getUniformLocation(program,'view');
  const buffers=[g.createBuffer(),g.createBuffer()];
  const vao=g.createVertexArray();g.bindVertexArray(vao);
  const bytes=16*count;
  for(const [i,b] of buffers.entries()){
    g.bindBuffer(g.ARRAY_BUFFER,b);g.bufferData(g.ARRAY_BUFFER,bytes,g.DYNAMIC_DRAW);
    g.vertexAttribPointer(i,4,g.FLOAT,false,16,0);g.enableVertexAttribArray(i);
  }
  const release=()=>{
    g.bindVertexArray(null);g.bindBuffer(g.ARRAY_BUFFER,null);g.deleteVertexArray(vao);
    g.useProgram(null);g.deleteProgram(program);for(const b of buffers)g.deleteBuffer(b);
    canvas.oncontextmenu=canvas.onpointerdown=canvas.onpointermove=canvas.onpointerup=
      canvas.onpointercancel=canvas.onlostpointercapture=canvas.onwheel=null;
    active=null;
    report.glReleased=!buffers.some(b=>g.isBuffer(b))&&!g.isProgram(program)&&!g.isVertexArray(vao)&&g.getError()===g.NO_ERROR;
  };
  let active,rx=0,ry=0,z=-1;
  const zoom=n=>z=Math.min(-.65,Math.max(-4,z+n));
  canvas.oncontextmenu=e=>e.preventDefault();
  canvas.onpointerdown=e=>{
    if(active)return;
    if(e.isTrusted)canvas.setPointerCapture(e.pointerId);
    active=e;
  };
  canvas.onpointermove=e=>{
    if(active?.pointerId!==e.pointerId)return;
    const dy=e.clientY-active.clientY;
    if(active.buttons&2)zoom(dy*.05);
    else {rx+=dy*Math.PI/900;ry+=(e.clientX-active.clientX)*Math.PI/900}
    active=e;
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=()=>active=null;
  canvas.onwheel=e=>{e.preventDefault();zoom(-e.deltaY*.001)};
  return {release,gl,paint(heap,p,c,inspect){
    const {width,height}=canvas;
    for(const [i,ptr] of [p,c].entries()){
      if(ptr%4||ptr+bytes>heap.byteLength)throw Error('upload bounds');
      const input=heap.subarray(ptr/4,(ptr+bytes)/4);
      if(input.some(v=>!Number.isFinite(v)))throw Error('nonfinite field');
      g.bindBuffer(g.ARRAY_BUFFER,buffers[i]);g.bufferSubData(g.ARRAY_BUFFER,0,input);
      inspect?.(input);
    }
    g.viewport(0,0,width,height);g.uniform4f(camera,rx,ry,z,width/height);
    g.clearColor(0,0,0,1);g.clear(g.COLOR_BUFFER_BIT);g.drawArrays(g.POINTS,0,count);
    if(g.getError()!==g.NO_ERROR)throw Error("WebGL upload or draw failed");
    return {rx,ry,z};
  }};
}
