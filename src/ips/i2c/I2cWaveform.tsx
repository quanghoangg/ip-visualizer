import { useRef, type MouseEvent } from 'react';
import { Activity } from 'lucide-react';
import type { Locale } from '../../platform/i18n';
import type { PhaseSpan } from '../../platform/types';
import {
  I2C_SR1_ADDR,
  I2C_SR1_AF,
  I2C_SR1_ARLO,
  I2C_SR1_RXNE,
  I2C_SR1_SB,
  I2C_SR1_TXE,
  I2C_SR2_BUSY,
} from './registers';
import type { I2cSnapshot } from './simulator';

interface I2cWaveformProps {
  snapshots: I2cSnapshot[];
  phases: PhaseSpan[];
  tick: number;
  locale: Locale;
  onSeek: (tick: number) => void;
}

const SVG_W = 1040;
const LABEL_W = 148;
const PLOT_W = SVG_W - LABEL_W - 14;
const ROW_H = 34;
const TOP_PAD = 30;

interface TrackDef {
  id: string;
  label: string;
  color: string;
  valueOf: (s: I2cSnapshot) => 0 | 1;
}

const TRACKS: TrackDef[] = [
  { id: 'scl', label: 'scl (OD)', color: '#6d28d9', valueOf: (s) => s.bus.scl },
  { id: 'sda', label: 'sda (OD)', color: '#c2410c', valueOf: (s) => s.bus.sda },
  { id: 'sb', label: 'SR1.SB', color: '#ea580c', valueOf: (s) => (s.regs.SR1 & I2C_SR1_SB ? 1 : 0) },
  { id: 'addr', label: 'SR1.ADDR', color: '#059669', valueOf: (s) => (s.regs.SR1 & I2C_SR1_ADDR ? 1 : 0) },
  { id: 'txe', label: 'SR1.TXE', color: '#1d4ed8', valueOf: (s) => (s.regs.SR1 & I2C_SR1_TXE ? 1 : 0) },
  { id: 'rxne', label: 'SR1.RXNE', color: '#0f766e', valueOf: (s) => (s.regs.SR1 & I2C_SR1_RXNE ? 1 : 0) },
  { id: 'err', label: 'SR1.AF/ARLO', color: '#e11d48', valueOf: (s) => (s.regs.SR1 & (I2C_SR1_AF | I2C_SR1_ARLO) ? 1 : 0) },
  { id: 'busy', label: 'SR2.BUSY', color: '#475569', valueOf: (s) => (s.regs.SR2 & I2C_SR2_BUSY ? 1 : 0) },
  { id: 'irq', label: 'irq_o', color: '#b45309', valueOf: (s) => s.irq },
];

