import * as T from 'three';
import valley from '../../assets/scenes/valley.webp';
import campus from '../../assets/scenes/grove.webp';
import tree from '../../assets/scenes/fir.webp';
import {
  image,
  spine,
  batch,
  box,
  group,
  matte,
  mesh,
  paint,
  radial,
  rod,
  seeded,
  solid,
  sphere,
  type Animator,
  type Palette,
} from './studio';

function shelves(root: T.Group, m: Palette, x: number, z: number, angle: number, rand: () => number) {
  const cabinet = group(root, x, 0, z);
  cabinet.rotation.y = angle;
  const colors = [0x723623, 0x56311c, 0x2d473d, 0x313f50, 0x673131, 0x855c32, 0x383134, 0x724b28].map((c) =>
    matte(c),
  );
  box(cabinet, m.ink, 0, 2.4, -0.37, 5, 11, 0.26);
  for (const s of [-1, 1]) {
    box(cabinet, m.timber, 2.42 * s, 2.38, 0, 0.2, 11, 0.94);
    box(cabinet, m.lacquer, 2.41 * s, 2.38, 0.5, 0.27, 11, 0.12);
    box(cabinet, m.brass, 2.41 * s, 2.38, 0.566, 0.037, 11, 0.046);
  }
  for (let j = -2; j < 6; j++) {
    const y = j * 1.32;
    box(cabinet, m.timber, 0, y, 0, 4.83, 0.14, 0.91);
    box(cabinet, m.lacquer, 0, y, 0.457, 4.85, 0.075, 0.056);
    let a = -2.304;
    while (a < 2.126) {
      const w = 0.12 + rand() * 0.16,
        h = 0.76 + rand() * 0.385,
        f = 0.23 + rand() * 0.165;
      const cover = colors[Math.floor(rand() * colors.length)];
      const b = group(cabinet, a + w / 2, y + 0.078, f);
      box(b, cover, 0, h / 2, -0.196, w, h, 0.395);
      spine(b, m, 0, h / 2, 0.004, w, h, Math.floor(rand() * 6));
      b.rotation.z = (rand() - 0.5) * 0.026;
      a += w + 0.021;
    }
  }
  for (const [y, w] of [
    [7.77, 0.18],
    [7.91, 0.14],
    [8.03, 0.25],
  ])
    box(cabinet, m.lacquer, 0, y, 0.28, 5.1, w, 1.06);
  batch(cabinet, false);
}

function forest(root: T.Group, rand: () => number, refresh: () => void) {
  const needles = image(tree, refresh);
  const shades = [0x769ce7, 0x85b1fc, 0x9abeff, 0x5f88c7].map((c) =>
    solid(c, { map: needles, transparent: false, side: T.DoubleSide, alphaTest: 0.35, alphaToCoverage: true }),
  );
  const grove = group(root);
  const roots: T.Vector3[] = [];
  for (let layer = 0; layer < 4; layer++) {
    for (let j = 0; j < 18; j++) {
      const x = (j - 8.5) * 4 + (rand() - 0.5) * 3.1;
      const z = -14 - 10 * layer - rand() * 6;
      if (x > -0.65 && x < 6.35 && z > -32) continue;
      const h = 6 + rand() * 10;
      roots.push(new T.Vector3(x, h, z));
      const g = mesh(
        grove,
        new T.PlaneGeometry(h * (0.48 + rand() * 0.31), h),
        shades[Math.floor(rand() * shades.length)],
        x,
        h / 2 - 4.45,
        z,
      );
      g.rotation.y = (rand() - 0.5) * 0.69;
      g.rotation.z = (rand() - 0.5) * 0.17;
      if (rand() > 0.5) g.scale.x = -1;
    }
  }
  batch(grove, false);
  return roots;
}

