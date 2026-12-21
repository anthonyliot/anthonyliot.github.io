// Orthographic rays at integer pixel coordinates, 1024 columns.
// Depth key 1..254 increases toward the viewer. Zero belongs to the sky.
kernel void horizon(global uint *out,uint base) {
    uint i=get_global_id(0);
    out[i]=base+((i>>12u)*65793u);
}
kernel void facet(global uint *out,global const uint *prev,
                  uint ax,uint ay,uint az,uint bx,uint by,uint bz,
                  uint cx,uint cy,uint cz,uint dx,uint dy,uint dz,
                  uint paint,uint mask) {
    uint i=get_global_id(0);
    out[i]=prev[i]^(
      (prev[i]^paint^((dx*(i&1023u)+dy*(i>>10u)+dz)<<16u&4278190080u))
      & (mask * (3u^(( (ax*(i&1023u)+ay*(i>>10u)+az)
                     | (bx*(i&1023u)+by*(i>>10u)+bz)
                     | (cx*(i&1023u)+cy*(i>>10u)+cz)
                     | (((dx*(i&1023u)+dy*(i>>10u)+dz)>>8u)-(prev[i]>>24u)-1u)
                    )>>30u))));
}
kernel void expose(global uint *out,global const uint *prev) {
    uint i=get_global_id(0);
    out[i]=prev[i]|4278190080u;
}
