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

const SVG_W = 1080;
const LABEL_W = 112;
const PLOT_W = SVG_W - LABEL_W - 16;
const ROW_H = 30;
const TOP_PAD = 24;

interface TrackDef {
  id: string;
  label: string;
  color: string;
  valueOf: (s: UartSnapshot) => 0 | 1;
}

const TRACKS: TrackDef[] = [
  { id: 'tx_o', label: 'tx_o', color: '#22d3ee', valueOf: (s) => s.line.txLevel },
  { id: 'rx_i', label: 'rx_i (wire)', color: '#34d399', valueOf: (s) => s.line.rxLevel },
  { id: 'rx_sync', label: 'rx_sync_q[1]', color: '#a78bfa', valueOf: (s) => s.rx.syncFF2 },
  { id: 'txe', label: 'SR.TXE', color: '#38bdf8', valueOf: (s) => ((s.regs.SR & UART_SR_TXE) ? 1 : 0) },
  { id: 'tc', label: 'SR.TC', color: '#60a5fa', valueOf: (s) => ((s.regs.SR & UART_SR_TC) ? 1 : 0) },
  { id: 'rxne', label: 'SR.RXNE', color: '#10b981', valueOf: (s) => ((s.regs.SR & UART_SR_RXNE) ? 1 : 0) },
  { id: 'irq', label: 'irq_o', color: '#fbbf24', valueOf: (s) => s.irq },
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
    <section className="rounded-xl border border-slate-800 bg-slate-900/80 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3.5 py-2.5 bg-slate-950/50">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-cyan-400" />
          <h2 className="text-xs sm:text-sm font-semibold text-white">
            {locale === 'vi'
              ? 'Đồ Thị Sóng Logic (Đồng Bộ Thanh Trượt)'
              : 'Interactive Logic Waveform (Timeline Synced)'}
          </h2>
        </div>
        <div className="flex items-center gap-3 text-[10px] font-mono text-slate-400">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-yellow-300" />
            {locale === 'vi' ? 'Điểm lấy mẫu 16× RX' : '16× RX sample point'}
          </span>
          <span>
            {locale === 'vi' ? 'Nhấp/kéo trực tiếp trên đồ thị' : 'Click/drag waveform to scrub'}
          </span>
        </div>
      </div>

      <div className="p-2.5 bg-slate-950/40 overflow-x-auto">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${svgHeight}`}
          className="w-full min-w-[720px] h-auto cursor-ew-resize select-none"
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
                  opacity="0.06"
                />
                <line
                  x1={x1}
                  y1={TOP_PAD - 4}
                  x2={x1}
                  y2={TOP_PAD + TRACKS.length * ROW_H}
                  stroke="#1e293b"
                  strokeWidth="1"
                />
                {w >= 26 && (
                  <text
                    x={x1 + w / 2}
                    y={TOP_PAD - 8}
                    textAnchor="middle"
                    fill="#94a3b8"
                    fontSize="8.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {p.shortLabel}
                  </text>
                )}
              </g>
            );
          })}

          {/* Track horizontal separators, labels & waveforms */}
          {TRACKS.map((track, idx) => {
            const baseY = TOP_PAD + idx * ROW_H;
            return (
              <g key={track.id}>
                <line
                  x1={LABEL_W}
                  y1={baseY + ROW_H}
                  x2={SVG_W - 16}
                  y2={baseY + ROW_H}
                  stroke="#1e293b"
                  strokeWidth="0.75"
                />
                <text
                  x={LABEL_W - 10}
                  y={baseY + ROW_H / 2 + 3.5}
                  textAnchor="end"
                  fill={track.color}
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="600"
                >
                  {track.label}
                </text>
                <path
                  d={buildPath(track, idx)}
                  fill="none"
                  stroke={track.color}
                  strokeWidth="2"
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
                  stroke="#fde047"
                  strokeWidth="1"
                  strokeDasharray="2 3"
                  opacity="0.55"
                />
                <circle cx={x} cy={yBase} r="3" fill="#fde047" />
              </g>
            );
          })}

          {/* Playhead */}
          <line
            x1={playheadX}
            y1={TOP_PAD - 14}
            x2={playheadX}
            y2={TOP_PAD + TRACKS.length * ROW_H + 4}
            stroke="#22d3ee"
            strokeWidth="2"
          />
          <polygon
            points={`${playheadX - 5},${TOP_PAD - 18} ${playheadX + 5},${TOP_PAD - 18} ${playheadX},${TOP_PAD - 11}`}
            fill="#22d3ee"
          />
        </svg>
      </div>
    </section>
  );
}