function snowfield(root: T.Group, trees: T.Vector3[]) {
  // Model a gently rippled snow pack. Bake the long-range contact shadows
  // into the snow so the moving desk shadow map stays sharp at the page.
  const surface = new T.PlaneGeometry(99, 54, 232, 146).rotateX(-Math.PI / 2);
  const p = surface.attributes.position,
    colors: number[] = [];
  const cool = new T.Color(0x4868ab),
    shadow = new T.Color(0x132857),
    glow = new T.Color(0xf8b87c);
  const col = new T.Color(),
    rng = seeded(584);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i) - 29;
    const u = x - 2.8,
      v = z + 28;
    let occlusion = 0.92 * Math.exp(-0.062 * u * u - 0.099 * v * v);
    for (const tree of trees) {
      const r = tree.y * 0.33;
      const d = ((x - tree.x) ** 2 + (z - tree.z - 0.9) ** 2) / (r * r);
      if (d < 5) occlusion += 0.97 * Math.exp(-d);
    }
    const crests =
      0.147 * Math.sin(0.88 * x + 0.6 * z) +
      0.13 * Math.sin(1.47 * z - 0.32 * x) +
      0.04 * Math.cos(1.82 * x + 2 * z);
    const factor = T.MathUtils.smoothstep(Math.hypot(u, v), 3, 7);
    p.setXYZ(i, x, -2.335 + factor * crests, z);
    const path = Math.exp(-0.62 * (x - 1 - 0.88 * Math.sin(z * 0.48)) ** 2 - 0.011 * (z + 21) ** 2);
    col
      .copy(cool)
      .lerp(shadow, Math.min(0.9, occlusion))
      .multiplyScalar(1.03 + crests * 0.6 + rng() * 0.08 + path * 0.29);
    col.lerp(glow, 0.68 * Math.exp(-0.15 * (x - 1.3) ** 2 - 0.27 * (z + 24.5) ** 2));
    colors.push(col.r, col.g, col.b);
  }
  surface.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  mesh(root, surface, solid(0xffffff, { vertexColors: true }), 0, 0, 0, false);
}
function cottage(root: T.Group, m: Palette, animations: Animator[]) {
  const cottage = group(root, 2.8, -2.35, -28);
  cottage.scale.setScalar(0.785);
  cottage.rotation.y = -0.39;
  const wall = matte(0x442c24),
    snow = matte(0xc4daff);
  const window = solid(0xffcf70);
  box(cottage, wall, 0, 1.6, 0, 5.5, 3.4, 5);
  const trim = matte(0x231617);
  for (let j = 0; j < 14; j++) {
    const y = 0.03 + j * 0.241;
    box(cottage, trim, 0, y, 2.51, 5.56, 0.038, 0.04);
    box(cottage, trim, 2.76, y, 0, 0.04, 0.038, 5.11);
  }
  box(cottage, m.timber, 0, 1.17, 2.556, 0.84, 2.34, 0.1);
  box(cottage, window, 0, 1.77, 2.619, 0.46, 0.57, 0.06);
  for (const s of [-1, 1]) box(cottage, trim, 0.474 * s, 1.267, 2.635, 0.094, 2.59, 0.14);
  box(cottage, snow, 0, 2.54, 2.89, 1.43, 0.15, 1.03).rotation.x = 0.23;
  for (let j = 0; j < 3; j++) box(cottage, snow, 0, 0.1 + j * 0.16, 3.3 - j * 0.22, 1.34, 0.18, 0.55);
  for (const s of [-1, 1]) {
    const roof = box(cottage, snow, s * 1.55, 4.08, 0, 3.94, 0.48, 5.98);
    roof.rotation.z = -s * 0.53;
    box(cottage, trim, s * 1.48, 3.846, 0, 3.53, 0.19, 5.67).rotation.z = -s * 0.53;
    box(cottage, trim, 1.39 * s, 1.71, 2.538, 1.48, 1.61, 0.068);
    box(cottage, snow, 1.39 * s, 1.05, 2.648, 1.426, 0.106, 0.22);
    box(cottage, window, 1.39 * s, 1.71, 2.586, 1.16, 1.32, 0.067);
    box(cottage, m.ink, 1.39 * s, 1.71, 2.65, 0.09, 1.34, 0.068);
    box(cottage, m.ink, 1.39 * s, 1.71, 2.65, 1.2, 0.09, 0.07);
  }
  box(cottage, wall, -1.44, 4.53, -0.6, 0.66, 3.4, 0.68);
  box(cottage, wall, 0, 3.46, 0, 2.07, 1.71, 5);
  batch(cottage, false);
  const soft = radial();
  for (const x of [1.39, -1.39]) {
    const halo = new T.Sprite(
      new T.SpriteMaterial({
        map: soft,
        opacity: 0.27,
        transparent: true,
        depthWrite: false,
        color: 0xff9a40,
        blending: T.AdditiveBlending,
      }),
    );
    halo.position.set(x, 1.65, 2.95);
    halo.scale.set(4.4, 4.7, 1);
    cottage.add(halo);
  }
  const smoke = Array.from({ length: 12 }, () => {
    const wisp = new T.Sprite(
      new T.SpriteMaterial({ map: soft, color: 0xacc7ea, transparent: true, depthWrite: false }),
    );
    cottage.add(wisp);
    return wisp;
  });
  animations.push((t) =>
    smoke.forEach((w, i) => {
      const f = (t * 0.137 + i / smoke.length) % 1;
      w.scale.setScalar(0.62 + f * 2.3);
      w.position.set(-1.44 + 1.97 * f * f + 0.21 * f * Math.sin(t + 9 * f), 6.25 + 4 * f, -0.56);
      w.material.opacity = 0.17 * (1 - f) * T.MathUtils.smoothstep(f, 0, 0.16);
    }),
  );
  const light = new T.PointLight(0xff9a35, 14, 8);
  light.position.set(2.8, -0.85, -24.83);
  root.add(light);
}

