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
}

const SPEED_OPTIONS = [0.1, 0.25, 0.5, 1, 2, 4];

const EVENT_BADGE_COLORS: Record<SimEvent['category'], string> = {
  cpu: 'border-blue-500/40 bg-blue-500/10 text-blue-200 hover:bg-blue-500/20',
  tx: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20',
  rx: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20',
  irq: 'border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20',
  error: 'border-rose-500/50 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25',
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
}: TimelineControlsProps) {
  const maxTick = Math.max(1, totalTicks - 1);
  const progressPct = (tick / maxTick) * 100;

  return (
    <section className="sticky top-[57px] z-30 rounded-xl border border-slate-700/80 bg-slate-900/95 backdrop-blur-md p-3 shadow-lg space-y-2.5">
      {/* Row 1: playback controls + active narration */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onReset}
            className="rounded-lg border border-slate-700 bg-slate-800/80 p-1.5 text-slate-300 hover:text-white hover:border-slate-500 transition"
            title={tr(PLATFORM_STRINGS.reset, locale)}
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onStepBit(-1)}
            className="rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1.5 text-xs font-mono text-slate-300 hover:text-white hover:border-slate-500 transition flex items-center gap-0.5"
            title="-1 bit (-16 ticks)"
          >
            <SkipBack className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">1b</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeTick(Math.max(0, tick - 1))}
            className="rounded-lg border border-slate-700 bg-slate-800/80 p-1.5 text-slate-300 hover:text-white hover:border-slate-500 transition"
            title="-1 tick"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition border ${
              isPlaying
                ? 'border-amber-400/60 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                : 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100 hover:bg-cyan-500/30 shadow-[0_0_12px_rgba(34,211,238,0.2)]'
            }`}
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{tr(isPlaying ? PLATFORM_STRINGS.pause : PLATFORM_STRINGS.play, locale)}</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeTick(Math.min(maxTick, tick + 1))}
            className="rounded-lg border border-slate-700 bg-slate-800/80 p-1.5 text-slate-300 hover:text-white hover:border-slate-500 transition"
            title="+1 tick"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onStepBit(1)}
            className="rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1.5 text-xs font-mono text-slate-300 hover:text-white hover:border-slate-500 transition flex items-center gap-0.5"
            title="+1 bit (+16 ticks)"
          >
            <span className="hidden sm:inline">1b</span>
            <SkipForward className="h-3.5 w-3.5" />
          </button>

          <div className="ml-1 flex items-center rounded-lg border border-slate-700/80 bg-slate-950/70 p-0.5">
            {SPEED_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => onChangeSpeed(opt)}
                className={`rounded px-1.5 py-0.5 text-[11px] font-mono transition ${
                  speed === opt
                    ? 'bg-cyan-500/25 text-cyan-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt}×
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono">
          <span className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-cyan-300">
            {tr(PLATFORM_STRINGS.tick, locale)} {tick}/{maxTick}
          </span>
          <span className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-slate-300">
            {bitTimeLabel}
          </span>
        </div>
      </div>

      {/* Row 2: Scrubber with phase spans */}
      <div className="space-y-1">
        <div className="relative h-6 w-full rounded-md overflow-hidden border border-slate-700/80 bg-slate-950 flex items-center">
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
                    opacity: isCurrent ? 0.55 : 0.22,
                  }}
                  className="h-full border-r border-slate-950/80 flex items-center justify-center overflow-hidden transition-opacity"
                  title={`${tr(phase.label, locale)} (${phase.startTick}–${phase.endTick})`}
                >
                  {widthPct >= 5.5 && (
                    <span className="text-[9px] font-mono font-semibold text-white/90 truncate px-0.5 select-none">
                      {phase.shortLabel}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          {/* Progress edge line */}
          <div
            className="absolute top-0 bottom-0 left-0 bg-cyan-400/10 pointer-events-none border-r border-cyan-300/70"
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
            className="timeline-slider relative z-10 h-6 w-full m-0"
          />
        </div>

        {/* Clickable milestone chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold shrink-0 mr-1">
            {tr(PLATFORM_STRINGS.milestones, locale)}:
          </span>
          {events.map((ev) => {
            const isNear = Math.abs(tick - ev.tick) <= 2;
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => onChangeTick(ev.tick)}
                className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-mono transition ${
                  EVENT_BADGE_COLORS[ev.category]
                } ${isNear ? 'ring-1 ring-white/70 font-semibold' : ''}`}
                title={`Tick ${ev.tick}: ${tr(ev.description, locale)}`}
              >
                {tr(ev.shortLabel, locale)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Row 3: Live Narration Banner */}
      <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
        <span className="text-xs font-semibold text-cyan-300 shrink-0">{headline}</span>
        <span className="hidden sm:inline text-slate-700">|</span>
        <span className="text-xs text-slate-300 leading-snug">{detail}</span>
      </div>
    </section>
  );
}
