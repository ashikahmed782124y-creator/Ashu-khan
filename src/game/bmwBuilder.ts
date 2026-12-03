import * as THREE from 'three';

export interface BmwVehicleRig {
  root: THREE.Group;
  bodyMaterial: THREE.MeshPhysicalMaterial;
  frontLeftWheelPivot: THREE.Group;
  frontRightWheelPivot: THREE.Group;
  wheels: THREE.Group[];
  headlightSpots: THREE.SpotLight[];
  headlightLensMat: THREE.MeshStandardMaterial;
  tailLightMat: THREE.MeshStandardMaterial;
  lightCones: THREE.Mesh[];
  setColor: (hex: string) => void;
  setHeadlights: (on: boolean) => void;
  setBraking: (braking: boolean) => void;
}

export interface CharacterRig {
  root: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  flashlightSpot: THREE.SpotLight;
  setFlashlight: (on: boolean) => void;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 12, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.36)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let sharedShadowTexture: THREE.CanvasTexture | null = null;
function getContactShadowTexture(): THREE.CanvasTexture {
  if (!sharedShadowTexture) {
    sharedShadowTexture = createContactShadowTexture();
  }
  return sharedShadowTexture;
}

function createAlloyWheel(): THREE.Group {
  const wheel = new THREE.Group();

  // Tire (rubber)
  const tireGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 22);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x11151d,
    roughness: 0.85,
    metalness: 0.08,
  });
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  wheel.add(tire);

  // Alloy rim drum
  const rimGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.29, 16);
  rimGeo.rotateZ(Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.24,
    metalness: 0.88,
  });
  const rim = new THREE.Mesh(rimGeo, rimMat);
  wheel.add(rim);

  // M-Sport Brake Caliper (subtle blue inner accent)
  const caliperGeo = new THREE.BoxGeometry(0.14, 0.16, 0.14);
  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    roughness: 0.35,
    metalness: 0.6,
  });
  const caliper = new THREE.Mesh(caliperGeo, caliperMat);
  caliper.position.set(0, 0.08, -0.06);
  wheel.add(caliper);

  // Spokes (3 crossed spokes)
  const spokeMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.28,
    metalness: 0.85,
  });
  for (let i = 0; i < 5; i++) {
    const spokeGeo = new THREE.BoxGeometry(0.31, 0.04, 0.44);
    const spoke = new THREE.Mesh(spokeGeo, spokeMat);
    spoke.rotation.x = (i * Math.PI) / 5;
    wheel.add(spoke);
  }

  return wheel;
}

