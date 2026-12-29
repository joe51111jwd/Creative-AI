// The fields the kernel knows, to tell Claude of one that does nothing.
// A new field in kernel.js goes in here too.

const table = (rows) => Object.fromEntries(Object.entries(rows).map(([name, fields]) => [name, fields.split(' ')]));

const COMMON = 'id type op at axis rot repeat group label off round hollow blend'.split(' ');

const STEPS = table({
  extrude: 'depth shape both within',
  hole: 'd depth cbore csink tip thread',
  cylinder: 'd h depth d2',
  revolve: 'profile angle',
  tube: 'd wall bend path smooth',
  spring: 'd wire h turns legs angle to',
  loft: 'sections ruled dome',
  sweep: 'path sections',
  sphere: 'd size',
  copy: 'of mirror move shift',
  pocket: 'for gap',
  shell: 't open',
  fillet: 'r d size edges',
  chamfer: 'r d size edges',
});

const ANY_SHAPE = 'kind c angle band holes also'.split(' ');

const SHAPES = table({
  rect: 'w h r',
  circle: 'd',
  ellipse: 'w h',
  slot: 'len w',
  polygon: 'sides af d',
  path: 'start to points r',
});

// The fields that hold a SHAPE, or a list of them.
const HOLD_SHAPES = ['shape', 'profile', 'holes', 'also'];

const INSIDE = table({
  round: 'r edges',
  hollow: 't open',
  rot: 'axis deg about',
  repeat: 'linear circle mirror at',
  linear: 'count step centered',
  circle: 'count axis center angle',
  cbore: 'd depth',
  csink: 'd angle',
  band: 'w inset',
  within: 'axis at shape',
  sections: 'h t shape',
});

const knownIn = (name, value) => {
  if (!HOLD_SHAPES.includes(name)) return INSIDE[name];
  const kind = value.kind ?? (name === 'profile' ? 'path' : undefined);
  return Object.hasOwn(SHAPES, kind) ? [...ANY_SHAPE, ...SHAPES[kind]] : null; // the kernel refuses any other kind
};

function unknownIn(value, known, where = '') {
  return Object.entries(value).flatMap(([key, inner]) => {
    if (!known.includes(key)) return [`"${key}"${where}`];
    if (key === 'profile' && Array.isArray(inner)) return []; // the points and curves of a path, not shapes
    if (!HOLD_SHAPES.includes(key) && !Object.hasOwn(INSIDE, key)) return [];
    return [inner].flat().flatMap((one) => {
      const fields = one && typeof one === 'object' && !Array.isArray(one) && knownIn(key, one);
      return fields ? unknownIn(one, fields, ` in "${key}"`) : [];
    });
  });
}

/** One sentence that names every field of a step that the kernel does not use, or null. */
export function unknownFields(f) {
  if (!Object.hasOwn(STEPS, f.type)) return null; // the kernel refuses the whole step
  const names = [...new Set(unknownIn(f, [...COMMON, ...STEPS[f.type]]))];
  if (!names.length) return null;
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
  const many = names.length > 1;
  return `${list} ${many ? 'are' : 'is'} not known on ${f.type === 'extrude' ? 'an' : 'a'} ${f.type}, so ${many ? 'they were' : 'it was'} left out`;
}
