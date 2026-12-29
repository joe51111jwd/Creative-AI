// Tells when a WebAssembly engine crashes. After that its memory is damaged and nothing it makes can be trusted.
// Heard where the error leaves the engine, as whoever called it may take it for a shape that is not possible.

/** The exports of an engine, to be used instead of its own. `onCrash` gets each crash, before whoever called the engine does. */
export function watched(exports, onCrash) {
  const heard = (run) => (...args) => {
    try {
      return run(...args);
    } catch (err) {
      if (err instanceof WebAssembly.RuntimeError) onCrash(err);
      throw err;
    }
  };
  return Object.fromEntries(Object.entries(exports).map(([name, it]) => {
    if (it instanceof WebAssembly.Table) { // most calls go through the functions in it
      const get = it.get.bind(it);
      it.get = (at) => {
        const run = get(at);
        return run && heard(run);
      };
    }
    return [name, typeof it === 'function' ? heard(it) : it];
  }));
}
