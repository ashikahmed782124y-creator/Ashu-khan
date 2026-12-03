import React, { useState } from 'react';
import { BHARAT_REGIONS, BMW_COLORS, RegionId } from '../game/types';

interface LobbyModalProps {
  initialName: string;
  initialColor: string;
  initialRegion: RegionId;
  initialRoomCode: string;
  onLaunch: (config: {
    name: string;
    color: string;
    region: RegionId;
    roomCode: string;
    horrorMode: boolean;
  }) => void;
}

export const LobbyModal: React.FC<LobbyModalProps> = ({
  initialName,
  initialColor,
  initialRegion,
  initialRoomCode,
  onLaunch,
}) => {
  const [name, setName] = useState(initialName);
  const [color, setColor] = useState(initialColor);
  const [region, setRegion] = useState<RegionId>(initialRegion);
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [startHorror, setStartHorror] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onLaunch({
      name: name.trim() || 'Driver',
      color,
      region,
      roomCode: roomCode.trim().toUpperCase() || initialRoomCode,
      horrorMode: startHorror,
    });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4">
      <form
        onSubmit={handleSubmit}
        className="hud-panel w-full max-w-2xl rounded-2xl p-6 sm:p-8 text-slate-100 shadow-2xl"
      >
        <div className="mb-6">
          <div className="text-xs font-medium text-amber-400 tracking-wide">
            Open-World Driving · Horror Survival · Live Squad
          </div>
          <h1 className="font-hud text-3xl sm:text-4xl font-bold tracking-tight text-white mt-1">
            Bharat Open World: BMW Horror &amp; Squad
          </h1>
          <p className="text-sm text-slate-300 mt-1.5">
            Drive your BMW M-Sport across Assam, Himalayas, Rajasthan, and Mumbai or step out on foot with friends.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
          <div>
            <label htmlFor="driver-name" className="block text-xs font-semibold text-slate-300 mb-1.5">
              Driver Callsign
            </label>
            <input
              id="driver-name"
              type="text"
              maxLength={18}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter your name"
              className="w-full rounded-xl bg-slate-900/90 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div>
            <label htmlFor="squad-code" className="block text-xs font-semibold text-slate-300 mb-1.5">
              Dost Squad Code
            </label>
            <input
              id="squad-code"
              type="text"
              maxLength={16}
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              placeholder="BHARAT-4821"
              className="w-full rounded-xl bg-slate-900/90 border border-white/15 px-3.5 py-2.5 text-sm font-mono-num text-emerald-300 placeholder-slate-500 focus:outline-none focus:border-emerald-400"
            />
          </div>
        </div>

        {/* BMW Color Selection */}
        <div className="mb-5">
          <div className="text-xs font-semibold text-slate-300 mb-2">BMW M-Sport Paint</div>
          <div className="flex flex-wrap gap-2.5">
            {BMW_COLORS.map((c) => {
              const selected = color === c.hex;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setColor(c.hex)}
                  className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                    selected
                      ? 'bg-slate-800 border-amber-400 text-white'
                      : 'bg-slate-900/70 border-white/10 text-slate-300 hover:border-white/30'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-sm border border-white/30 shrink-0"
                    style={{ backgroundColor: c.hex }}
                  />
                  <span>{c.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Region Spawn */}
        <div className="mb-6">
          <div className="text-xs font-semibold text-slate-300 mb-2">Starting Bharat Region</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(Object.keys(BHARAT_REGIONS) as RegionId[]).map((rid) => {
              const reg = BHARAT_REGIONS[rid];
              const active = region === rid;
              return (
                <button
                  key={rid}
                  type="button"
                  onClick={() => setRegion(rid)}
                  className={`text-left rounded-xl p-2.5 border transition-colors ${
                    active
                      ? 'bg-slate-800 border-amber-400 text-white'
                      : 'bg-slate-900/70 border-white/10 text-slate-300 hover:border-white/30'
                  }`}
                >
                  <div className="text-xs font-semibold truncate">{reg.name}</div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">{reg.subtitle}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-white/10">
          <div className="flex items-center gap-2 p-1 bg-slate-900/90 rounded-xl border border-white/10 self-start">
            <button
              type="button"
              onClick={() => setStartHorror(false)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                !startHorror ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              Day Cruise
            </button>
            <button
              type="button"
              onClick={() => setStartHorror(true)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                startHorror ? 'bg-red-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              Horror Night
            </button>
          </div>

          <button
            type="submit"
            className="px-7 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-hud font-bold text-base tracking-wide transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Enter Bharat World
          </button>
        </div>

        <div className="mt-4 text-[11px] text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
          <span>WASD / Arrows: Drive or Walk</span>
          <span aria-hidden="true">·</span>
          <span>Shift: Nitro Boost</span>
          <span aria-hidden="true">·</span>
          <span>Space: Handbrake</span>
          <span aria-hidden="true">·</span>
          <span>F: Exit / Enter Car</span>
          <span aria-hidden="true">·</span>
          <span>H: Horror Mode</span>
          <span aria-hidden="true">·</span>
          <span>E: Horn (Stuns Ghosts)</span>
        </div>
      </form>
    </div>
  );
};
