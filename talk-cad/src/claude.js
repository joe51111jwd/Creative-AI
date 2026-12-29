// One way to ask Claude, whichever way the page is being served.

export async function connectClaude() {
  if (globalThis.claude?.use) {
    const sample = await globalThis.claude.use('sample').catch(() => null);
    if (!sample) return null;
    const limits = await sample.limits().catch(() => null);
    return {
      maxImages: limits?.images?.maxCount ?? 0,
      ask: async ({ prompt, images, effort, signal, onText }) => {
        const res = await sample(prompt, {
          images: images.length ? images : undefined,
          modelTier: 'default',
          effort, // low while talking: a quick answer keeps up with speech
          signal,
          cache: false,
          onText: ({ text }) => onText(text),
        });
        return res.text;
      },
    };
  }
  if (!['localhost', '127.0.0.1'].includes(location.hostname)) return null;
  const base64 = (blob) => new Promise((ok) => {
    const r = new FileReader();
    r.onload = () => ok(r.result.split(',')[1]);
    r.readAsDataURL(blob);
  });
  // 'ready', 'missing' or 'signed_out', and gets the next answer off to a quick start.
  const check = () => fetch('/claude').then((r) => r.json()).then((r) => r.state, () => 'ready');
  return {
    maxImages: 6,
    check,
    // Has the server start this many answers ahead of need.
    ahead: (count) => fetch(`/claude?ahead=${count}`).catch(() => {}),
    state: await check(),
    ask: async ({ prompt, images, effort, signal, onText }) => {
      const res = await fetch('/ask', { method: 'POST', signal, body: JSON.stringify({ prompt, effort, images: await Promise.all(images.map(base64)) }) });
      if (!res.ok) {
        const { code, message } = await res.json().catch(() => ({}));
        throw Object.assign(new Error(message), { code });
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let text = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return text;
        text += value;
        onText(text);
      }
    },
  };
}

const COPY = {
  missing: 'The model cannot build yet: Claude Code is not installed on this computer. In Terminal, run “curl -fsSL https://claude.ai/install.sh | bash”, then “claude” to sign in, then press Try again.',
  signed_out: 'The model cannot build yet: Claude Code is signed out on this computer. In Terminal, run “claude” and sign in, then press Try again.',
  usage_limit: 'You have reached your Claude usage limit for now. The recording carries on.',
  not_granted: 'Claude was not allowed for this page. Allow it from the page’s permissions to keep modelling.',
  sampling_disabled: 'Claude is not available on this account.',
  rate_limited: 'Too many requests just now. Wait a moment, then press Try again.',
  slow: 'Claude did not answer. Press Try again, or just go on talking.',
  session_expired: 'You are signed out. Sign in to Claude again, then press Try again.',
  refused: 'Claude declined that one. Try saying it another way.',
  image_rejected: 'That picture could not be read. Try another.',
  images_unavailable: 'Pictures cannot be sent from here. Describe the part in words instead.',
};
// Nothing can be answered until the person has done something about it.
export const cannotAsk = (code) => code === 'missing' || code === 'signed_out';
export const errorCopy = (e) => (e?.reason === 'usage_limit' ? 'You have reached your Claude usage limit for now.' : (COPY[e?.code] ?? 'The connection to Claude dropped. Nothing was lost; press Try again.'));
