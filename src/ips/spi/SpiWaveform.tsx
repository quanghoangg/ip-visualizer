import { useRef, type MouseEvent } from 'react';
import { Activity } from 'lucide-react';
import type { Locale } from '../../platform/i18n';
import type { PhaseSpan } from '../../platform/types';
import { SPI_SR_BSY, SPI_SR_RXNE, SPI_SR_TXE, spiModeOf } from './registers';
import type { SpiSnapshot } from './simulator';

interface SpiWaveformProps {
  snapshots: SpiSnapshot[];
  phases: PhaseSpan[];
  tick: number;
  locale: Locale;
  onSeek: (tick: number) => void;
}

const SVG_W = 1040;
const LABEL_W = 132;
const PLOT_W = SVG_W - LABEL_W - 14;
const ROW_H = 34;
const TOP_PAD = 28;

interface TrackDef {
  id: string;
  label: string;
  color: string;
  valueOf: (s: SpiSnapshot) => 0 | 1;
}

const TRACKS: TrackDef[] = [
  { id: 'sck', label: 'sck_o', color: '#7c3aed', valueOf: (s) => s.pins.sck },
  { id: 'nss', label: 'nss_n_o', color: '#57534e', valueOf: (s) => s.pins.nssN },
  { id: 'mosi', label: 'mosi_o', color: '#c2410c', valueOf: (s) => s.pins.mosi },
  { id: 'miso', label: 'miso_i', color: '#047857', valueOf: (s) => s.pins.miso },
  { id: 'txe', label: 'SR.TXE', color: '#1d4ed8', valueOf: (s) => (s.regs.SR & SPI_SR_TXE ? 1 : 0) },
  { id: 'rxne', label: 'SR.RXNE', color: '#0f766e', valueOf: (s) => (s.regs.SR & SPI_SR_RXNE ? 1 : 0) },
  { id: 'bsy', label: 'SR.BSY', color: '#9333ea', valueOf: (s) => (s.regs.SR & SPI_SR_BSY ? 1 : 0) },
  { id: 'irq', label: 'irq_o', color: '#b45309', valueOf: (s) => s.irq },
];

export function SpiWaveform({ snapshots, phases, tick, locale, onSeek }: SpiWaveformProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const total = Math.max(1, snapshots.length - 1);
  const xFor = (t: number) => LABEL_W + (t / total) * PLOT_W;

  const first = snapshots[0];
  const mode = spiModeOf(first.clkGen.cpol, first.clkGen.cpha);

  const handlePointer = (e: MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * SVG_W;
    const clamped = Math.max(0, Math.min(PLOT_W, relX - LABEL_W));
    const nextTick = Math.round((clamped / PLOT_W) * total);
    onSeek(Math.max(0, Math.min(snapshots.length - 1, nextTick)));
  };

  const buildPath = (valueFn: (i: number) => 0 | 1, rowIdx: number) => {
    const baseY = TOP_PAD + rowIdx * ROW_H;
    const yHi = baseY + 7;
    const yLo = baseY + ROW_H - 7;
    let d = '';
    for (let i = 0; i < snapshots.length; i++) {
      const y = valueFn(i) ? yHi : yLo;
      const x = xFor(i);
      if (i === 0) {
        d = `M ${x.toFixed(1)} ${y}`;
      } else {
        const prevY = valueFn(i - 1) ? yHi : yLo;
        d += prevY !== y ? ` L ${x.toFixed(1)} ${prevY} L ${x.toFixed(1)} ${y}` : ` L ${x.toFixed(1)} ${y}`;
      }
    }
    return d;
  };

  const samplePoints = snapshots.filter((s) => s.clkGen.isSamplingEdge);
  const svgHeight = TOP_PAD + TRACKS.length * ROW_H + 12;
  const playheadX = xFor(tick);
  const sckMidY = TOP_PAD + ROW_H / 2;

  return (
    <section className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2.5 bg-[#EBE5DC]">
        <div className="flex items-center gap-2">
          <Activity className="h-4.5 w-4.5 text-orange-700" />
          <h2 className="text-sm font-bold text-stone-900">
            {locale === 'vi'
              ? `Đồ Thị Sóng Logic (Mode ${mode})`
              : `Logic Waveform (Mode ${mode})`}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-stone-600">
          <span className="flex items-center gap-1 text-violet-800 font-semibold">
            CPOL={first.clkGen.cpol} CPHA={first.clkGen.cpha}
          </span>
          <span className="flex items-center gap-1 text-amber-800 font-semibold">
            <span>{first.clkGen.cpol ^ first.clkGen.cpha ? '↓' : '↑'}</span>
            {locale === 'vi' ? 'Cạnh lấy mẫu' : 'Sample edge'}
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
            const x2 = xFor(p.endTick + 1);
            const w = Math.max(0, x2 - x1);
            return (
              <g key={p.id}>
                <rect
                  x={x1}
                  y={TOP_PAD}
                  width={w}
                  height={TRACKS.length * ROW_H}
                  fill={p.color}
                  opacity="0.09"
                />
                <line
                  x1={x1}
                  y1={TOP_PAD - 5}
                  x2={x1}
                  y2={TOP_PAD + TRACKS.length * ROW_H}
                  stroke="#d2c8b8"
                  strokeWidth="1"
                />
                {w >= 30 && (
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

          {/* Signal tracks */}
          {TRACKS.map((track, idx) => {
            const baseY = TOP_PAD + idx * ROW_H;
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
                  fontSize="12.5"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="700"
                >
                  {track.label}
                </text>
                <path
                  d={buildPath((i) => track.valueOf(snapshots[i]), idx)}
                  fill="none"
                  stroke={track.color}
                  strokeWidth="2.5"
                  strokeLinejoin="miter"
                />
              </g>
            );
          })}

          {/* Sampling edge arrows on sck_o + vertical dashed guides to MISO */}
          {samplePoints.map((s) => {
            const sx = xFor(s.tick);
            const isRise = s.pins.sampleArrow === 'rise';
            return (
              <g key={s.tick}>
                <line
                  x1={sx}
                  y1={TOP_PAD + 5}
                  x2={sx}
                  y2={TOP_PAD + 4 * ROW_H}
                  stroke="#d97706"
                  strokeWidth="1.1"
                  strokeDasharray="2 3"
                  opacity="0.72"
                />
                <polygon
                  points={
                    isRise
                      ? `${sx - 4},${sckMidY + 3.5} ${sx + 4},${sckMidY + 3.5} ${sx},${sckMidY - 4}`
                      : `${sx - 4},${sckMidY - 3.5} ${sx + 4},${sckMidY - 3.5} ${sx},${sckMidY + 4}`
                  }
                  fill="#ea580c"
                />
                <circle
                  cx={sx}
                  cy={TOP_PAD + 3 * ROW_H + ROW_H / 2}
                  r="3.2"
                  fill="#047857"
                  stroke="#f3efe8"
                  strokeWidth="1.2"
                />
              </g>
            );
          })}

          {/* Burnt-orange playhead */}
          <line
            x1={playheadX}
            y1={TOP_PAD - 16}
            x2={playheadX}
            y2={TOP_PAD + TRACKS.length * ROW_H + 5}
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
