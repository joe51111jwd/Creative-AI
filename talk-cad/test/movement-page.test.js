// The last seconds of the test film as one picture, made by the real camera in a real browser.
import assert from 'node:assert/strict';
import { bench, openPage, test } from './page.js';

openPage();

test('what changed in the film comes as one JPEG, and is gone when the camera stops', async () => {
  const got = await bench.page.evaluate(async () => {
    const { createCamera } = await import('/src/camera.js');
    const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true });
    const camera = createCamera(video);
    await camera.start();
    let blob = null;
    for (const end = Date.now() + 8000; !blob && Date.now() < end; ) {
      await new Promise((ok) => setTimeout(ok, 100));
      blob = await camera.movement();
    }
    const ratio = video.videoWidth / video.videoHeight;
    camera.stop();
    const image = await createImageBitmap(blob);
    const g = new OffscreenCanvas(image.width, image.height).getContext('2d');
    g.drawImage(image, 0, 0);
    const dark = (x, y, w, h) => g.getImageData(x, y, w, h).data.filter((v, i) => i % 4 === 0 && v < 100).length;
    const [a, b] = [0, 480].map((x) => g.getImageData(x, 32, 480, image.height - 32).data);
    return {
      type: blob.type, size: [image.width, image.height], frame: Math.round(480 / ratio),
      captions: [dark(0, 0, 480, 32), dark(480, 0, 480, 32)],
      apart: a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length,
      after: await camera.movement(),
    };
  });
  assert.equal(got.type, 'image/jpeg');
  assert.deepEqual(got.size, [960, got.frame + 32], 'two frames beside each other');
  assert.ok(got.captions.every((n) => n > 20), `captions: ${got.captions}`);
  assert.ok(got.apart > 5, `the two are ${got.apart} apart`);
  assert.equal(got.after, null);
  assert.deepEqual(bench.errors, []);
});
