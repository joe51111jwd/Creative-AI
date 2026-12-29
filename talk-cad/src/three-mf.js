// Writes a 3MF file for a printer: every piece an object of its own, with its name and colour, in millimetres.
// Plain logic with no DOM and no three.js, like glb.js.

const SAME = 1e-4; // mm: corners nearer than this are one
const CELL = 100 * SAME; // so large that few corners lie near the border of one
const CORE = 'http://schemas.microsoft.com/3dmanufacturing/core/2015/02';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const MODEL = '3D/3dmodel.model';
const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
const COLOURS = 1; // the id of the list of colours; the objects count on from it

const TYPES = `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`;
const RELS = `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="model" Target="/${MODEL}" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`;

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
// XML has no way at all to write most control characters.
const escaped = (text) => text.replace(/[\0-\x1f\ufffe\uffff]/g, ' ').replace(/[&<>"]/g, (c) => ESCAPES[c]);

// The mesh with one corner for each place: the engine gives every face corners of its own, and to a slicer the
// surface is then open along each edge. A triangle of which two corners become one is left out.
function joined({ vertices, triangles }) {
  const corners = [];
  const cells = new Map();
  const cornerAt = (p) => {
    // Two corners that are nearly the same may lie on both sides of the border of a cell.
    const [xs, ys, zs] = p.map((v) => [...new Set([v - SAME, v + SAME].map((side) => Math.floor(side / CELL)))]);
    for (const x of xs) for (const y of ys) for (const z of zs) {
      const found = cells.get(`${x},${y},${z}`)?.find((i) => Math.hypot(...corners[i].map((v, k) => v - p[k])) < SAME);
      if (found !== undefined) return found;
    }
    const own = p.map((v) => Math.floor(v / CELL)).join();
    if (!cells.has(own)) cells.set(own, []);
    cells.get(own).push(corners.length);
    return corners.push(p) - 1;
  };
  const places = Array.from({ length: vertices.length / 3 }, (_, i) => cornerAt([0, 1, 2].map((k) => vertices[i * 3 + k])));
  const faces = [];
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => places[triangles[i + k]]);
    if (a !== b && b !== c && c !== a) faces.push([a, b, c]);
  }
  return { corners, faces };
}

const short = (v) => Number(v.toFixed(5));

function objectOf(piece, i) {
  const { corners, faces } = joined(piece);
  return `<object id="${COLOURS + 1 + i}" type="model" name="${escaped(piece.name)}" pid="${COLOURS}" pindex="${i}"><mesh>
<vertices>
${corners.map(([x, y, z]) => `<vertex x="${short(x)}" y="${short(y)}" z="${short(z)}"/>`).join('\n')}
</vertices>
<triangles>
${faces.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('\n')}
</triangles>
</mesh></object>`;
}

const modelOf = (pieces) => `${HEAD}<model unit="millimeter" xml:lang="en-US" xmlns="${CORE}">
<resources>
<basematerials id="${COLOURS}">${pieces.map(({ name, color }) => `<base name="${escaped(name)}" displaycolor="${color.toUpperCase()}"/>`).join('')}</basematerials>
${pieces.map(objectOf).join('\n')}
</resources>
<build>${pieces.map((_, i) => `<item objectid="${COLOURS + 1 + i}"/>`).join('')}</build>
</model>`;

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n;
});

function crcOf(bytes) {
  let sum = 0xffffffff;
  for (const byte of bytes) sum = CRC[(sum ^ byte) & 0xff] ^ (sum >>> 8);
  return ~sum >>> 0;
}

// The numbers of a ZIP header, each given as [bytes, value].
function header(...fields) {
  const out = new DataView(new ArrayBuffer(fields.reduce((n, [width]) => n + width, 0)));
  let at = 0;
  for (const [width, value] of fields) {
    if (width === 2) out.setUint16(at, value, true);
    else out.setUint32(at, value, true);
    at += width;
  }
  return new Uint8Array(out.buffer);
}

// The parts of a ZIP in which every file, given as [name, text], is stored as it is.
function zip(files) {
  const [body, list] = [[], []];
  const sizeOf = (arrays) => arrays.reduce((n, a) => n + a.length, 0);
  for (const [name, text] of files) {
    const [label, bytes] = [name, text].map((t) => new TextEncoder().encode(t));
    // Version 2.0, no flags, stored, midnight on 1 January 1980, the sum, the size packed and unpacked, the length of the name, nothing extra.
    const about = [[2, 20], [2, 0], [2, 0], [2, 0], [2, 0x21], [4, crcOf(bytes)], [4, bytes.length], [4, bytes.length], [2, label.length], [2, 0]];
    // No comment, on the first disk, no attributes, and where the file starts.
    list.push(header([4, 0x02014b50], [2, 20], ...about, [2, 0], [2, 0], [2, 0], [4, 0], [4, sizeOf(body)]), label);
    body.push(header([4, 0x04034b50], ...about), label, bytes);
  }
  const end = header([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, sizeOf(list)], [4, sizeOf(body)], [2, 0]);
  return [...body, ...list, end];
}

// The file of a list of { name, color, vertices, triangles }: '#rrggbb', and the mesh in mm where the piece is to lie.
export function writeThreeMF(pieces) {
  return new Blob(zip([['[Content_Types].xml', TYPES], ['_rels/.rels', RELS], [MODEL, modelOf(pieces)]]), { type: 'model/3mf' });
}
