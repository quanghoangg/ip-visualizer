import { useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  CircuitBoard,
  Cpu,
  Sparkles,
  Zap,
} from 'lucide-react';
import { tr, type Locale } from '../../platform/i18n';
import { ADC_BLOCKS, type AdcBlockId, type AdcHdlModuleId } from './ports';
import {
  ADC_HTR_DEFAULT,
  ADC_SR_AWD,
  ADC_SR_EOC,
  ADC_SR_OVR,
  ADC_SR_STRT,
  ADC_VREF,
  toBin,
  toHex12,
  toHex16,
} from './registers';
import type { AdcSnapshot, AdcWireId } from './simulator';

interface AdcRtlDiagramProps {
  snapshot: AdcSnapshot;
  locale: Locale;
  onJumpToHdl: (moduleId: AdcHdlModuleId) => void;
}

function pointOnPolyline(pts: Array<[number, number]>, t: number): { x: number; y: number } {
  const clamped = Math.max(0, Math.min(1, t));
  let total = 0;
  const segLens: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    segLens.push(len);
    total += len;
  }
  if (total === 0) return { x: pts[0][0], y: pts[0][1] };
  let target = clamped * total;
  for (let i = 0; i < segLens.length; i++) {
    if (target <= segLens[i] || i === segLens.length - 1) {
      const localT = segLens[i] === 0 ? 0 : target / segLens[i];
      return {
        x: pts[i][0] + (pts[i + 1][0] - pts[i][0]) * localT,
        y: pts[i][1] + (pts[i + 1][1] - pts[i][1]) * localT,
      };
    }
    target -= segLens[i];
  }
  return { x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] };
}

interface CalloutInfo {
  text: string;
  bg: string;
  stroke: string;
  color: string;
}

function buildRegCallout(snapshot: AdcSnapshot): CalloutInfo | null {
  const { regs, prevRegs, apb } = snapshot;

  if (regs.SR !== prevRegs.SR) {
    if ((regs.SR & ADC_SR_OVR) && !(prevRegs.SR & ADC_SR_OVR)) {
      return { text: 'SR.OVR: 0→1!', bg: '#ffe4e6', stroke: '#e11d48', color: '#9f1239' };
    }
    if ((regs.SR & ADC_SR_AWD) && !(prevRegs.SR & ADC_SR_AWD)) {
      return { text: 'SR.AWD: 0→1!', bg: '#fef3c7', stroke: '#d97706', color: '#78350f' };
    }
    if ((regs.SR & ADC_SR_EOC) && !(prevRegs.SR & ADC_SR_EOC)) {
      return { text: `DR←${toHex16(regs.DR)} · EOC=1`, bg: '#d1fae5', stroke: '#059669', color: '#064e3b' };
    }
    if (!(regs.SR & ADC_SR_EOC) && (prevRegs.SR & ADC_SR_EOC)) {
      return { text: `DR→${toHex16(regs.DR)} · EOC=0`, bg: '#fef3c7', stroke: '#d97706', color: '#78350f' };
    }
    if ((regs.SR & ADC_SR_STRT) && !(prevRegs.SR & ADC_SR_STRT)) {
      return { text: 'SWSTART · STRT=1', bg: '#dbeafe', stroke: '#2563eb', color: '#1e3a8a' };
    }
  }
  if (regs.CR1 !== prevRegs.CR1) {
    return { text: `CR1 ← ${toHex16(regs.CR1)}`, bg: '#dbeafe', stroke: '#2563eb', color: '#1e3a8a' };
  }
  if (regs.CR2 !== prevRegs.CR2) {
    return { text: `CR2 ← ${toHex16(regs.CR2)}`, bg: '#dbeafe', stroke: '#2563eb', color: '#1e3a8a' };
  }
  if (regs.SMPR !== prevRegs.SMPR) {
    return { text: `SMPR ← 0b${toBin(regs.SMPR, 3)}`, bg: '#dbeafe', stroke: '#2563eb', color: '#1e3a8a' };
  }
  if (apb.active) {
    return apb.pwrite
      ? {
          text: `APB WR 0x${apb.paddr.toString(16).toUpperCase().padStart(2, '0')}`,
          bg: '#dbeafe',
          stroke: '#2563eb',
          color: '#1e3a8a',
        }
      : {
          text: `APB RD DR=${toHex16(apb.prdata)}`,
          bg: '#fef3c7',
          stroke: '#d97706',
          color: '#78350f',
        };
  }
  return null;
}

const APB_WR_PTS: Array<[number, number]> = [
  [174, 178],
  [236, 178],
];
const APB_RD_PTS: Array<[number, number]> = [
  [236, 232],
  [174, 232],
];
const REGS_TO_SAR_PTS: Array<[number, number]> = [
  [472, 342],
  [572, 342],
];
const SAR_TO_REGS_PTS: Array<[number, number]> = [
  [572, 396],
  [472, 396],
];
const AWD_TO_REGS_PTS: Array<[number, number]> = [
  [934, 112],
  [934, 46],
  [452, 46],
  [452, 112],
];
const SAR_TO_AWD_PTS: Array<[number, number]> = [
  [922, 312],
  [922, 260],
];

