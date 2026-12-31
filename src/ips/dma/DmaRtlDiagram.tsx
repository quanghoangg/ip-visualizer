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
import { DMA_BLOCKS, type DmaBlockId, type DmaHdlModuleId } from './ports';
import {
  DMA_CCR_EN,
  DMA_ISR_HTIF1,
  DMA_ISR_TCIF1,
  DMA_ISR_TEIF1,
  formatWidthHex,
  toHex16,
  toHex32,
} from './registers';
import type { DmaDirection, DmaSnapshot, DmaWidthBits, DmaWireId } from './simulator';

interface DmaRtlDiagramProps {
  snapshot: DmaSnapshot;
  direction: DmaDirection;
  beats: number;
  widthBits: DmaWidthBits;
  minc: boolean;
  pinc: boolean;
  locale: Locale;
  onJumpToHdl: (moduleId: DmaHdlModuleId) => void;
}

const STATE_SHORT: Record<string, string> = {
  ST_IDLE: 'IDLE',
  ST_RD_ADDR: 'RD_ADDR',
  ST_RD_DATA: 'RD_DATA',
  ST_WR_ADDR: 'WR_ADDR',
  ST_WR_DATA: 'WR_DATA',
  ST_ERR: 'HRESP=ERR',
};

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

function buildRegCallout(snapshot: DmaSnapshot): CalloutInfo | null {
  const { regs, prevRegs, cfgBusActive, activeRegister } = snapshot;

  if ((regs.ISR & DMA_ISR_TEIF1) && !(prevRegs.ISR & DMA_ISR_TEIF1)) {
    return { text: 'TEIF1: 0→1 · EN=0!', bg: '#ffe4e6', stroke: '#e11d48', color: '#9f1239' };
  }
  if ((regs.ISR & DMA_ISR_TCIF1) && !(prevRegs.ISR & DMA_ISR_TCIF1)) {
    return { text: 'ISR.TCIF1=1 (DONE)', bg: '#d1fae5', stroke: '#059669', color: '#064e3b' };
  }
  if ((regs.ISR & DMA_ISR_HTIF1) && !(prevRegs.ISR & DMA_ISR_HTIF1)) {
    return { text: 'ISR.HTIF1=1 (N/2)', bg: '#ccfbf1', stroke: '#0f766e', color: '#134e4a' };
  }
  if (regs.IFCR !== 0 && prevRegs.IFCR === 0) {
    return { text: 'IFCR → Clear ISR', bg: '#fef3c7', stroke: '#d97706', color: '#78350f' };
  }
  if (regs.CNDTR1 !== prevRegs.CNDTR1) {
    return {
      text: `CNDTR1: ${prevRegs.CNDTR1} → ${regs.CNDTR1}`,
      bg: '#fdebd6',
      stroke: '#ea580c',
      color: '#9a3412',
    };
  }
  if (regs.CCR1 !== prevRegs.CCR1) {
    return {
      text: `CCR1 ← ${toHex16(regs.CCR1)}`,
      bg: '#dbeafe',
      stroke: '#2563eb',
      color: '#1e3a8a',
    };
  }
  if (regs.CPAR1 !== prevRegs.CPAR1) {
    return {
      text: `CPAR1 ← ${toHex32(regs.CPAR1)}`,
      bg: '#dbeafe',
      stroke: '#2563eb',
      color: '#1e3a8a',
    };
  }
  if (regs.CMAR1 !== prevRegs.CMAR1) {
    return {
      text: `CMAR1 ← ${toHex32(regs.CMAR1)}`,
      bg: '#dbeafe',
      stroke: '#2563eb',
      color: '#1e3a8a',
    };
  }
  if (cfgBusActive) {
    return {
      text: `CFG WR ${activeRegister}`,
      bg: '#dbeafe',
      stroke: '#2563eb',
      color: '#1e3a8a',
    };
  }
  return null;
}

const CPU_CFG_PTS: Array<[number, number]> = [
  [162, 224],
  [226, 224],
];
const ARB_GNT_PTS: Array<[number, number]> = [
  [610, 128],
  [610, 166],
];
const AHB_FIFO_PTS: Array<[number, number]> = [
  [578, 302],
  [578, 348],
];
const FIFO_AHB_PTS: Array<[number, number]> = [
  [646, 348],
  [646, 302],
];
const AHB_RD_PTS: Array<[number, number]> = [
  [850, 214],
  [730, 214],
];
const AHB_WR_PTS: Array<[number, number]> = [
  [730, 258],
  [850, 258],
];
const DREQ_PTS: Array<[number, number]> = [
  [850, 90],
  [706, 90],
];

