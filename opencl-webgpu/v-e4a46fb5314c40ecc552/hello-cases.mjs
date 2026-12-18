// The CPU oracle checks readback only. Every result must come from the GPU.
export const input = new Float32Array([-3, -2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 7, 8]);
export const sentinel = -12345.25;
export const counts = [0, 1, 10, 16];
export function product(kernel, v) {
  const square = Math.fround(v * v);
  return kernel === 'square' ? square : Math.fround(square * v);
}
export const reference = (kernel, count) =>
  Array.from(input, (v, i) => i < count ? product(kernel, v) : sentinel);
