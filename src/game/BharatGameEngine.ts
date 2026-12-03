import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BHARAT_REGIONS,
  CameraPreset,
  GameHudSnapshot,
  InputControlsState,
  PlayerMode,
  RegionId,
  SquadMember,
} from './types';
import { buildBmwVehicle, buildCharacterRig, BmwVehicleRig, CharacterRig } from './bmwBuilder';
import { buildBharatWorld, BharatWorld, WORLD_PLAY_RADIUS } from './worldBuilder';
import { HorrorSystem } from './horrorSystem';
import { ProceduralAudioEngine } from './audioEngine';

// Pre-allocated scratch helpers (zero GC in render loop)
const _camDesired = new THREE.Vector3();
const _lookDesired = new THREE.Vector3();
const _daySky = new THREE.Color('#7dd3fc');
const _horrorSky = new THREE.Color('#040712');
const _currentSky = new THREE.Color('#7dd3fc');

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createNameplateSprite(name: string, accentHex: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(8, 13, 25, 0.85)';
  ctx.fillRect(12, 12, 232, 40);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 3;
  ctx.strokeRect(12, 12, 232, 40);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 22px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 14), 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.2, 0.8, 1);
  return sprite;
}

interface RemoteActor {
  id: string;
  car: BmwVehicleRig;
  character: CharacterRig;
  label: THREE.Sprite;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetRotY: number;
  mode: PlayerMode;
  color: string;
  name: string;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: GameHudSnapshot) => void;
  onSyncBroadcast: (payload: {
    mode: PlayerMode;
    x: number;
    y: number;
    z: number;
    rotY: number;
    speed: number;
    headlights: boolean;
    horrorMode: boolean;
    region: string;
  }) => void;
  onContextLost: (lost: boolean) => void;
}

