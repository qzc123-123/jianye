import * as T from 'three';
import {
  batch,
  box,
  group,
  image,
  matte,
  mesh,
  paint,
  rod,
  seeded,
  solid,
  sphere,
  type Animator,
  type Palette,
} from './studio';
import sky from '../../assets/scenes/sky.webp';

// Surface displacement, advancing foam fronts and the reflection of the sun
// all use world coordinates. They stay attached to the water as the eye moves.
function ocean(root: T.Group, animations: Animator[]) {
  const water = new T.ShaderMaterial({
    uniforms: { clock: { value: 0 } },
    vertexShader: `
      uniform float clock;
      varying vec3 v;
      void main(){
        v=(modelMatrix * vec4(position,1.)).xyz;
        float t=clock;
        v.y+=.072*sin(v.z*1.8-t*1.6+sin(v.x*.46))+.056*sin(v.x*.6+v.z*.92-t*.87);
        gl_Position=projectionMatrix*viewMatrix*vec4(v,1.);
      }
    `,
    fragmentShader: `
      uniform float clock;
      varying vec3 v;
      float hash(vec2 p){return fract(sin(dot(p,vec2(52.165,121.766)))*4578.43);}
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
      }
      float waves(vec2 p, float t){
        float f=0.,a=.5;
        mat2 r=mat2(.9,-.435,.435,.9);
        for(int j=0;j<4;j++){
          f+=a*noise(p+vec2(t*.3,t*.53));
          p=r*p*2.17;a*=.5;t*=-1.34;
        }
        return f;
      }
      void main(){
        vec2 p=v.xz*vec2(.7,1.95);
        float t=clock*.79;
        float foam=waves(p*.64,t),rip=waves(p*2.,t);
        float shore=-v.z-7.4+.45*sin(v.x*1.35)+1.36*sin(t*1.2+.2*v.x)+foam;
        if(shore<0.)discard;
        float d=max(0.,shore);
        vec3 col=mix(vec3(.34,.81,.71),vec3(.013,.57,.58),smoothstep(.0,13.,d));
        col=mix(col,vec3(.008,.165,.37),smoothstep(8.,47.,d));
        col=mix(col,vec3(.035,.245,.536),smoothstep(50.,128.,d));
        col*=.76+.31*foam+.23*rip;
        float crest=sin(v.z*2.36-t*2.66+foam*3.+sin(.37*v.x));
        float breaking=smoothstep(.64,1.,crest)*smoothstep(.31,.77,rip)*(1.-smoothstep(0.,13.,d));
        float froth=smoothstep(0.,.75,1.1-d+1.1*(rip-.43));
        col=mix(col,vec3(.96,1.,1.),min(1.,froth+breaking*.81));
        float glint=smoothstep(.68,.83,rip)*smoothstep(.49,.71,foam);
        col+=vec3(1.,.98,.84)*glint*(.73+max(0.,crest));
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }
    `,
  });
  const surface = mesh(root, new T.PlaneGeometry(380, 164, 130, 180), water, 0, -2.38, -87, false);
  surface.rotation.x = -Math.PI / 2;
  animations.push((t) => (water.uniforms.clock.value = t));
}

