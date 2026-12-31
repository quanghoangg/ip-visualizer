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
import { SPI_BLOCKS, type SpiBlockId, type SpiHdlModuleId } from './ports';
import {
  prescalerDiv,
  SPI_SR_BSY,
  SPI_SR_MODF,
  SPI_SR_OVR,
  SPI_SR_RXNE,
  SPI_SR_TXE,
  spiModeOf,
  toHex16,
  toHex8,
  toHexData,
} from './registers';
import type { SpiDataBits, SpiSnapshot, SpiWireId } from './simulator';

interface SpiRtlDiagramProps {
  snapshot: SpiSnapshot;
  dataBits: SpiDataBits;
  locale: Locale;
  onJumpToHdl: (moduleId: SpiHdlModuleId) => void;
}

const STATE_SHORT: Record<string, string> = {
  ST_IDLE: 'IDLE',
  ST_SETUP: 'SETUP',
  ST_SHIFT: 'SHIFT',
  ST_HOLD: 'HOLD',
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

function buildRegCallout(snapshot: SpiSnapshot, dataBits: SpiDataBits): CalloutInfo | null {
  const { regs, prevRegs, apb } = snapshot;

  if (regs.SR !== prevRegs.SR) {
    if ((regs.SR & SPI_SR_MODF) && !(prevRegs.SR & SPI_SR_MODF)) {
      return { text: 'SR.MODF: 0→1! MSTR=0', bg: '#ffe4e6', stroke: '#e11d48', color: '#9f1239' };
    }
    if ((regs.SR & SPI_SR_OVR) && !(prevRegs.SR & SPI_SR_OVR)) {
      return { text: 'SR.OVR: 0→1!', bg: '#ffe4e6', stroke: '#e11d48', color: '#9f1239' };
    }
    if ((regs.SR & SPI_SR_RXNE) && !(prevRegs.SR & SPI_SR_RXNE)) {
      return {
        text: `RX_BUF←${toHexData(regs.RX_BUF, dataBits)} · RXNE=1`,
        bg: '#d1fae5',
        stroke: '#059669',
        color: '#064e3b',
      };
    }
    if (!(regs.SR & SPI_SR_RXNE) && (prevRegs.SR & SPI_SR_RXNE)) {
      return {
        text: `DR→${toHexData(regs.RX_BUF, dataBits)} · RXNE=0`,
        bg: '#fef3c7',
        stroke: '#d97706',
        color: '#78350f',
      };
    }
    if ((regs.SR & SPI_SR_TXE) && !(prevRegs.SR & SPI_SR_TXE)) {
      return { text: 'SR.TXE: 0→1', bg: '#fdebd6', stroke: '#ea580c', color: '#9a3412' };
    }
    if (!(regs.SR & SPI_SR_TXE) && (prevRegs.SR & SPI_SR_TXE)) {
      return {
        text: `TX_BUF←${toHexData(regs.TX_BUF, dataBits)} · TXE=0`,
        bg: '#dbeafe',
        stroke: '#2563eb',
        color: '#1e3a8a',
      };
    }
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
          text: `APB WR 0x${apb.paddr.toString(16).toUpperCase().padStart(2, '0')}=${toHexData(apb.pwdata, dataBits)}`,
          bg: '#dbeafe',
          stroke: '#2563eb',
          color: '#1e3a8a',
        }
      : {
          text: `APB RD 0x${apb.paddr.toString(16).toUpperCase().padStart(2, '0')}=${toHexData(apb.prdata, dataBits)}`,
          bg: '#fef3c7',
          stroke: '#d97706',
          color: '#78350f',
        };
  }
  return null;
}

const APB_WR_PTS: Array<[number, number]> = [[162, 204], [222, 204]];
const APB_RD_PTS: Array<[number, number]> = [[222, 252], [162, 252]];
const TX_SHIFT_PTS: Array<[number, number]> = [[452, 214], [516, 214]];
const RX_REG_PTS: Array<[number, number]> = [[516, 304], [452, 304]];
const MOSI_PTS: Array<[number, number]> = [[814, 240], [928, 240]];
const MISO_PTS: Array<[number, number]> = [[928, 306], [814, 306]];
const SCK_PTS: Array<[number, number]> = [[814, 174], [928, 174]];
const NSS_PTS: Array<[number, number]> = [[814, 366], [928, 366]];

