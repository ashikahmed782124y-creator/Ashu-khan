import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Compass,
  Gamepad2,
  Lightbulb,
  MapPin,
  RotateCcw,
  Skull,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BharatGameEngine } from './game/BharatGameEngine';
import { SquadSocketClient } from './game/squadClient';
import {
  BHARAT_REGIONS,
  BMW_COLORS,
  GameHudSnapshot,
  InputControlsState,
  RegionId,
  SquadMember,
  SquadPingEvent,
} from './game/types';
import { LobbyModal } from './components/LobbyModal';
import { SquadInviteModal } from './components/SquadInviteModal';
import { TouchControls } from './components/TouchControls';

function getInitialRoomCode(): string {
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get('squad');
  if (fromUrl) {
    return fromUrl.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16) || 'BHARAT-4821';
  }
  const randomNum = Math.floor(1000 + Math.random() * 9000);
  return `BHARAT-${randomNum}`;
}

function getOrCreatePlayerId(): string {
  const key = 'bharat_player_id';
  try {
    const existing = sessionStorage.getItem(key);
    if (existing) return existing;
    const id = `drv-${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(key, id);
    return id;
  } catch {
    return `drv-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BharatGameEngine | null>(null);
  const squadClientRef = useRef<SquadSocketClient | null>(null);

  const [playerId] = useState<string>(() => getOrCreatePlayerId());
  const [driverName, setDriverName] = useState('Aarav');
  const [carColor, setCarColor] = useState(BMW_COLORS[0].hex);
  const [roomCode, setRoomCode] = useState<string>(() => getInitialRoomCode());
  const [inLobby, setInLobby] = useState(true);
  const [squadModalOpen, setSquadModalOpen] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [squadCollapsed, setSquadCollapsed] = useState(false);
  const [touchEnabled, setTouchEnabled] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
  );
  const [muted, setMuted] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [copiedToast, setCopiedToast] = useState(false);
  const [squadMembers, setSquadMembers] = useState<SquadMember[]>([]);
  const [latestPing, setLatestPing] = useState<SquadPingEvent | null>(null);

  const [hud, setHud] = useState<GameHudSnapshot>({
    speedKmh: 0,
    x: 0,
    z: 18,
    regionId: 'assam',
    regionName: 'Assam & North-East',
    mode: 'car',
    horrorMode: false,
    horrorRadar: 'safe',
    nearestGhostDist: null,
    health: 100,
    headlightsOn: false,
    cameraPreset: 'chase',
    canEnterCar: false,
    damageFlash: 0,
  });

  // Mount Three.js Engine + WebSocket Client once
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const squadClient = new SquadSocketClient({
      onRosterChange: (members, activeCode) => {
        setSquadMembers(members);
        setRoomCode(activeCode);
        engineRef.current?.syncSquadRoster(members);
      },
      onMemberUpdate: (member) => {
        setSquadMembers((prev) => {
          const exists = prev.some((m) => m.id === member.id);
          if (!exists) return [...prev, member];
          return prev.map((m) => (m.id === member.id ? member : m));
        });
        engineRef.current?.updateRemoteMember(member);
      },
      onPing: (ping) => {
        setLatestPing(ping);
      },
      onConnectionChange: (connected) => {
        setWsConnected(connected);
      },
    });
    squadClientRef.current = squadClient;

    const engine = new BharatGameEngine(
      container,
      {
        onHudUpdate: (snapshot) => {
          setHud(snapshot);
        },
        onSyncBroadcast: (payload) => {
          squadClient.sendState(payload);
        },
        onContextLost: (lost) => {
          setContextLost(lost);
        },
      },
      carColor,
      playerId
    );
    engineRef.current = engine;

    return () => {
      squadClient.dispose();
      engine.dispose();
      squadClientRef.current = null;
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerId]);

  // Clear ping toast after 4 seconds
  useEffect(() => {
    if (!latestPing) return;
    const t = window.setTimeout(() => setLatestPing(null), 4000);
    return () => window.clearTimeout(t);
  }, [latestPing]);

  // Keyboard Controls
  useEffect(() => {
    const handleKey = (e: KeyboardEvent, down: boolean) => {
      if (inLobby || squadModalOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }

      const engine = engineRef.current;
      if (!engine) return;
      engine.audio.unlock();

      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          engine.inputs.forward = down;
          break;
        case 'KeyS':
        case 'ArrowDown':
          engine.inputs.backward = down;
          break;
        case 'KeyA':
        case 'ArrowLeft':
          engine.inputs.left = down;
          break;
        case 'KeyD':
        case 'ArrowRight':
          engine.inputs.right = down;
          break;
        case 'Space':
          e.preventDefault();
          engine.inputs.brake = down;
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          engine.inputs.boost = down;
          break;
        case 'KeyF':
          if (down && !e.repeat) engine.toggleCarFoot();
          break;
        case 'KeyH':
          if (down && !e.repeat) engine.toggleHorrorMode();
          break;
        case 'KeyL':
          if (down && !e.repeat) engine.toggleHeadlights();
          break;
        case 'KeyE':
          if (down && !e.repeat) engine.triggerHorn();
          break;
        case 'KeyC':
          if (down && !e.repeat) engine.cycleCameraPreset();
          break;
        case 'KeyR':
          if (down && !e.repeat) engine.resetVehicle();
          break;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => handleKey(e, true);
    const onKeyUp = (e: KeyboardEvent) => handleKey(e, false);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [inLobby, squadModalOpen]);

  const handleLaunchGame = useCallback(
    (config: { name: string; color: string; region: RegionId; roomCode: string; horrorMode: boolean }) => {
      setDriverName(config.name);
      setCarColor(config.color);
      setRoomCode(config.roomCode);
      setInLobby(false);

      const engine = engineRef.current;
      if (engine) {
        engine.audio.unlock();
        engine.setCarColor(config.color);
        engine.teleportToRegion(config.region);
        engine.toggleHorrorMode(config.horrorMode);
      }

      squadClientRef.current?.connect(config.roomCode, playerId, config.name, config.color);
    },
    [playerId]
  );

  const handleJoinSquadRoom = useCallback(
    (newCode: string) => {
      setRoomCode(newCode);
      squadClientRef.current?.connect(newCode, playerId, driverName, carColor);
    },
    [playerId, driverName, carColor]
  );

  const handleCopySquadCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedToast(true);
      setTimeout(() => setCopiedToast(false), 1800);
    } catch {
      // Ignore
    }
  };

  const handleTouchControlChange = useCallback((key: keyof InputControlsState, active: boolean) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.audio.unlock();
    engine.inputs[key] = active;
  }, []);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    engineRef.current?.audio.setMuted(next);
  };

  const radarColor =
    hud.horrorRadar === 'danger'
      ? 'text-red-400'
      : hud.horrorRadar === 'nearby'
      ? 'text-amber-300'
      : 'text-emerald-400';

  const radarLabel = !hud.horrorMode
    ? 'Daylight Safe'
    : hud.horrorRadar === 'danger'
    ? `DANGER (${hud.nearestGhostDist ?? 0}m)`
    : hud.horrorRadar === 'nearby'
    ? `Entity Nearby (${hud.nearestGhostDist ?? 0}m)`
    : 'Mist Clear';

  return (
    <div className="relative w-full h-dvh overflow-hidden bg-slate-950 select-none">
      {/* Dedicated WebGL Mount Container (never unmounted on React state changes) */}
      <div ref={canvasMountRef} className="fixed inset-0 z-0" />

      {/* Horror Damage Vignette */}
      {hud.damageFlash > 0.02 && (
        <div
          className="fixed inset-0 z-10 pointer-events-none"
          style={{
            background: `radial-gradient(circle, transparent 42%, rgba(220, 38, 38, ${
              Math.min(0.65, hud.damageFlash * 0.65)
            }) 100%)`,
          }}
        />
      )}

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-6 text-center">
          <div className="hud-panel rounded-2xl p-6 max-w-sm">
            <h2 className="font-hud text-xl font-bold text-white">Graphics Context Paused</h2>
            <p className="text-sm text-slate-300 mt-2">
              Your browser paused WebGL rendering. Reload the tab to resume Bharat Open World.
            </p>
          </div>
        </div>
      )}

      {/* IN-GAME HUD */}
      {!inLobby && (
        <>
          {/* TOP BAR CORNERS */}
          <div className="fixed top-3 left-3 right-3 z-20 flex items-start justify-between gap-3 pointer-events-none">
            {/* TOP-LEFT: Region Info + Collapsible Dost Squad */}
            <div className="flex flex-col gap-2 pointer-events-auto max-w-[235px]">
              <div className="hud-panel rounded-xl px-3.5 py-2.5">
                <div className="text-[11px] font-medium text-amber-300 truncate">
                  Region: {hud.regionName}
                </div>
                <div className="font-hud text-base font-bold text-white leading-tight mt-0.5">
                  {hud.mode === 'car' ? 'BMW M-Sport' : 'On Foot'} · {hud.horrorMode ? 'Horror Night' : 'Day Mode'}
                </div>
                <div className="font-mono-num text-[11px] text-slate-400 mt-0.5">
                  X: {hud.x} · Z: {hud.z}
                </div>
              </div>

              <div className="hud-panel rounded-xl p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSquadCollapsed((s) => !s)}
                    className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:text-emerald-300 whitespace-nowrap"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Dost Squad ({squadMembers.length || 1})</span>
                    {squadCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSquadModalOpen(true)}
                    className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold whitespace-nowrap shrink-0"
                  >
                    + Dost Bulayo
                  </button>
                </div>

                {!squadCollapsed && (
                  <div className="mt-2 space-y-1.5">
                    <div className="space-y-1 max-h-24 overflow-y-auto">
                      {(squadMembers.length > 0
                        ? squadMembers
                        : [{ id: playerId, name: driverName, color: carColor, mode: hud.mode, region: hud.regionName } as SquadMember]
                      ).map((m) => (
                        <div key={m.id} className="flex items-center justify-between text-[11px] text-slate-200">
                          <span className="truncate font-medium">
                            {m.name} {m.id === playerId ? '(You)' : ''}
                          </span>
                          <span className="text-slate-400 whitespace-nowrap ml-2">
                            {m.mode === 'car' ? 'BMW' : 'Foot'}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="flex gap-1.5 pt-1 border-t border-white/10">
                      <button
                        type="button"
                        onClick={handleCopySquadCode}
                        className="flex-1 py-1 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-medium text-slate-200 whitespace-nowrap truncate"
                      >
                        {copiedToast ? 'Code Copied' : `Copy ${roomCode}`}
                      </button>
                      <button
                        type="button"
                        onClick={() => squadClientRef.current?.sendPing(hud.x, hud.z, hud.regionName)}
                        title="Ping location to squad"
                        className="py-1 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-medium text-amber-300 whitespace-nowrap"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* TOP-RIGHT: Speedometer, Health & Horror Radar */}
            <div className="flex flex-col items-end gap-2 pointer-events-auto">
              <div className="hud-panel rounded-xl px-4 py-2.5 text-right min-w-[152px]">
                <div className="font-hud text-3xl font-bold text-cyan-300 font-mono-num leading-none">
                  {hud.speedKmh} <span className="text-xs text-slate-400 font-sans">KM/H</span>
                </div>
                <div className={`text-[11px] font-semibold mt-1.5 ${radarColor}`}>
                  Radar: {radarLabel}
                </div>
                {hud.horrorMode && (
                  <div className="mt-1.5">
                    <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                      <span>Health</span>
                      <span className="font-mono-num">{hud.health}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-800 rounded-sm overflow-hidden">
                      <div
                        className="h-full bg-red-500 transition-all duration-150"
                        style={{ width: `${hud.health}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {hud.canEnterCar && (
                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleCarFoot()}
                  className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shadow-lg whitespace-nowrap"
                >
                  Enter BMW (F)
                </button>
              )}

              {latestPing && (
                <div className="hud-panel rounded-xl px-3 py-2 text-xs text-amber-200 max-w-[220px]">
                  {latestPing.name} pinged {latestPing.region} ({Math.round(latestPing.x)}, {Math.round(latestPing.z)})
                </div>
              )}
            </div>
          </div>

          {/* TOUCH CONTROLS (Mobile / Optional on Desktop) */}
          {touchEnabled && <TouchControls onControlChange={handleTouchControlChange} />}

          {/* COLLAPSIBLE BOTTOM CONTROL DOCK */}
          <div
            className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center w-auto max-w-[95vw] transition-transform duration-200"
            style={{
              transform: `translate(-50%, ${dockCollapsed ? 'calc(100% - 34px)' : '0px'})`,
            }}
          >
            <button
              type="button"
              onClick={() => setDockCollapsed((c) => !c)}
              className="hud-panel px-3.5 py-1 rounded-t-xl border-b-0 text-[11px] font-medium text-slate-300 hover:text-white flex items-center gap-1.5 whitespace-nowrap"
            >
              {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>{dockCollapsed ? 'Show Controls' : 'Hide Controls'}</span>
            </button>

            <div className="hud-panel rounded-2xl px-3 py-2 flex items-center gap-1.5 overflow-x-auto max-w-full">
              <button
                type="button"
                onClick={() => engineRef.current?.toggleHorrorMode()}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                  hud.horrorMode
                    ? 'bg-red-600 border-red-400 text-white'
                    : 'bg-slate-900/90 border-white/10 text-red-300 hover:border-red-400/50'
                }`}
              >
                <Skull className="w-3.5 h-3.5" />
                <span>{hud.horrorMode ? 'Horror: ON' : 'Horror: OFF'}</span>
              </button>

              <button
                type="button"
                onClick={() => engineRef.current?.toggleCarFoot()}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/10 text-xs font-semibold text-amber-300 whitespace-nowrap shrink-0"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>{hud.mode === 'car' ? 'Car Se Bahar (F)' : 'Enter BMW (F)'}</span>
              </button>

              <button
                type="button"
                onClick={() => engineRef.current?.toggleHeadlights()}
                className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 ${
                  hud.headlightsOn
                    ? 'bg-sky-600/80 border-sky-400 text-white'
                    : 'bg-slate-900/90 border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                <Lightbulb className="w-3.5 h-3.5" />
                <span>Lights</span>
              </button>

              <button
                type="button"
                onClick={() => engineRef.current?.triggerHorn()}
                className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/10 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0"
              >
                <span>Horn (E)</span>
              </button>

              <button
                type="button"
                onClick={() => engineRef.current?.cycleCameraPreset()}
                className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/10 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0"
              >
                <Camera className="w-3.5 h-3.5" />
                <span className="capitalize">{hud.cameraPreset}</span>
              </button>

              <div className="flex items-center gap-1 bg-slate-900/90 border border-white/10 rounded-xl px-2 py-1 shrink-0">
                <Compass className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <select
                  aria-label="Jump to Bharat Region"
                  value={hud.regionId}
                  onChange={(e) => engineRef.current?.teleportToRegion(e.target.value as RegionId)}
                  className="bg-transparent text-xs font-semibold text-slate-200 focus:outline-none cursor-pointer pr-1"
                >
                  {(Object.keys(BHARAT_REGIONS) as RegionId[]).map((rid) => (
                    <option key={rid} value={rid} className="bg-slate-900 text-white">
                      {BHARAT_REGIONS[rid].name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => engineRef.current?.resetVehicle()}
                title="Reset vehicle to road (R)"
                className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/10 text-xs font-semibold text-slate-300 hover:text-white whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>

              <button
                type="button"
                onClick={() => setTouchEnabled((t) => !t)}
                title="Toggle on-screen touch pedals"
                className={`p-2 rounded-xl border text-xs shrink-0 ${
                  touchEnabled
                    ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                    : 'bg-slate-900/90 border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                <Gamepad2 className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className="p-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/10 text-slate-300 hover:text-white shrink-0"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </>
      )}

      {/* LOBBY MODAL */}
      {inLobby && (
        <LobbyModal
          initialName={driverName}
          initialColor={carColor}
          initialRegion="assam"
          initialRoomCode={roomCode}
          onLaunch={handleLaunchGame}
        />
      )}

      {/* DOST SQUAD INVITE MODAL */}
      {squadModalOpen && (
        <SquadInviteModal
          currentRoomCode={roomCode}
          members={squadMembers}
          connected={wsConnected}
          onJoinRoom={handleJoinSquadRoom}
          onClose={() => setSquadModalOpen(false)}
        />
      )}
    </div>
  );
}
