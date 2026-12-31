import { useRef, type MouseEvent } from 'react';
import { Activity } from 'lucide-react';
import type { Locale } from '../../platform/i18n';
import type { PhaseSpan } from '../../platform/types';
import type { GpioSnapshot } from './simulator';

interface GpioWaveformProps {
  snapshots: GpioSnapshot[];
  phases: PhaseSpan[];
  tick: number;
  locale: Locale;
  onSeek: (tick: number) => void;
}

const SVG_W = 1040;
const LABEL_W = 140;
const PLOT_W = SVG_W - LABEL_W - 14;
const ROW_H = 34;
const TOP_PAD = 28;

interface DigitalTrack {
  id: string;
  label: string;
  color: string;
  valueOf: (s: GpioSnapshot) => 0 | 1;
}

const DIGITAL_TRACKS: DigitalTrack[] = [
  { id: 'ahb_wr', label: 'ahb_write', color: '#2563eb', valueOf: (s) => (s.ahb.active && s.ahb.write ? 1 : 0) },
  { id: 'bsrr_set', label: 'bsrr_set', color: '#059669', valueOf: (s) => (s.bsrr.bsMask !== 0 ? 1 : 0) },
  { id: 'bsrr_rst', label: 'bsrr_rst', color: '#e11d48', valueOf: (s) => (s.bsrr.brMask !== 0 ? 1 : 0) },
  { id: 'odr_pin', label: 'odr_pin', color: '#c2410c', valueOf: (s) => s.pad.odrPin },
  { id: 'pmos_on', label: 'pmos_on', color: '#047857', valueOf: (s) => s.pad.pmosOn },
  { id: 'nmos_on', label: 'nmos_on', color: '#1d4ed8', valueOf: (s) => s.pad.nmosOn },
];