function weather(root: T.Group, snow: boolean, rand: () => number): Animator {
  const count = snow ? 3300 : 1560;
  const geom = new T.BufferGeometry(),
    xyz = new Float32Array(count * (snow ? 3 : 6));
  const buf = new T.BufferAttribute(xyz, 3).setUsage(T.DynamicDrawUsage);
  geom.setAttribute('position', buf);
  const cloud = snow
    ? new T.Points(
        geom,
        new T.PointsMaterial({
          size: 0.146,
          color: 0xecf6ff,
          transparent: true,
          opacity: 0.92,
          map: radial(),
          depthWrite: false,
        }),
      )
    : new T.LineSegments(
        geom,
        new T.LineBasicMaterial({ color: 0xe3eff2, transparent: true, opacity: 0.39, depthWrite: false }),
      );
  cloud.frustumCulled = false;
  root.add(cloud);
  const seeds = Array.from({ length: count }, () => ({
    x: rand() * 27 - 13.5,
    y: rand() * 15,
    z: -4.37 - rand() * 17,
    s: rand() + 0.64,
  }));
  return (t) => {
    for (let i = 0; i < count; i++) {
      const q = seeds[i],
        v = t * q.s,
        idx = snow ? i : i * 2;
      const x =
        q.x + (snow ? Math.sin(0.62 * v + i) * 0.49 - 0.37 * Math.cos(t * 0.43 + q.y) : 0.67 * Math.sin(v + i));
      const y = 10 - ((q.y + v * (snow ? 0.97 : 10)) % 15);
      buf.setXYZ(idx, x, y, q.z);
      if (!snow) buf.setXYZ(idx + 1, x + 0.048, y + 0.39 * q.s, q.z);
    }
    buf.needsUpdate = true;
  };
}

