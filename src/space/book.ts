import { binding } from './cover';
import * as T from 'three';
import { box, group, matte, mesh, paint, seeded, type Part } from './studio';
import { printSpread } from './print';

const across = 88,
  down = 14;
export const height = 3.06;
const PI = Math.PI;

function texture() {
  return paint(1024, 1024, (c) => {
    c.fillStyle = '#fff';
    c.fillRect(0, 0, 1024, 1024);
    const rand = seeded(60);
    for (let i = 0; i < 174000; i++) {
      c.fillStyle = 'rgba(65,39,16,' + rand() * 0.063 + ')';
      c.fillRect(rand() * 1024, rand() * 1024, 1 + rand(), 0.65);
    }
  });
}
function stock() {
  const edge = paint(32, 256, (c) => {
    const r = seeded(67);
    for (let i = 0; i < 256; i++) {
      const f = 0.85 + 0.15 * r();
      c.fillStyle = 'rgb(' + [240 * f, 213 * f, 159 * f].join(',') + ')';
      c.fillRect(0, i, 32, 1);
    }
  });
  edge.wrapT = T.RepeatWrapping;
  return matte(0xffefd4, { map: edge });
}
function grid(parent: T.Group, material: T.Material) {
  const g = new T.PlaneGeometry(1, 1, across, down);
  const ao = [];
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) + 0.5;
    const f = 1 - 0.55 * Math.exp(-u * 35) - 0.15 * Math.exp(-u * 10) + 0.04 * Math.sin(u * 4);
    ao.push(f, f, f);
  }
  g.setAttribute('color', new T.Float32BufferAttribute(ao, 3));
  const part = mesh(parent, g, material);
  part.frustumCulled = false;
  return part;
}

