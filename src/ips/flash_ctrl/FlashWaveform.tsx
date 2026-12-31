import { useRef, type MouseEvent } from 'react';
import { Activity } from 'lucide-react';
import type { Locale } from '../../platform/i18n';
import type { PhaseSpan } from '../../platform/types';
import {
  FLASH_CR_LOCK,
  FLASH_SR_BSY,
  FLASH_SR_EOP,
  FLASH_SR_PGPERR,
  FLASH_SR_WRPERR,
} from './registers';
import type { FlashSnapshot } from './simulator';

interface FlashWaveformProps {
  snapshots: FlashSnapshot[];
  phases: PhaseSpan[];
  tick: number;
  locale: Locale;
  onSeek: (tick: number) => void;
}

const SVG_W = 1040;
const LABEL_W = 152;
const PLOT_W = SVG_W - LABEL_W - 14;
const ROW_H = 34;
const TOP_PAD = 28;

interface TrackDef {
  id: string;
  label: string;
  color: string;
  valueOf: (s: FlashSnapshot) => 0 | 1;
}

const SIGNAL_TRACKS: TrackDef[] = [
  { id: 'hready', label: 'hready_o', color: '#0284c7', valueOf: (s) => s.ahb.hready },
  {
    id: 'cr_lock',
    label: 'cr_lock',
    color: '#6d28d9',
    valueOf: (s) => ((s.regs.CR & FLASH_CR_LOCK) ? 1 : 0),
  },
  { id: 'hv_pump', label: 'hv_pump_en', color: '#ea580c', valueOf: (s) => s.prog.hvPumpEn },
  {
    id: 'bsy',
    label: 'SR.BSY',
    color: '#d97706',
    valueOf: (s) => ((s.regs.SR & FLASH_SR_BSY) ? 1 : 0),
  },
  {
    id: 'eop',
    label: 'SR.EOP',
    color: '#059669',
    valueOf: (s) => ((s.regs.SR & FLASH_SR_EOP) ? 1 : 0),
  },
  {
    id: 'err',
    label: 'WRP/PGPERR',
    color: '#e11d48',
    valueOf: (s) => ((s.regs.SR & (FLASH_SR_WRPERR | FLASH_SR_PGPERR)) ? 1 : 0),
  },
  { id: 'irq', label: 'irq_o', color: '#b45309', valueOf: (s) => s.irq },
];

