import * as THREE from 'three';
import { RegionId } from './types';

export interface WorldCollider {
  x: number;
  z: number;
  radius: number;
}

export interface BharatWorld {
  group: THREE.Group;
  colliders: WorldCollider[];
  streetLampMaterials: THREE.MeshStandardMaterial[];
  waterMesh: THREE.Mesh;
  groundHeightAt: (x: number, z: number) => number;
  detectRegion: (x: number, z: number) => RegionId;
  setHorrorNight: (horror: boolean) => void;
  update: (elapsed: number) => void;
}

export const WORLD_PLAY_RADIUS = 245;

export function groundHeightAt(x: number, z: number): number {
  // Keep main cross-highways and central roundabout flat for smooth high-speed driving
  const distToNSRoad = Math.abs(x);
  const distToEWRoad = Math.abs(z);
  const distToCenter = Math.hypot(x, z);

  const roadMaskNS = THREE.MathUtils.smoothstep(distToNSRoad, 11, 24);
  const roadMaskEW = THREE.MathUtils.smoothstep(distToEWRoad, 11, 24);
  const centerMask = THREE.MathUtils.smoothstep(distToCenter, 22, 36);
  const flatMask = Math.min(roadMaskNS, roadMaskEW, centerMask);

  let h = 0;

  // Himalayan foothills in the north (z < -85)
  if (z < -85) {
    const t = Math.min(1, (-85 - z) / 140);
    const ridges = Math.sin(x * 0.045) * Math.cos(z * 0.045) * 4.5 + Math.sin(x * 0.09 + z * 0.06) * 2.2;
    h += t * (5.5 + ridges);
  }
  // Assam rolling tea hills in SE (x > 18, z > 22)
  else if (x > 18 && z > 22 && x < 120) {
    h += (Math.sin(x * 0.06) * Math.cos(z * 0.06) + 0.8) * 1.8;
  }
  // Rajasthan sand dunes in West (x < -75)
  else if (x < -75) {
    h += (Math.sin(x * 0.05 + z * 0.03) + 0.6) * 2.1;
  }

  // Dip for Brahmaputra river channel around z = 95 (bridge spans across x = -14..14)
  const riverDist = Math.abs(z - 95);
  if (riverDist < 22 && distToNSRoad > 11) {
    const dip = (1 - riverDist / 22) * -2.2;
    return dip;
  }

  // Arabian Sea coast in far East (x > 135)
  if (x > 135 && distToEWRoad > 11) {
    return -1.8;
  }

  return h * flatMask;
}

export function detectRegion(x: number, z: number): RegionId {
  if (z < -75) return 'himalayas';
  if (x < -75) return 'rajasthan';
  if (x > 95) return 'mumbai';
  return 'assam';
}

