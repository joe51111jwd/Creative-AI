// One way to ask Claude, whichever way the page is being served.

export const MODELS = ['sonnet', 'opus', 'fable']; // all that the local server may be asked for
export const USUAL = 'sonnet';
// The setting: which of MODELS compares the model with the part. When it is not to be had, the
// server asks USUAL instead. The published page has no say in its model, so it ignores this.
export const CHECK_MODEL = USUAL;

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
  const serverThere = () => fetch('/rec/info', { signal: AbortSignal.timeout(3000) }).then(() => true, () => false);
  async function askServer({ prompt, images, effort, model, signal, onText, onModel }) {
    const res = await fetch('/ask', { method: 'POST', signal, body: JSON.stringify({ prompt, effort, model, images: await Promise.all(images.map(base64)) }) });
    if (!res.ok) {
      const { code, message } = await res.json().catch(() => ({}));
      throw Object.assign(new Error(message), { code });
    }
    onModel?.(res.headers.get('X-Model'));
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text;
      text += value;
      onText(text);
    }
  }
  return {
    maxImages: 7, // six sides and the model
    check,
    // Has the server start this many answers ahead of need.
    ahead: (count) => fetch(`/claude?ahead=${count}`).catch(() => {}),
    // Has those started ahead hold the guide for a real part, or for one made from words alone.
    expect: (real) => fetch(`/claude?real=${real ? 1 : 0}`).catch(() => {}),
    state: await check(),
    ask: async (request) => {
      try {
        return await askServer(request);
      } catch (e) {
        // An error with a code is the server's own answer.
        if (e.code || request.signal?.aborted || await serverThere()) throw e;
        throw Object.assign(new Error('The server on this computer is gone'), { code: 'not_running' });
      }
    },
  };
}

const COPY = {
  not_running: 'Talk CAD has stopped on this computer. Open start.command again and leave its Terminal window open. Your model is kept.',
  missing: 'The model cannot build yet: Claude Code is not installed on this computer. In Terminal, run “curl -fsSL https://claude.ai/install.sh | bash”, then “claude” to sign in, then press Try again.',
  signed_out: 'The model cannot build yet: Claude Code is signed out on this computer. In Terminal, run “claude” and sign in, then press Try again.',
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
export const cannotAsk = (code) => ['missing', 'signed_out', 'not_running'].includes(code);
export const usedUp = (e) => e?.code === 'usage_limit' || e?.reason === 'usage_limit';
// Likely to be over in a moment, so it is worth asking again. A dropped connection has no code.
export const passes = (e) => !usedUp(e) && [undefined, 'failed', 'slow', 'rate_limited'].includes(e?.code);

// When the message says the limit ends, such as "resets 3pm (Europe/Paris)" or "resets at 15:00":
// the time in its own words, and how many ms away that is, or null in a time zone unknown here.
export function resetTime(message, now = Date.now()) {
  const m = /\b[Rr]esets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?(?:\s*([AaPp][Mm])\b)?(?:\s*\(([^)]+)\)|\s+([A-Z]{3,4}|[A-Z]\w+\/\w+)\b)?/.exec(message ?? '');
  if (!m || !(m[2] || m[3])) return null;
  const [, hour, minute = '00', half] = m;
  const zone = m[4] ?? m[5];
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const text = `${hour}${m[2] ? `:${minute}` : ''}${half ? half.toLowerCase() : ''}${zone && zone !== here ? ` (${zone})` : ''}`;
  const h = half ? (hour % 12) + (/p/i.test(half) ? 12 : 0) : Number(hour);
  try {
    const clock = new Intl.DateTimeFormat('en-GB', { timeZone: zone ?? here, hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(now);
    const [hours, minutes, seconds] = ['hour', 'minute', 'second'].map((type) => Number(clock.find((p) => p.type === type).value));
    const away = (h - hours) * 3600 + (minute - minutes) * 60 - seconds;
    return { text, wait: ((away + 86400) % 86400) * 1000 };
  } catch {
    return { text, wait: null };
  }
}

export function errorCopy(e) {
  if (!usedUp(e)) return COPY[e?.code] ?? 'The connection to Claude dropped. Nothing was lost; press Try again.';
  const back = resetTime(e.message);
  return `You have reached your Claude usage limit for now.${back ? ` It is back at ${back.text}.` : ''}${e.code === 'usage_limit' ? ' The recording carries on.' : ''}`;
}