export function SpiRtlDiagram({ snapshot, dataBits, locale, onJumpToHdl }: SpiRtlDiagramProps) {
  const [selectedBlock, setSelectedBlock] = useState<SpiBlockId>('spi_shift');
  const [portsExpanded, setPortsExpanded] = useState(false);
  const [spotlight, setSpotlight] = useState(true);

  const isActive = (w: SpiWireId) => snapshot.activeWires.includes(w);
  const activeBlockSet = new Set<SpiBlockId>(snapshot.activeBlocks);
  const showAllClearly = snapshot.phaseId === 'done';
  const blockDef = SPI_BLOCKS[selectedBlock];
  const mode = spiModeOf(snapshot.clkGen.cpol, snapshot.clkGen.cpha);

  const blockOpacity = (id: SpiBlockId) => (!spotlight || showAllClearly || activeBlockSet.has(id) ? 1 : 0.28);
  const wireOpacity = (active: boolean) => (!spotlight || showAllClearly || active ? 1 : 0.26);
  const blockBorder = (id: SpiBlockId, activeColor: string) =>
    activeBlockSet.has(id) ? activeColor : selectedBlock === id ? '#ea580c' : '#c9bfae';
  const blockStrokeWidth = (id: SpiBlockId) => (activeBlockSet.has(id) || selectedBlock === id ? 2.8 : 1.6);
  const wireClass = (active: boolean) => (active ? 'wire-flow' : '');

  const handleSelectBlock = (id: SpiBlockId) => {
    setSelectedBlock(id);
    setPortsExpanded(true);
  };

  // Display top 8 cells cleanly (or LSB/MSB 8 cells for 16-bit with hex readout)
  const cellCount = 8;
  const txShiftWord = snapshot.shift.txShift;
  const rxShiftWord = snapshot.shift.rxShift;
  const showShiftMsb = dataBits === 16 ? 8 : 0;

  const txCells = Array.from({ length: cellCount }, (_, i) => {
    const bitPos = showShiftMsb + (cellCount - 1 - i);
    return { bitPos, val: (txShiftWord >>> bitPos) & 1 };
  });

  const rxCells = Array.from({ length: cellCount }, (_, i) => {
    const bitPos = showShiftMsb + (cellCount - 1 - i);
    return { bitPos, val: (rxShiftWord >>> bitPos) & 1 };
  });

  const hasOvr = (snapshot.regs.SR & SPI_SR_OVR) !== 0;
  const hasModf = (snapshot.regs.SR & SPI_SR_MODF) !== 0;
  const hasRxne = (snapshot.regs.SR & SPI_SR_RXNE) !== 0;
  const hasTxe = (snapshot.regs.SR & SPI_SR_TXE) !== 0;
  const hasBsy = (snapshot.regs.SR & SPI_SR_BSY) !== 0;

  const animT = ((snapshot.tick % 4) + 0.5) / 4;
  const apbWrPos = pointOnPolyline(APB_WR_PTS, snapshot.apb.penable ? 0.68 : 0.28);
  const apbRdPos = pointOnPolyline(APB_RD_PTS, snapshot.apb.penable ? 0.68 : 0.28);
  const txPos = pointOnPolyline(TX_SHIFT_PTS, 0.5);
  const rxPos = pointOnPolyline(RX_REG_PTS, 0.5);
  const mosiPos = pointOnPolyline(MOSI_PTS, animT);
  const misoPos = pointOnPolyline(MISO_PTS, 1 - animT);
  const sckPos = pointOnPolyline(SCK_PTS, animT);
  const nssPos = pointOnPolyline(NSS_PTS, 0.5);

  const callout = buildRegCallout(snapshot, dataBits);

  return (
    <div className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2.5 bg-[#EBE5DC]">
        <div className="flex items-center gap-2">
          <CircuitBoard className="h-4.5 w-4.5 text-orange-700" />
          <h2 className="text-sm font-bold text-stone-900">
            {locale === 'vi'
              ? 'Sơ Đồ Kiến Trúc RTL (spi_top.sv)'
              : 'Internal RTL Block Diagram (spi_top.sv)'}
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
          viewBox="0 0 1120 460"
          className="w-full h-auto select-none"
          role="img"
          aria-label="SPI Internal RTL Block Diagram"
        >
          <defs>
            <filter id="spiWarmGlow" x="-15%" y="-15%" width="130%" height="130%">
              <feDropShadow dx="0" dy="2" stdDeviation="4" floodColor="#ea580c" floodOpacity="0.24" />
            </filter>
            <filter id="spiTokenShadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#1c1917" floodOpacity="0.22" />
            </filter>
            <marker id="spiArrOrange" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#ea580c" />
            </marker>
            <marker id="spiArrBlue" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#2563eb" />
            </marker>
            <marker id="spiArrEmerald" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#059669" />
            </marker>
            <marker id="spiArrAmber" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#d97706" />
            </marker>
            <marker id="spiArrRose" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#e11d48" />
            </marker>
            <marker id="spiArrViolet" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#7c3aed" />
            </marker>
            <marker id="spiArrMuted" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto">
              <path d="M0,0 L0,6 L5,3 z" fill="#9a8e7d" />
            </marker>
          </defs>

          {/* Outer module boundary: spi_top */}
          <rect
            x="194"
            y="18"
            width="650"
            height="422"
            rx="16"
            fill="#E5DFD4"
            stroke="#c9bfae"
            strokeWidth="1.6"
            strokeDasharray="8 6"
          />
          <text x="214" y="43" fill="#57534e" fontSize="13.5" fontFamily="JetBrains Mono, monospace" fontWeight="700">
            module spi_top (APB, sck_o, mosi_o, miso_i, nss_n_o, irq_o)
          </text>

          {/* ====== WIRES ====== */}
          {/* APB write */}
          <g style={{ opacity: wireOpacity(isActive('apb_bus')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 162 204 L 222 204"
              stroke={isActive('apb_bus') ? '#2563eb' : '#9a8e7d'}
              strokeWidth={isActive('apb_bus') ? 3.8 : 2}
              className={wireClass(isActive('apb_bus'))}
              markerEnd={isActive('apb_bus') ? 'url(#spiArrBlue)' : 'url(#spiArrMuted)'}
            />
            <text x="192" y="193" textAnchor="middle" fill="#1e3a8a" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">pwdata</text>
          </g>

          {/* APB read */}
          <g style={{ opacity: wireOpacity(isActive('apb_prdata')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 222 252 L 162 252"
              stroke={isActive('apb_prdata') ? '#d97706' : '#9a8e7d'}
              strokeWidth={isActive('apb_prdata') ? 3.8 : 2}
              className={wireClass(isActive('apb_prdata'))}
              markerEnd={isActive('apb_prdata') ? 'url(#spiArrAmber)' : 'url(#spiArrMuted)'}
            />
            <text x="192" y="270" textAnchor="middle" fill="#92400e" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">prdata</text>
          </g>

          {/* IRQ */}
          <g style={{ opacity: wireOpacity(isActive('irq_line')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 332 346 L 332 394 L 90 394 L 90 320"
              fill="none"
              stroke={hasModf || hasOvr ? '#e11d48' : isActive('irq_line') ? '#d97706' : '#9a8e7d'}
              strokeWidth={isActive('irq_line') ? 3.4 : 1.8}
              className={wireClass(isActive('irq_line'))}
              markerEnd={hasModf || hasOvr ? 'url(#spiArrRose)' : isActive('irq_line') ? 'url(#spiArrAmber)' : 'url(#spiArrMuted)'}
            />
            <rect
              x="140"
              y="381"
              width="102"
              height="25"
              rx="7"
              fill={hasModf || hasOvr ? '#ffe4e6' : isActive('irq_line') ? '#fef3c7' : '#F3EFE8'}
              stroke={hasModf || hasOvr ? '#e11d48' : isActive('irq_line') ? '#d97706' : '#c9bfae'}
              strokeWidth="1.5"
            />
            <text
              x="191"
              y="398"
              textAnchor="middle"
              fill={hasModf || hasOvr ? '#9f1239' : isActive('irq_line') ? '#78350f' : '#57534e'}
              fontSize="11.5"
              fontWeight="700"
              fontFamily="JetBrains Mono"
            >
              irq_o = {snapshot.irq}
            </text>
          </g>

          {/* regs -> clkgen */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_clkgen')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 366 144 L 366 96 L 516 96"
              fill="none"
              stroke={isActive('regs_to_clkgen') ? '#7c3aed' : '#9a8e7d'}
              strokeWidth={isActive('regs_to_clkgen') ? 3.2 : 1.8}
              className={wireClass(isActive('regs_to_clkgen'))}
              markerEnd={isActive('regs_to_clkgen') ? 'url(#spiArrViolet)' : 'url(#spiArrMuted)'}
            />
            <text x="441" y="86" textAnchor="middle" fill="#5b21b6" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              BR/{prescalerDiv(snapshot.clkGen.br)} M{mode}
            </text>
          </g>

          {/* clkgen -> shift */}
          <g style={{ opacity: wireOpacity(isActive('clkgen_to_shift')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 650 132 L 650 184"
              stroke={isActive('clkgen_to_shift') ? '#7c3aed' : '#9a8e7d'}
              strokeWidth={isActive('clkgen_to_shift') ? 3.4 : 1.8}
              className={wireClass(isActive('clkgen_to_shift'))}
              markerEnd={isActive('clkgen_to_shift') ? 'url(#spiArrViolet)' : 'url(#spiArrMuted)'}
            />
            <text x="698" y="162" textAnchor="middle" fill="#5b21b6" fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono">
              {snapshot.clkGen.isSamplingEdge ? 'SAMPLE!' : snapshot.clkGen.isShiftingEdge ? 'SHIFT!' : 'sck/en'}
            </text>
          </g>

          {/* regs TX_BUF -> shift */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_shift_tx')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 452 214 L 516 214"
              stroke={isActive('regs_to_shift_tx') ? '#ea580c' : '#9a8e7d'}
              strokeWidth={isActive('regs_to_shift_tx') ? 3.6 : 2}
              className={wireClass(isActive('regs_to_shift_tx'))}
              markerEnd={isActive('regs_to_shift_tx') ? 'url(#spiArrOrange)' : 'url(#spiArrMuted)'}
            />
            <text x="484" y="203" textAnchor="middle" fill="#9a3412" fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono">tx_data</text>
          </g>

          {/* shift -> regs RX_BUF */}
          <g style={{ opacity: wireOpacity(isActive('shift_to_regs_rx')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 516 304 L 452 304"
              stroke={isActive('shift_to_regs_rx') ? '#059669' : '#9a8e7d'}
              strokeWidth={isActive('shift_to_regs_rx') ? 3.6 : 2}
              className={wireClass(isActive('shift_to_regs_rx'))}
              markerEnd={isActive('shift_to_regs_rx') ? 'url(#spiArrEmerald)' : 'url(#spiArrMuted)'}
            />
            <text x="484" y="293" textAnchor="middle" fill="#065f46" fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono">rx_data</text>
          </g>

          {/* shift -> regs status / MODF */}
          <g style={{ opacity: wireOpacity(isActive('shift_to_regs_status')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 516 334 L 452 334"
              stroke={hasModf ? '#e11d48' : isActive('shift_to_regs_status') ? '#d97706' : '#9a8e7d'}
              strokeWidth={isActive('shift_to_regs_status') ? 3 : 1.6}
              className={wireClass(isActive('shift_to_regs_status'))}
              markerEnd={hasModf ? 'url(#spiArrRose)' : isActive('shift_to_regs_status') ? 'url(#spiArrAmber)' : 'url(#spiArrMuted)'}
            />
            <text x="484" y="350" textAnchor="middle" fill={hasModf ? '#9f1239' : '#57534e'} fontSize="10" fontWeight="700" fontFamily="JetBrains Mono">
              {hasModf ? 'MODF!' : 'bsy/vld'}
            </text>
          </g>

          {/* External SPI 4-wire bus: SCK, MOSI, MISO, NSS */}
          <g style={{ opacity: wireOpacity(isActive('sck_line')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 814 174 L 928 174"
              stroke={isActive('sck_line') ? '#7c3aed' : '#9a8e7d'}
              strokeWidth={isActive('sck_line') ? 3.8 : 2.2}
              className={wireClass(isActive('sck_line'))}
              markerEnd={isActive('sck_line') ? 'url(#spiArrViolet)' : 'url(#spiArrMuted)'}
            />
            <text x="872" y="156" textAnchor="middle" fill="#5b21b6" fontSize="11.5" fontWeight="700" fontFamily="JetBrains Mono">
              sck_o={snapshot.pins.sck}
            </text>
          </g>

          <g style={{ opacity: wireOpacity(isActive('mosi_line')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 814 240 L 928 240"
              stroke={isActive('mosi_line') ? '#ea580c' : '#9a8e7d'}
              strokeWidth={isActive('mosi_line') ? 4.2 : 2.4}
              className={wireClass(isActive('mosi_line'))}
              markerEnd={isActive('mosi_line') ? 'url(#spiArrOrange)' : 'url(#spiArrMuted)'}
            />
            <text x="872" y="221" textAnchor="middle" fill="#9a3412" fontSize="11.5" fontWeight="700" fontFamily="JetBrains Mono">
              mosi_o={snapshot.pins.mosi}
            </text>
          </g>

          <g style={{ opacity: wireOpacity(isActive('miso_line')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 928 306 L 814 306"
              stroke={isActive('miso_line') ? '#059669' : '#9a8e7d'}
              strokeWidth={isActive('miso_line') ? 4.2 : 2.4}
              className={wireClass(isActive('miso_line'))}
              markerEnd={isActive('miso_line') ? 'url(#spiArrEmerald)' : 'url(#spiArrMuted)'}
            />
            <text x="872" y="287" textAnchor="middle" fill="#065f46" fontSize="11.5" fontWeight="700" fontFamily="JetBrains Mono">
              miso_i={snapshot.pins.miso}
            </text>
          </g>

          <g style={{ opacity: wireOpacity(isActive('nss_line')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 814 366 L 928 366"
              stroke={hasModf ? '#e11d48' : snapshot.pins.nssN === 0 ? '#57534e' : '#9a8e7d'}
              strokeWidth={isActive('nss_line') ? 3.2 : 2}
              className={wireClass(isActive('nss_line'))}
              markerEnd={hasModf ? 'url(#spiArrRose)' : isActive('nss_line') ? 'url(#spiArrMuted)' : 'url(#spiArrMuted)'}
            />
            <text x="872" y="384" textAnchor="middle" fill={hasModf ? '#9f1239' : '#44403c'} fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              nss_n={snapshot.pins.nssN}
            </text>
          </g>

          {/* ====== BLOCKS ====== */}
          {/* 1. CPU / APB Master */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('cpu_apb'), transition: 'opacity 200ms ease' }}
            filter={activeBlockSet.has('cpu_apb') ? 'url(#spiWarmGlow)' : undefined}
            onClick={() => handleSelectBlock('cpu_apb')}
          >
            <rect
              x="18" y="152" width="144" height="168" rx="12" fill="#F3EFE8"
              stroke={blockBorder('cpu_apb', '#2563eb')} strokeWidth={blockStrokeWidth('cpu_apb')}
            />
            <text x="90" y="182" textAnchor="middle" fill="#1c1917" fontSize="15.5" fontWeight="700">CPU / NVIC</text>
            <text x="90" y="201" textAnchor="middle" fill="#57534e" fontSize="11.5" fontFamily="JetBrains Mono">APB Master</text>
            <rect x="30" y="214" width="120" height="46" rx="7" fill="#EBE5DC" stroke="#d2c8b8" />
            <text x="90" y="233" textAnchor="middle" fill={snapshot.apb.active ? '#1d4ed8' : '#57534e'} fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.apb.active
                ? `${snapshot.apb.pwrite ? 'WR' : 'RD'} 0x${snapshot.apb.paddr.toString(16).toUpperCase().padStart(2, '0')}`
                : 'APB IDLE'}
            </text>
            <text x="90" y="250" textAnchor="middle" fill="#1c1917" fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.apb.active
                ? toHexData(snapshot.apb.pwrite ? snapshot.apb.pwdata : snapshot.apb.prdata, dataBits)
                : '—'}
            </text>
            <rect
              x="30" y="270" width="120" height="34" rx="7"
              fill={hasModf || hasOvr ? '#ffe4e6' : snapshot.irq ? '#fef3c7' : '#EBE5DC'}
              stroke={hasModf || hasOvr ? '#e11d48' : snapshot.irq ? '#d97706' : '#d2c8b8'}
            />
            <text x="90" y="292" textAnchor="middle" fill={hasModf || hasOvr ? '#9f1239' : snapshot.irq ? '#78350f' : '#57534e'} fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              IRQ: {snapshot.irq ? 'PENDING' : 'LOW'}
            </text>
          </g>

          {/* 2. spi_regs */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('spi_regs'), transition: 'opacity 200ms ease' }}
            filter={activeBlockSet.has('spi_regs') ? 'url(#spiWarmGlow)' : undefined}
            onClick={() => handleSelectBlock('spi_regs')}
          >
            <rect
              x="222" y="144" width="230" height="204" rx="12" fill="#F3EFE8"
              stroke={blockBorder('spi_regs', '#ea580c')} strokeWidth={blockStrokeWidth('spi_regs')}
            />
            <text x="337" y="171" textAnchor="middle" fill="#1c1917" fontSize="16" fontFamily="JetBrains Mono" fontWeight="700">spi_regs</text>
            <text x="337" y="189" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">CR1 / CR2 / SR / DR (0x00..0x0C)</text>

            <rect x="238" y="200" width="94" height="52" rx="7" fill="#fdebd6" stroke="#fb923c" />
            <text x="285" y="218" textAnchor="middle" fill="#9a3412" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">TX_BUF (WO)</text>
            <text x="285" y="241" textAnchor="middle" fill="#1c1917" fontSize="14.5" fontFamily="JetBrains Mono" fontWeight="700">
              {toHexData(snapshot.regs.TX_BUF, dataBits)}
            </text>

            <rect x="342" y="200" width="94" height="52" rx="7" fill="#d1fae5" stroke="#34d399" />
            <text x="389" y="218" textAnchor="middle" fill="#065f46" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">RX_BUF (RO)</text>
            <text x="389" y="241" textAnchor="middle" fill="#1c1917" fontSize="14.5" fontFamily="JetBrains Mono" fontWeight="700">
              {toHexData(snapshot.regs.RX_BUF, dataBits)}
            </text>

            <rect x="238" y="262" width="198" height="40" rx="7" fill="#EBE5DC" stroke="#d2c8b8" />
            <text x="337" y="279" textAnchor="middle" fill="#1c1917" fontSize="11.5" fontWeight="700" fontFamily="JetBrains Mono">
              SR={toHex8(snapshot.regs.SR)} · Mode {mode}
            </text>
            <text x="337" y="295" textAnchor="middle" fill="#44403c" fontSize="10.5" fontWeight="600" fontFamily="JetBrains Mono">
              TXE:{hasTxe ? 1 : 0}  RXNE:{hasRxne ? 1 : 0}  BSY:{hasBsy ? 1 : 0}
            </text>

            <rect
              x="238" y="310" width="198" height="28" rx="6"
              fill={hasOvr || hasModf ? '#ffe4e6' : '#EBE5DC'}
              stroke={hasOvr || hasModf ? '#e11d48' : '#d2c8b8'}
            />
            <text x="337" y="329" textAnchor="middle" fill={hasOvr || hasModf ? '#9f1239' : '#57534e'} fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              OVR:{hasOvr ? 1 : 0} · MODF:{hasModf ? 1 : 0}
            </text>
          </g>

          {/* Floating callout above spi_regs */}
          {callout && (
            <g filter="url(#spiTokenShadow)">
              <rect x="218" y="104" width="238" height="30" rx="15" fill={callout.bg} stroke={callout.stroke} strokeWidth="2" />
              <text x="337" y="124" textAnchor="middle" fill={callout.color} fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">
                {callout.text}
              </text>
            </g>
          )}

          {/* 3. spi_clkgen */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('spi_clkgen'), transition: 'opacity 200ms ease' }}
            filter={activeBlockSet.has('spi_clkgen') ? 'url(#spiWarmGlow)' : undefined}
            onClick={() => handleSelectBlock('spi_clkgen')}
          >
            <rect
              x="516" y="56" width="268" height="76" rx="11" fill="#F3EFE8"
              stroke={blockBorder('spi_clkgen', '#7c3aed')} strokeWidth={blockStrokeWidth('spi_clkgen')}
            />
            <text x="650" y="81" textAnchor="middle" fill="#4c1d95" fontSize="15.5" fontFamily="JetBrains Mono" fontWeight="700">spi_clkgen</text>
            <text x="650" y="99" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">
              PCLK/{prescalerDiv(snapshot.clkGen.br)} · CPOL={snapshot.clkGen.cpol} CPHA={snapshot.clkGen.cpha}
            </text>
            <rect x="538" y="106" width="224" height="19" rx="5" fill="#EBE5DC" stroke="#d2c8b8" />
            <text x="650" y="120" textAnchor="middle" fill={snapshot.clkGen.enabled ? '#5b21b6' : '#57534e'} fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              sck_o={snapshot.pins.sck} · {snapshot.clkGen.enabled ? 'RUNNING' : `IDLE (${snapshot.clkGen.cpol})`}
            </text>
          </g>

          {/* 4. spi_shift */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('spi_shift'), transition: 'opacity 200ms ease' }}
            filter={activeBlockSet.has('spi_shift') ? 'url(#spiWarmGlow)' : undefined}
            onClick={() => handleSelectBlock('spi_shift')}
          >
            <rect
              x="516" y="184" width="298" height="218" rx="12" fill="#F3EFE8"
              stroke={blockBorder('spi_shift', '#ea580c')} strokeWidth={blockStrokeWidth('spi_shift')}
            />
            <text x="534" y="211" fill="#1c1917" fontSize="16" fontFamily="JetBrains Mono" fontWeight="700">spi_shift</text>
            <rect
              x="708" y="194" width="90" height="24" rx="6"
              fill={hasModf ? '#e11d48' : snapshot.shift.state === 'ST_IDLE' ? '#e5dfd4' : '#ea580c'}
            />
            <text x="753" y="211" textAnchor="middle" fill={snapshot.shift.state === 'ST_IDLE' && !hasModf ? '#44403c' : '#ffffff'} fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              {hasModf ? 'MODF!' : STATE_SHORT[snapshot.shift.state]}
            </text>

            {/* TX Shift cells */}
            <text x="534" y="232" fill="#9a3412" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              tx_shift_q = {toHexData(txShiftWord, dataBits)} {dataBits === 16 ? '(hi 8)' : ''}
            </text>
            {txCells.map((cell, i) => {
              const cx = 534 + i * 33;
              return (
                <g key={`tx-${cell.bitPos}`}>
                  <rect x={cx} y="239" width="29" height="40" rx="5.5" fill={cell.val ? '#fdebd6' : '#EBE5DC'} stroke={cell.val ? '#ea580c' : '#c9bfae'} strokeWidth="1.4" />
                  <text x={cx + 14.5} y="252" textAnchor="middle" fill="#57534e" fontSize="9" fontFamily="JetBrains Mono">b{cell.bitPos}</text>
                  <text x={cx + 14.5} y="271" textAnchor="middle" fill={cell.val ? '#c2410c' : '#44403c'} fontSize="15" fontFamily="JetBrains Mono" fontWeight="700">{cell.val}</text>
                </g>
              );
            })}

            {/* RX Shift cells */}
            <text x="534" y="302" fill="#065f46" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              rx_shift_q = {toHexData(rxShiftWord, dataBits)} ({snapshot.shift.sampledCount}/{dataBits})
            </text>
            {rxCells.map((cell, i) => {
              const cx = 534 + i * 33;
              return (
                <g key={`rx-${cell.bitPos}`}>
                  <rect x={cx} y="309" width="29" height="40" rx="5.5" fill={snapshot.shift.sampledCount > 0 ? '#d1fae5' : '#EBE5DC'} stroke={snapshot.shift.sampledCount > 0 ? '#059669' : '#c9bfae'} strokeWidth="1.4" />
                  <text x={cx + 14.5} y="322" textAnchor="middle" fill="#57534e" fontSize="9" fontFamily="JetBrains Mono">b{cell.bitPos}</text>
                  <text x={cx + 14.5} y="341" textAnchor="middle" fill={snapshot.shift.sampledCount > 0 ? '#064e3b' : '#44403c'} fontSize="15" fontFamily="JetBrains Mono" fontWeight="700">{cell.val}</text>
                </g>
              );
            })}

            <rect x="534" y="361" width="262" height="28" rx="6" fill="#EBE5DC" stroke="#d2c8b8" />
            <text x="665" y="380" textAnchor="middle" fill="#1c1917" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              {snapshot.shift.activeBitLabel} · F{snapshot.shift.frameIndex} · {dataBits}-bit
            </text>
          </g>

          {/* 5. spi_slave_model */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('spi_slave_model'), transition: 'opacity 200ms ease' }}
            filter={activeBlockSet.has('spi_slave_model') ? 'url(#spiWarmGlow)' : undefined}
            onClick={() => handleSelectBlock('spi_slave_model')}
          >
            <rect
              x="928" y="140" width="174" height="258" rx="12" fill="#F3EFE8"
              stroke={blockBorder('spi_slave_model', '#059669')} strokeWidth={blockStrokeWidth('spi_slave_model')}
            />
            <text x="1015" y="170" textAnchor="middle" fill="#065f46" fontSize="14.5" fontFamily="JetBrains Mono" fontWeight="700">SPI Slave</text>
            <text x="1015" y="188" textAnchor="middle" fill="#57534e" fontSize="10.5" fontFamily="JetBrains Mono">spi_slave_model</text>

            <rect x="944" y="206" width="142" height="58" rx="8" fill="#d1fae5" stroke="#34d399" />
            <text x="1015" y="226" textAnchor="middle" fill="#065f46" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">Slave TX → MISO</text>
            <text x="1015" y="250" textAnchor="middle" fill="#1c1917" fontSize="15.5" fontFamily="JetBrains Mono" fontWeight="700">
              {toHexData(snapshot.slave.txShift, dataBits)}
            </text>

            <rect x="944" y="280" width="142" height="58" rx="8" fill="#fdebd6" stroke="#fb923c" />
            <text x="1015" y="300" textAnchor="middle" fill="#9a3412" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">Slave RX ← MOSI</text>
            <text x="1015" y="324" textAnchor="middle" fill="#1c1917" fontSize="15.5" fontFamily="JetBrains Mono" fontWeight="700">
              {toHexData(snapshot.slave.rxShift, dataBits)}
            </text>

            <rect x="944" y="352" width="142" height="28" rx="6" fill="#EBE5DC" stroke="#d2c8b8" />
            <text x="1015" y="371" textAnchor="middle" fill={snapshot.pins.nssN === 0 ? '#065f46' : '#57534e'} fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.pins.nssN === 0 ? 'SELECTED (CS=0)' : 'DESELECTED'}
            </text>
          </g>

          {/* ====== MOVING TOKENS ====== */}
          {isActive('apb_bus') && (
            <g transform={`translate(${apbWrPos.x}, ${apbWrPos.y})`} filter="url(#spiTokenShadow)">
              <rect x="-26" y="-11" width="52" height="22" rx="11" fill="#2563eb" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.5" textAnchor="middle" fill="#fff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                {toHexData(snapshot.apb.pwdata, dataBits)}
              </text>
            </g>
          )}
          {isActive('apb_prdata') && (
            <g transform={`translate(${apbRdPos.x}, ${apbRdPos.y})`} filter="url(#spiTokenShadow)">
              <rect x="-26" y="-11" width="52" height="22" rx="11" fill="#d97706" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.5" textAnchor="middle" fill="#fff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                {toHexData(snapshot.apb.prdata, dataBits)}
              </text>
            </g>
          )}
          {isActive('regs_to_shift_tx') && (
            <g transform={`translate(${txPos.x}, ${txPos.y})`} filter="url(#spiTokenShadow)">
              <rect x="-26" y="-11" width="52" height="22" rx="11" fill="#ea580c" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.5" textAnchor="middle" fill="#fff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                {toHexData(snapshot.regs.TX_BUF, dataBits)}
              </text>
            </g>
          )}
          {isActive('shift_to_regs_rx') && (
            <g transform={`translate(${rxPos.x}, ${rxPos.y})`} filter="url(#spiTokenShadow)">
              <rect x="-26" y="-11" width="52" height="22" rx="11" fill="#059669" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.5" textAnchor="middle" fill="#fff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                {toHexData(snapshot.shift.rxShift, dataBits)}
              </text>
            </g>
          )}
          {isActive('mosi_line') && (
            <g transform={`translate(${mosiPos.x}, ${mosiPos.y})`} filter="url(#spiTokenShadow)">
              <circle r="11" fill="#ea580c" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="4" textAnchor="middle" fill="#fff" fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">{snapshot.pins.mosi}</text>
            </g>
          )}
          {isActive('miso_line') && (
            <g transform={`translate(${misoPos.x}, ${misoPos.y})`} filter="url(#spiTokenShadow)">
              <circle r="11" fill="#059669" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="4" textAnchor="middle" fill="#fff" fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">{snapshot.pins.miso}</text>
            </g>
          )}
          {isActive('sck_line') && snapshot.clkGen.isSamplingEdge && (
            <g transform={`translate(${sckPos.x}, ${sckPos.y})`} filter="url(#spiTokenShadow)">
              <rect x="-18" y="-10" width="36" height="20" rx="10" fill="#7c3aed" stroke="#f3efe8" strokeWidth="1.6" />
              <text x="0" y="3.5" textAnchor="middle" fill="#fff" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
                {snapshot.pins.sampleArrow === 'rise' ? '↑S' : '↓S'}
              </text>
            </g>
          )}
          {isActive('nss_line') && hasModf && (
            <g transform={`translate(${nssPos.x}, ${nssPos.y})`} filter="url(#spiTokenShadow)">
              <rect x="-24" y="-10" width="48" height="20" rx="10" fill="#e11d48" stroke="#f3efe8" strokeWidth="1.6" />
              <text x="0" y="3.5" textAnchor="middle" fill="#fff" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="700">MODF</text>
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
            <span className="font-mono text-[13px] font-bold text-stone-900 shrink-0">{blockDef.title}</span>
            <span className="text-xs text-stone-700 truncate">{tr(blockDef.subtitle, locale)}</span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setPortsExpanded((e) => !e)}
              className="inline-flex items-center gap-1 rounded-md border border-[#C9BFAE] bg-[#F3EFE8] px-2.5 py-1 text-xs font-semibold text-stone-800 hover:border-orange-400 hover:text-orange-800 transition"
            >
              {portsExpanded
                ? locale === 'vi' ? 'Thu gọn cổng' : 'Hide ports'
                : locale === 'vi' ? `Cổng I/O (${blockDef.ports.length})` : `I/O Ports (${blockDef.ports.length})`}
              {portsExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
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
            <p className="text-xs text-stone-700 leading-relaxed">{tr(blockDef.summary, locale)}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
              {blockDef.ports.map((port) => (
                <div key={port.name} className="rounded-md border border-[#D2C8B8] bg-[#F3EFE8] px-2.5 py-2 text-xs">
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