export function AdcRtlDiagram({
  snapshot,
  locale,
  onJumpToHdl,
}: AdcRtlDiagramProps) {
  const [selectedBlock, setSelectedBlock] = useState<AdcBlockId>('adc_sar_core');
  const [portsExpanded, setPortsExpanded] = useState(false);
  const [spotlight, setSpotlight] = useState(true);

  const isActive = (w: AdcWireId) => snapshot.activeWires.includes(w);
  const blockDef = ADC_BLOCKS[selectedBlock];

  const activeBlocks = new Set<AdcBlockId>();
  if (snapshot.apb.active || snapshot.irq === 1) activeBlocks.add('cpu_apb');
  if (
    snapshot.apb.active ||
    snapshot.registerAccess !== 'none' ||
    isActive('sar_to_regs') ||
    isActive('awd_to_regs') ||
    snapshot.irq === 1
  ) {
    activeBlocks.add('adc_regs');
  }
  if (snapshot.sh.switchClosed || isActive('vin_to_sh') || isActive('vhold_to_sar')) {
    activeBlocks.add('adc_sh_frontend');
  }
  if (
    snapshot.sar.state !== 'ST_IDLE' ||
    snapshot.sar.sarDone === 1 ||
    isActive('regs_to_sar') ||
    isActive('sar_to_regs')
  ) {
    activeBlocks.add('adc_sar_core');
  }
  if (snapshot.awdTrip === 1 || isActive('regs_to_awd') || isActive('sar_to_awd') || isActive('awd_to_regs')) {
    activeBlocks.add('adc_awd');
  }

  const showAll = snapshot.phaseId === 'done';
  const blockOpacity = (id: AdcBlockId) => (!spotlight || showAll ? 1 : activeBlocks.has(id) ? 1 : 0.28);
  const wireOpacity = (active: boolean) => (!spotlight || showAll ? 1 : active ? 1 : 0.25);
  const blockBorder = (id: AdcBlockId, activeColor: string) =>
    activeBlocks.has(id) ? activeColor : selectedBlock === id ? '#ea580c' : '#c9bfae';
  const blockStrokeW = (id: AdcBlockId) => (activeBlocks.has(id) || selectedBlock === id ? 2.8 : 1.6);
  const wireClass = (active: boolean) => (active ? 'wire-flow' : '');

  const callout = buildRegCallout(snapshot);
  const hasEoc = (snapshot.regs.SR & ADC_SR_EOC) !== 0;
  const hasAwd = (snapshot.regs.SR & ADC_SR_AWD) !== 0;
  const hasOvr = (snapshot.regs.SR & ADC_SR_OVR) !== 0;
  const htrVal = snapshot.regs.HTR || ADC_HTR_DEFAULT;
  const htrVolts = (htrVal / 4096) * ADC_VREF;

  const { sar, sh } = snapshot;
  const sarBits = Array.from({ length: sar.nBits }, (_, i) => sar.nBits - 1 - i);
  const bitCellW = sar.nBits === 12 ? 29 : sar.nBits === 10 ? 34 : 42;
  const bitStripW = sar.nBits * (bitCellW + 3) - 3;
  const bitStripX = 594 + Math.max(0, (430 - bitStripW) / 2);

  const apbWrPos = pointOnPolyline(APB_WR_PTS, 0.52);
  const apbRdPos = pointOnPolyline(APB_RD_PTS, 0.52);
  const sarRegsPos = pointOnPolyline(SAR_TO_REGS_PTS, 0.5);
  const regsSarPos = pointOnPolyline(REGS_TO_SAR_PTS, 0.5);
  const awdRegsPos = pointOnPolyline(AWD_TO_REGS_PTS, 0.46);
  const sarAwdPos = pointOnPolyline(SAR_TO_AWD_PTS, 0.5);
  const vinBarPct = Math.max(0, Math.min(100, (snapshot.effectiveVin / ADC_VREF) * 100));
  const vdacBarPct = Math.max(0, Math.min(100, (sar.vDac / ADC_VREF) * 100));
  const capBarPct = Math.max(0, Math.min(100, (sh.vCap / ADC_VREF) * 100));
  const code12Pct = Math.max(0, Math.min(100, (sar.code12 / 4096) * 100));
  const htrPct = Math.max(0, Math.min(100, (htrVal / 4096) * 100));

  const handleSelectBlock = (id: AdcBlockId) => {
    setSelectedBlock(id);
    setPortsExpanded(true);
  };

  return (
    <div className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2.5 bg-[#EBE5DC]">
        <div className="flex items-center gap-2">
          <CircuitBoard className="h-4.5 w-4.5 text-orange-700" />
          <h2 className="text-sm font-bold text-stone-900">
            {locale === 'vi'
              ? 'Sơ Đồ Khối RTL — SAR ADC & Analog Watchdog'
              : 'RTL Block Diagram — SAR ADC & Analog Watchdog'}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSpotlight((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold transition ${
              spotlight
                ? 'border-orange-400 bg-[#FDEBD6] text-orange-800'
                : 'border-[#C9BFAE] bg-[#F3EFE8] text-stone-600 hover:text-stone-900'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {locale === 'vi' ? 'Spotlight' : 'Spotlight'} {spotlight ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* SVG Canvas */}
      <div className="p-2.5 bg-[#EBE5DC] overflow-x-auto">
        <svg viewBox="0 0 1080 526" className="w-full h-auto select-none">
          <defs>
            <marker id="adcArrow" markerWidth="8" markerHeight="8" refX="6.5" refY="4" orient="auto">
              <polygon points="0,1 7,4 0,7" fill="#78716c" />
            </marker>
            <marker id="adcArrowOrange" markerWidth="8" markerHeight="8" refX="6.5" refY="4" orient="auto">
              <polygon points="0,1 7,4 0,7" fill="#ea580c" />
            </marker>
            <marker id="adcArrowBlue" markerWidth="8" markerHeight="8" refX="6.5" refY="4" orient="auto">
              <polygon points="0,1 7,4 0,7" fill="#2563eb" />
            </marker>
            <marker id="adcArrowGreen" markerWidth="8" markerHeight="8" refX="6.5" refY="4" orient="auto">
              <polygon points="0,1 7,4 0,7" fill="#059669" />
            </marker>
            <marker id="adcArrowAmber" markerWidth="8" markerHeight="8" refX="6.5" refY="4" orient="auto">
              <polygon points="0,1 7,4 0,7" fill="#d97706" />
            </marker>
            <marker id="adcArrowRose" markerWidth="8" markerHeight="8" refX="6.5" refY="4" orient="auto">
              <polygon points="0,1 7,4 0,7" fill="#e11d48" />
            </marker>
            <filter id="adcTokenShadow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="1" stdDeviation="1.5" floodColor="#1c1917" floodOpacity="0.22" />
            </filter>
          </defs>

          {/* Subtle background dot grid */}
          <pattern id="adcGrid" width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="0.9" fill="#cfc5b4" />
          </pattern>
          <rect x="0" y="0" width="1080" height="526" fill="url(#adcGrid)" rx="10" />

          {/* ==== Wires (drawn behind blocks/tokens) ==== */}
          {/* APB write */}
          <g opacity={wireOpacity(isActive('apb_wr'))}>
            <polyline
              points="174,178 236,178"
              fill="none"
              stroke={isActive('apb_wr') ? '#2563eb' : '#9ca3af'}
              strokeWidth={isActive('apb_wr') ? 3 : 2}
              markerEnd={isActive('apb_wr') ? 'url(#adcArrowBlue)' : 'url(#adcArrow)'}
              className={wireClass(isActive('apb_wr'))}
            />
            <text x="205" y="154" textAnchor="middle" fill="#1e3a8a" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
              APB WR
            </text>
          </g>

          {/* APB read */}
          <g opacity={wireOpacity(isActive('apb_rd'))}>
            <polyline
              points="236,232 174,232"
              fill="none"
              stroke={isActive('apb_rd') ? '#d97706' : '#9ca3af'}
              strokeWidth={isActive('apb_rd') ? 3 : 2}
              markerEnd={isActive('apb_rd') ? 'url(#adcArrowAmber)' : 'url(#adcArrow)'}
              className={wireClass(isActive('apb_rd'))}
            />
            <text x="205" y="262" textAnchor="middle" fill="#78350f" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
              APB RD
            </text>
          </g>

          {/* IRQ line */}
          <g opacity={wireOpacity(snapshot.irq === 1)}>
            <polyline
              points="236,306 174,306"
              fill="none"
              stroke={snapshot.irq === 1 ? '#e11d48' : '#9ca3af'}
              strokeWidth={snapshot.irq === 1 ? 3 : 2}
              markerEnd={snapshot.irq === 1 ? 'url(#adcArrowRose)' : 'url(#adcArrow)'}
              className={wireClass(snapshot.irq === 1)}
            />
            <text x="205" y="284" textAnchor="middle" fill={snapshot.irq === 1 ? '#be123c' : '#57534e'} fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
              irq_o={snapshot.irq}
            </text>
          </g>

          {/* Regs -> SAR cfg/start */}
          <g opacity={wireOpacity(isActive('regs_to_sar'))}>
            <polyline
              points="472,342 572,342"
              fill="none"
              stroke={isActive('regs_to_sar') ? '#2563eb' : '#9ca3af'}
              strokeWidth={isActive('regs_to_sar') ? 3 : 2}
              markerEnd={isActive('regs_to_sar') ? 'url(#adcArrowBlue)' : 'url(#adcArrow)'}
              className={wireClass(isActive('regs_to_sar'))}
            />
            <text x="522" y="318" textAnchor="middle" fill="#1e3a8a" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
              RES/SMP/START
            </text>
          </g>

          {/* SAR -> Regs result */}
          <g opacity={wireOpacity(isActive('sar_to_regs'))}>
            <polyline
              points="572,396 472,396"
              fill="none"
              stroke={isActive('sar_to_regs') ? '#059669' : '#9ca3af'}
              strokeWidth={isActive('sar_to_regs') ? 3 : 2}
              markerEnd={isActive('sar_to_regs') ? 'url(#adcArrowGreen)' : 'url(#adcArrow)'}
              className={wireClass(isActive('sar_to_regs'))}
            />
            <text x="522" y="422" textAnchor="middle" fill="#065f46" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
              sar_code / done
            </text>
          </g>

          {/* Regs -> AWD HTR/AWDEN */}
          <g opacity={wireOpacity(isActive('regs_to_awd'))}>
            <polyline
              points="472,126 508,126 508,78 860,78 860,112"
              fill="none"
              stroke={isActive('regs_to_awd') ? '#2563eb' : '#a8a29e'}
              strokeWidth={isActive('regs_to_awd') ? 2.6 : 1.7}
              markerEnd={isActive('regs_to_awd') ? 'url(#adcArrowBlue)' : 'url(#adcArrow)'}
              className={wireClass(isActive('regs_to_awd'))}
            />
            <text x="684" y="99" textAnchor="middle" fill="#1e3a8a" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
              HTR={toHex12(htrVal)} · AWDEN
            </text>
          </g>

          {/* AWD -> Regs awd_trip_o */}
          <g opacity={wireOpacity(isActive('awd_to_regs'))}>
            <polyline
              points="934,112 934,46 452,46 452,112"
              fill="none"
              stroke={isActive('awd_to_regs') ? '#e11d48' : '#a8a29e'}
              strokeWidth={isActive('awd_to_regs') ? 3 : 1.8}
              markerEnd={isActive('awd_to_regs') ? 'url(#adcArrowRose)' : 'url(#adcArrow)'}
              className={wireClass(isActive('awd_to_regs'))}
            />
            <text x="694" y="24" textAnchor="middle" fill={hasAwd ? '#be123c' : '#57534e'} fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
              awd_trip_o={snapshot.awdTrip}
            </text>
          </g>

          {/* SAR -> S&H control */}
          <g opacity={wireOpacity(isActive('sh_sample_ctrl'))}>
            <polyline
              points="628,312 628,260"
              fill="none"
              stroke={isActive('sh_sample_ctrl') ? '#0891b2' : '#9ca3af'}
              strokeWidth={isActive('sh_sample_ctrl') ? 2.8 : 2}
              markerEnd={isActive('sh_sample_ctrl') ? 'url(#adcArrowOrange)' : 'url(#adcArrow)'}
              className={wireClass(isActive('sh_sample_ctrl'))}
            />
            <text x="618" y="290" textAnchor="end" fill="#0e7490" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
              sh_sample={sh.shSample}
            </text>
          </g>

          {/* S&H -> SAR vhold_a */}
          <g opacity={wireOpacity(isActive('vhold_to_sar'))}>
            <polyline
              points="724,260 724,312"
              fill="none"
              stroke={isActive('vhold_to_sar') ? '#ea580c' : '#9ca3af'}
              strokeWidth={isActive('vhold_to_sar') ? 2.8 : 2}
              markerEnd={isActive('vhold_to_sar') ? 'url(#adcArrowOrange)' : 'url(#adcArrow)'}
              className={wireClass(isActive('vhold_to_sar'))}
            />
            <text x="734" y="290" textAnchor="start" fill="#9a3412" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
              vhold_a={sh.vCap.toFixed(2)}V
            </text>
          </g>

          {/* SAR -> AWD code12 */}
          <g opacity={wireOpacity(isActive('sar_to_awd'))}>
            <polyline
              points="922,312 922,260"
              fill="none"
              stroke={isActive('sar_to_awd') ? '#059669' : '#9ca3af'}
              strokeWidth={isActive('sar_to_awd') ? 2.8 : 2}
              markerEnd={isActive('sar_to_awd') ? 'url(#adcArrowGreen)' : 'url(#adcArrow)'}
              className={wireClass(isActive('sar_to_awd'))}
            />
            <text x="958" y="290" textAnchor="start" fill="#065f46" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
              code12={toHex12(sar.code12)}
            </text>
          </g>

          {/* External analog input pad IN0 */}
          <g opacity={wireOpacity(isActive('vin_to_sh') || sh.switchClosed)}>
            <rect x="490" y="168" width="54" height="32" rx="6" fill="#d1fae5" stroke="#059669" strokeWidth="1.8" />
            <text x="517" y="182" textAnchor="middle" fill="#065f46" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="700">
              IN0
            </text>
            <text x="517" y="194" textAnchor="middle" fill="#064e3b" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.effectiveVin.toFixed(2)}V
            </text>
            <polyline points="544,184 572,184" fill="none" stroke="#059669" strokeWidth="2.4" markerEnd="url(#adcArrowGreen)" />
          </g>

          {/* ==== Block 1: CPU / APB2 Master ==== */}
          <g
            opacity={blockOpacity('cpu_apb')}
            className="cursor-pointer transition-opacity duration-200"
            onClick={() => handleSelectBlock('cpu_apb')}
          >
            <rect
              x="24"
              y="126"
              width="150"
              height="220"
              rx="10"
              fill="#f3efe8"
              stroke={blockBorder('cpu_apb', '#2563eb')}
              strokeWidth={blockStrokeW('cpu_apb')}
            />
            <rect x="24" y="126" width="150" height="34" rx="10" fill="#e5dfd4" />
            <rect x="24" y="148" width="150" height="12" fill="#e5dfd4" />
            <text x="99" y="147" textAnchor="middle" fill="#1c1917" fontSize="12.5" fontFamily="JetBrains Mono" fontWeight="700">
              CPU / APB2
            </text>
            <text x="99" y="186" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="Inter, sans-serif">
              Arm Cortex + NVIC
            </text>
            <rect x="40" y="204" width="118" height="32" rx="6" fill="#ebe5dc" stroke="#d2c8b8" />
            <text x="99" y="224" textAnchor="middle" fill="#1e3a8a" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              ADC1-&gt;{snapshot.activeRegister}
            </text>
            <rect
              x="40"
              y="252"
              width="118"
              height="36"
              rx="6"
              fill={snapshot.irq ? '#ffe4e6' : '#ebe5dc'}
              stroke={snapshot.irq ? '#e11d48' : '#d2c8b8'}
            />
            <text x="99" y="268" textAnchor="middle" fill={snapshot.irq ? '#9f1239' : '#57534e'} fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
              NVIC IRQ
            </text>
            <text x="99" y="281" textAnchor="middle" fill={snapshot.irq ? '#be123c' : '#78716c'} fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.irq ? 'ASSERTED' : 'IDLE'}
            </text>
          </g>

          {/* ==== Floating inline register-delta callout above adc_regs ==== */}
          {callout && (
            <g transform="translate(238, 62)" filter="url(#adcTokenShadow)">
              <rect x="0" y="0" width="198" height="28" rx="14" fill={callout.bg} stroke={callout.stroke} strokeWidth="2" />
              <text x="99" y="18" textAnchor="middle" fill={callout.color} fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
                {callout.text}
              </text>
            </g>
          )}

          {/* ==== Block 2: adc_regs ==== */}
          <g
            opacity={blockOpacity('adc_regs')}
            className="cursor-pointer transition-opacity duration-200"
            onClick={() => handleSelectBlock('adc_regs')}
          >
            <rect
              x="236"
              y="112"
              width="236"
              height="312"
              rx="10"
              fill="#f3efe8"
              stroke={blockBorder('adc_regs', '#ea580c')}
              strokeWidth={blockStrokeW('adc_regs')}
            />
            <rect x="236" y="112" width="236" height="34" rx="10" fill="#e5dfd4" />
            <rect x="236" y="134" width="236" height="12" fill="#e5dfd4" />
            <text x="354" y="133" textAnchor="middle" fill="#1c1917" fontSize="12.5" fontFamily="JetBrains Mono" fontWeight="700">
              adc_regs
            </text>

            {/* Register mini cards */}
            {[
              { name: 'SR', val: toHex16(snapshot.regs.SR), y: 158, hl: snapshot.activeRegister === 'SR' },
              { name: 'CR1', val: `0x${(snapshot.regs.CR1 >>> 0).toString(16).toUpperCase().padStart(8, '0').slice(-6)}`, y: 196, hl: snapshot.activeRegister === 'CR1' },
              { name: 'CR2', val: snapshot.regs.CR2 ? (snapshot.regs.CR2 & (1 << 30) ? 'ADON|SW' : 'ADON') : '0x0000', y: 234, hl: snapshot.activeRegister === 'CR2' },
              { name: 'SMPR', val: `${snapshot.sh.sampleTotal} ck`, y: 272, hl: snapshot.activeRegister === 'SMPR' },
              { name: 'HTR', val: toHex12(htrVal), y: 310, hl: snapshot.activeRegister === 'HTR' },
              { name: 'DR', val: toHex16(snapshot.regs.DR), y: 348, hl: snapshot.activeRegister === 'DR' },
            ].map((r) => (
              <g key={r.name}>
                <rect
                  x="252"
                  y={r.y}
                  width="204"
                  height="30"
                  rx="6"
                  fill={r.hl ? '#fdebd6' : '#ebe5dc'}
                  stroke={r.hl ? '#ea580c' : '#d2c8b8'}
                  strokeWidth={r.hl ? 2 : 1.2}
                />
                <text x="262" y={r.y + 19} fill={r.hl ? '#9a3412' : '#44403c'} fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
                  {r.name}
                </text>
                <text x="446" y={r.y + 19} textAnchor="end" fill={r.hl ? '#9a3412' : '#1c1917'} fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
                  {r.val}
                </text>
              </g>
            ))}

            {/* Status badges inside adc_regs */}
            <g transform="translate(252, 388)">
              {[
                { label: 'EOC', on: hasEoc, bg: '#dbeafe', stroke: '#2563eb', text: '#1e3a8a', x: 0 },
                { label: 'AWD', on: hasAwd, bg: '#fef3c7', stroke: '#d97706', text: '#78350f', x: 70 },
                { label: 'OVR', on: hasOvr, bg: '#ffe4e6', stroke: '#e11d48', text: '#9f1239', x: 140 },
              ].map((b) => (
                <g key={b.label} transform={`translate(${b.x}, 0)`}>
                  <rect
                    x="0"
                    y="0"
                    width="64"
                    height="24"
                    rx="12"
                    fill={b.on ? b.bg : '#e5dfd4'}
                    stroke={b.on ? b.stroke : '#c9bfae'}
                    strokeWidth={b.on ? 1.8 : 1}
                  />
                  <text x="32" y="15.5" textAnchor="middle" fill={b.on ? b.text : '#78716c'} fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
                    {b.label}={b.on ? 1 : 0}
                  </text>
                </g>
              ))}
            </g>
          </g>

          {/* ==== Block 3: adc_sh_frontend ==== */}
          <g
            opacity={blockOpacity('adc_sh_frontend')}
            className="cursor-pointer transition-opacity duration-200"
            onClick={() => handleSelectBlock('adc_sh_frontend')}
          >
            <rect
              x="572"
              y="112"
              width="210"
              height="148"
              rx="10"
              fill="#f3efe8"
              stroke={blockBorder('adc_sh_frontend', '#0891b2')}
              strokeWidth={blockStrokeW('adc_sh_frontend')}
            />
            <rect x="572" y="112" width="210" height="34" rx="10" fill="#e5dfd4" />
            <rect x="572" y="134" width="210" height="12" fill="#e5dfd4" />
            <text x="677" y="133" textAnchor="middle" fill="#1c1917" fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">
              adc_sh_frontend
            </text>

            {/* Animated S&H Switch */}
            <line x1="594" y1="184" x2="626" y2="184" stroke="#059669" strokeWidth="2.5" />
            <circle cx="626" cy="184" r="3.5" fill="#059669" />
            <line
              x1="626"
              y1="184"
              x2={sh.switchClosed ? 664 : 660}
              y2={sh.switchClosed ? 184 : 166}
              stroke={sh.switchClosed ? '#0891b2' : '#78716c'}
              strokeWidth="3"
              strokeLinecap="round"
            />
            <circle cx="664" cy="184" r="3.5" fill="#0891b2" />
            <line x1="664" y1="184" x2="692" y2="184" stroke="#0891b2" strokeWidth="2.5" />
            <text x="645" y="160" textAnchor="middle" fill={sh.switchClosed ? '#0e7490' : '#78716c'} fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="700">
              {sh.switchClosed ? 'TRACK' : 'HOLD'}
            </text>

            {/* Capacitor symbol + charge bar */}
            <line x1="692" y1="168" x2="692" y2="202" stroke="#0e7490" strokeWidth="2.5" />
            <line x1="704" y1="168" x2="704" y2="202" stroke="#0e7490" strokeWidth="2.5" />
            <line x1="704" y1="184" x2="720" y2="184" stroke="#57534e" strokeWidth="2" />
            <text x="742" y="180" textAnchor="middle" fill="#0e7490" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
              Chold
            </text>
            <text x="742" y="194" textAnchor="middle" fill="#1c1917" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              {sh.vCap.toFixed(2)}V
            </text>

            {/* Charge progress bar */}
            <rect x="594" y="218" width="166" height="14" rx="7" fill="#ebe5dc" stroke="#d2c8b8" />
            <rect x="595" y="219" width={(164 * capBarPct) / 100} height="12" rx="6" fill="#0891b2" />
            <text x="677" y="247" textAnchor="middle" fill="#57534e" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="700">
              Charge: {sh.chargePct}% ({sh.sampleStep}/{sh.sampleTotal} ck)
            </text>
          </g>

          {/* ==== Block 4: adc_awd ==== */}
          <g
            opacity={blockOpacity('adc_awd')}
            className="cursor-pointer transition-opacity duration-200"
            onClick={() => handleSelectBlock('adc_awd')}
          >
            <rect
              x="818"
              y="112"
              width="230"
              height="148"
              rx="10"
              fill={hasAwd ? '#fef3c7' : '#f3efe8'}
              stroke={hasAwd ? '#d97706' : blockBorder('adc_awd', '#d97706')}
              strokeWidth={blockStrokeW('adc_awd')}
            />
            <rect x="818" y="112" width="230" height="34" rx="10" fill={hasAwd ? '#fde68a' : '#e5dfd4'} />
            <rect x="818" y="134" width="230" height="12" fill={hasAwd ? '#fde68a' : '#e5dfd4'} />
            <text x="933" y="133" textAnchor="middle" fill="#1c1917" fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">
              adc_awd (Watchdog)
            </text>

            <text x="838" y="166" fill="#57534e" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
              code12: {toHex12(sar.code12)} ({sar.code12})
            </text>
            <text x="838" y="182" fill="#be123c" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
              HTR: {toHex12(htrVal)} (≈ {htrVolts.toFixed(2)}V)
            </text>

            {/* Threshold bar */}
            <rect x="838" y="196" width="190" height="18" rx="9" fill="#ebe5dc" stroke="#d2c8b8" />
            <rect
              x="839"
              y="197"
              width={(188 * code12Pct) / 100}
              height="16"
              rx="8"
              fill={hasAwd ? '#e11d48' : '#059669'}
              opacity="0.85"
            />
            <line
              x1={838 + (190 * htrPct) / 100}
              y1="191"
              x2={838 + (190 * htrPct) / 100}
              y2="219"
              stroke="#be123c"
              strokeWidth="2.4"
            />

            <text
              x="933"
              y="240"
              textAnchor="middle"
              fill={hasAwd ? '#be123c' : '#065f46'}
              fontSize="11"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {hasAwd ? 'TRIP: code12 > HTR!' : 'SAFE (≤ HTR)'}
            </text>
          </g>

          {/* ==== Block 5: adc_sar_core ==== */}
          <g
            opacity={blockOpacity('adc_sar_core')}
            className="cursor-pointer transition-opacity duration-200"
            onClick={() => handleSelectBlock('adc_sar_core')}
          >
            <rect
              x="572"
              y="312"
              width="476"
              height="190"
              rx="10"
              fill="#f3efe8"
              stroke={blockBorder('adc_sar_core', '#ea580c')}
              strokeWidth={blockStrokeW('adc_sar_core')}
            />
            <rect x="572" y="312" width="476" height="34" rx="10" fill="#e5dfd4" />
            <rect x="572" y="334" width="476" height="12" fill="#e5dfd4" />
            <text x="810" y="333" textAnchor="middle" fill="#1c1917" fontSize="12.5" fontFamily="JetBrains Mono" fontWeight="700">
              adc_sar_core — {sar.nBits}-bit Binary Search ({sar.state})
            </text>

            {/* Live Vdac vs Vin comparator bars */}
            <g transform="translate(594, 360)">
              <text x="0" y="10" fill="#065f46" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
                Vin = {snapshot.effectiveVin.toFixed(2)}V
              </text>
              <rect x="108" y="0" width="232" height="14" rx="7" fill="#ebe5dc" stroke="#d2c8b8" />
              <rect x="109" y="1" width={(230 * vinBarPct) / 100} height="12" rx="6" fill="#059669" />

              <text x="0" y="32" fill="#9a3412" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
                Vdac = {sar.vDac.toFixed(3)}V
              </text>
              <rect x="108" y="22" width="232" height="14" rx="7" fill="#ebe5dc" stroke="#d2c8b8" />
              <rect x="109" y="23" width={(230 * vdacBarPct) / 100} height="12" rx="6" fill="#ea580c" />

              {/* Comparator badge */}
              <rect
                x="352"
                y="0"
                width="80"
                height="36"
                rx="8"
                fill={sar.state === 'ST_CONVERT' ? (sar.compOut ? '#d1fae5' : '#ffe4e6') : '#ebe5dc'}
                stroke={sar.state === 'ST_CONVERT' ? (sar.compOut ? '#059669' : '#e11d48') : '#d2c8b8'}
                strokeWidth="1.8"
              />
              <text x="392" y="15" textAnchor="middle" fill="#44403c" fontSize="9" fontFamily="JetBrains Mono" fontWeight="700">
                comp_o
              </text>
              <text
                x="392"
                y="29"
                textAnchor="middle"
                fill={sar.state === 'ST_CONVERT' ? (sar.compOut ? '#065f46' : '#be123c') : '#78716c'}
                fontSize="11.5"
                fontFamily="JetBrains Mono"
                fontWeight="700"
              >
                {sar.state === 'ST_CONVERT' ? (sar.compOut ? '1 KEEP' : '0 CLR') : '—'}
              </text>
            </g>

            {/* MSB -> LSB bit cells */}
            <text x="810" y="422" textAnchor="middle" fill="#57534e" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
              SAR Register (MSB → LSB) · Code = {sar.currentCode} (0x{sar.currentCode.toString(16).toUpperCase().padStart(3, '0')})
            </text>
            <g>
              {sarBits.map((bitPos, idx) => {
                const bx = bitStripX + idx * (bitCellW + 3);
                const isTrial = sar.state === 'ST_CONVERT' && sar.bitIdx === bitPos;
                const isDecided = (sar.decidedMask & (1 << bitPos)) !== 0;
                const bitVal = isDecided ? (sar.currentCode >>> bitPos) & 1 : 0;

                let fill = '#ebe5dc';
                let stroke = '#d2c8b8';
                let txt = '#78716c';
                if (isTrial) {
                  fill = '#fdebd6';
                  stroke = '#ea580c';
                  txt = '#9a3412';
                } else if (isDecided && bitVal === 1) {
                  fill = '#d1fae5';
                  stroke = '#059669';
                  txt = '#064e3b';
                } else if (isDecided && bitVal === 0) {
                  fill = '#e5dfd4';
                  stroke = '#a8a29e';
                  txt = '#44403c';
                }

                return (
                  <g key={bitPos} transform={`translate(${bx}, 432)`}>
                    <rect x="0" y="0" width={bitCellW} height="48" rx="6" fill={fill} stroke={stroke} strokeWidth={isTrial ? 2.4 : 1.4} />
                    <text x={bitCellW / 2} y="14" textAnchor="middle" fill="#78716c" fontSize="8.5" fontFamily="JetBrains Mono">
                      b{bitPos}
                    </text>
                    <text x={bitCellW / 2} y="34" textAnchor="middle" fill={txt} fontSize="14" fontFamily="JetBrains Mono" fontWeight="700">
                      {isDecided ? bitVal : isTrial ? '?' : '·'}
                    </text>
                  </g>
                );
              })}
            </g>
          </g>

          {/* ==== Moving wire tokens ==== */}
          {isActive('apb_wr') && (
            <g transform={`translate(${apbWrPos.x}, ${apbWrPos.y})`} filter="url(#adcTokenShadow)">
              <rect x="-24" y="-11" width="48" height="22" rx="11" fill="#2563eb" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
                WR
              </text>
            </g>
          )}
          {isActive('apb_rd') && (
            <g transform={`translate(${apbRdPos.x}, ${apbRdPos.y})`} filter="url(#adcTokenShadow)">
              <rect x="-26" y="-11" width="52" height="22" rx="11" fill="#d97706" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="700">
                {toHex16(snapshot.regs.DR)}
              </text>
            </g>
          )}
          {isActive('regs_to_sar') && (
            <g transform={`translate(${regsSarPos.x}, ${regsSarPos.y})`} filter="url(#adcTokenShadow)">
              <rect x="-28" y="-11" width="56" height="22" rx="11" fill="#2563eb" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="700">
                CFG
              </text>
            </g>
          )}
          {isActive('sar_to_regs') && (
            <g transform={`translate(${sarRegsPos.x}, ${sarRegsPos.y})`} filter="url(#adcTokenShadow)">
              <rect x="-28" y="-11" width="56" height="22" rx="11" fill="#059669" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="700">
                {toHex16(snapshot.regs.DR)}
              </text>
            </g>
          )}
          {isActive('sar_to_awd') && (
            <g transform={`translate(${sarAwdPos.x}, ${sarAwdPos.y})`} filter="url(#adcTokenShadow)">
              <rect x="-26" y="-11" width="52" height="22" rx="11" fill="#059669" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="700">
                {toHex12(sar.code12)}
              </text>
            </g>
          )}
          {isActive('awd_to_regs') && (
            <g transform={`translate(${awdRegsPos.x}, ${awdRegsPos.y})`} filter="url(#adcTokenShadow)">
              <rect x="-26" y="-11" width="52" height="22" rx="11" fill="#e11d48" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="700">
                AWD!
              </text>
            </g>
          )}
        </svg>
      </div>

      {/* Collapsible Port Inspector */}
      <div className="border-t border-[#D2C8B8] bg-[#EBE5DC] px-3.5 py-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-orange-300 bg-[#FDEBD6] text-orange-700 shrink-0">
              {selectedBlock === 'cpu_apb' ? <Cpu className="h-4 w-4" /> : <Zap className="h-4 w-4" />}
            </span>
            <span className="font-mono text-[13px] font-bold text-stone-900 shrink-0">
              {blockDef.title}
            </span>
            <span className="text-xs text-stone-700 truncate">{tr(blockDef.subtitle, locale)}</span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setPortsExpanded((e) => !e)}
              className="inline-flex items-center gap-1 rounded-md border border-[#C9BFAE] bg-[#F3EFE8] px-2.5 py-1 text-xs font-semibold text-stone-800 hover:border-orange-400 hover:text-orange-800 transition"
            >
              {portsExpanded
                ? locale === 'vi'
                  ? 'Thu gọn cổng'
                  : 'Hide ports'
                : locale === 'vi'
                  ? `Cổng I/O (${blockDef.ports.length})`
                  : `I/O Ports (${blockDef.ports.length})`}
              {portsExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>

            {blockDef.hdlModule && (
              <button
                type="button"
                onClick={() => onJumpToHdl(blockDef.hdlModule!)}
                className="inline-flex items-center gap-1 rounded-md border border-orange-400 bg-[#FDEBD6] px-2.5 py-1 text-xs font-mono font-bold text-orange-800 hover:bg-orange-200/80 transition"
              >
                {locale === 'vi' ? `Xem mã ${blockDef.hdlModule}.sv` : `Jump to ${blockDef.hdlModule}.sv`}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {portsExpanded && (
          <div className="space-y-2 pt-2 border-t border-[#D2C8B8]">
            <p className="text-xs text-stone-700 leading-relaxed">{tr(blockDef.summary, locale)}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
              {blockDef.ports.map((port) => (
                <div key={port.name} className="rounded-md border border-[#D2C8B8] bg-[#F3EFE8] px-2.5 py-2 text-xs">
                  <div className="flex items-center justify-between gap-1.5 font-mono">
                    <span className="font-bold text-stone-900 truncate">{port.name}</span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        port.group === 'analog'
                          ? 'bg-cyan-100 text-cyan-900 border border-cyan-300'
                          : port.direction === 'input'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : 'bg-[#FDEBD6] text-orange-800 border border-orange-300'
                      }`}
                    >
                      {port.direction === 'input' ? 'IN' : 'OUT'} {port.widthLabel}
                    </span>
                  </div>
                  <p className="text-stone-700 leading-snug mt-1">{tr(port.description, locale)}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