export class BharatGameEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  // Lighting & Atmosphere
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private fog: THREE.FogExp2;

  // World & Systems
  private world: BharatWorld;
  private horrorSystem: HorrorSystem;
  public readonly audio = new ProceduralAudioEngine();

  // Local Player & BMW
  private bmw: BmwVehicleRig;
  private character: CharacterRig;
  private carPos = new THREE.Vector3(0, 0, 18);
  private carRotY = Math.PI;
  private carSpeed = 0; // m/s
  private steerAngle = 0;
  private wheelSpin = 0;
  private bodyPitch = 0;
  private bodyRoll = 0;

  private footPos = new THREE.Vector3(0, 0, 18);
  private footRotY = Math.PI;
  private walkPhase = 0;

  // State
  private mode: PlayerMode = 'car';
  private horrorMode = false;
  private headlightsOn = false;
  private cameraPreset: CameraPreset = 'chase';
  private health = 100;
  private damageFlash = 0;
  private shakeTimer = 0;
  private cinematicAngle = 0;
  private hudLastEmit = 0;
  private localPlayerId = '';

  // Camera smoothing state
  private camCurrentPos = new THREE.Vector3(0, 8, 30);
  private camCurrentLook = new THREE.Vector3(0, 1.5, 18);

  // Inputs
  public inputs: InputControlsState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    brake: false,
    boost: false,
  };

  // Remote Squadmates
  private remoteActors = new Map<string, RemoteActor>();
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: EngineCallbacks, initialColorHex: string, localPlayerId: string) {
    this.container = container;
    this.callbacks = callbacks;
    this.localPlayerId = localPlayerId;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.callbacks.onContextLost(true);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.callbacks.onContextLost(false);
    });

    this.scene = new THREE.Scene();
    this.scene.background = _daySky.clone();
    this.fog = new THREE.FogExp2('#7dd3fc', 0.0042);
    this.scene.fog = this.fog;

    // Studio IBL Environment Map for metallic BMW paint & chrome reflections
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.25, 520);
    this.camera.position.copy(this.camCurrentPos);

    // 3-Point Outdoor Lighting Rig (Warm Sun Key + Cool Hemisphere Fill + Rim)
    this.hemiLight = new THREE.HemisphereLight(0xbae6fd, 0x3f4d36, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 1.85);
    this.sunLight.position.set(65, 95, 55);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    const d = 65;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 240;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.45);
    this.rimLight.position.set(-55, 40, -65);
    this.scene.add(this.rimLight);

    // Build World, BMW, Character, and Horror System
    this.world = buildBharatWorld(this.renderer);
    this.scene.add(this.world.group);

    this.bmw = buildBmwVehicle(initialColorHex, true);
    this.bmw.root.position.copy(this.carPos);
    this.bmw.root.rotation.y = this.carRotY;
    this.scene.add(this.bmw.root);

    this.character = buildCharacterRig('#f97316', true);
    this.character.root.visible = false;
    this.scene.add(this.character.root);

    this.horrorSystem = new HorrorSystem();
    this.scene.add(this.horrorSystem.group);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.clock.start();
    this.tick();
  }

  private handleResize() {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  }

  public setCarColor(hex: string) {
    this.bmw.setColor(hex);
  }

  public toggleHorrorMode(force?: boolean): boolean {
    this.horrorMode = force !== undefined ? force : !this.horrorMode;
    this.world.setHorrorNight(this.horrorMode);
    if (this.horrorMode) {
      this.headlightsOn = true;
    }
    this.bmw.setHeadlights(this.headlightsOn && this.mode === 'car');
    this.character.setFlashlight(this.horrorMode && this.mode === 'foot');

    const px = this.mode === 'car' ? this.carPos.x : this.footPos.x;
    const pz = this.mode === 'car' ? this.carPos.z : this.footPos.z;
    this.horrorSystem.setActive(this.horrorMode, px, pz);
    return this.horrorMode;
  }

  public toggleHeadlights(): boolean {
    this.headlightsOn = !this.headlightsOn;
    this.bmw.setHeadlights(this.headlightsOn && this.mode === 'car');
    return this.headlightsOn;
  }

  public triggerHorn() {
    this.audio.playHorn();
    const px = this.mode === 'car' ? this.carPos.x : this.footPos.x;
    const pz = this.mode === 'car' ? this.carPos.z : this.footPos.z;
    this.horrorSystem.stunNearby(px, pz, 36);
  }

  public toggleCarFoot(): PlayerMode {
    if (this.mode === 'car') {
      // Exit car onto driver side
      this.mode = 'foot';
      this.carSpeed = 0;
      const sideX = Math.cos(this.carRotY) * -2.2;
      const sideZ = -Math.sin(this.carRotY) * -2.2;
      this.footPos.set(this.carPos.x + sideX, 0, this.carPos.z + sideZ);
      this.footPos.y = this.world.groundHeightAt(this.footPos.x, this.footPos.z);
      this.footRotY = this.carRotY;
      this.character.root.position.copy(this.footPos);
      this.character.root.rotation.y = this.footRotY;
      this.character.root.visible = true;
      this.bmw.setHeadlights(false);
      this.character.setFlashlight(this.horrorMode);
    } else {
      // Only re-enter if near the parked BMW
      const dist = Math.hypot(this.footPos.x - this.carPos.x, this.footPos.z - this.carPos.z);
      if (dist <= 6.5) {
        this.mode = 'car';
        this.character.root.visible = false;
        this.character.setFlashlight(false);
        this.bmw.setHeadlights(this.headlightsOn || this.horrorMode);
      }
    }
    return this.mode;
  }

  public resetVehicle(regionId?: RegionId) {
    const region = regionId ? BHARAT_REGIONS[regionId] : BHARAT_REGIONS[this.world.detectRegion(this.carPos.x, this.carPos.z)];
    this.carPos.set(region.spawnX, this.world.groundHeightAt(region.spawnX, region.spawnZ), region.spawnZ);
    this.carRotY = region.spawnRotY;
    this.carSpeed = 0;
    this.steerAngle = 0;
    this.mode = 'car';
    this.character.root.visible = false;
    this.character.setFlashlight(false);
    this.bmw.setHeadlights(this.headlightsOn || this.horrorMode);
    this.health = 100;
  }

  public teleportToRegion(regionId: RegionId) {
    this.resetVehicle(regionId);
    if (this.horrorMode) {
      this.horrorSystem.setActive(true, this.carPos.x, this.carPos.z);
    }
  }

  public cycleCameraPreset(): CameraPreset {
    const order: CameraPreset[] = ['chase', 'hood', 'cinematic'];
    const next = order[(order.indexOf(this.cameraPreset) + 1) % order.length];
    this.cameraPreset = next;
    return next;
  }

  public syncSquadRoster(members: SquadMember[]) {
    const activeIds = new Set<string>();

    for (const m of members) {
      if (m.id === this.localPlayerId) continue;
      activeIds.add(m.id);

      let actor = this.remoteActors.get(m.id);
      if (!actor) {
        const car = buildBmwVehicle(m.color || '#1d4ed8', false);
        const character = buildCharacterRig('#38bdf8', false);
        const label = createNameplateSprite(m.name, m.color || '#10b981');
        this.scene.add(car.root);
        this.scene.add(character.root);
        this.scene.add(label);

        actor = {
          id: m.id,
          car,
          character,
          label,
          targetX: m.x,
          targetY: m.y,
          targetZ: m.z,
          targetRotY: m.rotY,
          mode: m.mode,
          color: m.color,
          name: m.name,
        };
        car.root.position.set(m.x, m.y, m.z);
        car.root.rotation.y = m.rotY;
        this.remoteActors.set(m.id, actor);
      }

      actor.targetX = m.x;
      actor.targetY = m.y;
      actor.targetZ = m.z;
      actor.targetRotY = m.rotY;
      actor.mode = m.mode;
      if (actor.color !== m.color) {
        actor.color = m.color;
        actor.car.setColor(m.color);
      }
      actor.car.setHeadlights(m.headlights || m.horrorMode);
    }

    // Remove departed squadmates
    for (const [id, actor] of this.remoteActors.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(actor.car.root);
        this.scene.remove(actor.character.root);
        this.scene.remove(actor.label);
        this.remoteActors.delete(id);
      }
    }
  }

  public updateRemoteMember(m: SquadMember) {
    if (m.id === this.localPlayerId) return;
    const actor = this.remoteActors.get(m.id);
    if (!actor) {
      this.syncSquadRoster([m, ...Array.from(this.remoteActors.values()).map((a) => ({
        id: a.id,
        name: a.name,
        color: a.color,
        mode: a.mode,
        x: a.targetX,
        y: a.targetY,
        z: a.targetZ,
        rotY: a.targetRotY,
        speed: 0,
        headlights: false,
        horrorMode: false,
        region: '',
      }))]);
      return;
    }
    actor.targetX = m.x;
    actor.targetY = m.y;
    actor.targetZ = m.z;
    actor.targetRotY = m.rotY;
    actor.mode = m.mode;
    if (actor.color !== m.color) {
      actor.color = m.color;
      actor.car.setColor(m.color);
    }
    actor.car.setHeadlights(m.headlights || m.horrorMode);
  }

  private resolveCollisions(pos: THREE.Vector3, entityRadius: number, isCar: boolean) {
    // Clamp inside Bharat outer perimeter
    pos.x = THREE.MathUtils.clamp(pos.x, -WORLD_PLAY_RADIUS, WORLD_PLAY_RADIUS);
    pos.z = THREE.MathUtils.clamp(pos.z, -WORLD_PLAY_RADIUS, WORLD_PLAY_RADIUS);

    for (const c of this.world.colliders) {
      const dx = pos.x - c.x;
      const dz = pos.z - c.z;
      const dist = Math.hypot(dx, dz);
      const minD = c.radius + entityRadius;
      if (dist < minD && dist > 0.001) {
        const push = minD - dist;
        pos.x += (dx / dist) * push;
        pos.z += (dz / dist) * push;
        if (isCar) {
          this.carSpeed *= 0.65;
        }
      }
    }
  }

  private tick = () => {
    if (this.disposed) return;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    // 1. Update Atmosphere (Day vs Horror) with smooth exponential damping
    const targetSky = this.horrorMode ? _horrorSky : _daySky;
    _currentSky.lerp(targetSky, 1 - Math.exp(-3.2 * dt));
    (this.scene.background as THREE.Color).copy(_currentSky);
    this.fog.color.copy(_currentSky);
    this.fog.density = THREE.MathUtils.damp(this.fog.density, this.horrorMode ? 0.0175 : 0.0042, 3.2, dt);

    this.sunLight.intensity = THREE.MathUtils.damp(this.sunLight.intensity, this.horrorMode ? 0.28 : 1.85, 3.5, dt);
    this.hemiLight.intensity = THREE.MathUtils.damp(this.hemiLight.intensity, this.horrorMode ? 0.34 : 0.85, 3.5, dt);
    this.renderer.toneMappingExposure = THREE.MathUtils.damp(
      this.renderer.toneMappingExposure,
      this.horrorMode ? 0.92 : 1.08,
      3.5,
      dt
    );

    // 2. Player Physics (BMW Driving vs On-Foot Exploration)
    const { forward, backward, left, right, brake, boost } = this.inputs;

    if (this.mode === 'car') {
      const maxSpeed = boost ? 58 : 44; // ~160-208 km/h
      const accel = boost ? 32 : 21;
      const reverseMax = -16;

      if (forward) {
        this.carSpeed = Math.min(maxSpeed, this.carSpeed + accel * dt);
      } else if (backward) {
        if (this.carSpeed > 1) {
          this.carSpeed = Math.max(0, this.carSpeed - 38 * dt);
        } else {
          this.carSpeed = Math.max(reverseMax, this.carSpeed - 16 * dt);
        }
      } else {
        // Natural rolling drag
        this.carSpeed = THREE.MathUtils.damp(this.carSpeed, 0, 1.35, dt);
      }

      if (brake) {
        this.carSpeed = THREE.MathUtils.damp(this.carSpeed, 0, 6.5, dt);
      }

      const targetSteer = (left ? 1 : 0) - (right ? 1 : 0);
      this.steerAngle = THREE.MathUtils.damp(this.steerAngle, targetSteer * 0.44, 10, dt);

      // Steering turns the BMW proportional to forward/reverse speed
      const speedFactor = THREE.MathUtils.clamp(Math.abs(this.carSpeed) / 9, 0, 1);
      const turnDir = this.carSpeed >= -0.2 ? 1 : -1;
      const turnRate = brake ? 2.55 : 1.85;
      this.carRotY += this.steerAngle * turnRate * speedFactor * turnDir * dt;

      // Forward direction in Three.js (-Z local)
      const dirX = -Math.sin(this.carRotY);
      const dirZ = -Math.cos(this.carRotY);
      this.carPos.x += dirX * this.carSpeed * dt;
      this.carPos.z += dirZ * this.carSpeed * dt;

      this.resolveCollisions(this.carPos, 1.9, true);
      this.carPos.y = this.world.groundHeightAt(this.carPos.x, this.carPos.z);

      // Suspension pitch/roll & wheel animation
      const targetPitch = (forward ? -0.025 : backward || brake ? 0.032 : 0);
      const targetRoll = -this.steerAngle * speedFactor * 0.08;
      this.bodyPitch = THREE.MathUtils.damp(this.bodyPitch, targetPitch, 8, dt);
      this.bodyRoll = THREE.MathUtils.damp(this.bodyRoll, targetRoll, 8, dt);

      this.bmw.root.position.copy(this.carPos);
      this.bmw.root.rotation.set(this.bodyPitch, this.carRotY, this.bodyRoll, 'YXZ');
      this.bmw.frontLeftWheelPivot.rotation.y = this.steerAngle;
      this.bmw.frontRightWheelPivot.rotation.y = this.steerAngle;

      this.wheelSpin -= (this.carSpeed / 0.38) * dt;
      this.bmw.wheels.forEach((w) => {
        w.rotation.x = this.wheelSpin;
      });
      this.bmw.setBraking(brake || (backward && this.carSpeed >= -0.5));
    } else {
      // On-Foot Walking
      const turnInput = (left ? 1 : 0) - (right ? 1 : 0);
      this.footRotY += turnInput * 2.6 * dt;

      const moveInput = (forward ? 1 : 0) - (backward ? 0.65 : 0);
      const walkSpeed = boost ? 11.5 : 7.2;
      const dirX = -Math.sin(this.footRotY);
      const dirZ = -Math.cos(this.footRotY);
      this.footPos.x += dirX * moveInput * walkSpeed * dt;
      this.footPos.z += dirZ * moveInput * walkSpeed * dt;

      this.resolveCollisions(this.footPos, 0.75, false);
      this.footPos.y = this.world.groundHeightAt(this.footPos.x, this.footPos.z);

      this.character.root.position.copy(this.footPos);
      this.character.root.rotation.y = this.footRotY;

      if (Math.abs(moveInput) > 0.05) {
        this.walkPhase += dt * (boost ? 13 : 9);
        const swing = Math.sin(this.walkPhase) * 0.65;
        this.character.leftLeg.rotation.x = swing;
        this.character.rightLeg.rotation.x = -swing;
        this.character.leftArm.rotation.x = -swing * 0.7;
        this.character.rightArm.rotation.x = swing * 0.7;
      } else {
        this.character.leftLeg.rotation.x = THREE.MathUtils.damp(this.character.leftLeg.rotation.x, 0, 10, dt);
        this.character.rightLeg.rotation.x = THREE.MathUtils.damp(this.character.rightLeg.rotation.x, 0, 10, dt);
        this.character.leftArm.rotation.x = THREE.MathUtils.damp(this.character.leftArm.rotation.x, 0, 10, dt);
        this.character.rightArm.rotation.x = THREE.MathUtils.damp(this.character.rightArm.rotation.x, 0, 10, dt);
      }
    }

    const activePos = this.mode === 'car' ? this.carPos : this.footPos;
    const activeRotY = this.mode === 'car' ? this.carRotY : this.footRotY;

    // Follow sun shadow frustum around player
    this.sunLight.position.set(activePos.x + 65, activePos.y + 95, activePos.z + 55);
    this.sunLight.target.position.copy(activePos);

    // 3. Update World & Horror Entities
    this.world.update(elapsed);
    const horrorRes = this.horrorSystem.update(
      dt,
      elapsed,
      activePos.x,
      activePos.z,
      this.mode === 'car',
      Math.abs(this.carSpeed),
      this.world.groundHeightAt
    );

    if (horrorRes.damageDealt > 0) {
      this.health = Math.max(0, this.health - horrorRes.damageDealt);
      this.damageFlash = 1.0;
      this.shakeTimer = 0.35;
      this.audio.playHorrorHit();
      if (this.health <= 0) {
        this.resetVehicle('assam');
      }
    }
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.2);
    this.shakeTimer = Math.max(0, this.shakeTimer - dt);

    // 4. Smooth Remote Squadmate Interpolation
    for (const actor of this.remoteActors.values()) {
      const alpha = 1 - Math.exp(-10 * dt);
      if (actor.mode === 'car') {
        actor.car.root.visible = true;
        actor.character.root.visible = false;
        actor.car.root.position.x = THREE.MathUtils.lerp(actor.car.root.position.x, actor.targetX, alpha);
        actor.car.root.position.y = THREE.MathUtils.lerp(actor.car.root.position.y, actor.targetY, alpha);
        actor.car.root.position.z = THREE.MathUtils.lerp(actor.car.root.position.z, actor.targetZ, alpha);
        actor.car.root.rotation.y = lerpAngle(actor.car.root.rotation.y, actor.targetRotY, alpha);
        actor.label.position.set(actor.car.root.position.x, actor.car.root.position.y + 2.6, actor.car.root.position.z);
      } else {
        actor.car.root.visible = false;
        actor.character.root.visible = true;
        actor.character.root.position.x = THREE.MathUtils.lerp(actor.character.root.position.x, actor.targetX, alpha);
        actor.character.root.position.y = THREE.MathUtils.lerp(actor.character.root.position.y, actor.targetY, alpha);
        actor.character.root.position.z = THREE.MathUtils.lerp(actor.character.root.position.z, actor.targetZ, alpha);
        actor.character.root.rotation.y = lerpAngle(actor.character.root.rotation.y, actor.targetRotY, alpha);
        actor.label.position.set(
          actor.character.root.position.x,
          actor.character.root.position.y + 2.5,
          actor.character.root.position.z
        );
      }
    }

    // 5. Camera Choreography (Zero-GC damping + Dynamic Speed FOV)
    const speedKmh = Math.round(Math.abs(this.carSpeed) * 3.6);
    const targetFov = this.mode === 'car' ? 62 + Math.min(speedKmh / 180, 1) * 14 : 64;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();
    }

    const fwdX = -Math.sin(activeRotY);
    const fwdZ = -Math.cos(activeRotY);

    if (this.mode === 'car' && this.cameraPreset === 'hood') {
      _camDesired.set(activePos.x + fwdX * 0.35, activePos.y + 1.48, activePos.z + fwdZ * 0.35);
      _lookDesired.set(activePos.x + fwdX * 22, activePos.y + 1.15, activePos.z + fwdZ * 22);
      this.camCurrentPos.copy(_camDesired);
      this.camCurrentLook.copy(_lookDesired);
    } else if (this.cameraPreset === 'cinematic') {
      this.cinematicAngle += dt * 0.45;
      const dist = this.mode === 'car' ? 10.5 : 6.5;
      _camDesired.set(
        activePos.x + Math.cos(this.cinematicAngle) * dist,
        activePos.y + 4.2,
        activePos.z + Math.sin(this.cinematicAngle) * dist
      );
      _lookDesired.set(activePos.x, activePos.y + 1.2, activePos.z);
      this.camCurrentPos.lerp(_camDesired, 1 - Math.exp(-5 * dt));
      this.camCurrentLook.lerp(_lookDesired, 1 - Math.exp(-7 * dt));
    } else {
      const backDist = this.mode === 'car' ? 9.4 : 4.8;
      const camHeight = this.mode === 'car' ? 3.8 : 2.6;
      _camDesired.set(activePos.x - fwdX * backDist, activePos.y + camHeight, activePos.z - fwdZ * backDist);
      _lookDesired.set(activePos.x + fwdX * 6, activePos.y + 1.45, activePos.z + fwdZ * 6);
      this.camCurrentPos.lerp(_camDesired, 1 - Math.exp(-6.8 * dt));
      this.camCurrentLook.lerp(_lookDesired, 1 - Math.exp(-9 * dt));
    }

    this.camera.position.copy(this.camCurrentPos);
    if (this.shakeTimer > 0) {
      this.camera.position.x += (Math.random() - 0.5) * 0.35;
      this.camera.position.y += (Math.random() - 0.5) * 0.35;
    }
    this.camera.lookAt(this.camCurrentLook);

    // 6. Audio & Throttled React HUD / WebSocket Sync
    this.audio.update(
      speedKmh,
      this.mode === 'car',
      forward,
      this.horrorMode,
      horrorRes.nearestDist
    );

    const regionId = this.world.detectRegion(activePos.x, activePos.z);
    const regionName = BHARAT_REGIONS[regionId].name;

    this.callbacks.onSyncBroadcast({
      mode: this.mode,
      x: activePos.x,
      y: activePos.y,
      z: activePos.z,
      rotY: activeRotY,
      speed: speedKmh,
      headlights: this.headlightsOn,
      horrorMode: this.horrorMode,
      region: regionName,
    });

    const now = performance.now();
    if (now - this.hudLastEmit > 80) {
      this.hudLastEmit = now;
      const distToCar = Math.hypot(this.footPos.x - this.carPos.x, this.footPos.z - this.carPos.z);
      this.callbacks.onHudUpdate({
        speedKmh: this.mode === 'car' ? speedKmh : 0,
        x: Math.round(activePos.x),
        z: Math.round(activePos.z),
        regionId,
        regionName,
        mode: this.mode,
        horrorMode: this.horrorMode,
        horrorRadar: horrorRes.radar,
        nearestGhostDist: horrorRes.nearestDist !== null ? Math.round(horrorRes.nearestDist) : null,
        health: Math.round(this.health),
        headlightsOn: this.headlightsOn,
        cameraPreset: this.cameraPreset,
        canEnterCar: this.mode === 'foot' && distToCar <= 6.5,
        damageFlash: this.damageFlash,
      });
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.audio.dispose();
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}
