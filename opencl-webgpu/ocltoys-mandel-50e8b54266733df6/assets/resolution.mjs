// Exact sizes are data. A display resize never admits a new compute extent.
export function rasterPlan(entries) {
  const widths=new Map(),names=new Set();
  for(const [name,width,height] of entries){
    if(!['Compact','Standard','High','Ultra'].includes(name)||names.has(name)||
      !Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||
      widths.has(width)||width*height>0x3ffffffe)throw new RangeError('Invalid raster table');
    const bytes=width*height*4;
    widths.set(width,Object.freeze({name,width,height,bytes,label:name+' · '+width+' × '+height}));
    names.add(name);
  }
  const standard=Array.from(widths.values()).find(e=>e.name==='Standard');
  if(!standard)throw new RangeError('Missing Standard preset');
  for(const e of widths.values()){
    if(e.name==='Compact'&&e.width>=standard.width)throw new RangeError('Invalid Compact extent');
    if(e.name==='Ultra'&&Array.from(widths.values()).some(v=>v.name==='High'&&v.width>=e.width))
      throw new RangeError('Invalid Ultra extent');
    if(e.name==='High'||e.name==='Ultra'){
      if(BigInt(e.width)*BigInt(standard.height)!==BigInt(e.height)*BigInt(standard.width)||e.width<=standard.width)
        throw new RangeError('Incompatible aspect ratio or extent');
    }
  }
  return Object.freeze({
    entries:Object.freeze([...widths.values()]),
    get(w){
      if(!widths.has(w))throw new RangeError('Unsupported raster width');
      return widths.get(w);
    },
    dispatch(w,local,limits){
      const {width,height,bytes}=this.get(w),groups=width*height/local;
      if(!Number.isSafeInteger(local)||local<1||!Number.isSafeInteger(groups))throw new RangeError('Dispatch needs an exact workgroup count');
      for(const [key,n] of Object.entries({maxBufferSize:bytes+4,maxStorageBufferBindingSize:bytes+4,
        maxComputeWorkgroupSizeX:local,maxComputeInvocationsPerWorkgroup:local,maxComputeWorkgroupsPerDimension:groups,
        maxUniformBufferBindingSize:16,maxStorageBuffersPerShaderStage:1,maxBindingsPerBindGroup:2})){
        if(!Number.isSafeInteger(limits?.[key])||limits[key]<n)throw new RangeError('Insufficient '+key);
      }
      return {width,height,bytes,groups};
    }
  });
}

export const mandelStudy=rasterPlan([
  ['Compact',127,128],['Standard',255,256],['High',510,512],['Ultra',1020,1024]
]);

