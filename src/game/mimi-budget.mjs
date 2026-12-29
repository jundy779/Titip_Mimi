// Turunkan resolusi hanya saat perangkat kesulitan. Hindari osilasi selama bermain.
export function pixelLimit(current, dpr, fps) {
  const actual=Math.min(current,dpr);
  if(fps<24 && actual<=1)return Math.min(current,.75);
  if(fps<43 && actual>1)return Math.max(1,actual-.5);
  return current;
}
