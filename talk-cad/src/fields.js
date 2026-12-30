// The fields the kernel knows, to tell Claude of one that does nothing or is missing.
// A new field in kernel.js goes in here too. One with "!" is needed, and "h/depth!" needs either.

const fieldsOf = (row) => {
  const words = row.split(' ').map((word) => ({ names: word.replace('!', '').split('/'), needed: word.endsWith('!') }));
  return { known: words.flatMap(({ names }) => names), needed: words.filter((w) => w.needed).map(({ names }) => names) };
};
const table = (rows) => Object.fromEntries(Object.entries(rows).map(([name, row]) => [name, fieldsOf(row)]));

const COMMON = 'id type op at axis rot repeat group label off round hollow blend outside'.split(' ');

const STEPS = table({
  extrude: 'depth! shape! both within wrap',
  hole: 'd! depth cbore csink tip thread',
  cylinder: 'd! h/depth! d2',
  revolve: 'profile! angle',
  tube: 'd! wall bend path! smooth',
  spring: 'd! wire! h! turns! legs angle to',
  thread: 'd! pitch! h! depth! gap hand',
  gear: 'teeth! module! h! bore! play turn helix herringbone inside cone partner shafts',
  cam: 'tie! d! h! roller!',
  rack: 'face! teeth! module! w! back! play',
  bought: 'part! gap len',
  loft: 'sections! ruled dome',
  sweep: 'path! sections!',
  sphere: 'd/size!',
  sheet: 'rows! t! corners',
  flow: 'forms! melt wall cell',
  copy: 'of! mirror move shift',
  pocket: 'for! gap!',
  shell: 't! open',
  fillet: 'r/d/size! edges',
  chamfer: 'r/d/size! edges',
});

// A gear with "inside": a ring with teeth that point inwards.
const RING = fieldsOf('teeth! module! h! od! play turn helix herringbone inside');

const ANY_SHAPE = 'kind c angle band holes also'.split(' ');

const SHAPES = table({
  rect: 'w! h! r',
  circle: 'd!',
  ellipse: 'w! h!',
  slot: 'len! w!',
  polygon: 'sides af/d!',
  belt: 'around! t!',
  gear: 'teeth! module! pressure play inner',
  rack: 'teeth! module! h! pressure play',
  path: 'start to/points! r',
  text: 'text! h! case',
});

const ANY_FORM = 'kind at op mirror blend'.split(' ');

// The forms that a "flow" melts together.
const FORMS = table({
  limb: 'path! d!',
  egg: 'size!',
  block: 'size! r',
  drum: 'd! h! axis r',
});

// The fields that hold a SHAPE, or a list of them.
const HOLD_SHAPES = ['shape', 'profile', 'holes', 'also'];

const INSIDE = table({
  round: 'r! edges',
  hollow: 't! open',
  rot: 'axis deg! about',
  repeat: 'linear/circle/mirror! at',
  linear: 'count! step! centered',
  circle: 'count! axis center angle',
  cbore: 'd! depth!',
  csink: 'd! angle',
  band: 'w! inset',
  around: 'c! d! side',
  within: 'axis at shape!',
  sections: 'h t shape!',
});

// Fields that never hold a size: they are true or false, or words.
const NO_SIZES = ['off', 'both', 'tip', 'smooth', 'ruled', 'centered', 'side', 'text', 'case', 'outside', 'inside', 'herringbone', 'part', 'inner', 'tie', 'hand'];

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isGiven = (v) => (v ?? null) !== null;
const kindOf = (name, shape) => shape.kind ?? (name === 'profile' ? 'path' : undefined);
const an = (noun) => `${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun}`;
const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);
const are = (names) => (names.length > 1 ? 'are' : 'is');

const fieldsOfStep = (f) => {
  const { known, needed } = f.type === 'gear' && f.inside ? RING : STEPS[f.type];
  return { known: [...COMMON, ...known], needed };
};

function fieldsIn(name, value, type, count) {
  if (HOLD_SHAPES.includes(name)) {
    const kind = kindOf(name, value);
    return Object.hasOwn(SHAPES, kind) ? { known: [...ANY_SHAPE, ...SHAPES[kind].known], needed: SHAPES[kind].needed } : null; // the kernel refuses any other kind
  }
  if (name === 'forms') return Object.hasOwn(FORMS, value.kind) ? { known: [...ANY_FORM, ...FORMS[value.kind].known], needed: FORMS[value.kind].needed } : null;
  const { known, needed } = INSIDE[name];
  // A single section of a sweep runs along all of it.
  const place = name !== 'sections' ? [] : type === 'loft' ? [['h']] : count > 1 ? [['t']] : [];
  return { known, needed: [...place, ...needed] };
}

