// The model of a recording that was cut off. Only stopping writes project.json,
// but the model after each request is on disk by then.

export const recordingFile = (id, name) => `/rec/${encodeURIComponent(id)}/file/${name}`;
const readJson = (id, name) => fetch(recordingFile(id, name)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
export const hasSteps = (part) => part?.features?.length > 0;

/** Everything that happened, without the lines that were only half written. */
export async function readEvents(id) {
  const r = await fetch(recordingFile(id, 'events.ndjson'));
  return (r.ok ? await r.text() : '').split('\n').flatMap((l) => {
    try {
      return l ? [JSON.parse(l)] : [];
    } catch {
      return [];
    }
  });
}

/** The newest model in these events that can be read and has steps, or null. */
export async function newestModel(id, events) {
  const files = new Set(events.filter((e) => e.type === 'model' && typeof e.part === 'string').map((e) => e.part).reverse());
  for (const file of files) {
    const part = await readJson(id, file);
    if (hasSteps(part)) return part;
  }
  return null;
}
