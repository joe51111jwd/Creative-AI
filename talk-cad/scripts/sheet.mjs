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