export function I2cWaveform({ snapshots, phases, tick, locale, onSeek }: I2cWaveformProps) {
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

  const sclRisingEdges: number[] = [];
  for (let i = 1; i < snapshots.length; i++) {
    if (snapshots[i - 1].bus.scl === 0 && snapshots[i].bus.scl === 1) {
      sclRisingEdges.push(i);
    }
  }

  const startTicks = snapshots.filter((s) => s.bus.isStartCondition).map((s) => s.tick);
  const stopTicks = snapshots.filter((s) => s.bus.isStopCondition).map((s) => s.tick);
  const arloTicks = snapshots.filter((s) => s.bus.isArloHit).map((s) => s.tick);
  const stretchPhase = phases.find((p) => p.id === 'stretch');
  const ackPhases = phases.filter((p) => p.id === 'addr_ack' || p.id === 'data_ack');

  const svgHeight = TOP_PAD + TRACKS.length * ROW_H + 14;
  const playheadX = xFor(tick);
  const sclMidY = TOP_PAD + ROW_H / 2;
  const sdaRowY = TOP_PAD + ROW_H;

  return (
    <section className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2.5 bg-[#EBE5DC]">
        <div className="flex items-center gap-2">
          <Activity className="h-4.5 w-4.5 text-orange-700" />
          <h2 className="text-sm font-bold text-stone-900">
            {locale === 'vi' ? 'Đồ Thị Sóng I2C Open-Drain' : 'Open-Drain I2C Waveform'}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-stone-600">
          <span className="text-violet-800 font-semibold">↑ SCL rise</span>
          <span className="rounded bg-[#FDEBD6] border border-orange-400 px-1.5 py-0 text-orange-900 font-bold">S / P</span>
          <span className="rounded bg-emerald-100 border border-emerald-400 px-1.5 py-0 text-emerald-900 font-bold">ACK</span>
          <span className="rounded bg-violet-100 border border-violet-400 px-1.5 py-0 text-violet-900 font-bold">STRETCH</span>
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
          {/* Phase bands */}
          {phases.map((p) => {
            const x1 = xFor(p.startTick);
            const x2 = xFor(p.endTick + 1);
            const w = Math.max(0, x2 - x1);
            return (
              <g key={p.id}>
                <rect x={x1} y={TOP_PAD} width={w} height={TRACKS.length * ROW_H} fill={p.color} opacity="0.08" />
                <line x1={x1} y1={TOP_PAD - 5} x2={x1} y2={TOP_PAD + TRACKS.length * ROW_H} stroke="#d2c8b8" strokeWidth="1" />
                {w >= 20 && (
                  <text x={x1 + w / 2} y={TOP_PAD - 10} textAnchor="middle" fill="#44403c" fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                    {p.shortLabel}
                  </text>
                )}
              </g>
            );
          })}

          {/* ACK / NACK slot highlights on SDA row */}
          {ackPhases.map((p) => {
            const x1 = xFor(p.startTick);
            const w = Math.max(4, xFor(p.endTick + 1) - x1);
            const isNack = p.shortLabel.includes('NACK');
            return (
              <rect
                key={`ack-${p.id}`}
                x={x1}
                y={sdaRowY + 2}
                width={w}
                height={ROW_H - 4}
                rx="3"
                fill={isNack ? '#fecdd3' : '#a7f3d0'}
                opacity="0.55"
              />
            );
          })}

          {/* Clock stretch plateau annotation on SCL row */}
          {stretchPhase && (() => {
            const x1 = xFor(stretchPhase.startTick);
            const x2 = xFor(stretchPhase.endTick + 1);
            const w = Math.max(12, x2 - x1);
            return (
              <g>
                <rect x={x1} y={TOP_PAD + 2} width={w} height={ROW_H - 4} rx="4" fill="#ddd6fe" stroke="#7c3aed" strokeWidth="1.4" opacity="0.82" />
                <text x={x1 + w / 2} y={TOP_PAD + 15} textAnchor="middle" fill="#4c1d95" fontSize="9.5" fontFamily="JetBrains Mono, monospace" fontWeight="700">
                  STRETCH
                </text>
              </g>
            );
          })()}

          {/* Signal tracks */}
          {TRACKS.map((track, idx) => {
            const baseY = TOP_PAD + idx * ROW_H;
            return (
              <g key={track.id}>
                <line x1={LABEL_W} y1={baseY + ROW_H} x2={SVG_W - 14} y2={baseY + ROW_H} stroke="#d2c8b8" strokeWidth="1" />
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
                  d={buildPath((i) => track.valueOf(snapshots[i]), idx)}
                  fill="none"
                  stroke={track.color}
                  strokeWidth="2.4"
                  strokeLinejoin="miter"
                />
              </g>
            );
          })}

          {/* SCL rising edge arrows */}
          {sclRisingEdges.map((edgeTick) => {
            const ex = xFor(edgeTick);
            return (
              <polygon
                key={edgeTick}
                points={`${ex - 3.4},${sclMidY + 3.2} ${ex + 3.4},${sclMidY + 3.2} ${ex},${sclMidY - 3.4}`}
                fill="#6d28d9"
              />
            );
          })}

          {/* Explicit S (START) markers while SCL=1 */}
          {startTicks.map((st) => {
            const x = xFor(st);
            return (
              <g key={`s-${st}`}>
                <line x1={x} y1={TOP_PAD + 4} x2={x} y2={sdaRowY + ROW_H - 4} stroke="#ea580c" strokeWidth="1.6" strokeDasharray="2 2" />
                <rect x={x - 10} y={sdaRowY + 4} width="20" height="16" rx="4" fill="#ea580c" />
                <text x={x} y={sdaRowY + 15.5} textAnchor="middle" fill="#fff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                  S
                </text>
              </g>
            );
          })}

          {/* Explicit P (STOP) markers while SCL=1 */}
          {stopTicks.map((pt) => {
            const x = xFor(pt);
            return (
              <g key={`p-${pt}`}>
                <line x1={x} y1={TOP_PAD + 4} x2={x} y2={sdaRowY + ROW_H - 4} stroke="#ea580c" strokeWidth="1.6" strokeDasharray="2 2" />
                <rect x={x - 10} y={sdaRowY + 4} width="20" height="16" rx="4" fill="#ea580c" />
                <text x={x} y={sdaRowY + 15.5} textAnchor="middle" fill="#fff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                  P
                </text>
              </g>
            );
          })}

          {/* ARLO hit marker */}
          {arloTicks.map((at) => {
            const x = xFor(at);
            return (
              <g key={`arlo-${at}`}>
                <circle cx={x} cy={sdaRowY + ROW_H - 7} r="5" fill="#e11d48" stroke="#f3efe8" strokeWidth="1.6" />
                <rect x={x - 20} y={sdaRowY - 14} width="40" height="15" rx="4" fill="#e11d48" />
                <text x={x} y={sdaRowY - 3} textAnchor="middle" fill="#fff" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="700">
                  ARLO!
                </text>
              </g>
            );
          })}

          {/* Playhead */}
          <line x1={playheadX} y1={TOP_PAD - 16} x2={playheadX} y2={TOP_PAD + TRACKS.length * ROW_H + 5} stroke="#ea580c" strokeWidth="2.5" />
          <polygon points={`${playheadX - 6},${TOP_PAD - 20} ${playheadX + 6},${TOP_PAD - 20} ${playheadX},${TOP_PAD - 11}`} fill="#ea580c" />
        </svg>
      </div>
    </section>
  );
}
