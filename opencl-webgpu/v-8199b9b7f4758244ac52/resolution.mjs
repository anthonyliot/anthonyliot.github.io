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

// Display-only tiers. Auto keeps the existing viewport/DPR behavior, including
// larger particle surfaces and the mobile Fluid cap. No simulation inputs here.
export function displaySide(level, automatic, maxSide) {
  const side={Standard:256,High:512,Ultra:1024};
  if(!Number.isSafeInteger(maxSide)||maxSide<1)throw new RangeError('Invalid display limit');
  if(level==='Auto'){
    if(!Number.isFinite(automatic)||automatic<=0)throw new RangeError('Invalid display extent');
    return Math.max(1,Math.min(maxSide,Math.round(automatic)));
  }
  if(!Object.hasOwn(side,level)||side[level]>maxSide)throw new RangeError('Display tier unavailable');
  return side[level];
}

// Planning only. The actual build still declares each grid explicitly.
// Never substitute a smaller launch for a rejected user request.
export function exactGrid(x,y,target,local,maxGroups){
  if(![x,y,target,local,maxGroups].every(v=>Number.isSafeInteger(v)&&v>0&&v<=65535))
    throw new RangeError('Invalid planning limits');
  for(let k=Math.floor(target/Math.max(x,y));k>0;k--){
    const width=x*k,height=y*k,groups=width*height/local;
    if(Number.isInteger(groups)&&groups<=maxGroups)return [width,height];
  }
  throw new RangeError('No exact launch');
}

export const orbitStudy=rasterPlan([
  ['Compact',144,96],['Standard',288,192],['High',510,340],['Ultra',882,588]
]);

export const beaconStudy=rasterPlan([
  ['Compact',128,80],['Standard',256,160],['High',512,320]
]);
