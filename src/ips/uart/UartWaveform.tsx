import { useRef, type MouseEvent } from 'react';
import { Activity } from 'lucide-react';
import type { Locale } from '../../platform/i18n';
import type { PhaseSpan } from '../../platform/types';
import { UART_SR_RXNE, UART_SR_TC, UART_SR_TXE } from './registers';
import type { UartSnapshot } from './simulator';

interface UartWaveformProps {
  snapshots: UartSnapshot[];
  phases: PhaseSpan[];
  tick: number;
  locale: Locale;
  onSeek: (tick: number) => void;
}

const SVG_W = 1040;
const LABEL_W = 116;
const PLOT_W = SVG_W - LABEL_W - 14;
const ROW_H = 29;
const TOP_PAD = 24;

interface TrackDef {
  id: string;
  label: string;
  color: string;
  valueOf: (s: UartSnapshot) => 0 | 1;
}

const TRACKS: TrackDef[] = [
  { id: 'tx_o', label: 'tx_o', color: '#ea580c', valueOf: (s) => s.line.txLevel },
  { id: 'rx_i', label: 'rx_i (wire)', color: '#059669', valueOf: (s) => s.line.rxLevel },
  { id: 'rx_sync', label: 'rx_sync_q[1]', color: '#7c3aed', valueOf: (s) => s.rx.syncFF2 },
  { id: 'txe', label: 'SR.TXE', color: '#2563eb', valueOf: (s) => ((s.regs.SR & UART_SR_TXE) ? 1 : 0) },
  { id: 'tc', label: 'SR.TC', color: '#0284c7', valueOf: (s) => ((s.regs.SR & UART_SR_TC) ? 1 : 0) },
  { id: 'rxne', label: 'SR.RXNE', color: '#0d9488', valueOf: (s) => ((s.regs.SR & UART_SR_RXNE) ? 1 : 0) },
  { id: 'irq', label: 'irq_o', color: '#d97706', valueOf: (s) => s.irq },
];

export function UartWaveform({
  snapshots,
  phases,
  tick,
  locale,
  onSeek,
}: UartWaveformProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const total = Math.max(1, snapshots.length - 1);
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

  const buildPath = (track: TrackDef, rowIdx: number) => {
    const baseY = TOP_PAD + rowIdx * ROW_H;
    const yHi = baseY + 6;
    const yLo = baseY + ROW_H - 6;
    let d = '';
    for (let i = 0; i < snapshots.length; i++) {
      const v = track.valueOf(snapshots[i]);
      const y = v ? yHi : yLo;
      const x = xFor(i);
      if (i === 0) {
        d = `M ${x.toFixed(1)} ${y}`;
      } else {
        const prevY = track.valueOf(snapshots[i - 1]) ? yHi : yLo;
        if (prevY !== y) {
          d += ` L ${x.toFixed(1)} ${prevY} L ${x.toFixed(1)} ${y}`;
        } else {
          d += ` L ${x.toFixed(1)} ${y}`;
        }
      }
    }
    return d;
  };

  const svgHeight = TOP_PAD + TRACKS.length * ROW_H + 10;
  const playheadX = xFor(tick);
  const sampleTicks = snapshots.filter((s) => s.rx.isSampling).map((s) => s.tick);

  return (
    <section className="rounded-xl border border-stone-200 bg-white shadow-xs overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-3.5 py-2 bg-[#FAF8F5]">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-orange-600" />
          <h2 className="text-xs sm:text-sm font-bold text-stone-900">
            {locale === 'vi'
              ? 'Đồ Thị Sóng Logic'
              : 'Logic Waveform'}
          </h2>
        </div>
        <div className="flex items-center gap-3 text-[10.5px] font-mono text-stone-500">
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500 border border-white ring-1 ring-amber-400" />
            {locale === 'vi' ? 'Điểm lấy mẫu RX 16×' : '16× RX sample'}
          </span>
          <span className="hidden sm:inline">
            {locale === 'vi' ? 'Nhấp/kéo để tua' : 'Click/drag to scrub'}
          </span>
        </div>
      </div>

      <div className="p-2 bg-white overflow-x-auto">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${svgHeight}`}
          className="w-full min-w-[640px] h-auto cursor-ew-resize select-none"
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
                  opacity="0.07"
                />
                <line
                  x1={x1}
                  y1={TOP_PAD - 4}
                  x2={x1}
                  y2={TOP_PAD + TRACKS.length * ROW_H}
                  stroke="#e7e2da"
                  strokeWidth="1"
                />
                {w >= 30 && (
                  <text
                    x={x1 + w / 2}
                    y={TOP_PAD - 8}
                    textAnchor="middle"
                    fill="#57534e"
                    fontSize="9.5"
                    fontWeight="600"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {p.shortLabel}
                  </text>
                )}
              </g>
            );
          })}

          {/* Track separators, labels & waveforms */}
          {TRACKS.map((track, idx) => {
            const baseY = TOP_PAD + idx * ROW_H;
            return (
              <g key={track.id}>
                <line
                  x1={LABEL_W}
                  y1={baseY + ROW_H}
                  x2={SVG_W - 14}
                  y2={baseY + ROW_H}
                  stroke="#e7e2da"
                  strokeWidth="1"
                />
                <text
                  x={LABEL_W - 10}
                  y={baseY + ROW_H / 2 + 4}
                  textAnchor="end"
                  fill={track.color}
                  fontSize="11"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="700"
                >
                  {track.label}
                </text>
                <path
                  d={buildPath(track, idx)}
                  fill="none"
                  stroke={track.color}
                  strokeWidth="2.2"
                  strokeLinejoin="miter"
                />
              </g>
            );
          })}

          {/* RX mid-bit sample markers on rx_sync track */}
          {sampleTicks.map((st) => {
            const x = xFor(st);
            const yBase = TOP_PAD + 2 * ROW_H + ROW_H / 2;
            return (
              <g key={st}>
                <line
                  x1={x}
                  y1={TOP_PAD}
                  x2={x}
                  y2={TOP_PAD + 3 * ROW_H}
                  stroke="#d97706"
                  strokeWidth="1"
                  strokeDasharray="2 3"
                  opacity="0.65"
                />
                <circle cx={x} cy={yBase} r="3.5" fill="#d97706" stroke="#ffffff" strokeWidth="1.2" />
              </g>
            );
          })}

          {/* Burnt-orange playhead */}
          <line
            x1={playheadX}
            y1={TOP_PAD - 14}
            x2={playheadX}
            y2={TOP_PAD + TRACKS.length * ROW_H + 4}
            stroke="#ea580c"
            strokeWidth="2.2"
          />
          <polygon
            points={`${playheadX - 5.5},${TOP_PAD - 18} ${playheadX + 5.5},${TOP_PAD - 18} ${playheadX},${TOP_PAD - 10}`}
            fill="#ea580c"
          />
        </svg>
      </div>
    </section>
  );
}
