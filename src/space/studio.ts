import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import walnut from '../../assets/scenes/walnut.webp';
import leather from '../../assets/scenes/spines.webp';
import oak from '../../assets/scenes/oak.webp';
import type { Room } from '../Scene';

export type Part = T.Mesh<T.BufferGeometry, T.Material>;
export const radians = Math.PI / 180;
export function seeded(seed: number) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
}
export function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
export function image(src: string, refresh: () => void) {
  const tex = new T.TextureLoader().load(src, refresh);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}
export function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}
export function mesh(parent: T.Object3D, g: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0, shadow = true) {
  const part = new T.Mesh(g, m);
  part.position.set(x, y, z);
  part.castShadow = part.receiveShadow = shadow;
  parent.add(part);
  return part;
}
export function box(
  p: T.Object3D,
  m: T.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) {
  return mesh(p, new T.BoxGeometry(w, h, d), m, x, y, z);
}
export function sphere(p: T.Object3D, m: T.Material, x: number, y: number, z: number, r: number) {
  return mesh(p, new T.SphereGeometry(r, 24, 15), m, x, y, z);
}
export function cylinder(
  p: T.Object3D,
  m: T.Material,
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
  top = r,
) {
  return mesh(p, new T.CylinderGeometry(top, r, h, 48), m, x, y, z);
}
export function rod(p: T.Object3D, m: T.Material, a: number[], b: number[], radius: number) {
  const from = new T.Vector3(...a),
    to = new T.Vector3(...b);
  const v = to.clone().sub(from);
  const o = mesh(p, new T.CylinderGeometry(radius, radius, v.length(), 10), m);
  o.position.lerpVectors(from, to, 0.5);
  o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize());
  return o;
}
export function ring(p: T.Object3D, m: T.Material, x: number, y: number, z: number, r: number, t: number) {
  const o = mesh(p, new T.TorusGeometry(r, t, 10, 64), m, x, y, z);
  o.rotation.x = Math.PI / 2;
  return o;
}
export function lathe(p: T.Object3D, m: T.Material, profile: number[][]) {
  return mesh(
    p,
    new T.LatheGeometry(
      profile.map(([x, y]) => new T.Vector2(x, y)),
      64,
    ),
    m,
  );
}
export function matte(color: T.ColorRepresentation, opts: T.MeshStandardMaterialParameters = {}) {
  return new T.MeshStandardMaterial({ color, roughness: 0.65, ...opts });
}
export function solid(color: T.ColorRepresentation, opts: T.MeshBasicMaterialParameters = {}) {
  return new T.MeshBasicMaterial({ color, ...opts });
}

// Bake only fixed architecture and ornaments. Keep lamps, leaves, the book
// and the weather independent so the camera can really move between them.
export function batch(root: T.Group, shadows = true) {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert();
  const parts = new Map<T.Material, T.BufferGeometry[]>();
  root.traverse((child) => {
    if (!(child instanceof T.Mesh)) return;
    const geometry = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
    geometry.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, child.matrixWorld));
    if (!geometry.hasAttribute('uv'))
      geometry.setAttribute(
        'uv',
        new T.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 2), 2),
      );
    const list = parts.get(child.material) || [];
    list.push(geometry);
    parts.set(child.material, list);
    child.geometry.dispose();
  });
  root.clear();
  for (const [m, gs] of parts) {
    const geo = mergeGeometries(gs);
    if (geo) mesh(root, geo, m, 0, 0, 0, shadows);
    gs.forEach((g) => g.dispose());
  }
}
export function release(root: T.Object3D) {
  const materials = new Set<T.Material>(),
    maps = new Set<T.Texture>();
  root.traverse((o) => {
    if (o instanceof T.Light) o.shadow?.dispose();
    if (o instanceof T.Mesh || o instanceof T.Points || o instanceof T.Sprite || o instanceof T.LineSegments) {
      if (!(o instanceof T.Sprite)) o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m);
    }
  });
  materials.forEach((m) => {
    for (const t of Object.values(m)) if (t instanceof T.Texture) maps.add(t);
    m.dispose();
  });
  maps.forEach((t) => t.dispose());
  root.removeFromParent();
  root.clear();
}
export function radial(opacity = 1) {
  return paint(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,' + opacity + ')');
    g.addColorStop(0.46, 'rgba(255,255,255,' + 0.54 * opacity + ')');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
}
export function shade(p: T.Object3D, x: number, z: number, w: number, h: number, opacity = 0.67) {
  const o = mesh(
    p,
    new T.PlaneGeometry(w, h),
    solid(0x130905, { map: radial(), transparent: true, opacity, depthWrite: false }),
    x,
    0.008,
    z,
    false,
  );
  o.rotation.x = -Math.PI / 2;
  return o;
}
export function palette(scene: Room, refresh: () => void) {
  const grain = image(scene === 'beach' ? oak : walnut, refresh);
  if (scene === 'beach') {
    grain.rotation = Math.PI / 2;
    grain.center.set(0.5, 0.5);
  }
  const timber = matte(scene === 'beach' ? 0xfde3ba : 0x61351c, { map: grain, roughness: 0.62 });
  const lacquer = matte(scene === 'beach' ? 0xffedcc : 0xb6784b, {
    map: grain,
    bumpMap: grain,
    bumpScale: 0.025,
    roughness: 0.57,
  });
  const brass = matte(0xa67435, { metalness: 0.76, roughness: 0.28 });
  const gold = matte(0xe9b568, { metalness: 0.59, roughness: 0.25 });
  const bronze = matte(0x644124, { metalness: 0.67, roughness: 0.29 });
  const paper = matte(0xf6dfb1);
  const ink = matte(0x25201d);
  const binding = scene === 'library' ? image(leather, refresh) : null;
  const leatherSpine = matte(0xffecdc, {
    map: binding,
    bumpMap: binding,
    bumpScale: 0.0019,
    roughness: 0.55,
    metalness: 0.15,
  });
  return { timber, lacquer, brass, gold, bronze, paper, ink, leatherSpine };
}
export type Palette = ReturnType<typeof palette>;
export type Animator = (time: number, level: number, lit: boolean) => void;

