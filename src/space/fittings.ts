import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { group, mesh, radial, release, shade, solid, sphere, type Animator } from './studio';

const files = {
  chamberstick: new URL('../../assets/scenes/chamberstick.glb', import.meta.url).href,
  scallop: new URL('../../assets/scenes/scallop.glb', import.meta.url).href,
};
function model(
  root: T.Group,
  host: T.Group,
  name: keyof typeof files,
  wake: () => void,
  onReady?: (obj: T.Group) => void,
) {
  new GLTFLoader().load(
    files[name],
    ({ scene }) => {
      if (!root.parent) {
        release(scene);
        return;
      }
      scene.traverse((o) => {
        if (o instanceof T.Mesh) {
          o.castShadow = o.receiveShadow = true;
          if (name === 'scallop') o.material.side = T.DoubleSide;
        }
      });
      host.add(scene);
      onReady?.(scene);
      wake();
    },
    undefined,
    () => console.warn('桌面摆件未载入', name),
  );
}

export function chamberstick(root: T.Group, animations: Animator[], wake: () => void) {
  const object = group(root, 3.26, 0.009, 0.36);
  object.rotation.y = 2.36;
  object.scale.setScalar(0.93);
  object.name = 'chamberstick';
  const pool = shade(object, 0, 0, 1.9, 1.65, 0.93);
  shade(object, 0, 0, 1.35, 1.36, 0.91);
  let wax: T.MeshStandardMaterial | undefined;
  let ready = false;
  model(root, object, 'chamberstick', wake, (model) => {
    model.traverse((child) => {
      if (child instanceof T.Mesh && child.material.name === 'Beeswax') wax = child.material;
    });
    ready = true;
  });
  const source = group(object, 0, 1.686, 0);
  const flame = mesh(
    source,
    new T.PlaneGeometry(0.343, 0.53),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      uniforms: { time: { value: 0 } },
      vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
      varying vec2 v;uniform float time;
      void main(){
        float h=v.y;
        float x=(v.x-.5)-h*h*(.135*sin(time*3.7)+.043*sin(9.1*time))-.09*sin(h*5.+time*1.3)*h;
        float shape=pow(max(.0001,sin(h*3.14159)),.62)*(.32-.24*h);
        float edge=1.-smoothstep(.56,1.,abs(x)/shape);
        float core=1.-smoothstep(.025,.21,abs(x));
        float a=edge*smoothstep(.025,.19,h)*(1.-smoothstep(.86,1.,h));
        vec3 col=mix(vec3(1.4,.285,.028),vec3(3.1,2.34,.91),core*(1.-h*.67));
        col=mix(vec3(.17,.195,.92),col,smoothstep(.08,.26,h));
        gl_FragColor=vec4(col,a);
      }`,
    }),
    0,
    0.221,
    0,
    false,
  );
  const glow = new T.Sprite(
    new T.SpriteMaterial({
      color: 0xff9f32,
      map: radial(),
      blending: T.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    }),
  );
  glow.position.y = 0.145;
  source.add(glow);
  const tip = sphere(source, solid(0xff5008), 0, 0.045, 0, 0.013);
  tip.castShadow = false;
  const fire = new T.PointLight(0xffac56, 1, 6.8);
  fire.position.set(0, 0.16, 0);
  source.add(fire);
  const quat = new T.Quaternion();
  const cameraQ = new T.Quaternion();
  flame.onBeforeRender = (_gl, _s, camera) => {
    flame.quaternion.copy(source.getWorldQuaternion(quat).invert().multiply(camera.getWorldQuaternion(cameraQ)));
    flame.updateMatrixWorld();
  };
  animations.push((time, level, on) => {
    const flicker =
      0.96 + 0.025 * Math.sin(time * 3.2) + 0.047 * Math.sin(time * 4.2 + 0.27) + 0.019 * Math.cos(time * 10.75);
    source.visible = on && ready;
    pool.visible = ready;
    if (wax) {
      wax.emissive.setHex(0xff992f);
      wax.emissiveIntensity = on ? 0.21 * flicker : 0;
    }
    (flame.material as T.ShaderMaterial).uniforms.time.value = time;
    flame.scale.y = flicker;
    fire.intensity = (0.3 + 0.7 * level) * flicker * 4.35;
    fire.position.x = 0.025 * Math.sin(time * 3.4);
    glow.material.opacity = flicker * 0.36;
    glow.scale.setScalar(1.92 * flicker);
  });
  return object;
}
export function shells(root: T.Group, wake: () => void) {
  const host = group(root, 3.12, 0.1, 0.73);
  host.rotation.set(0.09, 1.58, -0.16);
  shade(root, 3.12, 0.75, 0.79, 0.72, 0.71);
  shade(root, 3.48, 0.42, 0.68, 0.52, 0.72);
  model(root, host, 'scallop', wake, (g) => {
    const small = group(root, 3.48, 0.047, 0.38);
    small.rotation.y = 0.485;
    small.scale.setScalar(0.6);
    small.add(g.clone());
  });
}