function createAsphaltTexture(maxAnisotropy: number, vertical: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1e2430';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle aggregate grain
  for (let i = 0; i < 1400; i++) {
    const gx = Math.random() * 256;
    const gy = Math.random() * 256;
    const v = 24 + Math.floor(Math.random() * 26);
    ctx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
    ctx.fillRect(gx, gy, 2, 2);
  }

  // Shoulder amber edge stripes & center dashed white markings
  if (vertical) {
    ctx.fillStyle = '#d97706';
    ctx.fillRect(10, 0, 5, 256);
    ctx.fillRect(241, 0, 5, 256);

    ctx.fillStyle = '#e2e8f0';
    for (let y = 16; y < 256; y += 64) {
      ctx.fillRect(125, y, 6, 34);
    }
  } else {
    ctx.fillStyle = '#d97706';
    ctx.fillRect(0, 10, 256, 5);
    ctx.fillRect(0, 241, 256, 5);

    ctx.fillStyle = '#e2e8f0';
    for (let x = 16; x < 256; x += 64) {
      ctx.fillRect(x, 125, 34, 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createGroundDetailTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const alpha = 0.04 + Math.random() * 0.08;
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(0,0,0,${alpha})` : `rgba(255,255,255,${alpha})`;
    ctx.fillRect(x, y, 3, 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function buildBharatWorld(renderer: THREE.WebGLRenderer): BharatWorld {
  const group = new THREE.Group();
  const colliders: WorldCollider[] = [];
  const streetLampMaterials: THREE.MeshStandardMaterial[] = [];
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  // 1. Sculpted Multi-Region Terrain Mesh with Vertex Colors
  const terrainSize = 640;
  const segs = 128;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const cAssam = new THREE.Color('#1f5133');
  const cTea = new THREE.Color('#2d6a3e');
  const cHimalaya = new THREE.Color('#cbd5e1');
  const cRock = new THREE.Color('#475569');
  const cThar = new THREE.Color('#c2955b');
  const cMumbai = new THREE.Color('#334155');
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const vy = groundHeightAt(vx, vz);
    posAttr.setY(i, vy);

    if (vz < -85) {
      const snowBlend = THREE.MathUtils.clamp((vy - 1.5) / 6, 0, 1);
      tmpColor.copy(cRock).lerp(cHimalaya, snowBlend);
    } else if (xInRajasthan(vx)) {
      tmpColor.copy(cThar);
    } else if (vx > 110) {
      tmpColor.copy(cMumbai);
    } else {
      const teaPatch = (Math.sin(vx * 0.08) + Math.cos(vz * 0.08)) * 0.5 + 0.5;
      tmpColor.copy(cAssam).lerp(cTea, teaPatch * 0.7);
    }

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: createGroundDetailTexture(maxAniso),
    roughness: 0.92,
    metalness: 0.02,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 2. Cross-Bharat Expressways + Central Roundabout (y = 0.04 to prevent Z-fighting)
  const nsTex = createAsphaltTexture(maxAniso, true);
  nsTex.repeat.set(1, 28);
  const nsRoad = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 490),
    new THREE.MeshStandardMaterial({
      map: nsTex,
      roughness: 0.78,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  nsRoad.rotation.x = -Math.PI / 2;
  nsRoad.position.y = 0.04;
  nsRoad.receiveShadow = true;
  group.add(nsRoad);

  const ewTex = createAsphaltTexture(maxAniso, false);
  ewTex.repeat.set(28, 1);
  const ewRoad = new THREE.Mesh(
    new THREE.PlaneGeometry(490, 16),
    new THREE.MeshStandardMaterial({
      map: ewTex,
      roughness: 0.78,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  ewRoad.rotation.x = -Math.PI / 2;
  ewRoad.position.y = 0.05;
  ewRoad.receiveShadow = true;
  group.add(ewRoad);

  // Central Bharat Roundabout Plaza
  const plaza = new THREE.Mesh(
    new THREE.CylinderGeometry(24, 24, 0.08, 40),
    new THREE.MeshStandardMaterial({ color: 0x263042, roughness: 0.75, metalness: 0.1 })
  );
  plaza.position.y = 0.02;
  plaza.receiveShadow = true;
  group.add(plaza);

  // 3. Water Surface (Brahmaputra River & Arabian Sea)
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x0c4a6e,
    roughness: 0.16,
    metalness: 0.25,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
    transparent: true,
    opacity: 0.88,
  });
  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(640, 640), waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = -0.65;
  group.add(waterMesh);

  // 4. Central Bharat Junction Monument (0, 0) - Composite 5-part Landmark
  const monument = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.72, metalness: 0.08 });
  const bronzeMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.3, metalness: 0.85 });

  const base1 = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 6.2, 0.7, 24), stoneMat);
  base1.position.y = 0.35;
  base1.castShadow = true;
  base1.receiveShadow = true;
  monument.add(base1);

  const base2 = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.4, 0.7, 24), stoneMat);
  base2.position.y = 1.05;
  base2.castShadow = true;
  monument.add(base2);

  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.25, 7.2, 16), stoneMat);
  pillar.position.y = 4.9;
  pillar.castShadow = true;
  monument.add(pillar);

  const chakraRing = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.16, 12, 28), bronzeMat);
  chakraRing.position.y = 9.5;
  chakraRing.castShadow = true;
  monument.add(chakraRing);

  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.4, 12), bronzeMat);
  spire.position.y = 11.4;
  monument.add(spire);

  group.add(monument);
  colliders.push({ x: 0, z: 0, radius: 6.2 });

  // 5. ASSAM & NORTH-EAST: Brahmaputra Steel Truss Bridge (x=0, z=95) + Chang Ghar Huts
  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set(0, 0, 95);
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.42, metalness: 0.65 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8, metalness: 0.1 });

  const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(17.5, 0.5, 44), deckMat);
  bridgeDeck.position.y = 0.1;
  bridgeDeck.receiveShadow = true;
  bridgeGroup.add(bridgeDeck);

  [-8.4, 8.4].forEach((bx) => {
    // Truss posts & arch top beams
    for (let pz = -18; pz <= 18; pz += 9) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.55, 6.2, 0.55), steelMat);
      post.position.set(bx, 3.1, pz);
      post.castShadow = true;
      bridgeGroup.add(post);
    }
    const topChord = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.6, 38), steelMat);
    topChord.position.set(bx, 6.1, 0);
    topChord.castShadow = true;
    bridgeGroup.add(topChord);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.1, 44), steelMat);
    rail.position.set(bx, 0.8, 0);
    bridgeGroup.add(rail);
  });

  // Overhead cross trusses
  for (let pz = -18; pz <= 18; pz += 9) {
    const cross = new THREE.Mesh(new THREE.BoxGeometry(17.2, 0.5, 0.5), steelMat);
    cross.position.set(0, 6.1, pz);
    bridgeGroup.add(cross);
  }
  group.add(bridgeGroup);

  // Assam Chang Ghar Bamboo Stilt Houses
  const bambooMat = new THREE.MeshStandardMaterial({ color: 0xa16207, roughness: 0.85, metalness: 0.05 });
  const thatchMat = new THREE.MeshStandardMaterial({ color: 0x713f12, roughness: 0.95 });
  const hutSpots = [
    { x: 26, z: 36, rot: -0.4 },
    { x: 42, z: 54, rot: -0.9 },
    { x: -30, z: 52, rot: 0.5 },
  ];
  hutSpots.forEach((hs) => {
    const hut = new THREE.Group();
    hut.position.set(hs.x, groundHeightAt(hs.x, hs.z), hs.z);
    hut.rotation.y = hs.rot;

    // 4 stilts
    [
      [-2.2, -1.8],
      [2.2, -1.8],
      [-2.2, 1.8],
      [2.2, 1.8],
    ].forEach(([sx, sz]) => {
      const stilt = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.6, 8), bambooMat);
      stilt.position.set(sx, 0.8, sz);
      stilt.castShadow = true;
      hut.add(stilt);
    });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.25, 4.6), bambooMat);
    floor.position.y = 1.6;
    hut.add(floor);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.4, 3.8), bambooMat);
    cabin.position.y = 2.9;
    cabin.castShadow = true;
    hut.add(cabin);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.1, 2.1, 4), thatchMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 5.1;
    roof.castShadow = true;
    hut.add(roof);

    group.add(hut);
    colliders.push({ x: hs.x, z: hs.z, radius: 3.4 });
  });

  // 6. RAJASTHAN THAR HIGHWAY: Sandstone Fort Gateway (x = -125, z = 0) + Dhaba
  const fortGroup = new THREE.Group();
  fortGroup.position.set(-125, 0, 0);
  const sandstoneMat = new THREE.MeshStandardMaterial({ color: 0xc26d3a, roughness: 0.82, metalness: 0.05 });
  const domeMat = new THREE.MeshStandardMaterial({ color: 0xe7c296, roughness: 0.65, metalness: 0.1 });

  [-11.5, 11.5].forEach((fz) => {
    const bastion = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.9, 13, 10), sandstoneMat);
    bastion.position.set(0, 6.5, fz);
    bastion.castShadow = true;
    bastion.receiveShadow = true;
    fortGroup.add(bastion);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.3, 14, 12, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
    dome.position.set(0, 13.0, fz);
    fortGroup.add(dome);

    colliders.push({ x: -125, z: fz, radius: 3.8 });
  });

  // High Arch Bridge across road (plenty of clearance: y = 9.5)
  const archSpan = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.4, 22), sandstoneMat);
  archSpan.position.set(0, 10.8, 0);
  archSpan.castShadow = true;
  fortGroup.add(archSpan);

  for (let cz = -9; cz <= 9; cz += 4.5) {
    const merlon = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.6), domeMat);
    merlon.position.set(2.1, 13.0, cz);
    fortGroup.add(merlon);
  }
  group.add(fortGroup);

  // 7. HIMALAYAN PASS: Monastery Stupa Gate (x = 0, z = -125) + Snow Peaks
  const gateGroup = new THREE.Group();
  gateGroup.position.set(0, 0, -125);
  const monasteryRed = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.72 });
  const monasteryWhite = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.78 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.25, metalness: 0.88 });

  [-11, 11].forEach((gx) => {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(3.8, 10.5, 3.8), monasteryWhite);
    tower.position.set(gx, 5.25, 0);
    tower.castShadow = true;
    gateGroup.add(tower);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(4.1, 1.2, 4.1), monasteryRed);
    trim.position.set(gx, 9.6, 0);
    gateGroup.add(trim);

    const spire = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3.2, 8), goldMat);
    spire.position.set(gx, 12.1, 0);
    gateGroup.add(spire);

    colliders.push({ x: gx, z: -125, radius: 2.8 });
  });

  const lintel = new THREE.Mesh(new THREE.BoxGeometry(22, 2.2, 3.2), monasteryRed);
  lintel.position.set(0, 9.5, 0);
  lintel.castShadow = true;
  gateGroup.add(lintel);
  group.add(gateGroup);

  // Towering perimeter Himalayan & Eastern mountain peaks
  const peakMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 });
  const snowCapMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2;
    const dist = 258 + (i % 3) * 18;
    const px = Math.cos(angle) * dist;
    const pz = Math.sin(angle) * dist;
    if (px > 150 && Math.abs(pz) < 90) continue; // Keep ocean horizon open in Mumbai east

    const peakGroup = new THREE.Group();
    const h = pz < 0 ? 48 + (i % 4) * 14 : 26 + (i % 3) * 8;
    const r = 28 + (i % 3) * 7;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), peakMat);
    cone.position.y = h * 0.5 - 2;
    peakGroup.add(cone);

    if (pz < 40) {
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.44, h * 0.42, 7), snowCapMat);
      cap.position.y = h * 0.78 - 2;
      peakGroup.add(cap);
    }
    peakGroup.position.set(px, 0, pz);
    group.add(peakGroup);
  }

  // 8. MUMBAI COASTAL EXPRESS: Sea-Link Twin Pylon Cable-Stayed Bridge (x = 148, z = 0)
  const seaLink = new THREE.Group();
  seaLink.position.set(148, 0, 0);
  const pylonMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.2 });
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.75 });

  [-11.5, 11.5].forEach((pz) => {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(2.2, 26, 2.2), pylonMat);
    pylon.position.set(0, 12.5, pz);
    pylon.castShadow = true;
    seaLink.add(pylon);
    colliders.push({ x: 148, z: pz, radius: 2.0 });

    // Diagonal stay cables
    [-24, -15, -8, 8, 15, 24].forEach((cx) => {
      const len = Math.hypot(cx, 22);
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, len, 6), cableMat);
      cable.position.set(cx * 0.5, 12, pz);
      cable.rotation.z = Math.atan2(cx, 22);
      seaLink.add(cable);
    });
  });

  const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8, 25), pylonMat);
  crossBeam.position.set(0, 22, 0);
  seaLink.add(crossBeam);
  group.add(seaLink);

  // Mumbai Skyline Towers in East Quadrant
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.65 });
  const mumbaiTowers = [
    { x: 122, z: -48, h: 36, w: 11 },
    { x: 132, z: 54, h: 44, w: 13 },
    { x: 165, z: -64, h: 32, w: 12 },
    { x: 185, z: 62, h: 48, w: 14 },
  ];
  mumbaiTowers.forEach((mt) => {
    const bldg = new THREE.Mesh(new THREE.BoxGeometry(mt.w, mt.h, mt.w), towerMat);
    bldg.position.set(mt.x, mt.h * 0.5 - 1, mt.z);
    bldg.castShadow = true;
    group.add(bldg);
    colliders.push({ x: mt.x, z: mt.z, radius: mt.w * 0.62 });
  });

  // 9. Street Lamps along Highways (Multi-part + emissive bulbs that light up in Horror Mode)
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8, roughness: 0.35 });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: new THREE.Color(0xf59e0b),
    emissiveIntensity: 0.15,
    roughness: 0.2,
  });
  streetLampMaterials.push(bulbMat);

  for (let d = -200; d <= 200; d += 40) {
    if (Math.abs(d) < 30) continue;
    // Along N-S road
    const lx = d > 0 ? 10.2 : -10.2;
    const lampNS = createStreetLamp(poleMat, bulbMat, d > 0 ? -1 : 1, 'x');
    lampNS.position.set(lx, 0, d);
    group.add(lampNS);

    // Along E-W road
    const lz = d > 0 ? 10.2 : -10.2;
    const lampEW = createStreetLamp(poleMat, bulbMat, d > 0 ? -1 : 1, 'z');
    lampEW.position.set(d, 0, lz);
    group.add(lampEW);
  }

  // 10. Instanced Trees across Assam & Himalayas (Zero individual draw-call bloat)
  const treeCount = 160;
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 3.2, 7);
  trunkGeo.translate(0, 1.6, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 });

  const canopyGeo = new THREE.ConeGeometry(2.3, 5.2, 8);
  canopyGeo.translate(0, 4.8, 0);
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
  trunks.castShadow = true;
  canopies.castShadow = true;

  const dummy = new THREE.Object3D();
  const cGreen1 = new THREE.Color('#166534');
  const cGreen2 = new THREE.Color('#15803d');
  const cPineSnow = new THREE.Color('#335c4d');
  let placed = 0;
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  while (placed < treeCount) {
    const tx = (rand() - 0.5) * 440;
    const tz = (rand() - 0.5) * 440;
    // Skip roads, roundabout, desert dunes, and sea
    if (Math.abs(tx) < 18 || Math.abs(tz) < 18) continue;
    if (Math.hypot(tx, tz) < 34) continue;
    if (tx < -70 && tz > -65) continue; // Rajasthan desert
    if (tx > 115) continue; // Mumbai sea
    if (Math.abs(tz - 95) < 22) continue; // River channel

    const ty = groundHeightAt(tx, tz);
    const scale = 0.85 + rand() * 0.45; // ±15-20% variation
    dummy.position.set(tx, ty, tz);
    dummy.rotation.y = rand() * Math.PI * 2;
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();

    trunks.setMatrixAt(placed, dummy.matrix);
    canopies.setMatrixAt(placed, dummy.matrix);

    if (tz < -80) {
      canopies.setColorAt(placed, cPineSnow);
    } else {
      canopies.setColorAt(placed, rand() > 0.5 ? cGreen1 : cGreen2);
    }
    placed++;
  }
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  canopies.computeBoundingSphere();
  group.add(trunks, canopies);

  return {
    group,
    colliders,
    streetLampMaterials,
    waterMesh,
    groundHeightAt,
    detectRegion,
    setHorrorNight(horror: boolean) {
      streetLampMaterials.forEach((m) => {
        m.emissiveIntensity = horror ? 2.6 : 0.15;
      });
      waterMat.color.setHex(horror ? 0x041524 : 0x0c4a6e);
    },
    update(elapsed: number) {
      chakraRing.rotation.y = elapsed * 0.45;
    },
  };
}

function xInRajasthan(x: number): boolean {
  return x < -75;
}

function createStreetLamp(
  poleMat: THREE.MeshStandardMaterial,
  bulbMat: THREE.MeshStandardMaterial,
  armDir: number,
  axis: 'x' | 'z'
): THREE.Group {
  const lamp = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 6.2, 8), poleMat);
  pole.position.y = 3.1;
  lamp.add(pole);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(axis === 'x' ? 1.8 : 0.14, 0.14, axis === 'z' ? 1.8 : 0.14), poleMat);
  arm.position.set(axis === 'x' ? armDir * 0.85 : 0, 6.1, axis === 'z' ? armDir * 0.85 : 0);
  lamp.add(arm);

  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, 0.45), bulbMat);
  bulb.position.set(axis === 'x' ? armDir * 1.65 : 0, 5.95, axis === 'z' ? armDir * 1.65 : 0);
  lamp.add(bulb);

  return lamp;
}
