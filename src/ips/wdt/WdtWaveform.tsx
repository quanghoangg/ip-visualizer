import { useRef, type MouseEvent } from 'react';
import { Activity } from 'lucide-react';
import type { Locale } from '../../platform/i18n';
import type { PhaseSpan } from '../../platform/types';
import { toHex8, WWDG_T_EWI_THRESHOLD, WWDG_T_RESET_VALUE } from './registers';
import type { WdtSnapshot } from './simulator';

interface WdtWaveformProps {
  snapshots: WdtSnapshot[];
  phases: PhaseSpan[];
  effectiveWindowW: number;
  initialT: number;
  tick: number;
  locale: Locale;
  onSeek: (tick: number) => void;
}

const SVG_W = 1040;
const LABEL_W = 138;
const PLOT_W = SVG_W - LABEL_W - 14;
const ROW_H = 34;
const CNT_ROW_H = 74;
const TOP_PAD = 28;

interface DigitalTrack {
  id: string;
  label: string;
  color: string;
  valueOf: (s: WdtSnapshot) => 0 | 1;
}

const DIGITAL_TRACKS: DigitalTrack[] = [
  { id: 'cpu_feed_wr', label: 'cpu_feed_wr', color: '#059669', valueOf: (s) => s.windowChk.feedWr },
  { id: 'ewif', label: 'SR.EWIF', color: '#d97706', valueOf: (s) => s.windowChk.ewif },
  { id: 'irq_o', label: 'irq_o', color: '#b45309', valueOf: (s) => s.windowChk.irqOut },
  { id: 'wdt_rst_o', label: 'wdt_rst_o', color: '#e11d48', valueOf: (s) => s.windowChk.rstOut },
];

