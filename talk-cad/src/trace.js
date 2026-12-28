// What caused what. Every part of the app reports here; nothing is kept unless
// a recording is running, and the published page never records.
let sink = null;

export const recordTo = (s) => (sink = s);
export const recording = () => Boolean(sink);
// Returns the event's id, to pass as the cause of whatever follows from it.
export const trace = (type, data = {}, cause = null) => sink?.event(type, data, cause) ?? null;
export const tally = (name) => sink?.count(name); // things too frequent to list one by one
export const keepFile = (name, blob) => sink?.file(name, blob) ?? null;
