__attribute__((reqd_work_group_size(8,1,1)))
__kernel void step_word(__global const uint *source, __global uint *result, uint multiplier) {
    uint i = get_global_id(0);
    result[i] = multiplier * (source[i] & 65535u) + (source[i] >> 16u);
}
__attribute__((reqd_work_group_size(8,1,1)))
__kernel void pack_words(__global const uint *high, __global const uint *low, __global uint *output) {
    uint i = get_global_id(0);
    output[i] = (((high[i] << 16u) + low[i]) & 8388607u) | 1073741824u;
}
