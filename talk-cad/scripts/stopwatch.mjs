// Times work twice: on the clock, and by the processor time this process used for it.
// Other work on the computer makes the clock time longer, but hardly the processor time.

/** Milliseconds on both. */
export function now() {
  const { user, system } = process.cpuUsage();
  return { clock: performance.now(), processor: (user + system) / 1000 };
}

export const minus = (a, b) => ({ clock: a.clock - b.clock, processor: a.processor - b.processor });
export const plus = (a, b) => ({ clock: a.clock + b.clock, processor: a.processor + b.processor });
