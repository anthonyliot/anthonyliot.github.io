// Alcove. Orthographic cut-paper layers with progressive area-light shadows.
// Each dispatch visits precisely one pixel per lane on a 1024 by 640 film.
// Primary words contain RGB7 in bytes 0-2 and a six-bit depth in byte 3.
// Bit 30 marks an occluded receiver during the second sweep.
kernel void paper(global uint *out,uint substrate,uint gradient) {
    uint i=get_global_id(0);
    out[i]=substrate+((i>>13u)*gradient);
}
// The three edge equations and strict depth difference lie in [-2^30,2^30).
// Their OR has top pair 00 or 11. 0x55555555 times 3 selects the nearer face.
kernel void press(global uint *out,global const uint *prev,
                  uint ax,uint ay,uint az,uint bx,uint by,uint bz,
                  uint cx,uint cy,uint cz,uint depth,uint paint,uint mask) {
    uint i=get_global_id(0);
    out[i]=prev[i]^((prev[i]^paint)&(mask*(3u^(
        ( (ax*(i&1023u)+ay*(i>>10u)+az)
        | (bx*(i&1023u)+by*(i>>10u)+bz)
        | (cx*(i&1023u)+cy*(i>>10u)+cz)
        | (depth-(prev[i]>>24u)-1u) )>>30u))));
}
// Intersect the ray from the actual hit point toward a light sample with
// this candidate layer. The depth term accounts for the receiver position.
kernel void castLight(global uint *out,global const uint *prev,
                      uint ax,uint ay,uint az,uint ad,uint bx,uint by,uint bz,uint bd,
                      uint cx,uint cy,uint cz,uint cd,uint depth,uint mask) {
    uint i=get_global_id(0);
    out[i]=prev[i]|(1073741824u&(mask*(3u^(
        ( (ax*(i&1023u)+ay*(i>>10u)+az+ad*((prev[i]>>24u)&63u))
        | (bx*(i&1023u)+by*(i>>10u)+bz+bd*((prev[i]>>24u)&63u))
        | (cx*(i&1023u)+cy*(i>>10u)+cz+cd*((prev[i]>>24u)&63u))
        | (depth-((prev[i]>>24u)&63u)-1u) )>>30u))));
}
// Each channel has a base of 1 unit ambient and 1 unit direct illumination.
// Four samples at 2 * 127 per channel fit in separate ten-bit fields.
kernel void develop(global uint *out,global const uint *prev,global const uint *film) {
    uint i=get_global_id(0);
    out[i]=prev[i]+(((film[i]&127u)|((film[i]&32512u)<<2u)|((film[i]&8323072u)<<4u))
                    *(2u-(film[i]>>30u)));
}
kernel void proofOne(global uint *out,global const uint *sum) {
    uint i=get_global_id(0);
    out[i]=4278190080u|(sum[i]&255u)|((sum[i]>>2u)&65280u)|((sum[i]>>4u)&16711680u);
}
kernel void proofTwo(global uint *out,global const uint *sum) {
    uint i=get_global_id(0);
    out[i]=4278190080u|((sum[i]>>1u)&255u)|((sum[i]>>3u)&65280u)|((sum[i]>>5u)&16711680u);
}
kernel void proofFour(global uint *out,global const uint *sum) {
    uint i=get_global_id(0);
    out[i]=4278190080u|((sum[i]>>2u)&255u)|((sum[i]>>4u)&65280u)|((sum[i]>>6u)&16711680u);
}
