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
import { UART_BLOCKS, type UartBlockId, type UartHdlModuleId } from './ports';
import {
  toHex16,
  toHex8,
  UART_SR_FE,
  UART_SR_ORE,
  UART_SR_PE,
  UART_SR_RXNE,
  UART_SR_TC,
  UART_SR_TXE,
} from './registers';
import type { UartSnapshot, UartWireId } from './simulator';

interface UartRtlDiagramProps {
  snapshot: UartSnapshot;
  dataBits: 7 | 8;
  locale: Locale;
  onJumpToHdl: (moduleId: UartHdlModuleId) => void;
}

const STATE_SHORT: Record<string, string> = {
  ST_IDLE: 'IDLE',
  ST_START: 'START',
  ST_DATA: 'DATA',
  ST_PARITY: 'PARITY',
  ST_STOP: 'STOP',
};

/**
 * Interpolates a point at normalized distance t in [0, 1] along an orthogonal polyline.
 */
function pointOnPolyline(pts: Array<[number, number]>, t: number): { x: number; y: number } {
  const clamped = Math.max(0, Math.min(1, t));
  let total = 0;
  const segLens: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0];
    const dy = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dx, dy);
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

function buildRegCallout(snapshot: UartSnapshot): CalloutInfo | null {
  const { regs, prevRegs, apb } = snapshot;

  if (regs.SR !== prevRegs.SR) {
    if ((regs.SR & UART_SR_ORE) && !(prevRegs.SR & UART_SR_ORE)) {
      return { text: 'SR.ORE: 0→1!', bg: '#fff1f2', stroke: '#e11d48', color: '#be123c' };
    }
    if ((regs.SR & UART_SR_FE) && !(prevRegs.SR & UART_SR_FE)) {
      return { text: 'SR.FE: 0→1!', bg: '#fff1f2', stroke: '#e11d48', color: '#be123c' };
    }
    if ((regs.SR & UART_SR_PE) && !(prevRegs.SR & UART_SR_PE)) {
      return { text: 'SR.PE: 0→1!', bg: '#fff1f2', stroke: '#e11d48', color: '#be123c' };
    }
    if ((regs.SR & UART_SR_RXNE) && !(prevRegs.SR & UART_SR_RXNE)) {
      return { text: `RDR←${toHex8(regs.RDR)} · RXNE=1`, bg: '#ecfdf5', stroke: '#059669', color: '#065f46' };
    }
    if (!(regs.SR & UART_SR_RXNE) && (prevRegs.SR & UART_SR_RXNE)) {
      return { text: `DR→${toHex8(regs.RDR)} · RXNE=0`, bg: '#fffbeb', stroke: '#d97706', color: '#92400e' };
    }
    if ((regs.SR & UART_SR_TXE) && !(prevRegs.SR & UART_SR_TXE)) {
      return { text: 'SR.TXE: 0→1', bg: '#fff7ed', stroke: '#ea580c', color: '#9a3412' };
    }
    if (!(regs.SR & UART_SR_TXE) && (prevRegs.SR & UART_SR_TXE)) {
      return { text: `DR←${toHex8(regs.TDR)} · TXE=0`, bg: '#eff6ff', stroke: '#2563eb', color: '#1e40af' };
    }
    if ((regs.SR & UART_SR_TC) && !(prevRegs.SR & UART_SR_TC)) {
      return { text: 'SR.TC: 0→1 (Done)', bg: '#ecfdf5', stroke: '#059669', color: '#065f46' };
    }
  }
  if (regs.BRR !== prevRegs.BRR) {
    return { text: `BRR ← ${toHex16(regs.BRR)}`, bg: '#eff6ff', stroke: '#2563eb', color: '#1e40af' };
  }
  if (regs.CR1 !== prevRegs.CR1) {
    return { text: `CR1 ← ${toHex16(regs.CR1)}`, bg: '#eff6ff', stroke: '#2563eb', color: '#1e40af' };
  }
  if (regs.CR2 !== prevRegs.CR2) {
    return { text: `CR2 ← ${toHex16(regs.CR2)}`, bg: '#eff6ff', stroke: '#2563eb', color: '#1e40af' };
  }
  if (apb.active) {
    return apb.pwrite
      ? { text: `APB WR 0x${apb.paddr.toString(16).toUpperCase().padStart(2, '0')}=${toHex8(apb.pwdata)}`, bg: '#eff6ff', stroke: '#2563eb', color: '#1e40af' }
      : { text: `APB RD 0x${apb.paddr.toString(16).toUpperCase().padStart(2, '0')}=${toHex8(apb.prdata)}`, bg: '#fffbeb', stroke: '#d97706', color: '#92400e' };
  }
  return null;
}

const SERIAL_WIRE_PTS: Array<[number, number]> = [
  [900, 210],
  [1030, 210],
  [1030, 420],
  [900, 420],
];

const APB_WR_PTS: Array<[number, number]> = [
  [158, 195],
  [226, 195],
];

const APB_RD_PTS: Array<[number, number]> = [
  [226, 240],
  [158, 240],
];

const TDR_TX_PTS: Array<[number, number]> = [
  [444, 195],
  [608, 195],
];

const RX_REG_PTS: Array<[number, number]> = [
  [478, 395],
  [395, 395],
  [395, 326],
];

const SYNC_RX_PTS: Array<[number, number]> = [
  [756, 420],
  [702, 420],
];