export function table(p: T.Group, m: Palette, room: Room) {
  const desk = group(p);
  box(desk, m.timber, 0, -0.22, 0, 17, 0.18, 7.6);
  if (room === 'beach') {
    for (let j = 0; j < 7; j++) box(desk, m.lacquer, 0, -0.072, (j - 3) * 1.08, 17, 0.144, 1.067);
  } else {
    box(desk, m.lacquer, 0, -0.07, 0, 17, 0.14, 7.6);
    for (const z of [-3.61, -3.55, 3.55, 3.61]) box(desk, m.brass, 0, 0.002, z, 17, 0.004, 0.012);
  }
  batch(desk);
}
// Use an arc rather than a flat decal so gold tooling catches the lamp.
export function spine(
  parent: T.Group,
  m: Palette,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  pattern: number,
) {
  const arc = new T.PlaneGeometry(w, h, 10, 1);
  const uv = arc.attributes.uv,
    pos = arc.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i);
    pos.setZ(i, 0.154 * w * Math.sin(u * Math.PI));
    uv.setX(i, (pattern + 0.018 + 0.964 * u) / 6);
  }
  arc.computeVertexNormals();
  return mesh(parent, arc, m.leatherSpine, x, y, z);
}
export function stack(p: T.Group, m: Palette, x: number, z: number) {
  const pile = group(p, x, 0, z);
  pile.rotation.y = -0.17;
  shade(pile, 0, 0, 3.1, 2.4);
  const items = group(pile);
  for (let i = 0; i < 3; i++) {
    const binding = matte([0x5b2422, 0x1e413d, 0x78472b][i]);
    const book = group(items, 0, 0.15 + 0.312 * i, 0);
    book.rotation.y = [-0.08, 0.13, -0.015][i];
    const w = 1.62 - i * 0.11;
    box(book, m.paper, 0, 0, 0, w, 0.24, 1.05);
    for (const side of [-1, 1]) {
      box(book, binding, 0, side * 0.137, 0, w + 0.055, 0.034, 1.12);
      for (let b = 0; b < 2; b++) box(book, m.gold, side * (w * 0.41 - 0.065 * b), 0, 0.579, 0.023, 0.239, 0.012);
    }
    spine(book, m, 0, 0, 0.563, 0.311, w + 0.038, [4, 3, 1][i]).rotation.z = Math.PI / 2;
    for (const side of [-1, 1]) {
      box(book, m.brass, 0, 0.156, 0.47 * side, w - 0.15, 0.004, 0.011);
      box(book, m.brass, (w - 0.15) * 0.5 * side, 0.156, 0, 0.011, 0.004, 0.95);
    }
  }
  batch(items);
}
export function pencil(p: T.Group, m: Palette, x: number, z: number) {
  const g = group(p, x, 0.045, z);
  g.rotation.y = -0.39;
  const b = group(g);
  b.rotation.z = -Math.PI / 2;
  cylinder(b, m.ink, 0, 0, 0, 0.046, 1.18);
  for (let n = 0; n < 3; n++) cylinder(b, m.gold, 0, -0.48 + n * 0.036, 0, 0.049, 0.02);
  cylinder(b, m.brass, 0, 0.66, 0, 0.046, 0.14, 0.011);
  cylinder(b, m.gold, 0, 0.756, 0, 0.011, 0.052, 0);
  box(b, m.gold, 0, -0.37, 0.05, 0.023, 0.38, 0.016);
  batch(g);
}
