// A moving piece follows its slider in the next frame, and the engine builds once it rests.
import assert from 'node:assert/strict';
import { bench, dimsAre, idle, openPage, speak, test, until } from './page.js';

openPage(() => {
  window.builds = 0;
  const { postMessage } = Worker.prototype;
  Worker.prototype.postMessage = function (msg, ...more) {
    if (msg?.type === 'build') window.builds++;
    return postMessage.call(this, msg, ...more);
  };
});
const block = (id, w, h, depth, more) => ({ feature: { id, type: 'extrude', depth, shape: { kind: 'rect', w, h }, ...more } });

test('a box with a lid is built', async () => {
  await bench.page.evaluate(async () => {
    const { Scene } = await import('/vendor/three.js');
    const proto = Object.getPrototypeOf(Scene.prototype);
    const { add } = proto;
    proto.add = function (...list) {
      if (this.isScene && this.environment) window.stage = this;
      return add.apply(this, list);
    };
    window.pieces = () => window.stage.children.filter((o) => o.isGroup && o.name && o.visible);
    // How high the model reaches as it is drawn: each piece where it is, or all in one.
    window.top3d = () => {
      const whole = window.stage.children.find((o) => o.isMesh && Array.isArray(o.material));
      let high = -Infinity;
      for (const mesh of whole.visible ? [whole] : window.pieces().map((o) => o.children[0])) {
        mesh.updateWorldMatrix(true, false);
        const { index, drawRange, attributes: { position } } = mesh.geometry;
        for (let i = drawRange.start; i < Math.min(index.count, drawRange.start + drawRange.count); i++) {
          const at = index.getX(i);
          const m = mesh.matrixWorld.elements;
          high = Math.max(high, m[2] * position.getX(at) + m[6] * position.getY(at) + m[10] * position.getZ(at) + m[14]);
        }
      }
      return high;
    };
    window.turnTo = (deg) => {
      const input = document.querySelector('#joints input');
      input.value = deg;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
  });
  await bench.page.click('#start');
  await until(() => document.querySelector('#stage').dataset.mode === 'live');
  bench.answers = [[
    block('box', 40, 40, 16), block('lid', 40, 40, 4, { group: 'lid', at: [0, 0, 16] }),
    { joint: { id: 'lid_hinge', group: 'lid', axis: '-X', at: [0, 20, 16], min: 0, max: 90, now: 0 } },
  ]];
  await speak('It is a box with a lid.');
  await dimsAre('40 mm', '40 mm', '20 mm');
  await idle();
  // Every new piece is added to the scene, which is how the test gets hold of it.
  await bench.page.evaluate(() => window.turnTo(1));
  await until(() => window.stage);
  await bench.page.evaluate(() => window.turnTo(0));
  await dimsAre('40 mm', '40 mm', '20 mm');
});

const height = (deg) => 16 + 40 * Math.sin((deg * Math.PI) / 180) + 4 * Math.cos((deg * Math.PI) / 180);
const near = (got, want, what) => assert.ok(Math.abs(got - want) < 0.01, `${what}: ${got} is not ${want}`);

test('20 steps in a row move the lid each time in the next frame, with a few builds at most', async () => {
  const { seen, builds } = await bench.page.evaluate(async () => {
    const before = window.builds;
    const seen = [];
    for (let deg = 2; deg <= 40; deg += 2) {
      window.turnTo(deg);
      await new Promise((ok) => requestAnimationFrame(ok));
      seen.push([deg, window.top3d()]);
    }
    return { seen, builds: window.builds - before };
  });
  assert.equal(seen.length, 20);
  for (const [deg, high] of seen) near(high, height(deg), `at ${deg} degrees`);
  assert.ok(builds <= 3, `${builds} builds`);
  await until(() => !window.pieces().length); // built again, and in one
  near(await bench.page.evaluate(() => window.top3d()), height(40), 'at rest');
  await until((want) => Math.abs(parseFloat(document.querySelectorAll('.dim')[2].textContent) - want) < 0.1, height(40));
});

test('a build that comes in during a movement does not take the lid back', async () => {
  const { seen, builds } = await bench.page.evaluate(async () => {
    const before = window.builds;
    const seen = [];
    window.turnTo(41);
    await new Promise((ok) => {
      const wait = setInterval(() => window.builds > before && ok(clearInterval(wait)), 1);
    });
    for (let deg = 41.5, i = 0; i < 60; i++) {
      window.turnTo(Math.round(deg += 0.5));
      await new Promise((ok) => requestAnimationFrame(ok));
      seen.push([Number(document.querySelector('#joints input').value), window.top3d()]);
    }
    return { seen, builds: window.builds - before };
  });
  for (const [deg, high] of seen) near(high, height(deg), `at ${deg} degrees`);
  assert.ok(builds <= 3, `${builds} builds`);
});

test('cut open, a lid on the move is cut open too', async () => {
  await until(() => !window.pieces().length);
  await bench.page.click('#inside');
  const lids = await bench.page.evaluate(() => {
    window.turnTo(20);
    return window.pieces().map((o) => o.children.map((c) => c.visible));
  });
  assert.deepEqual(lids, [[true, false, true, true], [true, false, true, true]]);
  await until(() => !window.pieces().length);
  assert.equal(await bench.page.getAttribute('#inside', 'aria-pressed'), 'true');
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/ERR_INCOMPLETE_CHUNKED|status of 502|fonts\./.test(e)), []));
