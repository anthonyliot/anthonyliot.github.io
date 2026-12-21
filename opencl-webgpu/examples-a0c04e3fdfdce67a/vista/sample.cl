__attribute__((reqd_work_group_size(8,1,1)))
__kernel void fraction(__global const uint *words, __global float *draws) {
    uint i = get_global_id(0);
    draws[i] = (__builtin_astype((words[i] & 8388607u) | 1073741824u, float) - 2.f) * .5f;
}
