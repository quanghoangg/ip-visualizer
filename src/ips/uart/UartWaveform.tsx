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
const LABEL_W = 138;
const PLOT_W = SVG_W - LABEL_W - 14;
const ROW_H = 34;
const TOP_PAD = 28;

interface TrackDef {
  id: string;
  label: string;
  color: string;
  valueOf: (s: UartSnapshot) => 0 | 1;
}

const SIGNAL_TRACKS: TrackDef[] = [
  { id: 'tx_o', label: 'tx_o', color: '#c2410c', valueOf: (s) => s.line.txLevel },
  { id: 'rx_i', label: 'rx_i (wire)', color: '#047857', valueOf: (s) => s.line.rxLevel },
  { id: 'rx_sync', label: 'rx_sync_q[1]', color: '#6d28d9', valueOf: (s) => s.rx.syncFF2 },
  { id: 'txe', label: 'SR.TXE', color: '#1d4ed8', valueOf: (s) => ((s.regs.SR & UART_SR_TXE) ? 1 : 0) },
  { id: 'tc', label: 'SR.TC', color: '#0369a1', valueOf: (s) => ((s.regs.SR & UART_SR_TC) ? 1 : 0) },
  { id: 'rxne', label: 'SR.RXNE', color: '#0f766e', valueOf: (s) => ((s.regs.SR & UART_SR_RXNE) ? 1 : 0) },
  { id: 'irq', label: 'irq_o', color: '#b45309', valueOf: (s) => s.irq },
];

// Rows 0 and 1 are clock tracks: baud_clk (1x) and tick_16x
const CLOCK_ROW_COUNT = 2;
const RX_SYNC_ROW_IDX = CLOCK_ROW_COUNT + 2;

