import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { PLATFORM_STRINGS, tr, type Locale } from '../i18n';
import type { PhaseSpan, SimEvent } from '../types';

interface TimelineControlsProps {
  tick: number;
  totalTicks: number;
  isPlaying: boolean;
  speed: number;
  phases: PhaseSpan[];
  events: SimEvent[];
  headline: string;
  detail: string;
  bitTimeLabel: string;
  locale: Locale;
  onChangeTick: (nextTick: number) => void;
  onTogglePlay: () => void;
  onReset: () => void;
  onChangeSpeed: (speed: number) => void;
  onStepBit: (deltaBits: number) => void;
  stepLabel?: string;
  stepTooltip?: { minus: string; plus: string };
}

const SPEED_OPTIONS = [0.1, 0.25, 0.5, 1, 2, 4];

const EVENT_BADGE_COLORS: Record<SimEvent['category'], string> = {
  cpu: 'border-blue-300 bg-blue-100/75 text-blue-800 hover:bg-blue-100',
  tx: 'border-orange-300 bg-[#FDEBD6] text-orange-800 hover:bg-orange-200/70',
  rx: 'border-emerald-300 bg-emerald-100/75 text-emerald-800 hover:bg-emerald-100',
  irq: 'border-amber-300 bg-amber-100/80 text-amber-900 hover:bg-amber-200/70',
  error: 'border-rose-300 bg-rose-100/80 text-rose-800 hover:bg-rose-200/70',
};

