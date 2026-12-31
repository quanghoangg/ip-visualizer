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
import { WDT_BLOCKS, type WdtBlockId, type WdtHdlModuleId } from './ports';
import { toHex8, WWDG_SR_EWIF, WWDG_T_EWI_THRESHOLD, WWDG_T_RESET_VALUE } from './registers';
import type { WdtSnapshot, WdtWireId } from './simulator';

interface WdtRtlDiagramProps {
  snapshot: WdtSnapshot;
  locale: Locale;
  onJumpToHdl: (moduleId: WdtHdlModuleId) => void;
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

function buildRegCallout(snapshot: WdtSnapshot): CalloutInfo | null {
  const { regs, prevRegs, apb, windowChk } = snapshot;

  if (windowChk.earlyFault) {
    return {
      text: `EARLY FEED! T>${toHex8(windowChk.effectiveW)}`,
      bg: '#ffe4e6',
      stroke: '#e11d48',
      color: '#9f1239',
    };
  }
  if (windowChk.timeoutFault) {
    return {
      text: 'TIMEOUT! T: 0x40→0x3F',
      bg: '#ffe4e6',
      stroke: '#e11d48',
      color: '#9f1239',
    };
  }
  if ((regs.SR & WWDG_SR_EWIF) && !(prevRegs.SR & WWDG_SR_EWIF)) {
    return {
      text: 'SR.EWIF: 0→1 (T=0x40)',
      bg: '#fef3c7',
      stroke: '#d97706',
      color: '#78350f',
    };
  }
  if (regs.CFR !== prevRegs.CFR) {
    return {
      text: `CFR ← 0x${regs.CFR.toString(16).toUpperCase().padStart(3, '0')}`,
      bg: '#dbeafe',
      stroke: '#2563eb',
      color: '#1e3a8a',
    };
  }
  if (snapshot.counter.reloaded) {
    return {
      text: `CR.T ← ${toHex8(snapshot.counter.tVal)} (FEED)`,
      bg: '#d1fae5',
      stroke: '#059669',
      color: '#064e3b',
    };
  }
  if (regs.CR !== prevRegs.CR) {
    return {
      text: `CR.T: ${toHex8(prevRegs.CR & 0x7f)} → ${toHex8(regs.CR & 0x7f)}`,
      bg: '#fdebd6',
      stroke: '#ea580c',
      color: '#9a3412',
    };
  }
  if (apb.active) {
    return {
      text: `APB WR 0x${apb.paddr.toString(16).toUpperCase().padStart(2, '0')}=${toHex8(apb.pwdata)}`,
      bg: '#dbeafe',
      stroke: '#2563eb',
      color: '#1e3a8a',
    };
  }
  return null;
}

// Wire polylines for tick-driven moving tokens
const APB_WR_PTS: Array<[number, number]> = [
  [160, 206],
  [226, 206],
];
const CK_WDT_PTS: Array<[number, number]> = [
  [618, 132],
  [618, 178],
];
const FEED_TO_CNT_PTS: Array<[number, number]> = [
  [452, 248],
  [512, 248],
];
const CNT_TO_REGS_PTS: Array<[number, number]> = [
  [512, 294],
  [452, 294],
];
const CNT_TO_CHK_PTS: Array<[number, number]> = [
  [704, 326],
  [704, 372],
];
const RST_BACK_PTS: Array<[number, number]> = [
  [916, 446],
  [916, 526],
  [520, 526],
];
const IRQ_BACK_PTS: Array<[number, number]> = [
  [936, 404],
  [936, 492],
  [520, 492],
];

export function WdtRtlDiagram({ snapshot, locale, onJumpToHdl }: WdtRtlDiagramProps) {
  const [selectedBlock, setSelectedBlock] = useState<WdtBlockId>('wdt_window_chk');
  const [portsExpanded, setPortsExpanded] = useState(false);
  const [spotlight, setSpotlight] = useState(true);

  const isActive = (w: WdtWireId) => snapshot.activeWires.includes(w);
  const blockDef = WDT_BLOCKS[selectedBlock];

  const activeBlocks = new Set<WdtBlockId>();
  if (snapshot.apb.active || snapshot.windowChk.irqOut || snapshot.windowChk.rstOut) {
    activeBlocks.add('cpu_apb');
  }
  if (
    snapshot.apb.active ||
    snapshot.registerAccess !== 'none' ||
    isActive('regs_to_psc') ||
    isActive('regs_to_cnt') ||
    isActive('cnt_to_regs') ||
    isActive('chk_ewif')
  ) {
    activeBlocks.add('wdt_regs');
  }
  if (isActive('regs_to_psc') || snapshot.prescaler.ckWdt === 1) {
    activeBlocks.add('wdt_prescaler');
  }
  if (
    snapshot.counter.wdga === 1 ||
    snapshot.counter.reloaded ||
    isActive('ck_wdt') ||
    isActive('cnt_to_chk')
  ) {
    activeBlocks.add('wdt_counter');
  }
  if (
    isActive('cnt_to_chk') ||
    isActive('chk_ewif') ||
    isActive('irq_line') ||
    isActive('rst_line') ||
    snapshot.windowChk.feedWr === 1 ||
    snapshot.windowChk.rstOut === 1
  ) {
    activeBlocks.add('wdt_window_chk');
  }

  const blockOpacity = (id: WdtBlockId) => (!spotlight ? 1 : activeBlocks.has(id) ? 1 : 0.3);
  const wireOpacity = (active: boolean) => (!spotlight ? 1 : active ? 1 : 0.25);

  const blockBorder = (id: WdtBlockId, activeColor: string) => {
    if (activeBlocks.has(id)) return activeColor;
    if (selectedBlock === id) return '#ea580c';
    return '#c9bfae';
  };
  const blockStrokeWidth = (id: WdtBlockId) =>
    activeBlocks.has(id) || selectedBlock === id ? 2.8 : 1.6;
  const wireClass = (active: boolean) => (active ? 'wire-flow' : '');

  const handleSelectBlock = (id: WdtBlockId) => {
    setSelectedBlock(id);
    setPortsExpanded(true);
  };

  // Live 7-bit countdown bar geometry inside wdt_counter
  // Display scale maps [0x3E .. barMax] cleanly so zones are wide & legible
  const barX = 532;
  const barY = 258;
  const barW = 344;
  const barH = 22;
  const barMin = 0x3e;
  const barMax = Math.max(0x55, snapshot.windowChk.effectiveW === 0x7f ? 0x55 : snapshot.windowChk.effectiveW + 6);
  const xForT = (t: number) => {
    const clamped = Math.max(barMin, Math.min(barMax, t));
    return barX + ((clamped - barMin) / (barMax - barMin)) * barW;
  };
  const xResetEdge = xForT(WWDG_T_EWI_THRESHOLD);
  const xWindowEdge =
    snapshot.windowChk.effectiveW >= barMax ? barX + barW : xForT(snapshot.windowChk.effectiveW);
  const xNeedle = xForT(snapshot.counter.tVal);
  const isFreeMode = snapshot.windowChk.effectiveW === 0x7f;

  // Token positions driven by simulation tick
  const phaseFrac = ((snapshot.tick % 4) + 1) / 5;
  const apbTokenPos = pointOnPolyline(APB_WR_PTS, snapshot.apb.penable ? 0.65 : 0.3);
  const ckTokenPos = pointOnPolyline(CK_WDT_PTS, 0.52);
  const feedTokenPos = pointOnPolyline(FEED_TO_CNT_PTS, 0.55);
  const cntRegTokenPos = pointOnPolyline(CNT_TO_REGS_PTS, 0.48);
  const cntChkTokenPos = pointOnPolyline(CNT_TO_CHK_PTS, 0.5);
  const rstTokenPos = pointOnPolyline(RST_BACK_PTS, 0.3 + phaseFrac * 0.55);
  const irqTokenPos = pointOnPolyline(IRQ_BACK_PTS, 0.3 + phaseFrac * 0.55);

  const callout = buildRegCallout(snapshot);

  return (
    <div className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2.5 bg-[#EBE5DC]">
        <div className="flex items-center gap-2">
          <CircuitBoard className="h-4.5 w-4.5 text-orange-700" />
          <h2 className="text-sm font-bold text-stone-900">
            {locale === 'vi'
              ? 'Sơ Đồ Kiến Trúc RTL (wdt_top.sv)'
              : 'Internal RTL Block Diagram (wdt_top.sv)'}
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

      {/* Interactive SVG Diagram */}
      <div className="p-2.5 bg-[#F3EFE8] overflow-x-auto">
        <svg
          viewBox="0 0 1000 554"
          className="w-full h-auto select-none"
          role="img"
          aria-label="WWDG Internal RTL Block Diagram"
        >
          <defs>
            <filter id="wdtWarmGlow" x="-15%" y="-15%" width="130%" height="130%">
              <feDropShadow dx="0" dy="2" stdDeviation="4" floodColor="#ea580c" floodOpacity="0.22" />
            </filter>
            <filter id="wdtTokenShadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#1c1917" floodOpacity="0.22" />
            </filter>
            <marker id="wdtArrOrange" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#ea580c" />
            </marker>
            <marker id="wdtArrBlue" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#2563eb" />
            </marker>
            <marker id="wdtArrEmerald" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#059669" />
            </marker>
            <marker id="wdtArrAmber" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#d97706" />
            </marker>
            <marker id="wdtArrRose" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#e11d48" />
            </marker>
            <marker id="wdtArrViolet" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#7c3aed" />
            </marker>
            <marker id="wdtArrMuted" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto">
              <path d="M0,0 L0,6 L5,3 z" fill="#9a8e7d" />
            </marker>
          </defs>

          {/* Outer module boundary: wdt_top */}
          <rect
            x="194"
            y="18"
            width="768"
            height="460"
            rx="16"
            fill="#E5DFD4"
            stroke="#c9bfae"
            strokeWidth="1.6"
            strokeDasharray="8 6"
          />
          <text
            x="214"
            y="43"
            fill="#57534e"
            fontSize="13.5"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="700"
          >
            module wdt_top (APB1, irq_ewi_o, wdt_rst_o)
          </text>

          {/* ====== WIRES ====== */}

          {/* APB1 write bus (label at y=172, token centered at y=206, clearance >= 20px) */}
          <g style={{ opacity: wireOpacity(isActive('apb_bus')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 160 206 L 226 206"
              stroke={isActive('apb_bus') ? '#2563eb' : '#9a8e7d'}
              strokeWidth={isActive('apb_bus') ? 3.8 : 2}
              className={wireClass(isActive('apb_bus'))}
              markerEnd={isActive('apb_bus') ? 'url(#wdtArrBlue)' : 'url(#wdtArrMuted)'}
            />
            <text x="193" y="172" textAnchor="middle" fill="#1e3a8a" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              pwdata
            </text>
          </g>

          {/* regs -> prescaler (WDGTB / WDGA) */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_psc')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 452 152 L 484 152 L 484 90 L 512 90"
              fill="none"
              stroke={isActive('regs_to_psc') ? '#7c3aed' : '#9a8e7d'}
              strokeWidth={isActive('regs_to_psc') ? 3 : 1.8}
              className={wireClass(isActive('regs_to_psc'))}
              markerEnd={isActive('regs_to_psc') ? 'url(#wdtArrViolet)' : 'url(#wdtArrMuted)'}
            />
            <text x="484" y="72" textAnchor="middle" fill="#5b21b6" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              ÷{snapshot.prescaler.div}
            </text>
          </g>

          {/* prescaler -> counter (ck_wdt) — label offset right of moving token */}
          <g style={{ opacity: wireOpacity(isActive('ck_wdt')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 618 132 L 618 178"
              stroke={isActive('ck_wdt') ? '#7c3aed' : '#9a8e7d'}
              strokeWidth={isActive('ck_wdt') ? 3.5 : 1.8}
              className={wireClass(isActive('ck_wdt'))}
              markerEnd={isActive('ck_wdt') ? 'url(#wdtArrViolet)' : 'url(#wdtArrMuted)'}
            />
            <text x="692" y="159" textAnchor="start" fill="#5b21b6" fontSize="11.5" fontWeight="700" fontFamily="JetBrains Mono">
              ck_wdt={snapshot.prescaler.ckWdt}
            </text>
          </g>

          {/* regs -> counter (feed_wr / load_t) — label y=215, token center y=248 (gap 22px) */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_cnt')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 452 248 L 512 248"
              stroke={isActive('regs_to_cnt') ? '#059669' : '#9a8e7d'}
              strokeWidth={isActive('regs_to_cnt') ? 3.5 : 1.8}
              className={wireClass(isActive('regs_to_cnt'))}
              markerEnd={isActive('regs_to_cnt') ? 'url(#wdtArrEmerald)' : 'url(#wdtArrMuted)'}
            />
            <text x="482" y="215" textAnchor="middle" fill="#065f46" fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono">
              feed={snapshot.windowChk.feedWr}
            </text>
          </g>

          {/* counter -> regs (t_curr) — label y=325, token center y=294 (gap 20px) */}
          <g style={{ opacity: wireOpacity(isActive('cnt_to_regs')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 512 294 L 452 294"
              stroke={isActive('cnt_to_regs') ? '#ea580c' : '#9a8e7d'}
              strokeWidth={isActive('cnt_to_regs') ? 3.2 : 1.8}
              className={wireClass(isActive('cnt_to_regs'))}
              markerEnd={isActive('cnt_to_regs') ? 'url(#wdtArrOrange)' : 'url(#wdtArrMuted)'}
            />
            <text x="482" y="325" textAnchor="middle" fill="#9a3412" fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono">
              t_curr
            </text>
          </g>

          {/* regs -> window_chk (W[6:0], EWI) */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_chk')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 304 322 L 304 396 L 512 396"
              fill="none"
              stroke={isActive('regs_to_chk') ? '#2563eb' : '#9a8e7d'}
              strokeWidth={isActive('regs_to_chk') ? 3 : 1.8}
              className={wireClass(isActive('regs_to_chk'))}
              markerEnd={isActive('regs_to_chk') ? 'url(#wdtArrBlue)' : 'url(#wdtArrMuted)'}
            />
            <text x="408" y="380" textAnchor="middle" fill="#1e3a8a" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              W={toHex8(snapshot.windowChk.effectiveW)} · EWI={snapshot.regs.CFR & (1 << 9) ? 1 : 0}
            </text>
          </g>

          {/* window_chk -> regs (ewif_set) */}
          <g style={{ opacity: wireOpacity(isActive('chk_ewif')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 512 436 L 378 436 L 378 322"
              fill="none"
              stroke={isActive('chk_ewif') ? '#d97706' : '#9a8e7d'}
              strokeWidth={isActive('chk_ewif') ? 3.2 : 1.6}
              className={wireClass(isActive('chk_ewif'))}
              markerEnd={isActive('chk_ewif') ? 'url(#wdtArrAmber)' : 'url(#wdtArrMuted)'}
            />
            <text x="446" y="458" textAnchor="middle" fill="#92400e" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              ewif_set
            </text>
          </g>

          {/* counter -> window_chk (T[6:0], t6_fall) — label offset right of moving token */}
          <g style={{ opacity: wireOpacity(isActive('cnt_to_chk')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 704 326 L 704 372"
              stroke={isActive('cnt_to_chk') ? '#ea580c' : '#9a8e7d'}
              strokeWidth={isActive('cnt_to_chk') ? 3.6 : 1.8}
              className={wireClass(isActive('cnt_to_chk'))}
              markerEnd={isActive('cnt_to_chk') ? 'url(#wdtArrOrange)' : 'url(#wdtArrMuted)'}
            />
            <text x="762" y="354" textAnchor="start" fill="#9a3412" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              T={toHex8(snapshot.counter.tVal)} · T[6]={snapshot.counter.t6}
            </text>
          </g>

          {/* irq_ewi_o -> CPU/NVIC (bottom track y=492) */}
          <g style={{ opacity: wireOpacity(isActive('irq_line')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 896 404 L 936 404 L 936 492 L 122 492 L 122 364"
              fill="none"
              stroke={isActive('irq_line') ? '#d97706' : '#9a8e7d'}
              strokeWidth={isActive('irq_line') ? 3.4 : 1.8}
              className={wireClass(isActive('irq_line'))}
              markerEnd={isActive('irq_line') ? 'url(#wdtArrAmber)' : 'url(#wdtArrMuted)'}
            />
            <rect
              x="194"
              y="479"
              width="120"
              height="26"
              rx="7"
              fill={snapshot.windowChk.irqOut ? '#fef3c7' : '#F3EFE8'}
              stroke={snapshot.windowChk.irqOut ? '#d97706' : '#c9bfae'}
              strokeWidth="1.6"
            />
            <text
              x="254"
              y="497"
              textAnchor="middle"
              fill={snapshot.windowChk.irqOut ? '#78350f' : '#57534e'}
              fontSize="11.5"
              fontWeight="700"
              fontFamily="JetBrains Mono"
            >
              irq_ewi_o = {snapshot.windowChk.irqOut}
            </text>
          </g>

          {/* wdt_rst_o -> CPU/Reset Controller (bottom track y=526) */}
          <g style={{ opacity: wireOpacity(isActive('rst_line')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 896 446 L 916 446 L 916 526 L 62 526 L 62 364"
              fill="none"
              stroke={isActive('rst_line') ? '#e11d48' : '#9a8e7d'}
              strokeWidth={isActive('rst_line') ? 4 : 2}
              className={wireClass(isActive('rst_line'))}
              markerEnd={isActive('rst_line') ? 'url(#wdtArrRose)' : 'url(#wdtArrMuted)'}
            />
            <rect
              x="348"
              y="513"
              width="124"
              height="26"
              rx="7"
              fill={snapshot.windowChk.rstOut ? '#ffe4e6' : '#F3EFE8'}
              stroke={snapshot.windowChk.rstOut ? '#e11d48' : '#c9bfae'}
              strokeWidth="1.6"
            />
            <text
              x="410"
              y="531"
              textAnchor="middle"
              fill={snapshot.windowChk.rstOut ? '#9f1239' : '#57534e'}
              fontSize="11.5"
              fontWeight="700"
              fontFamily="JetBrains Mono"
            >
              wdt_rst_o = {snapshot.windowChk.rstOut}
            </text>
          </g>

          {/* ====== BLOCKS ====== */}

          {/* 1. CPU / NVIC / Reset Ctrl */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('cpu_apb'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('cpu_apb') ? 'url(#wdtWarmGlow)' : undefined}
            onClick={() => handleSelectBlock('cpu_apb')}
          >
            <rect
              x="18"
              y="156"
              width="142"
              height="208"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('cpu_apb', '#2563eb')}
              strokeWidth={blockStrokeWidth('cpu_apb')}
            />
            <text x="89" y="186" textAnchor="middle" fill="#1c1917" fontSize="15" fontWeight="700">
              CPU / NVIC
            </text>
            <text x="89" y="205" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">
              APB1 + Reset Ctrl
            </text>

            <rect x="30" y="218" width="118" height="44" rx="7" fill="#EBE5DC" stroke="#d2c8b8" />
            <text
              x="89"
              y="236"
              textAnchor="middle"
              fill={snapshot.apb.active ? '#1d4ed8' : '#57534e'}
              fontSize="11.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {snapshot.apb.active
                ? `WR 0x${snapshot.apb.paddr.toString(16).toUpperCase().padStart(2, '0')}`
                : 'APB IDLE'}
            </text>
            <text x="89" y="253" textAnchor="middle" fill="#1c1917" fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.apb.active ? toHex8(snapshot.apb.pwdata) : '—'}
            </text>

            <rect
              x="30"
              y="272"
              width="118"
              height="34"
              rx="7"
              fill={snapshot.windowChk.irqOut ? '#fef3c7' : '#EBE5DC'}
              stroke={snapshot.windowChk.irqOut ? '#d97706' : '#d2c8b8'}
            />
            <text
              x="89"
              y="294"
              textAnchor="middle"
              fill={snapshot.windowChk.irqOut ? '#78350f' : '#57534e'}
              fontSize="11"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              EWI: {snapshot.windowChk.irqOut ? 'IRQ!' : 'LOW'}
            </text>

            <rect
              x="30"
              y="314"
              width="118"
              height="34"
              rx="7"
              fill={snapshot.windowChk.rstOut ? '#ffe4e6' : '#EBE5DC'}
              stroke={snapshot.windowChk.rstOut ? '#e11d48' : '#d2c8b8'}
            />
            <text
              x="89"
              y="336"
              textAnchor="middle"
              fill={snapshot.windowChk.rstOut ? '#9f1239' : '#57534e'}
              fontSize="11"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              RST: {snapshot.windowChk.rstOut ? 'ACTIVE!' : 'LOW'}
            </text>
          </g>

          {/* Floating inline register-delta callout above wdt_regs */}
          {callout && (
            <g filter="url(#wdtTokenShadow)">
              <rect
                x="220"
                y="84"
                width="238"
                height="32"
                rx="16"
                fill={callout.bg}
                stroke={callout.stroke}
                strokeWidth="2"
              />
              <text
                x="339"
                y="105"
                textAnchor="middle"
                fill={callout.color}
                fontSize="12"
                fontFamily="JetBrains Mono"
                fontWeight="700"
              >
                {callout.text}
              </text>
            </g>
          )}

          {/* 2. wdt_regs */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('wdt_regs'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('wdt_regs') ? 'url(#wdtWarmGlow)' : undefined}
            onClick={() => handleSelectBlock('wdt_regs')}
          >
            <rect
              x="226"
              y="134"
              width="226"
              height="188"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('wdt_regs', '#ea580c')}
              strokeWidth={blockStrokeWidth('wdt_regs')}
            />
            <text x="339" y="162" textAnchor="middle" fill="#1c1917" fontSize="16" fontFamily="JetBrains Mono" fontWeight="700">
              wdt_regs
            </text>
            <text x="339" y="180" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">
              CR / CFR / SR (0x00..0x08)
            </text>

            <rect x="242" y="192" width="194" height="36" rx="7" fill="#fdebd6" stroke="#fb923c" />
            <text x="252" y="215" fill="#9a3412" fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              CR:
            </text>
            <text x="426" y="215" textAnchor="end" fill="#1c1917" fontSize="12.5" fontFamily="JetBrains Mono" fontWeight="700">
              {toHex8(snapshot.regs.CR)} (WDGA={snapshot.counter.wdga})
            </text>

            <rect x="242" y="236" width="194" height="36" rx="7" fill="#dbeafe" stroke="#60a5fa" />
            <text x="252" y="259" fill="#1e3a8a" fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              CFR:
            </text>
            <text x="426" y="259" textAnchor="end" fill="#1c1917" fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">
              W={toHex8(snapshot.windowChk.effectiveW)} ÷{snapshot.prescaler.div}
            </text>

            <rect
              x="242"
              y="280"
              width="194"
              height="32"
              rx="7"
              fill={snapshot.windowChk.ewif ? '#fef3c7' : '#EBE5DC'}
              stroke={snapshot.windowChk.ewif ? '#d97706' : '#d2c8b8'}
            />
            <text
              x="339"
              y="301"
              textAnchor="middle"
              fill={snapshot.windowChk.ewif ? '#78350f' : '#44403c'}
              fontSize="12"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              SR.EWIF = {snapshot.windowChk.ewif} (RC_W0)
            </text>
          </g>

          {/* 3. wdt_prescaler */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('wdt_prescaler'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('wdt_prescaler') ? 'url(#wdtWarmGlow)' : undefined}
            onClick={() => handleSelectBlock('wdt_prescaler')}
          >
            <rect
              x="512"
              y="48"
              width="212"
              height="84"
              rx="11"
              fill="#F3EFE8"
              stroke={blockBorder('wdt_prescaler', '#7c3aed')}
              strokeWidth={blockStrokeWidth('wdt_prescaler')}
            />
            <text x="618" y="75" textAnchor="middle" fill="#4c1d95" fontSize="15" fontFamily="JetBrains Mono" fontWeight="700">
              wdt_prescaler
            </text>
            <text x="618" y="93" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">
              WDGTB = {snapshot.prescaler.wdgtb} (÷{snapshot.prescaler.div})
            </text>
            <rect x="530" y="102" width="176" height="22" rx="5" fill="#EBE5DC" stroke="#d2c8b8" />
            <text
              x="618"
              y="117"
              textAnchor="middle"
              fill={snapshot.counter.wdga ? '#5b21b6' : '#57534e'}
              fontSize="11"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {snapshot.counter.wdga
                ? `cnt ${snapshot.prescaler.cnt}/${snapshot.prescaler.div - 1} · ck=${snapshot.prescaler.ckWdt}`
                : 'IDLE (WDGA=0)'}
            </text>
          </g>

          {/* 4. wdt_counter + LIVE 7-bit countdown bar */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('wdt_counter'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('wdt_counter') ? 'url(#wdtWarmGlow)' : undefined}
            onClick={() => handleSelectBlock('wdt_counter')}
          >
            <rect
              x="512"
              y="178"
              width="384"
              height="148"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('wdt_counter', '#ea580c')}
              strokeWidth={blockStrokeWidth('wdt_counter')}
            />
            <text x="532" y="205" fill="#1c1917" fontSize="15.5" fontFamily="JetBrains Mono" fontWeight="700">
              wdt_counter
            </text>
            <rect
              x="756"
              y="188"
              width="120"
              height="25"
              rx="6"
              fill={
                snapshot.windowChk.rstOut
                  ? '#e11d48'
                  : snapshot.counter.wdga
                    ? '#ea580c'
                    : '#e5dfd4'
              }
            />
            <text
              x="816"
              y="205"
              textAnchor="middle"
              fill={snapshot.counter.wdga || snapshot.windowChk.rstOut ? '#ffffff' : '#44403c'}
              fontSize="12"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              T = {toHex8(snapshot.counter.tVal)} ({snapshot.counter.tVal})
            </text>

            <text x="532" y="246" fill="#44403c" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              {locale === 'vi' ? 'Thanh đếm 7-bit CR.T[6:0]:' : '7-bit Countdown Bar CR.T[6:0]:'}
            </text>

            {/* Zone 1: Reset boundary <= 0x3F */}
            <rect
              x={barX}
              y={barY}
              width={Math.max(4, xResetEdge - barX)}
              height={barH}
              rx="4"
              fill="#fda4af"
              stroke="#e11d48"
              strokeWidth="1"
            />
            {/* Zone 2: Safe Feed Window [0x40..W] */}
            <rect
              x={xResetEdge}
              y={barY}
              width={Math.max(4, xWindowEdge - xResetEdge)}
              height={barH}
              fill="#a7f3d0"
              stroke="#059669"
              strokeWidth="1"
            />
            {/* Zone 3: Forbidden Early Feed (> W) */}
            {!isFreeMode && xWindowEdge < barX + barW && (
              <rect
                x={xWindowEdge}
                y={barY}
                width={Math.max(4, barX + barW - xWindowEdge)}
                height={barH}
                rx="3"
                fill="#fecdd3"
                stroke="#e11d48"
                strokeWidth="1"
              />
            )}

            {/* Threshold marker ticks */}
            <line x1={xResetEdge} y1={barY - 4} x2={xResetEdge} y2={barY + barH + 4} stroke="#9f1239" strokeWidth="2" />
            <text
              x={xResetEdge - 4}
              y={barY + barH + 15}
              textAnchor="end"
              fill="#9f1239"
              fontSize="9.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {toHex8(WWDG_T_RESET_VALUE)}
            </text>
            <text
              x={xResetEdge + 4}
              y={barY + barH + 15}
              textAnchor="start"
              fill="#065f46"
              fontSize="9.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              0x40
            </text>

            {!isFreeMode && (
              <>
                <line x1={xWindowEdge} y1={barY - 4} x2={xWindowEdge} y2={barY + barH + 4} stroke="#065f46" strokeWidth="2" />
                <text
                  x={xWindowEdge - xResetEdge < 72 ? xWindowEdge + 4 : xWindowEdge}
                  y={barY + barH + 15}
                  textAnchor={xWindowEdge - xResetEdge < 72 ? 'start' : 'middle'}
                  fill="#065f46"
                  fontSize="9.5"
                  fontFamily="JetBrains Mono"
                  fontWeight="700"
                >
                  W={toHex8(snapshot.windowChk.effectiveW)}
                </text>
              </>
            )}

            {/* Zone labels inside/above bar */}
            <text
              x={(xResetEdge + xWindowEdge) / 2}
              y={barY + 15}
              textAnchor="middle"
              fill="#064e3b"
              fontSize="10.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {isFreeMode ? 'SAFE (W=0x7F)' : 'SAFE'}
            </text>
            {!isFreeMode && barX + barW - xWindowEdge > 54 && (
              <text
                x={(xWindowEdge + barX + barW) / 2}
                y={barY + 15}
                textAnchor="middle"
                fill="#9f1239"
                fontSize="10"
                fontFamily="JetBrains Mono"
                fontWeight="700"
              >
                EARLY!
              </text>
            )}

            {/* Moving needle pointer for current CR.T */}
            <line
              x1={xNeedle}
              y1={barY - 7}
              x2={xNeedle}
              y2={barY + barH + 5}
              stroke="#1c1917"
              strokeWidth="3"
            />
            <polygon
              points={`${xNeedle - 5},${barY - 11} ${xNeedle + 5},${barY - 11} ${xNeedle},${barY - 3}`}
              fill="#ea580c"
              stroke="#1c1917"
              strokeWidth="1"
            />

            <text x="532" y="314" fill="#57534e" fontSize="10.5" fontFamily="JetBrains Mono">
              T[6]={snapshot.counter.t6} · {snapshot.counter.reloaded ? 'RELOADED' : snapshot.counter.underflow ? 'UNDERFLOW!' : 'COUNTING'}
            </text>
          </g>

          {/* 5. wdt_window_chk */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('wdt_window_chk'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('wdt_window_chk') ? 'url(#wdtWarmGlow)' : undefined}
            onClick={() => handleSelectBlock('wdt_window_chk')}
          >
            <rect
              x="512"
              y="372"
              width="384"
              height="100"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder(
                'wdt_window_chk',
                snapshot.windowChk.rstOut ? '#e11d48' : '#059669',
              )}
              strokeWidth={blockStrokeWidth('wdt_window_chk')}
            />
            <text x="532" y="398" fill="#1c1917" fontSize="15.5" fontFamily="JetBrains Mono" fontWeight="700">
              wdt_window_chk
            </text>
            <text x="878" y="398" textAnchor="end" fill="#57534e" fontSize="10.5" fontFamily="JetBrains Mono">
              Comparator &amp; Reset Gen
            </text>

            {/* Three status chips inside wdt_window_chk */}
            <rect
              x="530"
              y="412"
              width="112"
              height="44"
              rx="7"
              fill={snapshot.windowChk.earlyFault ? '#ffe4e6' : '#EBE5DC'}
              stroke={snapshot.windowChk.earlyFault ? '#e11d48' : '#c9bfae'}
            />
            <text x="586" y="430" textAnchor="middle" fill="#44403c" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="700">
              T &gt; W &amp;&amp; feed
            </text>
            <text
              x="586"
              y="447"
              textAnchor="middle"
              fill={snapshot.windowChk.earlyFault ? '#9f1239' : '#57534e'}
              fontSize="11.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {snapshot.windowChk.earlyFault ? 'FAULT!' : 'OK'}
            </text>

            <rect
              x="650"
              y="412"
              width="112"
              height="44"
              rx="7"
              fill={snapshot.windowChk.ewif ? '#fef3c7' : '#EBE5DC'}
              stroke={snapshot.windowChk.ewif ? '#d97706' : '#c9bfae'}
            />
            <text x="706" y="430" textAnchor="middle" fill="#44403c" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="700">
              T==0x40 &amp; EWI
            </text>
            <text
              x="706"
              y="447"
              textAnchor="middle"
              fill={snapshot.windowChk.ewif ? '#78350f' : '#57534e'}
              fontSize="11.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {snapshot.windowChk.irqOut ? 'IRQ=1' : snapshot.windowChk.ewif ? 'EWIF=1' : '0'}
            </text>

            <rect
              x="770"
              y="412"
              width="110"
              height="44"
              rx="7"
              fill={snapshot.windowChk.timeoutFault ? '#ffe4e6' : '#EBE5DC'}
              stroke={snapshot.windowChk.timeoutFault ? '#e11d48' : '#c9bfae'}
            />
            <text x="825" y="430" textAnchor="middle" fill="#44403c" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="700">
              T[6]: 1→0
            </text>
            <text
              x="825"
              y="447"
              textAnchor="middle"
              fill={snapshot.windowChk.timeoutFault ? '#9f1239' : '#57534e'}
              fontSize="11.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {snapshot.windowChk.timeoutFault ? 'RST=1!' : '0'}
            </text>
          </g>

          {/* ====== MOVING WIRE TOKENS (via pointOnPolyline) ====== */}

          {isActive('apb_bus') && (
            <g transform={`translate(${apbTokenPos.x}, ${apbTokenPos.y})`} filter="url(#wdtTokenShadow)">
              <rect x="-26" y="-12" width="52" height="24" rx="12" fill="#2563eb" stroke="#f3efe8" strokeWidth="2" />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
                {toHex8(snapshot.apb.pwdata)}
              </text>
            </g>
          )}

          {snapshot.prescaler.ckWdt === 1 && (
            <g transform={`translate(${ckTokenPos.x}, ${ckTokenPos.y})`} filter="url(#wdtTokenShadow)">
              <rect x="-22" y="-10" width="44" height="20" rx="10" fill="#7c3aed" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.5" textAnchor="middle" fill="#ffffff" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
                TICK
              </text>
            </g>
          )}

          {isActive('regs_to_cnt') && (
            <g transform={`translate(${feedTokenPos.x}, ${feedTokenPos.y})`} filter="url(#wdtTokenShadow)">
              <rect x="-26" y="-11" width="52" height="22" rx="11" fill="#059669" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.5" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                {toHex8(snapshot.regs.CR & 0x7f)}
              </text>
            </g>
          )}

          {isActive('cnt_to_regs') && (
            <g transform={`translate(${cntRegTokenPos.x}, ${cntRegTokenPos.y})`} filter="url(#wdtTokenShadow)">
              <rect x="-26" y="-11" width="52" height="22" rx="11" fill="#ea580c" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.5" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                {toHex8(snapshot.counter.tVal)}
              </text>
            </g>
          )}

          {isActive('cnt_to_chk') && (
            <g transform={`translate(${cntChkTokenPos.x}, ${cntChkTokenPos.y})`} filter="url(#wdtTokenShadow)">
              <rect x="-26" y="-11" width="52" height="22" rx="11" fill="#ea580c" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.5" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                {toHex8(snapshot.counter.tVal)}
              </text>
            </g>
          )}

          {snapshot.windowChk.irqOut === 1 && (
            <g transform={`translate(${irqTokenPos.x}, ${irqTokenPos.y})`} filter="url(#wdtTokenShadow)">
              <rect x="-24" y="-10" width="48" height="20" rx="10" fill="#d97706" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.5" textAnchor="middle" fill="#ffffff" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
                IRQ
              </text>
            </g>
          )}

          {snapshot.windowChk.rstOut === 1 && (
            <g transform={`translate(${rstTokenPos.x}, ${rstTokenPos.y})`} filter="url(#wdtTokenShadow)">
              <rect x="-26" y="-10" width="52" height="20" rx="10" fill="#e11d48" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.5" textAnchor="middle" fill="#ffffff" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
                RST!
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
                {locale === 'vi'
                  ? `Xem mã ${blockDef.hdlModule}.sv`
                  : `Jump to ${blockDef.hdlModule}.sv`}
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
