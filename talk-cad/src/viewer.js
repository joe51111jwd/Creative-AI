// The live 3D view, its overall sizes and the steel rule under it.
import * as T from '../vendor/three.js';
import { boxAround, fixedOf, shiftBox, spreadOut } from './apart.js';
import { hungCoil } from './coil.js';
import { pivotOf, rotationAt, still } from './glb.js';
import { boxAfter, pointAt, wayBetween } from './linkage.js';
import { inUnit, jointStop, fastenedTo } from './model.js';
import { createRule } from './rule.js';
import { SHADES } from './shades.js';
import { VIEWS, nearestView } from './sides.js';
import { restBox, sweptBox } from './sweep.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const GLIDE = 450;
const ZOOM_ENDS = [1 / 4, 16]; // how far a spoken zoom goes, against the zoom that shows the whole part
const KEY_TURN = 10; // how many degrees one press of an arrow key turns the view
const KEY_ZOOM = 1.2;
const HOLD = 20000; // how long the view stays the way the person turned it
const PAST = 30; // how many pixels past its end a slide comes free
const TURN = Math.PI / 36; // how far a piece turns at most between two looks at how much room a film needs
const SHAKE = 4; // a click that moves fewer pixels lifts nothing

// Draws a dark rim, `width` pixels wide, around a body as it is seen from here, so that a round
// one without any edge stands out too: its far side, a little larger, behind the near side.
function rimOf(color) {
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
    uniforms: { color: { value: new T.Color(color) }, step: { value: new T.Vector2() } },
    vertexShader: `uniform vec2 step;
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vec2 aside = (normalMatrix * normal).xy;
        if (length(aside) > 1e-4) gl_Position.xy += normalize(aside) * step * gl_Position.w;
      }`,
    fragmentShader: `uniform vec3 color;
      void main() {
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const fit = (w, h, width) => material.uniforms.step.value.set((2 * width) / w, (2 * width) / h);
  return { material, fit };
}

/** The browser gives no canvas a 3D context, as when its graphics acceleration is off. */
export class No3D extends Error {}

function rendererOn(canvas) {
  try {
    return new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch (error) {
    // A canvas that has its context gives the same one again, so then something else went wrong.
    throw canvas.getContext('webgl2') ? error : new No3D('The browser cannot show 3D', { cause: error });
  }
}

export function createViewer({ canvas, ruler, labels, onTurn, onLift, onGrab = () => {}, onRest = () => {}, onPick = () => {} }) {
  const rule = createRule(ruler);
  const renderer = rendererOn(canvas);
  renderer.toneMapping = T.NeutralToneMapping;
  const scene = new T.Scene();
  const env = new T.PMREMGenerator(renderer).fromScene(new T.RoomEnvironment(), 0.03).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.75;
  const key = new T.DirectionalLight('#ffffff', 1.6);
  scene.add(key, key.target);
  const camera = new T.OrthographicCamera(-50, 50, 50, -50, -5000, 5000);
  camera.up.set(0, 0, 1);
  const controls = new T.OrbitControls(camera, canvas);
  controls.enableDamping = false;
  controls.zoomToCursor = true;

  const steels = SHADES.map(({ color }) => new T.MeshStandardMaterial({ color, metalness: 0.35, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
  const ink = new T.LineBasicMaterial({ color: '#0b1a45' });
  const rim = rimOf('#0b1a45');
  const chalk = new T.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55 });
  const body = new T.Mesh(new T.BufferGeometry(), steels[0]);
  const edges = new T.LineSegments(new T.BufferGeometry(), ink);
  const outline = new T.Mesh(body.geometry, rim.material);
  const frame = new T.LineSegments(new T.BufferGeometry(), chalk);
  // Cut open, the half nearest to the eye is left out and the back of each face shows in one flat colour.
  const half = new T.Plane(new T.Vector3(0, 1, 0), 0);
  const lining = new T.Mesh(body.geometry, new T.MeshBasicMaterial({ color: '#e0a458', side: T.BackSide, clippingPlanes: [half], polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
  renderer.localClippingEnabled = true;
  body.visible = edges.visible = outline.visible = frame.visible = lining.visible = false;
  scene.add(body, edges, outline, frame, lining);

  const shadeOf = new Map(); // group -> its place in SHADES, also while the group is gone
  let box = null;
  let room = null; // the box the view was fitted around for a movement, until it is fitted anew
  let apart = false;
  let spread = 0; // how far the pieces are on their way: 0 is together, 1 is apart
  let parting = null; // the glide between the two
  let groups = []; // of the model on show, as build() returns them
  let joints = [];
  let pieces = null; // one for each group, made when they are first wanted
  let hanging = []; // the springs between two pieces, as build() returns them
  let coils = []; // one for each of those, made along with the pieces
  let inside = false;
  let units = 'mm';
  let ghosts = [];
  let glide = null;
  let dragging = false;
  let moved = false; // a click alone turns nothing
  let heldUntil = 0;
  let unframed = null; // the size last framed, while rebuilds since were left alone
  let queued = false;
  let placed = []; // the joints that can move, as placedJoints() gives them
  let pull = null; // the piece being dragged, along its joint or, without an `id`, freely
  const out = new Map(); // group -> how a piece lifted out of its place has moved, before what carries it moves
  let stood = {}; // where each joint stood when the model on show was built, by id
  let posed = new Map(); // group -> its way from there to where its joints stand now, if they have moved
  let hover = null; // where the mouse was last, until the next frame looks what is there
  const tags = [0, 1, 2].map(() => {
    const el = document.createElement('span');
    el.className = 'dim';
    labels.append(el);
    return el;
  });

  const hold = () => (heldUntil = Date.now() + HOLD);
  const held = () => dragging || Boolean(pull) || Date.now() < heldUntil;

  const draw = () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(tick);
    }
  };

  function tick(now) {
    queued = false;
    if (parting) {
      const k = Math.min(1, Math.max(0, (now - parting.t0) / GLIDE));
      spread = parting.from + (Number(apart) - parting.from) * (1 - (1 - k) ** 3);
      if (k === 1) parting = null;
      arrange();
      draw();
    }
    if (glide) {
      const k = Math.min(1, (now - glide.t0) / glide.ms);
      const e = 1 - (1 - k) ** 3;
      camera.position.lerpVectors(glide.from.pos, glide.to.pos, e);
      controls.target.lerpVectors(glide.from.target, glide.to.target, e);
      if (glide.arc) camera.position.copy(controls.target).add(eyeAt(...glide.arc.from.map((v, i) => v + (glide.arc.to[i] - v) * e)));
      camera.zoom = glide.from.zoom + (glide.to.zoom - glide.from.zoom) * e;
      camera.updateProjectionMatrix();
      controls.update();
      if (k === 1) {
        glide = null;
        faceCut();
      }
      draw();
    }
    for (const g of ghosts) {
      const k = (now - g.t0) / g.ms;
      put(g.group, g.piece);
      g.material.opacity = calm.matches ? (k < 1 ? 0.4 : 0) : 0.6 * Math.max(0, 1 - k) ** 1.4;
      if (k >= 1) {
        scene.remove(g.group);
        g.group.traverse((o) => o.geometry?.dispose());
        g.material.dispose();
        g.done = true;
      }
    }
    if (ghosts.length) {
      ghosts = ghosts.filter((g) => !g.done);
      draw();
    }
    key.position.copy(camera.position).add(new T.Vector3(-0.35, 0.1, 0.6).applyQuaternion(camera.quaternion).multiplyScalar(300));
    key.target.position.copy(controls.target);
    renderer.render(scene, camera);
    drawDims();
    measureWith();
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas.parentElement;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    rim.fit(w, h, 1);
    const half = 50;
    Object.assign(camera, w > h ? { left: (-half * w) / h, right: (half * w) / h, top: half, bottom: -half } : { left: -half, right: half, top: (half * h) / w, bottom: (-half * h) / w });
    camera.updateProjectionMatrix();
    rule.resize();
    if (box) fitTo(room ?? seen(), null, true);
    draw();
  }
  const watch = new ResizeObserver(resize);
  watch.observe(canvas.parentElement);
  controls.addEventListener('change', () => {
    if (dragging) moved = true;
    draw();
  });
  controls.addEventListener('start', () => {
    glide = null;
    dragging = true;
    moved = false;
  });
  controls.addEventListener('end', () => {
    dragging = false;
    faceCut();
    if (moved && box) hold();
  });

  // The arrow keys turn it the way a drag in that direction does.
  const KEYS = {
    ArrowLeft: () => turnBy(KEY_TURN, 0),
    ArrowRight: () => turnBy(-KEY_TURN, 0),
    ArrowUp: () => turnBy(0, KEY_TURN),
    ArrowDown: () => turnBy(0, -KEY_TURN),
    '+': () => zoomBy(KEY_ZOOM),
    '=': () => zoomBy(KEY_ZOOM),
    '-': () => zoomBy(1 / KEY_ZOOM),
    0: () => turn('iso'),
  };
  canvas.setAttribute('aria-label', '3D model of the part. Drag or use the arrow keys to turn it.');
  canvas.addEventListener('keydown', (e) => {
    if (!box || e.ctrlKey || e.metaKey || e.altKey || !Object.hasOwn(KEYS, e.key)) return;
    e.preventDefault();
    if (!dragging && !pull) KEYS[e.key]();
  });

  // ---------- dragging a piece ----------

  const ray = new T.Raycaster();
  const mmPerPixel = () => (camera.right - camera.left) / (canvas.clientWidth * camera.zoom);

  // What the pointer is on: the group, as show() got it, the point and, on a spring between two pieces, `built`: where the engine has that point.
  function hitAt(e) {
    if (!box) return null;
    const { left, top, width, height } = canvas.getBoundingClientRect();
    camera.updateMatrixWorld();
    ray.setFromCamera(new T.Vector2(((e.clientX - left) / width) * 2 - 1, 1 - ((e.clientY - top) / height) * 2), camera);
    ray.ray.origin.addScaledVector(ray.ray.direction, camera.near); // a large part is also drawn behind the camera
    const shown = loose() && pieces ? [...pieces, ...coils].flatMap(({ object: { children } }) => (inside ? [children[0], children[3]] : [children[0]])) : inside ? [body, lining] : [body];
    const hit = ray.intersectObjects(shown).find(({ point }) => !inside || half.distanceToPoint(point) >= 0);
    const coil = hit && coils.find(({ object }) => object === hit.object.parent);
    if (coil) return { group: groups.find((g) => g.name === coil.spring.near), point: hit.point, built: builtPoint(coil, hit) };
    const group = hit && groups.find(({ triangles: [start, count] }) => hit.faceIndex >= start && hit.faceIndex < start + count);
    return group ? { group, point: hit.point } : null;
  }

  // The piece under the pointer that can be moved: its group, the point on it and, when it goes along one, its joint.
  // One that is fastened to another piece takes that one along, unless it was taken off by hand.
  function pieceAt(e) {
    const hit = placed.length || groups.length > 1 ? hitAt(e) : null;
    if (!hit) return null;
    const { group, point } = hit;
    const holder = fastenedTo(joints, group.name);
    const joint = !out.has(group.name) && !out.has(holder) && placed.find((j) => j.group === holder && j.max > j.min);
    const name = !out.has(group.name) && (joint || groups.some((g) => g.name === holder)) ? holder : group.name;
    if (!joint && name === fixedOf(groups, joints)?.name) return null;
    return { group: name, joint, point: point.sub(shiftOf(group.name)) }; // the joint is where the piece belongs
  }

  // Gives how far the joint goes, in mm or degrees, when the pointer has moved x to the right
  // and y up, in mm on the screen, since it took the piece at `point`.
  function follower({ type, axis, at, min, max, now }, point) {
    const dir = new T.Vector3(...axis);
    const [right, up, eye] = [0, 1, 2].map((k) => new T.Vector3().setFromMatrixColumn(camera.matrixWorld, k));
    const seen = new T.Vector2(dir.dot(right), dir.dot(up)); // the axis on the screen
    const facing = dir.dot(eye);
    if (type === 'slide') {
      // An axis that points at the eye has no way on the screen: there, down brings the piece nearer.
      const way = seen.length() > 0.1 ? seen.clone().normalize() : new T.Vector2(0, -Math.sign(facing));
      return (x, y) => (x * way.x + y * way.y) / Math.max(seen.length(), 0.25);
    }
    const arm = point.clone().sub(new T.Vector3(...at));
    arm.addScaledVector(dir, -arm.dot(dir)); // from the hinge line to the point
    const side = dir.clone().cross(arm); // the way the point goes when the hinge turns
    const deg = 180 / Math.PI;
    if (Math.abs(facing) > 0.35) {
      let angle = 0;
      return (x, y) => {
        // The pointer stays in the plane that the point turns in.
        const to = arm.clone().addScaledVector(right, x).addScaledVector(up, y).addScaledVector(eye, -(x * seen.x + y * seen.y) / facing);
        const step = Math.atan2(to.dot(side), to.dot(arm)) - angle;
        angle += step - 2 * Math.PI * Math.round(step / (2 * Math.PI)); // past half a turn it counts on
        return angle * deg;
      };
    }
    // The hinge line lies nearly flat across the screen, so what counts is the movement square to it.
    const square = new T.Vector2(-seen.y, seen.x).normalize();
    const rise = (v) => v.dot(right) * square.x + v.dot(up) * square.y;
    let sign = rise(side);
    if (Math.abs(sign) < arm.length() * 0.2) {
      // The point goes to or from the eye at first: the farther end of its way tells which way is which.
      const left = ((max - now > now - min ? max : min) - now) / deg;
      sign = (rise(arm) * (Math.cos(left) - 1) + rise(side) * Math.sin(left)) * Math.sign(left);
    }
    const reach = Math.max(arm.length(), 40 * mmPerPixel()); // taken close to the hinge it would spin
    return (x, y) => ((sign < 0 ? -1 : 1) * (x * square.x + y * square.y) * deg) / reach;
  }

  // A press that is let go where it began is a click: onPick gets the group and the point on it, as the
  // engine built it, or null beside the model. These hear of it before the piece in hand is let go.
  let press = null;
  canvas.addEventListener('pointerdown', (e) => {
    press = e.isPrimary && e.button === 0 && !e.ctrlKey && !e.metaKey ? { pointer: e.pointerId, x: e.clientX, y: e.clientY } : null;
  }, { capture: true });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId === press?.pointer && Math.hypot(e.clientX - press.x, e.clientY - press.y) >= SHAKE) press = null;
  }, { capture: true });
  canvas.addEventListener('pointercancel', () => (press = null), { capture: true });
  canvas.addEventListener('pointerup', (e) => {
    const clicked = e.pointerId === press?.pointer && !pull?.begun;
    press = null;
    if (!clicked) return;
    const hit = hitAt(e);
    onPick(hit && { group: hit.group.name, point: (hit.built ?? hit.point.sub(shiftOf(hit.group.name)).applyMatrix4(standOf(hit.group.name).invert())).toArray() });
  }, { capture: true });

  // Before OrbitControls hears of the press. A second finger beside the first is for zooming.
  canvas.addEventListener('pointerdown', (e) => {
    if (pull || dragging || e.button !== 0 || e.ctrlKey || e.metaKey) return;
    const piece = pieceAt(e);
    if (!piece || (piece.joint && e.shiftKey)) return;
    const { group, joint, point } = piece;
    onGrab();
    controls.enabled = false;
    glide = null;
    moved = false;
    canvas.setPointerCapture(e.pointerId);
    pull = { pointer: e.pointerId, group, x: e.clientX, y: e.clientY, begun: false };
    if (!joint) return;
    const carried = worldOf(group); // what carries it may be out of its place
    const axis = new T.Vector3(...joint.axis).transformDirection(carried);
    const at = new T.Vector3(...joint.at).applyMatrix4(carried);
    const slant = Math.max(Math.sqrt(Math.max(0, 1 - axis.dot(new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 2)) ** 2)), 0.25); // as in follower()
    Object.assign(pull, { id: joint.id, scale: mmPerPixel(), slant, from: joint.now, last: jointStop(joint, joint.now), follow: follower({ ...joint, axis: axis.toArray(), at: at.toArray() }, point) });
  }, { capture: true });

  canvas.addEventListener('pointermove', (e) => {
    if (!pull) {
      if (e.buttons || e.pointerType === 'touch') return;
      if (!hover) requestAnimationFrame(() => {
        canvas.classList.toggle('movable', Boolean(pieceAt(hover)));
        hover = null;
      });
      hover = e;
      return;
    }
    if (e.pointerId !== pull.pointer) return;
    if (!pull.id) return lift(e);
    const joint = placed.find((j) => j.id === pull.id); // an answer may have changed its ends
    if (!joint) return;
    const want = pull.from + pull.follow((e.clientX - pull.x) * pull.scale, (pull.y - e.clientY) * pull.scale);
    const to = jointStop(joint, want);
    if (to !== pull.last) {
      onTurn(pull.id, to, !pull.begun);
      pull.begun = true;
      pull.last = to;
    }
    if (!comesFree(joint, want)) return;
    // It is taken up from where the pointer passed the end, so that it is under the pointer again.
    const k = (to - pull.from) / (want - pull.from);
    pull = { pointer: pull.pointer, group: pull.group, x: pull.x + (e.clientX - pull.x) * k, y: pull.y + (e.clientY - pull.y) * k, begun: true };
    lift(e);
  });

  // Whether a slide is pulled well past the end it opens to. At its other end the piece runs into what it sits in.
  function comesFree({ type, group, min, max }, want) {
    if (type !== 'slide' || group === fixedOf(groups, joints)?.name || (want >= min && want <= max)) return false;
    const end = want > max ? max : min;
    return Math.abs(end) >= Math.max(Math.abs(min), Math.abs(max)) && (Math.abs(want - end) * pull.slant) / pull.scale > PAST;
  }

  // Moves the piece in hand with the pointer, or with Shift turns it about its own middle.
  function lift(e) {
    const piece = groups.find((g) => g.name === pull.group);
    const [x, y] = [e.clientX - pull.x, pull.y - e.clientY];
    if (!piece || (!pull.begun && Math.hypot(x, y) < SHAKE)) return;
    Object.assign(pull, { x: e.clientX, y: e.clientY, begun: true });
    const [right, up] = [0, 1].map((k) => new T.Vector3().setFromMatrixColumn(camera.matrixWorld, k));
    const own = out.get(piece.name) ?? new T.Matrix4();
    const world = worldOf(piece.name);
    const step = new T.Matrix4();
    if (e.shiftKey) {
      const middle = new T.Vector3(...piece.box[0]).add(new T.Vector3(...piece.box[1])).multiplyScalar(0.5).applyMatrix4(standOf(piece.name));
      step.makeRotationAxis(up.multiplyScalar(x).addScaledVector(right, -y).normalize(), Math.hypot(x, y) * 0.01);
      step.setPosition(middle.clone().sub(middle.clone().applyMatrix4(step)));
    } else step.setPosition(right.multiplyScalar(x).addScaledVector(up, y).multiplyScalar(mmPerPixel()));
    const carrier = world.multiply(own.clone().invert());
    const first = !out.size;
    out.set(piece.name, carrier.clone().invert().multiply(step).multiply(carrier).multiply(own));
    if (inside) setInside(false);
    arrange();
    draw();
    if (first) onLift();
  }

  function release() {
    const turned = pull.id && pull.begun;
    pull = null;
    controls.enabled = true;
    if (turned) onRest();
  }

  // Puts the pieces of these groups back in their places, or all of them.
  function putBack(names = [...out.keys()]) {
    names.forEach((name) => out.delete(name));
    if (pull && !pull.id && names.includes(pull.group)) release();
    arrange();
    draw();
  }

  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(end, (e) => {
      if (e.pointerId === pull?.pointer) release();
    });
  }

  const corners = (b) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new T.Vector3(b[i & 1][0], b[(i >> 1) & 1][1], b[(i >> 2) & 1][2]));

  // A box on a piece from where it was built to where that piece is shown, or on its way to.
  const placedBox = (b, group) => {
    const world = standOf(group);
    const points = corners(b).map((c) => c.applyMatrix4(world).toArray());
    return shiftBox(boxAround(points.map((c) => [c, c])), (apart && pieces?.find((p) => p.group === group)?.shift) || [0, 0, 0]);
  };

  // The box around everything as it is shown, or on its way to.
  const seen = () => (pieces && (apart || out.size) ? boxAround(pieces.map((p) => placedBox(p.box, p.group))) : box);

  // Where the view is, or where it is gliding to.
  const heading = () => glide?.to ?? { pos: camera.position.clone(), target: controls.target.clone(), zoom: camera.zoom };

  // The view with a box filling this share of the pane, from a named side or else from the direction it has or is turning to.
  function framed(whole, name, share = 0.7) {
    const target = new T.Vector3().addVectors(new T.Vector3(...whole[0]), new T.Vector3(...whole[1])).multiplyScalar(0.5);
    const held = heading();
    const dir = name ? new T.Vector3(...VIEWS[name]).normalize() : held.pos.clone().sub(held.target).normalize();
    if (!(dir.length() > 0.5)) dir.set(...VIEWS.iso).normalize();
    const probe = camera.clone();
    probe.position.copy(target).addScaledVector(dir, 1000);
    probe.zoom = 1;
    probe.lookAt(target);
    probe.updateMatrixWorld();
    const pts = corners(whole).map((p) => p.applyMatrix4(probe.matrixWorldInverse));
    const spanX = Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x));
    const spanY = Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y));
    const zoom = Math.min((camera.right - camera.left) / Math.max(spanX, 1e-3), (camera.top - camera.bottom) / Math.max(spanY, 1e-3)) * share;
    return { pos: probe.position, target, zoom };
  }

  function look(name, instant = false) {
    if (!box) return;
    room = null;
    fitTo(seen(), name, instant);
  }

  // Fits the view once around every place the pieces reach in a movement, from where the person looks now,
  // so that it can stay still while they move. Takes the mechanism and the moments that writeGLB() takes.
  function lookAtMoves(moments, mechanism, instant = false) {
    if (!box) return;
    const { attributes: { position }, index } = body.geometry;
    const mesh = { vertices: position.array, triangles: index.array };
    // How the model on show was built, as the engine keeps each joint between its ends.
    const built = Object.fromEntries(mechanism.joints.map(({ id, min, max }) => [id, Math.min(Math.max(joints.find((j) => j.id === id)?.now ?? 0, min), max)]));
    const all = groups.length ? groups : [{ name: '', triangles: [0, mesh.triangles.length / 3] }];
    const rest = all.filter(({ triangles: [, count] }) => count).map(({ name, triangles }) => ({ name, box: restBox(mechanism, built, name, mesh, triangles) }));
    room = sweptBox(rest, mechanism, moments);
    fitTo(room, null, instant);
  }

  function fitTo(whole, name, instant) {
    unframed = null;
    glideTo(framed(whole, name), instant);
  }

  // Makes the part larger or smaller around the middle of the view. Past an end, where only
  // a zoom by hand gets, it stays as it is and does not jump back.
  function zoomBy(factor) {
    if (!box) return;
    const from = heading();
    const [least, most] = ZOOM_ENDS.map((end) => end * framed(room ?? seen()).zoom);
    const zoom = factor > 1 ? Math.max(from.zoom, Math.min(from.zoom * factor, most)) : Math.min(from.zoom, Math.max(from.zoom * factor, least));
    glideTo({ ...from, zoom });
    hold();
  }

  // An eye as seen from the middle of the view, as its angle around the upright axis, its angle from the top and how far off it is, and back.
  const placeOf = (eye) => [Math.atan2(eye.y, eye.x), Math.acos(eye.z / eye.length()), eye.length()];
  const eyeAt = (angle, tilt, far) => new T.Vector3(Math.sin(tilt) * Math.cos(angle), Math.sin(tilt) * Math.sin(angle), Math.cos(tilt)).multiplyScalar(far);

  // Moves the eye around the middle of the view: `around` the upright axis, and `down` from the top
  // to the bottom, where it stops just short of upright as the top and bottom views do. Both in degrees.
  function turnBy(around, down) {
    if (!box) return;
    const from = heading();
    const [angle, tilt, far] = placeOf(from.pos.clone().sub(from.target));
    const to = [angle + (around * Math.PI) / 180, Math.min(Math.max(tilt + (down * Math.PI) / 180, 1e-4), Math.PI - 1e-4), far];
    // It goes round, because straight on to the opposite side is through the middle. What is left of a turn under way goes the short way.
    const now = placeOf(camera.position.clone().sub(controls.target));
    now[0] += 2 * Math.PI * Math.round((angle - now[0]) / (2 * Math.PI));
    glideTo({ ...from, pos: eyeAt(...to).add(from.target) }, false, { from: now, to });
    hold();
  }

  // Shows the whole part, or all of a movement the view was fitted around, from the direction it is seen from.
  function fit() {
    if (!box) return;
    fitTo(room ?? seen(), null, false);
    hold();
  }

  // Goes closer to some steps, from the direction the model is seen from, until they fill about half of the pane.
  // Each has the `meshes` of its solid as flash() gets them, and its `piece`. What a cutting solid reaches
  // past its piece does not count, and a step without a solid, such as a rounding, counts as all of its piece.
  function closeUp(steps) {
    const boxes = steps.flatMap(({ meshes = [], piece = '' }) => {
      const whole = groups.find((g) => g.name === piece)?.box;
      if (!whole) return [];
      const own = new T.Box3();
      for (const { vertices } of meshes) own.union(new T.Box3().setFromArray(vertices));
      const within = own.intersect(new T.Box3(new T.Vector3(...whole[0]), new T.Vector3(...whole[1])));
      return [placedBox(within.isEmpty() ? whole : [within.min.toArray(), within.max.toArray()], piece)];
    });
    if (!box || !boxes.length) return;
    const to = framed(boxAround(boxes), null, 0.5);
    const all = framed(seen()).zoom;
    glideTo({ ...to, zoom: Math.min(Math.max(to.zoom, all), all * ZOOM_ENDS[1]) });
    hold();
  }

  // The person turns it to a named view themselves.
  function turn(name) {
    look(name);
    if (box) hold();
  }

  function glideTo(to, instant = false, arc = null) {
    if (instant || calm.matches) {
      camera.position.copy(to.pos);
      controls.target.copy(to.target);
      camera.zoom = to.zoom;
      camera.updateProjectionMatrix();
      controls.update();
      faceCut();
    } else {
      glide = { t0: performance.now(), ms: GLIDE, from: { pos: camera.position.clone(), target: controls.target.clone(), zoom: camera.zoom }, to, arc };
    }
    draw();
  }

  function geometry({ vertices, normals, triangles }) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(vertices, 3));
    if (normals) g.setAttribute('normal', new T.BufferAttribute(normals, 3));
    else g.computeVertexNormals();
    g.setIndex(new T.BufferAttribute(triangles, 1));
    return g;
  }

  // Cuts the model open through its middle, or closes it again.
  function setInside(on) {
    inside = on;
    for (const material of [...steels, ink]) material.clippingPlanes = on ? [half] : null;
    faceCut();
  }

  // Turns the cut to the side the eye looks from, or is turning to. Called once a turn or
  // a drag is over and not during it, so that the cut does not flicker.
  function faceCut() {
    const { pos, target } = glide?.to ?? { pos: camera.position, target: controls.target };
    const eye = pos.clone().sub(target).toArray();
    const sizes = eye.map(Math.abs);
    const axis = sizes.indexOf(Math.max(...sizes));
    half.normal.set(0, 0, 0).setComponent(axis, -Math.sign(eye[axis]) || 1);
    placeCut();
    draw();
  }

  function placeCut() {
    const whole = Boolean(box) && !loose();
    lining.visible = inside && whole;
    outline.visible = !inside && whole; // cut open, the far side is what the lining shows
    for (const { object: { children: [, around,, lining] } } of [...(pieces ?? []), ...coils]) {
      around.visible = !inside;
      lining.visible = inside;
    }
    if (box) half.constant = -half.normal.dot(new T.Vector3(...box[0]).add(new T.Vector3(...box[1]))) / 2;
  }

  // The part of a geometry from `from` on, which shares its points with the whole.
  function slice(whole, [from, count]) {
    const g = new T.BufferGeometry();
    for (const [name, points] of Object.entries(whole.attributes)) g.setAttribute(name, points);
    g.setIndex(whole.index);
    g.setDrawRange(from, count);
    return g;
  }

  function pieceOf(group, skin, lines) {
    const object = new T.Group();
    object.name = group || 'fixed';
    object.add(new T.Mesh(skin, steels[shadeOf.get(group)]), new T.Mesh(skin, rim.material), new T.LineSegments(lines, ink), new T.Mesh(skin, lining.material));
    scene.add(object);
    return object;
  }

  function makePieces() {
    const shifts = spreadOut(groups, joints);
    pieces = groups.map(({ name: group, box, triangles: [start, count], lines: [first, points] }, i) => {
      // The springs to other pieces are the last of a group, and are drawn on their own.
      const own = hanging.filter((s) => s.near === group);
      const less = (name) => own.reduce((sum, s) => sum + s[name][1], 0);
      const object = pieceOf(group, slice(body.geometry, [start * 3, (count - less('triangles')) * 3]), slice(edges.geometry, [first, points - less('lines')]));
      return { group, box, shift: shifts[i], object };
    });
    const home = new T.Matrix4();
    coils = hanging.map((spring) => {
      const made = hungCoil(spring, home.elements, home.elements);
      const object = pieceOf(spring.near, geometry({ ...made, vertices: made.vertices.slice() }), linesOf(made));
      for (const o of object.children) o.frustumCulled = false; // that goes by where its points were at first
      return { spring, object, built: made.vertices, ends: [home, home] };
    });
  }

  function dropPieces() {
    for (const { object } of [...(pieces ?? []), ...coils]) {
      scene.remove(object);
      object.traverse((o) => o.geometry?.dispose());
    }
    pieces = null;
    coils = [];
  }

  // Draws a spring from where one of its pieces is now to where the other is. One to a hidden piece is moved by hand with its own.
  function hang(coil) {
    const { near, far } = coil.spring;
    const seenFar = groups.some((g) => g.name === far) ? far : near;
    const ends = [[near, near], [far, seenFar]].map(([group, by]) => new T.Matrix4().makeTranslation(shiftOf(by)).multiply(worldOf(by)).multiply(posed.get(group) ?? new T.Matrix4()));
    if (ends.every((m, i) => m.equals(coil.ends[i]))) return;
    coil.ends = ends;
    const now = hungCoil(coil.spring, ...ends.map((m) => m.elements));
    const [{ geometry: skin },, { geometry: lines }] = coil.object.children;
    for (const [attribute, points] of [[skin.attributes.position, now.vertices], [skin.attributes.normal, now.normals], [lines.attributes.position, now.lines]]) attribute.copyArray(points).needsUpdate = true;
    skin.boundingSphere = skin.boundingBox = null; // the pointer goes by these
  }

  // Where the engine has the point of a spring that was hit: at the same spot of the same triangle.
  function builtPoint({ object, built }, { point, face }) {
    const corners = [face.a, face.b, face.c];
    const { position } = object.children[0].geometry.attributes;
    const [now, then] = [position, new T.BufferAttribute(built, 3)].map((from) => corners.map((i) => new T.Vector3().fromBufferAttribute(from, i)));
    const share = new T.Triangle(...now).getBarycoord(point, new T.Vector3());
    return then.reduce((sum, p, i) => sum.addScaledVector(p, share.getComponent(i)), new T.Vector3());
  }

  // Whether the pieces are drawn one by one, as not all of them are in their places.
  const loose = () => apart || spread > 0 || out.size > 0 || posed.size > 0;

  // How far a piece is moved by taking the model apart.
  const shiftOf = (group) => new T.Vector3(...(pieces?.find((p) => p.group === group)?.shift ?? [0, 0, 0])).multiplyScalar(spread);

  // How a piece has moved by hand, along with the pieces that carry it.
  function worldOf(group, met = new Set([group])) {
    const own = out.get(group)?.clone() ?? new T.Matrix4();
    const on = joints.find((j) => j.group === group)?.on;
    return !on || met.has(on) ? own : own.premultiply(worldOf(on, met.add(on)));
  }

  // Where a piece is now, from where it was built: moved by its joints and then by hand.
  const standOf = (group) => worldOf(group).multiply(posed.get(group) ?? new T.Matrix4());

  function put(object, group) {
    standOf(group).decompose(object.position, object.quaternion, object.scale);
    object.position.add(shiftOf(group));
  }

  // Shows the model in one, or each piece where it is now.
  function arrange() {
    const each = loose();
    if (each && !pieces) makePieces();
    for (const { object, group } of pieces ?? []) {
      object.visible = each;
      put(object, group);
      object.updateMatrixWorld(); // the pointer may look for it before the next frame
    }
    for (const coil of coils) {
      coil.object.visible = each;
      if (each) hang(coil);
    }
    body.visible = edges.visible = frame.visible = Boolean(box) && !each;
    placeCut();
  }

  // Moves the pieces of the model away from each other so that each is seen whole, or back.
  function setApart(on) {
    if (on === apart || (on && groups.length < 2)) return;
    if (on) setInside(false);
    apart = on;
    parting = calm.matches ? null : { t0: performance.now(), from: spread };
    if (!parting) spread = Number(on);
    arrange();
    look(null);
    draw();
  }

  // Gives each new group the shade the build report names. Where another group in view has kept
  // that one, it gets the shade that the fewest in view have, and of those the one that the fewest had before.
  function pickShades(groups) {
    const names = groups.map((g) => g.name);
    for (const { name, shade } of groups) {
      if (shadeOf.has(name)) continue;
      const uses = SHADES.map(() => 0);
      for (const [other, i] of shadeOf) uses[i] += names.includes(other) ? 1000 : 1;
      const own = SHADES.findIndex((s) => s.name === shade?.name);
      if (own >= 0 && uses[own] < 1000) {
        shadeOf.set(name, own);
        continue;
      }
      const others = uses.slice(1);
      shadeOf.set(name, name ? others.indexOf(Math.min(...others)) + 1 : 0);
    }
  }

  function show(built, still = false, moving = [], standing = []) {
    const had = box && seen();
    dropPieces();
    groups = built.groups ?? [];
    hanging = built.springs ?? [];
    joints = moving;
    placed = standing;
    stood = Object.fromEntries(joints.map((j) => [j.id, j.now]));
    posed = new Map();
    for (const name of out.keys()) if (!groups.some((g) => g.name === name)) out.delete(name);
    if (groups.length < 2) {
      apart = false;
      parting = null;
      spread = 0;
    }
    if (built.empty) {
      box = room = unframed = null;
      arrange();
      heldUntil = 0;
      shadeOf.clear();
      tags.forEach((t) => (t.textContent = ''));
      draw();
      return;
    }
    body.geometry.dispose();
    edges.geometry.dispose();
    body.geometry = lining.geometry = outline.geometry = geometry(built);
    body.material = built.groups ? steels : steels[0];
    if (built.groups) {
      pickShades(built.groups);
      for (const { name, triangles: [start, count] } of built.groups) body.geometry.addGroup(start * 3, count * 3, shadeOf.get(name));
    }
    edges.geometry = linesOf(built);
    box = built.box;
    arrange();
    layoutDims();
    const diag = (b) => Math.hypot(...b[0].map((v, i) => b[1][i] - v));
    // Re-frame only when the size really changed, so it does not fight the person's own view.
    // What they turned or zoomed themselves waits for the first rebuild after the hold.
    const was = unframed ?? had;
    if (!had) look('iso', true);
    else if (!still) {
      room = null;
      const grew = Math.abs(Math.log(diag(seen()) / diag(was))) > 0.12;
      unframed = grew && held() ? was : null;
      if (grew && !unframed) look(null);
    }
    draw();
  }

  // Draws each piece where it is with the joints at `values`, by id, until the next build. `modelled`
  // are the joints of the part on show as jointsOf() gives them, and `standing` as placedJoints() does.
  function pose(modelled, values, standing) {
    placed = standing;
    posed = new Map();
    for (const name of new Set([...groups.map((g) => g.name), ...hanging.map((s) => s.far)])) {
      const way = wayBetween(modelled, stood, values, name);
      if (way) posed.set(name, new T.Matrix4().fromArray(way));
    }
    arrange();
    draw();
  }

  // Lights up the solid a step adds or removes, then lets it fade.
  function flash(meshes, cut, piece = '') {
    const material = new T.MeshBasicMaterial({ color: cut ? '#ff5b1f' : '#ffffff', transparent: true, opacity: 0.6, depthTest: false, side: T.DoubleSide });
    const group = new T.Group();
    for (const m of meshes) group.add(new T.Mesh(geometry(m), material));
    group.renderOrder = 5;
    scene.add(group);
    ghosts.push({ group, piece, material, t0: performance.now(), ms: 1500 });
    draw();
  }

  let dims = [];
  function layoutDims() {
    const [a, b] = box;
    const off = Math.hypot(...a.map((v, i) => b[i] - v)) * 0.07;
    const V = (x, y, z) => new T.Vector3(x, y, z);
    dims = [
      { p: V(a[0], a[1] - off, a[2]), q: V(b[0], a[1] - off, a[2]), size: b[0] - a[0], tick: V(0, off / 3, 0) },
      { p: V(b[0] + off, a[1], a[2]), q: V(b[0] + off, b[1], a[2]), size: b[1] - a[1], tick: V(off / 3, 0, 0) },
      { p: V(a[0] - off, a[1], a[2]), q: V(a[0] - off, a[1], b[2]), size: b[2] - a[2], tick: V(off / 3, 0, 0) },
    ];
    const pts = [];
    for (const d of dims) {
      pts.push(d.p, d.q);
      for (const end of [d.p, d.q]) pts.push(end.clone().add(d.tick), end.clone().sub(d.tick));
    }
    frame.geometry.dispose();
    frame.geometry = new T.BufferGeometry().setFromPoints(pts);
  }

  function drawDims() {
    if (!box) return;
    const { clientWidth: w, clientHeight: h } = canvas;
    dims.forEach((d, i) => {
      const s = (v) => {
        const c = v.clone().project(camera);
        return [((c.x + 1) / 2) * w, ((1 - c.y) / 2) * h];
      };
      const [p, q] = [s(d.p), s(d.q)];
      const long = Math.hypot(p[0] - q[0], p[1] - q[1]);
      tags[i].hidden = !frame.visible || long < 24;
      tags[i].textContent = inUnit(d.size, units);
      tags[i].style.transform = `translate(${(p[0] + q[0]) / 2}px, ${(p[1] + q[1]) / 2}px) translate(-50%, -50%)`;
    });
  }

  // Zero sits on the left edge of the part as it is seen now.
  function measureWith() {
    const w = canvas.clientWidth;
    const zero = box ? Math.min(...corners(seen()).map((c) => ((c.project(camera).x + 1) / 2) * w)) : w / 2;
    rule.measure({ zero, perMm: (w * camera.zoom) / (camera.right - camera.left), inch: units === 'in' });
  }

  let studio = null;
  const linesOf = (built) => new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(built.lines, 3));
  const onShow = () => ({ box, groups, solid: body.geometry, lines: edges.geometry });
  const drawn = (built) => (built.empty ? {} : { box: built.box, groups: built.groups ?? [], solid: geometry(built), lines: linesOf(built) });

  // Sets a model up on white, apart from the live view. take() draws it from one side, `w` by `h` pixels, on the
  // canvas it returns, and leaves `head` pixels free for a label.
  function setUp(w, h, { box, groups, solid: shape, lines }, head = 0) {
    studio ??= new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    studio.localClippingEnabled = true;
    studio.setSize(w, h, false);
    const set = new T.Scene();
    set.background = new T.Color('#ffffff');
    set.add(new T.HemisphereLight('#ffffff', '#8890a0', 2.4));
    const sun = new T.DirectionalLight('#ffffff', 1.6);
    set.add(sun);
    const skin = (color) => new T.MeshLambertMaterial({ color, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    // In the shades of the build report, which modelText() names, and not those the live view has kept.
    const skins = groups.length ? groups.map(({ shade }) => skin(shade.color)) : [skin('#b9c2cb')];
    // One geometry for all that is drawn of the solid here: disposing it also frees the points on the
    // graphics card, so no other geometry of this renderer may share them.
    const whole = slice(shape, [0, Infinity]);
    groups.forEach(({ triangles: [start, count] }, i) => whole.addGroup(start * 3, count * 3, i));
    const line = new T.LineBasicMaterial({ color: '#000000' });
    // Where the cut goes through solid material, the back of its far side is what shows.
    // It is drawn in front of the edges that lie on it, so that it stays one flat colour.
    const solid = new T.MeshBasicMaterial({ color: '#ff7a1a', side: T.BackSide, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -1 });
    const filling = new T.Mesh(whole, solid);
    const { material: dark, fit } = rimOf('#000000');
    fit(w, h, 1);
    const around = new T.Mesh(whole, dark);
    set.add(new T.Mesh(whole, groups.length ? skins : skins[0]), new T.LineSegments(lines, line), filling, around);
    const centre = new T.Vector3().addVectors(new T.Vector3(...box[0]), new T.Vector3(...box[1])).multiplyScalar(0.5);
    return {
      take(name, cut = false) {
        const dir = new T.Vector3(...VIEWS[name]).normalize();
        // The half nearest the eye is taken away.
        const planes = cut ? [new T.Plane().setFromNormalAndCoplanarPoint(dir.clone().negate(), centre)] : null;
        for (const material of [...skins, line, solid]) material.clippingPlanes = planes;
        filling.visible = cut;
        around.visible = !cut;
        const cam = new T.OrthographicCamera(-1, 1, 1, -1, -5000, 5000);
        cam.up.set(0, 0, 1);
        cam.position.copy(centre).addScaledVector(dir, 100);
        cam.lookAt(centre);
        cam.updateMatrixWorld();
        const pts = corners(box).map((p) => p.applyMatrix4(cam.matrixWorldInverse));
        const r = Math.max(...pts.map((p) => Math.max(Math.abs(p.x) / w, Math.abs(p.y) / (h - head)))) * 2.2;
        Object.assign(cam, { left: (-r * w) / 2, right: (r * w) / 2, top: (r * h) / 2, bottom: (-r * h) / 2 });
        cam.updateProjectionMatrix();
        sun.position.copy(cam.position).add(new T.Vector3(-40, -30, 90));
        sun.target.position.copy(centre);
        studio.render(set, cam);
        return studio.domElement;
      },
      dispose() {
        for (const used of [whole, dark, ...skins]) used.dispose();
      },
    };
  }

  // Six labelled views in one picture, so Claude can see its own model from all round.
  // The right side has no view of its own: it is the one the first view shows too.
  // With `inside`, two more show the model cut open. The picture stays as large:
  // a larger one is shrunk on its way to Claude.
  // It is of the model on show, or of `other`, one that was built without being shown.
  async function sheet(inside = false, other = null) {
    const model = other ? drawn(other) : onShow();
    if (!model.box) return null;
    const [columns, w, h] = inside ? [4, 390, 390] : [3, 520, 390];
    const scenery = setUp(w, h, model, 50);
    const page = document.createElement('canvas');
    page.width = w * columns;
    page.height = h * 2;
    const g = page.getContext('2d');
    const cells = [
      ['iso', 'MODEL from front right above (shows the right side, +X)'],
      ['front', 'MODEL front (seen from -Y, underside at bottom)'],
      ['back', 'MODEL back (seen from +Y, underside at bottom)'],
      ['left', 'MODEL left side (seen from -X, underside at bottom)'],
      ['top', 'MODEL top (seen from +Z, front edge at bottom)'],
      ['bottom', 'MODEL bottom (seen from -Z, front edge at bottom)'],
      ...(inside ? [
        ['front', 'MODEL cut through the middle, seen from the front', true],
        ['right', 'MODEL cut through the middle, seen from the right', true],
      ] : []),
    ];
    cells.forEach(([name, label, cut], i) => {
      const [x, y] = [(i % columns) * w, Math.floor(i / columns) * h];
      g.drawImage(scenery.take(name, cut), x, y);
      g.fillStyle = '#000';
      g.font = `600 ${inside ? 14 : 17}px sans-serif`;
      g.fillText(label, x + 12, y + 24, w - 24);
      g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    });
    scenery.dispose();
    if (other) for (const used of [model.solid, model.lines]) used.dispose();
    return new Promise((ok) => page.toBlob(ok, 'image/jpeg', 0.88));
  }

  // The model on show in one small picture, as text of at most `most` characters, or null.
  function thumbnail(most) {
    if (!box) return null;
    const scenery = setUp(240, 180, onShow()); // twice as large as it is shown, for sharp screens
    const picture = scenery.take('iso');
    const image = [0.8, 0.5].map((quality) => picture.toDataURL('image/jpeg', quality)).find((text) => text.length <= most);
    scenery.dispose();
    return image ?? null;
  }

  // Draws the pieces as they stand at any moment of a movement, on a canvas of its own, from where the
  // live view looks now. Takes what writeGLB() takes, and `springs` as moving() of kernel.js gives them. drawAt(t)
  // only moves the pieces and draws the springs between them at their new length, and the picture
  // has room for all of their ways from the start, so that it stays still while they move.
  function movie(parts, { joints }, moments, { width, height, springs = [] }) {
    const stands = moments.length ? moments : [still(joints)];
    const film = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    film.setSize(width, height, false);
    const set = new T.Scene();
    set.background = new T.Color('#ffffff');
    set.add(new T.HemisphereLight('#ffffff', '#8890a0', 2.4));
    const sun = new T.DirectionalLight('#ffffff', 1.6);
    set.add(sun, sun.target);
    const { material: dark, fit } = rimOf('#0b1a45');
    fit(width, height, 1);
    const cast = (skin, color) => {
      const object = new T.Group();
      object.add(new T.Mesh(skin, new T.MeshLambertMaterial({ color, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })), new T.Mesh(skin, dark));
      set.add(object);
      return object;
    };
    // The way of a group, which `object` goes along.
    const follow = (object, name) => {
      const pivot = pivotOf(joints, name);
      const way = stands.map(({ values }) => ({ at: new T.Vector3(...pointAt(joints, values, name, pivot)), turn: new T.Quaternion(...rotationAt(joints, values, name)) }));
      object.matrix.makeScale(0, 0, 0); // nowhere yet, so that the first place counts as a move
      return { object, pivot: new T.Vector3(...pivot), way };
    };

    // Puts a group `k` of the way from moment `i` to the next one, and gives whether that moved it.
    const place = ({ object, pivot, way }, i, k) => {
      const was = object.matrix.clone();
      const [from, to] = [way[i], way[i + 1] ?? way[i]];
      object.quaternion.slerpQuaternions(from.turn, to.turn, k);
      object.position.copy(pivot).negate().applyQuaternion(object.quaternion).add(from.at.clone().lerp(to.at, k));
      object.updateMatrix();
      return !object.matrix.equals(was);
    };

    // A spring hangs between the places of its two pieces as they are drawn, also in between two moments.
    const coilActor = ({ color, ...spring }) => {
      const ends = [spring.near, spring.far].map((name) => follow(new T.Object3D(), name));
      const meshNow = () => hungCoil(spring, ...ends.map(({ object }) => object.matrix.elements));
      for (const end of ends) place(end, 0, 0);
      const skin = geometry(meshNow());
      const object = cast(skin, color);
      for (const mesh of object.children) mesh.frustumCulled = false; // that goes by where its points were at first
      const redraw = () => {
        const { vertices, normals } = meshNow();
        skin.attributes.position.copyArray(vertices).needsUpdate = true;
        skin.attributes.normal.copyArray(normals).needsUpdate = true;
      };
      for (const end of ends) end.object.matrix.makeScale(0, 0, 0);
      return { object, follows: ends, redraw };
    };
    const actors = [
      ...parts.filter(({ mesh }) => mesh.triangles.length).map(({ name, color, mesh }) => {
        const object = cast(geometry(mesh), color);
        return { object, follows: [follow(object, name)] };
      }),
      ...springs.map(coilActor),
    ];
    const put = ({ follows, redraw }, i, k) => {
      const moved = follows.map((one) => place(one, i, k)).some(Boolean);
      if (moved) redraw?.();
      return moved;
    };

    const live = glide?.to ?? { pos: camera.position, target: controls.target };
    const cam = new T.OrthographicCamera();
    cam.up.copy(camera.up);
    cam.position.copy(live.pos);
    cam.lookAt(live.target);

    // The box around all the ways, as the camera sees them: x to the right, y up, z to the eye.
    const toEye = new T.Matrix4().makeRotationFromQuaternion(cam.quaternion.clone().invert());
    const room = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (const actor of actors) {
      const points = actor.object.children[0].geometry.attributes.position.array;
      const include = (i, k) => {
        if (!put(actor, i, k)) return;
        const m = toEye.clone().multiply(actor.object.matrix).elements;
        for (let axis = 0; axis < 3; axis++) {
          const [a, b, c, d] = [m[axis], m[axis + 4], m[axis + 8], m[axis + 12]];
          let [low, high] = [room[0][axis], room[1][axis]];
          for (let p = 0; p < points.length; p += 3) {
            const v = a * points[p] + b * points[p + 1] + c * points[p + 2] + d;
            if (v < low) low = v;
            if (v > high) high = v;
          }
          room[0][axis] = low;
          room[1][axis] = high;
        }
      };
      include(0, 0);
      for (let i = 1; i < stands.length; i++) {
        const steps = Math.max(1, ...actor.follows.map(({ way }) => Math.ceil(way[i - 1].turn.angleTo(way[i].turn) / TURN)));
        for (let s = 1; s <= steps; s++) include(i - 1, s / steps);
      }
    }
    const [low, high] = actors.length ? room : [[-1, -1, -1], [1, 1, 1]];
    const [wide, tall, deep] = high.map((v, k) => v - low[k]);
    const perPixel = Math.max(wide / width, tall / height, 1e-6) / 0.9;
    Object.assign(cam, { left: (-perPixel * width) / 2, right: (perPixel * width) / 2, top: (perPixel * height) / 2, bottom: (-perPixel * height) / 2, near: -deep - 1, far: deep + 1 });
    cam.position.set(...high.map((v, k) => (v + low[k]) / 2)).applyQuaternion(cam.quaternion);
    cam.updateProjectionMatrix();
    sun.target.position.copy(cam.position);
    sun.position.copy(cam.position).add(new T.Vector3(-0.35, 0.4, 1).applyQuaternion(cam.quaternion));

    return {
      canvas: film.domElement,
      drawAt(t) {
        const next = stands.findIndex((m) => m.t > t);
        const i = next < 0 ? stands.length - 1 : Math.max(0, next - 1);
        const k = next > 0 ? (t - stands[i].t) / (stands[next].t - stands[i].t) : 0;
        for (const actor of actors) put(actor, i, k);
        film.render(set, cam);
      },
      dispose() {
        for (const { object: { children: [skin] } } of actors) {
          skin.geometry.dispose();
          skin.material.dispose();
        }
        dark.dispose();
        film.dispose();
        film.forceContextLoss(); // a browser keeps only a few, and drops the oldest: the live view
      },
    };
  }

  return {
    show, pose, flash, look, lookAtMoves, turn, turnBy, zoomBy, closeUp, fit, sheet, thumbnail, movie, setInside, setApart, putBack,
    get apart() {
      return apart;
    },
    // The box around these groups in their places, with the joints at `values`, by id. Null when none of them is on show.
    boxOf: (names, values) => boxAfter(groups, joints, stood, { ...stood, ...values }, names),
    // The groups that were lifted out of their places.
    get out() {
      return [...out.keys()];
    },
    // How many pieces there are to take apart.
    get pieces() {
      return groups.length;
    },
    get inside() {
      return inside;
    },
    // The shade a group is drawn in, or undefined when it has not been on show.
    shade: (group) => SHADES[shadeOf.get(group)],
    // The named view on screen or being turned to, or the nearest one after a turn by hand.
    get view() {
      const { pos, target } = heading();
      return nearestView(pos.clone().sub(target).toArray());
    },
    letGo() {
      heldUntil = 0;
    },
    get held() {
      return held();
    },
    get dragging() {
      return dragging || Boolean(pull);
    },
    get pulling() {
      return Boolean(pull);
    },
    setUnits(u) {
      units = u;
      draw();
    },
    redraw: draw,
    listen: rule.listen,
  };
}
