import React, { useState } from 'react';
import { Copy, Check, Users, X } from 'lucide-react';
import { SquadMember } from '../game/types';

interface SquadInviteModalProps {
  currentRoomCode: string;
  members: SquadMember[];
  connected: boolean;
  onJoinRoom: (newCode: string) => void;
  onClose: () => void;
}

export const SquadInviteModal: React.FC<SquadInviteModalProps> = ({
  currentRoomCode,
  members,
  connected,
  onJoinRoom,
  onClose,
}) => {
  const [joinCode, setJoinCode] = useState('');
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);

  const inviteUrl = `${window.location.origin}${window.location.pathname}?squad=${encodeURIComponent(currentRoomCode)}`;

  const handleCopy = async (text: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 1800);
    } catch {
      // Fallback ignored
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (!cleaned) return;
    onJoinRoom(cleaned);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="hud-panel w-full max-w-md rounded-2xl p-5 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-400" />
            <h2 className="font-hud text-xl font-bold text-white">Dost Squad Room</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close squad modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 mb-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
            <span>Active Squad Code</span>
            <span className={connected ? 'text-emerald-400' : 'text-amber-400'}>
              {connected ? 'Live Sync Active' : 'Connecting...'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono-num text-xl font-bold text-white tracking-wider">
              {currentRoomCode}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleCopy(currentRoomCode, 'code')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-medium whitespace-nowrap"
              >
                {copiedType === 'code' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedType === 'code' ? 'Copied' : 'Copy Code'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleCopy(inviteUrl, 'link')}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap"
              >
                {copiedType === 'link' ? 'Link Copied' : 'Copy Link'}
              </button>
            </div>
          </div>
        </div>

        <form onSubmit={handleJoinSubmit} className="mb-4">
          <label htmlFor="join-squad-input" className="block text-xs font-semibold text-slate-300 mb-1.5">
            Join Friend&apos;s Squad Code
          </label>
          <div className="flex gap-2">
            <input
              id="join-squad-input"
              type="text"
              maxLength={16}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="e.g. BHARAT-9021"
              className="flex-1 rounded-xl bg-slate-900/90 border border-white/15 px-3 py-2 text-sm font-mono-num text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold whitespace-nowrap"
            >
              Join Squad
            </button>
          </div>
        </form>

        <div>
          <div className="text-xs font-semibold text-slate-300 mb-2">
            Connected Drivers ({members.length})
          </div>
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {members.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between rounded-lg bg-slate-900/70 border border-white/10 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: m.color || '#1d4ed8' }}
                  />
                  <span className="font-semibold text-white truncate">{m.name}</span>
                </div>
                <span className="text-slate-400 whitespace-nowrap shrink-0">
                  {m.region} · {m.mode === 'car' ? 'BMW' : 'On Foot'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
