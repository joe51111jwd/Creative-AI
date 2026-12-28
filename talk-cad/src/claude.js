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
  return {
    maxImages: 6,
    ask: async ({ prompt, images, effort, signal, onText }) => {
      const res = await fetch('/ask', { method: 'POST', signal, body: JSON.stringify({ prompt, effort, images: await Promise.all(images.map(base64)) }) });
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
  not_granted: 'Claude was not allowed for this page. Allow it from the page’s permissions to keep modelling.',
  sampling_disabled: 'Claude is not available on this account.',
  rate_limited: 'Too many requests just now. Wait a moment, then press Try again.',
  session_expired: 'You are signed out. Sign in to Claude again, then press Try again.',
  refused: 'Claude declined that one. Try saying it another way.',
  image_rejected: 'That picture could not be read. Try another.',
  images_unavailable: 'Pictures cannot be sent from here. Describe the part in words instead.',
};
export const errorCopy = (e) => (e?.reason === 'usage_limit' ? 'You have reached your Claude usage limit for now.' : (COPY[e?.code] ?? 'The connection to Claude dropped. Nothing was lost; press Try again.'));