export function DmaRtlDiagram({
  snapshot,
  direction,
  beats,
  widthBits,
  minc,
  pinc,
  locale,
  onJumpToHdl,
}: DmaRtlDiagramProps) {
  const [selectedBlock, setSelectedBlock] = useState<DmaBlockId>('dma_ahb_master');
  const [portsExpanded, setPortsExpanded] = useState(false);
  const [spotlight, setSpotlight] = useState(true);

  const isActive = (w: DmaWireId) => snapshot.activeWires.includes(w);
  const blockDef = DMA_BLOCKS[selectedBlock];
  const stepBytes = widthBits / 8;

  const activeBlocks = new Set<DmaBlockId>();
  if (snapshot.cfgBusActive || snapshot.irq === 1 || snapshot.cpuIdle) activeBlocks.add('cpu_cfg');
  if (
    snapshot.cfgBusActive ||
    snapshot.registerAccess !== 'none' ||
    isActive('regs_to_arb') ||
    isActive('regs_to_ahb') ||
    isActive('ahb_to_regs') ||
    snapshot.irq === 1
  ) {
    activeBlocks.add('dma_regs');
  }
  if (snapshot.dreq === 1 || snapshot.gnt === 1 || isActive('regs_to_arb') || isActive('arb_grant')) {
    activeBlocks.add('dma_arbiter');
  }
  if (
    snapshot.fifoLevel > 0 ||
    isActive('ahb_to_fifo') ||
    isActive('fifo_to_ahb')
  ) {
    activeBlocks.add('dma_fifo');
  }
  if (
    snapshot.ahbState !== 'ST_IDLE' ||
    snapshot.gnt === 1 ||
    isActive('ahb_rd_bus') ||
    isActive('ahb_wr_bus') ||
    isActive('ahb_err_bus')
  ) {
    activeBlocks.add('dma_ahb_master');
  }
  if (
    snapshot.dreq === 1 ||
    isActive('ahb_rd_bus') ||
    isActive('ahb_wr_bus') ||
    isActive('ahb_err_bus')
  ) {
    activeBlocks.add('endpoints');
  }

  const showAllClearly = snapshot.phaseId === 'done';
  const blockOpacity = (id: DmaBlockId) =>
    !spotlight || showAllClearly ? 1 : activeBlocks.has(id) ? 1 : 0.28;
  const wireOpacity = (active: boolean) =>
    !spotlight || showAllClearly ? 1 : active ? 1 : 0.25;
  const blockBorder = (id: DmaBlockId, activeColor: string) => {
    if (activeBlocks.has(id)) return activeColor;
    if (selectedBlock === id) return '#ea580c';
    return '#c9bfae';
  };
  const blockStrokeWidth = (id: DmaBlockId) =>
    activeBlocks.has(id) || selectedBlock === id ? 2.8 : 1.6;
  const wireClass = (active: boolean) => (active ? 'wire-flow' : '');

  const handleSelectBlock = (id: DmaBlockId) => {
    setSelectedBlock(id);
    setPortsExpanded(true);
  };

  const hasHt = (snapshot.regs.ISR & DMA_ISR_HTIF1) !== 0;
  const hasTc = (snapshot.regs.ISR & DMA_ISR_TCIF1) !== 0;
  const hasTe = (snapshot.regs.ISR & DMA_ISR_TEIF1) !== 0;
  const isEn = (snapshot.regs.CCR1 & DMA_CCR_EN) !== 0;

  const callout = buildRegCallout(snapshot);
  const subT = ((snapshot.tick % 4) + 1) / 4;
  const rdToken = pointOnPolyline(AHB_RD_PTS, snapshot.ahbState === 'ST_RD_ADDR' ? 0.3 : 0.72);
  const wrToken = pointOnPolyline(AHB_WR_PTS, snapshot.ahbState === 'ST_WR_ADDR' ? 0.3 : 0.72);
  const pushToken = pointOnPolyline(AHB_FIFO_PTS, 0.55);
  const popToken = pointOnPolyline(FIFO_AHB_PTS, 0.55);
  const cfgToken = pointOnPolyline(CPU_CFG_PTS, subT);
  const gntToken = pointOnPolyline(ARB_GNT_PTS, 0.52);
  const dreqToken = pointOnPolyline(DREQ_PTS, 0.55);

  const countPct = beats > 0 ? Math.round((snapshot.regs.CNDTR1 / beats) * 100) : 0;

  return (
    <div className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2.5 bg-[#EBE5DC]">
        <div className="flex items-center gap-2">
          <CircuitBoard className="h-4.5 w-4.5 text-orange-700" />
          <h2 className="text-sm font-bold text-stone-900">
            {locale === 'vi'
              ? 'Sơ Đồ Kiến Trúc RTL (dma_top.sv — AHB Master)'
              : 'Internal RTL Block Diagram (dma_top.sv — AHB Master)'}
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
          viewBox="0 0 1120 532"
          className="w-full h-auto select-none"
          role="img"
          aria-label="DMA Internal RTL Block Diagram"
        >
          <defs>
            <filter id="dmaGlow" x="-15%" y="-15%" width="130%" height="130%">
              <feDropShadow dx="0" dy="2" stdDeviation="4" floodColor="#ea580c" floodOpacity="0.24" />
            </filter>
            <filter id="dmaTokenShadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#1c1917" floodOpacity="0.22" />
            </filter>
            <marker id="dmaArrOrange" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#ea580c" />
            </marker>
            <marker id="dmaArrBlue" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#2563eb" />
            </marker>
            <marker id="dmaArrEmerald" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#059669" />
            </marker>
            <marker id="dmaArrAmber" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#d97706" />
            </marker>
            <marker id="dmaArrRose" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#e11d48" />
            </marker>
            <marker id="dmaArrViolet" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#7c3aed" />
            </marker>
            <marker id="dmaArrCyan" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#0891b2" />
            </marker>
            <marker id="dmaArrMuted" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto">
              <path d="M0,0 L0,6 L5,3 z" fill="#9a8e7d" />
            </marker>
          </defs>

          {/* Outer module boundary: dma_top */}
          <rect
            x="194"
            y="16"
            width="576"
            height="498"
            rx="16"
            fill="#E5DFD4"
            stroke="#c9bfae"
            strokeWidth="1.6"
            strokeDasharray="8 6"
          />
          <text
            x="212"
            y="40"
            fill="#57534e"
            fontSize="13.5"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="700"
          >
            module dma_top (AHB-Lite Master)
          </text>

          {/* ====== WIRES ====== */}

          {/* CPU cfg bus */}
          <g style={{ opacity: wireOpacity(isActive('cpu_cfg_bus')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 162 224 L 226 224"
              stroke={isActive('cpu_cfg_bus') ? '#2563eb' : '#9a8e7d'}
              strokeWidth={isActive('cpu_cfg_bus') ? 3.8 : 2}
              className={wireClass(isActive('cpu_cfg_bus'))}
              markerEnd={isActive('cpu_cfg_bus') ? 'url(#dmaArrBlue)' : 'url(#dmaArrMuted)'}
            />
            <text x="194" y="212" textAnchor="middle" fill="#1e3a8a" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              cfg_wr
            </text>
          </g>

          {/* IRQ line */}
          <g style={{ opacity: wireOpacity(isActive('irq_line')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 332 362 L 332 424 L 90 424 L 90 326"
              fill="none"
              stroke={hasTe && isActive('irq_line') ? '#e11d48' : isActive('irq_line') ? '#d97706' : '#9a8e7d'}
              strokeWidth={isActive('irq_line') ? 3.6 : 1.8}
              className={wireClass(isActive('irq_line'))}
              markerEnd={
                hasTe && isActive('irq_line')
                  ? 'url(#dmaArrRose)'
                  : isActive('irq_line')
                    ? 'url(#dmaArrAmber)'
                    : 'url(#dmaArrMuted)'
              }
            />
            <rect
              x="128"
              y="410"
              width="98"
              height="26"
              rx="7"
              fill={hasTe && isActive('irq_line') ? '#ffe4e6' : isActive('irq_line') ? '#fef3c7' : '#F3EFE8'}
              stroke={hasTe && isActive('irq_line') ? '#e11d48' : isActive('irq_line') ? '#d97706' : '#c9bfae'}
              strokeWidth="1.6"
            />
            <text
              x="177"
              y="428"
              textAnchor="middle"
              fill={hasTe && isActive('irq_line') ? '#9f1239' : isActive('irq_line') ? '#78350f' : '#57534e'}
              fontSize="12"
              fontWeight="700"
              fontFamily="JetBrains Mono"
            >
              irq_o = {snapshot.irq}
            </text>
          </g>

          {/* regs -> arbiter */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_arb')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 390 132 L 390 90 L 502 90"
              fill="none"
              stroke={isActive('regs_to_arb') ? '#7c3aed' : '#9a8e7d'}
              strokeWidth={isActive('regs_to_arb') ? 3.2 : 1.8}
              className={wireClass(isActive('regs_to_arb'))}
              markerEnd={isActive('regs_to_arb') ? 'url(#dmaArrViolet)' : 'url(#dmaArrMuted)'}
            />
            <text x="444" y="80" textAnchor="middle" fill="#5b21b6" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              EN={isEn ? 1 : 0}
            </text>
          </g>

          {/* dreq_i from endpoints -> arbiter */}
          <g style={{ opacity: wireOpacity(isActive('dreq_line')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 850 90 L 706 90"
              stroke={isActive('dreq_line') ? '#0369a1' : '#9a8e7d'}
              strokeWidth={isActive('dreq_line') ? 3.4 : 1.8}
              className={wireClass(isActive('dreq_line'))}
              markerEnd={isActive('dreq_line') ? 'url(#dmaArrBlue)' : 'url(#dmaArrMuted)'}
            />
            <text x="780" y="79" textAnchor="middle" fill="#0369a1" fontSize="11.5" fontWeight="700" fontFamily="JetBrains Mono">
              {direction === 'm2m' ? 'M2M auto' : `dreq_i=${snapshot.dreq}`}
            </text>
          </g>

          {/* arbiter -> ahb_master grant */}
          <g style={{ opacity: wireOpacity(isActive('arb_grant')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 610 128 L 610 166"
              stroke={isActive('arb_grant') ? '#7c3aed' : '#9a8e7d'}
              strokeWidth={isActive('arb_grant') ? 3.4 : 1.8}
              className={wireClass(isActive('arb_grant'))}
              markerEnd={isActive('arb_grant') ? 'url(#dmaArrViolet)' : 'url(#dmaArrMuted)'}
            />
            <text x="652" y="151" textAnchor="middle" fill="#5b21b6" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              gnt={snapshot.gnt}
            </text>
          </g>

          {/* regs -> ahb_master pointers */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_ahb')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 456 206 L 496 206"
              stroke={isActive('regs_to_ahb') ? '#2563eb' : '#9a8e7d'}
              strokeWidth={isActive('regs_to_ahb') ? 3.2 : 1.8}
              className={wireClass(isActive('regs_to_ahb'))}
              markerEnd={isActive('regs_to_ahb') ? 'url(#dmaArrBlue)' : 'url(#dmaArrMuted)'}
            />
            <text x="476" y="195" textAnchor="middle" fill="#1e3a8a" fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono">
              addr
            </text>
          </g>

          {/* ahb_master -> regs (beat_done / bus_err) */}
          <g style={{ opacity: wireOpacity(isActive('ahb_to_regs')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 496 266 L 456 266"
              stroke={hasTe && isActive('ahb_to_regs') ? '#e11d48' : isActive('ahb_to_regs') ? '#059669' : '#9a8e7d'}
              strokeWidth={isActive('ahb_to_regs') ? 3.4 : 1.8}
              className={wireClass(isActive('ahb_to_regs'))}
              markerEnd={
                hasTe && isActive('ahb_to_regs')
                  ? 'url(#dmaArrRose)'
                  : isActive('ahb_to_regs')
                    ? 'url(#dmaArrEmerald)'
                    : 'url(#dmaArrMuted)'
              }
            />
            <text
              x="476"
              y="283"
              textAnchor="middle"
              fill={hasTe && isActive('ahb_to_regs') ? '#9f1239' : '#065f46'}
              fontSize="10.5"
              fontWeight="700"
              fontFamily="JetBrains Mono"
            >
              {hasTe && snapshot.ahbState === 'ST_ERR' ? 'err!' : 'done'}
            </text>
          </g>

          {/* ahb_master -> fifo (push) */}
          <g style={{ opacity: wireOpacity(isActive('ahb_to_fifo')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 578 302 L 578 348"
              stroke={isActive('ahb_to_fifo') ? '#0891b2' : '#9a8e7d'}
              strokeWidth={isActive('ahb_to_fifo') ? 3.6 : 1.8}
              className={wireClass(isActive('ahb_to_fifo'))}
              markerEnd={isActive('ahb_to_fifo') ? 'url(#dmaArrCyan)' : 'url(#dmaArrMuted)'}
            />
            <text x="546" y="330" textAnchor="middle" fill="#0e7490" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              push
            </text>
          </g>

          {/* fifo -> ahb_master (pop) */}
          <g style={{ opacity: wireOpacity(isActive('fifo_to_ahb')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 646 348 L 646 302"
              stroke={isActive('fifo_to_ahb') ? '#059669' : '#9a8e7d'}
              strokeWidth={isActive('fifo_to_ahb') ? 3.6 : 1.8}
              className={wireClass(isActive('fifo_to_ahb'))}
              markerEnd={isActive('fifo_to_ahb') ? 'url(#dmaArrEmerald)' : 'url(#dmaArrMuted)'}
            />
            <text x="678" y="330" textAnchor="middle" fill="#065f46" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              pop
            </text>
          </g>

          {/* AHB READ bus (endpoints -> ahb_master) */}
          <g style={{ opacity: wireOpacity(isActive('ahb_rd_bus') || isActive('ahb_err_bus')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 850 214 L 730 214"
              stroke={
                isActive('ahb_err_bus')
                  ? '#e11d48'
                  : isActive('ahb_rd_bus')
                    ? '#ea580c'
                    : '#9a8e7d'
              }
              strokeWidth={isActive('ahb_rd_bus') || isActive('ahb_err_bus') ? 4.2 : 2.2}
              className={wireClass(isActive('ahb_rd_bus') || isActive('ahb_err_bus'))}
              markerEnd={
                isActive('ahb_err_bus')
                  ? 'url(#dmaArrRose)'
                  : isActive('ahb_rd_bus')
                    ? 'url(#dmaArrOrange)'
                    : 'url(#dmaArrMuted)'
              }
            />
            <text
              x="792"
              y="202"
              textAnchor="middle"
              fill={isActive('ahb_err_bus') ? '#9f1239' : '#9a3412'}
              fontSize="11.5"
              fontWeight="700"
              fontFamily="JetBrains Mono"
            >
              {isActive('ahb_err_bus') ? 'HRESP=ERR' : 'HRDATA'}
            </text>
          </g>

          {/* AHB WRITE bus (ahb_master -> endpoints) */}
          <g style={{ opacity: wireOpacity(isActive('ahb_wr_bus')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 730 258 L 850 258"
              stroke={isActive('ahb_wr_bus') ? '#059669' : '#9a8e7d'}
              strokeWidth={isActive('ahb_wr_bus') ? 4.2 : 2.2}
              className={wireClass(isActive('ahb_wr_bus'))}
              markerEnd={isActive('ahb_wr_bus') ? 'url(#dmaArrEmerald)' : 'url(#dmaArrMuted)'}
            />
            <text x="792" y="278" textAnchor="middle" fill="#065f46" fontSize="11.5" fontWeight="700" fontFamily="JetBrains Mono">
              HWDATA
            </text>
          </g>

          {/* ====== BLOCKS ====== */}

          {/* 1. CPU / NVIC */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('cpu_cfg'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('cpu_cfg') && !snapshot.cpuIdle ? 'url(#dmaGlow)' : undefined}
            onClick={() => handleSelectBlock('cpu_cfg')}
          >
            <rect
              x="18"
              y="152"
              width="144"
              height="174"
              rx="12"
              fill="#F3EFE8"
              stroke={snapshot.cpuIdle ? '#059669' : blockBorder('cpu_cfg', '#2563eb')}
              strokeWidth={blockStrokeWidth('cpu_cfg')}
            />
            <text x="90" y="180" textAnchor="middle" fill="#1c1917" fontSize="15" fontWeight="700">
              CPU / NVIC
            </text>
            <text x="90" y="198" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">
              Cortex Core
            </text>

            {/* Prominent CPU IDLE badge */}
            <rect
              x="28"
              y="212"
              width="124"
              height="52"
              rx="8"
              fill={snapshot.cpuIdle ? '#d1fae5' : snapshot.cfgBusActive ? '#dbeafe' : '#EBE5DC'}
              stroke={snapshot.cpuIdle ? '#059669' : snapshot.cfgBusActive ? '#2563eb' : '#d2c8b8'}
              strokeWidth="1.6"
            />
            <text
              x="90"
              y="234"
              textAnchor="middle"
              fill={snapshot.cpuIdle ? '#065f46' : snapshot.cfgBusActive ? '#1e3a8a' : '#57534e'}
              fontSize="12.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {snapshot.cpuIdle ? 'CPU IDLE' : snapshot.cfgBusActive ? 'CFG WRITE' : hasTe ? 'FAULT ISR' : 'ACTIVE'}
            </text>
            <text
              x="90"
              y="253"
              textAnchor="middle"
              fill={snapshot.cpuIdle ? '#047857' : '#57534e'}
              fontSize="10.5"
              fontFamily="JetBrains Mono"
              fontWeight="600"
            >
              {snapshot.cpuIdle ? '0% Bus Load' : snapshot.cfgBusActive ? snapshot.activeRegister : 'Wakeup'}
            </text>

            <rect
              x="28"
              y="274"
              width="124"
              height="36"
              rx="7"
              fill={snapshot.irq ? (hasTe ? '#ffe4e6' : '#fef3c7') : '#EBE5DC'}
              stroke={snapshot.irq ? (hasTe ? '#e11d48' : '#d97706') : '#d2c8b8'}
            />
            <text
              x="90"
              y="297"
              textAnchor="middle"
              fill={snapshot.irq ? (hasTe ? '#9f1239' : '#78350f') : '#57534e'}
              fontSize="11.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              IRQ: {snapshot.irq ? 'PENDING' : 'LOW'}
            </text>
          </g>

          {/* 2. dma_regs */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('dma_regs'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('dma_regs') ? 'url(#dmaGlow)' : undefined}
            onClick={() => handleSelectBlock('dma_regs')}
          >
            <rect
              x="226"
              y="132"
              width="230"
              height="230"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('dma_regs', '#ea580c')}
              strokeWidth={blockStrokeWidth('dma_regs')}
            />
            <text x="341" y="159" textAnchor="middle" fill="#1c1917" fontSize="16" fontFamily="JetBrains Mono" fontWeight="700">
              dma_regs
            </text>
            <text x="341" y="176" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">
              Ch1 Bank (0x00..0x14)
            </text>

            {/* CNDTR1 live countdown bar */}
            <rect x="242" y="186" width="198" height="44" rx="7" fill="#fdebd6" stroke="#fb923c" />
            <text x="252" y="204" fill="#9a3412" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              CNDTR1: {snapshot.regs.CNDTR1} / {beats}
            </text>
            <text x="430" y="204" textAnchor="end" fill="#7c2d12" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
              P{snapshot.pass}
            </text>
            <rect x="252" y="212" width="178" height="10" rx="5" fill="#fed7aa" />
            <rect
              x="252"
              y="212"
              width={Math.max(0, Math.min(178, (178 * countPct) / 100))}
              height="10"
              rx="5"
              fill="#ea580c"
              style={{ transition: 'width 180ms ease' }}
            />

            {/* Live pointers CPAR1 & CMAR1 */}
            <rect x="242" y="238" width="198" height="36" rx="6" fill="#EBE5DC" stroke="#d2c8b8" />
            <text x="252" y="254" fill="#57534e" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
              CPAR1 {pinc ? `(+${stepBytes}B)` : '(FIX)'}
            </text>
            <text x="430" y="266" textAnchor="end" fill="#1e3a8a" fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">
              {toHex32(snapshot.regs.CPAR1)}
            </text>

            <rect x="242" y="280" width="198" height="36" rx="6" fill="#EBE5DC" stroke="#d2c8b8" />
            <text x="252" y="296" fill="#57534e" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
              CMAR1 {minc ? `(+${stepBytes}B)` : '(FIX)'}
            </text>
            <text x="430" y="308" textAnchor="end" fill="#065f46" fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">
              {toHex32(snapshot.regs.CMAR1)}
            </text>

            {/* ISR flags row */}
            <rect
              x="242"
              y="323"
              width="198"
              height="28"
              rx="6"
              fill={hasTe ? '#ffe4e6' : hasTc ? '#d1fae5' : hasHt ? '#ccfbf1' : '#EBE5DC'}
              stroke={hasTe ? '#e11d48' : hasTc ? '#059669' : hasHt ? '#0f766e' : '#d2c8b8'}
            />
            <text
              x="341"
              y="341"
              textAnchor="middle"
              fill={hasTe ? '#9f1239' : hasTc ? '#064e3b' : '#44403c'}
              fontSize="11"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              HT:{hasHt ? 1 : 0} · TC:{hasTc ? 1 : 0} · TE:{hasTe ? 1 : 0} · EN:{isEn ? 1 : 0}
            </text>
          </g>

          {/* Floating inline register-delta callout above dma_regs */}
          {callout && (
            <g filter="url(#dmaTokenShadow)">
              <rect
                x="220"
                y="92"
                width="242"
                height="30"
                rx="15"
                fill={callout.bg}
                stroke={callout.stroke}
                strokeWidth="2"
              />
              <text
                x="341"
                y="112"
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

          {/* 3. dma_arbiter */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('dma_arbiter'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('dma_arbiter') ? 'url(#dmaGlow)' : undefined}
            onClick={() => handleSelectBlock('dma_arbiter')}
          >
            <rect
              x="502"
              y="52"
              width="204"
              height="76"
              rx="11"
              fill="#F3EFE8"
              stroke={blockBorder('dma_arbiter', '#7c3aed')}
              strokeWidth={blockStrokeWidth('dma_arbiter')}
            />
            <text x="604" y="78" textAnchor="middle" fill="#4c1d95" fontSize="15.5" fontFamily="JetBrains Mono" fontWeight="700">
              dma_arbiter
            </text>
            <text x="604" y="96" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">
              PL=High · {direction === 'm2m' ? 'MEM2MEM' : 'HW dreq'}
            </text>
            <rect x="520" y="102" width="168" height="20" rx="5" fill={snapshot.gnt ? '#ede9fe' : '#EBE5DC'} stroke={snapshot.gnt ? '#7c3aed' : '#d2c8b8'} />
            <text x="604" y="116" textAnchor="middle" fill={snapshot.gnt ? '#5b21b6' : '#57534e'} fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              {snapshot.gnt ? 'GRANT CH1' : snapshot.dreq ? 'REQ PENDING' : 'IDLE'}
            </text>
          </g>

          {/* 4. dma_ahb_master */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('dma_ahb_master'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('dma_ahb_master') ? 'url(#dmaGlow)' : undefined}
            onClick={() => handleSelectBlock('dma_ahb_master')}
          >
            <rect
              x="496"
              y="166"
              width="234"
              height="136"
              rx="12"
              fill="#F3EFE8"
              stroke={snapshot.ahbState === 'ST_ERR' ? '#e11d48' : blockBorder('dma_ahb_master', '#ea580c')}
              strokeWidth={blockStrokeWidth('dma_ahb_master')}
            />
            <text x="613" y="192" textAnchor="middle" fill="#1c1917" fontSize="15.5" fontFamily="JetBrains Mono" fontWeight="700">
              dma_ahb_master
            </text>
            <rect
              x="512"
              y="202"
              width="202"
              height="28"
              rx="6"
              fill={
                snapshot.ahbState === 'ST_ERR'
                  ? '#ffe4e6'
                  : snapshot.ahbState !== 'ST_IDLE'
                    ? '#fdebd6'
                    : '#EBE5DC'
              }
              stroke={
                snapshot.ahbState === 'ST_ERR'
                  ? '#e11d48'
                  : snapshot.ahbState !== 'ST_IDLE'
                    ? '#ea580c'
                    : '#d2c8b8'
              }
            />
            <text
              x="613"
              y="221"
              textAnchor="middle"
              fill={snapshot.ahbState === 'ST_ERR' ? '#9f1239' : '#9a3412'}
              fontSize="12"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              FSM: {STATE_SHORT[snapshot.ahbState]}
            </text>

            <rect x="512" y="238" width="202" height="52" rx="6" fill="#EBE5DC" stroke="#d2c8b8" />
            <text x="613" y="256" textAnchor="middle" fill="#1c1917" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              HADDR: {snapshot.haddr ? toHex32(snapshot.haddr) : '—'}
            </text>
            <text x="613" y="274" textAnchor="middle" fill="#44403c" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="600">
              HTRANS:{snapshot.htransActive ? 'NONSEQ' : 'IDLE'} · {snapshot.hwrite ? 'WR' : 'RD'} · {widthBits}b
            </text>
          </g>

          {/* 5. dma_fifo (Live 4-Entry Ring Slots!) */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('dma_fifo'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('dma_fifo') ? 'url(#dmaGlow)' : undefined}
            onClick={() => handleSelectBlock('dma_fifo')}
          >
            <rect
              x="496"
              y="348"
              width="234"
              height="142"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('dma_fifo', '#0891b2')}
              strokeWidth={blockStrokeWidth('dma_fifo')}
            />
            <text x="613" y="374" textAnchor="middle" fill="#0e7490" fontSize="15.5" fontFamily="JetBrains Mono" fontWeight="700">
              dma_fifo
            </text>
            <text x="613" y="392" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">
              4-Entry Ring Buffer · Level {snapshot.fifoLevel}/4
            </text>

            {/* 4 live FIFO slots */}
            {[0, 1, 2, 3].map((slotIdx) => {
              const entry = snapshot.fifoItems.find((e) => e.slot === slotIdx);
              const isWrPtr = snapshot.fifoWrPtr === slotIdx;
              const isRdPtr = snapshot.fifoRdPtr === slotIdx;
              const sx = 510 + slotIdx * 52;
              return (
                <g key={slotIdx}>
                  <rect
                    x={sx}
                    y="404"
                    width="48"
                    height="56"
                    rx="7"
                    fill={entry ? '#cffafe' : '#EBE5DC'}
                    stroke={entry ? '#0891b2' : isWrPtr ? '#ea580c' : '#c9bfae'}
                    strokeWidth={entry ? 2.2 : 1.4}
                  />
                  <text x={sx + 24} y="420" textAnchor="middle" fill="#57534e" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="700">
                    S[{slotIdx}]
                  </text>
                  <text
                    x={sx + 24}
                    y="438"
                    textAnchor="middle"
                    fill={entry ? '#164e63' : '#a8a29e'}
                    fontSize={entry ? '10' : '11'}
                    fontFamily="JetBrains Mono"
                    fontWeight="700"
                  >
                    {entry ? `B${entry.beat}` : '—'}
                  </text>
                  <text
                    x={sx + 24}
                    y="452"
                    textAnchor="middle"
                    fill={entry ? '#0e7490' : '#a8a29e'}
                    fontSize="8.5"
                    fontFamily="JetBrains Mono"
                  >
                    {entry ? formatWidthHex(entry.data, widthBits).slice(-4) : 'empty'}
                  </text>
                  {(isWrPtr || isRdPtr) && (
                    <text
                      x={sx + 24}
                      y="475"
                      textAnchor="middle"
                      fill={isWrPtr ? '#c2410c' : '#059669'}
                      fontSize="9.5"
                      fontFamily="JetBrains Mono"
                      fontWeight="700"
                    >
                      {isWrPtr && isRdPtr ? 'W/R' : isWrPtr ? 'W↑' : 'R↑'}
                    </text>
                  )}
                </g>
              );
            })}
          </g>

          {/* 6. Endpoints (SRAM + Peripheral / M2M Source) */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('endpoints'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('endpoints') ? 'url(#dmaGlow)' : undefined}
            onClick={() => handleSelectBlock('endpoints')}
          >
            <rect
              x="850"
              y="62"
              width="250"
              height="418"
              rx="14"
              fill="#F3EFE8"
              stroke={hasTe ? '#e11d48' : blockBorder('endpoints', '#059669')}
              strokeWidth={blockStrokeWidth('endpoints')}
            />
            <text x="975" y="92" textAnchor="middle" fill="#1c1917" fontSize="15" fontWeight="700">
              AHB Bus Matrix
            </text>
            <text x="975" y="110" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">
              Direction: {direction.toUpperCase()} ({widthBits}-bit)
            </text>

            {/* Target A: SRAM (CMAR1) */}
            <rect x="868" y="132" width="214" height="122" rx="10" fill="#d1fae5" stroke="#059669" strokeWidth="1.8" />
            <text x="975" y="158" textAnchor="middle" fill="#065f46" fontSize="14" fontFamily="JetBrains Mono" fontWeight="700">
              SRAM Buffer (CMAR1)
            </text>
            <text x="975" y="178" textAnchor="middle" fill="#047857" fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">
              {toHex32(snapshot.regs.CMAR1)}
            </text>
            <text x="975" y="202" textAnchor="middle" fill="#065f46" fontSize="11" fontFamily="JetBrains Mono">
              {direction === 'm2p' ? 'ROLE: SOURCE (RD)' : 'ROLE: DEST (WR)'}
            </text>
            <text x="975" y="224" textAnchor="middle" fill="#047857" fontSize="10.5" fontFamily="JetBrains Mono">
              MINC={minc ? `1 (+${stepBytes}B)` : '0 (Fixed)'}
            </text>

            {/* Target B: Peripheral / M2M Source (CPAR1) */}
            <rect
              x="868"
              y="282"
              width="214"
              height="122"
              rx="10"
              fill={hasTe ? '#ffe4e6' : '#fdebd6'}
              stroke={hasTe ? '#e11d48' : '#ea580c'}
              strokeWidth="1.8"
            />
            <text x="975" y="308" textAnchor="middle" fill={hasTe ? '#9f1239' : '#9a3412'} fontSize="14" fontFamily="JetBrains Mono" fontWeight="700">
              {direction === 'm2m' ? 'SRAM SRC (CPAR1)' : 'UART1->DR (CPAR1)'}
            </text>
            <text x="975" y="328" textAnchor="middle" fill={hasTe ? '#be123c' : '#c2410c'} fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">
              {toHex32(snapshot.regs.CPAR1)}
            </text>
            <text x="975" y="352" textAnchor="middle" fill={hasTe ? '#9f1239' : '#9a3412'} fontSize="11" fontFamily="JetBrains Mono">
              {direction === 'm2p' ? 'ROLE: DEST (WR)' : 'ROLE: SOURCE (RD)'}
            </text>
            <text x="975" y="374" textAnchor="middle" fill={hasTe ? '#be123c' : '#c2410c'} fontSize="10.5" fontFamily="JetBrains Mono">
              PINC={pinc ? `1 (+${stepBytes}B)` : '0 (Fixed)'}
            </text>

            {/* Live Bus Response Pill */}
            <rect
              x="868"
              y="420"
              width="214"
              height="40"
              rx="8"
              fill={snapshot.hrespErr ? '#ffe4e6' : '#EBE5DC'}
              stroke={snapshot.hrespErr ? '#e11d48' : '#d2c8b8'}
            />
            <text
              x="975"
              y="445"
              textAnchor="middle"
              fill={snapshot.hrespErr ? '#9f1239' : '#44403c'}
              fontSize="12"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              HRESP: {snapshot.hrespErr ? 'ERROR!' : 'OKAY'} · HREADY: 1
            </text>
          </g>

          {/* ====== MOVING TOKENS ====== */}
          {isActive('cpu_cfg_bus') && (
            <circle cx={cfgToken.x} cy={cfgToken.y} r="6.5" fill="#2563eb" stroke="#f3efe8" strokeWidth="2" filter="url(#dmaTokenShadow)" />
          )}
          {isActive('dreq_line') && (
            <circle cx={dreqToken.x} cy={dreqToken.y} r="6" fill="#0369a1" stroke="#f3efe8" strokeWidth="2" filter="url(#dmaTokenShadow)" />
          )}
          {isActive('arb_grant') && (
            <circle cx={gntToken.x} cy={gntToken.y} r="6" fill="#7c3aed" stroke="#f3efe8" strokeWidth="2" filter="url(#dmaTokenShadow)" />
          )}
          {isActive('ahb_to_fifo') && (
            <circle cx={pushToken.x} cy={pushToken.y} r="6.5" fill="#0891b2" stroke="#f3efe8" strokeWidth="2" filter="url(#dmaTokenShadow)" />
          )}
          {isActive('fifo_to_ahb') && (
            <circle cx={popToken.x} cy={popToken.y} r="6.5" fill="#059669" stroke="#f3efe8" strokeWidth="2" filter="url(#dmaTokenShadow)" />
          )}
          {isActive('ahb_rd_bus') && (
            <g filter="url(#dmaTokenShadow)">
              <rect x={rdToken.x - 24} y={rdToken.y - 11} width="48" height="22" rx="11" fill="#ea580c" stroke="#f3efe8" strokeWidth="1.8" />
              <text x={rdToken.x} y={rdToken.y + 4} textAnchor="middle" fill="#fff" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
                {snapshot.hdata ? formatWidthHex(snapshot.hdata, widthBits).slice(-4) : 'RD'}
              </text>
            </g>
          )}
          {isActive('ahb_wr_bus') && (
            <g filter="url(#dmaTokenShadow)">
              <rect x={wrToken.x - 24} y={wrToken.y - 11} width="48" height="22" rx="11" fill="#059669" stroke="#f3efe8" strokeWidth="1.8" />
              <text x={wrToken.x} y={wrToken.y + 4} textAnchor="middle" fill="#fff" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
                {snapshot.hdata ? formatWidthHex(snapshot.hdata, widthBits).slice(-4) : 'WR'}
              </text>
            </g>
          )}
          {isActive('ahb_err_bus') && (
            <g filter="url(#dmaTokenShadow)">
              <circle cx={rdToken.x} cy={rdToken.y} r="11" fill="#e11d48" stroke="#f3efe8" strokeWidth="2" />
              <text x={rdToken.x} y={rdToken.y + 4.5} textAnchor="middle" fill="#fff" fontSize="12" fontWeight="700">
                !
              </text>
            </g>
          )}
        </svg>
      </div>

      {/* Collapsible Port Inspector Footer */}
      <div className="border-t border-[#D2C8B8] bg-[#EBE5DC]">
        <button
          type="button"
          onClick={() => setPortsExpanded((v) => !v)}
          className="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#E2DBD0] transition"
        >
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <Cpu className="h-4 w-4 text-orange-700" />
            <span className="font-mono font-bold text-stone-900">{blockDef.title}</span>
            <span className="text-stone-600">{tr(blockDef.subtitle, locale)}</span>
            <span className="rounded bg-[#E5DFD4] border border-[#C9BFAE] px-2 py-0.5 text-[11px] font-mono text-stone-700">
              {locale === 'vi'
                ? `Cổng I/O (${blockDef.ports.length})`
                : `I/O Ports (${blockDef.ports.length})`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {portsExpanded ? (
              <ChevronUp className="h-4 w-4 text-stone-600" />
            ) : (
              <ChevronDown className="h-4 w-4 text-stone-600" />
            )}
          </div>
        </button>

        {portsExpanded && (
          <div className="px-4 pb-3.5 pt-1 border-t border-[#D2C8B8] bg-[#F3EFE8] space-y-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="text-[13px] text-stone-700 leading-snug max-w-3xl">
                {tr(blockDef.summary, locale)}
              </p>
              {blockDef.hdlModule && (
                <button
                  type="button"
                  onClick={() => onJumpToHdl(blockDef.hdlModule!)}
                  className="inline-flex items-center gap-1 rounded-md border border-orange-400 bg-[#FDEBD6] px-2.5 py-1 text-xs font-mono font-bold text-orange-800 hover:bg-orange-200/70 transition shrink-0"
                >
                  <Zap className="h-3.5 w-3.5" />
                  {locale === 'vi'
                    ? `Xem mã ${blockDef.hdlModule}.sv`
                    : `Jump to ${blockDef.hdlModule}.sv`}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {blockDef.ports.map((p) => (
                <div
                  key={p.name}
                  className="rounded-lg border border-[#D2C8B8] bg-[#EBE5DC] px-3 py-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2 font-mono">
                    <span className="font-bold text-stone-950">{p.name}</span>
                    <div className="flex items-center gap-1">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          p.direction === 'input'
                            ? 'bg-blue-100 text-blue-800 border border-blue-300'
                            : 'bg-orange-100 text-orange-800 border border-orange-300'
                        }`}
                      >
                        {p.direction === 'input' ? 'IN' : 'OUT'}
                      </span>
                      <span className="rounded bg-[#E5DFD4] px-1.5 py-0.5 text-[10px] text-stone-700 border border-[#C9BFAE]">
                        {p.widthLabel}
                      </span>
                      <span className="rounded bg-stone-200 px-1.5 py-0.5 text-[10px] uppercase text-stone-700">
                        {p.group}
                      </span>
                    </div>
                  </div>
                  <p className="text-stone-700 mt-1 leading-snug">{tr(p.description, locale)}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
