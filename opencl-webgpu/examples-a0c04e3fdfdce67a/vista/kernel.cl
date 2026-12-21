kernel void rootf(global const float* x, global float* z) {
    uint i=get_global_id(0);
    z[i]=native_sqrt(x[i]);
}
kernel void sinef(global const float* x, global float* z) {
    uint i=get_global_id(0);
    z[i]=sin(x[i]);
}
kernel void cosinef(global const float* x, global float* z) {
    uint i=get_global_id(0);
    z[i]=cos(x[i]);
}
kernel void raiseval(global const float* x, global const float* y, global float* z) {
    uint i=get_global_id(0);
    z[i]=pow(x[i],y[i]);
}
kernel void quot(global const float* x, global const float* y, global float* z) {
    uint i=get_global_id(0);
    z[i]=native_divide(x[i],y[i]);
}
kernel void below(global const float* x, global const float* y, global float* z) {
    uint i=get_global_id(0);
    z[i]=x[i]<y[i]?1.f:0.f;
}
kernel void truncatef(global const float* x, global uint* z) {
    uint i=get_global_id(0);
    z[i]=(uint)x[i];
}