function palm(root: T.Group, m: Palette, x: number, z: number, k: number, animations: Animator[]) {
  const tree = group(root, x, -2.8, z);
  tree.scale.setScalar(k);
  const trunk = new T.CatmullRomCurve3([
    new T.Vector3(-0.8, 0, 0),
    new T.Vector3(-0.73, 4.86, 0.16),
    new T.Vector3(0.08, 8.71, 0),
  ]);
  mesh(tree, new T.TubeGeometry(trunk, 30, 0.21, 12, false), m.timber);
  const crown = group(tree, 0, 8.7, 0);
  const greens = [0x315419, 0x557b23, 0x537515, 0x78962d].map((color) => matte(color, { side: T.DoubleSide }));
  const rand = seeded(787);
  for (let i = 0; i < 13; i++) {
    const stem = group(crown);
    stem.rotation.y = i * 2.4;
    stem.rotation.z = -0.1 - rand() * 0.58;
    const len = 3.2 + rand() * 2.9;
    const point = (u: number) => [u * len, 1.9 * Math.sin(2.74 * u) - u * u * 1.5, 0];
    for (let j = 1; j <= 12; j++) rod(stem, greens[1], point((j - 1) / 12), point(j / 12), 0.026);
    for (let j = 0; j < 31; j++) {
      const u = 0.08 + (0.91 * j) / 31;
      const [a, b] = point(u);
      const d = (0.46 + rand() * 0.13) * Math.pow(Math.sin(u * 3.2), 0.56) + 0.18;
      for (const sign of [-1, 1]) {
        const h = sign * d;
        const v = [
          a,
          b,
          0,
          a + 0.12,
          b - 0.11,
          h * 0.46,
          a + 0.27,
          b - 0.126,
          h * 0.47,
          a + 0.15,
          b - 0.016,
          0,
          a + 0.34,
          b - d * 0.57,
          h * 0.81,
          a + 0.43,
          b - d * 0.57,
          h * 0.79,
          a + 0.62 + rand() * 0.21,
          b - d * (1.22 + rand() * 0.33),
          h,
        ];
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.Float32BufferAttribute(v, 3));
        geo.setIndex([0, 1, 2, 0, 2, 3, 1, 4, 2, 2, 4, 5, 4, 6, 5]);
        geo.computeVertexNormals();
        mesh(stem, geo, greens[(j + i) % 4]);
      }
    }
  }
  batch(crown);
  animations.push((t) => {
    crown.rotation.z = 0.043 * Math.sin(t * 0.7) + 0.016 * Math.sin(t * 1.9);
    crown.rotation.x = 0.035 * Math.cos(t * 0.83);
  });
}
function boat(root: T.Group, anim: Animator[]) {
  const boat = group(root, 8, -2.31, -42);
  const sail = solid(0xfff9df);
  const hull = sphere(boat, solid(0xb34c21), 0, 0, 0, 1);
  hull.scale.set(1.6, 0.37, 0.65);
  rod(boat, sail, [0, 0, 0], [0, 4.83, 0], 0.034);
  for (const s of [-1, 1]) {
    const geo = new T.BufferGeometry();
    geo.setAttribute(
      'position',
      new T.Float32BufferAttribute(
        [s * 0.093, 0.68, 0, s * 0.093, 4.63, 0, s * (s === 1 ? 1.47 : 1.04), 0.7, 0.16],
        3,
      ),
    );
    mesh(boat, geo, solid(0xfff8e5, { side: T.DoubleSide }), 0, 0, 0, false);
  }
  anim.push((t) => {
    boat.position.x = 11 + 7 * Math.sin(t * 0.013);
    boat.rotation.z = 0.07 * Math.sin(t * 0.79);
    boat.position.y = -2.32 + Math.sin(t * 0.91) * 0.09;
  });
}
export function coast(root: T.Group, m: Palette, animations: Animator[], refresh: () => void) {
  const dome = mesh(
    root,
    new T.SphereGeometry(159, 48, 29),
    solid(0xffffff, { map: image(sky, refresh), side: T.BackSide, fog: false }),
    0,
    -3.9,
    0,
    false,
  );
  dome.rotation.y = 1.31;
  const rnd = seeded(651);
  const sandMap = paint(512, 512, (c) => {
    c.fillStyle = '#f4dca7';
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 45000; i++) {
      c.fillStyle = 'rgba(143,100,73,' + rnd() * 0.4 + ')';
      c.fillRect(rnd() * 512, rnd() * 512, rnd() * 2, 1);
    }
  });
  sandMap.wrapS = sandMap.wrapT = T.RepeatWrapping;
  sandMap.repeat.set(12, 3);
  box(root, matte(0xfff0d7, { map: sandMap }), 0, -2.82, -2, 68, 0.4, 21).castShadow = false;
  ocean(root, animations);
  palm(root, m, -6.4, -5.32, 1.14, animations);
  palm(root, m, 9.4, -7.2, 1.19, animations);
  // A frond overhead casts a moving shadow across the desk and paper.
  palm(root, m, -7.95, 3.4, 1.34, animations);
  boat(root, animations);
  const flock = group(root);
  const feather = solid(0xf6f7eb, { side: T.DoubleSide });
  for (let i = 0; i < 3; i++) {
    const bird = group(flock, -i * 1.83, Math.sin(i * 3.5) * 0.71 + i * 0.52, i * 1.53);
    for (const s of [-1, 1]) {
      const g = new T.BufferGeometry();
      g.setAttribute(
        'position',
        new T.Float32BufferAttribute([0, 0, 0, s * 0.53, 0.214, 0, s * 0.94, 0.08, 0.26, 0, -0.08, 0.21], 3),
      );
      g.setIndex([0, 1, 3, 1, 2, 3]);
      const wing = mesh(bird, g, feather, 0, 0, 0, false);
      animations.push(
        (t) => (wing.rotation.z = 0.24 * s * Math.sin(t * 4 + i) * Math.max(0, Math.sin(0.7 * t + i))),
      );
    }
  }
  let lastX = -46;
  animations.push((t) => {
    const x = ((t * 2.1 + 18) % 92) - 46;
    if (x > -7 && lastX <= -7) document.dispatchEvent(new Event('jianye-gulls'));
    lastX = x;
    flock.position.set(x, 2.83 + Math.sin(0.69 * t), -23 + 1.3 * Math.sin(t * 0.28));
  });
}