// The objects with fields of their own that a field holds, as { value, fields }.
function objectsIn(name, inner, type) {
  if (name === 'profile' && Array.isArray(inner)) return []; // the points and curves of a path, not shapes
  if (!HOLD_SHAPES.includes(name) && name !== 'forms' && !Object.hasOwn(INSIDE, name)) return [];
  return [inner].flat().flatMap((one, _, all) => {
    if (!one || (name === 'round' && !isObject(one))) return []; // "round" may be just its radius
    const value = isObject(one) ? one : {};
    const fields = fieldsIn(name, value, type, all.length);
    return fields ? [{ value, fields }] : [];
  });
}

function unknownIn(value, { known }, type, where = '') {
  return Object.entries(value).flatMap(([key, inner]) => {
    if (!known.includes(key)) return [{ name: `"${key}"${where}`, where }];
    return objectsIn(key, inner, type).flatMap((one) => unknownIn(one.value, one.fields, type, ` in "${key}"`));
  });
}

/**
 * One sentence that names every field of a step that the kernel does not use, or null.
 * Those that the texts in `told` name already are left out.
 */
export function unknownFields(f, told = []) {
  if (!Object.hasOwn(STEPS, f.type)) return null; // the kernel refuses the whole step
  const fresh = unknownIn(f, fieldsOfStep(f), f.type).filter(({ where }) => !where || !told.some((text) => text.includes(`not known${where}`)));
  const names = [...new Set(fresh.map(({ name }) => name))];
  if (!names.length) return null;
  return `${listed(names)} ${are(names)} not known on ${an(f.type)}, so ${names.length > 1 ? 'they were' : 'it was'} left out`;
}

// For each object that lacks a field: which ones, and those in it that are not known.
function missingIn(value, { known, needed }, type, spots, holder = null) {
  const quoted = (names) => names.map((name) => `"${name}"`);
  const lacks = quoted(needed.filter((names) => !names.some((name) => isGiven(value[name]))).map(([first]) => first));
  const strange = quoted(Object.keys(value).filter((key) => !known.includes(key)));
  const owner = !holder ? ` on ${an(type)}` : HOLD_SHAPES.includes(holder) || holder === 'forms' ? ` on ${an(kindOf(holder, value))}` : ` in "${holder}"`;
  const own = !lacks.length ? [] : [
    `${listed(lacks)}${holder === 'forms' ? ` of ${an(value.kind)}` : ''}${holder ? ` in "${holder}"` : ''} ${are(lacks)} missing${strange.length ? `; ${listed(strange)} ${are(strange)} not known${owner}` : ''}`,
  ];
  return [...own, ...spots(value, known).flatMap(([key, inner]) => objectsIn(key, inner, type)
    .flatMap((one) => missingIn(one.value, one.fields, type, knownSpots, key)))];
}

const knownSpots = (value, known) => Object.entries(value).filter(([key]) => known.includes(key));

const holds = (value, got) => value === got || (Boolean(value) && typeof value === 'object'
  && Object.entries(value).some(([key, inner]) => !NO_SIZES.includes(key) && holds(inner, got)));

// The name of the field that has `got` in it.
function placeOf(got, spots, type, where = '') {
  for (const [key, inner] of spots) {
    if (NO_SIZES.includes(key) || !holds(inner, got)) continue;
    for (const { value, fields } of objectsIn(key, inner, type)) {
      const place = placeOf(got, knownSpots(value, fields.known), type, ` in "${key}"`);
      if (place) return place;
    }
    return `"${key}"${where}`;
  }
  return null;
}

/**
 * Names the fields that are missing from a step the kernel could not build, or else the one with
 * `got` in it where a size belongs. Null when there is none. With `only` it looks just inside that
 * field; without, "round" and "hollow" are passed over, as the kernel reports those by themselves.
 */
export function wrongFields(f, got, only) {
  if (!Object.hasOwn(STEPS, f.type)) return null;
  const fields = fieldsOfStep(f);
  const spots = knownSpots(f, fields.known).filter(([key]) => (only ? key === only : !['round', 'hollow'].includes(key)));
  const missing = missingIn(f, only ? { ...fields, needed: [] } : fields, f.type, () => spots);
  if (missing.length) return [...new Set(missing)].join('; ');
  const place = got === undefined ? null : placeOf(got, spots, f.type);
  return place && `${place} is not a size: ${JSON.stringify(got)}`;
}
