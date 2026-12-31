import { useRef, type MouseEvent } from 'react';
import { Activity } from 'lucide-react';
import type { Locale } from '../../platform/i18n';
import type { PhaseSpan } from '../../platform/types';
import { DMA_ISR_HTIF1, DMA_ISR_TCIF1 } from './registers';
import type { DmaSnapshot } from './simulator';

interface DmaWaveformProps {
  snapshots: DmaSnapshot[];
  phases: PhaseSpan[];
  tick: number;
  locale: Locale;
  onSeek: (tick: number) => void;
}

const SVG_W = 1040;
const LABEL_W = 142;
const PLOT_W = SVG_W - LABEL_W - 14;
const ROW_H = 34;
const TOP_PAD = 28;

interface TrackDef {
  id: string;
  label: string;
  color: string;
  valueOf: (s: DmaSnapshot) => 0 | 1;
}

const SIGNAL_TRACKS: TrackDef[] = [
  { id: 'dreq_i', label: 'dreq_i', color: '#0369a1', valueOf: (s) => s.dreq },
  { id: 'htrans_active', label: 'htrans_active', color: '#c2410c', valueOf: (s) => s.htransActive },
  { id: 'hwrite_o', label: 'hwrite_o', color: '#1d4ed8', valueOf: (s) => s.hwrite },
  { id: 'hresp_err', label: 'hresp_err', color: '#e11d48', valueOf: (s) => s.hrespErr },
  {
    id: 'htif1',
    label: 'ISR.HTIF1',
    color: '#0f766e',
    valueOf: (s) => ((s.regs.ISR & DMA_ISR_HTIF1) ? 1 : 0),
  },
  {
    id: 'tcif1',
    label: 'ISR.TCIF1',
    color: '#059669',
    valueOf: (s) => ((s.regs.ISR & DMA_ISR_TCIF1) ? 1 : 0),
  },
  { id: 'irq_o', label: 'irq_o', color: '#b45309', valueOf: (s) => s.irq },
];

export function DmaWaveform({
  snapshots,
  phases,
  tick,
  locale,
  onSeek,
}: DmaWaveformProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const total = Math.max(1, snapshots.length - 1);
  const totalRows = 1 + SIGNAL_TRACKS.length; // 1 clock row + 7 signal rows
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

  const buildSignalPath = (valueFn: (i: number) => 0 | 1, rowIdx: number) => {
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

  // Build crisp hclk square wave (1 cycle per tick)
  const hclkBaseY = TOP_PAD;
  const hclkHi = hclkBaseY + 7;
  const hclkLo = hclkBaseY + ROW_H - 7;
  const hclkMidY = hclkBaseY + ROW_H / 2;
  let hclkPath = `M ${xFor(0).toFixed(1)} ${hclkLo}`;
  const stepW = PLOT_W / total;
  const risingXs: number[] = [];
  for (let i = 0; i < snapshots.length; i++) {
    const xStart = xFor(i);
    const xMid = xStart + stepW * 0.5;
    const xEnd = xStart + stepW;
    if (i === 0) {
      hclkPath = `M ${xStart.toFixed(1)} ${hclkLo} L ${xStart.toFixed(1)} ${hclkHi} L ${xMid.toFixed(1)} ${hclkHi} L ${xMid.toFixed(1)} ${hclkLo} L ${xEnd.toFixed(1)} ${hclkLo}`;
    } else if (i < snapshots.length - 1) {
      hclkPath += ` L ${xStart.toFixed(1)} ${hclkHi} L ${xMid.toFixed(1)} ${hclkHi} L ${xMid.toFixed(1)} ${hclkLo} L ${xEnd.toFixed(1)} ${hclkLo}`;
    } else {
      hclkPath += ` L ${xStart.toFixed(1)} ${hclkHi}`;
    }
    if (stepW >= 9) risingXs.push(xStart);
  }

  const svgHeight = TOP_PAD + totalRows * ROW_H + 12;
  const playheadX = xFor(tick);

  return (
    <section className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2.5 bg-[#EBE5DC]">
        <div className="flex items-center gap-2">
          <Activity className="h-4.5 w-4.5 text-orange-700" />
          <h2 className="text-sm font-bold text-stone-900">
            {locale === 'vi' ? 'Đồ Thị Sóng Logic (AHB-Lite)' : 'Logic Waveform (AHB-Lite)'}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-stone-600">
          <span className="flex items-center gap-1 text-violet-800 font-semibold">
            <span>↑</span>
            hclk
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

          {/* Track 0: hclk with WaveDrom-style rising-edge arrows */}
          <g>
            <line
              x1={LABEL_W}
              y1={hclkBaseY + ROW_H}
              x2={SVG_W - 14}
              y2={hclkBaseY + ROW_H}
              stroke="#d2c8b8"
              strokeWidth="1"
            />
            <text
              x={LABEL_W - 10}
              y={hclkBaseY + ROW_H / 2 + 4.5}
              textAnchor="end"
              fill="#6d28d9"
              fontSize="12"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
            >
              hclk
            </text>
            <path d={hclkPath} fill="none" stroke="#7c3aed" strokeWidth="2.1" strokeLinejoin="miter" />
            {risingXs.map((ex, idx) => (
              <polygon
                key={idx}
                points={`${ex - 3},${hclkMidY + 3} ${ex + 3},${hclkMidY + 3} ${ex},${hclkMidY - 3.5}`}
                fill="#7c3aed"
              />
            ))}
          </g>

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
                  d={buildSignalPath((i) => track.valueOf(snapshots[i]), rowIdx)}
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