export function UartWaveform({
  snapshots,
  phases,
  tick,
  locale,
  onSeek,
}: UartWaveformProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const total = Math.max(1, snapshots.length - 1);
  const totalRows = CLOCK_ROW_COUNT + SIGNAL_TRACKS.length;
  const xFor = (t: number) => LABEL_W + (t / total) * PLOT_W;

  const startPhase = phases.find((p) => p.id === 'start');
  const startTickRef = startPhase ? startPhase.startTick : 0;

  const baudClkAt = (i: number): 0 | 1 => {
    if (!snapshots[i].baudGen.enabled) return 0;
    const mod = (((i - startTickRef) % 16) + 16) % 16;
    return mod < 8 ? 1 : 0;
  };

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
        if (prevY !== y) {
          d += ` L ${x.toFixed(1)} ${prevY} L ${x.toFixed(1)} ${y}`;
        } else {
          d += ` L ${x.toFixed(1)} ${y}`;
        }
      }
    }
    return d;
  };

  // Rising edges of baud_clk for WaveDrom-style arrows
  const baudRisingEdges: number[] = [];
  for (let i = 1; i < snapshots.length; i++) {
    if (baudClkAt(i - 1) === 0 && baudClkAt(i) === 1) {
      baudRisingEdges.push(i);
    }
  }

  const svgHeight = TOP_PAD + totalRows * ROW_H + 12;
  const playheadX = xFor(tick);
  const sampleTicks = snapshots.filter((s) => s.rx.isSampling).map((s) => s.tick);

  // Clock row geometry
  const baudBaseY = TOP_PAD;
  const baudMidY = baudBaseY + ROW_H / 2;
  const tickBaseY = TOP_PAD + ROW_H;
  const tickYHi = tickBaseY + 8;
  const tickYLo = tickBaseY + ROW_H - 6;

  return (
    <section className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2.5 bg-[#EBE5DC]">
        <div className="flex items-center gap-2">
          <Activity className="h-4.5 w-4.5 text-orange-700" />
          <h2 className="text-sm font-bold text-stone-900">
            {locale === 'vi' ? 'Đồ Thị Sóng Logic' : 'Logic Waveform'}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-stone-600">
          <span className="flex items-center gap-1 text-violet-800 font-semibold">
            <span>↑</span>
            baud_clk (1×)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-600 border border-[#F3EFE8] ring-1 ring-amber-500" />
            {locale === 'vi' ? 'Lấy mẫu RX 16×' : '16× RX sample'}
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
                {w >= 32 && (
                  <text
                    x={x1 + w / 2}
                    y={TOP_PAD - 9}
                    textAnchor="middle"
                    fill="#44403c"
                    fontSize="11"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {p.shortLabel}
                  </text>
                )}
              </g>
            );
          })}

          {/* Track 0: baud_clk (1x bit clock with rising-edge arrows) */}
          <g>
            <line
              x1={LABEL_W}
              y1={baudBaseY + ROW_H}
              x2={SVG_W - 14}
              y2={baudBaseY + ROW_H}
              stroke="#d2c8b8"
              strokeWidth="1"
            />
            <text
              x={LABEL_W - 10}
              y={baudBaseY + ROW_H / 2 + 4.5}
              textAnchor="end"
              fill="#6d28d9"
              fontSize="12"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
            >
              baud_clk (1×)
            </text>
            <path
              d={buildSignalPath(baudClkAt, 0)}
              fill="none"
              stroke="#7c3aed"
              strokeWidth="2.3"
              strokeLinejoin="miter"
            />
            {/* WaveDrom-style rising edge arrowheads */}
            {baudRisingEdges.map((edgeTick) => {
              const ex = xFor(edgeTick);
              return (
                <polygon
                  key={edgeTick}
                  points={`${ex - 3.6},${baudMidY + 3.5} ${ex + 3.6},${baudMidY + 3.5} ${ex},${baudMidY - 3.5}`}
                  fill="#7c3aed"
                />
              );
            })}
          </g>

          {/* Track 1: tick_16x oversampling strobe pulses */}
          <g>
            <line
              x1={LABEL_W}
              y1={tickBaseY + ROW_H}
              x2={SVG_W - 14}
              y2={tickBaseY + ROW_H}
              stroke="#d2c8b8"
              strokeWidth="1"
            />
            <text
              x={LABEL_W - 10}
              y={tickBaseY + ROW_H / 2 + 4.5}
              textAnchor="end"
              fill="#9333ea"
              fontSize="12"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
            >
              tick_16x
            </text>
            {/* Baseline */}
            <line
              x1={LABEL_W}
              y1={tickYLo}
              x2={SVG_W - 14}
              y2={tickYLo}
              stroke="#9333ea"
              strokeWidth="1.2"
              opacity="0.45"
            />
            {/* Individual strobe ticks */}
            {snapshots.map((s) => {
              if (!s.baudGen.tick16x) return null;
              const sx = xFor(s.tick);
              const isHit = s.rx.isSampling;
              return (
                <line
                  key={s.tick}
                  x1={sx}
                  y1={isHit ? tickYHi - 2 : tickYHi}
                  x2={sx}
                  y2={tickYLo}
                  stroke={isHit ? '#d97706' : '#9333ea'}
                  strokeWidth={isHit ? '2.4' : '1.4'}
                  opacity={isHit ? '1' : '0.78'}
                />
              );
            })}
          </g>

          {/* Data / Status / IRQ Signal Tracks */}
          {SIGNAL_TRACKS.map((track, idx) => {
            const rowIdx = CLOCK_ROW_COUNT + idx;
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
                  fontSize="12.5"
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

          {/* RX mid-bit sample vertical guides from tick_16x down to rx_sync_q[1] */}
          {sampleTicks.map((st) => {
            const x = xFor(st);
            const yTop = tickYHi;
            const yBottom = TOP_PAD + (RX_SYNC_ROW_IDX + 1) * ROW_H;
            const yDot = TOP_PAD + RX_SYNC_ROW_IDX * ROW_H + ROW_H / 2;
            return (
              <g key={st}>
                <line
                  x1={x}
                  y1={yTop}
                  x2={x}
                  y2={yBottom}
                  stroke="#b45309"
                  strokeWidth="1.2"
                  strokeDasharray="2 3"
                  opacity="0.7"
                />
                <circle cx={x} cy={yDot} r="4" fill="#d97706" stroke="#f3efe8" strokeWidth="1.4" />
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
