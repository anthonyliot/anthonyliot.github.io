// Display a completed RGBA8 copy at 1:1 without a framebuffer blit.
// Both origins are bottom left. No filtering, gamma transfer or blending.
export function rasterDisplay(canvas,w,h){
  canvas.width=w;canvas.height=h;
  canvas.style.width='100%';canvas.style.height='auto';
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,preserveDrawingBuffer:true});
  if(!gl)throw Error('WebGL 2 unavailable');
  const texture=gl.createTexture(),program=gl.createProgram();
  const release=()=>{gl.useProgram(null);gl.deleteTexture(texture);gl.deleteProgram(program);};
  function stage(type,text){
    const shader=gl.createShader(type);
    if(!shader)throw Error('Display shader allocation');
    try{
      gl.shaderSource(shader,'#version 300 es\n'+text);
      gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);
    }finally{gl.deleteShader(shader);}
  }
  try{
    if(!texture||!program)throw Error('Display allocation');
    stage(gl.VERTEX_SHADER,'void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}');
    stage(gl.FRAGMENT_SHADER,'precision highp float; uniform highp sampler2D pixels; out vec4 color; void main(){color=texelFetch(pixels,ivec2(gl_FragCoord.xy),0);}');
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.viewport(0,0,w,h);
    gl.disable(gl.DITHER);
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,w,h);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    if(gl.getError())throw Error('Display initialization');
  }catch(e){release();throw e;}
  return {gl,release,paint(data){
    if(!(data instanceof Uint8Array)||data.length!==w*h*4||gl.isContextLost())throw Error('Invalid RGBA frame');
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
    gl.drawArrays(gl.TRIANGLES,0,3);
    const code=gl.getError();
    if(code)throw Error('RGBA presentation failed ('+code+')');
  }};
}
