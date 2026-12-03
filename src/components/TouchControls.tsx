import React from 'react';
import { ChevronLeft, ChevronRight, ChevronUp, ChevronDown } from 'lucide-react';
import { InputControlsState } from '../game/types';

interface TouchControlsProps {
  onControlChange: (key: keyof InputControlsState, active: boolean) => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({ onControlChange }) => {
  const bindTouch = (key: keyof InputControlsState) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setAttribute('data-active', 'true');
      onControlChange(key, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setAttribute('data-active', 'false');
      onControlChange(key, false);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.currentTarget.setAttribute('data-active', 'false');
      onControlChange(key, false);
    },
    onPointerLeave: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.currentTarget.setAttribute('data-active', 'false');
      onControlChange(key, false);
    },
  });

  return (
    <div className="fixed bottom-24 left-4 right-4 z-20 flex items-end justify-between pointer-events-none">
      {/* Left / Right Steering */}
      <div className="flex items-center gap-3 pointer-events-auto">
        <button
          type="button"
          aria-label="Steer Left"
          className="touch-btn w-14 h-14 rounded-2xl flex items-center justify-center text-white"
          {...bindTouch('left')}
        >
          <ChevronLeft className="w-7 h-7" />
        </button>
        <button
          type="button"
          aria-label="Steer Right"
          className="touch-btn w-14 h-14 rounded-2xl flex items-center justify-center text-white"
          {...bindTouch('right')}
        >
          <ChevronRight className="w-7 h-7" />
        </button>
      </div>

      {/* Brake / Accelerate */}
      <div className="flex items-center gap-3 pointer-events-auto">
        <button
          type="button"
          aria-label="Brake or Reverse"
          className="touch-btn w-14 h-14 rounded-2xl flex flex-col items-center justify-center text-red-300"
          {...bindTouch('backward')}
        >
          <ChevronDown className="w-6 h-6" />
          <span className="text-[10px] font-semibold leading-none">REV</span>
        </button>
        <button
          type="button"
          aria-label="Accelerate"
          className="touch-btn w-16 h-16 rounded-2xl flex flex-col items-center justify-center text-emerald-300"
          {...bindTouch('forward')}
        >
          <ChevronUp className="w-7 h-7" />
          <span className="text-[10px] font-semibold leading-none">GAS</span>
        </button>
      </div>
    </div>
  );
};