// Integrate along the sheet instead of linearly stretching its endpoints.
// The free edge lifts first. The tangent changes along both axes and the
// paper remains the same arc length as it rolls through the spine.
function bend(part: Part, w: number, side: number, phase: number, pair: boolean, back = false) {
  const g = part.geometry;
  const points = g.attributes.position;
  const travel = Math.sin(phase * PI);
  for (let j = 0; j <= down; j++) {
    const v = j / down;
    let x = 0,
      z = 0;
    for (let i = 0; i <= across; i++) {
      const u = i / across,
        f = (i - 0.5) / across;
      const theta = phase * PI + travel * (1.41 * (f - 0.46) + 0.33 * (v - 0.4) * f);
      if (i) {
        x += (Math.cos(theta) * w) / across;
        z += (Math.sin(theta) * w) / across;
      }
      const curve = pair
        ? 0.118 * Math.sin(PI * Math.pow(u, 0.59)) - 0.011 * Math.exp(-u * 26)
        : 0.025 * Math.sin(PI * u);
      const lift = curve * Math.cos(phase * PI) + 0.095 * travel * u * u * v;
      const n = j * (across + 1) + (side > 0 !== back ? i : across - i);
      const occlusion =
        1 - (pair ? 0.69 : 0.1) * Math.exp(-u * 55) - 0.18 * Math.exp(-u * 12) - 0.165 * Math.exp(-(1 - u) * 126);
      g.attributes.color.setXYZ(n, occlusion, occlusion, occlusion);
      points.setXYZ(
        n,
        (pair ? 0 : (-side * w) / 2) + side * x,
        height * (0.5 - v) +
          (pair ? 0.023 * Math.sin(PI * u) - 0.018 * Math.exp(-u * 23) : 0) +
          travel * 0.069 * u * u,
        z * (pair ? 0.44 : 0.36) + lift,
      );
    }
  }
  points.needsUpdate = true;
  g.attributes.color.needsUpdate = true;
  g.computeVertexNormals();
}
function mapPrint(
  m: T.MeshStandardMaterial,
  canvas: HTMLCanvasElement | null,
  sign: number,
  pair: boolean,
  grain: T.Texture,
) {
  if (m.map && m.map !== grain) m.map.dispose();
  if (!canvas) {
    m.map = grain;
    m.emissiveMap = grain;
    return;
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.repeat.x = pair ? 0.5 : 1;
  tex.offset.x = pair && sign === 1 ? 0.5 : 0;
  tex.anisotropy = 4;
  m.map = tex;
  m.emissiveMap = tex;
}

export function openBook(parent: T.Object3D, title: string) {
  const root = group(parent);
  const cloth = matte(0x5c3022);
  const grain = texture();
  const pages = stock();
  const ribbon = matte(0xb63419, { side: T.DoubleSide });
  const silk = mesh(root, new T.PlaneGeometry(0.106, 0.42), ribbon);
  const hinge = group(root);
  const spine = mesh(
    root,
    new T.CylinderGeometry(0.307, 0.307, height + 0.255, 32, 1, false, Math.PI, Math.PI),
    cloth,
    0,
    -0.051,
    0.125,
  );
  spine.visible = false;
  const foil = matte(0xffffff, { roughness: 0.62 });
  const front = mesh(hinge, new T.PlaneGeometry(1, height + 0.257), foil, 0, -0.051, -0.187);
  front.rotation.y = PI;
  front.visible = false;
  const pose = (closed: number) => {
    if (!pair) closed = 0;
    hinge.rotation.y = PI * closed;
    hinge.position.z = 0.25 * closed;
    if (closed && !foil.map) {
      foil.map = binding(title, cloth.color.getHex());
      foil.needsUpdate = true;
    }
    front.visible = closed > 0;
    spine.visible = closed > 0.5;
    const bindingWidth = T.MathUtils.smoothstep(closed, 0.5, 1);
    spine.scale.set(0.35 * bindingWidth, 1, bindingWidth);
    spine.position.z = 0.125 - (1 - bindingWidth) * 0.25;
    silk.visible = marked && closed < 0.1;
  };
  const sides = [-1, 1].map((sign) => {
    const material = matte(0xfff4dd, { map: grain, emissiveMap: grain, roughness: 0.93, vertexColors: true });
    const side = sign < 0 ? hinge : root;
    const board = box(side, cloth, 0, -0.051, -0.159, 1, height + 0.257, 0.053);
    const surface = grid(side, material);
    const stack = box(side, pages, 0, -0.041, -0.108, 1, height + 0.114, 0.081);
    // Stagger real, slightly bowed sheets over the fore-edge. Thin dark
    // seams alternate with the exposed pale lower faces of the signatures.
    const margins = Array.from({ length: 10 }, (_, i) => {
      const color = i % 2 ? 0xa3815e : 0xf9e3b7;
      const page = grid(side, matte(color, { roughness: 0.9, vertexColors: true }));
      page.position.z = -0.008 * (i + 1);
      page.position.y = -0.009 * (i + 1);
      page.scale.y = 1 - 0.003 * i;
      page.castShadow = false;
      return page;
    });
    return { sign, material, surface, stack, margins, board };
  });
  const leaves = [false, true].map((back) => {
    const material = matte(0xfff4dd, {
      map: grain,
      emissiveMap: grain,
      roughness: 0.95,
      vertexColors: true,
      shadowSide: T.DoubleSide,
    });
    const surface = grid(root, material);
    surface.visible = false;
    surface.position.z = 0.015;
    return { back, material, surface };
  });
  let pair = true,
    width = 1,
    pageWidth = 1;
  let turn: { sign: number; start: number; from: number } | undefined;
  let ink = false,
    marked = false;
  const stockColor = new T.Color();
  const tint = (printed: boolean) => {
    for (const s of [...sides, ...leaves]) {
      if (printed) s.material.color.setHex(0xffffff);
      else s.material.color.copy(stockColor);
      s.material.emissive.copy(s.material.color).multiplyScalar(printed ? 0.19 : 0.135);
    }
  };
  const finish = () => {
    if (!ink && !turn) return;
    turn = undefined;
    ink = false;
    tint(false);
    for (const s of sides) mapPrint(s.material, null, 0, pair, grain);
    for (const f of leaves) {
      f.surface.visible = false;
      mapPrint(f.material, null, 0, pair, grain);
    }
  };
  const setup = (span: number, spread: boolean, paper: string, bookmark: boolean, cover: number) => {
    marked = bookmark;
    silk.visible = marked;
    silk.position.set(span * 0.411, height * 0.467, 0.093);
    cloth.color.set(cover);
    stockColor.set(paper);
    tint(ink || !!turn);
    if (Math.abs(width - span) < 0.0001 && spread === pair) return;
    finish();
    pair = spread;
    width = span;
    pageWidth = width / (pair ? 2 : 1);
    front.scale.x = pageWidth + 0.131;
    front.position.x = -front.scale.x / 2;
    for (const { sign, surface, stack, margins, board } of sides) {
      board.visible = surface.visible = stack.visible = pair || sign > 0;
      board.scale.x = pageWidth + (pair ? 0.131 : 0.262);
      board.position.x = pair ? (sign * board.scale.x) / 2 : 0;
      bend(surface, pageWidth, sign, 0, pair);
      stack.position.x = pair ? sign * (width * 0.25 + 0.031) : 0;
      stack.scale.x = pageWidth + (pair ? 0.061 : 0.122);
      margins.forEach((m, i) => {
        m.visible = surface.visible;
        bend(m, pageWidth + (i + 1) * 0.007 * (pair ? 1 : 2), sign, 0, pair);
      });
    }
  };
  const print = (plane: HTMLElement) => {
    if (ink) return;
    const canvas = printSpread(plane);
    for (const s of sides) if (s.surface.visible) mapPrint(s.material, canvas, s.sign, pair, grain);
    ink = true;
    tint(true);
  };
  const start = (
    sign: number,
    before: HTMLCanvasElement,
    plane: HTMLElement,
    now: number,
    from = 0,
    peek = false,
  ) => {
    finish();
    turn = { sign, start: now, from };
    tint(true);
    const after = printSpread(plane, peek ? sign : 0);
    for (const s of sides)
      if (s.surface.visible) mapPrint(s.material, !pair || s.sign === sign ? after : before, s.sign, pair, grain);
    for (const f of leaves) {
      f.surface.visible = true;
      mapPrint(f.material, f.back ? after : before, f.back ? -sign : sign, pair, grain);
    }
  };
  const scrub = (phase: number) => {
    if (!turn) return;
    for (const f of leaves) bend(f.surface, pageWidth, turn.sign, phase, pair, f.back);
  };
  const update = (now: number) => {
    if (!turn) return false;
    const p = Math.min(1, (now - turn.start) / ((pair ? 570 : 440) * (1 - turn.from)));
    if (p >= 1) {
      finish();
      return false;
    }
    scrub(turn.from + (1 - turn.from) * p * p * (3 - 2 * p));
    return true;
  };
  return {
    root,
    setup,
    pose,
    start,
    finish,
    print,
    scrub,
    update,
    dispose: () => {
      finish();
      grain.dispose();
    },
  };
}
