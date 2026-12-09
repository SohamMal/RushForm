import * as THREE from 'three';
import { TEAMS } from '../sim/race/roster';
import type { VehicleParams } from '../sim/vehicle/params';
import { createSnapshot } from '../sim/world';
import type { Livery } from './car/materials';
import { CarView } from './carView';

/**
 * 3D studio showroom shown while the player is in the lobby (Launch / Mode / Track screens).
 * Keeps the race track hidden until qualifying, race, or practice begins.
 */
export class LobbyView {
  readonly group = new THREE.Group();
  readonly cars: CarView[] = [];
  private readonly backdropMat: THREE.ShaderMaterial;
  private time = 0;

  constructor(params: VehicleParams, aniso: number, templateCar: CarView) {
    this.group.name = 'lobby';

    // Dark reflective studio floor.
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(30, 64),
      new THREE.MeshStandardMaterial({ color: 0x0b0e14, roughness: 0.3, metalness: 0.48 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.group.add(floor);

    // Subtle studio rim & key lights (active only while lobby is visible).
    const keyLight = new THREE.SpotLight(0xfff4ea, 18, 32, Math.PI / 4, 0.55, 1.2);
    keyLight.position.set(5, 8.5, 7);
    keyLight.target.position.set(0, 0.4, 0);
    this.group.add(keyLight, keyLight.target);

    const rimLight = new THREE.PointLight(0xff385c, 10, 22, 1.4);
    rimLight.position.set(-4.5, 2.6, -5.5);
    this.group.add(rimLight);

    const coolFill = new THREE.PointLight(0x52c7ff, 5, 20, 1.4);
    coolFill.position.set(6, 2.2, -3.5);
    this.group.add(coolFill);

    // Curved kinetic speed-streak studio backdrop (1 draw call).
    this.backdropMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        float streak(float y, float center, float width) {
          float d = abs(y - center) / width;
          return exp(-d * d * 2.4);
        }
        void main() {
          float y = vUv.y;
          float x = vUv.x;
          float vFade = smoothstep(0.02, 0.25, y) * smoothstep(0.98, 0.68, y);
          float hFade = smoothstep(0.0, 0.18, x) * smoothstep(1.0, 0.82, x);
          float wave1 = 0.48 + 0.06 * sin(x * 7.0 - uTime * 0.45);
          float wave2 = 0.56 + 0.05 * cos(x * 5.0 - uTime * 0.32 + 1.2);
          float wave3 = 0.38 + 0.04 * sin(x * 9.0 - uTime * 0.55 + 2.4);

          float glow = streak(y, wave1, 0.16) * 0.85
                     + streak(y, wave2, 0.08) * 0.9
                     + streak(y, wave3, 0.11) * 0.55;
          float fine = 0.5 + 0.5 * sin(y * 55.0 + sin(x * 6.0 - uTime * 0.7) * 2.5);
          float core = streak(y, wave2, 0.028) * (0.6 + 0.4 * fine);

          vec3 base = vec3(0.035, 0.02, 0.035);
          vec3 crimson = vec3(0.78, 0.09, 0.20);
          vec3 bright = vec3(1.0, 0.76, 0.78);
          vec3 lime = vec3(0.84, 1.0, 0.25);

          vec3 col = base + crimson * glow * 0.85 + bright * core * 0.65;
          col += lime * streak(y, wave3, 0.025) * 0.18;
          col *= vFade * hFade;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const backdrop = new THREE.Mesh(
      new THREE.CylinderGeometry(18, 18, 11, 64, 1, true, Math.PI * 0.6, Math.PI * 0.8),
      this.backdropMat,
    );
    backdrop.position.set(0, 4.2, -1);
    this.group.add(backdrop);

    // 3-car angled showcase lineup (player hero car + 2 fictional team cars).
    const slots: { pos: [number, number, number]; yaw: number; livery?: Livery }[] = [
      { pos: [0.3, 0, 1.1], yaw: -0.45 }, // Player car (front-right hero)
      { pos: [-2.4, 0, -1.5], yaw: -0.52, livery: { team: TEAMS[1], number: 11 } },
      { pos: [2.8, 0, -1.2], yaw: -0.36, livery: { team: TEAMS[3], number: 7 } },
    ];

    const snap = createSnapshot();
    snap.wheelSteer[0] = snap.wheelSteer[1] = -0.14;
    for (const slot of slots) {
      const car = new CarView(params, aniso, {
        template: templateCar,
        livery: slot.livery,
        liveryRes: slot.livery ? 1024 : 2048,
        cockpit: false,
      });
      car.update(snap);
      car.root.position.set(slot.pos[0], slot.pos[1], slot.pos[2]);
      car.root.rotation.y = slot.yaw;
      this.cars.push(car);
      this.group.add(car.root);
    }
  }

  /** Advance backdrop animation and smoothly drift the showroom camera. */
  update(dt: number, camera: THREE.PerspectiveCamera): void {
    this.time += dt;
    this.backdropMat.uniforms.uTime.value = this.time;
    const t = this.time;
    camera.position.set(
      1.7 + Math.sin(t * 0.16) * 1.15,
      1.48 + Math.sin(t * 0.23) * 0.1,
      6.9 + Math.cos(t * 0.14) * 0.45,
    );
    camera.lookAt(-0.15, 0.55, -0.4);
  }
}