export function UartRtlDiagram({
  snapshot,
  dataBits,
  locale,
  onJumpToHdl,
}: UartRtlDiagramProps) {
  const [selectedBlock, setSelectedBlock] = useState<UartBlockId>('uart_tx');
  const [portsExpanded, setPortsExpanded] = useState(false);
  const [spotlight, setSpotlight] = useState(true);

  const isActive = (w: UartWireId) => snapshot.activeWires.includes(w);
  const blockDef = UART_BLOCKS[selectedBlock];

  // Determine which hardware blocks are actively participating on this tick
  const activeBlocks = new Set<UartBlockId>();
  if (snapshot.apb.active || snapshot.irq === 1) activeBlocks.add('cpu_apb');
  if (
    snapshot.apb.active ||
    snapshot.registerAccess !== 'none' ||
    isActive('regs_to_baud') ||
    isActive('regs_to_tx_data') ||
    isActive('rx_to_regs_data') ||
    isActive('rx_to_regs_err') ||
    isActive('tx_to_regs_status') ||
    snapshot.irq === 1
  ) {
    activeBlocks.add('uart_regs');
  }
  if (isActive('regs_to_baud') || snapshot.baudGen.tick16x === 1) {
    activeBlocks.add('baud_gen');
  }
  if (
    snapshot.tx.state !== 'ST_IDLE' ||
    snapshot.tx.txStart === 1 ||
    snapshot.tx.txDone === 1 ||
    isActive('regs_to_tx_data')
  ) {
    activeBlocks.add('uart_tx');
  }
  if (isActive('tx_line') || snapshot.rx.fallEdge === 1 || snapshot.rx.state !== 'ST_IDLE') {
    activeBlocks.add('rx_sync');
  }
  if (
    snapshot.rx.state !== 'ST_IDLE' ||
    snapshot.rx.rxValid === 1 ||
    isActive('rx_sync_to_rx') ||
    isActive('rx_to_regs_data')
  ) {
    activeBlocks.add('uart_rx');
  }
  // On pure idle/reset/done views, keep all blocks softly legible
  const showAllClearly = snapshot.phaseId === 'done';

  const blockOpacity = (id: UartBlockId) => {
    if (!spotlight || showAllClearly) return 1;
    return activeBlocks.has(id) ? 1 : 0.28;
  };

  const wireOpacity = (active: boolean) => {
    if (!spotlight || showAllClearly) return 1;
    return active ? 1 : 0.25;
  };

  const blockBorder = (id: UartBlockId, activeColor: string) => {
    if (activeBlocks.has(id)) return activeColor;
    if (selectedBlock === id) return '#fb923c';
    return '#d6d3d1';
  };

  const blockStrokeWidth = (id: UartBlockId) => {
    if (activeBlocks.has(id) || selectedBlock === id) return 2.6;
    return 1.5;
  };

  const wireClass = (active: boolean) => (active ? 'wire-flow' : '');

  const handleSelectBlock = (id: UartBlockId) => {
    setSelectedBlock(id);
    setPortsExpanded(true);
  };

  const txShiftBits = Array.from({ length: dataBits }, (_, idx) => {
    const bitPos = dataBits - 1 - idx;
    return (snapshot.tx.shiftReg >>> bitPos) & 1;
  });

  const rxShiftBits = Array.from({ length: dataBits }, (_, idx) => {
    const bitPos = dataBits - 1 - idx;
    return (snapshot.rx.shiftReg >>> bitPos) & 1;
  });

  const hasFe = (snapshot.regs.SR & UART_SR_FE) !== 0;
  const hasPe = (snapshot.regs.SR & UART_SR_PE) !== 0;
  const hasOre = (snapshot.regs.SR & UART_SR_ORE) !== 0;

  // Moving token positions driven directly by current tick
  const serialTokenPos = pointOnPolyline(SERIAL_WIRE_PTS, (snapshot.tx.osCnt + 0.5) / 16);
  const apbWrTokenPos = pointOnPolyline(APB_WR_PTS, snapshot.apb.penable ? 0.68 : 0.28);
  const apbRdTokenPos = pointOnPolyline(APB_RD_PTS, snapshot.apb.penable ? 0.68 : 0.28);
  const tdrTokenPos = pointOnPolyline(TDR_TX_PTS, snapshot.tx.busy ? 0.78 : 0.38);
  const rxRegTokenPos = pointOnPolyline(RX_REG_PTS, 0.52);
  const syncTokenPos = pointOnPolyline(SYNC_RX_PTS, snapshot.rx.fallEdge ? 0.5 : 0.65);

  const callout = buildRegCallout(snapshot);

  return (
    <div className="rounded-xl border border-stone-200 bg-white shadow-xs flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-3.5 py-2 bg-[#FAF8F5]">
        <div className="flex items-center gap-2">
          <CircuitBoard className="h-4 w-4 text-orange-600" />
          <h2 className="text-xs sm:text-sm font-bold text-stone-900">
            {locale === 'vi'
              ? 'Sơ Đồ Kiến Trúc RTL (uart_top.sv)'
              : 'Internal RTL Block Diagram (uart_top.sv)'}
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setSpotlight((s) => !s)}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-mono font-semibold transition ${
            spotlight
              ? 'border-orange-400 bg-orange-50 text-orange-700'
              : 'border-stone-200 bg-white text-stone-500 hover:text-stone-800'
          }`}
          title={
            locale === 'vi'
              ? 'Làm mờ các khối đang nghỉ để tập trung vào đường dữ liệu chạy'
              : 'Dim idle blocks to spotlight the active data path'
          }
        >
          <Sparkles className="h-3 w-3" />
          Spotlight {spotlight ? 'ON' : 'OFF'}
        </button>
      </div>

      {/* Interactive SVG Diagram */}
      <div className="p-2 bg-white overflow-x-auto">
        <svg
          viewBox="0 0 1100 520"
          className="w-full min-w-[680px] h-auto select-none"
          role="img"
          aria-label="UART Internal RTL Block Diagram"
        >
          <defs>
            <filter id="warmGlow" x="-15%" y="-15%" width="130%" height="130%">
              <feDropShadow dx="0" dy="2" stdDeviation="4" floodColor="#ea580c" floodOpacity="0.22" />
            </filter>
            <filter id="tokenShadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#1c1917" floodOpacity="0.2" />
            </filter>
            <marker id="arrOrange" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#ea580c" />
            </marker>
            <marker id="arrBlue" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#2563eb" />
            </marker>
            <marker id="arrEmerald" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#059669" />
            </marker>
            <marker id="arrAmber" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#d97706" />
            </marker>
            <marker id="arrRose" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#e11d48" />
            </marker>
            <marker id="arrViolet" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#7c3aed" />
            </marker>
            <marker id="arrMuted" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto">
              <path d="M0,0 L0,6 L5,3 z" fill="#a8a29e" />
            </marker>
          </defs>

          {/* Outer module boundary: uart_top */}
          <rect
            x="194"
            y="18"
            width="736"
            height="484"
            rx="16"
            fill="#FAF8F5"
            stroke="#d6d3d1"
            strokeWidth="1.5"
            strokeDasharray="8 6"
          />
          <text
            x="214"
            y="42"
            fill="#78716c"
            fontSize="12"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="600"
          >
            module uart_top (APB, tx_o, rx_i, irq_o)
          </text>

          {/* ====== WIRES ====== */}

          {/* APB write bus: CPU -> uart_regs */}
          <g style={{ opacity: wireOpacity(isActive('apb_bus')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 158 195 L 226 195"
              stroke={isActive('apb_bus') ? '#2563eb' : '#a8a29e'}
              strokeWidth={isActive('apb_bus') ? 3.5 : 2}
              className={wireClass(isActive('apb_bus'))}
              markerEnd={isActive('apb_bus') ? 'url(#arrBlue)' : 'url(#arrMuted)'}
            />
            <text x="192" y="184" textAnchor="middle" fill="#1d4ed8" fontSize="10" fontWeight="600" fontFamily="JetBrains Mono">
              pwdata
            </text>
          </g>

          {/* APB read bus: uart_regs -> CPU */}
          <g style={{ opacity: wireOpacity(isActive('apb_prdata')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 226 240 L 158 240"
              stroke={isActive('apb_prdata') ? '#d97706' : '#a8a29e'}
              strokeWidth={isActive('apb_prdata') ? 3.5 : 2}
              className={wireClass(isActive('apb_prdata'))}
              markerEnd={isActive('apb_prdata') ? 'url(#arrAmber)' : 'url(#arrMuted)'}
            />
            <text x="192" y="257" textAnchor="middle" fill="#b45309" fontSize="10" fontWeight="600" fontFamily="JetBrains Mono">
              prdata
            </text>
          </g>

          {/* IRQ line: uart_regs -> CPU */}
          <g style={{ opacity: wireOpacity(isActive('irq_line')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 332 326 L 332 380 L 92 380 L 92 302"
              fill="none"
              stroke={isActive('irq_line') ? '#d97706' : '#a8a29e'}
              strokeWidth={isActive('irq_line') ? 3.2 : 1.75}
              className={wireClass(isActive('irq_line'))}
              markerEnd={isActive('irq_line') ? 'url(#arrAmber)' : 'url(#arrMuted)'}
            />
            <rect
              x="130"
              y="368"
              width="86"
              height="22"
              rx="6"
              fill={isActive('irq_line') ? '#fffbeb' : '#ffffff'}
              stroke={isActive('irq_line') ? '#d97706' : '#d6d3d1'}
              strokeWidth="1.4"
            />
            <text
              x="173"
              y="383"
              textAnchor="middle"
              fill={isActive('irq_line') ? '#92400e' : '#78716c'}
              fontSize="10.5"
              fontWeight="700"
              fontFamily="JetBrains Mono"
            >
              irq_o = {snapshot.irq}
            </text>
          </g>

          {/* regs -> baud_gen (brr_o) */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_baud')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 335 132 L 335 90 L 492 90"
              fill="none"
              stroke={isActive('regs_to_baud') ? '#2563eb' : '#a8a29e'}
              strokeWidth={isActive('regs_to_baud') ? 3 : 1.75}
              className={wireClass(isActive('regs_to_baud'))}
              markerEnd={isActive('regs_to_baud') ? 'url(#arrBlue)' : 'url(#arrMuted)'}
            />
            <text x="410" y="81" textAnchor="middle" fill="#1d4ed8" fontSize="10.5" fontWeight="600" fontFamily="JetBrains Mono">
              brr={toHex16(snapshot.regs.BRR)}
            </text>
          </g>

          {/* baud_gen -> uart_tx (tick_16x) */}
          <g style={{ opacity: wireOpacity(isActive('baud_tick')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 692 90 L 760 90 L 760 132"
              fill="none"
              stroke={isActive('baud_tick') ? '#7c3aed' : '#a8a29e'}
              strokeWidth={isActive('baud_tick') ? 2.8 : 1.5}
              className={wireClass(isActive('baud_tick'))}
              markerEnd={isActive('baud_tick') ? 'url(#arrViolet)' : 'url(#arrMuted)'}
            />
            <text x="760" y="81" textAnchor="middle" fill="#6d28d9" fontSize="10.5" fontWeight="600" fontFamily="JetBrains Mono">
              tick_16x
            </text>
            <path
              d="M 592 124 L 592 328"
              fill="none"
              stroke={isActive('baud_tick') ? '#7c3aed' : '#a8a29e'}
              strokeWidth={isActive('baud_tick') ? 2.4 : 1.5}
              strokeDasharray="4 4"
              className={wireClass(isActive('baud_tick'))}
              markerEnd={isActive('baud_tick') ? 'url(#arrViolet)' : 'url(#arrMuted)'}
            />
          </g>

          {/* regs -> uart_tx (tx_data, tx_start) */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_tx_data')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 444 195 L 608 195"
              stroke={isActive('regs_to_tx_data') ? '#ea580c' : '#a8a29e'}
              strokeWidth={isActive('regs_to_tx_data') ? 3.5 : 2}
              className={wireClass(isActive('regs_to_tx_data'))}
              markerEnd={isActive('regs_to_tx_data') ? 'url(#arrOrange)' : 'url(#arrMuted)'}
            />
            <text x="526" y="184" textAnchor="middle" fill="#c2410c" fontSize="10.5" fontWeight="600" fontFamily="JetBrains Mono">
              tx_data={toHex8(snapshot.regs.TDR)}
            </text>
          </g>

          <g style={{ opacity: wireOpacity(isActive('regs_to_tx_start')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 444 224 L 608 224"
              stroke={isActive('regs_to_tx_start') ? '#f97316' : '#a8a29e'}
              strokeWidth={isActive('regs_to_tx_start') ? 2.8 : 1.5}
              className={wireClass(isActive('regs_to_tx_start'))}
              markerEnd={isActive('regs_to_tx_start') ? 'url(#arrOrange)' : 'url(#arrMuted)'}
            />
            <text x="526" y="240" textAnchor="middle" fill="#ea580c" fontSize="10" fontWeight="600" fontFamily="JetBrains Mono">
              tx_start={snapshot.tx.txStart}
            </text>
          </g>

          {/* uart_tx -> regs (busy / done) */}
          <g style={{ opacity: wireOpacity(isActive('tx_to_regs_status')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 608 262 L 444 262"
              stroke={isActive('tx_to_regs_status') ? '#059669' : '#a8a29e'}
              strokeWidth={isActive('tx_to_regs_status') ? 3 : 1.5}
              className={wireClass(isActive('tx_to_regs_status'))}
              markerEnd={isActive('tx_to_regs_status') ? 'url(#arrEmerald)' : 'url(#arrMuted)'}
            />
            <text x="526" y="278" textAnchor="middle" fill="#047857" fontSize="10" fontWeight="600" fontFamily="JetBrains Mono">
              busy={snapshot.tx.busy} done={snapshot.tx.txDone}
            </text>
          </g>

          {/* Serial Loopback Wire: tx_o -> rx_i */}
          <g style={{ opacity: wireOpacity(isActive('tx_line')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 900 210 L 1030 210 L 1030 420 L 900 420"
              fill="none"
              stroke={
                snapshot.line.noiseInjected
                  ? '#e11d48'
                  : isActive('tx_line')
                    ? '#ea580c'
                    : '#a8a29e'
              }
              strokeWidth={isActive('tx_line') ? 4.2 : 2.5}
              className={wireClass(isActive('tx_line'))}
              markerEnd={
                snapshot.line.noiseInjected
                  ? 'url(#arrRose)'
                  : isActive('tx_line')
                    ? 'url(#arrOrange)'
                    : 'url(#arrMuted)'
              }
            />
            <text x="965" y="199" textAnchor="middle" fill="#c2410c" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              tx_o={snapshot.line.txLevel}
            </text>
            <text
              x="965"
              y="439"
              textAnchor="middle"
              fill={snapshot.line.noiseInjected ? '#be123c' : '#047857'}
              fontSize="11"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              rx_i={snapshot.line.rxLevel}
            </text>
          </g>

          {/* 2-FF Sync -> uart_rx */}
          <g style={{ opacity: wireOpacity(isActive('rx_sync_to_rx')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 756 420 L 702 420"
              stroke={isActive('rx_sync_to_rx') ? '#059669' : '#a8a29e'}
              strokeWidth={isActive('rx_sync_to_rx') ? 3.2 : 2}
              className={wireClass(isActive('rx_sync_to_rx'))}
              markerEnd={isActive('rx_sync_to_rx') ? 'url(#arrEmerald)' : 'url(#arrMuted)'}
            />
            <text x="729" y="408" textAnchor="middle" fill="#047857" fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono">
              {snapshot.rx.fallEdge ? 'FALL!' : `s=${snapshot.rx.syncFF2}`}
            </text>
          </g>

          {/* uart_rx -> uart_regs (rx_data, rx_valid) */}
          <g style={{ opacity: wireOpacity(isActive('rx_to_regs_data')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 478 395 L 395 395 L 395 326"
              fill="none"
              stroke={isActive('rx_to_regs_data') ? '#059669' : '#a8a29e'}
              strokeWidth={isActive('rx_to_regs_data') ? 3.5 : 2}
              className={wireClass(isActive('rx_to_regs_data'))}
              markerEnd={isActive('rx_to_regs_data') ? 'url(#arrEmerald)' : 'url(#arrMuted)'}
            />
            <text x="415" y="413" textAnchor="middle" fill="#047857" fontSize="10" fontWeight="600" fontFamily="JetBrains Mono">
              rx={toHex8(snapshot.rx.shiftReg)}
            </text>
          </g>

          {/* uart_rx -> uart_regs (fe/pe error bus) */}
          <g style={{ opacity: wireOpacity(isActive('rx_to_regs_err')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 478 446 L 368 446 L 368 326"
              fill="none"
              stroke={isActive('rx_to_regs_err') ? '#e11d48' : '#a8a29e'}
              strokeWidth={isActive('rx_to_regs_err') ? 3 : 1.5}
              className={wireClass(isActive('rx_to_regs_err'))}
              markerEnd={isActive('rx_to_regs_err') ? 'url(#arrRose)' : 'url(#arrMuted)'}
            />
            <text
              x="418"
              y="463"
              textAnchor="middle"
              fill={isActive('rx_to_regs_err') ? '#be123c' : '#78716c'}
              fontSize="10"
              fontWeight="600"
              fontFamily="JetBrains Mono"
            >
              FE={snapshot.rx.rxFe} PE={snapshot.rx.rxPe}
            </text>
          </g>

          {/* ====== BLOCKS ====== */}

          {/* 1. CPU / APB Master */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('cpu_apb'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('cpu_apb') ? 'url(#warmGlow)' : undefined}
            onClick={() => handleSelectBlock('cpu_apb')}
          >
            <rect
              x="22"
              y="148"
              width="136"
              height="154"
              rx="12"
              fill="#FFFFFF"
              stroke={blockBorder('cpu_apb', '#2563eb')}
              strokeWidth={blockStrokeWidth('cpu_apb')}
            />
            <text x="90" y="176" textAnchor="middle" fill="#1c1917" fontSize="14" fontWeight="700">
              CPU / NVIC
            </text>
            <text x="90" y="194" textAnchor="middle" fill="#78716c" fontSize="10.5" fontFamily="JetBrains Mono">
              APB Master
            </text>
            <rect x="34" y="206" width="112" height="38" rx="7" fill="#FAF8F5" stroke="#e7e2da" />
            <text
              x="90"
              y="223"
              textAnchor="middle"
              fill={snapshot.apb.active ? '#1d4ed8' : '#78716c'}
              fontSize="10.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {snapshot.apb.active
                ? snapshot.apb.pwrite
                  ? `WR 0x${snapshot.apb.paddr.toString(16).toUpperCase().padStart(2, '0')}`
                  : `RD 0x${snapshot.apb.paddr.toString(16).toUpperCase().padStart(2, '0')}`
                : 'APB IDLE'}
            </text>
            <text x="90" y="238" textAnchor="middle" fill="#44403c" fontSize="10" fontFamily="JetBrains Mono" fontWeight="600">
              {snapshot.apb.active
                ? snapshot.apb.pwrite
                  ? toHex8(snapshot.apb.pwdata)
                  : toHex8(snapshot.apb.prdata)
                : '—'}
            </text>
            <rect
              x="34"
              y="254"
              width="112"
              height="30"
              rx="7"
              fill={snapshot.irq ? '#fffbeb' : '#FAF8F5'}
              stroke={snapshot.irq ? '#d97706' : '#e7e2da'}
            />
            <text
              x="90"
              y="273"
              textAnchor="middle"
              fill={snapshot.irq ? '#92400e' : '#78716c'}
              fontSize="10.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              IRQ: {snapshot.irq ? 'PENDING' : 'LOW'}
            </text>
          </g>

          {/* 2. baud_gen */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('baud_gen'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('baud_gen') ? 'url(#warmGlow)' : undefined}
            onClick={() => handleSelectBlock('baud_gen')}
          >
            <rect
              x="492"
              y="54"
              width="200"
              height="70"
              rx="11"
              fill="#FFFFFF"
              stroke={blockBorder('baud_gen', '#7c3aed')}
              strokeWidth={blockStrokeWidth('baud_gen')}
            />
            <text x="592" y="77" textAnchor="middle" fill="#5b21b6" fontSize="13.5" fontFamily="JetBrains Mono" fontWeight="700">
              baud_gen
            </text>
            <text x="592" y="94" textAnchor="middle" fill="#78716c" fontSize="10.5" fontFamily="JetBrains Mono">
              16× Fractional Divider
            </text>
            <rect x="512" y="101" width="160" height="17" rx="4" fill="#FAF8F5" stroke="#e7e2da" />
            <text
              x="592"
              y="113"
              textAnchor="middle"
              fill={snapshot.baudGen.enabled ? '#6d28d9' : '#78716c'}
              fontSize="10"
              fontWeight="600"
              fontFamily="JetBrains Mono"
            >
              {snapshot.baudGen.enabled ? `BRR=${toHex16(snapshot.baudGen.brr)} · ON` : 'OFF (UE=0)'}
            </text>
          </g>

          {/* 3. uart_regs */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('uart_regs'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('uart_regs') ? 'url(#warmGlow)' : undefined}
            onClick={() => handleSelectBlock('uart_regs')}
          >
            <rect
              x="226"
              y="132"
              width="218"
              height="194"
              rx="12"
              fill="#FFFFFF"
              stroke={blockBorder('uart_regs', '#ea580c')}
              strokeWidth={blockStrokeWidth('uart_regs')}
            />
            <text x="335" y="157" textAnchor="middle" fill="#1c1917" fontSize="14" fontFamily="JetBrains Mono" fontWeight="700">
              uart_regs
            </text>
            <text x="335" y="174" textAnchor="middle" fill="#78716c" fontSize="10" fontFamily="JetBrains Mono">
              Register Bank (0x00..0x10)
            </text>

            {/* Dual TDR/RDR */}
            <rect x="242" y="186" width="90" height="48" rx="7" fill="#fff7ed" stroke="#fdba74" />
            <text x="287" y="203" textAnchor="middle" fill="#c2410c" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
              TDR (WO)
            </text>
            <text x="287" y="224" textAnchor="middle" fill="#1c1917" fontSize="13.5" fontFamily="JetBrains Mono" fontWeight="700">
              {toHex8(snapshot.regs.TDR)}
            </text>

            <rect x="340" y="186" width="90" height="48" rx="7" fill="#ecfdf5" stroke="#6ee7b7" />
            <text x="385" y="203" textAnchor="middle" fill="#047857" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
              RDR (RO)
            </text>
            <text x="385" y="224" textAnchor="middle" fill="#1c1917" fontSize="13.5" fontFamily="JetBrains Mono" fontWeight="700">
              {toHex8(snapshot.regs.RDR)}
            </text>

            {/* Mini SR status */}
            <rect x="242" y="244" width="188" height="36" rx="7" fill="#FAF8F5" stroke="#e7e2da" />
            <text x="336" y="260" textAnchor="middle" fill="#44403c" fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono">
              SR={toHex8(snapshot.regs.SR)} · BRR={toHex16(snapshot.regs.BRR)}
            </text>
            <text x="336" y="274" textAnchor="middle" fill="#57534e" fontSize="9.5" fontFamily="JetBrains Mono">
              TXE:{(snapshot.regs.SR >> 7) & 1}  TC:{(snapshot.regs.SR >> 6) & 1}  RXNE:{(snapshot.regs.SR >> 5) & 1}
            </text>

            {/* Error row */}
            <rect
              x="242"
              y="288"
              width="188"
              height="26"
              rx="6"
              fill={hasFe || hasPe || hasOre ? '#fff1f2' : '#FAF8F5'}
              stroke={hasFe || hasPe || hasOre ? '#e11d48' : '#e7e2da'}
            />
            <text
              x="336"
              y="305"
              textAnchor="middle"
              fill={hasFe || hasPe || hasOre ? '#be123c' : '#78716c'}
              fontSize="10.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              ORE:{hasOre ? 1 : 0} · FE:{hasFe ? 1 : 0} · PE:{hasPe ? 1 : 0}
            </text>
          </g>

          {/* Floating inline register-delta callout above uart_regs */}
          {callout && (
            <g filter="url(#tokenShadow)">
              <rect
                x="234"
                y="96"
                width="202"
                height="26"
                rx="13"
                fill={callout.bg}
                stroke={callout.stroke}
                strokeWidth="1.8"
              />
              <text
                x="335"
                y="113"
                textAnchor="middle"
                fill={callout.color}
                fontSize="11"
                fontFamily="JetBrains Mono"
                fontWeight="700"
              >
                {callout.text}
              </text>
            </g>
          )}

          {/* 4. uart_tx */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('uart_tx'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('uart_tx') ? 'url(#warmGlow)' : undefined}
            onClick={() => handleSelectBlock('uart_tx')}
          >
            <rect
              x="608"
              y="132"
              width="292"
              height="164"
              rx="12"
              fill="#FFFFFF"
              stroke={blockBorder('uart_tx', '#ea580c')}
              strokeWidth={blockStrokeWidth('uart_tx')}
            />
            <text x="626" y="158" fill="#1c1917" fontSize="14" fontFamily="JetBrains Mono" fontWeight="700">
              uart_tx
            </text>
            <rect
              x="798"
              y="142"
              width="86"
              height="22"
              rx="6"
              fill={snapshot.tx.state === 'ST_IDLE' ? '#f5f5f4' : '#ea580c'}
            />
            <text
              x="841"
              y="157"
              textAnchor="middle"
              fill={snapshot.tx.state === 'ST_IDLE' ? '#57534e' : '#ffffff'}
              fontSize="10.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {STATE_SHORT[snapshot.tx.state]}
            </text>
            <text x="626" y="177" fill="#78716c" fontSize="10.5" fontFamily="JetBrains Mono">
              TX Shift Register (LSB → tx_o)
            </text>

            {/* Shift register cells */}
            {txShiftBits.map((bit, i) => {
              const cellX = 626 + i * 32.5;
              const isLsb = i === dataBits - 1;
              return (
                <g key={i}>
                  <rect
                    x={cellX}
                    y="190"
                    width="28.5"
                    height="40"
                    rx="6"
                    fill={isLsb && snapshot.tx.state === 'ST_DATA' ? '#ffedd5' : '#FAF8F5'}
                    stroke={isLsb && snapshot.tx.state === 'ST_DATA' ? '#ea580c' : '#d6d3d1'}
                    strokeWidth={isLsb && snapshot.tx.state === 'ST_DATA' ? 2 : 1.2}
                  />
                  <text
                    x={cellX + 14.2}
                    y="204"
                    textAnchor="middle"
                    fill="#78716c"
                    fontSize="8.5"
                    fontFamily="JetBrains Mono"
                  >
                    b{dataBits - 1 - i}
                  </text>
                  <text
                    x={cellX + 14.2}
                    y="223"
                    textAnchor="middle"
                    fill={bit ? '#c2410c' : '#57534e'}
                    fontSize="14.5"
                    fontFamily="JetBrains Mono"
                    fontWeight="700"
                  >
                    {bit}
                  </text>
                </g>
              );
            })}

            <rect x="626" y="242" width="258" height="40" rx="7" fill="#FAF8F5" stroke="#e7e2da" />
            <text x="755" y="259" textAnchor="middle" fill="#1c1917" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              tx_o = {snapshot.tx.txPin} · {snapshot.tx.activeBitLabel}
            </text>
            <text x="755" y="274" textAnchor="middle" fill="#78716c" fontSize="10" fontFamily="JetBrains Mono">
              os_cnt = {snapshot.tx.osCnt}/15 · parity = {snapshot.tx.parityBit}
            </text>
          </g>

          {/* 5. 2-FF Sync */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('rx_sync'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('rx_sync') ? 'url(#warmGlow)' : undefined}
            onClick={() => handleSelectBlock('rx_sync')}
          >
            <rect
              x="756"
              y="366"
              width="144"
              height="106"
              rx="11"
              fill="#FFFFFF"
              stroke={blockBorder('rx_sync', '#059669')}
              strokeWidth={blockStrokeWidth('rx_sync')}
            />
            <text x="828" y="390" textAnchor="middle" fill="#065f46" fontSize="13" fontFamily="JetBrains Mono" fontWeight="700">
              2-FF Sync
            </text>
            <text x="828" y="406" textAnchor="middle" fill="#78716c" fontSize="10" fontFamily="JetBrains Mono">
              CDC + Edge Detect
            </text>

            <rect x="772" y="418" width="46" height="39" rx="6" fill="#ecfdf5" stroke="#10b981" strokeWidth="1.5" />
            <text x="795" y="431" textAnchor="middle" fill="#047857" fontSize="9" fontWeight="700" fontFamily="JetBrains Mono">FF1</text>
            <text x="795" y="450" textAnchor="middle" fill="#1c1917" fontSize="15" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.rx.syncFF1}
            </text>

            <path d="M 818 437 L 838 437" stroke="#059669" strokeWidth="2.2" />

            <rect x="838" y="418" width="46" height="39" rx="6" fill="#ecfdf5" stroke="#10b981" strokeWidth="1.5" />
            <text x="861" y="431" textAnchor="middle" fill="#047857" fontSize="9" fontWeight="700" fontFamily="JetBrains Mono">FF2</text>
            <text x="861" y="450" textAnchor="middle" fill="#1c1917" fontSize="15" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.rx.syncFF2}
            </text>
          </g>

          {/* 6. uart_rx */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('uart_rx'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('uart_rx') ? 'url(#warmGlow)' : undefined}
            onClick={() => handleSelectBlock('uart_rx')}
          >
            <rect
              x="478"
              y="328"
              width="224"
              height="164"
              rx="12"
              fill="#FFFFFF"
              stroke={blockBorder('uart_rx', '#059669')}
              strokeWidth={blockStrokeWidth('uart_rx')}
            />
            <text x="496" y="352" fill="#1c1917" fontSize="14" fontFamily="JetBrains Mono" fontWeight="700">
              uart_rx
            </text>
            <rect
              x="612"
              y="336"
              width="74"
              height="22"
              rx="6"
              fill={snapshot.rx.state === 'ST_IDLE' ? '#f5f5f4' : '#059669'}
            />
            <text
              x="649"
              y="351"
              textAnchor="middle"
              fill={snapshot.rx.state === 'ST_IDLE' ? '#57534e' : '#ffffff'}
              fontSize="10.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {STATE_SHORT[snapshot.rx.state]}
            </text>

            {/* 16x Oversampling progress bar */}
            <text x="496" y="375" fill="#57534e" fontSize="10" fontWeight="600" fontFamily="JetBrains Mono">
              16× Sample: os={snapshot.rx.osCnt}/15{' '}
              {snapshot.rx.isSampling ? '● HIT!' : ''}
            </text>
            <rect x="496" y="382" width="188" height="11" rx="5.5" fill="#f5f5f4" stroke="#d6d3d1" />
            <rect
              x="496"
              y="382"
              width={Math.max(6, ((snapshot.rx.osCnt + 1) / 16) * 188)}
              height="11"
              rx="5.5"
              fill={snapshot.rx.isSampling ? '#d97706' : '#059669'}
            />
            <line
              x1={496 + (9 / 16) * 188}
              y1="378"
              x2={496 + (9 / 16) * 188}
              y2="397"
              stroke="#ea580c"
              strokeWidth="2"
            />

            {/* RX Shift Register */}
            <text x="496" y="412" fill="#57534e" fontSize="10" fontWeight="600" fontFamily="JetBrains Mono">
              rx_shift ({snapshot.rx.sampledCount}/{dataBits}) = {toHex8(snapshot.rx.shiftReg)}
            </text>
            {rxShiftBits.map((bit, i) => {
              const cellX = 496 + i * 23.5;
              const bitPos = dataBits - 1 - i;
              const captured = bitPos < snapshot.rx.sampledCount;
              return (
                <g key={i}>
                  <rect
                    x={cellX}
                    y="418"
                    width="20.5"
                    height="32"
                    rx="4"
                    fill={captured ? '#ecfdf5' : '#FAF8F5'}
                    stroke={captured ? '#059669' : '#d6d3d1'}
                  />
                  <text
                    x={cellX + 10.2}
                    y="438"
                    textAnchor="middle"
                    fill={captured ? '#065f46' : '#a8a29e'}
                    fontSize="12"
                    fontFamily="JetBrains Mono"
                    fontWeight="700"
                  >
                    {captured ? bit : '·'}
                  </text>
                </g>
              );
            })}

            <rect x="496" y="458" width="188" height="24" rx="6" fill="#FAF8F5" stroke="#e7e2da" />
            <text
              x="590"
              y="474"
              textAnchor="middle"
              fill={snapshot.rx.rxValid ? '#047857' : '#78716c'}
              fontSize="10"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              valid={snapshot.rx.rxValid} · FE={snapshot.rx.rxFe} · PE={snapshot.rx.rxPe}
            </text>
          </g>

          {/* ====== LIVE MOVING DATA TOKENS ====== */}

          {/* Serial loopback moving bit token */}
          {isActive('tx_line') && (
            <g
              transform={`translate(${serialTokenPos.x}, ${serialTokenPos.y})`}
              filter="url(#tokenShadow)"
            >
              <rect
                x="-40"
                y="-15"
                width="80"
                height="30"
                rx="15"
                fill={snapshot.line.noiseInjected ? '#e11d48' : '#ea580c'}
                stroke="#ffffff"
                strokeWidth="2"
              />
              <text
                x="0"
                y="4"
                textAnchor="middle"
                fill="#ffffff"
                fontSize="11.5"
                fontFamily="JetBrains Mono"
                fontWeight="700"
              >
                {snapshot.line.noiseInjected ? '⚡ ' : ''}
                {snapshot.line.bitLabel}
              </text>
            </g>
          )}

          {/* APB write moving byte token */}
          {isActive('apb_bus') && (
            <g
              transform={`translate(${apbWrTokenPos.x}, ${apbWrTokenPos.y})`}
              filter="url(#tokenShadow)"
            >
              <rect x="-24" y="-11" width="48" height="22" rx="11" fill="#2563eb" stroke="#ffffff" strokeWidth="1.8" />
              <text x="0" y="3.5" textAnchor="middle" fill="#ffffff" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
                {snapshot.apb.pwdata > 0xff ? toHex16(snapshot.apb.pwdata) : toHex8(snapshot.apb.pwdata)}
              </text>
            </g>
          )}

          {/* APB read moving byte token */}
          {isActive('apb_prdata') && (
            <g
              transform={`translate(${apbRdTokenPos.x}, ${apbRdTokenPos.y})`}
              filter="url(#tokenShadow)"
            >
              <rect x="-24" y="-11" width="48" height="22" rx="11" fill="#d97706" stroke="#ffffff" strokeWidth="1.8" />
              <text x="0" y="3.5" textAnchor="middle" fill="#ffffff" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
                {toHex8(snapshot.apb.prdata)}
              </text>
            </g>
          )}

          {/* TDR -> TX Shift moving byte token */}
          {isActive('regs_to_tx_data') && (
            <g
              transform={`translate(${tdrTokenPos.x}, ${tdrTokenPos.y})`}
              filter="url(#tokenShadow)"
            >
              <rect x="-25" y="-12" width="50" height="24" rx="12" fill="#ea580c" stroke="#ffffff" strokeWidth="1.8" />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                {toHex8(snapshot.regs.TDR)}
              </text>
            </g>
          )}

          {/* RX -> RDR moving byte token */}
          {isActive('rx_to_regs_data') && (
            <g
              transform={`translate(${rxRegTokenPos.x}, ${rxRegTokenPos.y})`}
              filter="url(#tokenShadow)"
            >
              <rect x="-25" y="-12" width="50" height="24" rx="12" fill="#059669" stroke="#ffffff" strokeWidth="1.8" />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                {toHex8(snapshot.rx.shiftReg)}
              </text>
            </g>
          )}

          {/* 2-FF Sync -> RX pulse token */}
          {(snapshot.rx.fallEdge === 1 || snapshot.rx.isSampling) && (
            <g
              transform={`translate(${syncTokenPos.x}, ${syncTokenPos.y})`}
              filter="url(#tokenShadow)"
            >
              <rect x="-20" y="-10" width="40" height="20" rx="10" fill="#059669" stroke="#ffffff" strokeWidth="1.5" />
              <text x="0" y="3.5" textAnchor="middle" fill="#ffffff" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="700">
                {snapshot.rx.fallEdge ? 'FALL' : `b=${snapshot.rx.syncFF2}`}
              </text>
            </g>
          )}
        </svg>
      </div>

      {/* Smart Collapsible Port Inspector */}
      <div className="border-t border-stone-200 bg-[#FAF8F5] px-3.5 py-2 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-orange-200 bg-orange-50 text-orange-600 shrink-0">
              {selectedBlock === 'cpu_apb' ? (
                <Cpu className="h-3.5 w-3.5" />
              ) : (
                <Zap className="h-3.5 w-3.5" />
              )}
            </span>
            <span className="font-mono text-xs font-bold text-stone-900 shrink-0">
              {blockDef.title}
            </span>
            <span className="text-[11px] text-stone-600 truncate">
              {tr(blockDef.subtitle, locale)}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setPortsExpanded((e) => !e)}
              className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2 py-1 text-[10.5px] font-medium text-stone-700 hover:border-orange-300 hover:text-orange-700 transition"
            >
              {portsExpanded
                ? locale === 'vi'
                  ? 'Thu gọn cổng'
                  : 'Hide ports'
                : locale === 'vi'
                  ? `Cổng I/O (${blockDef.ports.length})`
                  : `I/O Ports (${blockDef.ports.length})`}
              {portsExpanded ? (
                <ChevronUp className="h-3 w-3" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
            </button>

            {blockDef.hdlModule && (
              <button
                type="button"
                onClick={() => onJumpToHdl(blockDef.hdlModule!)}
                className="inline-flex items-center gap-1 rounded-md border border-orange-300 bg-orange-50 px-2 py-1 text-[10.5px] font-mono font-semibold text-orange-700 hover:bg-orange-100 transition"
              >
                {blockDef.hdlModule}.sv
                <ArrowUpRight className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {portsExpanded && (
          <div className="space-y-2 pt-1 border-t border-stone-200/80">
            <p className="text-[11.5px] text-stone-600 leading-snug">
              {tr(blockDef.summary, locale)}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-40 overflow-y-auto pr-1">
              {blockDef.ports.map((port) => (
                <div
                  key={port.name}
                  className="rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-[10.5px]"
                >
                  <div className="flex items-center justify-between gap-1.5 font-mono">
                    <span className="font-bold text-stone-900 truncate">{port.name}</span>
                    <span
                      className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-bold ${
                        port.direction === 'input'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-orange-50 text-orange-700 border border-orange-200'
                      }`}
                    >
                      {port.direction === 'input' ? 'IN' : 'OUT'} {port.widthLabel}
                    </span>
                  </div>
                  <p className="text-stone-600 leading-tight mt-0.5">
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