export function WdtWaveform({
  snapshots,
  phases,
  effectiveWindowW,
  initialT,
  tick,
  locale,
  onSeek,
}: WdtWaveformProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const total = Math.max(1, snapshots.length - 1);
  const xFor = (t: number) => LABEL_W + (t / total) * PLOT_W;

  const yPclk = TOP_PAD;
  const yCkWdt = yPclk + ROW_H;
  const yCnt = yCkWdt + ROW_H;
  const yDigitalStart = yCnt + CNT_ROW_H;
  const plotBottom = yDigitalStart + DIGITAL_TRACKS.length * ROW_H;
  const svgHeight = plotBottom + 14;

  const handlePointer = (e: MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * SVG_W;
    const clamped = Math.max(0, Math.min(PLOT_W, relX - LABEL_W));
    const nextTick = Math.round((clamped / PLOT_W) * total);
    onSeek(Math.max(0, Math.min(snapshots.length - 1, nextTick)));
  };

  const buildDigitalPath = (valueFn: (i: number) => 0 | 1, baseY: number) => {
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

  // Multi-level stair plot scale for CR.T[6:0]
  // Clamp displayed range so reset 0x3F..initialT+2 fills the lane nicely (ignoring reset 0x7F jump visually)
  const isFree = effectiveWindowW === 0x7f;
  const tMin = WWDG_T_RESET_VALUE; // 0x3F
  const tMax = Math.max(initialT + 2, isFree ? initialT + 2 : effectiveWindowW + 3);
  const cntTop = yCnt + 8;
  const cntBot = yCnt + CNT_ROW_H - 8;
  const yForT = (val: number) => {
    const clamped = Math.max(tMin, Math.min(tMax, val));
    const ratio = (clamped - tMin) / Math.max(1, tMax - tMin);
    return cntBot - ratio * (cntBot - cntTop);
  };

  let cntPath = '';
  for (let i = 0; i < snapshots.length; i++) {
    const x = xFor(i);
    const y = yForT(snapshots[i].counter.tVal);
    if (i === 0) {
      cntPath = `M ${x.toFixed(1)} ${y.toFixed(1)}`;
    } else {
      const prevY = yForT(snapshots[i - 1].counter.tVal);
      cntPath += ` L ${x.toFixed(1)} ${prevY.toFixed(1)} L ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
  }

  // Step labels where CR.T changes
  const stepLabels: Array<{ tick: number; val: number }> = [];
  for (let i = 0; i < snapshots.length; i++) {
    if (i === 0 || snapshots[i].counter.tVal !== snapshots[i - 1].counter.tVal) {
      stepLabels.push({ tick: i, val: snapshots[i].counter.tVal });
    }
  }

  // pclk_wdt square wave with rising-edge arrows
  const pclkMidY = yPclk + ROW_H / 2;
  const pclkYHi = yPclk + 8;
  const pclkYLo = yPclk + ROW_H - 8;
  const stepPx = PLOT_W / total;
  const drawHalfCycles = stepPx >= 6;
  let pclkPath = '';
  for (let i = 0; i < snapshots.length; i++) {
    const x = xFor(i);
    const xMid = Math.min(SVG_W - 14, x + stepPx / 2);
    if (drawHalfCycles) {
      pclkPath += i === 0 ? `M ${x.toFixed(1)} ${pclkYLo}` : ` L ${x.toFixed(1)} ${pclkYLo}`;
      pclkPath += ` L ${x.toFixed(1)} ${pclkYHi} L ${xMid.toFixed(1)} ${pclkYHi} L ${xMid.toFixed(1)} ${pclkYLo}`;
    } else {
      const y = i % 2 === 0 ? pclkYHi : pclkYLo;
      pclkPath += i === 0 ? `M ${x.toFixed(1)} ${y}` : ` L ${x.toFixed(1)} ${y}`;
    }
  }

  const ySafeTop = yForT(isFree ? tMax : effectiveWindowW);
  const ySafeBot = yForT(WWDG_T_EWI_THRESHOLD);
  const playheadX = xFor(tick);
  const markerSnaps = snapshots.filter((s) => Boolean(s.marker));

  return (
    <section className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2.5 bg-[#EBE5DC]">
        <div className="flex items-center gap-2">
          <Activity className="h-4.5 w-4.5 text-orange-700" />
          <h2 className="text-sm font-bold text-stone-900">
            {locale === 'vi' ? 'Đồ Thị Sóng Watchdog' : 'Watchdog Logic Waveform'}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-stone-600">
          <span className="flex items-center gap-1 text-violet-800 font-semibold">
            <span>↑</span> pclk_wdt
          </span>
          <span className="flex items-center gap-1 text-emerald-800 font-semibold">
            <span className="inline-block h-2.5 w-3.5 rounded-xs bg-emerald-200 border border-emerald-500" />
            [0x40..{toHex8(effectiveWindowW)}]
          </span>
          <span className="flex items-center gap-1 text-rose-800 font-semibold">
            <span className="inline-block h-2 w-2 rounded-full bg-rose-600" />
            RESET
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
                <rect x={x1} y={TOP_PAD} width={w} height={plotBottom - TOP_PAD} fill={p.color} opacity="0.07" />
                <line x1={x1} y1={TOP_PAD - 5} x2={x1} y2={plotBottom} stroke="#d2c8b8" strokeWidth="1" />
                {w >= 30 && (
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

          {/* Track 0: pclk_wdt with rising-edge arrows */}
          <g>
            <line x1={LABEL_W} y1={yPclk + ROW_H} x2={SVG_W - 14} y2={yPclk + ROW_H} stroke="#d2c8b8" strokeWidth="1" />
            <text
              x={LABEL_W - 10}
              y={yPclk + ROW_H / 2 + 4}
              textAnchor="end"
              fill="#6d28d9"
              fontSize="12"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
            >
              pclk_wdt
            </text>
            <path d={pclkPath} fill="none" stroke="#7c3aed" strokeWidth="1.8" strokeLinejoin="miter" />
            {drawHalfCycles &&
              snapshots.map((s) => {
                if (stepPx < 14 && s.tick % 2 !== 0) return null;
                const ex = xFor(s.tick);
                return (
                  <polygon
                    key={s.tick}
                    points={`${ex - 3},${pclkMidY + 3} ${ex + 3},${pclkMidY + 3} ${ex},${pclkMidY - 3}`}
                    fill="#7c3aed"
                  />
                );
              })}
          </g>

          {/* Track 1: ck_wdt prescaled pulses */}
          <g>
            <line x1={LABEL_W} y1={yCkWdt + ROW_H} x2={SVG_W - 14} y2={yCkWdt + ROW_H} stroke="#d2c8b8" strokeWidth="1" />
            <text
              x={LABEL_W - 10}
              y={yCkWdt + ROW_H / 2 + 4}
              textAnchor="end"
              fill="#9333ea"
              fontSize="12"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
            >
              ck_wdt
            </text>
            <line
              x1={LABEL_W}
              y1={yCkWdt + ROW_H - 7}
              x2={SVG_W - 14}
              y2={yCkWdt + ROW_H - 7}
              stroke="#9333ea"
              strokeWidth="1.2"
              opacity="0.4"
            />
            {snapshots.map((s) => {
              if (!s.prescaler.ckWdt) return null;
              const sx = xFor(s.tick);
              return (
                <g key={s.tick}>
                  <line
                    x1={sx}
                    y1={yCkWdt + 7}
                    x2={sx}
                    y2={yCkWdt + ROW_H - 7}
                    stroke="#9333ea"
                    strokeWidth="2.4"
                  />
                  <circle cx={sx} cy={yCkWdt + 7} r="2.2" fill="#9333ea" />
                </g>
              );
            })}
          </g>

          {/* Track 2: CR.T[6:0] Multi-level Countdown Stair Plot */}
          <g>
            <line x1={LABEL_W} y1={yCnt + CNT_ROW_H} x2={SVG_W - 14} y2={yCnt + CNT_ROW_H} stroke="#d2c8b8" strokeWidth="1" />
            <text
              x={LABEL_W - 10}
              y={yCnt + CNT_ROW_H / 2 - 2}
              textAnchor="end"
              fill="#1c1917"
              fontSize="12"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
            >
              CR.T[6:0]
            </text>
            <text
              x={LABEL_W - 10}
              y={yCnt + CNT_ROW_H / 2 + 12}
              textAnchor="end"
              fill="#78716c"
              fontSize="9.5"
              fontFamily="JetBrains Mono, monospace"
            >
              W={toHex8(effectiveWindowW)}
            </text>

            {/* Shaded Forbidden Early Zone (> W) */}
            {!isFree && ySafeTop > cntTop && (
              <rect
                x={LABEL_W}
                y={cntTop}
                width={PLOT_W}
                height={ySafeTop - cntTop}
                fill="#e11d48"
                opacity="0.09"
              />
            )}

            {/* Shaded Safe Feed Window Band [0x40..W] */}
            <rect
              x={LABEL_W}
              y={ySafeTop}
              width={PLOT_W}
              height={Math.max(2, ySafeBot - ySafeTop)}
              fill="#10b981"
              opacity="0.16"
            />

            {/* Window threshold W dashed line */}
            {!isFree && (
              <line
                x1={LABEL_W}
                y1={ySafeTop}
                x2={SVG_W - 14}
                y2={ySafeTop}
                stroke="#059669"
                strokeWidth="1.4"
                strokeDasharray="5 4"
              />
            )}

            {/* 0x40 EWI threshold dashed line */}
            <line
              x1={LABEL_W}
              y1={ySafeBot}
              x2={SVG_W - 14}
              y2={ySafeBot}
              stroke="#d97706"
              strokeWidth="1.2"
              strokeDasharray="3 3"
            />

            {/* 0x3F Reset ceiling/floor */}
            <line
              x1={LABEL_W}
              y1={cntBot}
              x2={SVG_W - 14}
              y2={cntBot}
              stroke="#e11d48"
              strokeWidth="1.1"
              opacity="0.6"
            />

            {/* CR.T stair waveform */}
            <path d={cntPath} fill="none" stroke="#1c1917" strokeWidth="2.3" strokeLinejoin="miter" />

            {/* Step hex value labels */}
            {stepLabels.map((lbl, idx) => {
              const nextTick = stepLabels[idx + 1]?.tick ?? snapshots.length - 1;
              const segW = xFor(nextTick) - xFor(lbl.tick);
              if (segW < 24 && idx > 0) return null;
              const lx = xFor(lbl.tick) + Math.max(10, segW / 2);
              const ly = Math.max(yCnt + 12, yForT(lbl.val) - 4);
              return (
                <text
                  key={`${lbl.tick}-${lbl.val}`}
                  x={lx}
                  y={ly}
                  textAnchor="middle"
                  fill="#44403c"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="700"
                >
                  {lbl.val.toString(16).toUpperCase()}
                </text>
              );
            })}

            {/* FEED / EWI / RESET vertical markers */}
            {markerSnaps.map((ms) => {
              const mx = xFor(ms.tick);
              const isRst = ms.marker === 'FEED_EARLY' || ms.marker === 'TIMEOUT_RST';
              const isEwi = ms.marker === 'EWI';
              const color = isRst ? '#e11d48' : isEwi ? '#d97706' : '#059669';
              const text = isRst ? 'RESET' : isEwi ? 'EWI' : 'FEED';
              return (
                <g key={`mk-${ms.tick}`}>
                  <line
                    x1={mx}
                    y1={yCnt}
                    x2={mx}
                    y2={plotBottom}
                    stroke={color}
                    strokeWidth="1.6"
                    strokeDasharray="3 3"
                    opacity="0.85"
                  />
                  <circle
                    cx={mx}
                    cy={yForT(ms.counter.tVal)}
                    r="4.5"
                    fill={color}
                    stroke="#f3efe8"
                    strokeWidth="1.4"
                  />
                  <rect x={mx - 19} y={yCnt + 2} width="38" height="14" rx="4" fill={color} />
                  <text
                    x={mx}
                    y={yCnt + 12}
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize="8.5"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="700"
                  >
                    {text}
                  </text>
                </g>
              );
            })}
          </g>

          {/* Digital Signal Tracks */}
          {DIGITAL_TRACKS.map((track, idx) => {
            const baseY = yDigitalStart + idx * ROW_H;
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
                  d={buildDigitalPath((i) => track.valueOf(snapshots[i]), baseY)}
                  fill="none"
                  stroke={track.color}
                  strokeWidth="2.4"
                  strokeLinejoin="miter"
                />
              </g>
            );
          })}

          {/* Burnt-orange playhead */}
          <line x1={playheadX} y1={TOP_PAD - 16} x2={playheadX} y2={plotBottom + 5} stroke="#ea580c" strokeWidth="2.5" />
          <polygon
            points={`${playheadX - 6},${TOP_PAD - 20} ${playheadX + 6},${TOP_PAD - 20} ${playheadX},${TOP_PAD - 11}`}
            fill="#ea580c"
          />
        </svg>
      </div>
    </section>
  );
}