export function GpioWaveform({ snapshots, phases, tick, locale, onSeek }: GpioWaveformProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const total = Math.max(1, snapshots.length - 1);
  // Rows: hclk (0) + DIGITAL_TRACKS (1..6) + pad_level (7) + idr_sync (8)
  const totalRows = 1 + DIGITAL_TRACKS.length + 2;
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

  const buildDigitalPath = (valueFn: (i: number) => 0 | 1, rowIdx: number) => {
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

  // hclk: clean toggling square wave with rising-edge arrows per tick
  const hclkRowY = TOP_PAD;
  const hclkHi = hclkRowY + 7;
  const hclkLo = hclkRowY + ROW_H - 7;
  const hclkMid = hclkRowY + ROW_H / 2;
  let hclkPath = '';
  const hclkRisingX: number[] = [];
  for (let i = 0; i < snapshots.length; i++) {
    const xStart = xFor(i);
    const xMid = i < total ? (xFor(i) + xFor(i + 1)) / 2 : xStart + 10;
    if (i === 0) {
      hclkPath = `M ${xStart.toFixed(1)} ${hclkLo} L ${xStart.toFixed(1)} ${hclkHi} L ${xMid.toFixed(1)} ${hclkHi} L ${xMid.toFixed(1)} ${hclkLo}`;
    } else {
      hclkPath += ` L ${xStart.toFixed(1)} ${hclkLo} L ${xStart.toFixed(1)} ${hclkHi} L ${xMid.toFixed(1)} ${hclkHi} L ${xMid.toFixed(1)} ${hclkLo}`;
    }
    hclkRisingX.push(xStart);
  }

  const padRowIdx = 1 + DIGITAL_TRACKS.length;
  const padBaseY = TOP_PAD + padRowIdx * ROW_H;
  const padHi = padBaseY + 7;
  const padLo = padBaseY + ROW_H - 7;
  const padMid = padBaseY + ROW_H / 2;

  const idrRowIdx = padRowIdx + 1;
  const svgHeight = TOP_PAD + totalRows * ROW_H + 12;
  const playheadX = xFor(tick);

  return (
    <section className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2.5 bg-[#EBE5DC]">
        <div className="flex items-center gap-2">
          <Activity className="h-4.5 w-4.5 text-orange-700" />
          <h2 className="text-sm font-bold text-stone-900">
            {locale === 'vi' ? 'Đồ Thị Sóng Logic GPIO' : 'GPIO Logic Waveform'}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-stone-600">
          <span className="flex items-center gap-1 text-violet-800 font-semibold">
            <span>↑</span> hclk
          </span>
          <span className="flex items-center gap-1.5 text-amber-800 font-semibold">
            <span className="inline-block h-2.5 w-4 rounded-xs border border-amber-500 bg-amber-200/80" />
            Hi-Z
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
          <defs>
            <pattern id="waveHiZ" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill="#fef3c7" />
              <line x1="0" y1="0" x2="0" y2="6" stroke="#d97706" strokeWidth="1.8" opacity="0.55" />
            </pattern>
          </defs>

          {/* Phase bands */}
          {phases.map((p) => {
            const x1 = xFor(p.startTick);
            const x2 = xFor(p.endTick + 1);
            const w = Math.max(0, x2 - x1);
            return (
              <g key={p.id}>
                <rect x={x1} y={TOP_PAD} width={w} height={totalRows * ROW_H} fill={p.color} opacity="0.09" />
                <line x1={x1} y1={TOP_PAD - 5} x2={x1} y2={TOP_PAD + totalRows * ROW_H} stroke="#d2c8b8" strokeWidth="1" />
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

          {/* Track 0: hclk */}
          <g>
            <line x1={LABEL_W} y1={hclkRowY + ROW_H} x2={SVG_W - 14} y2={hclkRowY + ROW_H} stroke="#d2c8b8" strokeWidth="1" />
            <text x={LABEL_W - 10} y={hclkMid + 4.5} textAnchor="end" fill="#6d28d9" fontSize="12" fontFamily="JetBrains Mono, monospace" fontWeight="700">
              hclk
            </text>
            <path d={hclkPath} fill="none" stroke="#7c3aed" strokeWidth="2.1" />
            {hclkRisingX.map((ex, i) => (
              <polygon
                key={i}
                points={`${ex - 3},${hclkMid + 3} ${ex + 3},${hclkMid + 3} ${ex},${hclkMid - 3.5}`}
                fill="#7c3aed"
              />
            ))}
          </g>

          {/* Digital tracks */}
          {DIGITAL_TRACKS.map((track, idx) => {
            const rowIdx = 1 + idx;
            const baseY = TOP_PAD + rowIdx * ROW_H;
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
                  d={buildDigitalPath((i) => track.valueOf(snapshots[i]), rowIdx)}
                  fill="none"
                  stroke={track.color}
                  strokeWidth="2.5"
                />
              </g>
            );
          })}

          {/* Track: pad_level with Hi-Z hatched middle band */}
          <g>
            <line x1={LABEL_W} y1={padBaseY + ROW_H} x2={SVG_W - 14} y2={padBaseY + ROW_H} stroke="#d2c8b8" strokeWidth="1" />
            <text
              x={LABEL_W - 10}
              y={padMid + 4.5}
              textAnchor="end"
              fill="#b45309"
              fontSize="12"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
            >
              pad_level
            </text>
            {snapshots.map((s, i) => {
              const x1 = xFor(i);
              const x2 = i < total ? xFor(i + 1) : SVG_W - 14;
              const segW = Math.max(1, x2 - x1);
              if (s.pad.padLevel === 'Hi-Z') {
                return (
                  <g key={i}>
                    <rect x={x1} y={padHi + 4} width={segW} height={padLo - padHi - 8} fill="url(#waveHiZ)" stroke="#d97706" strokeWidth="1.2" />
                    <line x1={x1} y1={padMid} x2={x2} y2={padMid} stroke="#b45309" strokeWidth="1.5" strokeDasharray="3 2" />
                  </g>
                );
              }
              const y = s.pad.padLevel === 'HIGH' ? padHi : padLo;
              const color = s.pad.padLevel === 'HIGH' ? '#059669' : '#2563eb';
              const prev = i > 0 ? snapshots[i - 1].pad.padLevel : s.pad.padLevel;
              const prevY = prev === 'HIGH' ? padHi : prev === 'LOW' ? padLo : padMid;
              return (
                <g key={i}>
                  {i > 0 && prevY !== y && (
                    <line x1={x1} y1={prevY} x2={x1} y2={y} stroke={color} strokeWidth="2.4" />
                  )}
                  <line x1={x1} y1={y} x2={x2} y2={y} stroke={color} strokeWidth="2.8" />
                </g>
              );
            })}
          </g>

          {/* Track: idr_sync */}
          <g>
            <line x1={LABEL_W} y1={TOP_PAD + (idrRowIdx + 1) * ROW_H} x2={SVG_W - 14} y2={TOP_PAD + (idrRowIdx + 1) * ROW_H} stroke="#d2c8b8" strokeWidth="1" />
            <text
              x={LABEL_W - 10}
              y={TOP_PAD + idrRowIdx * ROW_H + ROW_H / 2 + 4.5}
              textAnchor="end"
              fill="#0f766e"
              fontSize="12"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
            >
              idr_sync
            </text>
            <path
              d={buildDigitalPath((i) => snapshots[i].sync.idrPin, idrRowIdx)}
              fill="none"
              stroke="#0f766e"
              strokeWidth="2.5"
            />
          </g>

          {/* Playhead */}
          <line x1={playheadX} y1={TOP_PAD - 16} x2={playheadX} y2={TOP_PAD + totalRows * ROW_H + 5} stroke="#ea580c" strokeWidth="2.5" />
          <polygon points={`${playheadX - 6},${TOP_PAD - 20} ${playheadX + 6},${TOP_PAD - 20} ${playheadX},${TOP_PAD - 11}`} fill="#ea580c" />
        </svg>
      </div>
    </section>
  );
}
