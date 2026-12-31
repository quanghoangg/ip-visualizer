import { useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  CircuitBoard,
  Cpu,
  Lock,
  Sparkles,
  Zap,
} from 'lucide-react';
import { tr, type Locale } from '../../platform/i18n';
import { FLASH_BLOCKS, type FlashBlockId, type FlashHdlModuleId } from './ports';
import {
  FLASH_CR_LOCK,
  FLASH_CR_PG,
  FLASH_CR_SER,
  FLASH_SECTOR_ADDRS,
  FLASH_SR_BSY,
  FLASH_SR_EOP,
  FLASH_SR_PGPERR,
  FLASH_SR_WRPERR,
  toHex32,
} from './registers';
import type { FlashSnapshot, FlashUnlockState, FlashWireId } from './simulator';

interface FlashRtlDiagramProps {
  snapshot: FlashSnapshot;
  locale: Locale;
  onJumpToHdl: (moduleId: FlashHdlModuleId) => void;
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

function buildRegCallout(snapshot: FlashSnapshot): CalloutInfo | null {
  const { regs, prevRegs, ahb } = snapshot;

  if ((regs.SR & FLASH_SR_WRPERR) && !(prevRegs.SR & FLASH_SR_WRPERR)) {
    return { text: 'SR.WRPERR: 0→1!', bg: '#ffe4e6', stroke: '#e11d48', color: '#9f1239' };
  }
  if ((regs.SR & FLASH_SR_PGPERR) && !(prevRegs.SR & FLASH_SR_PGPERR)) {
    return { text: 'SR.PGPERR: 0→1!', bg: '#ffe4e6', stroke: '#e11d48', color: '#9f1239' };
  }
  if ((regs.SR & FLASH_SR_EOP) && !(prevRegs.SR & FLASH_SR_EOP)) {
    return { text: 'SR.EOP: 0→1 (Done)', bg: '#d1fae5', stroke: '#059669', color: '#064e3b' };
  }
  if (!(regs.SR & FLASH_SR_EOP) && (prevRegs.SR & FLASH_SR_EOP)) {
    return { text: 'SR.EOP←1 (RC_W1 CLR)', bg: '#fef3c7', stroke: '#d97706', color: '#78350f' };
  }
  if ((regs.SR & FLASH_SR_BSY) && !(prevRegs.SR & FLASH_SR_BSY)) {
    return { text: 'SR.BSY: 0→1 (HV ON)', bg: '#fdebd6', stroke: '#ea580c', color: '#9a3412' };
  }
  if (!(regs.CR & FLASH_CR_LOCK) && (prevRegs.CR & FLASH_CR_LOCK)) {
    return { text: 'CR.LOCK: 1→0 UNLOCKED', bg: '#d1fae5', stroke: '#059669', color: '#064e3b' };
  }
  if ((regs.CR & FLASH_CR_LOCK) && !(prevRegs.CR & FLASH_CR_LOCK)) {
    return { text: 'CR.LOCK: 0→1 LOCKED', bg: '#e5dfd4', stroke: '#57534e', color: '#1c1917' };
  }
  if (regs.ACR !== prevRegs.ACR) {
    return { text: `ACR ← LAT=${regs.ACR & 0x7} WS`, bg: '#dbeafe', stroke: '#2563eb', color: '#1e3a8a' };
  }
  if (snapshot.unlock.state === 'HARD_LOCK' && snapshot.phaseId === 'unlock_bad') {
    return { text: 'KEY2 FAIL → HARD_LOCK!', bg: '#ffe4e6', stroke: '#e11d48', color: '#9f1239' };
  }
  if (ahb.active && ahb.hwrite && ahb.haddr === 0x40023c04) {
    return { text: `KEYR ← ${toHex32(ahb.hwdata)}`, bg: '#ede9fe', stroke: '#7c3aed', color: '#4c1d95' };
  }
  return null;
}

const UNLOCK_BADGE: Record<FlashUnlockState, { bg: string; fg: string; label: string }> = {
  LOCKED: { bg: '#e5dfd4', fg: '#44403c', label: 'LOCKED' },
  KEY1_OK: { bg: '#fef3c7', fg: '#92400e', label: 'KEY1_OK' },
  UNLOCKED: { bg: '#059669', fg: '#ffffff', label: 'UNLOCKED' },
  HARD_LOCK: { bg: '#e11d48', fg: '#ffffff', label: 'HARD_LOCK' },
};

const PROG_SHORT: Record<string, string> = {
  ST_IDLE: 'IDLE',
  ST_ERASE_PUMP: 'ERASE',
  ST_PROG_PULSE: 'PROG',
  ST_EOP: 'EOP',
  ST_ERR_ABORT: 'ABORT',
};

// Polyline coordinates for tick-driven moving tokens
const AHB_CMD_PTS: Array<[number, number]> = [[162, 206], [236, 206]];
const AHB_RDATA_PTS: Array<[number, number]> = [[236, 266], [162, 266]];
const AHB_HREADY_PTS: Array<[number, number]> = [[236, 342], [162, 342]];
const REGS_UNLOCK_PTS: Array<[number, number]> = [[460, 166], [490, 166], [490, 92], [532, 92]];
const REGS_PROG_PTS: Array<[number, number]> = [[460, 278], [532, 278]];
const PROG_REGS_PTS: Array<[number, number]> = [[532, 346], [460, 346]];
const PROG_ARR_PTS: Array<[number, number]> = [[758, 278], [822, 278]];
const ARR_PROG_PTS: Array<[number, number]> = [[822, 346], [758, 346]];
const WS_BUS_PTS: Array<[number, number]> = [[398, 366], [398, 458], [952, 458], [952, 444]];

export function FlashRtlDiagram({
  snapshot,
  locale,
  onJumpToHdl,
}: FlashRtlDiagramProps) {
  const [selectedBlock, setSelectedBlock] = useState<FlashBlockId>('flash_prog_fsm');
  const [portsExpanded, setPortsExpanded] = useState(false);
  const [spotlight, setSpotlight] = useState(true);

  const isActive = (w: FlashWireId) => snapshot.activeWires.includes(w);
  const blockDef = FLASH_BLOCKS[selectedBlock];

  const activeBlocks = new Set<FlashBlockId>();
  if (snapshot.ahb.active || snapshot.ahb.hready === 0 || snapshot.irq === 1) {
    activeBlocks.add('cpu_ahb');
  }
  if (
    snapshot.ahb.active ||
    snapshot.registerAccess !== 'none' ||
    isActive('regs_to_unlock') ||
    isActive('unlock_to_regs') ||
    isActive('regs_to_prog') ||
    isActive('prog_to_regs') ||
    snapshot.irq === 1
  ) {
    activeBlocks.add('flash_regs');
  }
  if (
    isActive('regs_to_unlock') ||
    isActive('unlock_to_regs') ||
    snapshot.unlock.state === 'KEY1_OK' ||
    snapshot.unlock.state === 'HARD_LOCK'
  ) {
    activeBlocks.add('flash_unlock_fsm');
  }
  if (
    snapshot.prog.state !== 'ST_IDLE' ||
    snapshot.prog.hvPumpEn === 1 ||
    isActive('regs_to_prog') ||
    isActive('prog_to_regs') ||
    isActive('prog_to_array') ||
    isActive('array_to_prog_old')
  ) {
    activeBlocks.add('flash_prog_fsm');
  }
  if (
    isActive('regs_to_array_ws') ||
    isActive('prog_to_array') ||
    isActive('array_to_prog_old') ||
    isActive('ahb_rdata') ||
    snapshot.phaseId === 'ahb_read'
  ) {
    activeBlocks.add('flash_array_model');
  }
  const showAllClearly = snapshot.phaseId === 'done';

  const blockOpacity = (id: FlashBlockId) =>
    !spotlight || showAllClearly ? 1 : activeBlocks.has(id) ? 1 : 0.28;
  const wireOpacity = (active: boolean) =>
    !spotlight || showAllClearly ? 1 : active ? 1 : 0.26;
  const blockBorder = (id: FlashBlockId, activeColor: string) =>
    activeBlocks.has(id) ? activeColor : selectedBlock === id ? '#ea580c' : '#c9bfae';
  const blockStrokeWidth = (id: FlashBlockId) =>
    activeBlocks.has(id) || selectedBlock === id ? 2.8 : 1.6;
  const wireClass = (active: boolean) => (active ? 'wire-flow' : '');

  const handleSelectBlock = (id: FlashBlockId) => {
    setSelectedBlock(id);
    setPortsExpanded(true);
  };

  const hasWrpErr = (snapshot.regs.SR & FLASH_SR_WRPERR) !== 0;
  const hasPgpErr = (snapshot.regs.SR & FLASH_SR_PGPERR) !== 0;
  const hasEop = (snapshot.regs.SR & FLASH_SR_EOP) !== 0;
  const isBsy = (snapshot.regs.SR & FLASH_SR_BSY) !== 0;
  const isLocked = (snapshot.regs.CR & FLASH_CR_LOCK) !== 0;
  const latency = snapshot.regs.ACR & 0x7;
  const nWrp = (snapshot.regs.OPTCR >>> 16) & 0xf;
  const unlockMeta = UNLOCK_BADGE[snapshot.unlock.state];
  const callout = buildRegCallout(snapshot);

  const tokenPhase = ((snapshot.tick % 4) + 1) / 4;
  const cmdPos = pointOnPolyline(AHB_CMD_PTS, 0.5);
  const rdataPos = pointOnPolyline(AHB_RDATA_PTS, 0.5);
  const hreadyPos = pointOnPolyline(AHB_HREADY_PTS, 0.5);
  const unlockPos = pointOnPolyline(REGS_UNLOCK_PTS, 0.78);
  const regsProgPos = pointOnPolyline(REGS_PROG_PTS, 0.5);
  const progRegsPos = pointOnPolyline(PROG_REGS_PTS, 0.5);
  const progArrPos = pointOnPolyline(PROG_ARR_PTS, 0.5);
  const arrProgPos = pointOnPolyline(ARR_PROG_PTS, 0.5);
  const wsPos = pointOnPolyline(WS_BUS_PTS, 0.25 + tokenPhase * 0.5);

  return (
    <div className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2.5 bg-[#EBE5DC]">
        <div className="flex items-center gap-2">
          <CircuitBoard className="h-4.5 w-4.5 text-orange-700" />
          <h2 className="text-sm font-bold text-stone-900">
            {locale === 'vi'
              ? 'Sơ Đồ Kiến Trúc RTL (flash_top.sv)'
              : 'Internal RTL Block Diagram (flash_top.sv)'}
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
              ? 'Làm mờ các khối đang nghỉ để tập trung vào đường dữ liệu hoạt động'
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
          viewBox="0 0 1120 556"
          className="w-full h-auto select-none"
          role="img"
          aria-label="NOR Flash Controller Internal RTL Block Diagram"
        >
          <defs>
            <filter id="flashGlow" x="-15%" y="-15%" width="130%" height="130%">
              <feDropShadow dx="0" dy="2" stdDeviation="4" floodColor="#ea580c" floodOpacity="0.24" />
            </filter>
            <filter id="flashTokenShadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#1c1917" floodOpacity="0.22" />
            </filter>
            <marker id="fArrOrange" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#ea580c" />
            </marker>
            <marker id="fArrBlue" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#2563eb" />
            </marker>
            <marker id="fArrEmerald" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#059669" />
            </marker>
            <marker id="fArrAmber" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#d97706" />
            </marker>
            <marker id="fArrRose" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#e11d48" />
            </marker>
            <marker id="fArrViolet" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#7c3aed" />
            </marker>
            <marker id="fArrMuted" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto">
              <path d="M0,0 L0,6 L5,3 z" fill="#9a8e7d" />
            </marker>
          </defs>

          {/* Outer module boundary: flash_top */}
          <rect
            x="196"
            y="18"
            width="906"
            height="522"
            rx="16"
            fill="#E5DFD4"
            stroke="#c9bfae"
            strokeWidth="1.6"
            strokeDasharray="8 6"
          />
          <text
            x="216"
            y="43"
            fill="#57534e"
            fontSize="13.5"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="700"
          >
            module flash_top (AHB-Lite, 4-Sector NOR, irq_o)
          </text>

          {/* ====== WIRES (all labels ≥19px clear of moving tokens) ====== */}

          {/* AHB command bus: CPU -> flash_regs */}
          <g style={{ opacity: wireOpacity(isActive('ahb_cmd')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 162 206 L 236 206"
              stroke={isActive('ahb_cmd') ? '#2563eb' : '#9a8e7d'}
              strokeWidth={isActive('ahb_cmd') ? 3.8 : 2}
              className={wireClass(isActive('ahb_cmd'))}
              markerEnd={isActive('ahb_cmd') ? 'url(#fArrBlue)' : 'url(#fArrMuted)'}
            />
            <text x="199" y="172" textAnchor="middle" fill="#1e3a8a" fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono">
              addr/data
            </text>
          </g>

          {/* AHB read data bus: flash_regs -> CPU */}
          <g style={{ opacity: wireOpacity(isActive('ahb_rdata')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 236 266 L 162 266"
              stroke={isActive('ahb_rdata') ? '#059669' : '#9a8e7d'}
              strokeWidth={isActive('ahb_rdata') ? 3.8 : 2}
              className={wireClass(isActive('ahb_rdata'))}
              markerEnd={isActive('ahb_rdata') ? 'url(#fArrEmerald)' : 'url(#fArrMuted)'}
            />
            <text x="199" y="306" textAnchor="middle" fill="#065f46" fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono">
              hrdata
            </text>
          </g>

          {/* AHB HREADY line: flash_regs -> CPU */}
          <g style={{ opacity: wireOpacity(isActive('ahb_hready')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 236 342 L 162 342"
              stroke={snapshot.ahb.hready === 0 ? '#e11d48' : isActive('ahb_hready') ? '#0284c7' : '#9a8e7d'}
              strokeWidth={snapshot.ahb.hready === 0 ? 3.8 : isActive('ahb_hready') ? 3.2 : 1.8}
              className={wireClass(isActive('ahb_hready'))}
              markerEnd={snapshot.ahb.hready === 0 ? 'url(#fArrRose)' : isActive('ahb_hready') ? 'url(#fArrBlue)' : 'url(#fArrMuted)'}
            />
            <text x="199" y="382" textAnchor="middle" fill={snapshot.ahb.hready === 0 ? '#9f1239' : '#0369a1'} fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono">
              hready_o={snapshot.ahb.hready}
            </text>
          </g>

          {/* IRQ line: flash_regs -> CPU */}
          <g style={{ opacity: wireOpacity(isActive('irq_line')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 312 366 L 312 426 L 89 426 L 89 368"
              fill="none"
              stroke={isActive('irq_line') ? '#d97706' : '#9a8e7d'}
              strokeWidth={isActive('irq_line') ? 3.4 : 1.8}
              className={wireClass(isActive('irq_line'))}
              markerEnd={isActive('irq_line') ? 'url(#fArrAmber)' : 'url(#fArrMuted)'}
            />
            <rect
              x="146"
              y="413"
              width="98"
              height="26"
              rx="7"
              fill={isActive('irq_line') ? '#fef3c7' : '#F3EFE8'}
              stroke={isActive('irq_line') ? '#d97706' : '#c9bfae'}
              strokeWidth="1.6"
            />
            <text
              x="195"
              y="431"
              textAnchor="middle"
              fill={isActive('irq_line') ? '#78350f' : '#57534e'}
              fontSize="11.5"
              fontWeight="700"
              fontFamily="JetBrains Mono"
            >
              irq_o = {snapshot.irq}
            </text>
          </g>

          {/* regs -> unlock FSM */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_unlock')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 460 166 L 490 166 L 490 92 L 532 92"
              fill="none"
              stroke={isActive('regs_to_unlock') ? '#7c3aed' : '#9a8e7d'}
              strokeWidth={isActive('regs_to_unlock') ? 3.4 : 1.8}
              className={wireClass(isActive('regs_to_unlock'))}
              markerEnd={isActive('regs_to_unlock') ? 'url(#fArrViolet)' : 'url(#fArrMuted)'}
            />
            <text x="492" y="58" textAnchor="middle" fill="#5b21b6" fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono">
              key_wdata
            </text>
          </g>

          {/* unlock FSM -> regs */}
          <g style={{ opacity: wireOpacity(isActive('unlock_to_regs')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 532 146 L 508 146 L 508 192 L 460 192"
              fill="none"
              stroke={snapshot.unlock.state === 'HARD_LOCK' ? '#e11d48' : isActive('unlock_to_regs') ? '#059669' : '#9a8e7d'}
              strokeWidth={isActive('unlock_to_regs') ? 3.2 : 1.8}
              className={wireClass(isActive('unlock_to_regs'))}
              markerEnd={snapshot.unlock.state === 'HARD_LOCK' ? 'url(#fArrRose)' : isActive('unlock_to_regs') ? 'url(#fArrEmerald)' : 'url(#fArrMuted)'}
            />
            <text x="492" y="213" textAnchor="middle" fill={snapshot.unlock.state === 'HARD_LOCK' ? '#9f1239' : '#065f46'} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono">
              locked={snapshot.unlock.locked}
            </text>
          </g>

          {/* regs -> prog FSM */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_prog')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 460 278 L 532 278"
              stroke={isActive('regs_to_prog') ? '#ea580c' : '#9a8e7d'}
              strokeWidth={isActive('regs_to_prog') ? 3.6 : 1.9}
              className={wireClass(isActive('regs_to_prog'))}
              markerEnd={isActive('regs_to_prog') ? 'url(#fArrOrange)' : 'url(#fArrMuted)'}
            />
            <text x="496" y="246" textAnchor="middle" fill="#9a3412" fontSize="10" fontWeight="700" fontFamily="JetBrains Mono">
              SER/PG/nWRP
            </text>
          </g>

          {/* prog FSM -> regs */}
          <g style={{ opacity: wireOpacity(isActive('prog_to_regs')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 532 346 L 460 346"
              stroke={hasWrpErr || hasPgpErr ? '#e11d48' : isActive('prog_to_regs') ? '#059669' : '#9a8e7d'}
              strokeWidth={isActive('prog_to_regs') ? 3.4 : 1.8}
              className={wireClass(isActive('prog_to_regs'))}
              markerEnd={hasWrpErr || hasPgpErr ? 'url(#fArrRose)' : isActive('prog_to_regs') ? 'url(#fArrEmerald)' : 'url(#fArrMuted)'}
            />
            <text x="496" y="388" textAnchor="middle" fill={hasWrpErr || hasPgpErr ? '#9f1239' : '#065f46'} fontSize="10" fontWeight="700" fontFamily="JetBrains Mono">
              BSY/EOP/ERR
            </text>
          </g>

          {/* prog FSM -> array model */}
          <g style={{ opacity: wireOpacity(isActive('prog_to_array')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 758 278 L 822 278"
              stroke={isActive('prog_to_array') ? '#ea580c' : '#9a8e7d'}
              strokeWidth={isActive('prog_to_array') ? 3.8 : 2}
              className={wireClass(isActive('prog_to_array'))}
              markerEnd={isActive('prog_to_array') ? 'url(#fArrOrange)' : 'url(#fArrMuted)'}
            />
            <text x="790" y="246" textAnchor="middle" fill="#9a3412" fontSize="10" fontWeight="700" fontFamily="JetBrains Mono">
              HV / cmd
            </text>
          </g>

          {/* array model -> prog FSM (old_word check) */}
          <g style={{ opacity: wireOpacity(isActive('array_to_prog_old')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 822 346 L 758 346"
              stroke={isActive('array_to_prog_old') ? '#e11d48' : '#9a8e7d'}
              strokeWidth={isActive('array_to_prog_old') ? 3.4 : 1.8}
              className={wireClass(isActive('array_to_prog_old'))}
              markerEnd={isActive('array_to_prog_old') ? 'url(#fArrRose)' : 'url(#fArrMuted)'}
            />
            <text x="790" y="388" textAnchor="middle" fill="#9f1239" fontSize="10" fontWeight="700" fontFamily="JetBrains Mono">
              old_word
            </text>
          </g>

          {/* regs -> array wait-state bus (bottom) */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_array_ws')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 398 366 L 398 458 L 952 458 L 952 444"
              fill="none"
              stroke={isActive('regs_to_array_ws') ? '#0284c7' : '#9a8e7d'}
              strokeWidth={isActive('regs_to_array_ws') ? 3.2 : 1.8}
              strokeDasharray="6 4"
              className={wireClass(isActive('regs_to_array_ws'))}
              markerEnd={isActive('regs_to_array_ws') ? 'url(#fArrBlue)' : 'url(#fArrMuted)'}
            />
            <text x="675" y="502" textAnchor="middle" fill="#0369a1" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              ACR.LATENCY = {latency} WS
            </text>
          </g>

          {/* ====== BLOCKS ====== */}

          {/* 1. CPU / AHB Master */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('cpu_ahb'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('cpu_ahb') ? 'url(#flashGlow)' : undefined}
            onClick={() => handleSelectBlock('cpu_ahb')}
          >
            <rect
              x="16"
              y="156"
              width="146"
              height="212"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('cpu_ahb', snapshot.ahb.hready === 0 ? '#e11d48' : '#2563eb')}
              strokeWidth={blockStrokeWidth('cpu_ahb')}
            />
            <text x="89" y="185" textAnchor="middle" fill="#1c1917" fontSize="15.5" fontWeight="700">
              CPU / NVIC
            </text>
            <text x="89" y="204" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">
              AHB-Lite Master
            </text>

            {/* Active bus transfer box */}
            <rect x="28" y="216" width="122" height="50" rx="7" fill="#EBE5DC" stroke="#d2c8b8" />
            <text
              x="89"
              y="236"
              textAnchor="middle"
              fill={snapshot.ahb.active ? '#1d4ed8' : '#57534e'}
              fontSize="11.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {snapshot.ahb.active
                ? snapshot.ahb.hwrite
                  ? `WR ${toHex32(snapshot.ahb.haddr).slice(0, 6)}..`
                  : `RD S${snapshot.prog.targetSector}`
                : 'AHB IDLE'}
            </text>
            <text x="89" y="255" textAnchor="middle" fill="#1c1917" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.ahb.active
                ? snapshot.ahb.hwrite
                  ? toHex32(snapshot.ahb.hwdata)
                  : snapshot.ahb.hready === 1
                    ? toHex32(snapshot.ahb.hrdata)
                    : 'WAIT...'
                : '—'}
            </text>

            {/* HREADY=0 STALL indicator */}
            <rect
              x="28"
              y="276"
              width="122"
              height="34"
              rx="7"
              fill={snapshot.ahb.hready === 0 ? '#ffe4e6' : '#d1fae5'}
              stroke={snapshot.ahb.hready === 0 ? '#e11d48' : '#059669'}
              strokeWidth="1.6"
            />
            <text
              x="89"
              y="298"
              textAnchor="middle"
              fill={snapshot.ahb.hready === 0 ? '#9f1239' : '#065f46'}
              fontSize="11"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {snapshot.ahb.hready === 0 ? 'HREADY=0 STALL' : 'HREADY=1 READY'}
            </text>

            {/* IRQ pill */}
            <rect
              x="28"
              y="320"
              width="122"
              height="34"
              rx="7"
              fill={snapshot.irq ? '#fef3c7' : '#EBE5DC'}
              stroke={snapshot.irq ? '#d97706' : '#d2c8b8'}
            />
            <text
              x="89"
              y="342"
              textAnchor="middle"
              fill={snapshot.irq ? '#78350f' : '#57534e'}
              fontSize="11.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              IRQ: {snapshot.irq ? 'PENDING' : 'LOW'}
            </text>
          </g>

          {/* 2. flash_regs */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('flash_regs'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('flash_regs') ? 'url(#flashGlow)' : undefined}
            onClick={() => handleSelectBlock('flash_regs')}
          >
            <rect
              x="236"
              y="148"
              width="224"
              height="218"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('flash_regs', '#ea580c')}
              strokeWidth={blockStrokeWidth('flash_regs')}
            />
            <text x="348" y="176" textAnchor="middle" fill="#1c1917" fontSize="16" fontFamily="JetBrains Mono" fontWeight="700">
              flash_regs
            </text>
            <text x="348" y="194" textAnchor="middle" fill="#57534e" fontSize="10.5" fontFamily="JetBrains Mono">
              0x40023C00 (CSR Bank)
            </text>

            <rect x="252" y="206" width="192" height="32" rx="6" fill="#EBE5DC" stroke="#d2c8b8" />
            <text x="348" y="227" textAnchor="middle" fill="#1c1917" fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              ACR: LAT={latency} WS · PRFT/IC
            </text>

            <rect x="252" y="246" width="192" height="32" rx="6" fill="#fdebd6" stroke="#fb923c" />
            <text x="348" y="267" textAnchor="middle" fill="#9a3412" fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              CR: LOCK={isLocked ? 1 : 0} SER={(snapshot.regs.CR & FLASH_CR_SER) ? 1 : 0} PG={(snapshot.regs.CR & FLASH_CR_PG) ? 1 : 0}
            </text>

            <rect
              x="252"
              y="286"
              width="192"
              height="32"
              rx="6"
              fill={hasWrpErr || hasPgpErr ? '#ffe4e6' : isBsy ? '#fef3c7' : hasEop ? '#d1fae5' : '#EBE5DC'}
              stroke={hasWrpErr || hasPgpErr ? '#e11d48' : isBsy ? '#d97706' : hasEop ? '#059669' : '#d2c8b8'}
            />
            <text
              x="348"
              y="307"
              textAnchor="middle"
              fill={hasWrpErr || hasPgpErr ? '#9f1239' : hasEop ? '#065f46' : '#1c1917'}
              fontSize="10.8"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              BSY:{isBsy ? 1 : 0} EOP:{hasEop ? 1 : 0} WRP:{hasWrpErr ? 1 : 0} PGP:{hasPgpErr ? 1 : 0}
            </text>

            <rect x="252" y="326" width="192" height="28" rx="6" fill="#EBE5DC" stroke="#d2c8b8" />
            <text x="348" y="345" textAnchor="middle" fill="#44403c" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              OPTCR.nWRP = 0x{nWrp.toString(16).toUpperCase()} (S0 PROT)
            </text>
          </g>

          {/* Floating inline register-delta callout above flash_regs */}
          {callout && (
            <g filter="url(#flashTokenShadow)">
              <rect
                x="234"
                y="98"
                width="228"
                height="30"
                rx="15"
                fill={callout.bg}
                stroke={callout.stroke}
                strokeWidth="2"
              />
              <text
                x="348"
                y="118"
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

          {/* 3. flash_unlock_fsm */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('flash_unlock_fsm'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('flash_unlock_fsm') ? 'url(#flashGlow)' : undefined}
            onClick={() => handleSelectBlock('flash_unlock_fsm')}
          >
            <rect
              x="532"
              y="56"
              width="226"
              height="112"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('flash_unlock_fsm', snapshot.unlock.state === 'HARD_LOCK' ? '#e11d48' : '#7c3aed')}
              strokeWidth={blockStrokeWidth('flash_unlock_fsm')}
            />
            <text x="645" y="83" textAnchor="middle" fill="#1c1917" fontSize="14.5" fontFamily="JetBrains Mono" fontWeight="700">
              flash_unlock_fsm
            </text>
            <text x="645" y="100" textAnchor="middle" fill="#57534e" fontSize="10.5" fontFamily="JetBrains Mono">
              2-Key Guard (KEY1 → KEY2)
            </text>
            <rect
              x="560"
              y="112"
              width="170"
              height="28"
              rx="7"
              fill={unlockMeta.bg}
              stroke={snapshot.unlock.state === 'LOCKED' ? '#c9bfae' : unlockMeta.bg}
            />
            <text
              x="645"
              y="131"
              textAnchor="middle"
              fill={unlockMeta.fg}
              fontSize="13"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {unlockMeta.label}
            </text>
            <text x="645" y="158" textAnchor="middle" fill="#57534e" fontSize="10.2" fontFamily="JetBrains Mono" fontWeight="600">
              last: {toHex32(snapshot.unlock.lastKey)}
            </text>
          </g>

          {/* 4. flash_prog_fsm */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('flash_prog_fsm'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('flash_prog_fsm') ? 'url(#flashGlow)' : undefined}
            onClick={() => handleSelectBlock('flash_prog_fsm')}
          >
            <rect
              x="532"
              y="224"
              width="226"
              height="162"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('flash_prog_fsm', hasWrpErr || hasPgpErr ? '#e11d48' : '#ea580c')}
              strokeWidth={blockStrokeWidth('flash_prog_fsm')}
            />
            <text x="548" y="250" fill="#1c1917" fontSize="14.5" fontFamily="JetBrains Mono" fontWeight="700">
              flash_prog_fsm
            </text>
            <rect
              x="678"
              y="233"
              width="66"
              height="22"
              rx="6"
              fill={
                snapshot.prog.state === 'ST_ERR_ABORT'
                  ? '#e11d48'
                  : snapshot.prog.state === 'ST_EOP'
                    ? '#059669'
                    : snapshot.prog.state === 'ST_IDLE'
                      ? '#e5dfd4'
                      : '#ea580c'
              }
            />
            <text
              x="711"
              y="248"
              textAnchor="middle"
              fill={snapshot.prog.state === 'ST_IDLE' ? '#44403c' : '#ffffff'}
              fontSize="11"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {PROG_SHORT[snapshot.prog.state]}
            </text>

            {/* HV Charge Pump indicator */}
            <rect
              x="548"
              y="264"
              width="194"
              height="38"
              rx="8"
              fill={snapshot.prog.hvPumpEn ? '#fdebd6' : '#EBE5DC'}
              stroke={snapshot.prog.hvPumpEn ? '#ea580c' : '#d2c8b8'}
              strokeWidth={snapshot.prog.hvPumpEn ? '2.2' : '1.4'}
            />
            <text
              x="645"
              y="281"
              textAnchor="middle"
              fill={snapshot.prog.hvPumpEn ? '#9a3412' : '#57534e'}
              fontSize="11.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {snapshot.prog.hvPumpEn ? '⚡ HV PUMP ON (~12V)' : 'HV CHARGE PUMP: OFF'}
            </text>
            <text
              x="645"
              y="296"
              textAnchor="middle"
              fill="#57534e"
              fontSize="10"
              fontFamily="JetBrains Mono"
            >
              hv_pump_en = {snapshot.prog.hvPumpEn}
            </text>

            {/* Progress bar */}
            <text x="548" y="320" fill="#44403c" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
              Pulse: {snapshot.prog.progressPct}% (S{snapshot.prog.targetSector})
            </text>
            <rect x="548" y="327" width="194" height="12" rx="6" fill="#e5dfd4" stroke="#c9bfae" />
            <rect
              x="548"
              y="327"
              width={Math.max(0, (snapshot.prog.progressPct / 100) * 194)}
              height="12"
              rx="6"
              fill={snapshot.prog.state === 'ST_ERASE_PUMP' ? '#ea580c' : '#0284c7'}
            />

            {/* Guard checks */}
            <rect x="548" y="348" width="194" height="26" rx="6" fill="#EBE5DC" stroke="#d2c8b8" />
            <text x="645" y="365" textAnchor="middle" fill="#44403c" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
              nWRP check · NOR 1→0 only
            </text>
          </g>

          {/* 5. flash_array_model — Live 4-Sector NOR Flash cells */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('flash_array_model'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('flash_array_model') ? 'url(#flashGlow)' : undefined}
            onClick={() => handleSelectBlock('flash_array_model')}
          >
            <rect
              x="822"
              y="132"
              width="260"
              height="312"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('flash_array_model', '#0284c7')}
              strokeWidth={blockStrokeWidth('flash_array_model')}
            />
            <text x="952" y="159" textAnchor="middle" fill="#1c1917" fontSize="15" fontFamily="JetBrains Mono" fontWeight="700">
              flash_array_model
            </text>
            <text x="952" y="177" textAnchor="middle" fill="#57534e" fontSize="10.5" fontFamily="JetBrains Mono">
              4-Sector NOR Flash (0x0800_xxxx)
            </text>

            {/* Wait-state bar */}
            <rect
              x="838"
              y="186"
              width="228"
              height="26"
              rx="6"
              fill={snapshot.ahb.isStall && snapshot.phaseId === 'ahb_read' ? '#dbeafe' : '#EBE5DC'}
              stroke={snapshot.ahb.isStall && snapshot.phaseId === 'ahb_read' ? '#2563eb' : '#d2c8b8'}
            />
            <text
              x="952"
              y="204"
              textAnchor="middle"
              fill={snapshot.ahb.isStall && snapshot.phaseId === 'ahb_read' ? '#1e3a8a' : '#44403c'}
              fontSize="11"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {snapshot.phaseId === 'ahb_read'
                ? `WS Stall: ${snapshot.ahb.wsIndex}/${snapshot.ahb.wsTotal} cycles`
                : `Latency: ${latency} WS`}
            </text>

            {/* 4 live NOR Flash sector word cells */}
            {snapshot.sectors.map((word, idx) => {
              const rowY = 222 + idx * 52;
              const isTarget = snapshot.prog.targetSector === idx;
              const isProt = ((nWrp >>> idx) & 1) === 0;
              const isErased = (word >>> 0) === 0xffffffff;
              const cellFill = isErased
                ? '#d1fae5'
                : isTarget
                  ? '#fdebd6'
                  : isProt
                    ? '#ffe4e6'
                    : '#EBE5DC';
              const cellStroke = isTarget
                ? '#ea580c'
                : isErased
                  ? '#059669'
                  : isProt
                    ? '#e11d48'
                    : '#c9bfae';

              return (
                <g key={idx}>
                  <rect
                    x="838"
                    y={rowY}
                    width="228"
                    height="44"
                    rx="7"
                    fill={cellFill}
                    stroke={cellStroke}
                    strokeWidth={isTarget ? 2.4 : 1.3}
                  />
                  <text
                    x="848"
                    y={rowY + 16}
                    fill={isProt ? '#9f1239' : '#57534e'}
                    fontSize="10"
                    fontFamily="JetBrains Mono"
                    fontWeight="700"
                  >
                    S{idx} · {toHex32(FLASH_SECTOR_ADDRS[idx]).slice(0, 6)}_{toHex32(FLASH_SECTOR_ADDRS[idx]).slice(6)}
                  </text>
                  {isProt && (
                    <text
                      x="1056"
                      y={rowY + 16}
                      textAnchor="end"
                      fill="#9f1239"
                      fontSize="9.5"
                      fontFamily="JetBrains Mono"
                      fontWeight="700"
                    >
                      nWRP=0
                    </text>
                  )}
                  {isErased && (
                    <text
                      x="1056"
                      y={rowY + 16}
                      textAnchor="end"
                      fill="#065f46"
                      fontSize="9.5"
                      fontFamily="JetBrains Mono"
                      fontWeight="700"
                    >
                      ERASED
                    </text>
                  )}
                  <text
                    x="848"
                    y={rowY + 35}
                    fill={isErased ? '#064e3b' : '#1c1917'}
                    fontSize="14.5"
                    fontFamily="JetBrains Mono"
                    fontWeight="700"
                  >
                    {toHex32(word)}
                  </text>
                </g>
              );
            })}
          </g>

          {/* ====== LIVE MOVING TOKENS (centered on wire Y, ≥19px clear of labels) ====== */}

          {isActive('ahb_cmd') && (
            <g transform={`translate(${cmdPos.x}, ${cmdPos.y})`} filter="url(#flashTokenShadow)">
              <rect x="-32" y="-12" width="64" height="24" rx="12" fill="#2563eb" stroke="#f3efe8" strokeWidth="2" />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                {snapshot.ahb.hwrite ? 'WR' : 'RD'}
              </text>
            </g>
          )}

          {isActive('ahb_rdata') && (
            <g transform={`translate(${rdataPos.x}, ${rdataPos.y})`} filter="url(#flashTokenShadow)">
              <rect x="-34" y="-12" width="68" height="24" rx="12" fill="#059669" stroke="#f3efe8" strokeWidth="2" />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
                {toHex32(snapshot.ahb.hrdata).slice(0, 6)}..
              </text>
            </g>
          )}

          {isActive('ahb_hready') && snapshot.ahb.hready === 0 && (
            <g transform={`translate(${hreadyPos.x}, ${hreadyPos.y})`} filter="url(#flashTokenShadow)">
              <rect x="-28" y="-11" width="56" height="22" rx="11" fill="#e11d48" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.8" textAnchor="middle" fill="#ffffff" fontSize="9.8" fontFamily="JetBrains Mono" fontWeight="700">
                STALL
              </text>
            </g>
          )}

          {isActive('regs_to_unlock') && (
            <g transform={`translate(${unlockPos.x}, ${unlockPos.y})`} filter="url(#flashTokenShadow)">
              <rect x="-28" y="-11" width="56" height="22" rx="11" fill="#7c3aed" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.8" textAnchor="middle" fill="#ffffff" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
                KEY
              </text>
            </g>
          )}

          {isActive('regs_to_prog') && (
            <g transform={`translate(${regsProgPos.x}, ${regsProgPos.y})`} filter="url(#flashTokenShadow)">
              <rect x="-26" y="-11" width="52" height="22" rx="11" fill="#ea580c" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.8" textAnchor="middle" fill="#ffffff" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
                CMD
              </text>
            </g>
          )}

          {isActive('prog_to_regs') && (
            <g transform={`translate(${progRegsPos.x}, ${progRegsPos.y})`} filter="url(#flashTokenShadow)">
              <rect
                x="-28"
                y="-11"
                width="56"
                height="22"
                rx="11"
                fill={hasWrpErr || hasPgpErr ? '#e11d48' : '#059669'}
                stroke="#f3efe8"
                strokeWidth="1.8"
              />
              <text x="0" y="3.8" textAnchor="middle" fill="#ffffff" fontSize="9.8" fontFamily="JetBrains Mono" fontWeight="700">
                {hasWrpErr ? 'WRP!' : hasPgpErr ? 'PGP!' : 'EOP'}
              </text>
            </g>
          )}

          {isActive('prog_to_array') && (
            <g transform={`translate(${progArrPos.x}, ${progArrPos.y})`} filter="url(#flashTokenShadow)">
              <rect x="-28" y="-11" width="56" height="22" rx="11" fill="#ea580c" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.8" textAnchor="middle" fill="#ffffff" fontSize="9.8" fontFamily="JetBrains Mono" fontWeight="700">
                {snapshot.prog.state === 'ST_ERASE_PUMP' ? 'ERS' : '1→0'}
              </text>
            </g>
          )}

          {isActive('array_to_prog_old') && (
            <g transform={`translate(${arrProgPos.x}, ${arrProgPos.y})`} filter="url(#flashTokenShadow)">
              <rect x="-28" y="-11" width="56" height="22" rx="11" fill="#e11d48" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.8" textAnchor="middle" fill="#ffffff" fontSize="9.8" fontFamily="JetBrains Mono" fontWeight="700">
                CHK
              </text>
            </g>
          )}

          {isActive('regs_to_array_ws') && (
            <g transform={`translate(${wsPos.x}, ${wsPos.y})`} filter="url(#flashTokenShadow)">
              <rect x="-26" y="-11" width="52" height="22" rx="11" fill="#0284c7" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="3.8" textAnchor="middle" fill="#ffffff" fontSize="9.8" fontFamily="JetBrains Mono" fontWeight="700">
                {latency}WS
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
              {selectedBlock === 'cpu_ahb' ? (
                <Cpu className="h-4 w-4" />
              ) : selectedBlock === 'flash_unlock_fsm' ? (
                <Lock className="h-4 w-4" />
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
