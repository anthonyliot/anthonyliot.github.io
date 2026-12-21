kernel void sum(global const float *x, global const float *y, global float *o) {
    uint i=get_global_id(0);
    o[i]=x[i]+y[i];
}
kernel void diff(global const float *x, global const float *y, global float *o) {
    uint i=get_global_id(0);
    o[i]=x[i]-y[i];
}
kernel void prod(global const float *x, global const float *y, global float *o) {
    uint i=get_global_id(0);
    o[i]=x[i]*y[i];
}
kernel void madpair(global const float *x, global const float *y, global const float *z, global float *o) {
    uint i=get_global_id(0);
    o[i]=x[i]*y[i]+z[i];
}
kernel void squareval(global const float *x, global float *o) {
    uint i=get_global_id(0);
    o[i]=x[i]*x[i];
}
kernel void innerprod(global const float *x, global const float *y, global const float *z, global const float *a, global const float *b, global const float *c, global float *o) {
    uint i=get_global_id(0);
    o[i]=x[i]*a[i]+y[i]*b[i]+z[i]*c[i];
}
kernel void sphere_delta(global const float *x, global const float *y, global const float *z, global const float *a, global const float *b, global float *o) {
    uint i=get_global_id(0);
    o[i]=a[i]*a[i]-(x[i]*x[i]+y[i]*y[i]+z[i]*z[i])+b[i]*b[i];
}
kernel void lengthsq(global const float *x, global const float *y, global const float *z, global float *o) {
    uint i=get_global_id(0);
    o[i]=x[i]*x[i]+y[i]*y[i]+z[i]*z[i];
}
