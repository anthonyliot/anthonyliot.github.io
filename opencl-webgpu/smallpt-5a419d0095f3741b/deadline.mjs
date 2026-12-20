// Only for a fresh, single-owner child realm running the integrity-pinned loader.
// Its WaitAny creates a timer with exactly (resolve, timeoutMS, 0) in a Promise
// race. A successful trace.end means the GPU won. A timeout must still resolve
// normally. Never disarm a pending wait on hide, cancellation or failure.
export function deadlines(child) {
  const schedule = child.setTimeout;
  let pending = false, handle, retired = 0;
  function arm(callback, delay, ...args) {
    if (delay !== 10000 || typeof callback !== 'function' || args.length !== 1 || args[0] !== 0)
      return Reflect.apply(schedule, child, arguments);
    // Capture only the first synchronous deadline. Other timers stay native.
    child.setTimeout = schedule;
    handle = Reflect.apply(schedule, child, arguments);
    return handle;
  }
  return {
    begin() {
      if (pending || child.setTimeout !== schedule) throw Error('Overlapping GPU wait');
      pending = true;
      child.setTimeout = arm;
    },
    end(ok) {
      if (!pending) throw Error('Unpaired GPU wait');
      pending = false;
      if (child.setTimeout === arm) child.setTimeout = schedule;
      if (ok && handle !== undefined) {
        child.clearTimeout(handle);
        ++retired;
      }
      handle = undefined;
    },
    get retired() { return retired }
  };
}
