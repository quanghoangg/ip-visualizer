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
      return { text: 'SR.ORE: 0→1!', bg: '#ffe4e6', stroke: '#e11d48', color: '#9f1239' };
    }
    if ((regs.SR & UART_SR_FE) && !(prevRegs.SR & UART_SR_FE)) {
      return { text: 'SR.FE: 0→1!', bg: '#ffe4e6', stroke: '#e11d48', color: '#9f1239' };
    }
    if ((regs.SR & UART_SR_PE) && !(prevRegs.SR & UART_SR_PE)) {
      return { text: 'SR.PE: 0→1!', bg: '#ffe4e6', stroke: '#e11d48', color: '#9f1239' };
    }
    if ((regs.SR & UART_SR_RXNE) && !(prevRegs.SR & UART_SR_RXNE)) {
      return { text: `RDR←${toHex8(regs.RDR)} · RXNE=1`, bg: '#d1fae5', stroke: '#059669', color: '#064e3b' };
    }
    if (!(regs.SR & UART_SR_RXNE) && (prevRegs.SR & UART_SR_RXNE)) {
      return { text: `DR→${toHex8(regs.RDR)} · RXNE=0`, bg: '#fef3c7', stroke: '#d97706', color: '#78350f' };
    }
    if ((regs.SR & UART_SR_TXE) && !(prevRegs.SR & UART_SR_TXE)) {
      return { text: 'SR.TXE: 0→1', bg: '#fdebd6', stroke: '#ea580c', color: '#9a3412' };
    }
    if (!(regs.SR & UART_SR_TXE) && (prevRegs.SR & UART_SR_TXE)) {
      return { text: `DR←${toHex8(regs.TDR)} · TXE=0`, bg: '#dbeafe', stroke: '#2563eb', color: '#1e3a8a' };
    }
    if ((regs.SR & UART_SR_TC) && !(prevRegs.SR & UART_SR_TC)) {
      return { text: 'SR.TC: 0→1 (Done)', bg: '#d1fae5', stroke: '#059669', color: '#064e3b' };
    }
  }
  if (regs.BRR !== prevRegs.BRR) {
    return { text: `BRR ← ${toHex16(regs.BRR)}`, bg: '#dbeafe', stroke: '#2563eb', color: '#1e3a8a' };
  }
  if (regs.CR1 !== prevRegs.CR1) {
    return { text: `CR1 ← ${toHex16(regs.CR1)}`, bg: '#dbeafe', stroke: '#2563eb', color: '#1e3a8a' };
  }
  if (regs.CR2 !== prevRegs.CR2) {
    return { text: `CR2 ← ${toHex16(regs.CR2)}`, bg: '#dbeafe', stroke: '#2563eb', color: '#1e3a8a' };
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

const SERIAL_WIRE_PTS: Array<[number, number]> = [
  [918, 222],
  [1048, 222],
  [1048, 434],
  [918, 434],
];

const APB_WR_PTS: Array<[number, number]> = [
  [162, 206],
  [226, 206],
];

const APB_RD_PTS: Array<[number, number]> = [
  [226, 254],
  [162, 254],
];

const TDR_TX_PTS: Array<[number, number]> = [
  [456, 206],
  [616, 206],
];

const RX_REG_PTS: Array<[number, number]> = [
  [482, 412],
  [398, 412],
  [398, 344],
];

const SYNC_RX_PTS: Array<[number, number]> = [
  [766, 434],
  [712, 434],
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
  const showAllClearly = snapshot.phaseId === 'done';

  const blockOpacity = (id: UartBlockId) => {
    if (!spotlight || showAllClearly) return 1;
    return activeBlocks.has(id) ? 1 : 0.28;
  };

  const wireOpacity = (active: boolean) => {
    if (!spotlight || showAllClearly) return 1;
    return active ? 1 : 0.26;
  };

  const blockBorder = (id: UartBlockId, activeColor: string) => {
    if (activeBlocks.has(id)) return activeColor;
    if (selectedBlock === id) return '#ea580c';
    return '#c9bfae';
  };

  const blockStrokeWidth = (id: UartBlockId) => {
    if (activeBlocks.has(id) || selectedBlock === id) return 2.8;
    return 1.6;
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

  const serialTokenPos = pointOnPolyline(SERIAL_WIRE_PTS, (snapshot.tx.osCnt + 0.5) / 16);
  const apbWrTokenPos = pointOnPolyline(APB_WR_PTS, snapshot.apb.penable ? 0.68 : 0.28);
  const apbRdTokenPos = pointOnPolyline(APB_RD_PTS, snapshot.apb.penable ? 0.68 : 0.28);
  const tdrTokenPos = pointOnPolyline(TDR_TX_PTS, snapshot.tx.busy ? 0.78 : 0.38);
  const rxRegTokenPos = pointOnPolyline(RX_REG_PTS, 0.52);
  const syncTokenPos = pointOnPolyline(SYNC_RX_PTS, snapshot.rx.fallEdge ? 0.5 : 0.65);

  const callout = buildRegCallout(snapshot);

  return (
    <div className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2.5 bg-[#EBE5DC]">
        <div className="flex items-center gap-2">
          <CircuitBoard className="h-4.5 w-4.5 text-orange-700" />
          <h2 className="text-sm font-bold text-stone-900">
            {locale === 'vi'
              ? 'Sơ Đồ Kiến Trúc RTL (uart_top.sv)'
              : 'Internal RTL Block Diagram (uart_top.sv)'}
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
          title={
            locale === 'vi'
              ? 'Làm mờ các khối đang nghỉ để tập trung vào đường dữ liệu chạy'
              : 'Dim idle blocks to spotlight the active data path'
          }
        >
          <Sparkles className="h-3.5 w-3.5" />
          Spotlight {spotlight ? 'ON' : 'OFF'}
        </button>
      </div>

      {/* Interactive SVG Diagram */}
      <div className="p-2.5 bg-[#F3EFE8] overflow-x-auto">
        <svg
          viewBox="0 0 1120 545"
          className="w-full min-w-[700px] h-auto select-none"
          role="img"
          aria-label="UART Internal RTL Block Diagram"
        >
          <defs>
            <filter id="warmGlow" x="-15%" y="-15%" width="130%" height="130%">
              <feDropShadow dx="0" dy="2" stdDeviation="4" floodColor="#ea580c" floodOpacity="0.24" />
            </filter>
            <filter id="tokenShadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#1c1917" floodOpacity="0.22" />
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
              <path d="M0,0 L0,6 L5,3 z" fill="#9a8e7d" />
            </marker>
          </defs>

          {/* Outer module boundary: uart_top */}
          <rect
            x="194"
            y="16"
            width="754"
            height="512"
            rx="16"
            fill="#E5DFD4"
            stroke="#c9bfae"
            strokeWidth="1.6"
            strokeDasharray="8 6"
          />
          <text
            x="214"
            y="42"
            fill="#57534e"
            fontSize="13.5"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="700"
          >
            module uart_top (APB, tx_o, rx_i, irq_o)
          </text>

          {/* ====== WIRES ====== */}

          {/* APB write bus */}
          <g style={{ opacity: wireOpacity(isActive('apb_bus')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 162 206 L 226 206"
              stroke={isActive('apb_bus') ? '#2563eb' : '#9a8e7d'}
              strokeWidth={isActive('apb_bus') ? 3.8 : 2}
              className={wireClass(isActive('apb_bus'))}
              markerEnd={isActive('apb_bus') ? 'url(#arrBlue)' : 'url(#arrMuted)'}
            />
            <text x="194" y="194" textAnchor="middle" fill="#1e3a8a" fontSize="11.5" fontWeight="700" fontFamily="JetBrains Mono">
              pwdata
            </text>
          </g>

          {/* APB read bus */}
          <g style={{ opacity: wireOpacity(isActive('apb_prdata')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 226 254 L 162 254"
              stroke={isActive('apb_prdata') ? '#d97706' : '#9a8e7d'}
              strokeWidth={isActive('apb_prdata') ? 3.8 : 2}
              className={wireClass(isActive('apb_prdata'))}
              markerEnd={isActive('apb_prdata') ? 'url(#arrAmber)' : 'url(#arrMuted)'}
            />
            <text x="194" y="273" textAnchor="middle" fill="#92400e" fontSize="11.5" fontWeight="700" fontFamily="JetBrains Mono">
              prdata
            </text>
          </g>

          {/* IRQ line */}
          <g style={{ opacity: wireOpacity(isActive('irq_line')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 332 344 L 332 400 L 92 400 L 92 316"
              fill="none"
              stroke={isActive('irq_line') ? '#d97706' : '#9a8e7d'}
              strokeWidth={isActive('irq_line') ? 3.5 : 1.8}
              className={wireClass(isActive('irq_line'))}
              markerEnd={isActive('irq_line') ? 'url(#arrAmber)' : 'url(#arrMuted)'}
            />
            <rect
              x="124"
              y="386"
              width="98"
              height="26"
              rx="7"
              fill={isActive('irq_line') ? '#fef3c7' : '#F3EFE8'}
              stroke={isActive('irq_line') ? '#d97706' : '#c9bfae'}
              strokeWidth="1.6"
            />
            <text
              x="173"
              y="404"
              textAnchor="middle"
              fill={isActive('irq_line') ? '#78350f' : '#57534e'}
              fontSize="12"
              fontWeight="700"
              fontFamily="JetBrains Mono"
            >
              irq_o = {snapshot.irq}
            </text>
          </g>

          {/* regs -> baud_gen */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_baud')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 340 138 L 340 90 L 496 90"
              fill="none"
              stroke={isActive('regs_to_baud') ? '#2563eb' : '#9a8e7d'}
              strokeWidth={isActive('regs_to_baud') ? 3.2 : 1.8}
              className={wireClass(isActive('regs_to_baud'))}
              markerEnd={isActive('regs_to_baud') ? 'url(#arrBlue)' : 'url(#arrMuted)'}
            />
            <text x="415" y="80" textAnchor="middle" fill="#1e3a8a" fontSize="11.5" fontWeight="700" fontFamily="JetBrains Mono">
              brr={toHex16(snapshot.regs.BRR)}
            </text>
          </g>

          {/* baud_gen -> uart_tx / uart_rx */}
          <g style={{ opacity: wireOpacity(isActive('baud_tick')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 704 90 L 768 90 L 768 138"
              fill="none"
              stroke={isActive('baud_tick') ? '#7c3aed' : '#9a8e7d'}
              strokeWidth={isActive('baud_tick') ? 3 : 1.6}
              className={wireClass(isActive('baud_tick'))}
              markerEnd={isActive('baud_tick') ? 'url(#arrViolet)' : 'url(#arrMuted)'}
            />
            <text x="768" y="80" textAnchor="middle" fill="#5b21b6" fontSize="11.5" fontWeight="700" fontFamily="JetBrains Mono">
              tick_16x
            </text>
            <path
              d="M 600 128 L 600 340"
              fill="none"
              stroke={isActive('baud_tick') ? '#7c3aed' : '#9a8e7d'}
              strokeWidth={isActive('baud_tick') ? 2.6 : 1.6}
              strokeDasharray="4 4"
              className={wireClass(isActive('baud_tick'))}
              markerEnd={isActive('baud_tick') ? 'url(#arrViolet)' : 'url(#arrMuted)'}
            />
          </g>

          {/* regs -> uart_tx (tx_data, tx_start) */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_tx_data')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 456 206 L 616 206"
              stroke={isActive('regs_to_tx_data') ? '#ea580c' : '#9a8e7d'}
              strokeWidth={isActive('regs_to_tx_data') ? 3.8 : 2}
              className={wireClass(isActive('regs_to_tx_data'))}
              markerEnd={isActive('regs_to_tx_data') ? 'url(#arrOrange)' : 'url(#arrMuted)'}
            />
            <text x="536" y="193" textAnchor="middle" fill="#9a3412" fontSize="11.5" fontWeight="700" fontFamily="JetBrains Mono">
              tx_data={toHex8(snapshot.regs.TDR)}
            </text>
          </g>

          <g style={{ opacity: wireOpacity(isActive('regs_to_tx_start')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 456 238 L 616 238"
              stroke={isActive('regs_to_tx_start') ? '#f97316' : '#9a8e7d'}
              strokeWidth={isActive('regs_to_tx_start') ? 3 : 1.6}
              className={wireClass(isActive('regs_to_tx_start'))}
              markerEnd={isActive('regs_to_tx_start') ? 'url(#arrOrange)' : 'url(#arrMuted)'}
            />
            <text x="536" y="256" textAnchor="middle" fill="#c2410c" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              tx_start={snapshot.tx.txStart}
            </text>
          </g>

          {/* uart_tx -> regs (busy / done) */}
          <g style={{ opacity: wireOpacity(isActive('tx_to_regs_status')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 616 278 L 456 278"
              stroke={isActive('tx_to_regs_status') ? '#059669' : '#9a8e7d'}
              strokeWidth={isActive('tx_to_regs_status') ? 3.2 : 1.6}
              className={wireClass(isActive('tx_to_regs_status'))}
              markerEnd={isActive('tx_to_regs_status') ? 'url(#arrEmerald)' : 'url(#arrMuted)'}
            />
            <text x="536" y="296" textAnchor="middle" fill="#065f46" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              busy={snapshot.tx.busy} done={snapshot.tx.txDone}
            </text>
          </g>

          {/* Serial Loopback Wire */}
          <g style={{ opacity: wireOpacity(isActive('tx_line')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 918 222 L 1048 222 L 1048 434 L 918 434"
              fill="none"
              stroke={
                snapshot.line.noiseInjected
                  ? '#e11d48'
                  : isActive('tx_line')
                    ? '#ea580c'
                    : '#9a8e7d'
              }
              strokeWidth={isActive('tx_line') ? 4.4 : 2.6}
              className={wireClass(isActive('tx_line'))}
              markerEnd={
                snapshot.line.noiseInjected
                  ? 'url(#arrRose)'
                  : isActive('tx_line')
                    ? 'url(#arrOrange)'
                    : 'url(#arrMuted)'
              }
            />
            <text x="984" y="210" textAnchor="middle" fill="#9a3412" fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">
              tx_o={snapshot.line.txLevel}
            </text>
            <text
              x="984"
              y="455"
              textAnchor="middle"
              fill={snapshot.line.noiseInjected ? '#9f1239' : '#065f46'}
              fontSize="12"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              rx_i={snapshot.line.rxLevel}
            </text>
          </g>

          {/* 2-FF Sync -> uart_rx */}
          <g style={{ opacity: wireOpacity(isActive('rx_sync_to_rx')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 766 434 L 712 434"
              stroke={isActive('rx_sync_to_rx') ? '#059669' : '#9a8e7d'}
              strokeWidth={isActive('rx_sync_to_rx') ? 3.4 : 2}
              className={wireClass(isActive('rx_sync_to_rx'))}
              markerEnd={isActive('rx_sync_to_rx') ? 'url(#arrEmerald)' : 'url(#arrMuted)'}
            />
            <text x="739" y="421" textAnchor="middle" fill="#065f46" fontSize="11.5" fontWeight="700" fontFamily="JetBrains Mono">
              {snapshot.rx.fallEdge ? 'FALL!' : `s=${snapshot.rx.syncFF2}`}
            </text>
          </g>

          {/* uart_rx -> uart_regs (rx_data) */}
          <g style={{ opacity: wireOpacity(isActive('rx_to_regs_data')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 482 412 L 398 412 L 398 344"
              fill="none"
              stroke={isActive('rx_to_regs_data') ? '#059669' : '#9a8e7d'}
              strokeWidth={isActive('rx_to_regs_data') ? 3.6 : 2}
              className={wireClass(isActive('rx_to_regs_data'))}
              markerEnd={isActive('rx_to_regs_data') ? 'url(#arrEmerald)' : 'url(#arrMuted)'}
            />
            <text x="422" y="431" textAnchor="middle" fill="#065f46" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              rx={toHex8(snapshot.rx.shiftReg)}
            </text>
          </g>

          {/* uart_rx -> uart_regs (fe/pe) */}
          <g style={{ opacity: wireOpacity(isActive('rx_to_regs_err')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 482 466 L 368 466 L 368 344"
              fill="none"
              stroke={isActive('rx_to_regs_err') ? '#e11d48' : '#9a8e7d'}
              strokeWidth={isActive('rx_to_regs_err') ? 3.2 : 1.6}
              className={wireClass(isActive('rx_to_regs_err'))}
              markerEnd={isActive('rx_to_regs_err') ? 'url(#arrRose)' : 'url(#arrMuted)'}
            />
            <text
              x="424"
              y="486"
              textAnchor="middle"
              fill={isActive('rx_to_regs_err') ? '#9f1239' : '#57534e'}
              fontSize="11"
              fontWeight="700"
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
              x="18"
              y="152"
              width="144"
              height="164"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('cpu_apb', '#2563eb')}
              strokeWidth={blockStrokeWidth('cpu_apb')}
            />
            <text x="90" y="182" textAnchor="middle" fill="#1c1917" fontSize="15.5" fontWeight="700">
              CPU / NVIC
            </text>
            <text x="90" y="202" textAnchor="middle" fill="#57534e" fontSize="11.5" fontFamily="JetBrains Mono">
              APB Master
            </text>
            <rect x="30" y="214" width="120" height="44" rx="7" fill="#EBE5DC" stroke="#d2c8b8" />
            <text
              x="90"
              y="233"
              textAnchor="middle"
              fill={snapshot.apb.active ? '#1d4ed8' : '#57534e'}
              fontSize="12"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {snapshot.apb.active
                ? snapshot.apb.pwrite
                  ? `WR 0x${snapshot.apb.paddr.toString(16).toUpperCase().padStart(2, '0')}`
                  : `RD 0x${snapshot.apb.paddr.toString(16).toUpperCase().padStart(2, '0')}`
                : 'APB IDLE'}
            </text>
            <text x="90" y="250" textAnchor="middle" fill="#1c1917" fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.apb.active
                ? snapshot.apb.pwrite
                  ? toHex8(snapshot.apb.pwdata)
                  : toHex8(snapshot.apb.prdata)
                : '—'}
            </text>
            <rect
              x="30"
              y="268"
              width="120"
              height="34"
              rx="7"
              fill={snapshot.irq ? '#fef3c7' : '#EBE5DC'}
              stroke={snapshot.irq ? '#d97706' : '#d2c8b8'}
            />
            <text
              x="90"
              y="290"
              textAnchor="middle"
              fill={snapshot.irq ? '#78350f' : '#57534e'}
              fontSize="11.5"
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
              x="496"
              y="52"
              width="208"
              height="76"
              rx="11"
              fill="#F3EFE8"
              stroke={blockBorder('baud_gen', '#7c3aed')}
              strokeWidth={blockStrokeWidth('baud_gen')}
            />
            <text x="600" y="78" textAnchor="middle" fill="#4c1d95" fontSize="15.5" fontFamily="JetBrains Mono" fontWeight="700">
              baud_gen
            </text>
            <text x="600" y="96" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">
              16× Fractional Divider
            </text>
            <rect x="514" y="103" width="172" height="19" rx="5" fill="#EBE5DC" stroke="#d2c8b8" />
            <text
              x="600"
              y="117"
              textAnchor="middle"
              fill={snapshot.baudGen.enabled ? '#5b21b6' : '#57534e'}
              fontSize="11"
              fontWeight="700"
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
              y="138"
              width="230"
              height="206"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('uart_regs', '#ea580c')}
              strokeWidth={blockStrokeWidth('uart_regs')}
            />
            <text x="341" y="166" textAnchor="middle" fill="#1c1917" fontSize="16" fontFamily="JetBrains Mono" fontWeight="700">
              uart_regs
            </text>
            <text x="341" y="184" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">
              Register Bank (0x00..0x10)
            </text>

            {/* Dual TDR/RDR */}
            <rect x="242" y="196" width="94" height="52" rx="7" fill="#fdebd6" stroke="#fb923c" />
            <text x="289" y="215" textAnchor="middle" fill="#9a3412" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              TDR (WO)
            </text>
            <text x="289" y="238" textAnchor="middle" fill="#1c1917" fontSize="15.5" fontFamily="JetBrains Mono" fontWeight="700">
              {toHex8(snapshot.regs.TDR)}
            </text>

            <rect x="346" y="196" width="94" height="52" rx="7" fill="#d1fae5" stroke="#34d399" />
            <text x="393" y="215" textAnchor="middle" fill="#065f46" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              RDR (RO)
            </text>
            <text x="393" y="238" textAnchor="middle" fill="#1c1917" fontSize="15.5" fontFamily="JetBrains Mono" fontWeight="700">
              {toHex8(snapshot.regs.RDR)}
            </text>

            {/* Mini SR status */}
            <rect x="242" y="258" width="198" height="40" rx="7" fill="#EBE5DC" stroke="#d2c8b8" />
            <text x="341" y="275" textAnchor="middle" fill="#1c1917" fontSize="11.5" fontWeight="700" fontFamily="JetBrains Mono">
              SR={toHex8(snapshot.regs.SR)} · BRR={toHex16(snapshot.regs.BRR)}
            </text>
            <text x="341" y="291" textAnchor="middle" fill="#44403c" fontSize="10.5" fontWeight="600" fontFamily="JetBrains Mono">
              TXE:{(snapshot.regs.SR >> 7) & 1}  TC:{(snapshot.regs.SR >> 6) & 1}  RXNE:{(snapshot.regs.SR >> 5) & 1}
            </text>

            {/* Error row */}
            <rect
              x="242"
              y="306"
              width="198"
              height="28"
              rx="6"
              fill={hasFe || hasPe || hasOre ? '#ffe4e6' : '#EBE5DC'}
              stroke={hasFe || hasPe || hasOre ? '#e11d48' : '#d2c8b8'}
            />
            <text
              x="341"
              y="325"
              textAnchor="middle"
              fill={hasFe || hasPe || hasOre ? '#9f1239' : '#57534e'}
              fontSize="11.5"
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
                x="224"
                y="98"
                width="234"
                height="30"
                rx="15"
                fill={callout.bg}
                stroke={callout.stroke}
                strokeWidth="2"
              />
              <text
                x="341"
                y="118"
                textAnchor="middle"
                fill={callout.color}
                fontSize="12.5"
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
              x="616"
              y="138"
              width="302"
              height="174"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('uart_tx', '#ea580c')}
              strokeWidth={blockStrokeWidth('uart_tx')}
            />
            <text x="634" y="166" fill="#1c1917" fontSize="16" fontFamily="JetBrains Mono" fontWeight="700">
              uart_tx
            </text>
            <rect
              x="810"
              y="148"
              width="92"
              height="24"
              rx="6"
              fill={snapshot.tx.state === 'ST_IDLE' ? '#e5dfd4' : '#ea580c'}
            />
            <text
              x="856"
              y="165"
              textAnchor="middle"
              fill={snapshot.tx.state === 'ST_IDLE' ? '#44403c' : '#ffffff'}
              fontSize="12"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {STATE_SHORT[snapshot.tx.state]}
            </text>
            <text x="634" y="186" fill="#57534e" fontSize="11.5" fontFamily="JetBrains Mono">
              TX Shift Register (LSB → tx_o)
            </text>

            {/* Shift register cells */}
            {txShiftBits.map((bit, i) => {
              const cellX = 634 + i * 33.8;
              const isLsb = i === dataBits - 1;
              return (
                <g key={i}>
                  <rect
                    x={cellX}
                    y="198"
                    width="30"
                    height="44"
                    rx="6"
                    fill={isLsb && snapshot.tx.state === 'ST_DATA' ? '#fdebd6' : '#EBE5DC'}
                    stroke={isLsb && snapshot.tx.state === 'ST_DATA' ? '#ea580c' : '#c9bfae'}
                    strokeWidth={isLsb && snapshot.tx.state === 'ST_DATA' ? 2.2 : 1.3}
                  />
                  <text
                    x={cellX + 15}
                    y="212"
                    textAnchor="middle"
                    fill="#57534e"
                    fontSize="9.5"
                    fontFamily="JetBrains Mono"
                    fontWeight="600"
                  >
                    b{dataBits - 1 - i}
                  </text>
                  <text
                    x={cellX + 15}
                    y="234"
                    textAnchor="middle"
                    fill={bit ? '#c2410c' : '#44403c'}
                    fontSize="16"
                    fontFamily="JetBrains Mono"
                    fontWeight="700"
                  >
                    {bit}
                  </text>
                </g>
              );
            })}

            <rect x="634" y="254" width="268" height="44" rx="7" fill="#EBE5DC" stroke="#d2c8b8" />
            <text x="768" y="273" textAnchor="middle" fill="#1c1917" fontSize="12.5" fontWeight="700" fontFamily="JetBrains Mono">
              tx_o = {snapshot.tx.txPin} · {snapshot.tx.activeBitLabel}
            </text>
            <text x="768" y="290" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">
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
              x="766"
              y="376"
              width="152"
              height="116"
              rx="11"
              fill="#F3EFE8"
              stroke={blockBorder('rx_sync', '#059669')}
              strokeWidth={blockStrokeWidth('rx_sync')}
            />
            <text x="842" y="402" textAnchor="middle" fill="#065f46" fontSize="14.5" fontFamily="JetBrains Mono" fontWeight="700">
              2-FF Sync
            </text>
            <text x="842" y="419" textAnchor="middle" fill="#57534e" fontSize="10.5" fontFamily="JetBrains Mono">
              CDC + Edge Detect
            </text>

            <rect x="782" y="432" width="50" height="44" rx="6" fill="#d1fae5" stroke="#059669" strokeWidth="1.6" />
            <text x="807" y="446" textAnchor="middle" fill="#065f46" fontSize="10" fontWeight="700" fontFamily="JetBrains Mono">FF1</text>
            <text x="807" y="468" textAnchor="middle" fill="#1c1917" fontSize="16.5" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.rx.syncFF1}
            </text>

            <path d="M 832 454 L 852 454" stroke="#059669" strokeWidth="2.4" />

            <rect x="852" y="432" width="50" height="44" rx="6" fill="#d1fae5" stroke="#059669" strokeWidth="1.6" />
            <text x="877" y="446" textAnchor="middle" fill="#065f46" fontSize="10" fontWeight="700" fontFamily="JetBrains Mono">FF2</text>
            <text x="877" y="468" textAnchor="middle" fill="#1c1917" fontSize="16.5" fontFamily="JetBrains Mono" fontWeight="700">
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
              x="482"
              y="340"
              width="230"
              height="172"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('uart_rx', '#059669')}
              strokeWidth={blockStrokeWidth('uart_rx')}
            />
            <text x="500" y="366" fill="#1c1917" fontSize="16" fontFamily="JetBrains Mono" fontWeight="700">
              uart_rx
            </text>
            <rect
              x="616"
              y="348"
              width="80"
              height="24"
              rx="6"
              fill={snapshot.rx.state === 'ST_IDLE' ? '#e5dfd4' : '#059669'}
            />
            <text
              x="656"
              y="365"
              textAnchor="middle"
              fill={snapshot.rx.state === 'ST_IDLE' ? '#44403c' : '#ffffff'}
              fontSize="12"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {STATE_SHORT[snapshot.rx.state]}
            </text>

            {/* 16x Oversampling progress bar */}
            <text x="500" y="388" fill="#44403c" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              16× Sample: os={snapshot.rx.osCnt}/15{' '}
              {snapshot.rx.isSampling ? '● HIT!' : ''}
            </text>
            <rect x="500" y="395" width="194" height="12" rx="6" fill="#e5dfd4" stroke="#c9bfae" />
            <rect
              x="500"
              y="395"
              width={Math.max(8, ((snapshot.rx.osCnt + 1) / 16) * 194)}
              height="12"
              rx="6"
              fill={snapshot.rx.isSampling ? '#d97706' : '#059669'}
            />
            <line
              x1={500 + (9 / 16) * 194}
              y1="391"
              x2={500 + (9 / 16) * 194}
              y2="411"
              stroke="#ea580c"
              strokeWidth="2.2"
            />

            {/* RX Shift Register */}
            <text x="500" y="427" fill="#44403c" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              rx_shift ({snapshot.rx.sampledCount}/{dataBits}) = {toHex8(snapshot.rx.shiftReg)}
            </text>
            {rxShiftBits.map((bit, i) => {
              const cellX = 500 + i * 24.4;
              const bitPos = dataBits - 1 - i;
              const captured = bitPos < snapshot.rx.sampledCount;
              return (
                <g key={i}>
                  <rect
                    x={cellX}
                    y="434"
                    width="21.5"
                    height="35"
                    rx="4.5"
                    fill={captured ? '#d1fae5' : '#EBE5DC'}
                    stroke={captured ? '#059669' : '#c9bfae'}
                  />
                  <text
                    x={cellX + 10.7}
                    y="456"
                    textAnchor="middle"
                    fill={captured ? '#064e3b' : '#9a8e7d'}
                    fontSize="13.5"
                    fontFamily="JetBrains Mono"
                    fontWeight="700"
                  >
                    {captured ? bit : '·'}
                  </text>
                </g>
              );
            })}

            <rect x="500" y="476" width="194" height="26" rx="6" fill="#EBE5DC" stroke="#d2c8b8" />
            <text
              x="597"
              y="494"
              textAnchor="middle"
              fill={snapshot.rx.rxValid ? '#065f46' : '#57534e'}
              fontSize="11"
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
                x="-46"
                y="-17"
                width="92"
                height="34"
                rx="17"
                fill={snapshot.line.noiseInjected ? '#e11d48' : '#ea580c'}
                stroke="#f3efe8"
                strokeWidth="2.2"
              />
              <text
                x="0"
                y="4.5"
                textAnchor="middle"
                fill="#ffffff"
                fontSize="12.5"
                fontFamily="JetBrains Mono"
                fontWeight="700"
              >
                {snapshot.line.noiseInjected ? '⚡ ' : ''}
                {snapshot.line.bitLabel}
              </text>
            </g>
          )}

          {/* APB write token */}
          {isActive('apb_bus') && (
            <g
              transform={`translate(${apbWrTokenPos.x}, ${apbWrTokenPos.y})`}
              filter="url(#tokenShadow)"
            >
              <rect x="-29" y="-12" width="58" height="24" rx="12" fill="#2563eb" stroke="#f3efe8" strokeWidth="2" />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
                {snapshot.apb.pwdata > 0xff ? toHex16(snapshot.apb.pwdata) : toHex8(snapshot.apb.pwdata)}
              </text>
            </g>
          )}

          {/* APB read token */}
          {isActive('apb_prdata') && (
            <g
              transform={`translate(${apbRdTokenPos.x}, ${apbRdTokenPos.y})`}
              filter="url(#tokenShadow)"
            >
              <rect x="-29" y="-12" width="58" height="24" rx="12" fill="#d97706" stroke="#f3efe8" strokeWidth="2" />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
                {toHex8(snapshot.apb.prdata)}
              </text>
            </g>
          )}

          {/* TDR -> TX Shift token */}
          {isActive('regs_to_tx_data') && (
            <g
              transform={`translate(${tdrTokenPos.x}, ${tdrTokenPos.y})`}
              filter="url(#tokenShadow)"
            >
              <rect x="-29" y="-13" width="58" height="26" rx="13" fill="#ea580c" stroke="#f3efe8" strokeWidth="2" />
              <text x="0" y="4.5" textAnchor="middle" fill="#ffffff" fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">
                {toHex8(snapshot.regs.TDR)}
              </text>
            </g>
          )}

          {/* RX -> RDR token */}
          {isActive('rx_to_regs_data') && (
            <g
              transform={`translate(${rxRegTokenPos.x}, ${rxRegTokenPos.y})`}
              filter="url(#tokenShadow)"
            >
              <rect x="-29" y="-13" width="58" height="26" rx="13" fill="#059669" stroke="#f3efe8" strokeWidth="2" />
              <text x="0" y="4.5" textAnchor="middle" fill="#ffffff" fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">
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
              <rect x="-24" y="-12" width="48" height="24" rx="12" fill="#059669" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
                {snapshot.rx.fallEdge ? 'FALL' : `b=${snapshot.rx.syncFF2}`}
              </text>
            </g>
          )}
        </svg>
      </div>

      {/* Smart Collapsible Port Inspector */}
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
