// The picture of the model that the app sends, drawn for the scripts
// by a page of the local server that is open in a browser.

// A built part as plain lists, which is all that can be handed to a page.
export const plainMesh = (m) => ({ vertices: [...m.vertices], normals: [...m.normals], triangles: [...m.triangles], lines: [...m.lines], box: m.box, groups: m.groups });

// Gives the JPEG in base64. `inside` adds the views of the model cut open.
export const drawSheet = (page, report, inside) => page.evaluate(async ([m, inside]) => {
  if (!window.viewer) {
    const { createViewer } = await import('/src/viewer.js');
    const box = document.body.appendChild(document.createElement('div'));
    box.style.cssText = 'position:relative;width:400px;height:300px';
    const [canvas, ruler] = [0, 1].map(() => box.appendChild(document.createElement('canvas')));
    window.viewer = createViewer({ canvas, ruler, labels: box.appendChild(document.createElement('div')) });
  }
  const typed = { ...m, vertices: new Float32Array(m.vertices), normals: new Float32Array(m.normals), triangles: new Uint32Array(m.triangles), lines: new Float32Array(m.lines) };
  window.viewer.show({ empty: false, problems: [], ghosts: {}, ...typed });
  const blob = await window.viewer.sheet(inside);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
}, [plainMesh(report), inside]);

// Cuts one piece out of a picture as the app does. Takes and gives a JPEG in base64.
export const cutPicture = (page, data, box) => page.evaluate(async ([data, box]) => {
  const { cutPiece } = await import('/src/camera.js');
  const blob = await cutPiece({ blob: new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'image/jpeg' }) }, box);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
}, [data, box]);

// Drawn photos of a movement as the one picture the app makes of its frames. Each has its `data`, a JPEG
// in base64, and `at`, its time in ms. Gives the JPEG in base64.
export const movementPicture = (page, photos) => page.evaluate(async (photos) => {
  const { drawMovement, smallFrame } = await import('/src/camera.js');
  const frames = await Promise.all(photos.map(async ({ data, at }) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'image/jpeg' }));
    return { at, canvas: smallFrame(image, image.width, image.height) };
  }));
  const bytes = new Uint8Array(await (await drawMovement(frames)).arrayBuffer());
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
}, photos);

// Where the part is in a drawn photo, as the app's camera finds it: by what changes in the picture. Here that
// is the difference with the same scene without the part. Null when it does not stand out, as in the app.
export const findPart = (page, data, without) => page.evaluate(async (pictures) => {
  const { createCamera, FADE, partBox, partWindow } = await import('/src/camera.js');
  const camera = createCamera(document.createElement('video'));
  const [there, gone] = await Promise.all(pictures.map((d) => camera.addPhoto(new Blob([Uint8Array.from(atob(d), (c) => c.charCodeAt(0))], { type: 'image/jpeg' }))));
  camera.forget();
  const differs = there.sig.map((v, i) => v - gone.sig[i]);
  const room = differs.toSorted()[differs.length >> 1]; // taking the part away shifts the mean, and with it every cell of the room
  // Over the camera's looks at a part being turned, a steady change adds up to this much.
  const change = differs.map((d) => Math.abs(d - room) / (1 - FADE));
  return partBox(change, partWindow(change));
}, [data, without]);

// Makes a photo ready to send as the app does: brighter when the part in it is dark, and with `cut` also cut to the
// part. Its `box`, or the boxes in what was `seen`, tell where that is. Gives the JPEG in base64, and the `region` that was cut.
export const readyPicture = (page, { data, box, seen, cut: toPart = false }) => page.evaluate(async ([data, box, seen, toPart]) => {
  const [{ cutPart }, { boxOf, brighten }] = await Promise.all([import('/src/camera.js'), import('/src/brighten.js')]);
  const blob = new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'image/jpeg' });
  const cut = toPart ? await cutPart({ blob, box, seen }).catch(() => null) : null;
  const bytes = new Uint8Array(await (await (cut ? brighten(cut.blob) : brighten(blob, box ?? boxOf(seen?.boxes)))).arrayBuffer());
  return { data: btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')), region: cut?.region };
}, [data, box, seen, toPart]);
