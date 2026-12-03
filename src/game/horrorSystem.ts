import * as THREE from 'three';
import { HorrorRadarLevel } from './types';

interface GhostEntity {
  root: THREE.Group;
  x: number;
  z: number;
  baseSpeed: number;
  phase: number;
  stunTimer: number;
}

export interface HorrorUpdateResult {
  radar: HorrorRadarLevel;
  nearestDist: number | null;
  damageDealt: number;
}

function createGhostMesh(hasPointLight: boolean): THREE.Group {
  const root = new THREE.Group();

  const robeMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.9,
    metalness: 0.05,
    transparent: true,
    opacity: 0.92,
  });

  const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.92, 2.35, 10, 1, true), robeMat);
  cloak.position.y = 1.25;
  root.add(cloak);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.56, 1.1, 8), robeMat);
  torso.position.y = 1.7;
  root.add(torso);

  const paleMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    emissive: new THREE.Color(0x334155),
    emissiveIntensity: 0.4,
    roughness: 0.65,
  });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 12), paleMat);
  head.position.y = 2.45;
  root.add(head);

  // Flowing hair shroud
  const hair = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.9, 8), robeMat);
  hair.position.set(0, 2.32, 0.08);
  hair.rotation.x = 0.18;
  root.add(hair);

  // Glowing crimson eyes
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff1e1e });
  [-0.1, 0.1].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), eyeMat);
    eye.position.set(ex, 2.47, -0.24);
    root.add(eye);
  });

  // Outstretched claw arms
  [-0.44, 0.44].forEach((ax) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.95, 6), robeMat);
    arm.rotation.x = Math.PI / 2.2;
    arm.position.set(ax, 1.88, -0.35);
    root.add(arm);
  });

  if (hasPointLight) {
    const aura = new THREE.PointLight(0xdc2626, 5.5, 14, 1.8);
    aura.position.set(0, 2.2, -0.4);
    root.add(aura);
  }

  return root;
}

export class HorrorSystem {
  public readonly group = new THREE.Group();
  private ghosts: GhostEntity[] = [];
  private active = false;
  private hitCooldown = 0;

  constructor() {
    for (let i = 0; i < 5; i++) {
      const mesh = createGhostMesh(i < 2);
      mesh.visible = false;
      this.group.add(mesh);
      this.ghosts.push({
        root: mesh,
        x: 0,
        z: 0,
        baseSpeed: 8.5 + i * 1.4,
        phase: i * 1.3,
        stunTimer: 0,
      });
    }
  }

  public setActive(enabled: boolean, playerX: number, playerZ: number) {
    this.active = enabled;
    this.ghosts.forEach((g, idx) => {
      g.root.visible = enabled;
      if (enabled) {
        this.respawnGhost(g, playerX, playerZ, 42 + idx * 14);
      }
    });
  }

  public stunNearby(playerX: number, playerZ: number, radius = 32): number {
    if (!this.active) return 0;
    let stunned = 0;
    for (const g of this.ghosts) {
      const dist = Math.hypot(g.x - playerX, g.z - playerZ);
      if (dist < radius) {
        g.stunTimer = 3.5;
        stunned++;
      }
    }
    return stunned;
  }

  private respawnGhost(g: GhostEntity, playerX: number, playerZ: number, minDist = 48) {
    const angle = Math.random() * Math.PI * 2;
    const dist = minDist + Math.random() * 34;
    g.x = THREE.MathUtils.clamp(playerX + Math.cos(angle) * dist, -230, 230);
    g.z = THREE.MathUtils.clamp(playerZ + Math.sin(angle) * dist, -230, 230);
    g.stunTimer = 0;
  }

  public update(
    dt: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    inCar: boolean,
    carSpeedAbs: number,
    groundHeightAt: (x: number, z: number) => number
  ): HorrorUpdateResult {
    if (!this.active) {
      return { radar: 'safe', nearestDist: null, damageDealt: 0 };
    }

    if (this.hitCooldown > 0) {
      this.hitCooldown = Math.max(0, this.hitCooldown - dt);
    }

    let nearestDist = Infinity;
    let damageDealt = 0;

    for (const g of this.ghosts) {
      const dx = playerX - g.x;
      const dz = playerZ - g.z;
      const dist = Math.hypot(dx, dz);

      if (dist < nearestDist) nearestDist = dist;

      // Relocate ghosts that fall far behind a speeding BMW
      if (dist > 135) {
        this.respawnGhost(g, playerX, playerZ, 52);
        continue;
      }

      if (g.stunTimer > 0) {
        g.stunTimer = Math.max(0, g.stunTimer - dt);
        // Recoil backward slowly while blinded by BMW horn/highbeam
        if (dist > 0.1) {
          g.x -= (dx / dist) * 6 * dt;
          g.z -= (dz / dist) * 6 * dt;
        }
      } else if (dist > 0.5) {
        const chaseSpeed = inCar ? g.baseSpeed * 1.35 : g.baseSpeed * 0.72;
        g.x += (dx / dist) * chaseSpeed * dt;
        g.z += (dz / dist) * chaseSpeed * dt;
      }

      const gy = groundHeightAt(g.x, g.z);
      const bob = Math.sin(elapsed * 3.4 + g.phase) * 0.25;
      g.root.position.set(g.x, gy + bob, g.z);
      g.root.rotation.y = Math.atan2(-dx, -dz);

      // Contact check
      const hitRadius = inCar ? 3.2 : 2.1;
      if (dist < hitRadius && g.stunTimer <= 0) {
        // Ramming a ghost at high BMW speed (> 60 km/h) banishes it cleanly!
        if (inCar && carSpeedAbs > 16.5) {
          this.respawnGhost(g, playerX, playerZ, 68);
        } else if (this.hitCooldown <= 0) {
          damageDealt = inCar ? 18 : 28;
          this.hitCooldown = 1.6;
          this.respawnGhost(g, playerX, playerZ, 58);
        }
      }
    }

    let radar: HorrorRadarLevel = 'safe';
    if (nearestDist < 22) radar = 'danger';
    else if (nearestDist < 55) radar = 'nearby';

    return {
      radar,
      nearestDist: Number.isFinite(nearestDist) ? nearestDist : null,
      damageDealt,
    };
  }
}
