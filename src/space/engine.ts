import * as T from 'three';
import { chamberstick, shells } from './fittings';
import { optics } from './optics';
import { openBook, height } from './book';
import { register, type Desk, type DeskState } from './connect';
import { printSpread } from './print';
import {
  batch,
  box,
  group,
  paint,
  palette,
  pencil,
  radians,
  release,
  shade,
  stack,
  table,
  type Animator,
} from './studio';
import { interior } from './interior';
import { lamp, tea } from './objects';
import { coast } from './coast';

const mix = T.MathUtils.lerp;
const clamp = T.MathUtils.clamp;
const normal = new T.Vector3(),
  up = new T.Vector3(),
  aim = new T.Vector3(),
  eye = new T.Vector3();
const skyColors = { beach: 0xbbe7fd, winter: 0x162e49, library: 0x92816d };

export function createDesk(canvas: HTMLCanvasElement, initial: DeskState, switchLamp: () => void): Desk {
  const space = canvas.closest<HTMLElement>('.book-space')!;
  const plane = space.querySelector<HTMLElement>('.reading-plane')!;
  const app = space.closest<HTMLElement>('.application')!;
  const reader = space.querySelector<HTMLElement>('.reader-view')!;
  const gl = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power' });
  gl.outputColorSpace = T.SRGBColorSpace;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene();
  const lens = optics(gl);
  const env = paint(512, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#6e6e71');
    g.addColorStop(0.32, '#f7dfbf');
    g.addColorStop(0.62, '#4a3426');
    g.addColorStop(1, '#312219');
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 6; i++) {
      c.fillStyle = i % 2 ? '#fff7dd' : '#36261d';
      c.fillRect(36 + i * 65, 43, 34, 99);
    }
  });
  env.mapping = T.EquirectangularReflectionMapping;
  scene.environment = env;
  scene.environmentIntensity = 0.31;
  const camera = new T.PerspectiveCamera(50, 1, 0.08, 240);
  const book = openBook(scene, space.dataset.bookTitle || '简页');
  let props = initial;
  let propsRoot: T.Group;
  let interactive: T.Group | undefined;
  let ambient: T.HemisphereLight;
  let sun: T.DirectionalLight;
  let bounce: T.PointLight;
  let contact: T.Mesh;
  let support: T.Group;
  let animations: Animator[] = [];
  let last = 0,
    raf = 0,
    elapsed = 0,
    disposed = false,
    dirty = true,
    layoutDirty = true;
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const moving = () => props.motion && !media.matches;
  const visible = () => !document.hidden && props.active && !disposed && !gl.getContext().isContextLost();
  let deskHeight = 4.39,
    targetHeight = 4.39,
    offset = 0.23,
    targetOffset = 0.23,
    span = 5;
  let rest = 0,
    zoom = Number(props.near),
    over = Number(props.overhead),
    targetRest = false,
    shift = 0,
    goalShift = 0,
    heat = Number(props.lit);
  let yaw = 0,
    pitch = 0,
    yawTo = 0,
    pitchTo = 0,
    distance = 0,
    distanceTo = 0;
  let before: HTMLCanvasElement | undefined,
    pending = 0,
    turning = false,
    epoch = 0;
  let grip: { id: number; button: HTMLButtonElement; start: number; sign: number; amount: number } | undefined;
  let paperAt = 0,
    releaseFrom = 0,
    rebound = 0,
    ignoreClick = false;
  const cancelPreview = () => {
    grip = undefined;
    paperAt = releaseFrom = rebound = 0;
  };
  let first = true,
    light = initial.light / 100;
  // Start the clock after shader compilation. Input always takes precedence.
  let arriving = moving(),
    firstFrame = 0,
    changeTime = -Infinity;
  const interrupt = () => {
    if (!arriving) return;
    arriving = false;
    book.pose(0);
    book.finish();
    space.removeAttribute('data-flight');
    wake();
  };
  const wake = () => {
    dirty = true;
    if (!raf && visible()) raf = requestAnimationFrame(render);
  };
  const setup = () => {
    if (propsRoot) release(propsRoot);
    const room = props.room,
      winter = room === 'winter',
      beach = room === 'beach';
    const root = (propsRoot = group(scene));
    const m = palette(room, wake);
    scene.background = new T.Color(skyColors[room]);
    scene.fog = new T.FogExp2(
      beach ? 0xb2dbea : winter ? 0x274268 : 0xb3c6c1,
      beach ? 0.004 : winter ? 0.017 : 0.015,
    );
    ambient = new T.HemisphereLight(
      beach ? 0xf2fbff : winter ? 0xffecd7 : 0xfff4dd,
      beach ? 0xcdbda2 : winter ? 0xc99475 : 0xb58b69,
      1.45,
    );
    sun = new T.DirectionalLight(beach ? 0xfff2cd : winter ? 0xffdeaf : 0xfff0da, 2.1);
    sun.position.set(-4.8, 9, 4.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -5.6, right: 5.6, bottom: -4.8, top: 4.8, near: 0.15, far: 25 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.00024;
    sun.shadow.normalBias = 0.006;
    sun.shadow.radius = 5;
    sun.shadow.intensity = 0.74;
    bounce = new T.PointLight(winter ? 0xffb859 : 0xffd789, 0, 8, 2);
    bounce.position.set(winter ? -3.02 : 3.02, 2.83, 2.36);
    root.add(ambient, sun, sun.target, bounce);
    sun.shadow.autoUpdate = beach;
    sun.shadow.needsUpdate = true;
    animations = [];
    interactive = undefined;
    table(root, m, room);
    if (beach) {
      coast(root, m, animations, wake);
      shells(root, wake);
      animations.push(tea(root, m, -3.2, 0.23, true));
      pencil(root, m, 3.11, 1.12);
    } else {
      interior(root, m, winter, animations, wake);
      const lampModel = lamp(root, m, !winter);
      if (winter) interactive = lampModel.base;
      else {
        lampModel.base.position.set(-4.31, 0, -2.41);
        lampModel.base.scale.setScalar(0.78);
        interactive = chamberstick(root, animations, wake);
      }
      animations.push(lampModel.animate);
      if (winter) animations.push(tea(root, m, 3.255, 0.14));
      else stack(root, m, -3.62, -0.065);
      pencil(root, m, winter ? 3.12 : -3.25, 1.19);
    }
    support = group(root);
    for (const s of [-1, 1]) {
      box(support, m.timber, 0.69 * s, 0.053, -0.24, 0.13, 0.105, 2.09);
    }
    batch(support);
    shade(root, 0, 0.55, 7.36, 4.4, 0.79);
    const shadow = paint(512, 384, (c) => {
      c.fillStyle = 'black';
      c.filter = 'blur(12px)';
      c.shadowColor = 'black';
      c.shadowBlur = 26;
      c.fillRect(51, 55, 410, 275);
    });
    contact = new T.Mesh(
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({
        color: 0x110904,
        map: shadow,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      }),
    );
    contact.rotation.x = -Math.PI / 2;
    root.add(contact);
    layoutDirty = true;
    wake();
  };
  const resize = () => {
    layoutDirty = true;
    wake();
  };
  const readLayout = () => {
    const w = space.clientWidth,
      h = space.clientHeight;
    if (!w || !h || !plane.offsetHeight) return;
    const page = plane.getBoundingClientRect();
    const view = space.getBoundingClientRect();
    deskHeight = first ? (h * height) / page.height : deskHeight;
    targetHeight = (h * height) / page.height;
    targetOffset = (height * (page.top - view.top + page.height * 0.5 - h * 0.5)) / page.height;
    goalShift = (height * (page.left - view.left + page.width * 0.5 - w * 0.5)) / page.height;
    if (first) {
      offset = targetOffset;
      shift = goalShift;
    }
    span = (height * page.width) / page.height;
    const color = getComputedStyle(app).getPropertyValue('--paper').trim() || '#fffaef';
    book.setup(
      span,
      plane.dataset.pair === 'true',
      color,
      app.dataset.marked === 'true',
      props.room === 'winter' ? 0x6c361b : props.room === 'beach' ? 0x1a425b : 0x214134,
    );
    camera.aspect = w / h;
    const ratio = Math.min(Math.max(devicePixelRatio, 1.25), Math.sqrt(8847360 / (w * h)));
    if (gl.getPixelRatio() !== ratio) gl.setPixelRatio(ratio);
    if (Math.abs(canvas.width - w * ratio) > 1 || Math.abs(canvas.height - h * ratio) > 1) gl.setSize(w, h, false);
    layoutDirty = false;
  };

  const approach = (v: number, end: number, k: number) => (Math.abs(v - end) < 0.0007 ? end : mix(v, end, k));
  function render(ms: number) {
    raf = 0;
    if (!visible()) return;
    const leap = ms - last;
    const dynamic = moving();
    if (arriving && !dynamic) interrupt();
    const pair = plane.dataset.pair === 'true';
    const progress = arriving ? (firstFrame ? clamp((ms - firstFrame) / (pair ? 1840 : 880), 0, 1) : 0) : 1;
    if (progress >= 1) arriving = false;
    const closed = pair ? 1 - T.MathUtils.smootherstep(progress, 0.115, 0.75) : 0;
    const landing = 1 - T.MathUtils.smootherstep(progress, pair ? 0.22 : 0, 1);
    const touring =
      arriving ||
      rest !== Number(targetRest) ||
      zoom !== Number(props.near) ||
      yaw !== yawTo ||
      pitch !== pitchTo ||
      distance !== distanceTo ||
      deskHeight !== targetHeight ||
      offset !== targetOffset ||
      over !== Number(props.overhead) ||
      shift !== goalShift ||
      heat !== Number(props.lit);
    if (
      !dirty &&
      !touring &&
      !turning &&
      !pending &&
      !paperAt &&
      Math.abs(light - props.light / 100) < 0.001 &&
      leap < 1000 / (targetRest ? 36 : 24) - 1
    ) {
      if (dynamic) raf = requestAnimationFrame(render);
      return;
    }
    const dt = Math.min(0.065, leap * 0.001);
    if (dynamic) elapsed += dt;
    last = ms;
    if (layoutDirty) readLayout();
    dirty = false;
    const easeIn = 0.16 + 0.84 * T.MathUtils.smootherstep(ms - changeTime, 0, 165);
    const k = dynamic && !first ? 1 - Math.exp(-dt * 9.2 * easeIn) : 1;
    shift = approach(shift, goalShift, k);
    over = approach(over, Number(props.overhead), k);
    heat = approach(heat, Number(props.lit), k);
    rest = approach(rest, Number(targetRest), k);
    zoom = approach(zoom, Number(props.near), k);
    deskHeight = approach(deskHeight, targetHeight, k);
    offset = approach(offset, targetOffset, k);
    yaw = approach(yaw, yawTo, k);
    pitch = approach(pitch, pitchTo, k);
    distance = approach(distance, distanceTo, k);
    light = approach(light, props.light / 100, k);
    const winter = props.room === 'winter',
      beach = props.room === 'beach';
    const readingAngle = mix(mix(mix(beach ? 26 : winter ? 27.9 : 29.5, 74, over), 76, zoom), 85, rest);
    const theta = mix(readingAngle, 79, landing) * radians;
    book.pose(closed);
    support.position.y = -0.18 * closed;
    const fov = mix(mix(mix(mix(beach ? 55 : 48, 36, over), 41, zoom), 59, rest), 49, landing);
    const radius = (0.5 * deskHeight) / Math.tan(fov * radians * 0.5);
    const sn = Math.sin(theta),
      cs = Math.cos(theta);
    normal.set(0, sn, cs);
    up.set(0, cs, -sn);
    book.root.rotation.x = -theta;
    book.root.position.set(0, 0.205 + height * 0.5 * cs, 0.32);
    contact.scale.set((span * (1 - closed * 0.5) + 0.25) * 1.35, (height * sn + 0.24) * 1.64, 1);
    contact.position.set((winter ? 0.105 : -0.105) + closed * span * 0.25, 0.014, 0.41);
    aim.copy(book.root.position).addScaledVector(up, offset);
    aim.x -= shift;
    eye.copy(aim).addScaledVector(normal, radius);
    const bob = dynamic ? Math.sin(elapsed * 0.59) * 0.022 * rest : 0;
    eye.lerp(new T.Vector3(-Math.sin(yaw) * 2.46, 3.52 + pitch * 1.38 + bob, 3.73 + distance), rest);
    aim.lerp(new T.Vector3(Math.sin(yaw) * 5.53, beach ? 2.36 + pitch * 6 : 2.82 + pitch * 6, -6.26), rest);
    // Start just above the cloth, move across the opening hinge and lift
    // with the stand. At rest the optical axis is normal to the text plane.
    if (arriving) {
      const sweep = T.MathUtils.smootherstep(progress, 0, 0.86);
      const lift = Math.sin(Math.PI * progress);
      const direction = winter ? -1 : 1;
      const full = pair ? 1 : 0.46;
      const focus = closed * span * 0.208;
      aim.lerp(new T.Vector3(focus, 0.59 + 0.41 * lift, 0.34), landing * full);
      eye.lerp(
        new T.Vector3(focus + direction * (-1.62 + 1.88 * sweep), 3.58 + 1.16 * lift, 4.04 + 0.5 * lift),
        landing * full,
      );
    }
    camera.position.copy(eye);
    camera.lookAt(aim);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    const t = elapsed;
    const breeze = dynamic ? Math.sin(t * 0.48) * 0.077 + 0.019 * Math.sin(t * 1.74) : 0;
    sun.position.set((beach ? -5.87 : winter ? -4.9 : 4.5) + breeze + (light - 0.6) * 4.2, 8, beach ? 3.62 : 5.65);
    ambient.intensity = (beach ? 1.55 : winter ? 0.89 : 1.13) * (0.59 + 0.56 * light);
    sun.intensity = (beach ? 1.58 : winter ? 1.07 : 1.24) * (0.32 + 0.8 * light);
    if (!beach) {
      // The reading lamp sits on a sliding arm, keeping the shade in view
      // when the book is lowered to the writing desk.
      if (interactive && winter) {
        const reach = over * (1 - rest);
        interactive.position.z = mix(-1.28, -0.435, reach);
        interactive.position.x = (winter ? -1 : 1) * mix(winter ? 3.7 : 3.81, 2.905, reach);
        interactive.scale.setScalar(mix(winter ? 0.96 : 0.88, 0.59, reach));
      }
      if (interactive && !winter) {
        const reach = over * (1 - rest);
        interactive.position.x = mix(Math.min(3.24, span / 2 + 0.99), 2.963, reach);
        interactive.position.z = mix(0.33, -0.526, reach);
      }
      ambient.color.setHex(0xb8ccff).lerp(new T.Color(winter ? 0xffe6b9 : 0xfff4dd), heat);
      sun.color.setHex(0xcbdeff).lerp(new T.Color(winter ? 0xffd2a5 : 0xffeed3), heat);
      sun.intensity *= 0.54 + 0.31 * heat;
      ambient.intensity *= 1 - (winter ? 0.28 : 0.63) * over;
      sun.intensity *= 1 - (winter ? 0.04 : 0.48) * over;
      bounce.intensity =
        heat *
        (winter ? 5.36 : (3.65 + over * 1.18) * (1 + 0.021 * Math.sin(t * 4.2) + 0.015 * Math.sin(t * 10.75))) *
        (0.2 + 0.83 * light);
      const reach = over * (1 - rest);
      bounce.position.set(
        (winter ? -1 : 1) * mix(3.02, 2.64, reach),
        mix(2.83, 2.36, reach),
        mix(2.36, 0.65, reach),
      );
    }
    if (touring || first) document.dispatchEvent(new CustomEvent('jianye-view', { detail: { yaw, rest } }));
    animations.forEach((f) => f(t, light, props.lit));
    const offPage =
      arriving ||
      rest > 0 ||
      Math.abs(zoom - Number(props.near)) > 0.0001 ||
      deskHeight !== targetHeight ||
      offset !== targetOffset ||
      over !== Number(props.overhead) ||
      shift !== goalShift;
    if (pending && before && !offPage) {
      book.start(pending, before, plane, ms, releaseFrom);
      releaseFrom = 0;
      before = undefined;
      pending = 0;
      turning = true;
    }
    if (paperAt) {
      if (rebound) {
        const fraction = clamp((ms - rebound) / 220, 0, 1);
        book.scrub(paperAt * (1 - fraction) ** 2);
        if (fraction === 1) {
          paperAt = rebound = 0;
          before = undefined;
          book.finish();
        }
      } else book.scrub(paperAt);
    }
    if (turning) turning = book.update(ms);
    if (!turning && !paperAt) {
      if (offPage) book.print(plane);
      else book.finish();
    }
    if (
      touring ||
      turning ||
      paperAt ||
      Math.abs(light - props.light / 100) > 0.001 ||
      first ||
      offPage ||
      !dynamic
    )
      sun.shadow.needsUpdate = true;
    lens.draw(scene, camera, arriving ? eye.distanceTo(aim) : radius, rest, winter);
    if (arriving && !firstFrame) firstFrame = performance.now();
    if (first) {
      space.dataset.space = 'ready';
      first = false;
    }
    const hidden = turning || offPage || !!paperAt;
    if (hidden !== space.hasAttribute('data-flight')) space.toggleAttribute('data-flight', hidden);
    if (dynamic || touring || turning || pending || paperAt || Math.abs(light - props.light / 100) > 0.001)
      raf = requestAnimationFrame(render);
  }

  const stopTurn = () => {
    interrupt();
    before = undefined;
    pending = 0;
    turning = false;
    cancelPreview();
    book.finish();
    space.removeAttribute('data-flight');
    wake();
  };
  const checkRest = () => {
    const next = !!space.querySelector('.room-rest[open]');
    if (next === targetRest) return;
    changeTime = performance.now();
    targetRest = next;
    if (!targetRest) {
      yawTo = pitchTo = distanceTo = 0;
    }
    stopTurn();
  };
  const changes = new MutationObserver(checkRest);
  changes.observe(space, { subtree: true, attributeFilter: ['open'] });
  const styleChanges = new MutationObserver(resize);
  styleChanges.observe(app, {
    attributeFilter: ['data-paper', 'data-columns', 'data-marked', 'data-near', 'data-overhead'],
  });
  styleChanges.observe(plane, { attributeFilter: ['data-pair'] });
  const dimensions = new ResizeObserver(resize);
  dimensions.observe(plane);
  dimensions.observe(space);
  const ray = new T.Raycaster();
  function isLamp(e: MouseEvent) {
    if (
      !interactive ||
      targetRest ||
      !visible() ||
      !(e.target instanceof Element) ||
      !e.target.matches('.reader-view,.turn-page,.turn-page svg')
    )
      return false;
    const rect = space.getBoundingClientRect();
    ray.setFromCamera(
      new T.Vector2(((e.clientX - rect.x) * 2) / rect.width - 1, 1 - ((e.clientY - rect.y) * 2) / rect.height),
      camera,
    );
    return ray
      .intersectObjects(
        propsRoot.children.filter((o) => o === interactive || o.name === 'lamp'),
        true,
      )
      .some(
        (v) => !(v.object instanceof T.Sprite) && !(v.object instanceof T.Mesh && v.object.material.transparent),
      );
  }
  let drag: { x: number; y: number; a: number; b: number } | undefined;
  let dragged = false;
  function down(e: PointerEvent) {
    const button = (e.target as Element).closest<HTMLButtonElement>('.turn-page:not(:disabled)');
    ignoreClick = false;
    if (
      button &&
      e.isPrimary &&
      e.button === 0 &&
      moving() &&
      !isLamp(e) &&
      !targetRest &&
      !first &&
      !space.hasAttribute('data-flight')
    ) {
      grip = {
        id: e.pointerId,
        button,
        start: e.clientX,
        sign: button.classList.contains('turn-next') ? 1 : -1,
        amount: 0,
      };
      button.setPointerCapture(e.pointerId);
      return;
    }
    if (!targetRest || !(e.target as Element).matches('.room-rest')) return;
    drag = { x: e.clientX, y: e.clientY, a: yawTo, b: pitchTo };
    dragged = false;
    (e.target as Element).setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (grip?.id === e.pointerId) {
      const delta = (grip.start - e.clientX) * grip.sign;
      if (delta < 4 && !before) return;
      if (!before) {
        before = printSpread(plane);
        book.start(grip.sign, before, plane, performance.now(), 0, true);
      }
      grip.amount = clamp(delta / (plane.clientWidth * 0.74), 0, 0.46);
      paperAt = Math.max(0.0001, grip.amount);
      wake();
      return;
    }
    if (drag && targetRest) {
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) > 3) dragged = true;
      yawTo = clamp(drag.a - (dx / space.clientWidth) * 1.64, -0.78, 0.78);
      pitchTo = clamp(drag.b + dy / space.clientHeight, -0.39, 0.49);
      wake();
    } else if (!targetRest && e.target instanceof Element) reader.classList.toggle('over-lamp', isLamp(e));
  }
  function endDrag(e: PointerEvent) {
    drag = undefined;
    if (grip?.id !== e.pointerId) return;
    const { amount, button } = grip;
    grip = undefined;
    if (!paperAt) return;
    ignoreClick = true;
    if (e.type === 'pointerup' && amount > 0.115) {
      releaseFrom = amount;
      paperAt = 0;
      button.click();
    } else rebound = performance.now();
    wake();
  }
  function click(e: MouseEvent) {
    if (ignoreClick && e.detail > 0 && (e.target as Element).closest('.turn-page')) {
      ignoreClick = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (dragged && targetRest && (e.target as Element).matches('.room-rest')) {
      e.stopPropagation();
      dragged = false;
      return;
    }
    if (isLamp(e)) {
      e.preventDefault();
      e.stopPropagation();
      switchLamp();
    }
  }
  function wheel(e: WheelEvent) {
    if (!targetRest || e.ctrlKey) return;
    e.preventDefault();
    distanceTo = clamp(distanceTo + 0.005 * e.deltaY, -1.09, 1.16);
    wake();
  }
  function visibility() {
    if (!visible()) cancelAnimationFrame(raf);
    raf = 0;
    wake();
  }
  function lost(event: Event) {
    event.preventDefault();
    cancelAnimationFrame(raf);
    raf = 0;
    delete space.dataset.space;
    delete space.dataset.flight;
  }
  function restore() {
    first = true;
    resize();
  }
  const listeners = new AbortController();
  const signal = listeners.signal;
  document.addEventListener('visibilitychange', visibility, { signal });
  canvas.addEventListener('webglcontextlost', lost, { signal });
  canvas.addEventListener('webglcontextrestored', restore, { signal });
  media.addEventListener('change', wake, { signal });
  document.addEventListener('keydown', interrupt, { signal, capture: true });
  document.addEventListener('pointerdown', interrupt, { signal, capture: true });
  document.addEventListener('wheel', interrupt, { signal, capture: true, passive: true });
  space.addEventListener('pointerdown', down, { signal, capture: true });
  space.addEventListener('pointermove', move, { signal, capture: true });
  space.addEventListener('pointerup', endDrag, { signal, capture: true });
  space.addEventListener('pointercancel', endDrag, { signal, capture: true });
  space.addEventListener('click', click, { signal, capture: true });
  space.addEventListener('wheel', wheel, { signal, passive: false });
  setup();
  const desk: Desk = {
    update(next) {
      const prev = props;
      props = next;
      if (next.room !== prev.room) {
        stopTurn();
        setup();
      }
      if (next.near !== prev.near || next.overhead !== prev.overhead) changeTime = performance.now();
      if (
        next.near !== prev.near ||
        next.overhead !== prev.overhead ||
        next.active !== prev.active ||
        next.motion !== prev.motion
      )
        stopTurn();
      if (!next.active) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      resize();
    },
    beforeTurn() {
      interrupt();
      if (!moving() || targetRest || !visible() || first || releaseFrom) return;
      if (grip || rebound) stopTurn();
      before = printSpread(plane);
    },
    turn(direction) {
      if (!before || !visible() || first || targetRest || !moving()) return null;
      const id = ++epoch;
      pending = Math.sign(direction);
      wake();
      return {
        cancel: () => {
          if (epoch === id && (turning || pending)) stopTurn();
        },
      };
    },
    dispose() {
      disposed = true;
      listeners.abort();
      unregister();
      dimensions.disconnect();
      styleChanges.disconnect();
      changes.disconnect();
      cancelAnimationFrame(raf);
      book.dispose();
      release(scene);
      lens.dispose();
      env.dispose();
      gl.dispose();
      delete space.dataset.space;
      delete space.dataset.flight;
    },
  };
  const unregister = register(plane, desk);
  return desk;
}