export function buildBmwVehicle(initialColorHex = '#1d4ed8', isLocalPlayer = true): BmwVehicleRig {
  const root = new THREE.Group();

  // Soft contact shadow directly under car
  const shadowGeo = new THREE.PlaneGeometry(3.2, 5.6);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.65,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.position.y = 0.025;
  root.add(shadowPlane);

  // 1. Sculpted Coupé Lower Chassis (Extruded side profile)
  const bodyProfile = new THREE.Shape();
  bodyProfile.moveTo(-2.22, 0.26); // Front splitter tip
  bodyProfile.lineTo(-2.25, 0.52); // Front bumper nose
  bodyProfile.lineTo(-2.05, 0.78); // Hood lip
  bodyProfile.lineTo(-0.85, 0.92); // Hood base / windshield start
  bodyProfile.lineTo(-0.22, 1.38); // Windshield top
  bodyProfile.lineTo(0.85, 1.36);  // Roofline
  bodyProfile.lineTo(1.75, 0.96);  // Fastback rear glass
  bodyProfile.lineTo(2.22, 0.92);  // Trunk deck
  bodyProfile.lineTo(2.26, 0.56);  // Rear bumper
  bodyProfile.lineTo(2.15, 0.28);  // Rear diffuser
  bodyProfile.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(bodyProfile, {
    depth: 1.88,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 3,
  });
  bodyGeo.translate(0, 0, -0.94);
  bodyGeo.rotateY(Math.PI / 2); // Orient car forward along -Z

  const bodyMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initialColorHex),
    metalness: 0.76,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMaterial);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  root.add(bodyMesh);

  // 2. Carbon Fiber Lower Aero Skirt & Diffuser
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.62,
    metalness: 0.25,
  });
  const aeroUnderGeo = new THREE.BoxGeometry(2.04, 0.14, 4.62);
  const aeroUnder = new THREE.Mesh(aeroUnderGeo, carbonMat);
  aeroUnder.position.set(0, 0.28, 0);
  aeroUnder.castShadow = true;
  root.add(aeroUnder);

  // 3. Tinted Greenhouse Glass Canopy
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1322,
    roughness: 0.08,
    metalness: 0.15,
    clearcoat: 1.0,
    opacity: 0.92,
    transparent: true,
  });
  const cabinGlassGeo = new THREE.BoxGeometry(1.72, 0.42, 2.05);
  const cabinGlass = new THREE.Mesh(cabinGlassGeo, glassMat);
  cabinGlass.position.set(0, 1.14, 0.22);
  root.add(cabinGlass);

  // Front raked windshield overlay
  const windshieldGeo = new THREE.BoxGeometry(1.66, 0.04, 0.92);
  const windshield = new THREE.Mesh(windshieldGeo, glassMat);
  windshield.position.set(0, 1.13, -0.58);
  windshield.rotation.x = 0.56;
  root.add(windshield);

  // 4. Signature BMW Twin Kidney Grille (Front -Z)
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.18,
    metalness: 0.95,
  });
  const grilleSlatsMat = new THREE.MeshStandardMaterial({
    color: 0x090d16,
    roughness: 0.7,
    metalness: 0.3,
  });
  [-0.22, 0.22].forEach((gx) => {
    const surround = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.07), chromeMat);
    surround.position.set(gx, 0.58, -2.29);
    root.add(surround);

    const inner = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.085), grilleSlatsMat);
    inner.position.set(gx, 0.58, -2.295);
    root.add(inner);
  });

  // 5. M-Sport Tricolor Accent on Front Grille & Side Skirts
  const mColors = [0x38bdf8, 0x1d4ed8, 0xef4444];
  mColors.forEach((col, idx) => {
    const stripeMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.3 });
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.09), stripeMat);
    stripe.position.set(-0.34 + idx * 0.035, 0.58, -2.298);
    root.add(stripe);
  });

  // 6. Twin Angel-Eye LED Headlights
  const headlightLensMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: new THREE.Color(0xbae6fd),
    emissiveIntensity: 0.7,
    roughness: 0.1,
    metalness: 0.2,
  });

  const headlightSpots: THREE.SpotLight[] = [];
  const lightCones: THREE.Mesh[] = [];
  const coneGeo = new THREE.ConeGeometry(2.6, 16, 18, 1, true);
  coneGeo.translate(0, -8, 0);
  coneGeo.rotateX(-Math.PI / 2);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  [-0.68, 0.68].forEach((hx) => {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.1), headlightLensMat);
    housing.position.set(hx, 0.65, -2.26);
    root.add(housing);

    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(hx, 0.65, -2.35);
    cone.visible = false;
    root.add(cone);
    lightCones.push(cone);

    if (isLocalPlayer) {
      const spot = new THREE.SpotLight(0xf0f9ff, 0, 58, Math.PI / 5.2, 0.48, 1.3);
      spot.position.set(hx, 0.72, -2.28);
      const target = new THREE.Object3D();
      target.position.set(hx * 0.6, 0.1, -24);
      root.add(target);
      spot.target = target;
      root.add(spot);
      headlightSpots.push(spot);
    }
  });

  // 7. L-Shaped Rear Tail Lights & Dual Exhaust Tips
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: new THREE.Color(0xef4444),
    emissiveIntensity: 0.6,
    roughness: 0.2,
  });
  [-0.68, 0.68].forEach((tx) => {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.08), tailLightMat);
    tail.position.set(tx, 0.72, 2.28);
    root.add(tail);
  });

  [-0.58, -0.44, 0.44, 0.58].forEach((ex) => {
    const tip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.14, 12),
      chromeMat
    );
    tip.rotation.x = Math.PI / 2;
    tip.position.set(ex, 0.26, 2.31);
    root.add(tip);
  });

  // 8. Carbon Trunk Lip Spoiler
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.07, 0.24), carbonMat);
  spoiler.position.set(0, 0.99, 2.15);
  spoiler.rotation.x = -0.14;
  root.add(spoiler);

  // 9. Side Mirrors
  [-1.04, 1.04].forEach((mx) => {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.22), bodyMaterial);
    mirror.position.set(mx, 0.96, -0.62);
    root.add(mirror);
  });

  // 10. Four Articulated Alloy Wheels
  const frontLeftWheelPivot = new THREE.Group();
  frontLeftWheelPivot.position.set(-0.98, 0.38, -1.38);
  const flWheel = createAlloyWheel();
  frontLeftWheelPivot.add(flWheel);
  root.add(frontLeftWheelPivot);

  const frontRightWheelPivot = new THREE.Group();
  frontRightWheelPivot.position.set(0.98, 0.38, -1.38);
  const frWheel = createAlloyWheel();
  frontRightWheelPivot.add(frWheel);
  root.add(frontRightWheelPivot);

  const rearLeftWheel = createAlloyWheel();
  rearLeftWheel.position.set(-0.98, 0.38, 1.38);
  root.add(rearLeftWheel);

  const rearRightWheel = createAlloyWheel();
  rearRightWheel.position.set(0.98, 0.38, 1.38);
  root.add(rearRightWheel);

  const wheels = [flWheel, frWheel, rearLeftWheel, rearRightWheel];

  return {
    root,
    bodyMaterial,
    frontLeftWheelPivot,
    frontRightWheelPivot,
    wheels,
    headlightSpots,
    headlightLensMat,
    tailLightMat,
    lightCones,
    setColor(hex: string) {
      bodyMaterial.color.set(hex);
    },
    setHeadlights(on: boolean) {
      headlightLensMat.emissiveIntensity = on ? 2.8 : 0.45;
      headlightSpots.forEach((s) => {
        s.intensity = on ? 42 : 0;
      });
      lightCones.forEach((c) => {
        c.visible = on;
      });
    },
    setBraking(braking: boolean) {
      tailLightMat.emissiveIntensity = braking ? 2.8 : 0.65;
    },
  };
}