export function TimelineControls({
  tick,
  totalTicks,
  isPlaying,
  speed,
  phases,
  events,
  headline,
  detail,
  bitTimeLabel,
  locale,
  onChangeTick,
  onTogglePlay,
  onReset,
  onChangeSpeed,
  onStepBit,
  stepLabel = '1b',
  stepTooltip = { minus: '-1 bit (-16 ticks)', plus: '+1 bit (+16 ticks)' },
}: TimelineControlsProps) {
  const maxTick = Math.max(1, totalTicks - 1);
  const progressPct = (tick / maxTick) * 100;

  return (
    <section className="sticky top-[59px] z-30 rounded-xl border border-[#D2C8B8] bg-[#F3EFE8]/95 backdrop-blur-md p-3 shadow-sm space-y-2.5">
      {/* Row 1: playback controls + active readout */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onReset}
            className="rounded-lg border border-[#C9BFAE] bg-[#EBE5DC] p-1.5 text-stone-700 hover:text-stone-950 hover:border-stone-400 transition"
            title={tr(PLATFORM_STRINGS.reset, locale)}
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onStepBit(-1)}
            className="rounded-lg border border-[#C9BFAE] bg-[#EBE5DC] px-2.5 py-1.5 text-xs font-mono font-semibold text-stone-700 hover:text-stone-950 hover:border-stone-400 transition flex items-center gap-0.5"
            title={stepTooltip.minus}
          >
            <SkipBack className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{stepLabel}</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeTick(Math.max(0, tick - 1))}
            className="rounded-lg border border-[#C9BFAE] bg-[#EBE5DC] p-1.5 text-stone-700 hover:text-stone-950 hover:border-stone-400 transition"
            title="-1 tick"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-[13px] font-bold transition border shadow-xs ${
              isPlaying
                ? 'border-amber-500 bg-amber-100 text-amber-900 hover:bg-amber-200/80'
                : 'border-orange-600 bg-orange-600 text-white hover:bg-orange-700'
            }`}
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            <span>{tr(isPlaying ? PLATFORM_STRINGS.pause : PLATFORM_STRINGS.play, locale)}</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeTick(Math.min(maxTick, tick + 1))}
            className="rounded-lg border border-[#C9BFAE] bg-[#EBE5DC] p-1.5 text-stone-700 hover:text-stone-950 hover:border-stone-400 transition"
            title="+1 tick"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onStepBit(1)}
            className="rounded-lg border border-[#C9BFAE] bg-[#EBE5DC] px-2.5 py-1.5 text-xs font-mono font-semibold text-stone-700 hover:text-stone-950 hover:border-stone-400 transition flex items-center gap-0.5"
            title={stepTooltip.plus}
          >
            <span className="hidden sm:inline">{stepLabel}</span>
            <SkipForward className="h-3.5 w-3.5" />
          </button>

          <div className="ml-1 flex items-center rounded-lg border border-[#D2C8B8] bg-[#E5DFD4] p-0.5">
            {SPEED_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => onChangeSpeed(opt)}
                className={`rounded px-2 py-1 text-xs font-mono font-semibold transition ${
                  speed === opt
                    ? 'bg-orange-600 text-white shadow-xs'
                    : 'text-stone-700 hover:text-stone-950'
                }`}
              >
                {opt}×
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 text-[13px] font-mono">
          <span className="rounded-md border border-orange-300 bg-[#FDEBD6] px-2.5 py-1 font-bold text-orange-800">
            {tr(PLATFORM_STRINGS.tick, locale)} {tick}/{maxTick}
          </span>
          <span className="rounded-md border border-[#D2C8B8] bg-[#EBE5DC] px-2.5 py-1 font-semibold text-stone-700">
            {bitTimeLabel}
          </span>
        </div>
      </div>

      {/* Row 2: Scrubber with phase spans + milestones */}
      <div className="space-y-1.5">
        <div className="relative h-7 w-full rounded-md overflow-hidden border border-[#C9BFAE] bg-[#E5DFD4] flex items-center">
          <div className="absolute inset-0 flex">
            {phases.map((phase) => {
              const spanLen = phase.endTick - phase.startTick + 1;
              const widthPct = (spanLen / totalTicks) * 100;
              const isCurrent = tick >= phase.startTick && tick <= phase.endTick;
              return (
                <div
                  key={phase.id}
                  style={{
                    width: `${widthPct}%`,
                    backgroundColor: phase.color,
                    opacity: isCurrent ? 0.52 : 0.22,
                  }}
                  className="h-full border-r border-[#F3EFE8]/80 flex items-center justify-center overflow-hidden transition-opacity"
                  title={`${tr(phase.label, locale)} (${phase.startTick}–${phase.endTick})`}
                >
                  {widthPct >= 5.5 && (
                    <span className="text-[11px] font-mono font-bold text-stone-950 truncate px-0.5 select-none">
                      {phase.shortLabel}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div
            className="absolute top-0 bottom-0 left-0 bg-orange-600/14 pointer-events-none border-r-2 border-orange-600/80"
            style={{ width: `${progressPct}%` }}
          />
          <input
            type="range"
            min={0}
            max={maxTick}
            step={1}
            value={tick}
            onChange={(e) => onChangeTick(Number(e.target.value))}
            aria-label="Timeline scrubber"
            className="timeline-slider relative z-10 h-7 w-full m-0"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="text-[11px] uppercase tracking-wider text-stone-600 font-bold shrink-0 mr-0.5">
            {tr(PLATFORM_STRINGS.milestones, locale)}:
          </span>
          {events.map((ev) => {
            const isNear = Math.abs(tick - ev.tick) <= 2;
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => onChangeTick(ev.tick)}
                className={`shrink-0 rounded-md border px-2.5 py-0.5 text-xs font-mono font-semibold transition ${
                  EVENT_BADGE_COLORS[ev.category]
                } ${isNear ? 'ring-2 ring-orange-500/60 font-bold' : ''}`}
                title={`Tick ${ev.tick}: ${tr(ev.description, locale)}`}
              >
                {tr(ev.shortLabel, locale)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Row 3: Live Narration Banner */}
      <div className="rounded-lg border border-orange-300/80 bg-[#FDEBD6]/75 px-3.5 py-2 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2.5">
        <span className="text-[13.5px] font-bold text-orange-800 shrink-0">{headline}</span>
        <span className="hidden sm:inline text-orange-400">|</span>
        <span className="text-[13.5px] text-stone-800 leading-snug">{detail}</span>
      </div>
    </section>
  );
}
