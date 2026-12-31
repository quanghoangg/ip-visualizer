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
import { TIMER_BLOCKS, type TimerBlockId, type TimerHdlModuleId } from './ports';
import {
  TIM_SR_CC1IF,
  TIM_SR_CC1OF,
  TIM_SR_UIF,
  toHex16,
  toHex8,
} from './registers';
import type { TimerFunc, TimerSnapshot, TimerWireId } from './simulator';

interface TimerRtlDiagramProps {
  snapshot: TimerSnapshot;
  func: TimerFunc;
  locale: Locale;
  onJumpToHdl: (moduleId: TimerHdlModuleId) => void;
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

function buildRegCallout(snapshot: TimerSnapshot): CalloutInfo | null {
  const { regs, prevRegs, apb } = snapshot;

  if (regs.SR !== prevRegs.SR) {
    if ((regs.SR & TIM_SR_CC1OF) && !(prevRegs.SR & TIM_SR_CC1OF)) {
      return { text: 'SR.CC1OF: 0→1!', bg: '#ffe4e6', stroke: '#e11d48', color: '#9f1239' };
    }
    if ((regs.SR & TIM_SR_CC1IF) && !(prevRegs.SR & TIM_SR_CC1IF)) {
      return { text: `CCR1←${regs.CCR1} · CC1IF=1`, bg: '#d1fae5', stroke: '#059669', color: '#064e3b' };
    }
    if (!(regs.SR & TIM_SR_CC1IF) && (prevRegs.SR & TIM_SR_CC1IF)) {
      return { text: `RD CCR1=${regs.CCR1} · CC1IF=0`, bg: '#fef3c7', stroke: '#d97706', color: '#78350f' };
    }
    if ((regs.SR & TIM_SR_UIF) && !(prevRegs.SR & TIM_SR_UIF)) {
      return { text: 'UEV → SR.UIF=1', bg: '#dbeafe', stroke: '#2563eb', color: '#1e3a8a' };
    }
    if (!(regs.SR & TIM_SR_UIF) && (prevRegs.SR & TIM_SR_UIF)) {
      return { text: 'SR.UIF: 1→0 (ISR)', bg: '#fef3c7', stroke: '#d97706', color: '#78350f' };
    }
  }
  if (regs.CR1 !== prevRegs.CR1) {
    return { text: `CR1 ← ${toHex16(regs.CR1)}`, bg: '#dbeafe', stroke: '#2563eb', color: '#1e3a8a' };
  }
  if (regs.PSC !== prevRegs.PSC) {
    return { text: `PSC ← ${regs.PSC} (÷${regs.PSC + 1})`, bg: '#dbeafe', stroke: '#2563eb', color: '#1e3a8a' };
  }
  if (regs.ARR !== prevRegs.ARR) {
    return { text: `ARR ← ${regs.ARR}`, bg: '#dbeafe', stroke: '#2563eb', color: '#1e3a8a' };
  }
  if (regs.CCR1 !== prevRegs.CCR1 && apb.active) {
    return { text: `CCR1 ← ${regs.CCR1}`, bg: '#dbeafe', stroke: '#2563eb', color: '#1e3a8a' };
  }
  if (apb.active) {
    return apb.pwrite
      ? {
          text: `APB WR 0x${apb.paddr.toString(16).toUpperCase().padStart(2, '0')}=${toHex8(apb.pwdata)}`,
          bg: '#dbeafe',
          stroke: '#2563eb',
          color: '#1e3a8a',
        }
      : {
          text: `APB RD 0x${apb.paddr.toString(16).toUpperCase().padStart(2, '0')}=${toHex8(apb.prdata)}`,
          bg: '#fef3c7',
          stroke: '#d97706',
          color: '#78350f',
        };
  }
  return null;
}

// Wire polylines for tick-driven moving tokens
const APB_WR_PTS: Array<[number, number]> = [[164, 210], [224, 210]];
const APB_RD_PTS: Array<[number, number]> = [[224, 258], [164, 258]];
const CK_CNT_PTS: Array<[number, number]> = [[716, 130], [716, 168]];
const CNT_CC1_PTS: Array<[number, number]> = [[716, 336], [716, 378]];
const CC1_REGS_PTS: Array<[number, number]> = [[520, 444], [344, 444], [344, 344]];
const PWM_OUT_PTS: Array<[number, number]> = [[912, 424], [1052, 424]];
const IC_IN_PTS: Array<[number, number]> = [[1052, 464], [912, 464]];

export function TimerRtlDiagram({
  snapshot,
  func,
  locale,
  onJumpToHdl,
}: TimerRtlDiagramProps) {
  const [selectedBlock, setSelectedBlock] = useState<TimerBlockId>('tim_counter');
  const [portsExpanded, setPortsExpanded] = useState(false);
  const [spotlight, setSpotlight] = useState(true);

  const isIc = func === 'input_capture';
  const isActive = (w: TimerWireId) => snapshot.activeWires.includes(w);
  const blockDef = TIMER_BLOCKS[selectedBlock];

  const activeBlocks = new Set<TimerBlockId>();
  if (snapshot.apb.active || snapshot.irq === 1) activeBlocks.add('cpu_apb');
  if (
    snapshot.apb.active ||
    snapshot.registerAccess !== 'none' ||
    isActive('uev_wire') ||
    isActive('cc1_to_regs') ||
    snapshot.irq === 1
  ) {
    activeBlocks.add('tim_regs');
  }
  if (isActive('regs_to_psc') || snapshot.prescaler.ckCnt === 1) {
    activeBlocks.add('tim_prescaler');
  }
  if (
    isActive('ck_cnt_wire') ||
    isActive('cnt_to_cc1') ||
    snapshot.counter.uev === 1 ||
    snapshot.phaseId === 'run'
  ) {
    activeBlocks.add('tim_counter');
  }
  if (
    isActive('regs_to_cc1') ||
    isActive('ch1_pwm_wire') ||
    isActive('ch1_ic_wire') ||
    isActive('cc1_to_regs') ||
    snapshot.phaseId === 'run'
  ) {
    activeBlocks.add('tim_cc1');
  }

  const blockOpacity = (id: TimerBlockId) => (!spotlight ? 1 : activeBlocks.has(id) ? 1 : 0.3);
  const wireOpacity = (active: boolean) => (!spotlight ? 1 : active ? 1 : 0.25);
  const blockBorder = (id: TimerBlockId, activeColor: string) => {
    if (activeBlocks.has(id)) return activeColor;
    if (selectedBlock === id) return '#ea580c';
    return '#c9bfae';
  };
  const blockStrokeWidth = (id: TimerBlockId) =>
    activeBlocks.has(id) || selectedBlock === id ? 2.6 : 1.6;
  const wireClass = (active: boolean) => (active ? 'wire-flow' : '');

  const handleSelectBlock = (id: TimerBlockId) => {
    setSelectedBlock(id);
    setPortsExpanded(true);
  };

  // Visual bar ratios
  const pscFillRatio =
    snapshot.prescaler.divFactor > 0
      ? (snapshot.prescaler.pscCnt + 1) / snapshot.prescaler.divFactor
      : 1;
  const cntRatio =
    snapshot.counter.arr > 0
      ? Math.max(0, Math.min(1, snapshot.counter.cnt / snapshot.counter.arr))
      : 0;
  const ccrRatio =
    snapshot.counter.arr > 0
      ? Math.max(0, Math.min(1, snapshot.regs.CCR1 / snapshot.counter.arr))
      : 0;

  const hasUif = (snapshot.regs.SR & TIM_SR_UIF) !== 0;
  const hasCc1if = (snapshot.regs.SR & TIM_SR_CC1IF) !== 0;
  const hasCc1of = (snapshot.regs.SR & TIM_SR_CC1OF) !== 0;

  // Token positions driven directly by simulation tick
  const apbWrToken = pointOnPolyline(APB_WR_PTS, snapshot.apb.penable ? 0.65 : 0.3);
  const apbRdToken = pointOnPolyline(APB_RD_PTS, snapshot.apb.penable ? 0.65 : 0.3);
  const ckCntToken = pointOnPolyline(CK_CNT_PTS, 0.52);
  const cntCc1Token = pointOnPolyline(CNT_CC1_PTS, 0.5);
  const cc1RegsToken = pointOnPolyline(CC1_REGS_PTS, 0.42);
  const pwmOutToken = pointOnPolyline(PWM_OUT_PTS, 0.5);
  const icInToken = pointOnPolyline(IC_IN_PTS, 0.5);

  const callout = buildRegCallout(snapshot);

  return (
    <div className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2.5 bg-[#EBE5DC]">
        <div className="flex items-center gap-2">
          <CircuitBoard className="h-4.5 w-4.5 text-orange-700" />
          <h2 className="text-sm font-bold text-stone-900">
            {locale === 'vi'
              ? 'Sơ Đồ Kiến Trúc RTL (tim_top.sv)'
              : 'Internal RTL Block Diagram (tim_top.sv)'}
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setSpotlight((s) => !s)}
          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-mono font-semibold transition ${
            spotlight
              ? 'border-orange-400 bg-[#FDEBD6] text-orange-800'
              : 'border-[#C9BFAE] bg-[#F3EFE8] text-stone-600 hover:text-stone-900'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Spotlight {spotlight ? 'ON' : 'OFF'}
        </button>
      </div>

      {/* SVG Diagram */}
      <div className="p-2.5 bg-[#F3EFE8] overflow-x-auto">
        <svg
          viewBox="0 0 1080 532"
          className="w-full h-auto select-none"
          role="img"
          aria-label="Timer PWM Internal RTL Block Diagram"
        >
          <defs>
            <filter id="timWarmGlow" x="-15%" y="-15%" width="130%" height="130%">
              <feDropShadow dx="0" dy="2" stdDeviation="4" floodColor="#ea580c" floodOpacity="0.22" />
            </filter>
            <filter id="timTokenShadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#1c1917" floodOpacity="0.22" />
            </filter>
            <marker id="tArrOrange" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#ea580c" />
            </marker>
            <marker id="tArrBlue" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#2563eb" />
            </marker>
            <marker id="tArrEmerald" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#059669" />
            </marker>
            <marker id="tArrAmber" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#d97706" />
            </marker>
            <marker id="tArrViolet" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#7c3aed" />
            </marker>
            <marker id="tArrRose" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#e11d48" />
            </marker>
            <marker id="tArrMuted" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto">
              <path d="M0,0 L0,6 L5,3 z" fill="#9a8e7d" />
            </marker>
          </defs>

          {/* Outer module boundary: tim_top */}
          <rect
            x="194"
            y="16"
            width="750"
            height="498"
            rx="16"
            fill="#E5DFD4"
            stroke="#c9bfae"
            strokeWidth="1.6"
            strokeDasharray="8 6"
          />
          <text
            x="214"
            y="40"
            fill="#57534e"
            fontSize="13"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="700"
          >
            module tim_top (APB, ch1_ic_i, ch1_pwm_o, irq_o)
          </text>

          {/* ====== WIRES ====== */}

          {/* APB write bus */}
          <g style={{ opacity: wireOpacity(isActive('apb_bus')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 164 210 L 224 210"
              stroke={isActive('apb_bus') ? '#2563eb' : '#9a8e7d'}
              strokeWidth={isActive('apb_bus') ? 3.8 : 2}
              className={wireClass(isActive('apb_bus'))}
              markerEnd={isActive('apb_bus') ? 'url(#tArrBlue)' : 'url(#tArrMuted)'}
            />
            <text x="194" y="198" textAnchor="middle" fill="#1e3a8a" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              pwdata
            </text>
          </g>

          {/* APB read bus */}
          <g style={{ opacity: wireOpacity(isActive('apb_prdata')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 224 258 L 164 258"
              stroke={isActive('apb_prdata') ? '#d97706' : '#9a8e7d'}
              strokeWidth={isActive('apb_prdata') ? 3.8 : 2}
              className={wireClass(isActive('apb_prdata'))}
              markerEnd={isActive('apb_prdata') ? 'url(#tArrAmber)' : 'url(#tArrMuted)'}
            />
            <text x="194" y="277" textAnchor="middle" fill="#92400e" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              prdata
            </text>
          </g>

          {/* IRQ line */}
          <g style={{ opacity: wireOpacity(isActive('irq_line')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 294 344 L 294 404 L 92 404 L 92 318"
              fill="none"
              stroke={isActive('irq_line') ? '#d97706' : '#9a8e7d'}
              strokeWidth={isActive('irq_line') ? 3.5 : 1.8}
              className={wireClass(isActive('irq_line'))}
              markerEnd={isActive('irq_line') ? 'url(#tArrAmber)' : 'url(#tArrMuted)'}
            />
            <rect
              x="120"
              y="390"
              width="98"
              height="26"
              rx="7"
              fill={isActive('irq_line') ? '#fef3c7' : '#F3EFE8'}
              stroke={isActive('irq_line') ? '#d97706' : '#c9bfae'}
              strokeWidth="1.6"
            />
            <text
              x="169"
              y="408"
              textAnchor="middle"
              fill={isActive('irq_line') ? '#78350f' : '#57534e'}
              fontSize="11.5"
              fontWeight="700"
              fontFamily="JetBrains Mono"
            >
              irq_o = {snapshot.irq}
            </text>
          </g>

          {/* regs -> prescaler */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_psc')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 390 144 L 390 92 L 520 92"
              fill="none"
              stroke={isActive('regs_to_psc') ? '#7c3aed' : '#9a8e7d'}
              strokeWidth={isActive('regs_to_psc') ? 3 : 1.8}
              className={wireClass(isActive('regs_to_psc'))}
              markerEnd={isActive('regs_to_psc') ? 'url(#tArrViolet)' : 'url(#tArrMuted)'}
            />
            <text x="454" y="82" textAnchor="middle" fill="#5b21b6" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              PSC={snapshot.regs.PSC} (÷{snapshot.prescaler.divFactor})
            </text>
          </g>

          {/* prescaler -> counter (ck_cnt) */}
          <g style={{ opacity: wireOpacity(isActive('ck_cnt_wire')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 716 130 L 716 168"
              stroke={isActive('ck_cnt_wire') ? '#7c3aed' : '#9a8e7d'}
              strokeWidth={isActive('ck_cnt_wire') ? 3.8 : 2}
              className={wireClass(isActive('ck_cnt_wire'))}
              markerEnd={isActive('ck_cnt_wire') ? 'url(#tArrViolet)' : 'url(#tArrMuted)'}
            />
            <text x="772" y="153" textAnchor="start" fill="#5b21b6" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              ck_cnt={snapshot.prescaler.ckCnt}
            </text>
          </g>

          {/* regs -> counter (ARR, DIR, CMS) */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_cnt')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 454 218 L 520 218"
              stroke={isActive('regs_to_cnt') ? '#2563eb' : '#9a8e7d'}
              strokeWidth={isActive('regs_to_cnt') ? 3.2 : 1.8}
              className={wireClass(isActive('regs_to_cnt'))}
              markerEnd={isActive('regs_to_cnt') ? 'url(#tArrBlue)' : 'url(#tArrMuted)'}
            />
            <text x="487" y="207" textAnchor="middle" fill="#1e3a8a" fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono">
              ARR={snapshot.regs.ARR}
            </text>
          </g>

          {/* counter -> regs (uev_o + cnt_o) */}
          <g style={{ opacity: wireOpacity(isActive('uev_wire') || isActive('cnt_to_regs')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 520 278 L 454 278"
              stroke={isActive('uev_wire') ? '#2563eb' : isActive('cnt_to_regs') ? '#ea580c' : '#9a8e7d'}
              strokeWidth={isActive('uev_wire') ? 3.8 : 2}
              className={wireClass(isActive('uev_wire') || isActive('cnt_to_regs'))}
              markerEnd={isActive('uev_wire') ? 'url(#tArrBlue)' : isActive('cnt_to_regs') ? 'url(#tArrOrange)' : 'url(#tArrMuted)'}
            />
            <text x="487" y="296" textAnchor="middle" fill={isActive('uev_wire') ? '#1d4ed8' : '#78716c'} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono">
              {snapshot.counter.uev ? 'UEV!' : `cnt=${snapshot.counter.cnt}`}
            </text>
          </g>

          {/* counter -> cc1 (cnt_i) */}
          <g style={{ opacity: wireOpacity(isActive('cnt_to_cc1') || snapshot.phaseId === 'run'), transition: 'opacity 200ms ease' }}>
            <path
              d="M 716 336 L 716 378"
              stroke={isActive('cnt_to_cc1') ? '#ea580c' : '#9a8e7d'}
              strokeWidth={isActive('cnt_to_cc1') ? 3.8 : 2}
              className={wireClass(isActive('cnt_to_cc1'))}
              markerEnd={isActive('cnt_to_cc1') ? 'url(#tArrOrange)' : 'url(#tArrMuted)'}
            />
            <text x="728" y="362" textAnchor="start" fill="#9a3412" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              cnt_i={snapshot.counter.cnt}
            </text>
          </g>

          {/* regs -> cc1 (CCR1) */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_cc1')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 404 344 L 404 404 L 520 404"
              fill="none"
              stroke={isActive('regs_to_cc1') ? '#ea580c' : '#9a8e7d'}
              strokeWidth={isActive('regs_to_cc1') ? 3.2 : 1.8}
              className={wireClass(isActive('regs_to_cc1'))}
              markerEnd={isActive('regs_to_cc1') ? 'url(#tArrOrange)' : 'url(#tArrMuted)'}
            />
            <text x="462" y="394" textAnchor="middle" fill="#9a3412" fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono">
              CCR1={snapshot.regs.CCR1}
            </text>
          </g>

          {/* cc1 -> regs (capture event / cap_val) */}
          <g style={{ opacity: wireOpacity(isActive('cc1_to_regs')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 520 444 L 344 444 L 344 344"
              fill="none"
              stroke={hasCc1of && isActive('cc1_to_regs') ? '#e11d48' : isActive('cc1_to_regs') ? '#059669' : '#9a8e7d'}
              strokeWidth={isActive('cc1_to_regs') ? 3.6 : 1.8}
              className={wireClass(isActive('cc1_to_regs'))}
              markerEnd={hasCc1of && isActive('cc1_to_regs') ? 'url(#tArrRose)' : isActive('cc1_to_regs') ? 'url(#tArrEmerald)' : 'url(#tArrMuted)'}
            />
            <text x="434" y="464" textAnchor="middle" fill={hasCc1of ? '#9f1239' : '#065f46'} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono">
              {snapshot.cc1.icRise ? `CAP=${snapshot.cc1.capturedVal}` : 'cc1_event'}
            </text>
          </g>

          {/* External ch1_pwm_o */}
          <g style={{ opacity: wireOpacity(!isIc && isActive('ch1_pwm_wire')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 912 424 L 1052 424"
              stroke={!isIc && snapshot.cc1.ch1Pwm ? '#ea580c' : '#9a8e7d'}
              strokeWidth={!isIc && snapshot.cc1.ch1Pwm ? 4.2 : 2}
              className={wireClass(!isIc && snapshot.cc1.ch1Pwm === 1)}
              markerEnd={!isIc && snapshot.cc1.ch1Pwm ? 'url(#tArrOrange)' : 'url(#tArrMuted)'}
            />
            <text x="994" y="410" textAnchor="middle" fill="#9a3412" fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              pwm_o={snapshot.cc1.ch1Pwm}
            </text>
          </g>

          {/* External ch1_ic_i */}
          <g style={{ opacity: wireOpacity(isIc && isActive('ch1_ic_wire')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 1052 464 L 912 464"
              stroke={isIc && snapshot.cc1.ch1Ic ? '#059669' : '#9a8e7d'}
              strokeWidth={isIc && snapshot.cc1.ch1Ic ? 4.2 : 2}
              className={wireClass(isIc && snapshot.cc1.ch1Ic === 1)}
              markerEnd={isIc && snapshot.cc1.ch1Ic ? 'url(#tArrEmerald)' : 'url(#tArrMuted)'}
            />
            <text x="994" y="484" textAnchor="middle" fill="#065f46" fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              ic_i={snapshot.cc1.ch1Ic}
            </text>
          </g>

          {/* ====== BLOCKS ====== */}

          {/* 1. CPU / APB Master */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('cpu_apb'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('cpu_apb') ? 'url(#timWarmGlow)' : undefined}
            onClick={() => handleSelectBlock('cpu_apb')}
          >
            <rect
              x="18"
              y="156"
              width="146"
              height="162"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('cpu_apb', '#2563eb')}
              strokeWidth={blockStrokeWidth('cpu_apb')}
            />
            <text x="91" y="186" textAnchor="middle" fill="#1c1917" fontSize="15" fontWeight="700">
              CPU / NVIC
            </text>
            <text x="91" y="205" textAnchor="middle" fill="#57534e" fontSize="11.5" fontFamily="JetBrains Mono">
              APB Master
            </text>
            <rect x="30" y="218" width="122" height="44" rx="7" fill="#EBE5DC" stroke="#d2c8b8" />
            <text
              x="91"
              y="237"
              textAnchor="middle"
              fill={snapshot.apb.active ? '#1d4ed8' : '#57534e'}
              fontSize="12"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {snapshot.apb.active
                ? `${snapshot.apb.pwrite ? 'WR' : 'RD'} 0x${snapshot.apb.paddr.toString(16).toUpperCase().padStart(2, '0')}`
                : 'APB IDLE'}
            </text>
            <text x="91" y="253" textAnchor="middle" fill="#1c1917" fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.apb.active
                ? toHex8(snapshot.apb.pwrite ? snapshot.apb.pwdata : snapshot.apb.prdata)
                : '—'}
            </text>
            <rect
              x="30"
              y="272"
              width="122"
              height="32"
              rx="7"
              fill={snapshot.irq ? '#fef3c7' : '#EBE5DC'}
              stroke={snapshot.irq ? '#d97706' : '#d2c8b8'}
            />
            <text
              x="91"
              y="293"
              textAnchor="middle"
              fill={snapshot.irq ? '#78350f' : '#57534e'}
              fontSize="11"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              IRQ: {snapshot.irq ? 'PENDING' : 'LOW'}
            </text>
          </g>

          {/* 2. tim_regs */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('tim_regs'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('tim_regs') ? 'url(#timWarmGlow)' : undefined}
            onClick={() => handleSelectBlock('tim_regs')}
          >
            <rect
              x="224"
              y="144"
              width="230"
              height="200"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('tim_regs', '#ea580c')}
              strokeWidth={blockStrokeWidth('tim_regs')}
            />
            <text x="339" y="170" textAnchor="middle" fill="#9a3412" fontSize="15.5" fontFamily="JetBrains Mono" fontWeight="700">
              tim_regs
            </text>
            <text x="339" y="187" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">
              TIM_TypeDef @ 0x40000000
            </text>

            {/* Key status pills */}
            <rect x="240" y="198" width="94" height="32" rx="6" fill={hasUif ? '#dbeafe' : '#EBE5DC'} stroke={hasUif ? '#2563eb' : '#d2c8b8'} />
            <text x="287" y="218" textAnchor="middle" fill={hasUif ? '#1e3a8a' : '#57534e'} fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              UIF = {hasUif ? 1 : 0}
            </text>

            <rect x="344" y="198" width="94" height="32" rx="6" fill={hasCc1if ? '#d1fae5' : '#EBE5DC'} stroke={hasCc1if ? '#059669' : '#d2c8b8'} />
            <text x="391" y="218" textAnchor="middle" fill={hasCc1if ? '#064e3b' : '#57534e'} fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              CC1IF = {hasCc1if ? 1 : 0}
            </text>

            <rect x="240" y="238" width="198" height="30" rx="6" fill={hasCc1of ? '#ffe4e6' : '#EBE5DC'} stroke={hasCc1of ? '#e11d48' : '#d2c8b8'} />
            <text x="339" y="257" textAnchor="middle" fill={hasCc1of ? '#9f1239' : '#57534e'} fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              CC1OF (Overcapture) = {hasCc1of ? 1 : 0}
            </text>

            <rect x="240" y="276" width="198" height="54" rx="7" fill="#EBE5DC" stroke="#d2c8b8" />
            <text x="339" y="296" textAnchor="middle" fill="#1c1917" fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              PSC={snapshot.regs.PSC}  ARR={snapshot.regs.ARR}  CCR1={snapshot.regs.CCR1}
            </text>
            <text x="339" y="317" textAnchor="middle" fill="#78716c" fontSize="11" fontFamily="JetBrains Mono">
              CR1={toHex8(snapshot.regs.CR1)}  DIER={toHex8(snapshot.regs.DIER)}
            </text>
          </g>

          {/* 3. tim_prescaler (with live progress bar) */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('tim_prescaler'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('tim_prescaler') ? 'url(#timWarmGlow)' : undefined}
            onClick={() => handleSelectBlock('tim_prescaler')}
          >
            <rect
              x="520"
              y="52"
              width="392"
              height="78"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('tim_prescaler', '#7c3aed')}
              strokeWidth={blockStrokeWidth('tim_prescaler')}
            />
            <text x="540" y="79" fill="#4c1d95" fontSize="15" fontFamily="JetBrains Mono" fontWeight="700">
              tim_prescaler
            </text>
            <text x="892" y="79" textAnchor="end" fill="#5b21b6" fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">
              ÷(PSC+1) = ÷{snapshot.prescaler.divFactor} · cnt {snapshot.prescaler.pscCnt}/{snapshot.regs.PSC}
            </text>
            {/* Progress bar */}
            <rect x="540" y="92" width="352" height="22" rx="6" fill="#EBE5DC" stroke="#c9bfae" />
            <rect
              x="542"
              y="94"
              width={Math.max(4, 348 * pscFillRatio)}
              height="18"
              rx="5"
              fill={snapshot.prescaler.ckCnt ? '#7c3aed' : '#a78bfa'}
            />
            <text x="716" y="107" textAnchor="middle" fill="#1c1917" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.prescaler.ckCnt ? 'PULSE: ck_cnt = 1' : `Counting ck_psc...`}
            </text>
          </g>

          {/* 4. tim_counter (with live CNT vs CCR1 / ARR comparator bar) */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('tim_counter'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('tim_counter') ? 'url(#timWarmGlow)' : undefined}
            onClick={() => handleSelectBlock('tim_counter')}
          >
            <rect
              x="520"
              y="168"
              width="392"
              height="168"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('tim_counter', '#ea580c')}
              strokeWidth={blockStrokeWidth('tim_counter')}
            />
            <text x="540" y="196" fill="#9a3412" fontSize="15.5" fontFamily="JetBrains Mono" fontWeight="700">
              tim_counter
            </text>
            <text x="892" y="196" textAnchor="end" fill="#57534e" fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">
              dir: {snapshot.counter.dir.toUpperCase()} {snapshot.counter.dir === 'up' ? '▲' : '▼'}
            </text>

            {/* Giant numeric CNT readout */}
            <rect x="540" y="210" width="108" height="60" rx="8" fill="#FDEBD6" stroke="#ea580c" strokeWidth="1.8" />
            <text x="594" y="229" textAnchor="middle" fill="#9a3412" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              CNT
            </text>
            <text x="594" y="259" textAnchor="middle" fill="#7c2d12" fontSize="28" fontFamily="JetBrains Mono" fontWeight="800">
              {snapshot.counter.cnt}
            </text>

            {/* Visual CNT vs ARR bar + CCR1 marker */}
            <text x="664" y="226" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              0
            </text>
            <text x="892" y="226" textAnchor="end" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              ARR={snapshot.counter.arr}
            </text>
            <rect x="664" y="232" width="228" height="28" rx="6" fill="#EBE5DC" stroke="#c9bfae" />
            <rect
              x="666"
              y="234"
              width={Math.max(0, 224 * cntRatio)}
              height="24"
              rx="5"
              fill={
                !isIc && snapshot.cc1.ch1Pwm === 1
                  ? '#ea580c'
                  : snapshot.counter.uev === 1
                    ? '#2563eb'
                    : '#78716c'
              }
            />
            {!isIc && (
              <g>
                <line
                  x1={666 + 224 * ccrRatio}
                  y1="227"
                  x2={666 + 224 * ccrRatio}
                  y2="266"
                  stroke="#9a3412"
                  strokeWidth="2.5"
                  strokeDasharray="3 2"
                />
                <text
                  x={666 + 224 * ccrRatio}
                  y="279"
                  textAnchor="middle"
                  fill="#9a3412"
                  fontSize="10.5"
                  fontFamily="JetBrains Mono"
                  fontWeight="700"
                >
                  CCR1={snapshot.regs.CCR1}
                </text>
              </g>
            )}

            <rect x="540" y="290" width="352" height="32" rx="7" fill={snapshot.counter.uev ? '#dbeafe' : '#EBE5DC'} stroke={snapshot.counter.uev ? '#2563eb' : '#d2c8b8'} />
            <text x="716" y="311" textAnchor="middle" fill={snapshot.counter.uev ? '#1e3a8a' : '#44403c'} fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.counter.uev
                ? 'UPDATE EVENT (UEV = 1) → SR.UIF = 1'
                : `Period = ${snapshot.prescaler.divFactor} × (ARR=${snapshot.counter.arr})`}
            </text>
          </g>

          {/* 5. tim_cc1 */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('tim_cc1'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('tim_cc1') ? 'url(#timWarmGlow)' : undefined}
            onClick={() => handleSelectBlock('tim_cc1')}
          >
            <rect
              x="520"
              y="378"
              width="392"
              height="112"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('tim_cc1', isIc ? '#059669' : '#ea580c')}
              strokeWidth={blockStrokeWidth('tim_cc1')}
            />
            <text x="540" y="405" fill={isIc ? '#065f46' : '#9a3412'} fontSize="15" fontFamily="JetBrains Mono" fontWeight="700">
              tim_cc1 ({isIc ? 'Input Capture' : func.toUpperCase()})
            </text>

            <rect x="540" y="418" width="168" height="54" rx="7" fill="#EBE5DC" stroke="#d2c8b8" />
            <text x="624" y="438" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              {isIc ? 'Edge Detector (2-FF)' : 'Comparator'}
            </text>
            <text x="624" y="459" textAnchor="middle" fill="#1c1917" fontSize="13" fontFamily="JetBrains Mono" fontWeight="800">
              {isIc
                ? snapshot.cc1.icRise
                  ? 'RISE ↑ LATCH!'
                  : `ic_i = ${snapshot.cc1.ch1Ic}`
                : `${snapshot.counter.cnt} ${snapshot.counter.cnt < snapshot.regs.CCR1 ? '<' : '≥'} ${snapshot.regs.CCR1}`}
            </text>

            <rect
              x="722"
              y="418"
              width="170"
              height="54"
              rx="7"
              fill={
                isIc
                  ? hasCc1of
                    ? '#ffe4e6'
                    : snapshot.cc1.icRise
                      ? '#d1fae5'
                      : '#EBE5DC'
                  : snapshot.cc1.ch1Pwm
                    ? '#FDEBD6'
                    : '#EBE5DC'
              }
              stroke={
                isIc
                  ? hasCc1of
                    ? '#e11d48'
                    : snapshot.cc1.icRise
                      ? '#059669'
                      : '#d2c8b8'
                  : snapshot.cc1.ch1Pwm
                    ? '#ea580c'
                    : '#d2c8b8'
              }
            />
            <text x="807" y="438" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              {isIc ? 'Captured CCR1' : 'ch1_pwm_o'}
            </text>
            <text
              x="807"
              y="461"
              textAnchor="middle"
              fill={
                isIc
                  ? hasCc1of
                    ? '#9f1239'
                    : '#065f46'
                  : snapshot.cc1.ch1Pwm
                    ? '#9a3412'
                    : '#44403c'
              }
              fontSize="16"
              fontFamily="JetBrains Mono"
              fontWeight="800"
            >
              {isIc ? `${snapshot.regs.CCR1}` : snapshot.cc1.ch1Pwm ? 'HIGH (1)' : 'LOW (0)'}
            </text>
          </g>

          {/* ====== FLOATING REGISTER-DELTA CALLOUT ABOVE tim_regs ====== */}
          {callout && (
            <g transform="translate(339, 126)" filter="url(#timTokenShadow)">
              <rect
                x="-98"
                y="-15"
                width="196"
                height="26"
                rx="13"
                fill={callout.bg}
                stroke={callout.stroke}
                strokeWidth="2"
              />
              <text
                x="0"
                y="2.5"
                textAnchor="middle"
                fill={callout.color}
                fontSize="11.5"
                fontFamily="JetBrains Mono"
                fontWeight="800"
              >
                {callout.text}
              </text>
            </g>
          )}

          {/* ====== MOVING WIRE TOKENS ====== */}
          {isActive('apb_bus') && (
            <g transform={`translate(${apbWrToken.x}, ${apbWrToken.y})`} filter="url(#timTokenShadow)">
              <rect x="-26" y="-11" width="52" height="22" rx="11" fill="#2563eb" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.5" textAnchor="middle" fill="#fff" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
                {toHex8(snapshot.apb.pwdata)}
              </text>
            </g>
          )}

          {isActive('apb_prdata') && (
            <g transform={`translate(${apbRdToken.x}, ${apbRdToken.y})`} filter="url(#timTokenShadow)">
              <rect x="-26" y="-11" width="52" height="22" rx="11" fill="#d97706" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.5" textAnchor="middle" fill="#fff" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
                {toHex8(snapshot.apb.prdata)}
              </text>
            </g>
          )}

          {isActive('ck_cnt_wire') && (
            <g transform={`translate(${ckCntToken.x}, ${ckCntToken.y})`} filter="url(#timTokenShadow)">
              <rect x="-22" y="-10" width="44" height="20" rx="10" fill="#7c3aed" stroke="#f3efe8" strokeWidth="1.6" />
              <text x="0" y="3.5" textAnchor="middle" fill="#fff" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
                TICK
              </text>
            </g>
          )}

          {isActive('cnt_to_cc1') && (
            <g transform={`translate(${cntCc1Token.x}, ${cntCc1Token.y})`} filter="url(#timTokenShadow)">
              <rect x="-20" y="-10" width="40" height="20" rx="10" fill="#ea580c" stroke="#f3efe8" strokeWidth="1.6" />
              <text x="0" y="3.5" textAnchor="middle" fill="#fff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                {snapshot.counter.cnt}
              </text>
            </g>
          )}

          {isActive('cc1_to_regs') && (
            <g transform={`translate(${cc1RegsToken.x}, ${cc1RegsToken.y})`} filter="url(#timTokenShadow)">
              <rect x="-26" y="-11" width="52" height="22" rx="11" fill={hasCc1of ? '#e11d48' : '#059669'} stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.5" textAnchor="middle" fill="#fff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                {hasCc1of ? 'OF!' : `CAP=${snapshot.cc1.capturedVal}`}
              </text>
            </g>
          )}

          {!isIc && snapshot.cc1.ch1Pwm === 1 && (
            <g transform={`translate(${pwmOutToken.x}, ${pwmOutToken.y})`} filter="url(#timTokenShadow)">
              <rect x="-22" y="-11" width="44" height="22" rx="11" fill="#ea580c" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.5" textAnchor="middle" fill="#fff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                PWM
              </text>
            </g>
          )}

          {isIc && snapshot.cc1.ch1Ic === 1 && (
            <g transform={`translate(${icInToken.x}, ${icInToken.y})`} filter="url(#timTokenShadow)">
              <rect x="-22" y="-11" width="44" height="22" rx="11" fill="#059669" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.5" textAnchor="middle" fill="#fff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                IC↑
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
              {selectedBlock === 'cpu_apb' ? (
                <Cpu className="h-4 w-4" />
              ) : (
                <Zap className="h-4 w-4" />
              )}
            </span>
            <span className="font-mono text-[13px] font-bold text-stone-900 shrink-0">
              {blockDef.title}
            </span>
            <span className="text-xs text-stone-700 truncate">
              {tr(blockDef.subtitle, locale)}
            </span>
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
              {portsExpanded ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>

            {blockDef.hdlModule && (
              <button
                type="button"
                onClick={() => onJumpToHdl(blockDef.hdlModule!)}
                className="inline-flex items-center gap-1 rounded-md border border-orange-400 bg-[#FDEBD6] px-2.5 py-1 text-xs font-mono font-bold text-orange-800 hover:bg-orange-200/80 transition"
              >
                {blockDef.hdlModule}.sv
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {portsExpanded && (
          <div className="space-y-2 pt-2 border-t border-[#D2C8B8]">
            <p className="text-xs text-stone-700 leading-relaxed">
              {tr(blockDef.summary, locale)}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
              {blockDef.ports.map((port) => (
                <div
                  key={port.name}
                  className="rounded-md border border-[#D2C8B8] bg-[#F3EFE8] px-2.5 py-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-1.5 font-mono">
                    <span className="font-bold text-stone-900 truncate">{port.name}</span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        port.direction === 'input'
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-[#FDEBD6] text-orange-800 border border-orange-300'
                      }`}
                    >
                      {port.direction === 'input' ? 'IN' : 'OUT'} {port.widthLabel}
                    </span>
                  </div>
                  <p className="text-stone-700 leading-snug mt-1">
                    {tr(port.description, locale)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
