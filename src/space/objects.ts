import * as T from 'three';
import {
  batch,
  box,
  cylinder,
  group,
  lathe,
  matte,
  mesh,
  paint,
  radial,
  ring,
  rod,
  seeded,
  shade,
  solid,
  sphere,
  type Animator,
  type Palette,
} from './studio';

export function lamp(root: T.Group, m: Palette, banker: boolean) {
  const base = group(root, banker ? 3.75 : -3.63, 0, -1.42);
  base.name = 'lamp';
  base.scale.setScalar(banker ? 0.84 : 0.93);
  const sign = banker ? -1 : 1;
  shade(base, 0.02, 0.03, 2.4, 2.2);
  const metal = group(base);
  lathe(metal, m.brass, [
    [0, 0],
    [0.58, 0],
    [0.63, 0.029],
    [0.62, 0.06],
    [0.56, 0.085],
    [0.54, 0.13],
    [0.52, 0.16],
    [0.38, 0.2],
    [0.28, 0.22],
    [0.21, 0.26],
    [0.17, 0.32],
    [0.13, 0.37],
    [0.13, 0.42],
    [0.086, 0.46],
    [0.064, 0.56],
    [0.062, 2.31],
    [0, 2.31],
  ]);
  for (const [y, r] of [
    [0.07, 0.59],
    [0.135, 0.54],
    [0.23, 0.28],
    [0.3, 0.18],
    [0.41, 0.133],
    [0.52, 0.087],
    [1.93, 0.09],
    [2, 0.08],
  ])
    ring(metal, m.gold, 0, y, 0, r, 0.014);
  lathe(metal, m.bronze, [
    [0.065, 0.55],
    [0.09, 0.62],
    [0.108, 0.68],
    [0.099, 0.74],
    [0.07, 0.86],
    [0.062, 0.96],
  ]);
  cylinder(metal, m.bronze, 0, 1.43, 0, 0.066, 0.94);
  sphere(metal, m.gold, 0, 2.06, 0, 0.116);
  const bulb = matte(0xffdea9, { emissive: 0xffd190 });
  const offset = sign * (banker ? 0.3 : 0.18);
  const center = group(base, offset, 2.65, 0);
  let shadeFabric: T.MeshStandardMaterial;
  if (banker) {
    const path = new T.CatmullRomCurve3([
      new T.Vector3(0.29, -0.59, 0),
      new T.Vector3(-0.58, -0.44, 0),
      new T.Vector3(-0.94, -0.2, 0),
      new T.Vector3(-0.94, 0.12, 0),
    ]);
    for (const s of [-1, 1]) {
      const pipe = mesh(metal, new T.TubeGeometry(path, 22, 0.037, 8, false), m.brass, offset, 2.65, 0);
      pipe.scale.x = s;
      cylinder(metal, m.brass, offset + s * 0.89, 2.77, 0, 0.12, 0.196).rotation.z = Math.PI / 2;
      sphere(metal, m.gold, offset + s * 0.99, 2.77, 0, 0.056);
    }
    shadeFabric = matte(0x07452f, { roughness: 0.22, metalness: 0.22, emissive: 0x044124, side: T.DoubleSide });
    const shadeGroup = group(center, 0, 0.02, 0);
    shadeGroup.rotation.x = 0.24;
    const top = mesh(shadeGroup, new T.CylinderGeometry(0.46, 0.46, 1.64, 96, 1, false, -1.87, 3.74), shadeFabric);
    top.rotation.set(-Math.PI / 2, 0, -Math.PI / 2);
    top.rotation.order = 'XYZ';
    for (const z of [-0.44, 0.44]) rod(shadeGroup, m.gold, [-0.82, -0.128, z], [0.82, -0.128, z], 0.018);
    const inside = cylinder(shadeGroup, bulb, 0, -0.083, 0, 0.417, 1.54);
    inside.rotation.z = Math.PI / 2;
    inside.scale.x = 0.022;
  } else {
    const linen = paint(2048, 512, (c) => {
      const rand = seeded(55);
      for (let x = 0; x < 2048; x++) {
        const f = 0.76 + 0.18 * Math.cos((x * Math.PI) / 16) + 0.04 * rand();
        c.fillStyle = 'rgb(' + [255 * f, 219 * f, 164 * f].join(',') + ')';
        c.fillRect(x, 0, 1, 512);
      }
      for (let y = 0; y < 512; y++) {
        c.fillStyle = 'rgba(90,42,15,' + rand() * 0.11 + ')';
        c.fillRect(0, y, 2048, 1);
      }
    });
    shadeFabric = matte(0xe7b473, {
      bumpMap: linen,
      bumpScale: 0.0014,
      map: linen,
      emissiveMap: linen,
      emissive: 0xffac56,
      side: T.DoubleSide,
    });
    const fabric = new T.CylinderGeometry(0.44, 0.799, 1.01, 512, 1, true);
    const a = fabric.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const k = 1 + 0.016 * Math.cos(fabric.attributes.uv.getX(i) * Math.PI * 128);
      a.setXYZ(i, a.getX(i) * k, a.getY(i), a.getZ(i) * k);
    }
    fabric.computeVertexNormals();
    mesh(center, fabric, shadeFabric).castShadow = false;
    for (const [y, r] of [
      [-0.5, 0.803],
      [-0.466, 0.79],
      [0.5, 0.444],
      [0.47, 0.46],
    ])
      ring(center, m.brass, 0, y, 0, r, 0.016);
    cylinder(center, m.brass, 0, 0.36, 0, 0.033, 0.4);
    sphere(center, m.gold, 0, 0.573, 0, 0.07);
    cylinder(center, bulb, 0, -0.482, 0, 0.71, 0.007).castShadow = false;
  }
  const cord = group(center, 0.37 * sign, -0.225, 0.12);
  cylinder(cord, m.gold, 0, -0.41, 0, 0.01, 0.83);
  sphere(cord, m.brass, 0, -0.85, 0, 0.061);
  for (let i = 0; i < 16; i++) sphere(cord, m.gold, 0, -0.04 * i - 0.17, 0, 0.014);
  batch(cord, false);
  batch(metal);
  const halo = new T.Sprite(
    new T.SpriteMaterial({
      color: banker ? 0xffda86 : 0xffa33c,
      map: radial(),
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  );
  halo.scale.set(3.2, 2.6, 1);
  halo.position.set(0, -0.36, 0.4);
  center.add(halo);
  const glow = new T.PointLight(banker ? 0xffd59b : 0xffb465, 7, 8);
  glow.position.set(offset, banker ? 2.46 : 2.046, 0.27);
  base.add(glow);
  const pool = new T.SpotLight(banker ? 0xffd891 : 0xffb453, 24, 9, 1.21, 0.88, 1.8);
  pool.position.set(offset, 2.12, 0.14);
  pool.target.position.set(sign * 0.93, 0, 0.61);
  pool.castShadow = true;
  pool.shadow.mapSize.set(1536, 1536);
  pool.shadow.normalBias = 0.006;
  pool.shadow.bias = -0.00015;
  pool.shadow.camera.near = 0.12;
  pool.shadow.radius = 3;
  base.add(pool, pool.target);
  let last = true,
    changed = -10;
  const animate: Animator = (t, level, on) => {
    if (last !== on) {
      last = on;
      changed = t;
    }
    const intensity = on ? 0.32 + level * 0.78 : 0;
    glow.intensity = intensity * (banker ? 2.8 : 6.2);
    pool.intensity = intensity * (banker ? 11 : 18);
    shadeFabric.emissiveIntensity = intensity * (banker ? 0.6 : 0.96);
    bulb.emissiveIntensity = intensity * 2;
    halo.material.opacity = intensity * (banker ? 0.14 : 0.48);
    const elapsed = t - changed;
    cord.rotation.z = Math.sin(elapsed * 10) * Math.exp(-elapsed * 2.1) * 0.27;
  };
  return { base, animate };
}

export function tea(p: T.Group, m: Palette, x: number, z: number, iced = false): Animator {
  const g = group(p, x, 0, z);
  g.scale.setScalar(iced ? 0.86 : 0.91);
  shade(g, 0.03, 0, 1.52, 1.42);
  const cup = group(g);
  const cupColor = matte(0x164944, { roughness: 0.17 });
  const inside = matte(0xf1dabe, { roughness: 0.34 });
  cylinder(cup, m.timber, 0, 0.026, 0, 0.535, 0.052);
  ring(cup, m.brass, 0, 0.053, 0, 0.51, 0.009);
  cylinder(cup, m.lacquer, 0, 0.059, 0, 0.477, 0.01);
  if (iced) {
    // Thin glass. A grazing reflection instead of constant white opacity
    // keeps the ice and the amber edges visible against the water.
    const glass = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.FrontSide,
      vertexShader: `
      varying vec3 viewNormal, viewDir;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        viewNormal=normalMatrix*normal;viewDir=-p.xyz;
        gl_Position=projectionMatrix*p;
      }`,
      fragmentShader: `
      varying vec3 viewNormal, viewDir;
      void main(){
        vec3 N=normalize(viewNormal),V=normalize(viewDir);
        float edge=pow(1.-abs(dot(N,V)),2.4);
        float bar=pow(max(0.,1.-abs(N.x-.44)),55.)+.42*pow(max(0.,1.-abs(N.x+.71)),33.);
        gl_FragColor=vec4(vec3(.8,.93,1.),.018+.68*edge+.76*bar);
        #include <colorspace_fragment>
      }`,
    });
    lathe(g, glass, [
      [0.28, 0.08],
      [0.311, 0.1],
      [0.377, 1.23],
      [0.366, 1.24],
      [0.352, 1.23],
      [0.28, 0.16],
      [0, 0.16],
    ]);
    const rim = matte(0xf7ffff, { roughness: 0.04, transparent: true, opacity: 0.71, depthWrite: false });
    ring(g, rim, 0, 1.23, 0, 0.367, 0.009);
    ring(g, rim, 0, 0.11, 0, 0.306, 0.009);
    const drops = group(g),
      rng = seeded(419);
    for (let i = 0; i < 63; i++) {
      const y = 0.35 + 0.81 * rng(),
        a = rng() * Math.PI * 2,
        r = 0.306 + y * 0.058;
      const bead = mesh(
        drops,
        new T.IcosahedronGeometry(0.004 + 0.009 * rng(), 1),
        rim,
        r * Math.sin(a),
        y,
        r * Math.cos(a),
      );
      bead.scale.y = 1 + rng() * 0.74;
    }
    batch(drops, false);
    const nectar = paint(256, 256, (c) => {
      const gradient = c.createLinearGradient(0, 0, 0, 256);
      for (const [k, color] of [
        [0, '#ffd164'],
        [0.1, '#f58211'],
        [0.54, '#ba4805'],
        [0.92, '#ff800c'],
        [1, '#ffc24e'],
      ] as const)
        gradient.addColorStop(k, color);
      c.fillStyle = gradient;
      c.fillRect(0, 0, 256, 256);
    });
    const juice = matte(0xffcd98, {
      roughness: 0.21,
      map: nectar,
      emissiveMap: nectar,
      emissive: 0xf0a75c,
      emissiveIntensity: 0.64,
    });
    cylinder(g, juice, 0, 0.594, 0, 0.286, 0.96, 0.335);
    const ice = matte(0xfff0cb, { roughness: 0.06, transparent: true, opacity: 0.54, depthWrite: false });
    for (let i = 0; i < 6; i++) {
      const cube = box(
        g,
        ice,
        0.21 * Math.sin(i * 1.24),
        1.036 + 0.047 * Math.sin(12 * i),
        0.21 * Math.cos(i * 1.24),
        0.17,
        0.21,
        0.196,
      );
      cube.rotation.set(i * 0.3, i * 0.7, i * 0.77);
    }
    const lemon = group(cup, -0.232, 1.22, 0.18);
    lemon.rotation.set(1.28, -0.12, -0.36);
    cylinder(lemon, matte(0xffcd1b), 0, 0, 0, 0.218, 0.041);
    cylinder(lemon, matte(0xffea93), 0, 0, 0, 0.192, 0.045);
    const pulp = matte(0xffc127, { emissive: 0x9a4200 });
    for (let i = 0; i < 9; i++) {
      const a = (i * 2 * Math.PI) / 9;
      mesh(
        lemon,
        new T.CylinderGeometry(0.173, 0.173, 0.048, 8, 1, false, a + 0.04, (2 * Math.PI) / 9 - 0.08),
        pulp,
      );
    }
    cylinder(lemon, inside, 0, 0, 0, 0.023, 0.05);
    rod(cup, m.timber, [0.01, 0.9, 0], [0.38, 1.81, 0], 0.024);
  } else {
    lathe(cup, cupColor, [
      [0, 0.073],
      [0.254, 0.073],
      [0.284, 0.119],
      [0.35, 0.59],
      [0.35, 0.78],
      [0.343, 0.797],
      [0.32, 0.806],
    ]);
    lathe(cup, inside, [
      [0.32, 0.806],
      [0.31, 0.79],
      [0.31, 0.5],
      [0, 0.5],
    ]);
    ring(cup, m.gold, 0, 0.796, 0, 0.337, 0.012);
    ring(cup, m.brass, 0, 0.136, 0, 0.285, 0.013);
    const handle = new T.CatmullRomCurve3([
      new T.Vector3(0.31, 0.674, 0),
      new T.Vector3(0.533, 0.68, 0),
      new T.Vector3(0.59, 0.529, 0),
      new T.Vector3(0.505, 0.308, 0),
      new T.Vector3(0.3, 0.24, 0),
    ]);
    mesh(cup, new T.TubeGeometry(handle, 24, 0.046, 12, false), cupColor);
    cylinder(cup, matte(0x42200f, { roughness: 0.09 }), 0, 0.715, 0, 0.314, 0.006);
    ring(cup, matte(0xad7136), 0, 0.718, 0, 0.305, 0.007);
    cup.rotation.y = x < 0 ? 2.84 : -1.17;
  }
  batch(cup);
  const wisps: T.Sprite[] = [];
  if (!iced) {
    const tex = radial();
    for (let i = 0; i < 13; i++) {
      const particle = new T.Sprite(
        new T.SpriteMaterial({ map: tex, color: 0xfff0d9, depthWrite: false, transparent: true }),
      );
      g.add(particle);
      wisps.push(particle);
    }
  }
  return (t) => {
    wisps.forEach((s, i) => {
      const k = (t * 0.32 + i * 0.07692) % 1;
      s.position.set(
        Math.sin(t * 1.9 - 5 * k) * 0.067 + Math.sin(i) * 0.055,
        0.74 + 1.24 * k,
        Math.cos(i) * 0.039,
      );
      s.scale.set(0.12 + 0.37 * k, 0.38 + k * 0.43, 1);
      s.material.opacity = 0.082 * Math.sin(Math.PI * k) * (1 - k);
    });
  };
}