function droplets(root: T.Group, rand: () => number): Animator {
  const map = paint(768, 512, () => {});
  const c = map.image.getContext('2d') as CanvasRenderingContext2D;
  const glass = mesh(
    root,
    new T.PlaneGeometry(9.8, 6.5),
    solid(0xffffff, { transparent: true, map, depthWrite: false, opacity: 0.69 }),
    0,
    3.5,
    -3.81,
    false,
  );
  glass.renderOrder = 4;
  const drops = Array.from({ length: 470 }, (_, i) => ({
    x: rand() * 768,
    y: rand() * 512,
    s: rand() * 1.52 + 0.57,
    drip: i < 39 ? 15 + rand() * 60 : 0,
  }));
  let last = -1;
  return (t) => {
    if (t - last < 0.066) return;
    last = t;
    c.clearRect(0, 0, 768, 512);
    for (const d of drops) {
      const y = (d.y + (t + 0.1 * Math.sin(t * 6 + d.x)) * d.drip) % 512;
      const x = d.x + Math.sin(y * 0.052) * d.s;
      const tail = d.drip * 0.58;
      if (tail > 0) {
        const grad = c.createLinearGradient(0, y - tail, 0, y);
        grad.addColorStop(0, 'rgba(214,235,246,0)');
        grad.addColorStop(1, 'rgba(241,248,255,.37)');
        c.fillStyle = grad;
        c.fillRect(x - d.s * 0.52, y - tail, d.s, tail);
      }
      c.fillStyle = 'rgba(12,42,55,.31)';
      c.beginPath();
      c.ellipse(x, y, d.s, d.s * 1.43, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(240,252,255,.84)';
      c.beginPath();
      c.arc(x, y + 0.43 * d.s, 0.56 * d.s, 0, Math.PI * 2);
      c.fill();
    }
    map.needsUpdate = true;
  };
}

export function interior(root: T.Group, m: Palette, winter: boolean, animations: Animator[], refresh: () => void) {
  const rand = seeded(5791);
  const frame = group(root);
  const w = winter ? 5.94 : 3.08;
  for (const s of [-1, 1]) {
    box(frame, m.timber, 7.47 * s, 2, 1.22, 0.26, 24, 13);
    for (let j = 0; j < 8; j++) {
      box(frame, m.lacquer, 7.27 * s, 0.12 + j * 1.072, 1.22, 0.12, 0.033, 13);
      box(frame, m.bronze, (w + 1.08) * s, 0.71 + j * 0.86, -3.87, 2.2, 0.022, 0.08);
    }
    box(frame, m.timber, (w + 0.294) * s, 3.35, -3.57, 0.23, 7.24, 0.53);
    box(frame, m.brass, (w + 0.32) * s, 3.35, -3.286, 0.044, 7.23, 0.044);
  }
  box(frame, m.timber, 0, 8, 1, 20, 0.57, 16);
  box(frame, m.timber, 0, -2.88, 1, 20, 0.5, 15);
  for (const side of [-1, 1]) {
    box(frame, m.timber, (w + 5) * side, 2, -4.15, 10, 17, 0.5);
    box(frame, m.lacquer, w * side, 3.57, -3.88, 0.27, 7.2, 0.29);
    box(frame, m.timber, (winter ? 2.41 : 1.49) * side, 3.6, -3.94, 0.118, 7.1, 0.155);
    box(frame, m.brass, w * side, 3.6, -3.706, 0.042, 7.2, 0.046);
  }
  for (const y of [0.255, 4.72, 7.14]) box(frame, m.timber, 0, y, -3.94, w * 2, 0.152, 0.198);
  box(frame, m.lacquer, 0, 0.23, -3.92, w * 2 + 0.71, 0.15, 0.66);
  box(frame, m.timber, 0, 0, -4, w * 2, 0.4, 0.46);
  box(frame, m.timber, 0, 8.92, -4.03, 16, 3.6, 0.41);
  batch(frame, false);
  const far = image(winter ? valley : campus, refresh);
  far.wrapT = far.wrapS = T.ClampToEdgeWrapping;
  const outside = mesh(
    root,
    new T.PlaneGeometry(winter ? 181 : 46, winter ? 72.4 : 18.4),
    solid(0xffffff, { map: far, fog: false }),
    0,
    winter ? 6.4 : 3.14,
    winter ? -65 : -14,
    false,
  );
  outside.name = 'horizon';
  animations.push(weather(root, winter, rand));
  if (!winter) {
    for (const side of [-1, 1]) {
      shelves(root, m, 5.7 * side, -3.29, -0.085 * side, rand);
      shelves(root, m, 8.2 * side, -0.39, -1.57 * side, rand);
      const lights = new T.PointLight(0xffba60, 6, 7);
      lights.position.set(4 * side, 3.48, -1.4);
      root.add(lights);
    }
    animations.push(droplets(root, rand));
    return;
  }
  const snow = solid(0x425f91);

  const hills = group(root);
  for (let i = 0; i < 46; i++) {
    const x = (rand() - 0.5) * 77,
      z = -9 - rand() * 47;
    if (Math.abs(x) < 7 && z > -30) continue;
    const hill = sphere(hills, snow, x, z < -34 ? -3.05 : -5.7, z, 1);
    hill.scale.set(4 + rand() * 7, 0.92 + rand() * (z < -34 ? 7 : 1.44), 3 + rand() * 8);
  }
  batch(hills, false);
  snowfield(root, forest(root, rand, refresh));
  {
    cottage(root, m, animations);
    const drift = group(root);
    for (let i = 0; i < 34; i++) {
      const item = sphere(drift, snow, rand() * 12 - 6, 0.23, -4.22, 0.21 + rand() * 0.32);
      item.scale.set(2, 0.25 + rand() * 0.29, 0.81);
    }
    batch(drift, false);
  }
}