export function FlashWaveform({
  snapshots,
  phases,
  tick,
  locale,
  onSeek,
}: FlashWaveformProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const total = Math.max(1, snapshots.length - 1);
  const totalRows = 1 + SIGNAL_TRACKS.length; // row 0 = hclk
  const xFor = (t: number) => LABEL_W + (t / total) * PLOT_W;

  const handlePointer = (e: MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * SVG_W;
    const clamped = Math.max(0, Math.min(PLOT_W, relX - LABEL_W));
    const nextTick = Math.round((clamped / PLOT_W) * total);
    onSeek(Math.max(0, Math.min(snapshots.length - 1, nextTick)));
  };

  const buildStepPath = (valueFn: (i: number) => 0 | 1, rowIdx: number) => {
    const baseY = TOP_PAD + rowIdx * ROW_H;
    const yHi = baseY + 7;
    const yLo = baseY + ROW_H - 7;
    let d = '';
    for (let i = 0; i < snapshots.length; i++) {
      const y = valueFn(i) ? yHi : yLo;
      const x = xFor(i);
      const xNext = i < snapshots.length - 1 ? xFor(i + 1) : x;
      if (i === 0) {
        d = `M ${x.toFixed(1)} ${y}`;
      } else {
        const prevY = valueFn(i - 1) ? yHi : yLo;
        if (prevY !== y) d += ` L ${x.toFixed(1)} ${prevY} L ${x.toFixed(1)} ${y}`;
      }
      d += ` L ${xNext.toFixed(1)} ${y}`;
    }
    return d;
  };

  // Build square wave hclk (1 full cycle per simulation tick)
  const clkBaseY = TOP_PAD;
  const clkHi = clkBaseY + 7;
  const clkLo = clkBaseY + ROW_H - 7;
  const clkMidY = clkBaseY + ROW_H / 2;
  let clkPath = '';
  for (let i = 0; i < snapshots.length; i++) {
    const x0 = xFor(i);
    const xMid = i < snapshots.length - 1 ? (x0 + xFor(i + 1)) / 2 : x0;
    const xEnd = i < snapshots.length - 1 ? xFor(i + 1) : x0;
    if (i === 0) {
      clkPath = `M ${x0.toFixed(1)} ${clkLo} L ${x0.toFixed(1)} ${clkHi} L ${xMid.toFixed(1)} ${clkHi} L ${xMid.toFixed(1)} ${clkLo} L ${xEnd.toFixed(1)} ${clkLo}`;
    } else if (i < snapshots.length - 1) {
      clkPath += ` L ${x0.toFixed(1)} ${clkHi} L ${xMid.toFixed(1)} ${clkHi} L ${xMid.toFixed(1)} ${clkLo} L ${xEnd.toFixed(1)} ${clkLo}`;
    }
  }

  const svgHeight = TOP_PAD + totalRows * ROW_H + 12;
  const playheadX = xFor(tick);

  return (
    <section className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2.5 bg-[#EBE5DC]">
        <div className="flex items-center gap-2">
          <Activity className="h-4.5 w-4.5 text-orange-700" />
          <h2 className="text-sm font-bold text-stone-900">
            {locale === 'vi' ? 'Đồ Thị Sóng Logic (AHB & Flash)' : 'Logic Waveform (AHB & Flash)'}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-stone-600">
          <span className="flex items-center gap-1 text-violet-800 font-semibold">
            <span>↑</span> hclk
          </span>
          <span className="flex items-center gap-1.5 text-sky-800 font-semibold">
            <span className="h-2.5 w-2.5 rounded-sm bg-sky-200 border border-sky-500" />
            {locale === 'vi' ? 'HREADY=0 Stall' : 'HREADY=0 Stall'}
          </span>
          <span className="hidden sm:inline">
            {locale === 'vi' ? 'Nhấp/kéo để tua' : 'Click/drag to scrub'}
          </span>
        </div>
      </div>

      <div className="p-2.5 bg-[#F3EFE8] overflow-x-auto">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${svgHeight}`}
          className="w-full h-auto cursor-ew-resize select-none"
          onClick={handlePointer}
          onMouseMove={(e) => {
            if (e.buttons === 1) handlePointer(e);
          }}
        >
          {/* Phase background bands */}
          {phases.map((p) => {
            const x1 = xFor(p.startTick);
            const x2 = xFor(Math.min(total, p.endTick + 1));
            const w = Math.max(0, x2 - x1);
            return (
              <g key={p.id}>
                <rect
                  x={x1}
                  y={TOP_PAD}
                  width={w}
                  height={totalRows * ROW_H}
                  fill={p.color}
                  opacity="0.09"
                />
                <line
                  x1={x1}
                  y1={TOP_PAD - 5}
                  x2={x1}
                  y2={TOP_PAD + totalRows * ROW_H}
                  stroke="#d2c8b8"
                  strokeWidth="1"
                />
                {w >= 34 && (
                  <text
                    x={x1 + w / 2}
                    y={TOP_PAD - 9}
                    textAnchor="middle"
                    fill="#44403c"
                    fontSize="10.5"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {p.shortLabel}
                  </text>
                )}
              </g>
            );
          })}

          {/* Track 0: hclk with rising-edge arrowheads */}
          <g>
            <line
              x1={LABEL_W}
              y1={clkBaseY + ROW_H}
              x2={SVG_W - 14}
              y2={clkBaseY + ROW_H}
              stroke="#d2c8b8"
              strokeWidth="1"
            />
            <text
              x={LABEL_W - 10}
              y={clkBaseY + ROW_H / 2 + 4.5}
              textAnchor="end"
              fill="#6d28d9"
              fontSize="12"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
            >
              hclk
            </text>
            <path d={clkPath} fill="none" stroke="#7c3aed" strokeWidth="2.1" />
            {snapshots.map((s) => {
              if (s.tick >= total) return null;
              const ex = xFor(s.tick);
              return (
                <polygon
                  key={s.tick}
                  points={`${ex - 3},${clkMidY + 3.2} ${ex + 3},${clkMidY + 3.2} ${ex},${clkMidY - 3.2}`}
                  fill="#7c3aed"
                />
              );
            })}
          </g>

          {/* Stall highlight under hready_o */}
          {snapshots.map((s) => {
            if (s.ahb.hready === 1 || s.tick >= total) return null;
            const x1 = xFor(s.tick);
            const x2 = xFor(s.tick + 1);
            return (
              <rect
                key={`stall-${s.tick}`}
                x={x1}
                y={TOP_PAD + ROW_H + 3}
                width={Math.max(1, x2 - x1)}
                height={ROW_H - 6}
                fill="#0284c7"
                opacity="0.16"
              />
            );
          })}

          {/* Signal tracks */}
          {SIGNAL_TRACKS.map((track, idx) => {
            const rowIdx = 1 + idx;
            const baseY = TOP_PAD + rowIdx * ROW_H;
            return (
              <g key={track.id}>
                <line
                  x1={LABEL_W}
                  y1={baseY + ROW_H}
                  x2={SVG_W - 14}
                  y2={baseY + ROW_H}
                  stroke="#d2c8b8"
                  strokeWidth="1"
                />
                <text
                  x={LABEL_W - 10}
                  y={baseY + ROW_H / 2 + 4.5}
                  textAnchor="end"
                  fill={track.color}
                  fontSize="12"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="700"
                >
                  {track.label}
                </text>
                <path
                  d={buildStepPath((i) => track.valueOf(snapshots[i]), rowIdx)}
                  fill="none"
                  stroke={track.color}
                  strokeWidth="2.5"
                  strokeLinejoin="miter"
                />
              </g>
            );
          })}

          {/* Burnt-orange playhead */}
          <line
            x1={playheadX}
            y1={TOP_PAD - 16}
            x2={playheadX}
            y2={TOP_PAD + totalRows * ROW_H + 5}
            stroke="#ea580c"
            strokeWidth="2.5"
          />
          <polygon
            points={`${playheadX - 6},${TOP_PAD - 20} ${playheadX + 6},${TOP_PAD - 20} ${playheadX},${TOP_PAD - 11}`}
            fill="#ea580c"
          />
        </svg>
      </div>
    </section>
  );
}
