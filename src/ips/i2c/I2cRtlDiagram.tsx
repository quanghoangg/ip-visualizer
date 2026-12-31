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
import { I2C_BLOCKS, type I2cBlockId, type I2cHdlModuleId } from './ports';
import {
  I2C_SR1_AF,
  I2C_SR1_ARLO,
  I2C_SR1_ADDR,
  I2C_SR1_BTF,
  I2C_SR1_RXNE,
  I2C_SR1_SB,
  I2C_SR1_TXE,
  I2C_SR2_BUSY,
  I2C_SR2_MSL,
  I2C_SR2_TRA,
  toHex16,
  toHex7,
  toHex8,
} from './registers';
import type { I2cDirection, I2cSnapshot, I2cWireId } from './simulator';

interface I2cRtlDiagramProps {
  snapshot: I2cSnapshot;
  direction: I2cDirection;
  locale: Locale;
  onJumpToHdl: (moduleId: I2cHdlModuleId) => void;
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

function buildRegCallout(snapshot: I2cSnapshot): CalloutInfo | null {
  const { regs, prevRegs, apb } = snapshot;

  if (regs.SR1 !== prevRegs.SR1) {
    if ((regs.SR1 & I2C_SR1_ARLO) && !(prevRegs.SR1 & I2C_SR1_ARLO)) {
      return { text: 'SR1.ARLO=1 · MSL=0!', bg: '#ffe4e6', stroke: '#e11d48', color: '#9f1239' };
    }
    if ((regs.SR1 & I2C_SR1_AF) && !(prevRegs.SR1 & I2C_SR1_AF)) {
      return { text: 'SR1.AF=1 (NACK!)', bg: '#ffe4e6', stroke: '#e11d48', color: '#9f1239' };
    }
    if ((regs.SR1 & I2C_SR1_SB) && !(prevRegs.SR1 & I2C_SR1_SB)) {
      return { text: 'SR1.SB=1 · BUSY=1', bg: '#fdebd6', stroke: '#ea580c', color: '#9a3412' };
    }
    if ((regs.SR1 & I2C_SR1_ADDR) && !(prevRegs.SR1 & I2C_SR1_ADDR)) {
      return { text: 'SR1.ADDR: 0→1', bg: '#d1fae5', stroke: '#059669', color: '#064e3b' };
    }
    if ((regs.SR1 & I2C_SR1_RXNE) && !(prevRegs.SR1 & I2C_SR1_RXNE)) {
      return { text: `RXNE=1 · DR=${toHex8(regs.DR)}`, bg: '#d1fae5', stroke: '#059669', color: '#064e3b' };
    }
    if ((regs.SR1 & I2C_SR1_BTF) && !(prevRegs.SR1 & I2C_SR1_BTF)) {
      return { text: 'SR1.BTF: 0→1', bg: '#d1fae5', stroke: '#059669', color: '#064e3b' };
    }
    if (!(regs.SR1 & I2C_SR1_ADDR) && (prevRegs.SR1 & I2C_SR1_ADDR)) {
      return { text: 'EV6: SR1.ADDR=0', bg: '#fef3c7', stroke: '#d97706', color: '#78350f' };
    }
  }
  if (regs.SR2 !== prevRegs.SR2 && !(regs.SR2 & I2C_SR2_BUSY) && (prevRegs.SR2 & I2C_SR2_BUSY)) {
    return { text: 'STOP: SR2.BUSY=0', bg: '#d1fae5', stroke: '#059669', color: '#064e3b' };
  }
  if (regs.CCR !== prevRegs.CCR) {
    return { text: `CCR ← ${toHex16(regs.CCR)}`, bg: '#dbeafe', stroke: '#2563eb', color: '#1e3a8a' };
  }
  if (regs.CR2 !== prevRegs.CR2) {
    return { text: `CR2 ← ${toHex16(regs.CR2)}`, bg: '#dbeafe', stroke: '#2563eb', color: '#1e3a8a' };
  }
  if (regs.CR1 !== prevRegs.CR1) {
    return { text: `CR1 ← ${toHex16(regs.CR1)}`, bg: '#dbeafe', stroke: '#2563eb', color: '#1e3a8a' };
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

const APB_WR_PTS: Array<[number, number]> = [
  [162, 212],
  [224, 212],
];
const APB_RD_PTS: Array<[number, number]> = [
  [224, 260],
  [162, 260],
];
const REGS_FSM_PTS: Array<[number, number]> = [
  [456, 232],
  [548, 232],
];
const FSM_REGS_PTS: Array<[number, number]> = [
  [548, 286],
  [456, 286],
];
const SCL_BUS_PTS: Array<[number, number]> = [
  [828, 212],
  [934, 212],
];
const SDA_BUS_PTS: Array<[number, number]> = [
  [828, 304],
  [934, 304],
];

const FSM_BADGE_COLOR: Record<string, string> = {
  IDLE: '#e5dfd4',
  START: '#ea580c',
  ADDR: '#ea580c',
  ACK: '#059669',
  STRETCH: '#7c3aed',
  DATA: '#d97706',
  STOP: '#ea580c',
  ARLO: '#e11d48',
};

export function I2cRtlDiagram({
  snapshot,
  direction,
  locale,
  onJumpToHdl,
}: I2cRtlDiagramProps) {
  const [selectedBlock, setSelectedBlock] = useState<I2cBlockId>('i2c_master_fsm');
  const [portsExpanded, setPortsExpanded] = useState(false);
  const [spotlight, setSpotlight] = useState(true);

  const isActive = (w: I2cWireId) => snapshot.activeWires.includes(w);
  const blockDef = I2C_BLOCKS[selectedBlock];

  const activeBlocks = new Set<I2cBlockId>();
  if (snapshot.apb.active || snapshot.irq === 1) activeBlocks.add('cpu_apb');
  if (
    snapshot.apb.active ||
    snapshot.registerAccess !== 'none' ||
    isActive('regs_to_scl') ||
    isActive('regs_to_fsm') ||
    isActive('fsm_to_regs') ||
    snapshot.irq === 1
  ) {
    activeBlocks.add('i2c_regs');
  }
  if (isActive('regs_to_scl') || isActive('scl_tick') || isActive('stretch_fb')) {
    activeBlocks.add('i2c_scl_gen');
  }
  if (
    snapshot.master.state !== 'IDLE' ||
    isActive('regs_to_fsm') ||
    isActive('fsm_to_regs') ||
    isActive('scl_line') ||
    isActive('sda_line')
  ) {
    activeBlocks.add('i2c_master_fsm');
  }
  if (
    snapshot.slave.matched ||
    snapshot.slave.sclOe === 1 ||
    snapshot.slave.sdaOe === 1 ||
    isActive('sda_line') ||
    isActive('stretch_fb')
  ) {
    activeBlocks.add('i2c_slave_model');
  }

  const showAllClearly = snapshot.phaseId === 'done';
  const blockOpacity = (id: I2cBlockId) =>
    !spotlight || showAllClearly ? 1 : activeBlocks.has(id) ? 1 : 0.28;
  const wireOpacity = (active: boolean) =>
    !spotlight || showAllClearly ? 1 : active ? 1 : 0.26;
  const blockBorder = (id: I2cBlockId, activeColor: string) =>
    activeBlocks.has(id) ? activeColor : selectedBlock === id ? '#ea580c' : '#c9bfae';
  const blockStrokeWidth = (id: I2cBlockId) =>
    activeBlocks.has(id) || selectedBlock === id ? 2.8 : 1.6;
  const wireClass = (active: boolean) => (active ? 'wire-flow' : '');

  const handleSelectBlock = (id: I2cBlockId) => {
    setSelectedBlock(id);
    setPortsExpanded(true);
  };

  const shiftBits = Array.from({ length: 8 }, (_, i) => (snapshot.master.shiftReg >> (7 - i)) & 1);
  const hasErr = (snapshot.regs.SR1 & (I2C_SR1_AF | I2C_SR1_ARLO)) !== 0;
  const isBusy = (snapshot.regs.SR2 & I2C_SR2_BUSY) !== 0;
  const isMsl = (snapshot.regs.SR2 & I2C_SR2_MSL) !== 0;
  const isTra = (snapshot.regs.SR2 & I2C_SR2_TRA) !== 0;

  const apbWrPos = pointOnPolyline(APB_WR_PTS, snapshot.apb.penable ? 0.68 : 0.28);
  const apbRdPos = pointOnPolyline(APB_RD_PTS, snapshot.apb.penable ? 0.68 : 0.28);
  const regsFsmPos = pointOnPolyline(REGS_FSM_PTS, 0.52);
  const fsmRegsPos = pointOnPolyline(FSM_REGS_PTS, 0.52);
  const sdaPhaseT = direction === 'read' && snapshot.master.inData ? 0.85 - (snapshot.tick % 4) * 0.22 : 0.15 + (snapshot.tick % 4) * 0.22;
  const sdaTokenPos = pointOnPolyline(SDA_BUS_PTS, Math.max(0.08, Math.min(0.92, sdaPhaseT)));
  const sclTokenPos = pointOnPolyline(SCL_BUS_PTS, snapshot.bus.isStretch ? 0.72 : 0.5);

  const callout = buildRegCallout(snapshot);

  return (
    <div className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2.5 bg-[#EBE5DC]">
        <div className="flex items-center gap-2">
          <CircuitBoard className="h-4.5 w-4.5 text-orange-700" />
          <h2 className="text-sm font-bold text-stone-900">
            {locale === 'vi'
              ? 'Sơ Đồ Kiến Trúc RTL Open-Drain (i2c_top.sv)'
              : 'Open-Drain RTL Block Diagram (i2c_top.sv)'}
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
          viewBox="0 0 1120 490"
          className="w-full h-auto select-none"
          role="img"
          aria-label="I2C Open-Drain RTL Block Diagram"
        >
          <defs>
            <filter id="i2cWarmGlow" x="-15%" y="-15%" width="130%" height="130%">
              <feDropShadow dx="0" dy="2" stdDeviation="4" floodColor="#ea580c" floodOpacity="0.24" />
            </filter>
            <filter id="i2cTokenShadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#1c1917" floodOpacity="0.22" />
            </filter>
            <marker id="i2cArrOrange" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#ea580c" />
            </marker>
            <marker id="i2cArrBlue" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#2563eb" />
            </marker>
            <marker id="i2cArrEmerald" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#059669" />
            </marker>
            <marker id="i2cArrAmber" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#d97706" />
            </marker>
            <marker id="i2cArrViolet" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#7c3aed" />
            </marker>
            <marker id="i2cArrRose" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#e11d48" />
            </marker>
            <marker id="i2cArrMuted" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto">
              <path d="M0,0 L0,6 L5,3 z" fill="#9a8e7d" />
            </marker>
          </defs>

          {/* Outer boundary: i2c_top */}
          <rect
            x="194"
            y="18"
            width="664"
            height="454"
            rx="16"
            fill="#E5DFD4"
            stroke="#c9bfae"
            strokeWidth="1.6"
            strokeDasharray="8 6"
          />
          <text
            x="212"
            y="43"
            fill="#57534e"
            fontSize="13.5"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="700"
          >
            module i2c_top (APB, scl_bus, sda_bus, irq_o)
          </text>

          {/* ====== OPEN-DRAIN PULL-UP RESISTORS (VDD = 3.3V) ====== */}
          <g>
            {/* VDD rail */}
            <line x1="864" y1="68" x2="922" y2="68" stroke="#b45309" strokeWidth="3" strokeLinecap="round" />
            <text x="893" y="57" textAnchor="middle" fill="#92400e" fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              VDD (3.3V)
            </text>

            {/* R_p for SCL (x=876) */}
            <path
              d="M 876 68 L 876 92 L 869 98 L 883 108 L 869 118 L 883 128 L 869 138 L 876 144 L 876 212"
              fill="none"
              stroke={snapshot.bus.scl ? '#059669' : '#78716c'}
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <circle cx="876" cy="212" r="4" fill={snapshot.bus.scl ? '#059669' : '#57534e'} />
            <text x="862" y="122" textAnchor="end" fill="#57534e" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
              Rp
            </text>

            {/* R_p for SDA (x=908) */}
            <path
              d="M 908 68 L 908 92 L 901 98 L 915 108 L 901 118 L 915 128 L 901 138 L 908 144 L 908 304"
              fill="none"
              stroke={snapshot.bus.sda ? '#059669' : '#78716c'}
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <circle cx="908" cy="304" r="4" fill={snapshot.bus.sda ? '#059669' : '#57534e'} />
            <text x="920" y="122" textAnchor="start" fill="#57534e" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
              Rp
            </text>
            <text x="893" y="164" textAnchor="middle" fill="#78716c" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="700">
              4.7kΩ
            </text>
          </g>

          {/* ====== WIRES ====== */}
          {/* APB write */}
          <g style={{ opacity: wireOpacity(isActive('apb_bus')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 162 212 L 224 212"
              stroke={isActive('apb_bus') ? '#2563eb' : '#9a8e7d'}
              strokeWidth={isActive('apb_bus') ? 3.8 : 2}
              className={wireClass(isActive('apb_bus'))}
              markerEnd={isActive('apb_bus') ? 'url(#i2cArrBlue)' : 'url(#i2cArrMuted)'}
            />
            <text x="193" y="201" textAnchor="middle" fill="#1e3a8a" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              pwdata
            </text>
          </g>

          {/* APB read */}
          <g style={{ opacity: wireOpacity(isActive('apb_prdata')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 224 260 L 162 260"
              stroke={isActive('apb_prdata') ? '#d97706' : '#9a8e7d'}
              strokeWidth={isActive('apb_prdata') ? 3.8 : 2}
              className={wireClass(isActive('apb_prdata'))}
              markerEnd={isActive('apb_prdata') ? 'url(#i2cArrAmber)' : 'url(#i2cArrMuted)'}
            />
            <text x="193" y="279" textAnchor="middle" fill="#92400e" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              prdata
            </text>
          </g>

          {/* IRQ line */}
          <g style={{ opacity: wireOpacity(isActive('irq_line')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 340 370 L 340 424 L 90 424 L 90 322"
              fill="none"
              stroke={isActive('irq_line') ? '#d97706' : '#9a8e7d'}
              strokeWidth={isActive('irq_line') ? 3.5 : 1.8}
              className={wireClass(isActive('irq_line'))}
              markerEnd={isActive('irq_line') ? 'url(#i2cArrAmber)' : 'url(#i2cArrMuted)'}
            />
            <rect
              x="126"
              y="410"
              width="98"
              height="26"
              rx="7"
              fill={isActive('irq_line') ? '#fef3c7' : '#F3EFE8'}
              stroke={isActive('irq_line') ? '#d97706' : '#c9bfae'}
              strokeWidth="1.6"
            />
            <text
              x="175"
              y="428"
              textAnchor="middle"
              fill={isActive('irq_line') ? '#78350f' : '#57534e'}
              fontSize="12"
              fontWeight="700"
              fontFamily="JetBrains Mono"
            >
              irq_o = {snapshot.irq}
            </text>
          </g>

          {/* regs -> i2c_scl_gen */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_scl')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 380 144 L 380 96 L 548 96"
              fill="none"
              stroke={isActive('regs_to_scl') ? '#2563eb' : '#9a8e7d'}
              strokeWidth={isActive('regs_to_scl') ? 3.2 : 1.8}
              className={wireClass(isActive('regs_to_scl'))}
              markerEnd={isActive('regs_to_scl') ? 'url(#i2cArrBlue)' : 'url(#i2cArrMuted)'}
            />
            <text x="462" y="86" textAnchor="middle" fill="#1e3a8a" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              CCR={toHex16(snapshot.regs.CCR)}
            </text>
          </g>

          {/* i2c_scl_gen -> i2c_master_fsm */}
          <g style={{ opacity: wireOpacity(isActive('scl_tick')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 688 134 L 688 174"
              stroke={isActive('scl_tick') ? '#7c3aed' : '#9a8e7d'}
              strokeWidth={isActive('scl_tick') ? 3.2 : 1.8}
              className={wireClass(isActive('scl_tick'))}
              markerEnd={isActive('scl_tick') ? 'url(#i2cArrViolet)' : 'url(#i2cArrMuted)'}
            />
            <text x="734" y="159" textAnchor="middle" fill="#5b21b6" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              scl_tick
            </text>
          </g>

          {/* regs -> fsm */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_fsm')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 456 232 L 548 232"
              stroke={isActive('regs_to_fsm') ? '#ea580c' : '#9a8e7d'}
              strokeWidth={isActive('regs_to_fsm') ? 3.4 : 1.8}
              className={wireClass(isActive('regs_to_fsm'))}
              markerEnd={isActive('regs_to_fsm') ? 'url(#i2cArrOrange)' : 'url(#i2cArrMuted)'}
            />
            <text x="502" y="211" textAnchor="middle" fill="#9a3412" fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono">
              DR={toHex8(snapshot.regs.DR)}
            </text>
          </g>

          {/* fsm -> regs */}
          <g style={{ opacity: wireOpacity(isActive('fsm_to_regs')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 548 286 L 456 286"
              stroke={isActive('fsm_to_regs') ? (hasErr ? '#e11d48' : '#059669') : '#9a8e7d'}
              strokeWidth={isActive('fsm_to_regs') ? 3.2 : 1.8}
              className={wireClass(isActive('fsm_to_regs'))}
              markerEnd={
                isActive('fsm_to_regs')
                  ? hasErr
                    ? 'url(#i2cArrRose)'
                    : 'url(#i2cArrEmerald)'
                  : 'url(#i2cArrMuted)'
              }
            />
            <text x="502" y="305" textAnchor="middle" fill={hasErr ? '#9f1239' : '#065f46'} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono">
              evt / err
            </text>
          </g>

          {/* SCL Open-Drain Bus */}
          <g style={{ opacity: wireOpacity(isActive('scl_line')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 828 212 L 934 212"
              stroke={snapshot.bus.isStretch ? '#7c3aed' : snapshot.bus.scl ? '#059669' : '#57534e'}
              strokeWidth={isActive('scl_line') ? 4.4 : 2.8}
              markerEnd={snapshot.bus.isStretch ? 'url(#i2cArrViolet)' : undefined}
            />
            <text
              x="882"
              y="200"
              textAnchor="middle"
              fill={snapshot.bus.isStretch ? '#6d28d9' : '#1c1917'}
              fontSize="12"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              SCL={snapshot.bus.scl}
            </text>
          </g>

          {/* Stretch feedback line from SCL bus back to i2c_scl_gen */}
          <g style={{ opacity: wireOpacity(isActive('stretch_fb')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 876 212 L 876 392 L 620 392 L 620 356"
              fill="none"
              stroke={snapshot.bus.isStretch ? '#7c3aed' : '#b8ad9c'}
              strokeWidth={snapshot.bus.isStretch ? 3.2 : 1.4}
              strokeDasharray="5 4"
              className={wireClass(snapshot.bus.isStretch)}
            />
            <text
              x="748"
              y="412"
              textAnchor="middle"
              fill={snapshot.bus.isStretch ? '#6d28d9' : '#78716c'}
              fontSize="10.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {snapshot.bus.isStretch ? 'STRETCH DETECTED (HOLD SCL=0)' : 'scl_bus feedback'}
            </text>
          </g>

          {/* SDA Open-Drain Bus */}
          <g style={{ opacity: wireOpacity(isActive('sda_line')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 828 304 L 934 304"
              stroke={
                snapshot.bus.isArloHit || snapshot.bus.isNackSample
                  ? '#e11d48'
                  : snapshot.bus.sda
                    ? '#ea580c'
                    : '#1c1917'
              }
              strokeWidth={isActive('sda_line') ? 4.4 : 2.8}
            />
            <text
              x="882"
              y="326"
              textAnchor="middle"
              fill={snapshot.bus.isArloHit ? '#9f1239' : '#9a3412'}
              fontSize="12"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              SDA={snapshot.bus.sda}
            </text>
          </g>

          {/* Other Master pull-down indicator during ARLO */}
          {snapshot.bus.otherMasterSdaOe === 1 && (
            <g filter="url(#i2cTokenShadow)">
              <path d="M 896 304 L 896 356" stroke="#e11d48" strokeWidth="3.2" />
              <rect x="836" y="356" width="120" height="30" rx="7" fill="#ffe4e6" stroke="#e11d48" strokeWidth="2" />
              <text x="896" y="375" textAnchor="middle" fill="#9f1239" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                MST2 pulls LOW!
              </text>
            </g>
          )}

          {/* ====== BLOCKS ====== */}
          {/* 1. CPU / APB Master */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('cpu_apb'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('cpu_apb') ? 'url(#i2cWarmGlow)' : undefined}
            onClick={() => handleSelectBlock('cpu_apb')}
          >
            <rect
              x="18"
              y="158"
              width="144"
              height="164"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('cpu_apb', '#2563eb')}
              strokeWidth={blockStrokeWidth('cpu_apb')}
            />
            <text x="90" y="188" textAnchor="middle" fill="#1c1917" fontSize="15.5" fontWeight="700">
              CPU / NVIC
            </text>
            <text x="90" y="208" textAnchor="middle" fill="#57534e" fontSize="11.5" fontFamily="JetBrains Mono">
              APB Master
            </text>
            <rect x="30" y="220" width="120" height="44" rx="7" fill="#EBE5DC" stroke="#d2c8b8" />
            <text
              x="90"
              y="239"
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
            <text x="90" y="256" textAnchor="middle" fill="#1c1917" fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.apb.active
                ? snapshot.apb.pwrite
                  ? toHex8(snapshot.apb.pwdata)
                  : toHex8(snapshot.apb.prdata)
                : '—'}
            </text>
            <rect
              x="30"
              y="274"
              width="120"
              height="34"
              rx="7"
              fill={snapshot.irq ? '#fef3c7' : '#EBE5DC'}
              stroke={snapshot.irq ? '#d97706' : '#d2c8b8'}
            />
            <text
              x="90"
              y="296"
              textAnchor="middle"
              fill={snapshot.irq ? '#78350f' : '#57534e'}
              fontSize="11.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              IRQ: {snapshot.irq ? 'PENDING' : 'LOW'}
            </text>
          </g>

          {/* 2. i2c_regs */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('i2c_regs'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('i2c_regs') ? 'url(#i2cWarmGlow)' : undefined}
            onClick={() => handleSelectBlock('i2c_regs')}
          >
            <rect
              x="224"
              y="144"
              width="232"
              height="226"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('i2c_regs', '#ea580c')}
              strokeWidth={blockStrokeWidth('i2c_regs')}
            />
            <text x="340" y="172" textAnchor="middle" fill="#1c1917" fontSize="16" fontFamily="JetBrains Mono" fontWeight="700">
              i2c_regs
            </text>
            <text x="340" y="190" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">
              CR1/CR2/OAR1/DR/SR1/SR2/CCR
            </text>

            <rect x="240" y="202" width="200" height="44" rx="7" fill="#fdebd6" stroke="#fb923c" />
            <text x="340" y="220" textAnchor="middle" fill="#9a3412" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              DR (0x10) · Shift Buffer
            </text>
            <text x="340" y="239" textAnchor="middle" fill="#1c1917" fontSize="14.5" fontFamily="JetBrains Mono" fontWeight="700">
              {toHex8(snapshot.regs.DR)}
            </text>

            <rect x="240" y="256" width="200" height="52" rx="7" fill="#EBE5DC" stroke="#d2c8b8" />
            <text x="340" y="274" textAnchor="middle" fill="#1c1917" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              SR1={toHex16(snapshot.regs.SR1)}
            </text>
            <text x="340" y="290" textAnchor="middle" fill="#44403c" fontSize="10" fontWeight="600" fontFamily="JetBrains Mono">
              SB:{snapshot.regs.SR1 & I2C_SR1_SB ? 1 : 0} ADR:{snapshot.regs.SR1 & I2C_SR1_ADDR ? 1 : 0} TXE:{snapshot.regs.SR1 & I2C_SR1_TXE ? 1 : 0} RXN:{snapshot.regs.SR1 & I2C_SR1_RXNE ? 1 : 0}
            </text>
            <text x="340" y="303" textAnchor="middle" fill="#44403c" fontSize="10" fontWeight="600" fontFamily="JetBrains Mono">
              BTF:{snapshot.regs.SR1 & I2C_SR1_BTF ? 1 : 0} AF:{snapshot.regs.SR1 & I2C_SR1_AF ? 1 : 0} ARLO:{snapshot.regs.SR1 & I2C_SR1_ARLO ? 1 : 0}
            </text>

            <rect
              x="240"
              y="316"
              width="200"
              height="38"
              rx="6"
              fill={hasErr ? '#ffe4e6' : isBusy ? '#d1fae5' : '#EBE5DC'}
              stroke={hasErr ? '#e11d48' : isBusy ? '#059669' : '#d2c8b8'}
            />
            <text
              x="340"
              y="339"
              textAnchor="middle"
              fill={hasErr ? '#9f1239' : isBusy ? '#065f46' : '#57534e'}
              fontSize="11.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              MSL:{isMsl ? 1 : 0} · BUSY:{isBusy ? 1 : 0} · TRA:{isTra ? 1 : 0}
            </text>
          </g>

          {/* Floating callout above i2c_regs */}
          {callout && (
            <g filter="url(#i2cTokenShadow)">
              <rect x="222" y="102" width="236" height="30" rx="15" fill={callout.bg} stroke={callout.stroke} strokeWidth="2" />
              <text x="340" y="122" textAnchor="middle" fill={callout.color} fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">
                {callout.text}
              </text>
            </g>
          )}

          {/* 3. i2c_scl_gen */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('i2c_scl_gen'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('i2c_scl_gen') ? 'url(#i2cWarmGlow)' : undefined}
            onClick={() => handleSelectBlock('i2c_scl_gen')}
          >
            <rect
              x="548"
              y="56"
              width="280"
              height="78"
              rx="11"
              fill="#F3EFE8"
              stroke={blockBorder('i2c_scl_gen', '#7c3aed')}
              strokeWidth={blockStrokeWidth('i2c_scl_gen')}
            />
            <text x="688" y="81" textAnchor="middle" fill="#4c1d95" fontSize="15.5" fontFamily="JetBrains Mono" fontWeight="700">
              i2c_scl_gen
            </text>
            <text x="688" y="99" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">
              {snapshot.sclGen.speedMode === 'fm' ? 'Fast Mode (400 kHz)' : 'Standard Mode (100 kHz)'} · div={snapshot.sclGen.ccr}
            </text>
            <rect
              x="566"
              y="106"
              width="244"
              height="20"
              rx="5"
              fill={snapshot.sclGen.stretchDetected ? '#ede9fe' : '#EBE5DC'}
              stroke={snapshot.sclGen.stretchDetected ? '#7c3aed' : '#d2c8b8'}
            />
            <text
              x="688"
              y="120"
              textAnchor="middle"
              fill={snapshot.sclGen.stretchDetected ? '#5b21b6' : '#44403c'}
              fontSize="11"
              fontWeight="700"
              fontFamily="JetBrains Mono"
            >
              {snapshot.sclGen.stretchDetected
                ? 'FROZEN (SLAVE STRETCHING)'
                : snapshot.sclGen.enabled
                  ? `CCR=${toHex16(snapshot.regs.CCR)} · ACTIVE`
                  : 'OFF (PE=0)'}
            </text>
          </g>

          {/* 4. i2c_master_fsm */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('i2c_master_fsm'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('i2c_master_fsm') ? 'url(#i2cWarmGlow)' : undefined}
            onClick={() => handleSelectBlock('i2c_master_fsm')}
          >
            <rect
              x="548"
              y="174"
              width="280"
              height="182"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('i2c_master_fsm', '#ea580c')}
              strokeWidth={blockStrokeWidth('i2c_master_fsm')}
            />
            <text x="566" y="202" fill="#1c1917" fontSize="15" fontFamily="JetBrains Mono" fontWeight="700">
              i2c_master_fsm
            </text>
            <rect
              x="728"
              y="184"
              width="86"
              height="24"
              rx="6"
              fill={FSM_BADGE_COLOR[snapshot.master.state] ?? '#ea580c'}
            />
            <text
              x="771"
              y="201"
              textAnchor="middle"
              fill={snapshot.master.state === 'IDLE' ? '#44403c' : '#ffffff'}
              fontSize="11.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {snapshot.master.state}
            </text>
            <text x="566" y="222" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">
              Shift Reg (MSB → SDA) · {snapshot.master.activeBitLabel}
            </text>

            {/* 8-bit MSB-first shift cells */}
            {shiftBits.map((bit, i) => {
              const bitPos = 7 - i;
              const isCur = snapshot.master.bitIndex === bitPos;
              const cellX = 566 + i * 31.2;
              return (
                <g key={i}>
                  <rect
                    x={cellX}
                    y="234"
                    width="27"
                    height="44"
                    rx="6"
                    fill={isCur ? '#fdebd6' : '#EBE5DC'}
                    stroke={isCur ? '#ea580c' : '#c9bfae'}
                    strokeWidth={isCur ? 2.4 : 1.3}
                  />
                  <text x={cellX + 13.5} y="248" textAnchor="middle" fill="#57534e" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="600">
                    b{bitPos}
                  </text>
                  <text x={cellX + 13.5} y="270" textAnchor="middle" fill={bit ? '#c2410c' : '#44403c'} fontSize="16" fontFamily="JetBrains Mono" fontWeight="700">
                    {bit}
                  </text>
                </g>
              );
            })}

            <rect x="566" y="290" width="244" height="50" rx="7" fill="#EBE5DC" stroke="#d2c8b8" />
            <text x="688" y="311" textAnchor="middle" fill="#1c1917" fontSize="11.5" fontWeight="700" fontFamily="JetBrains Mono">
              scl_oe={snapshot.master.sclOe} ({snapshot.master.sclOe ? 'PULL 0' : 'Hi-Z'}) · sda_oe={snapshot.master.sdaOe} ({snapshot.master.sdaOe ? 'PULL 0' : 'Hi-Z'})
            </text>
            <text x="688" y="329" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">
              {direction === 'write' ? 'Master Write (TRA=1)' : 'Master Read (TRA=0)'}
            </text>
          </g>

          {/* 5. i2c_slave_model */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('i2c_slave_model'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('i2c_slave_model') ? 'url(#i2cWarmGlow)' : undefined}
            onClick={() => handleSelectBlock('i2c_slave_model')}
          >
            <rect
              x="934"
              y="174"
              width="168"
              height="182"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('i2c_slave_model', snapshot.slave.sclOe ? '#7c3aed' : '#059669')}
              strokeWidth={blockStrokeWidth('i2c_slave_model')}
            />
            <text x="1018" y="202" textAnchor="middle" fill="#065f46" fontSize="14.5" fontFamily="JetBrains Mono" fontWeight="700">
              i2c_slave
            </text>
            <text x="1018" y="220" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">
              Addr: {toHex7(snapshot.slave.addr7)} {snapshot.slave.addr7 === 0x50 ? '(EEPROM)' : snapshot.slave.addr7 === 0x68 ? '(MPU/RTC)' : ''}
            </text>
            <rect
              x="950"
              y="234"
              width="136"
              height="44"
              rx="7"
              fill={snapshot.slave.sclOe ? '#ede9fe' : snapshot.slave.matched ? '#d1fae5' : '#EBE5DC'}
              stroke={snapshot.slave.sclOe ? '#7c3aed' : snapshot.slave.matched ? '#059669' : '#c9bfae'}
            />
            <text x="1018" y="254" textAnchor="middle" fill="#1c1917" fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.slave.label}
            </text>
            <text x="1018" y="270" textAnchor="middle" fill="#44403c" fontSize="11" fontFamily="JetBrains Mono" fontWeight="600">
              {toHex8(snapshot.slave.shiftReg)}
            </text>
            <rect x="950" y="288" width="136" height="50" rx="7" fill="#EBE5DC" stroke="#d2c8b8" />
            <text x="1018" y="309" textAnchor="middle" fill={snapshot.slave.sclOe ? '#6d28d9' : '#57534e'} fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              slv_scl_oe = {snapshot.slave.sclOe}
            </text>
            <text x="1018" y="328" textAnchor="middle" fill={snapshot.slave.sdaOe ? '#065f46' : '#57534e'} fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              slv_sda_oe = {snapshot.slave.sdaOe}
            </text>
          </g>

          {/* ====== MOVING WIRE TOKENS ====== */}
          {isActive('apb_bus') && (
            <g transform={`translate(${apbWrPos.x}, ${apbWrPos.y})`} filter="url(#i2cTokenShadow)">
              <rect x="-28" y="-12" width="56" height="24" rx="12" fill="#2563eb" stroke="#f3efe8" strokeWidth="2" />
              <text x="0" y="4" textAnchor="middle" fill="#fff" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
                {snapshot.apb.pwdata > 0xff ? toHex16(snapshot.apb.pwdata) : toHex8(snapshot.apb.pwdata)}
              </text>
            </g>
          )}
          {isActive('apb_prdata') && (
            <g transform={`translate(${apbRdPos.x}, ${apbRdPos.y})`} filter="url(#i2cTokenShadow)">
              <rect x="-28" y="-12" width="56" height="24" rx="12" fill="#d97706" stroke="#f3efe8" strokeWidth="2" />
              <text x="0" y="4" textAnchor="middle" fill="#fff" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
                {toHex8(snapshot.apb.prdata)}
              </text>
            </g>
          )}
          {isActive('regs_to_fsm') && (
            <g transform={`translate(${regsFsmPos.x}, ${regsFsmPos.y})`} filter="url(#i2cTokenShadow)">
              <rect x="-26" y="-12" width="52" height="24" rx="12" fill="#ea580c" stroke="#f3efe8" strokeWidth="2" />
              <text x="0" y="4" textAnchor="middle" fill="#fff" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
                {toHex8(snapshot.regs.DR)}
              </text>
            </g>
          )}
          {isActive('fsm_to_regs') && (
            <g transform={`translate(${fsmRegsPos.x}, ${fsmRegsPos.y})`} filter="url(#i2cTokenShadow)">
              <rect x="-26" y="-12" width="52" height="24" rx="12" fill={hasErr ? '#e11d48' : '#059669'} stroke="#f3efe8" strokeWidth="2" />
              <text x="0" y="4" textAnchor="middle" fill="#fff" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
                {hasErr ? 'ERR!' : 'EVT'}
              </text>
            </g>
          )}
          {isActive('sda_line') && (snapshot.bus.isStartCondition || snapshot.bus.isStopCondition || snapshot.bus.isAckSlot || snapshot.master.bitIndex >= 0 || snapshot.bus.isArloHit) && (
            <g transform={`translate(${sdaTokenPos.x}, ${sdaTokenPos.y})`} filter="url(#i2cTokenShadow)">
              <rect
                x="-30"
                y="-13"
                width="60"
                height="26"
                rx="13"
                fill={
                  snapshot.bus.isArloHit || snapshot.bus.isNackSample
                    ? '#e11d48'
                    : snapshot.bus.isAckSlot
                      ? '#059669'
                      : '#ea580c'
                }
                stroke="#f3efe8"
                strokeWidth="2"
              />
              <text x="0" y="4.5" textAnchor="middle" fill="#fff" fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
                {snapshot.bus.slotLabel}
              </text>
            </g>
          )}
          {snapshot.bus.isStretch && (
            <g transform={`translate(${sclTokenPos.x}, ${sclTokenPos.y})`} filter="url(#i2cTokenShadow)">
              <rect x="-32" y="-12" width="64" height="24" rx="12" fill="#7c3aed" stroke="#f3efe8" strokeWidth="2" />
              <text x="0" y="4" textAnchor="middle" fill="#fff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                HOLD 0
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
