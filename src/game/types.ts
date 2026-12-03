export type RegionId = 'assam' | 'himalayas' | 'rajasthan' | 'mumbai';

export type PlayerMode = 'car' | 'foot';

export type CameraPreset = 'chase' | 'hood' | 'cinematic';

export type HorrorRadarLevel = 'safe' | 'nearby' | 'danger';

export interface RegionInfo {
  id: RegionId;
  name: string;
  subtitle: string;
  spawnX: number;
  spawnZ: number;
  spawnRotY: number;
  accentColor: string;
}

export const BHARAT_REGIONS: Record<RegionId, RegionInfo> = {
  assam: {
    id: 'assam',
    name: 'Assam & North-East',
    subtitle: 'Tea Gardens & Brahmaputra Bridge',
    spawnX: 0,
    spawnZ: 18,
    spawnRotY: Math.PI,
    accentColor: '#10b981',
  },
  himalayas: {
    id: 'himalayas',
    name: 'Himalayan Pass',
    subtitle: 'Snow Peaks & Monastery Gate',
    spawnX: 0,
    spawnZ: -155,
    spawnRotY: Math.PI,
    accentColor: '#38bdf8',
  },
  rajasthan: {
    id: 'rajasthan',
    name: 'Rajasthan Thar Highway',
    subtitle: 'Sand Dunes & Sandstone Fort',
    spawnX: -155,
    spawnZ: 0,
    spawnRotY: Math.PI / 2,
    accentColor: '#f59e0b',
  },
  mumbai: {
    id: 'mumbai',
    name: 'Mumbai Coastal Express',
    subtitle: 'Arabian Sea-Link & Skyline',
    spawnX: 165,
    spawnZ: 0,
    spawnRotY: -Math.PI / 2,
    accentColor: '#06b6d4',
  },
};

export const BMW_COLORS = [
  { id: 'san-marino', label: 'M-Sport Blue', hex: '#1d4ed8' },
  { id: 'alpine-white', label: 'Alpine White', hex: '#e2e8f0' },
  { id: 'sakhir-orange', label: 'Sakhir Orange', hex: '#ea580c' },
  { id: 'isle-green', label: 'Isle of Man Green', hex: '#047857' },
  { id: 'obsidian-black', label: 'Frozen Black', hex: '#1e293b' },
];

export interface SquadMember {
  id: string;
  name: string;
  color: string;
  mode: PlayerMode;
  x: number;
  y: number;
  z: number;
  rotY: number;
  speed: number;
  headlights: boolean;
  horrorMode: boolean;
  region: string;
}

export interface SquadPingEvent {
  playerId: string;
  name: string;
  x: number;
  z: number;
  region: string;
  timestamp: number;
}

export interface GameHudSnapshot {
  speedKmh: number;
  x: number;
  z: number;
  regionId: RegionId;
  regionName: string;
  mode: PlayerMode;
  horrorMode: boolean;
  horrorRadar: HorrorRadarLevel;
  nearestGhostDist: number | null;
  health: number;
  headlightsOn: boolean;
  cameraPreset: CameraPreset;
  canEnterCar: boolean;
  damageFlash: number;
}

export interface InputControlsState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  brake: boolean;
  boost: boolean;
}
