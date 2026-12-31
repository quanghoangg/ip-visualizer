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
import { GPIO_BLOCKS, type GpioBlockId, type GpioHdlModuleId } from './ports';
import { toHex16, toHex32, toHex8 } from './registers';
import type { GpioMode, GpioSnapshot, GpioWireId } from './simulator';

interface GpioRtlDiagramProps {
  snapshot: GpioSnapshot;
  mode: GpioMode;
  locale: Locale;
  onJumpToHdl: (moduleId: GpioHdlModuleId) => void;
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

function buildRegCallout(snapshot: GpioSnapshot): CalloutInfo | null {
  const { regs, prevRegs, lock, race, bsrr } = snapshot;

  if (lock.writeRejected) {
    return { text: 'LOCKED! MODER Ignored', bg: '#ffe4e6', stroke: '#e11d48', color: '#9f1239' };
  }
  if (race.lostUpdate && regs.ODR !== prevRegs.ODR) {
    return { text: `RACE! ODR=${toHex8(regs.ODR)} (LOST)`, bg: '#ffe4e6', stroke: '#e11d48', color: '#9f1239' };
  }
  if (bsrr.priorityConflict !== 0) {
    return { text: 'BS > BR Priority Hit!', bg: '#fef3c7', stroke: '#d97706', color: '#78350f' };
  }
  if (bsrr.active) {
    return { text: `BSRR → ODR=${toHex8(regs.ODR)}`, bg: '#d1fae5', stroke: '#059669', color: '#064e3b' };
  }
  if (regs.ODR !== prevRegs.ODR) {
    return { text: `ODR: ${toHex8(prevRegs.ODR)} → ${toHex8(regs.ODR)}`, bg: '#fdebd6', stroke: '#ea580c', color: '#9a3412' };
  }
  if (regs.MODER !== prevRegs.MODER) {
    return { text: `MODER ← ${toHex16(regs.MODER)}`, bg: '#dbeafe', stroke: '#2563eb', color: '#1e3a8a' };
  }
  if (regs.LCKR !== prevRegs.LCKR) {
    return {
      text: lock.locked ? 'LCKR Locked (LCKK=1)' : `LCKR Step ${lock.step}/4`,
      bg: lock.locked ? '#d1fae5' : '#ede9fe',
      stroke: lock.locked ? '#059669' : '#7c3aed',
      color: lock.locked ? '#064e3b' : '#4c1d95',
    };
  }
  if (regs.IDR !== prevRegs.IDR) {
    return { text: `IDR ← ${toHex8(regs.IDR)} (2-FF)`, bg: '#d1fae5', stroke: '#059669', color: '#064e3b' };
  }
  return null;
}

const AHB_WR_PTS: Array<[number, number]> = [
  [152, 212],
  [216, 212],
];
const AHB_RD_PTS: Array<[number, number]> = [
  [216, 286],
  [152, 286],
];
const REGS_BSRR_PTS: Array<[number, number]> = [
  [448, 164],
  [496, 164],
  [496, 78],
  [548, 78],
];
const BSRR_REGS_PTS: Array<[number, number]> = [
  [548, 122],
  [514, 122],
  [514, 198],
  [448, 198],
];
const REGS_PAD_PTS: Array<[number, number]> = [
  [448, 260],
  [598, 260],
];
const EXT_SYNC_PTS: Array<[number, number]> = [
  [966, 272],
  [966, 454],
  [864, 454],
];
const SYNC_REGS_PTS: Array<[number, number]> = [
  [496, 454],
  [332, 454],
  [332, 354],
];

export function GpioRtlDiagram({ snapshot, mode, locale, onJumpToHdl }: GpioRtlDiagramProps) {
  const [selectedBlock, setSelectedBlock] = useState<GpioBlockId>('gpio_pad_driver');
  const [portsExpanded, setPortsExpanded] = useState(false);
  const [spotlight, setSpotlight] = useState(true);

  const isActive = (w: GpioWireId) => snapshot.activeWires.includes(w);
  const blockDef = GPIO_BLOCKS[selectedBlock];
  const pinName = `PA${snapshot.pad.pin}`;

  const activeBlocks = new Set<GpioBlockId>();
  if (snapshot.ahb.active || snapshot.race.lostUpdate) activeBlocks.add('cpu_ahb');
  if (
    snapshot.ahb.active ||
    snapshot.registerAccess !== 'none' ||
    isActive('regs_to_pad') ||
    isActive('sync_to_regs') ||
    snapshot.lock.writeRejected
  ) {
    activeBlocks.add('gpio_regs');
  }
  if (snapshot.bsrr.active || isActive('regs_to_bsrr') || isActive('bsrr_to_regs')) {
    activeBlocks.add('gpio_bsrr_logic');
  }
  if (
    isActive('regs_to_pad') ||
    isActive('pad_to_ext') ||
    snapshot.pad.pmosOn === 1 ||
    snapshot.pad.nmosOn === 1 ||
    snapshot.pad.padLevel === 'Hi-Z'
  ) {
    activeBlocks.add('gpio_pad_driver');
  }
  if (isActive('ext_to_sync') || isActive('sync_to_regs') || snapshot.sync.isSyncing) {
    activeBlocks.add('gpio_input_sync');
  }

  const showAll = snapshot.phaseId === 'done';
  const blockOpacity = (id: GpioBlockId) => (!spotlight || showAll || activeBlocks.has(id) ? 1 : 0.3);
  const wireOpacity = (active: boolean) => (!spotlight || showAll || active ? 1 : 0.25);

  const blockBorder = (id: GpioBlockId, activeColor: string) => {
    if (activeBlocks.has(id)) return activeColor;
    if (selectedBlock === id) return '#ea580c';
    return '#c9bfae';
  };

  const blockStrokeW = (id: GpioBlockId) => (activeBlocks.has(id) || selectedBlock === id ? 2.7 : 1.6);

  const handleSelectBlock = (id: GpioBlockId) => {
    setSelectedBlock(id);
    setPortsExpanded(true);
  };

  const callout = buildRegCallout(snapshot);
  const ahbWrTok = pointOnPolyline(AHB_WR_PTS, 0.5);
  const ahbRdTok = pointOnPolyline(AHB_RD_PTS, 0.5);
  const regsBsrrTok = pointOnPolyline(REGS_BSRR_PTS, 0.45);
  const bsrrOutTok = pointOnPolyline(BSRR_REGS_PTS, 0.85);
  const regPadTok = pointOnPolyline(REGS_PAD_PTS, 0.5);
  const extSyncTok = pointOnPolyline(EXT_SYNC_PTS, 0.65);
  const syncRegTok = pointOnPolyline(SYNC_REGS_PTS, 0.26);

  const pmosActive = snapshot.pad.pmosOn === 1;
  const nmosActive = snapshot.pad.nmosOn === 1;
  const pullUpActive = snapshot.pad.pullState === 'up';
  const pullDownActive = snapshot.pad.pullState === 'down';
  const isHiZ = snapshot.pad.padLevel === 'Hi-Z';
  const padFill =
    snapshot.pad.padLevel === 'HIGH'
      ? '#d1fae5'
      : snapshot.pad.padLevel === 'LOW'
        ? '#dbeafe'
        : 'url(#hizHatch)';
  const padStroke =
    snapshot.pad.padLevel === 'HIGH'
      ? '#059669'
      : snapshot.pad.padLevel === 'LOW'
        ? '#2563eb'
        : '#d97706';

  return (
    <div className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2.5 bg-[#EBE5DC]">
        <div className="flex items-center gap-2">
          <CircuitBoard className="h-4.5 w-4.5 text-orange-700" />
          <h2 className="text-sm font-bold text-stone-900">
            {locale === 'vi'
              ? `Sơ Đồ Kiến Trúc RTL GPIO (${pinName} · gpio_top.sv)`
              : `GPIO Internal RTL Diagram (${pinName} · gpio_top.sv)`}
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
          viewBox="0 0 1120 550"
          className="w-full h-auto select-none"
          role="img"
          aria-label="GPIO Internal RTL Block Diagram"
        >
          <defs>
            <pattern id="hizHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="8" height="8" fill="#fef3c7" />
              <line x1="0" y1="0" x2="0" y2="8" stroke="#d97706" strokeWidth="2.4" opacity="0.45" />
            </pattern>
            <filter id="gpioGlow" x="-15%" y="-15%" width="130%" height="130%">
              <feDropShadow dx="0" dy="2" stdDeviation="3.5" floodColor="#ea580c" floodOpacity="0.22" />
            </filter>
            <filter id="gpioTokShadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#1c1917" floodOpacity="0.22" />
            </filter>
            <marker id="gArrOrange" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#ea580c" />
            </marker>
            <marker id="gArrBlue" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#2563eb" />
            </marker>
            <marker id="gArrEmerald" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#059669" />
            </marker>
            <marker id="gArrAmber" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#d97706" />
            </marker>
            <marker id="gArrViolet" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" fill="#7c3aed" />
            </marker>
            <marker id="gArrMuted" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto">
              <path d="M0,0 L0,6 L5,3 z" fill="#9a8e7d" />
            </marker>
          </defs>

          {/* Outer module boundary */}
          <rect
            x="184"
            y="18"
            width="764"
            height="514"
            rx="16"
            fill="#E5DFD4"
            stroke="#c9bfae"
            strokeWidth="1.6"
            strokeDasharray="8 6"
          />
          <text
            x="200"
            y="38"
            fill="#57534e"
            fontSize="13.5"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="700"
          >
            module gpio_top (AHB1, pad_io[7:0])
          </text>

          {/* ====== WIRES ====== */}
          {/* AHB write */}
          <g style={{ opacity: wireOpacity(isActive('ahb_wr')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 152 212 L 216 212"
              stroke={
                snapshot.ahb.source === 'isr'
                  ? '#7c3aed'
                  : isActive('ahb_wr')
                    ? '#2563eb'
                    : '#9a8e7d'
              }
              strokeWidth={isActive('ahb_wr') ? 3.8 : 2}
              className={isActive('ahb_wr') ? 'wire-flow' : ''}
              markerEnd={
                snapshot.ahb.source === 'isr'
                  ? 'url(#gArrViolet)'
                  : isActive('ahb_wr')
                    ? 'url(#gArrBlue)'
                    : 'url(#gArrMuted)'
              }
            />
            <text x="184" y="176" textAnchor="middle" fill="#1e3a8a" fontSize="11.5" fontWeight="700" fontFamily="JetBrains Mono">
              hwdata
            </text>
          </g>

          {/* AHB read */}
          <g style={{ opacity: wireOpacity(isActive('ahb_rd')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 216 286 L 152 286"
              stroke={isActive('ahb_rd') ? '#d97706' : '#9a8e7d'}
              strokeWidth={isActive('ahb_rd') ? 3.8 : 2}
              className={isActive('ahb_rd') ? 'wire-flow' : ''}
              markerEnd={isActive('ahb_rd') ? 'url(#gArrAmber)' : 'url(#gArrMuted)'}
            />
            <text x="184" y="324" textAnchor="middle" fill="#92400e" fontSize="11.5" fontWeight="700" fontFamily="JetBrains Mono">
              hrdata
            </text>
          </g>

          {/* regs -> bsrr */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_bsrr')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 448 164 L 496 164 L 496 78 L 548 78"
              fill="none"
              stroke={isActive('regs_to_bsrr') ? '#059669' : '#9a8e7d'}
              strokeWidth={isActive('regs_to_bsrr') ? 3.4 : 1.8}
              className={isActive('regs_to_bsrr') ? 'wire-flow' : ''}
              markerEnd={isActive('regs_to_bsrr') ? 'url(#gArrEmerald)' : 'url(#gArrMuted)'}
            />
            <text x="488" y="69" textAnchor="end" fill="#065f46" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              BS/BR + odr
            </text>
          </g>

          {/* bsrr -> regs */}
          <g style={{ opacity: wireOpacity(isActive('bsrr_to_regs')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 548 122 L 514 122 L 514 198 L 448 198"
              fill="none"
              stroke={isActive('bsrr_to_regs') ? '#ea580c' : '#9a8e7d'}
              strokeWidth={isActive('bsrr_to_regs') ? 3.4 : 1.8}
              className={isActive('bsrr_to_regs') ? 'wire-flow' : ''}
              markerEnd={isActive('bsrr_to_regs') ? 'url(#gArrOrange)' : 'url(#gArrMuted)'}
            />
            <text x="528" y="232" textAnchor="middle" fill="#9a3412" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              odr_next
            </text>
          </g>

          {/* regs -> pad driver */}
          <g style={{ opacity: wireOpacity(isActive('regs_to_pad')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 448 260 L 598 260"
              stroke={isActive('regs_to_pad') ? '#ea580c' : '#9a8e7d'}
              strokeWidth={isActive('regs_to_pad') ? 3.6 : 2}
              className={isActive('regs_to_pad') ? 'wire-flow' : ''}
              markerEnd={isActive('regs_to_pad') ? 'url(#gArrOrange)' : 'url(#gArrMuted)'}
            />
            <text x="523" y="298" textAnchor="middle" fill="#9a3412" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              cfg + ODR[{snapshot.pad.pin}]={snapshot.pad.odrPin}
            </text>
          </g>

          {/* pad_driver <-> external Pad */}
          <g style={{ opacity: wireOpacity(isActive('pad_to_ext') || isActive('ext_to_sync')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 920 272 L 982 272"
              stroke={isHiZ ? '#d97706' : snapshot.pad.padLevel === 'HIGH' ? '#059669' : '#2563eb'}
              strokeWidth="4"
            />
            <text x="951" y="246" textAnchor="middle" fill="#44403c" fontSize="12" fontWeight="700" fontFamily="JetBrains Mono">
              {pinName}
            </text>
          </g>

          {/* External pad -> gpio_input_sync */}
          <g style={{ opacity: wireOpacity(isActive('ext_to_sync')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 966 272 L 966 454 L 864 454"
              fill="none"
              stroke={isActive('ext_to_sync') ? '#059669' : '#9a8e7d'}
              strokeWidth={isActive('ext_to_sync') ? 3.5 : 2}
              className={isActive('ext_to_sync') ? 'wire-flow' : ''}
              markerEnd={isActive('ext_to_sync') ? 'url(#gArrEmerald)' : 'url(#gArrMuted)'}
            />
            <text x="915" y="488" textAnchor="middle" fill="#065f46" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono">
              pad_in
            </text>
          </g>

          {/* gpio_input_sync -> gpio_regs */}
          <g style={{ opacity: wireOpacity(isActive('sync_to_regs')), transition: 'opacity 200ms ease' }}>
            <path
              d="M 496 454 L 332 454 L 332 354"
              fill="none"
              stroke={isActive('sync_to_regs') ? '#059669' : '#9a8e7d'}
              strokeWidth={isActive('sync_to_regs') ? 3.5 : 2}
              className={isActive('sync_to_regs') ? 'wire-flow' : ''}
              markerEnd={isActive('sync_to_regs') ? 'url(#gArrEmerald)' : 'url(#gArrMuted)'}
            />
            <text x="414" y="490" textAnchor="middle" fill="#065f46" fontSize="11.5" fontWeight="700" fontFamily="JetBrains Mono">
              idr_sync={toHex8(snapshot.sync.idrByte)}
            </text>
          </g>

          {/* ====== BLOCKS ====== */}

          {/* 1. CPU / AHB1 Master */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('cpu_ahb'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('cpu_ahb') ? 'url(#gpioGlow)' : undefined}
            onClick={() => handleSelectBlock('cpu_ahb')}
          >
            <rect
              x="14"
              y="156"
              width="138"
              height="190"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('cpu_ahb', snapshot.ahb.source === 'isr' ? '#7c3aed' : '#2563eb')}
              strokeWidth={blockStrokeW('cpu_ahb')}
            />
            <text x="83" y="185" textAnchor="middle" fill="#1c1917" fontSize="15" fontWeight="700">
              CPU / ISR
            </text>
            <text x="83" y="204" textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono">
              AHB1 Master
            </text>
            <rect x="26" y="218" width="114" height="50" rx="7" fill="#EBE5DC" stroke="#d2c8b8" />
            <text
              x="83"
              y="238"
              textAnchor="middle"
              fill={
                snapshot.ahb.source === 'isr'
                  ? '#6d28d9'
                  : snapshot.ahb.active
                    ? '#1d4ed8'
                    : '#57534e'
              }
              fontSize="11.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {snapshot.ahb.active
                ? `${snapshot.ahb.source === 'isr' ? 'ISR' : 'CPU'} ${snapshot.ahb.write ? 'WR' : 'RD'}`
                : 'AHB IDLE'}
            </text>
            <text x="83" y="257" textAnchor="middle" fill="#1c1917" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.ahb.active ? `0x${snapshot.ahb.addr.toString(16).toUpperCase().padStart(2, '0')}` : '—'}
            </text>
            <rect
              x="26"
              y="280"
              width="114"
              height="48"
              rx="7"
              fill={
                snapshot.race.lostUpdate || snapshot.lock.writeRejected
                  ? '#ffe4e6'
                  : snapshot.race.bothPreserved
                    ? '#d1fae5'
                    : '#EBE5DC'
              }
              stroke={
                snapshot.race.lostUpdate || snapshot.lock.writeRejected
                  ? '#e11d48'
                  : snapshot.race.bothPreserved
                    ? '#059669'
                    : '#d2c8b8'
              }
            />
            <text
              x="83"
              y="301"
              textAnchor="middle"
              fill={
                snapshot.race.lostUpdate || snapshot.lock.writeRejected
                  ? '#9f1239'
                  : snapshot.race.bothPreserved
                    ? '#065f46'
                    : '#57534e'
              }
              fontSize="10.5"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {snapshot.race.lostUpdate
                ? 'RACE: LOST!'
                : snapshot.race.bothPreserved
                  ? 'ATOMIC SAFE'
                  : snapshot.lock.writeRejected
                    ? 'WR BLOCKED'
                    : `PA${snapshot.race.isrPin}: ISR`}
            </text>
            <text x="83" y="317" textAnchor="middle" fill="#57534e" fontSize="10" fontFamily="JetBrains Mono">
              {snapshot.race.cpuCachedOdr !== null
                ? `tmp=${toHex8(snapshot.race.cpuCachedOdr)}`
                : '1-cycle AHB'}
            </text>
          </g>

          {/* 2. gpio_regs */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('gpio_regs'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('gpio_regs') ? 'url(#gpioGlow)' : undefined}
            onClick={() => handleSelectBlock('gpio_regs')}
          >
            <rect
              x="216"
              y="132"
              width="232"
              height="222"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('gpio_regs', snapshot.lock.writeRejected ? '#e11d48' : '#ea580c')}
              strokeWidth={blockStrokeW('gpio_regs')}
            />
            <text x="332" y="159" textAnchor="middle" fill="#1c1917" fontSize="15.5" fontFamily="JetBrains Mono" fontWeight="700">
              gpio_regs
            </text>
            <text x="332" y="177" textAnchor="middle" fill="#57534e" fontSize="10.5" fontFamily="JetBrains Mono">
              GPIOA (0x40020000)
            </text>

            <rect x="232" y="189" width="200" height="24" rx="5" fill="#EBE5DC" stroke="#d2c8b8" />
            <text x="242" y="205" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">MODER</text>
            <text x="422" y="205" textAnchor="end" fill={snapshot.lock.locked ? '#6d28d9' : '#1c1917'} fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.lock.locked ? '🔒 ' : ''}{toHex16(snapshot.regs.MODER)}
            </text>

            <rect x="232" y="218" width="200" height="24" rx="5" fill="#EBE5DC" stroke="#d2c8b8" />
            <text x="242" y="234" fill="#57534e" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">OT/PUPD</text>
            <text x="422" y="234" textAnchor="end" fill="#1c1917" fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              {toHex8(snapshot.regs.OTYPER)} / {toHex16(snapshot.regs.PUPDR)}
            </text>

            <rect x="232" y="247" width="200" height="30" rx="6" fill="#fdebd6" stroke="#fb923c" />
            <text x="242" y="267" fill="#9a3412" fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">ODR</text>
            <text x="422" y="267" textAnchor="end" fill="#1c1917" fontSize="13.5" fontFamily="JetBrains Mono" fontWeight="700">
              {toHex8(snapshot.regs.ODR)}
            </text>

            <rect x="232" y="282" width="200" height="28" rx="6" fill="#d1fae5" stroke="#34d399" />
            <text x="242" y="301" fill="#065f46" fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">IDR (RO)</text>
            <text x="422" y="301" textAnchor="end" fill="#1c1917" fontSize="13" fontFamily="JetBrains Mono" fontWeight="700">
              {toHex8(snapshot.regs.IDR)}
            </text>

            <rect
              x="232"
              y="316"
              width="200"
              height="26"
              rx="6"
              fill={snapshot.lock.locked ? '#ede9fe' : '#EBE5DC'}
              stroke={snapshot.lock.locked ? '#7c3aed' : '#d2c8b8'}
            />
            <text x="332" y="334" textAnchor="middle" fill={snapshot.lock.locked ? '#4c1d95' : '#57534e'} fontSize="11" fontFamily="JetBrains Mono" fontWeight="700">
              LCKR: {snapshot.lock.locked ? 'LOCKED (LCKK=1)' : `STEP ${snapshot.lock.step}/4`}
            </text>
          </g>

          {/* Floating callout above gpio_regs */}
          {callout && (
            <g filter="url(#gpioTokShadow)">
              <rect
                x="212"
                y="84"
                width="240"
                height="30"
                rx="15"
                fill={callout.bg}
                stroke={callout.stroke}
                strokeWidth="2"
              />
              <text x="332" y="104" textAnchor="middle" fill={callout.color} fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">
                {callout.text}
              </text>
            </g>
          )}

          {/* 3. gpio_bsrr_logic */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('gpio_bsrr_logic'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('gpio_bsrr_logic') ? 'url(#gpioGlow)' : undefined}
            onClick={() => handleSelectBlock('gpio_bsrr_logic')}
          >
            <rect
              x="548"
              y="44"
              width="256"
              height="100"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('gpio_bsrr_logic', '#059669')}
              strokeWidth={blockStrokeW('gpio_bsrr_logic')}
            />
            <text x="676" y="70" textAnchor="middle" fill="#065f46" fontSize="14.5" fontFamily="JetBrains Mono" fontWeight="700">
              gpio_bsrr_logic
            </text>
            <text x="676" y="88" textAnchor="middle" fill="#44403c" fontSize="11" fontFamily="JetBrains Mono">
              odr_next = (odr &amp; ~BR) | BS
            </text>
            <rect
              x="564"
              y="98"
              width="224"
              height="34"
              rx="6"
              fill={snapshot.bsrr.priorityConflict ? '#fef3c7' : '#EBE5DC'}
              stroke={snapshot.bsrr.priorityConflict ? '#d97706' : '#d2c8b8'}
            />
            <text
              x="676"
              y="119"
              textAnchor="middle"
              fill={snapshot.bsrr.priorityConflict ? '#78350f' : '#1c1917'}
              fontSize="11"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              BS={toHex8(snapshot.bsrr.bsMask)} · BR={toHex8(snapshot.bsrr.brMask)}
              {snapshot.bsrr.priorityConflict ? ' ★ BS WINS' : ''}
            </text>
          </g>

          {/* 4. gpio_pad_driver — LIVE P-MOS / N-MOS + Pull-Up / Pull-Down Stage */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('gpio_pad_driver'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('gpio_pad_driver') ? 'url(#gpioGlow)' : undefined}
            onClick={() => handleSelectBlock('gpio_pad_driver')}
          >
            <rect
              x="598"
              y="168"
              width="322"
              height="208"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('gpio_pad_driver', '#ea580c')}
              strokeWidth={blockStrokeW('gpio_pad_driver')}
            />
            <text x="614" y="193" fill="#1c1917" fontSize="14.5" fontFamily="JetBrains Mono" fontWeight="700">
              gpio_pad_driver
            </text>
            <rect x="810" y="176" width="96" height="22" rx="5" fill="#E5DFD4" stroke="#c9bfae" />
            <text x="858" y="191" textAnchor="middle" fill="#44403c" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
              {mode === 'pp' ? 'Push-Pull' : mode === 'od' ? 'Open-Drain' : 'Input Hi-Z'}
            </text>

            {/* VDD Rail */}
            <line x1="690" y1="210" x2="870" y2="210" stroke="#e11d48" strokeWidth="2.6" />
            <text x="680" y="214" textAnchor="end" fill="#9f1239" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
              VDD
            </text>

            {/* P-MOS Transistor Stage */}
            <line x1="726" y1="210" x2="726" y2="226" stroke={pmosActive ? '#059669' : '#9a8e7d'} strokeWidth={pmosActive ? 3.5 : 1.8} />
            <rect
              x="676"
              y="226"
              width="100"
              height="32"
              rx="6"
              fill={pmosActive ? '#d1fae5' : '#EBE5DC'}
              stroke={pmosActive ? '#059669' : '#c9bfae'}
              strokeWidth={pmosActive ? 2.4 : 1.4}
              strokeDasharray={mode === 'od' ? '4 3' : undefined}
            />
            <text x="726" y="246" textAnchor="middle" fill={pmosActive ? '#064e3b' : '#57534e'} fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              P-MOS {pmosActive ? 'ON' : 'OFF'}
            </text>
            <line x1="726" y1="258" x2="726" y2="272" stroke={pmosActive ? '#059669' : '#9a8e7d'} strokeWidth={pmosActive ? 3.5 : 1.8} />

            {/* Output Summing Node */}
            <line x1="726" y1="272" x2="920" y2="272" stroke={isHiZ ? '#d97706' : snapshot.pad.padLevel === 'HIGH' ? '#059669' : '#2563eb'} strokeWidth="3.2" />
            <circle cx="726" cy="272" r="4.5" fill="#1c1917" />

            {/* N-MOS Transistor Stage */}
            <line x1="726" y1="272" x2="726" y2="288" stroke={nmosActive ? '#2563eb' : '#9a8e7d'} strokeWidth={nmosActive ? 3.5 : 1.8} />
            <rect
              x="676"
              y="288"
              width="100"
              height="32"
              rx="6"
              fill={nmosActive ? '#dbeafe' : '#EBE5DC'}
              stroke={nmosActive ? '#2563eb' : '#c9bfae'}
              strokeWidth={nmosActive ? 2.4 : 1.4}
            />
            <text x="726" y="308" textAnchor="middle" fill={nmosActive ? '#1e3a8a' : '#57534e'} fontSize="11.5" fontFamily="JetBrains Mono" fontWeight="700">
              N-MOS {nmosActive ? 'ON' : 'OFF'}
            </text>
            <line x1="726" y1="320" x2="726" y2="338" stroke={nmosActive ? '#2563eb' : '#9a8e7d'} strokeWidth={nmosActive ? 3.5 : 1.8} />

            {/* Pull-Up Resistor (right branch to VDD) */}
            <line x1="842" y1="210" x2="842" y2="220" stroke={pullUpActive ? '#059669' : '#bdb2a2'} strokeWidth={pullUpActive ? 2.6 : 1.5} />
            <polyline
              points="842,220 834,225 850,231 834,237 850,243 834,249 842,254"
              fill="none"
              stroke={pullUpActive ? '#059669' : '#bdb2a2'}
              strokeWidth={pullUpActive ? 2.5 : 1.5}
            />
            <line x1="842" y1="254" x2="842" y2="272" stroke={pullUpActive ? '#059669' : '#bdb2a2'} strokeWidth={pullUpActive ? 2.6 : 1.5} strokeDasharray={pullUpActive ? undefined : '3 3'} />
            <text x="860" y="242" fill={pullUpActive ? '#065f46' : '#78716c'} fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
              R_PU {pullUpActive ? 'ON' : ''}
            </text>

            {/* Pull-Down Resistor (right branch to GND) */}
            <line x1="842" y1="272" x2="842" y2="290" stroke={pullDownActive ? '#2563eb' : '#bdb2a2'} strokeWidth={pullDownActive ? 2.6 : 1.5} strokeDasharray={pullDownActive ? undefined : '3 3'} />
            <polyline
              points="842,290 834,295 850,301 834,307 850,313 834,319 842,324"
              fill="none"
              stroke={pullDownActive ? '#2563eb' : '#bdb2a2'}
              strokeWidth={pullDownActive ? 2.5 : 1.5}
            />
            <line x1="842" y1="324" x2="842" y2="338" stroke={pullDownActive ? '#2563eb' : '#bdb2a2'} strokeWidth={pullDownActive ? 2.6 : 1.5} />
            <text x="860" y="312" fill={pullDownActive ? '#1e3a8a' : '#78716c'} fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
              R_PD {pullDownActive ? 'ON' : ''}
            </text>

            {/* GND Rail */}
            <line x1="690" y1="338" x2="870" y2="338" stroke="#57534e" strokeWidth="2.6" />
            <text x="680" y="342" textAnchor="end" fill="#44403c" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
              GND
            </text>
            <line x1="714" y1="344" x2="738" y2="344" stroke="#57534e" strokeWidth="2" />
            <line x1="720" y1="349" x2="732" y2="349" stroke="#57534e" strokeWidth="1.6" />

            {/* Driver status footer */}
            <text x="759" y="366" textAnchor="middle" fill="#44403c" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
              {mode === 'od' ? 'P-MOS disabled (Open-Drain)' : `Output Drive: ${snapshot.pad.padLevel}`}
            </text>
          </g>

          {/* 5. gpio_input_sync — Schmitt Trigger + 2-FF Synchronizer */}
          <g
            className="cursor-pointer"
            style={{ opacity: blockOpacity('gpio_input_sync'), transition: 'opacity 200ms ease' }}
            filter={activeBlocks.has('gpio_input_sync') ? 'url(#gpioGlow)' : undefined}
            onClick={() => handleSelectBlock('gpio_input_sync')}
          >
            <rect
              x="496"
              y="398"
              width="368"
              height="112"
              rx="12"
              fill="#F3EFE8"
              stroke={blockBorder('gpio_input_sync', '#059669')}
              strokeWidth={blockStrokeW('gpio_input_sync')}
            />
            <text x="680" y="421" textAnchor="middle" fill="#065f46" fontSize="13.5" fontFamily="JetBrains Mono" fontWeight="700">
              gpio_input_sync (Schmitt Trigger → 2-FF CDC Sync → IDR)
            </text>

            {/* FF2 (left, drives IDR) */}
            <rect
              x="516"
              y="436"
              width="86"
              height="56"
              rx="7"
              fill={snapshot.sync.ff2 ? '#d1fae5' : '#EBE5DC'}
              stroke="#059669"
              strokeWidth="1.8"
            />
            <text x="559" y="454" textAnchor="middle" fill="#065f46" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">FF2 (IDR)</text>
            <text x="559" y="479" textAnchor="middle" fill="#1c1917" fontSize="18" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.sync.ff2}
            </text>

            {/* Arrow FF1 -> FF2 */}
            <line x1="644" y1="464" x2="602" y2="464" stroke="#059669" strokeWidth="2.4" markerEnd="url(#gArrEmerald)" />

            {/* FF1 (middle) */}
            <rect
              x="644"
              y="436"
              width="86"
              height="56"
              rx="7"
              fill={snapshot.sync.ff1 ? '#fdebd6' : '#EBE5DC'}
              stroke={snapshot.sync.isSyncing ? '#ea580c' : '#059669'}
              strokeWidth={snapshot.sync.isSyncing ? 2.4 : 1.8}
            />
            <text x="687" y="454" textAnchor="middle" fill="#9a3412" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">FF1</text>
            <text x="687" y="479" textAnchor="middle" fill="#1c1917" fontSize="18" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.sync.ff1}
            </text>

            {/* Arrow Schmitt -> FF1 */}
            <line x1="772" y1="464" x2="730" y2="464" stroke="#059669" strokeWidth="2.4" markerEnd="url(#gArrEmerald)" />

            {/* Schmitt Trigger triangle (right) */}
            <polygon
              points="844,436 844,492 772,464"
              fill="#E5DFD4"
              stroke="#059669"
              strokeWidth="2"
            />
            <polyline
              points="828,472 818,472 812,456 802,456"
              fill="none"
              stroke="#065f46"
              strokeWidth="1.8"
            />
            <text x="822" y="446" textAnchor="middle" fill="#065f46" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.pad.schmittIn}
            </text>
          </g>

          {/* External Physical Pad PAx */}
          <g>
            <rect
              x="982"
              y="224"
              width="120"
              height="96"
              rx="12"
              fill={padFill}
              stroke={padStroke}
              strokeWidth="2.8"
            />
            <text x="1042" y="252" textAnchor="middle" fill="#1c1917" fontSize="15" fontFamily="JetBrains Mono" fontWeight="700">
              PAD {pinName}
            </text>
            <text
              x="1042"
              y="282"
              textAnchor="middle"
              fill={
                snapshot.pad.padLevel === 'HIGH'
                  ? '#065f46'
                  : snapshot.pad.padLevel === 'LOW'
                    ? '#1e3a8a'
                    : '#78350f'
              }
              fontSize="20"
              fontFamily="JetBrains Mono"
              fontWeight="700"
            >
              {snapshot.pad.padLevel}
            </text>
            <text x="1042" y="304" textAnchor="middle" fill="#57534e" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="600">
              {snapshot.pad.extDrive !== null
                ? 'EXT DRIVE'
                : isHiZ
                  ? 'FLOATING'
                  : pullUpActive && !pmosActive
                    ? 'WEAK PU'
                    : pullDownActive && !nmosActive
                      ? 'WEAK PD'
                      : 'ACTIVE DRV'}
            </text>
          </g>

          {/* ====== LIVE MOVING TOKENS ====== */}
          {isActive('ahb_wr') && (
            <g transform={`translate(${ahbWrTok.x}, ${ahbWrTok.y})`} filter="url(#gpioTokShadow)">
              <rect
                x="-28"
                y="-11"
                width="56"
                height="22"
                rx="11"
                fill={snapshot.ahb.source === 'isr' ? '#7c3aed' : '#2563eb'}
                stroke="#f3efe8"
                strokeWidth="1.8"
              />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                {snapshot.ahb.wdata > 0xffff ? toHex32(snapshot.ahb.wdata).slice(0, 6) : toHex8(snapshot.ahb.wdata)}
              </text>
            </g>
          )}

          {isActive('ahb_rd') && (
            <g transform={`translate(${ahbRdTok.x}, ${ahbRdTok.y})`} filter="url(#gpioTokShadow)">
              <rect x="-26" y="-11" width="52" height="22" rx="11" fill="#d97706" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                {toHex8(snapshot.ahb.rdata)}
              </text>
            </g>
          )}

          {isActive('regs_to_bsrr') && (
            <g transform={`translate(${regsBsrrTok.x}, ${regsBsrrTok.y})`} filter="url(#gpioTokShadow)">
              <rect x="-24" y="-11" width="48" height="22" rx="11" fill="#059669" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="10" fontFamily="JetBrains Mono" fontWeight="700">
                BS/BR
              </text>
            </g>
          )}

          {isActive('bsrr_to_regs') && (
            <g transform={`translate(${bsrrOutTok.x}, ${bsrrOutTok.y})`} filter="url(#gpioTokShadow)">
              <rect x="-26" y="-11" width="52" height="22" rx="11" fill="#ea580c" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                {toHex8(snapshot.regs.ODR)}
              </text>
            </g>
          )}

          {isActive('regs_to_pad') && (
            <g transform={`translate(${regPadTok.x}, ${regPadTok.y})`} filter="url(#gpioTokShadow)">
              <rect x="-24" y="-11" width="48" height="22" rx="11" fill="#ea580c" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                OD={snapshot.pad.odrPin}
              </text>
            </g>
          )}

          {isActive('ext_to_sync') && (
            <g transform={`translate(${extSyncTok.x}, ${extSyncTok.y})`} filter="url(#gpioTokShadow)">
              <rect x="-24" y="-11" width="48" height="22" rx="11" fill="#059669" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                in={snapshot.pad.schmittIn}
              </text>
            </g>
          )}

          {isActive('sync_to_regs') && (
            <g transform={`translate(${syncRegTok.x}, ${syncRegTok.y})`} filter="url(#gpioTokShadow)">
              <rect x="-26" y="-11" width="52" height="22" rx="11" fill="#059669" stroke="#f3efe8" strokeWidth="1.8" />
              <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontFamily="JetBrains Mono" fontWeight="700">
                {toHex8(snapshot.sync.idrByte)}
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
              ) : snapshot.lock.locked && selectedBlock === 'gpio_regs' ? (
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
              {portsExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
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
            <p className="text-xs text-stone-700 leading-relaxed">{tr(blockDef.summary, locale)}</p>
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