export function buildCharacterRig(accentHex = '#f97316', isLocalPlayer = true): CharacterRig {
  const root = new THREE.Group();

  // Contact shadow
  const shadowGeo = new THREE.PlaneGeometry(1.1, 1.1);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    })
  );
  shadow.position.y = 0.02;
  root.add(shadow);

  const jacketMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    roughness: 0.55,
    metalness: 0.15,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.78,
    metalness: 0.05,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xd99b72,
    roughness: 0.65,
    metalness: 0.05,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.85,
  });

  // Legs (pivoted at hip y = 0.82)
  const makeLeg = (x: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.82, 0);
    const legMesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.72, 0.24), pantsMat);
    legMesh.position.y = -0.36;
    legMesh.castShadow = true;
    pivot.add(legMesh);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.3), bootMat);
    boot.position.set(0, -0.75, -0.03);
    pivot.add(boot);
    return pivot;
  };
  const leftLeg = makeLeg(-0.15);
  const rightLeg = makeLeg(0.15);
  root.add(leftLeg, rightLeg);

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.66, 0.32), jacketMat);
  torso.position.y = 1.15;
  torso.castShadow = true;
  root.add(torso);

  // Chest tactical strap
  const strap = new THREE.Mesh(
    new THREE.BoxGeometry(0.58, 0.12, 0.34),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 })
  );
  strap.position.y = 1.15;
  root.add(strap);

  // Head + Hair/Visor
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), skinMat);
  head.position.y = 1.68;
  head.castShadow = true;
  root.add(head);

  const hair = new THREE.Mesh(
    new THREE.BoxGeometry(0.39, 0.15, 0.4),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 })
  );
  hair.position.set(0, 1.83, 0.01);
  root.add(hair);

  // Arms (pivoted at shoulder y = 1.42)
  const makeArm = (x: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 1.42, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.56, 0.2), jacketMat);
    sleeve.position.y = -0.26;
    sleeve.castShadow = true;
    pivot.add(sleeve);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.14, 0.16), skinMat);
    hand.position.y = -0.58;
    pivot.add(hand);
    return pivot;
  };
  const leftArm = makeArm(-0.39);
  const rightArm = makeArm(0.39);
  root.add(leftArm, rightArm);

  // Held Flashlight on right hand
  const torch = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.05, 0.22, 10),
    new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.8, roughness: 0.3 })
  );
  torch.rotation.x = Math.PI / 2;
  torch.position.set(0, -0.58, -0.14);
  rightArm.add(torch);

  const flashlightSpot = new THREE.SpotLight(0xfef3c7, 0, 42, Math.PI / 5, 0.5, 1.4);
  if (isLocalPlayer) {
    flashlightSpot.position.set(0.39, 1.25, -0.35);
    const target = new THREE.Object3D();
    target.position.set(0.39, 0.6, -16);
    root.add(target);
    flashlightSpot.target = target;
    root.add(flashlightSpot);
  }

  return {
    root,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    flashlightSpot,
    setFlashlight(on: boolean) {
      flashlightSpot.intensity = on ? 30 : 0;
    },
  };
}
