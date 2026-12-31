import { useRef, type MouseEvent } from 'react';
import { Activity } from 'lucide-react';
import type { Locale } from '../../platform/i18n';
import type { PhaseSpan } from '../../platform/types';
import { ADC_SR_AWD, ADC_SR_EOC, ADC_SR_OVR, ADC_VREF } from './registers';
import type { AdcSnapshot } from './simulator';

interface AdcWaveformProps {
  snapshots: AdcSnapshot[];
  phases: PhaseSpan[];
  effectiveVin: number;
  htrVolts: number;
  tick: number;
  locale: Locale;
  onSeek: (tick: number) => void;
}

const SVG_W = 1040;
const LABEL_W = 138;
const PLOT_W = SVG_W - LABEL_W - 14;
const ROW_H = 32;
const DAC_ROW_H = 92;
const TOP_PAD = 28;

interface DigitalTrack {
  id: string;
  label: string;
  color: string;
  valueOf: (s: AdcSnapshot) => 0 | 1;
}

export function AdcWaveform({
  snapshots,
  phases,
  effectiveVin,
  htrVolts,
  tick,
  locale,
  onSeek,
}: AdcWaveformProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const total = Math.max(1, snapshots.length - 1);
  const xFor = (t: number) => LABEL_W + (t / total) * PLOT_W;

  const digitalTracks: DigitalTrack[] = [
    { id: 'comp_o', label: 'comp_o', color: '#047857', valueOf: (s) => s.sar.compOut },
    { id: 'eoc', label: 'SR.EOC', color: '#1d4ed8', valueOf: (s) => (s.regs.SR & ADC_SR_EOC ? 1 : 0) },
    { id: 'awd', label: 'SR.AWD', color: '#d97706', valueOf: (s) => (s.regs.SR & ADC_SR_AWD ? 1 : 0) },
    { id: 'ovr', label: 'SR.OVR', color: '#be123c', valueOf: (s) => (s.regs.SR & ADC_SR_OVR ? 1 : 0) },
    { id: 'irq', label: 'irq_o', color: '#b45309', valueOf: (s) => s.irq },
  ];

  const yClk = TOP_PAD;
  const ySh = yClk + ROW_H;
  const yDac = ySh + ROW_H;
  const yDigitalStart = yDac + DAC_ROW_H;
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

  const buildDigitalPath = (valueFn: (i: number) => 0 | 1, baseY: number) => {
    const yHi = baseY + 6;
    const yLo = baseY + ROW_H - 6;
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

  // Analog Y scale (0 .. 3.30V)
  const dacTop = yDac + 10;
  const dacBot = yDac + DAC_ROW_H - 12;
  const yForV = (v: number) => {
    const ratio = Math.max(0, Math.min(1, v / ADC_VREF));
    return dacBot - ratio * (dacBot - dacTop);
  };

  // Vdac stair path across SAR trials (0 outside conversion)
  let vdacPath = '';
  for (let i = 0; i < snapshots.length; i++) {
    const s = snapshots[i];
    const v = s.sar.state === 'ST_CONVERT' || s.sar.state === 'ST_DONE' ? s.sar.vDac : 0;
    const x = xFor(i);
    const y = yForV(v);
    if (i === 0) {
      vdacPath = `M ${x.toFixed(1)} ${y.toFixed(1)}`;
    } else {
      const prevS = snapshots[i - 1];
      const prevV = prevS.sar.state === 'ST_CONVERT' || prevS.sar.state === 'ST_DONE' ? prevS.sar.vDac : 0;
      const prevY = yForV(prevV);
      vdacPath += ` L ${x.toFixed(1)} ${prevY.toFixed(1)} L ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
  }
  const vdacFillPath = `${vdacPath} L ${xFor(snapshots.length - 1).toFixed(1)} ${dacBot.toFixed(1)} L ${xFor(0).toFixed(1)} ${dacBot.toFixed(1)} Z`;

  // Vcap curve during Sample & Hold
  let vcapPath = '';
  for (let i = 0; i < snapshots.length; i++) {
    const x = xFor(i);
    const y = yForV(snapshots[i].sh.vCap);
    vcapPath += i === 0 ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }

  // Synthetic adc_clk square wave with rising-edge arrows
  const clkMidY = yClk + ROW_H / 2;
  const clkYHi = yClk + 7;
  const clkYLo = yClk + ROW_H - 7;
  const stepPx = PLOT_W / total;
  const drawHalfCycles = stepPx >= 7;
  let clkPath = '';
  for (let i = 0; i < snapshots.length; i++) {
    const x = xFor(i);
    const xMid = Math.min(SVG_W - 14, x + stepPx / 2);
    if (drawHalfCycles) {
      clkPath += i === 0 ? `M ${x.toFixed(1)} ${clkYLo}` : ` L ${x.toFixed(1)} ${clkYLo}`;
      clkPath += ` L ${x.toFixed(1)} ${clkYHi} L ${xMid.toFixed(1)} ${clkYHi} L ${xMid.toFixed(1)} ${clkYLo}`;
    } else {
      const y = i % 2 === 0 ? clkYHi : clkYLo;
      clkPath += i === 0 ? `M ${x.toFixed(1)} ${y}` : ` L ${x.toFixed(1)} ${y}`;
    }
  }

  const vinY = yForV(effectiveVin);
  const htrY = yForV(htrVolts);
  const playheadX = xFor(tick);

  return (
    <section className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2.5 bg-[#EBE5DC]">
        <div className="flex items-center gap-2">
          <Activity className="h-4.5 w-4.5 text-orange-700" />
          <h2 className="text-sm font-bold text-stone-900">
            {locale === 'vi' ? 'Đồ Thị Sóng SAR ADC & Vdac' : 'SAR ADC Logic & Vdac Waveform'}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-stone-600">
          <span className="flex items-center gap-1 text-emerald-800 font-semibold">
            <span className="inline-block w-3 border-t-2 border-dashed border-emerald-600" />
            Vin={effectiveVin.toFixed(2)}V
          </span>
          <span className="flex items-center gap-1 text-orange-800 font-semibold">
            <span className="inline-block h-2 w-3 rounded-xs bg-orange-500/80" />
            Vdac
          </span>
          <span className="flex items-center gap-1 text-rose-700 font-semibold">
            <span className="inline-block w-3 border-t-2 border-dotted border-rose-500" />
            HTR={htrVolts.toFixed(2)}V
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
          {/* Phase bands */}
          {phases.map((p) => {
            const plotRight = LABEL_W + PLOT_W;
            const x1 = xFor(p.startTick);
            const x2 = Math.min(plotRight, xFor(p.endTick + 1));
            const w = Math.max(0, x2 - x1);
            const nearRight = x2 >= plotRight - 1 && w < 38;
            const labelX = nearRight
              ? plotRight - 3
              : Math.min(plotRight - 16, Math.max(LABEL_W + 16, x1 + w / 2));
            return (
              <g key={p.id}>
                <rect x={x1} y={TOP_PAD} width={w} height={plotBottom - TOP_PAD} fill={p.color} opacity="0.08" />
                <line x1={x1} y1={TOP_PAD - 5} x2={x1} y2={plotBottom} stroke="#d2c8b8" strokeWidth="1" />
                {w >= 26 && (
                  <text
                    x={labelX}
                    y={TOP_PAD - 9}
                    textAnchor={nearRight ? 'end' : 'middle'}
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

          {/* Track 0: adc_clk with rising-edge arrows */}
          <g>
            <line x1={LABEL_W} y1={yClk + ROW_H} x2={SVG_W - 14} y2={yClk + ROW_H} stroke="#d2c8b8" strokeWidth="1" />
            <text x={LABEL_W - 10} y={yClk + ROW_H / 2 + 4} textAnchor="end" fill="#6d28d9" fontSize="12" fontFamily="JetBrains Mono, monospace" fontWeight="700">
              adc_clk
            </text>
            <path d={clkPath} fill="none" stroke="#7c3aed" strokeWidth="1.8" strokeLinejoin="miter" />
            {drawHalfCycles &&
              snapshots.map((s) => {
                if (stepPx < 14 && s.tick % 2 !== 0) return null;
                const ex = xFor(s.tick);
                return (
                  <polygon
                    key={s.tick}
                    points={`${ex - 3},${clkMidY + 3} ${ex + 3},${clkMidY + 3} ${ex},${clkMidY - 3}`}
                    fill="#7c3aed"
                  />
                );
              })}
          </g>

          {/* Track 1: sh_sample */}
          <g>
            <line x1={LABEL_W} y1={ySh + ROW_H} x2={SVG_W - 14} y2={ySh + ROW_H} stroke="#d2c8b8" strokeWidth="1" />
            <text x={LABEL_W - 10} y={ySh + ROW_H / 2 + 4} textAnchor="end" fill="#0e7490" fontSize="12" fontFamily="JetBrains Mono, monospace" fontWeight="700">
              sh_sample
            </text>
            <path d={buildDigitalPath((i) => snapshots[i].sh.shSample, ySh)} fill="none" stroke="#0891b2" strokeWidth="2.4" strokeLinejoin="miter" />
          </g>

          {/* Track 2: Multi-level Vdac vs Vin binary search stair plot */}
          <g>
            <line x1={LABEL_W} y1={yDac + DAC_ROW_H} x2={SVG_W - 14} y2={yDac + DAC_ROW_H} stroke="#d2c8b8" strokeWidth="1" />
            <text x={LABEL_W - 10} y={yDac + DAC_ROW_H / 2 - 4} textAnchor="end" fill="#c2410c" fontSize="12" fontFamily="JetBrains Mono, monospace" fontWeight="700">
              Vdac / Vin
            </text>
            <text x={LABEL_W - 10} y={yDac + DAC_ROW_H / 2 + 11} textAnchor="end" fill="#78716c" fontSize="10" fontFamily="JetBrains Mono, monospace">
              0..3.30V
            </text>

            {/* Full-scale reference ticks */}
            <line x1={LABEL_W} y1={dacTop} x2={SVG_W - 14} y2={dacTop} stroke="#a8a29e" strokeWidth="0.9" strokeDasharray="2 4" opacity="0.6" />
            <text x={LABEL_W + 4} y={dacTop - 2} fill="#78716c" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
              3.30V
            </text>

            {/* AWD HTR dotted threshold */}
            <line x1={LABEL_W} y1={htrY} x2={SVG_W - 14} y2={htrY} stroke="#e11d48" strokeWidth="1.2" strokeDasharray="3 3" opacity="0.7" />
            <text x={SVG_W - 18} y={htrY - 3} textAnchor="end" fill="#be123c" fontSize="9" fontFamily="JetBrains Mono, monospace" fontWeight="700">
              HTR {htrVolts.toFixed(2)}V
            </text>

            {/* Shaded Vdac area */}
            <path d={vdacFillPath} fill="#ea580c" opacity="0.14" />

            {/* Capacitor charge curve */}
            <path d={vcapPath} fill="none" stroke="#0891b2" strokeWidth="1.6" opacity="0.75" />

            {/* Dashed Vin reference line */}
            <line x1={LABEL_W} y1={vinY} x2={SVG_W - 14} y2={vinY} stroke="#059669" strokeWidth="1.6" strokeDasharray="6 4" opacity="0.9" />

            {/* Vdac SAR stair plot */}
            <path d={vdacPath} fill="none" stroke="#ea580c" strokeWidth="2.4" strokeLinejoin="miter" />

            {/* Step trial dots & numeric labels */}
            {snapshots.map((s) => {
              if (s.sar.state !== 'ST_CONVERT') return null;
              const sx = xFor(s.tick);
              const sy = yForV(s.sar.vDac);
              const showLabel = stepPx >= 26 || s.sar.bitIdx === s.sar.nBits - 1 || s.sar.bitIdx === 0 || s.sar.bitIdx % 2 === 0;
              return (
                <g key={`sar-${s.tick}`}>
                  <circle
                    cx={sx}
                    cy={sy}
                    r="3.2"
                    fill={s.sar.compOut === 1 ? '#059669' : '#e11d48'}
                    stroke="#f3efe8"
                    strokeWidth="1"
                  />
                  {showLabel && (
                    <text
                      x={sx + Math.min(12, stepPx * 0.4)}
                      y={sy < dacTop + 14 ? sy + 12 : sy - 6}
                      textAnchor="middle"
                      fill="#7c2d12"
                      fontSize="9"
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight="700"
                    >
                      {s.sar.vDac.toFixed(2)}
                    </text>
                  )}
                </g>
              );
            })}
          </g>

          {/* Digital tracks */}
          {digitalTracks.map((track, idx) => {
            const baseY = yDigitalStart + idx * ROW_H;
            return (
              <g key={track.id}>
                <line x1={LABEL_W} y1={baseY + ROW_H} x2={SVG_W - 14} y2={baseY + ROW_H} stroke="#d2c8b8" strokeWidth="1" />
                <text x={LABEL_W - 10} y={baseY + ROW_H / 2 + 4.5} textAnchor="end" fill={track.color} fontSize="12" fontFamily="JetBrains Mono, monospace" fontWeight="700">
                  {track.label}
                </text>
                <path
                  d={buildDigitalPath((i) => track.valueOf(snapshots[i]), baseY)}
                  fill="none"
                  stroke={track.color}
                  strokeWidth="2.3"
                  strokeLinejoin="miter"
                />
              </g>
            );
          })}

          {/* Playhead */}
          <line x1={playheadX} y1={TOP_PAD - 16} x2={playheadX} y2={plotBottom + 5} stroke="#ea580c" strokeWidth="2.5" />
          <polygon points={`${playheadX - 6},${TOP_PAD - 20} ${playheadX + 6},${TOP_PAD - 20} ${playheadX},${TOP_PAD - 11}`} fill="#ea580c" />
        </svg>
      </div>
    </section>
  );
}
