import { useRef, type MouseEvent } from 'react';
import { Activity } from 'lucide-react';
import type { Locale } from '../../platform/i18n';
import type { PhaseSpan } from '../../platform/types';
import { TIM_SR_CC1IF, TIM_SR_CC1OF, TIM_SR_UIF } from './registers';
import type { TimerFunc, TimerSnapshot } from './simulator';

interface TimerWaveformProps {
  snapshots: TimerSnapshot[];
  phases: PhaseSpan[];
  func: TimerFunc;
  arr: number;
  ccr1: number;
  tick: number;
  locale: Locale;
  onSeek: (tick: number) => void;
}

const SVG_W = 1040;
const LABEL_W = 138;
const PLOT_W = SVG_W - LABEL_W - 14;
const ROW_H = 34;
const CNT_ROW_H = 62;
const TOP_PAD = 28;

interface DigitalTrack {
  id: string;
  label: string;
  color: string;
  valueOf: (s: TimerSnapshot) => 0 | 1;
}

export function TimerWaveform({
  snapshots,
  phases,
  func,
  arr,
  ccr1,
  tick,
  locale,
  onSeek,
}: TimerWaveformProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const total = Math.max(1, snapshots.length - 1);
  const isIc = func === 'input_capture';
  const xFor = (t: number) => LABEL_W + (t / total) * PLOT_W;

  const digitalTracks: DigitalTrack[] = [
    isIc
      ? { id: 'ch1_ic', label: 'ch1_ic_i', color: '#047857', valueOf: (s) => s.cc1.ch1Ic }
      : { id: 'ch1_pwm', label: 'ch1_pwm_o', color: '#ea580c', valueOf: (s) => s.cc1.ch1Pwm },
    { id: 'uif', label: 'SR.UIF', color: '#1d4ed8', valueOf: (s) => (s.regs.SR & TIM_SR_UIF ? 1 : 0) },
    { id: 'cc1if', label: 'SR.CC1IF', color: '#0f766e', valueOf: (s) => (s.regs.SR & TIM_SR_CC1IF ? 1 : 0) },
    { id: 'cc1of', label: 'SR.CC1OF', color: '#be123c', valueOf: (s) => (s.regs.SR & TIM_SR_CC1OF ? 1 : 0) },
    { id: 'irq', label: 'irq_o', color: '#b45309', valueOf: (s) => s.irq },
  ];

  // Layout Y offsets
  const yCkPsc = TOP_PAD;
  const yCkCnt = yCkPsc + ROW_H;
  const yCnt = yCkCnt + ROW_H;
  const yDigitalStart = yCnt + CNT_ROW_H;
  const svgHeight = yDigitalStart + digitalTracks.length * ROW_H + 14;
  const plotBottom = yDigitalStart + digitalTracks.length * ROW_H;

  const handlePointer = (e: MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * SVG_W;
    const clamped = Math.max(0, Math.min(PLOT_W, relX - LABEL_W));
    const nextTick = Math.round((clamped / PLOT_W) * total);
    onSeek(Math.max(0, Math.min(snapshots.length - 1, nextTick)));
  };

  const buildDigitalPath = (valueFn: (i: number) => 0 | 1, baseY: number, rowH = ROW_H) => {
    const yHi = baseY + 7;
    const yLo = baseY + rowH - 7;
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

  // Multi-level stair-step path for CNT (0 .. ARR)
  const cntTop = yCnt + 8;
  const cntBot = yCnt + CNT_ROW_H - 10;
  const yForCnt = (val: number) => {
    const ratio = arr > 0 ? Math.max(0, Math.min(1, val / arr)) : 0;
    return cntBot - ratio * (cntBot - cntTop);
  };

  let cntPath = '';
  for (let i = 0; i < snapshots.length; i++) {
    const x = xFor(i);
    const y = yForCnt(snapshots[i].counter.cnt);
    if (i === 0) {
      cntPath = `M ${x.toFixed(1)} ${y.toFixed(1)}`;
    } else {
      const prevY = yForCnt(snapshots[i - 1].counter.cnt);
      cntPath += ` L ${x.toFixed(1)} ${prevY.toFixed(1)} L ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
  }
  const cntFillPath = `${cntPath} L ${xFor(snapshots.length - 1).toFixed(1)} ${cntBot.toFixed(1)} L ${xFor(0).toFixed(1)} ${cntBot.toFixed(1)} Z`;

  // Collect ticks where CNT changed (or initial) for value labels
  const cntStepLabels: Array<{ tick: number; val: number }> = [];
  for (let i = 0; i < snapshots.length; i++) {
    if (i === 0 || snapshots[i].counter.cnt !== snapshots[i - 1].counter.cnt) {
      cntStepLabels.push({ tick: i, val: snapshots[i].counter.cnt });
    }
  }

  // ck_psc synthetic clock edges (alternating half-cycle square wave with rising arrows)
  const ckPscMidY = yCkPsc + ROW_H / 2;
  const ckPscYHi = yCkPsc + 8;
  const ckPscYLo = yCkPsc + ROW_H - 8;
  let ckPscPath = '';
  const stepPx = PLOT_W / total;
  const drawHalfCycles = stepPx >= 6;
  for (let i = 0; i < snapshots.length; i++) {
    const x = xFor(i);
    const xMid = Math.min(SVG_W - 14, x + stepPx / 2);
    if (drawHalfCycles) {
      ckPscPath += i === 0 ? `M ${x.toFixed(1)} ${ckPscYLo}` : ` L ${x.toFixed(1)} ${ckPscYLo}`;
      ckPscPath += ` L ${x.toFixed(1)} ${ckPscYHi} L ${xMid.toFixed(1)} ${ckPscYHi} L ${xMid.toFixed(1)} ${ckPscYLo}`;
    } else {
      const y = i % 2 === 0 ? ckPscYHi : ckPscYLo;
      ckPscPath += i === 0 ? `M ${x.toFixed(1)} ${y}` : ` L ${x.toFixed(1)} ${y}`;
    }
  }

  const uevTicks = snapshots.filter((s) => s.counter.uev === 1).map((s) => s.tick);
  const icRiseTicks = snapshots.filter((s) => s.cc1.icRise === 1).map((s) => s.tick);
  const playheadX = xFor(tick);
  const ccrY = yForCnt(ccr1);

  return (
    <section className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2.5 bg-[#EBE5DC]">
        <div className="flex items-center gap-2">
          <Activity className="h-4.5 w-4.5 text-orange-700" />
          <h2 className="text-sm font-bold text-stone-900">
            {locale === 'vi' ? 'Đồ Thị Sóng Timer / PWM' : 'Timer / PWM Logic Waveform'}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-stone-600">
          <span className="flex items-center gap-1 text-violet-800 font-semibold">
            <span>↑</span> ck_psc
          </span>
          {!isIc && (
            <span className="flex items-center gap-1 text-orange-800 font-semibold">
              <span className="inline-block w-3 border-t-2 border-dashed border-orange-500" />
              CCR1={ccr1}
            </span>
          )}
          <span className="flex items-center gap-1 text-blue-800 font-semibold">
            <span className="inline-block h-2 w-2 rounded-full bg-blue-600" />
            UEV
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
                  height={plotBottom - TOP_PAD}
                  fill={p.color}
                  opacity="0.08"
                />
                <line
                  x1={x1}
                  y1={TOP_PAD - 5}
                  x2={x1}
                  y2={plotBottom}
                  stroke="#d2c8b8"
                  strokeWidth="1"
                />
                {w >= 28 && (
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

          {/* Track 0: ck_psc with rising-edge arrows */}
          <g>
            <line x1={LABEL_W} y1={yCkPsc + ROW_H} x2={SVG_W - 14} y2={yCkPsc + ROW_H} stroke="#d2c8b8" strokeWidth="1" />
            <text
              x={LABEL_W - 10}
              y={yCkPsc + ROW_H / 2 + 4}
              textAnchor="end"
              fill="#6d28d9"
              fontSize="12"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
            >
              ck_psc
            </text>
            <path d={ckPscPath} fill="none" stroke="#7c3aed" strokeWidth="1.8" strokeLinejoin="miter" />
            {drawHalfCycles &&
              snapshots.map((s) => {
                if (stepPx < 14 && s.tick % 2 !== 0) return null;
                const ex = xFor(s.tick);
                return (
                  <polygon
                    key={s.tick}
                    points={`${ex - 3},${ckPscMidY + 3} ${ex + 3},${ckPscMidY + 3} ${ex},${ckPscMidY - 3}`}
                    fill="#7c3aed"
                  />
                );
              })}
          </g>

          {/* Track 1: ck_cnt prescaled enable pulses */}
          <g>
            <line x1={LABEL_W} y1={yCkCnt + ROW_H} x2={SVG_W - 14} y2={yCkCnt + ROW_H} stroke="#d2c8b8" strokeWidth="1" />
            <text
              x={LABEL_W - 10}
              y={yCkCnt + ROW_H / 2 + 4}
              textAnchor="end"
              fill="#9333ea"
              fontSize="12"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
            >
              ck_cnt
            </text>
            <line
              x1={LABEL_W}
              y1={yCkCnt + ROW_H - 7}
              x2={SVG_W - 14}
              y2={yCkCnt + ROW_H - 7}
              stroke="#9333ea"
              strokeWidth="1.2"
              opacity="0.4"
            />
            {snapshots.map((s) => {
              if (!s.prescaler.ckCnt) return null;
              const sx = xFor(s.tick);
              return (
                <g key={s.tick}>
                  <line
                    x1={sx}
                    y1={yCkCnt + 7}
                    x2={sx}
                    y2={yCkCnt + ROW_H - 7}
                    stroke="#9333ea"
                    strokeWidth="2.4"
                  />
                  <circle cx={sx} cy={yCkCnt + 7} r="2.2" fill="#9333ea" />
                </g>
              );
            })}
          </g>

          {/* Track 2: Multi-level CNT stair/ramp plot */}
          <g>
            <line x1={LABEL_W} y1={yCnt + CNT_ROW_H} x2={SVG_W - 14} y2={yCnt + CNT_ROW_H} stroke="#d2c8b8" strokeWidth="1" />
            <text
              x={LABEL_W - 10}
              y={yCnt + CNT_ROW_H / 2 - 2}
              textAnchor="end"
              fill="#1c1917"
              fontSize="12.5"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
            >
              CNT
            </text>
            <text
              x={LABEL_W - 10}
              y={yCnt + CNT_ROW_H / 2 + 12}
              textAnchor="end"
              fill="#78716c"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              0..{arr}
            </text>

            {/* Area fill under CNT stair */}
            <path d={cntFillPath} fill="#ea580c" opacity="0.11" />

            {/* CCR1 threshold reference line in PWM modes */}
            {!isIc && (
              <line
                x1={LABEL_W}
                y1={ccrY}
                x2={SVG_W - 14}
                y2={ccrY}
                stroke="#ea580c"
                strokeWidth="1.4"
                strokeDasharray="5 4"
                opacity="0.7"
              />
            )}

            {/* ARR top ceiling */}
            <line
              x1={LABEL_W}
              y1={cntTop}
              x2={SVG_W - 14}
              y2={cntTop}
              stroke="#a8a29e"
              strokeWidth="1"
              strokeDasharray="2 4"
              opacity="0.6"
            />

            {/* CNT step waveform */}
            <path d={cntPath} fill="none" stroke="#1c1917" strokeWidth="2.3" strokeLinejoin="miter" />

            {/* Numeric labels on CNT steps */}
            {cntStepLabels.map((lbl, idx) => {
              const nextTick = cntStepLabels[idx + 1]?.tick ?? snapshots.length - 1;
              const segW = xFor(nextTick) - xFor(lbl.tick);
              if (segW < 15 && idx > 0) return null;
              const lx = xFor(lbl.tick) + Math.max(7, segW / 2);
              const ly = Math.max(yCnt + 12, yForCnt(lbl.val) - 4);
              return (
                <text
                  key={`${lbl.tick}-${lbl.val}`}
                  x={lx}
                  y={ly}
                  textAnchor="middle"
                  fill="#44403c"
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="700"
                >
                  {lbl.val}
                </text>
              );
            })}

            {/* UEV boundary markers */}
            {uevTicks.map((ut) => {
              const ux = xFor(ut);
              return (
                <g key={`uev-${ut}`}>
                  <line
                    x1={ux}
                    y1={yCnt}
                    x2={ux}
                    y2={plotBottom}
                    stroke="#2563eb"
                    strokeWidth="1.3"
                    strokeDasharray="3 3"
                    opacity="0.65"
                  />
                  <circle cx={ux} cy={yForCnt(snapshots[ut].counter.cnt)} r="4" fill="#2563eb" stroke="#f3efe8" strokeWidth="1.4" />
                </g>
              );
            })}

            {/* Input Capture rising-edge markers */}
            {icRiseTicks.map((it) => {
              const ix = xFor(it);
              const isOvercap = (snapshots[it].regs.SR & TIM_SR_CC1OF) !== 0;
              return (
                <g key={`ic-${it}`}>
                  <line
                    x1={ix}
                    y1={yCnt}
                    x2={ix}
                    y2={plotBottom}
                    stroke={isOvercap ? '#e11d48' : '#059669'}
                    strokeWidth="1.6"
                    strokeDasharray="3 3"
                    opacity="0.8"
                  />
                  <circle
                    cx={ix}
                    cy={yForCnt(snapshots[it].counter.cnt)}
                    r="4.5"
                    fill={isOvercap ? '#e11d48' : '#059669'}
                    stroke="#f3efe8"
                    strokeWidth="1.5"
                  />
                </g>
              );
            })}
          </g>

          {/* Digital Tracks: CH1, SR.UIF, SR.CC1IF, SR.CC1OF, irq_o */}
          {digitalTracks.map((track, idx) => {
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
          <line
            x1={playheadX}
            y1={TOP_PAD - 16}
            x2={playheadX}
            y2={plotBottom + 5}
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
