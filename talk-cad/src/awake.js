// Keeps the screen on while the camera is live. The browser takes its lock back
// whenever the page is hidden, so it is asked for again when the page is seen.
export function createAwake() {
  let wanted = false;
  let lock = null;
  const free = () => !lock || lock.released;
  const letGo = (l) => l?.release().catch(() => {});

  async function ask() {
    if (!wanted || document.hidden || !free()) return;
    const got = await navigator.wakeLock?.request('screen').catch(() => null);
    if (!got) return;
    if (wanted && free()) lock = got;
    else letGo(got); // Stop was pressed meanwhile, or another one came first
  }
  document.addEventListener('visibilitychange', ask);

  return {
    hold() {
      wanted = true;
      ask();
    },
    release() {
      wanted = false;
      letGo(lock);
      lock = null;
    },
  };
}
