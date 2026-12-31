import type { BiText } from '../../platform/i18n';
import type { PhaseSpan, SimEvent } from '../../platform/types';
import { C_DRIVER_CODE, findLineRange, FLASH_HDL_MODULES, type LineRange } from './hdl';
import type { FlashHdlModuleId } from './ports';
import {
  FLASH_ACR_ICEN,
  FLASH_ACR_PRFTEN,
  FLASH_BAD_KEY,
  FLASH_CR_EOPIE,
  FLASH_CR_ERRIE,
  FLASH_CR_LOCK,
  FLASH_CR_PG,
  FLASH_CR_RESET,
  FLASH_CR_SER,
  FLASH_CR_SNB_SHIFT,
  FLASH_CR_STRT,
  FLASH_KEY1,
  FLASH_KEY2,
  FLASH_OPTCR_NWRP_SHIFT,
  FLASH_OPTCR_RESET,
  FLASH_R_BASE,
  FLASH_SECTOR_ADDRS,
  FLASH_SR_BSY,
  FLASH_SR_EOP,
  FLASH_SR_PGPERR,
  FLASH_SR_WRPERR,
  toHex32,
  type FlashRegisterId,
} from './registers';

export type FlashOperation = 'read' | 'erase' | 'program' | 'erase_program';
export type FlashWaitStates = 0 | 1 | 2 | 3;
export type FlashSector = 0 | 1 | 2 | 3;
export type FlashProgramWord = 0xcafebabe | 0xa5a55a5a | 0x12345678;
export type FlashScenario = 'normal' | 'bad_key' | 'wrperr' | 'bit_error';
export type FlashUnlockState = 'LOCKED' | 'KEY1_OK' | 'UNLOCKED' | 'HARD_LOCK';
export type FlashProgState = 'ST_IDLE' | 'ST_ERASE_PUMP' | 'ST_PROG_PULSE' | 'ST_EOP' | 'ST_ERR_ABORT';
export type RegisterAccessKind = 'none' | 'cpu_write' | 'cpu_read' | 'hw_prog' | 'hw_err' | 'reset';

export type FlashWireId =
  | 'ahb_cmd'
  | 'ahb_rdata'
  | 'ahb_hready'
  | 'regs_to_unlock'
  | 'unlock_to_regs'
  | 'regs_to_prog'
  | 'prog_to_regs'
  | 'regs_to_array_ws'
  | 'prog_to_array'
  | 'array_to_prog_old'
  | 'irq_line';

export interface FlashSimConfig {
  operation: FlashOperation;
  waitStates: FlashWaitStates;
  sector: FlashSector;
  programWord: FlashProgramWord;
  scenario: FlashScenario;
}

export const DEFAULT_FLASH_CONFIG: FlashSimConfig = {
  operation: 'erase_program',
  waitStates: 2,
  sector: 2,
  programWord: 0xcafebabe,
  scenario: 'normal',
};

export interface FlashRegValues {
  ACR: number;
  KEYR: number;
  SR: number;
  CR: number;
  OPTCR: number;
}

export interface FlashSnapshot {
  tick: number;
  phaseId: string;
  phaseLabel: BiText;
  bitTime: number;
  regs: FlashRegValues;
  prevRegs: FlashRegValues;
  activeRegister: FlashRegisterId;
  registerAccess: RegisterAccessKind;
  ahb: {
    active: boolean;
    hwrite: 0 | 1;
    haddr: number;
    hwdata: number;
    hrdata: number;
    hready: 0 | 1;
    isStall: boolean;
    wsIndex: number;
    wsTotal: number;
  };
  unlock: {
    state: FlashUnlockState;
    locked: 0 | 1;
    lastKey: number;
  };
  prog: {
    state: FlashProgState;
    hvPumpEn: 0 | 1;
    progressPct: number;
    targetSector: FlashSector;
    arrErase: 0 | 1;
    arrProg: 0 | 1;
  };
  sectors: [number, number, number, number];
  irq: 0 | 1;
  activeWires: FlashWireId[];
  cDriverRange: LineRange;
  hdlFocus: {
    moduleId: FlashHdlModuleId;
    range: LineRange;
  };
  headline: BiText;
  detail: BiText;
}

export interface FlashSimulationResult {
  config: FlashSimConfig;
  effectiveSector: FlashSector;
  snapshots: FlashSnapshot[];
  phases: PhaseSpan[];
  events: SimEvent[];
}

function cloneRegs(r: FlashRegValues): FlashRegValues {
  return { ...r };
}

function isSectorProtected(optcr: number, sector: FlashSector): boolean {
  return ((optcr >>> (FLASH_OPTCR_NWRP_SHIFT + sector)) & 1) === 0;
}

function computeIrq(sr: number, cr: number): 0 | 1 {
  const eopie = (cr & FLASH_CR_EOPIE) !== 0;
  const errie = (cr & FLASH_CR_ERRIE) !== 0;
  const eop = (sr & FLASH_SR_EOP) !== 0;
  const err = (sr & (FLASH_SR_WRPERR | FLASH_SR_PGPERR)) !== 0;
  return (eopie && eop) || (errie && err) ? 1 : 0;
}

// Precompute source line ranges directly from source strings
const C_LINES = {
  reset: findLineRange(C_DRIVER_CODE, '1. Reset state'),
  acr: findLineRange(C_DRIVER_CODE, 'FLASH->ACR ='),
  key1: findLineRange(C_DRIVER_CODE, 'FLASH->KEYR = FLASH_KEY1'),
  key2: findLineRange(C_DRIVER_CODE, 'FLASH->KEYR = FLASH_KEY2'),
  crIe: findLineRange(C_DRIVER_CODE, 'FLASH->CR |= FLASH_CR_EOPIE'),
  eraseCmd: findLineRange(C_DRIVER_CODE, 'FLASH->CR |= FLASH_CR_SER'),
  erasePoll: findLineRange(C_DRIVER_CODE, 'while (FLASH->SR & FLASH_SR_BSY)', 'HV pump active'),
  eraseClr: findLineRange(C_DRIVER_CODE, 'FLASH->SR = FLASH_SR_EOP;              /* Write 1'),
  progCmd: findLineRange(C_DRIVER_CODE, 'FLASH->CR = (FLASH->CR & ~FLASH_CR_SER)', '*(volatile uint32_t *)(0x08000000UL + sector * 0x4000UL) = word'),
  progPoll: findLineRange(C_DRIVER_CODE, '6. Word Program', 'while (FLASH->SR & FLASH_SR_BSY)'),
  progClr: findLineRange(C_DRIVER_CODE, 'Clear EOP or error flag'),
  readVerify: findLineRange(C_DRIVER_CODE, 'uint32_t verify ='),
  relock: findLineRange(C_DRIVER_CODE, 'FLASH->CR |= FLASH_CR_LOCK'),
};

const HDL_RANGES: Record<string, { moduleId: FlashHdlModuleId; range: LineRange }> = {
  regsReset: {
    moduleId: 'flash_regs',
    range: findLineRange(FLASH_HDL_MODULES.flash_regs.code, 'if (!hresetn_i) begin', 'pgaerr_q <= 1\'b0'),
  },
  regsAcr: {
    moduleId: 'flash_regs',
    range: findLineRange(FLASH_HDL_MODULES.flash_regs.code, 'ADDR_ACR: acr_q'),
  },
  regsSrClear: {
    moduleId: 'flash_regs',
    range: findLineRange(FLASH_HDL_MODULES.flash_regs.code, 'RC_W1: writing 1 clears', 'if (hwdata_i[6])'),
  },
  regsCrWr: {
    moduleId: 'flash_regs',
    range: findLineRange(FLASH_HDL_MODULES.flash_regs.code, 'ADDR_CR: if (!locked_i)'),
  },
  regsIrq: {
    moduleId: 'flash_regs',
    range: findLineRange(FLASH_HDL_MODULES.flash_regs.code, 'assign irq_o ='),
  },
  unlockKey1: {
    moduleId: 'flash_unlock_fsm',
    range: findLineRange(FLASH_HDL_MODULES.flash_unlock_fsm.code, 'ST_LOCKED: begin', 'ST_KEY1_OK'),
  },
  unlockKey2: {
    moduleId: 'flash_unlock_fsm',
    range: findLineRange(FLASH_HDL_MODULES.flash_unlock_fsm.code, 'ST_KEY1_OK: begin', 'ST_UNLOCKED'),
  },
  unlockHardLock: {
    moduleId: 'flash_unlock_fsm',
    range: findLineRange(FLASH_HDL_MODULES.flash_unlock_fsm.code, 'ST_HARD_LOCK: begin', 'Latched until system reset'),
  },
  unlockRelock: {
    moduleId: 'flash_unlock_fsm',
    range: findLineRange(FLASH_HDL_MODULES.flash_unlock_fsm.code, 'ST_UNLOCKED: begin', 'if (relock_i)'),
  },
  progWrpCheck: {
    moduleId: 'flash_prog_fsm',
    range: findLineRange(FLASH_HDL_MODULES.flash_prog_fsm.code, 'if (sector_protected) begin wrperr_o'),
  },
  progBitCheck: {
    moduleId: 'flash_prog_fsm',
    range: findLineRange(FLASH_HDL_MODULES.flash_prog_fsm.code, 'else if (illegal_0to1)'),
  },
  progErasePump: {
    moduleId: 'flash_prog_fsm',
    range: findLineRange(FLASH_HDL_MODULES.flash_prog_fsm.code, 'ST_ERASE_PUMP: begin', 'cnt_q <= cnt_q + 4\'d1'),
  },
  progPulse: {
    moduleId: 'flash_prog_fsm',
    range: findLineRange(FLASH_HDL_MODULES.flash_prog_fsm.code, 'ST_PROG_PULSE: begin', 'cnt_q <= cnt_q + 4\'d1'),
  },
  arrayRead: {
    moduleId: 'flash_array_model',
    range: findLineRange(FLASH_HDL_MODULES.flash_array_model.code, 'Wait-state stall counter', 'ws_cnt_q <= 3\'d0'),
  },
  arrayWrite: {
    moduleId: 'flash_array_model',
    range: findLineRange(FLASH_HDL_MODULES.flash_array_model.code, 'NOR Flash physics:', 'sector_q[sector_i] & prog_word_i'),
  },
};

export function simulateFlash(config: FlashSimConfig): FlashSimulationResult {
  const effectiveSector: FlashSector = config.scenario === 'wrperr' ? 0 : config.sector;
  const sectorAddr = FLASH_SECTOR_ADDRS[effectiveSector];
  const targetAcr = (config.waitStates | FLASH_ACR_PRFTEN | FLASH_ACR_ICEN) >>> 0;

  // Initial NOR Flash array: Sector 0 protected bootloader, Sector 2 has 0-bits for bit_error demo
  const sectors: [number, number, number, number] = [
    0x08001234,
    0x55aa00ff,
    0x12003400,
    0x20004000,
  ];
  // In normal program-only mode, target writable sector starts already erased (0xFFFFFFFF)
  if (
    config.operation === 'program' &&
    config.scenario === 'normal' &&
    effectiveSector !== 0
  ) {
    sectors[effectiveSector] = 0xffffffff;
  }

  let regs: FlashRegValues = {
    ACR: 0x00000000,
    KEYR: 0x00000000,
    SR: 0x00000000,
    CR: FLASH_CR_RESET,
    OPTCR: FLASH_OPTCR_RESET,
  };

  let unlockState: FlashUnlockState = 'LOCKED';
  let lastKey = 0;

  const snapshots: FlashSnapshot[] = [];
  const phases: PhaseSpan[] = [];
  const events: SimEvent[] = [];
  let currentPhase: PhaseSpan | null = null;

  const closePhase = () => {
    if (currentPhase) {
      currentPhase.endTick = snapshots.length - 1;
      phases.push(currentPhase);
      currentPhase = null;
    }
  };

  const startPhase = (id: string, label: BiText, shortLabel: string, color: string) => {
    closePhase();
    currentPhase = {
      id,
      label,
      shortLabel,
      startTick: snapshots.length,
      endTick: snapshots.length,
      color,
    };
  };

  const pushEvent = (
    id: string,
    category: SimEvent['category'],
    shortLabel: BiText,
    description: BiText,
    register?: string,
    delta?: string,
  ) => {
    events.push({
      id,
      tick: snapshots.length,
      category,
      shortLabel,
      register,
      delta,
      description,
    });
  };

  const pushSnap = (
    opts: Omit<FlashSnapshot, 'tick' | 'phaseId' | 'phaseLabel' | 'bitTime' | 'irq' | 'sectors'>,
  ) => {
    const phase = currentPhase!;
    const tick = snapshots.length;
    const irq = computeIrq(opts.regs.SR, opts.regs.CR);
    snapshots.push({
      ...opts,
      tick,
      phaseId: phase.id,
      phaseLabel: phase.label,
      bitTime: tick,
      irq,
      sectors: [sectors[0], sectors[1], sectors[2], sectors[3]],
    });
  };

  const idleAhb = {
    active: false,
    hwrite: 0 as const,
    haddr: 0,
    hwdata: 0,
    hrdata: 0,
    hready: 1 as const,
    isStall: false,
    wsIndex: 0,
    wsTotal: config.waitStates,
  };

  const runReadPhase = (phaseLabelVi: string, phaseLabelEn: string) => {
    startPhase(
      'ahb_read',
      { vi: phaseLabelVi, en: phaseLabelEn },
      `RD ${config.waitStates}WS`,
      '#0ea5e9',
    );
    pushEvent(
      `ev_rd_${snapshots.length}`,
      'cpu',
      { vi: `RD S${effectiveSector} (${config.waitStates}WS)`, en: `RD S${effectiveSector} (${config.waitStates}WS)` },
      {
        vi: `CPU đọc ${toHex32(sectorAddr)} — AHB chèn đúng ${config.waitStates} chu kỳ stall (HREADY=0) trước khi trả ${toHex32(sectors[effectiveSector])}.`,
        en: `CPU reads ${toHex32(sectorAddr)} — AHB stalls HREADY=0 for exactly ${config.waitStates} cycles before returning ${toHex32(sectors[effectiveSector])}.`,
      },
      'ACR',
      `LAT=${config.waitStates}`,
    );

    // Wait-state stall ticks: exactly config.waitStates ticks with hready=0
    for (let ws = 0; ws < config.waitStates; ws++) {
      const prev = cloneRegs(regs);
      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: 'ACR',
        registerAccess: 'cpu_read',
        ahb: {
          active: true,
          hwrite: 0,
          haddr: sectorAddr,
          hwdata: 0,
          hrdata: 0,
          hready: 0,
          isStall: true,
          wsIndex: ws + 1,
          wsTotal: config.waitStates,
        },
        unlock: { state: unlockState, locked: unlockState === 'UNLOCKED' ? 0 : 1, lastKey },
        prog: {
          state: 'ST_IDLE',
          hvPumpEn: 0,
          progressPct: 0,
          targetSector: effectiveSector,
          arrErase: 0,
          arrProg: 0,
        },
        activeWires: ['ahb_cmd', 'ahb_hready', 'regs_to_array_ws'],
        cDriverRange: C_LINES.readVerify,
        hdlFocus: HDL_RANGES.arrayRead,
        headline: {
          vi: `AHB Read Stall — Wait State ${ws + 1}/${config.waitStates} (HREADY=0)`,
          en: `AHB Read Stall — Wait State ${ws + 1}/${config.waitStates} (HREADY=0)`,
        },
        detail: {
          vi: `Mảng NOR Flash chưa đọc kịp ở tần số cao; controller kéo HREADY=0 để giữ CPU chờ tại ${toHex32(sectorAddr)}.`,
          en: `NOR Flash access latency in progress; controller holds HREADY=0 to stall CPU at ${toHex32(sectorAddr)}.`,
        },
      });
    }

    // Response tick: hready=1 with valid hrdata
    const prev = cloneRegs(regs);
    const wordVal = sectors[effectiveSector];
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'ACR',
      registerAccess: 'cpu_read',
      ahb: {
        active: true,
        hwrite: 0,
        haddr: sectorAddr,
        hwdata: 0,
        hrdata: wordVal,
        hready: 1,
        isStall: false,
        wsIndex: config.waitStates,
        wsTotal: config.waitStates,
      },
      unlock: { state: unlockState, locked: unlockState === 'UNLOCKED' ? 0 : 1, lastKey },
      prog: {
        state: 'ST_IDLE',
        hvPumpEn: 0,
        progressPct: 0,
        targetSector: effectiveSector,
        arrErase: 0,
        arrProg: 0,
      },
      activeWires: ['ahb_cmd', 'ahb_rdata', 'ahb_hready'],
      cDriverRange: C_LINES.readVerify,
      hdlFocus: HDL_RANGES.arrayRead,
      headline: {
        vi: `AHB Read hoàn tất — HREADY=1, HRDATA = ${toHex32(wordVal)}`,
        en: `AHB Read Complete — HREADY=1, HRDATA = ${toHex32(wordVal)}`,
      },
      detail: {
        vi:
          config.waitStates === 0
            ? `Zero-wait-state (0 WS): đọc ${toHex32(wordVal)} ngay trong 1 chu kỳ không bị stall.`
            : `Sau đúng ${config.waitStates} chu kỳ chờ, Sector ${effectiveSector} trả về ${toHex32(wordVal)}.`,
        en:
          config.waitStates === 0
            ? `Zero wait states (0 WS): returned ${toHex32(wordVal)} in 1 cycle with no stall.`
            : `After exactly ${config.waitStates} stall cycles, Sector ${effectiveSector} returns ${toHex32(wordVal)}.`,
      },
    });
  };

  // 1. RESET phase (3 ticks)
  startPhase('reset', { vi: 'Reset', en: 'Reset' }, 'RST', '#64748b');
  pushEvent(
    'ev_reset',
    'cpu',
    { vi: 'RST (LOCK=1)', en: 'RST (LOCK=1)' },
    {
      vi: 'Sau reset: CR.LOCK=1 (khóa bảo vệ), OPTCR.nWRP=0xE (Sector 0 bị bảo vệ ghi).',
      en: 'Post-reset: CR.LOCK=1 (locked), OPTCR.nWRP=0xE (Sector 0 write-protected).',
    },
    'CR',
    '0x80000000',
  );
  for (let i = 0; i < 3; i++) {
    const prev = cloneRegs(regs);
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'CR',
      registerAccess: 'reset',
      ahb: idleAhb,
      unlock: { state: 'LOCKED', locked: 1, lastKey: 0 },
      prog: {
        state: 'ST_IDLE',
        hvPumpEn: 0,
        progressPct: 0,
        targetSector: effectiveSector,
        arrErase: 0,
        arrProg: 0,
      },
      activeWires: ['unlock_to_regs'],
      cDriverRange: C_LINES.reset,
      hdlFocus: HDL_RANGES.regsReset,
      headline: {
        vi: 'Trạng thái sau Reset (CR.LOCK=1, nWRP=0xE)',
        en: 'Post-Reset State (CR.LOCK=1, nWRP=0xE)',
      },
      detail: {
        vi: 'Mọi lệnh Erase/Program bị chặn cho đến khi mở khóa qua KEYR. Sector 0 (Bootloader) được bảo vệ ghi phần cứng.',
        en: 'All Erase/Program writes are blocked until KEYR unlock. Sector 0 (Bootloader) is hardware write-protected.',
      },
    });
  }

  // 2. CONFIG ACR (3 ticks)
  startPhase('cfg_acr', { vi: 'Ghi ACR', en: 'Write ACR' }, 'ACR', '#3b82f6');
  pushEvent(
    'ev_acr',
    'cpu',
    { vi: `ACR=${config.waitStates}WS`, en: `ACR=${config.waitStates}WS` },
    {
      vi: `Cấu hình FLASH->ACR: LATENCY=${config.waitStates} WS, PRFTEN=1, ICEN=1.`,
      en: `Configure FLASH->ACR: LATENCY=${config.waitStates} WS, PRFTEN=1, ICEN=1.`,
    },
    'ACR',
    `LATENCY=${config.waitStates}`,
  );
  for (let i = 0; i < 3; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) regs = { ...regs, ACR: targetAcr };
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'ACR',
      registerAccess: 'cpu_write',
      ahb: {
        ...idleAhb,
        active: true,
        hwrite: 1,
        haddr: FLASH_R_BASE + 0x00,
        hwdata: targetAcr,
      },
      unlock: { state: unlockState, locked: 1, lastKey: 0 },
      prog: {
        state: 'ST_IDLE',
        hvPumpEn: 0,
        progressPct: 0,
        targetSector: effectiveSector,
        arrErase: 0,
        arrProg: 0,
      },
      activeWires: i >= 1 ? ['ahb_cmd', 'regs_to_array_ws'] : ['ahb_cmd'],
      cDriverRange: C_LINES.acr,
      hdlFocus: HDL_RANGES.regsAcr,
      headline: {
        vi: `Cấu hình FLASH->ACR = ${toHex32(targetAcr)} (${config.waitStates} WS)`,
        en: `Configure FLASH->ACR = ${toHex32(targetAcr)} (${config.waitStates} WS)`,
      },
      detail: {
        vi: `Đặt LATENCY[2:0]=${config.waitStates}, bật Prefetch và Instruction Cache cho bus AHB.`,
        en: `Sets LATENCY[2:0]=${config.waitStates} and enables Prefetch & Instruction Cache.`,
      },
    });
  }

  // If operation === 'read', perform the AHB Read and finish cleanly
  if (config.operation === 'read') {
    runReadPhase('Đọc AHB', 'AHB Read');
    startPhase('done', { vi: 'Hoàn tất', en: 'Done' }, 'DONE', '#10b981');
    const prev = cloneRegs(regs);
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'ACR',
      registerAccess: 'none',
      ahb: idleAhb,
      unlock: { state: unlockState, locked: 1, lastKey: 0 },
      prog: {
        state: 'ST_IDLE',
        hvPumpEn: 0,
        progressPct: 0,
        targetSector: effectiveSector,
        arrErase: 0,
        arrProg: 0,
      },
      activeWires: [],
      cDriverRange: C_LINES.readVerify,
      hdlFocus: HDL_RANGES.arrayRead,
      headline: {
        vi: `Hoàn tất đọc Sector ${effectiveSector} (${config.waitStates} WS)`,
        en: `Completed Sector ${effectiveSector} Read (${config.waitStates} WS)`,
      },
      detail: {
        vi: `Tổng số chu kỳ HREADY=0 đúng bằng ${config.waitStates}. Flash vẫn ở trạng thái khóa CR.LOCK=1.`,
        en: `Exact HREADY=0 stall cycles = ${config.waitStates}. Flash remains safely locked (CR.LOCK=1).`,
      },
    });
    closePhase();
    return { config, effectiveSector, snapshots, phases, events };
  }

  // 3. UNLOCK STEP 1: KEY1
  startPhase('unlock_key1', { vi: 'KEY1', en: 'KEY1' }, 'KEY1', '#8b5cf6');
  pushEvent(
    'ev_key1',
    'cpu',
    { vi: 'KEYR←KEY1', en: 'KEYR←KEY1' },
    {
      vi: `Ghi KEY1 (${toHex32(FLASH_KEY1)}) vào thanh ghi WO KEYR → FSM chuyển LOCKED → KEY1_OK.`,
      en: `Write KEY1 (${toHex32(FLASH_KEY1)}) to WO KEYR → FSM moves LOCKED → KEY1_OK.`,
    },
    'KEYR',
    'KEY1_OK',
  );
  for (let i = 0; i < 3; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) {
      regs = { ...regs, KEYR: 0 }; // WO register reads back 0
      lastKey = FLASH_KEY1;
      unlockState = 'KEY1_OK';
    }
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'KEYR',
      registerAccess: 'cpu_write',
      ahb: {
        ...idleAhb,
        active: true,
        hwrite: 1,
        haddr: FLASH_R_BASE + 0x04,
        hwdata: FLASH_KEY1,
      },
      unlock: { state: unlockState, locked: 1, lastKey },
      prog: {
        state: 'ST_IDLE',
        hvPumpEn: 0,
        progressPct: 0,
        targetSector: effectiveSector,
        arrErase: 0,
        arrProg: 0,
      },
      activeWires: i >= 1 ? ['ahb_cmd', 'regs_to_unlock'] : ['ahb_cmd'],
      cDriverRange: C_LINES.key1,
      hdlFocus: HDL_RANGES.unlockKey1,
      headline: {
        vi: `Bước mở khóa 1/2: FLASH->KEYR = ${toHex32(FLASH_KEY1)}`,
        en: `Unlock Step 1/2: FLASH->KEYR = ${toHex32(FLASH_KEY1)}`,
      },
      detail: {
        vi: 'Thanh ghi KEYR là Write-Only (đọc luôn ra 0). Đang ở KEY1_OK — CR.LOCK vẫn giữ = 1 cho đến khi nhận đúng KEY2.',
        en: 'KEYR is Write-Only (reads return 0). FSM is at KEY1_OK — CR.LOCK stays 1 until KEY2 arrives.',
      },
    });
  }

  // 4. UNLOCK STEP 2: KEY2 or BAD_KEY
  if (config.scenario === 'bad_key') {
    startPhase('unlock_bad', { vi: 'Sai KEY2', en: 'Bad KEY2' }, 'HARD_LCK', '#e11d48');
    pushEvent(
      'ev_bad_key',
      'error',
      { vi: 'HARD_LOCK!', en: 'HARD_LOCK!' },
      {
        vi: `Ghi sai KEY2 (${toHex32(FLASH_BAD_KEY)}) → flash_unlock_fsm khóa cứng HARD_LOCK đến khi reset hệ thống!`,
        en: `Wrong KEY2 (${toHex32(FLASH_BAD_KEY)}) → flash_unlock_fsm enters HARD_LOCK until system reset!`,
      },
      'CR',
      'LOCK=1 (HARD)',
    );
    for (let i = 0; i < 4; i++) {
      const prev = cloneRegs(regs);
      if (i === 1) {
        lastKey = FLASH_BAD_KEY;
        unlockState = 'HARD_LOCK';
      }
      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: 'KEYR',
        registerAccess: i >= 1 ? 'hw_err' : 'cpu_write',
        ahb: {
          ...idleAhb,
          active: i < 2,
          hwrite: 1,
          haddr: FLASH_R_BASE + 0x04,
          hwdata: FLASH_BAD_KEY,
        },
        unlock: { state: unlockState, locked: 1, lastKey },
        prog: {
          state: 'ST_IDLE',
          hvPumpEn: 0,
          progressPct: 0,
          targetSector: effectiveSector,
          arrErase: 0,
          arrProg: 0,
        },
        activeWires: ['ahb_cmd', 'regs_to_unlock', 'unlock_to_regs'],
        cDriverRange: C_LINES.key2,
        hdlFocus: HDL_RANGES.unlockHardLock,
        headline: {
          vi: `LỖI BẢO MẬT: Sai KEY2 (${toHex32(FLASH_BAD_KEY)}) → HARD_LOCK`,
          en: `SECURITY FAULT: Wrong KEY2 (${toHex32(FLASH_BAD_KEY)}) → HARD_LOCK`,
        },
        detail: {
          vi: 'flash_unlock_fsm giữ CR.LOCK=1 vĩnh viễn cho tới khi hresetn_i tác động. Mọi nỗ lực Erase/Program đều bị từ chối.',
          en: 'flash_unlock_fsm latches CR.LOCK=1 until hresetn_i asserts. All Erase/Program operations are permanently blocked.',
        },
      });
    }
    startPhase('done', { vi: 'Khóa cứng', en: 'Locked' }, 'DONE', '#e11d48');
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: cloneRegs(regs),
      activeRegister: 'CR',
      registerAccess: 'none',
      ahb: idleAhb,
      unlock: { state: 'HARD_LOCK', locked: 1, lastKey },
      prog: {
        state: 'ST_IDLE',
        hvPumpEn: 0,
        progressPct: 0,
        targetSector: effectiveSector,
        arrErase: 0,
        arrProg: 0,
      },
      activeWires: ['unlock_to_regs'],
      cDriverRange: C_LINES.key2,
      hdlFocus: HDL_RANGES.unlockHardLock,
      headline: {
        vi: 'Kết thúc trong trạng thái HARD_LOCK (Cần Reset chip)',
        en: 'Halted in HARD_LOCK (System Reset Required)',
      },
      detail: {
        vi: 'Cả 4 sector NOR Flash đều không bị thay đổi. Phải reset phần cứng để mở lại bộ giải mã khóa.',
        en: 'All 4 NOR Flash sectors remain untouched. A hardware reset is required to re-arm the key decoder.',
      },
    });
    closePhase();
    return { config, effectiveSector, snapshots, phases, events };
  }

  // Normal KEY2 unlock
  startPhase('unlock_key2', { vi: 'KEY2', en: 'KEY2' }, 'UNLOCK', '#7c3aed');
  pushEvent(
    'ev_key2',
    'cpu',
    { vi: 'UNLOCKED', en: 'UNLOCKED' },
    {
      vi: `Ghi đúng KEY2 (${toHex32(FLASH_KEY2)}) → CR.LOCK: 1→0 (Mở khóa thành công).`,
      en: `Valid KEY2 (${toHex32(FLASH_KEY2)}) → CR.LOCK: 1→0 (Flash unlocked).`,
    },
    'CR',
    'LOCK: 1→0',
  );
  for (let i = 0; i < 3; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) {
      lastKey = FLASH_KEY2;
      unlockState = 'UNLOCKED';
      regs = { ...regs, CR: regs.CR & ~FLASH_CR_LOCK };
    }
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: i >= 1 ? 'CR' : 'KEYR',
      registerAccess: 'cpu_write',
      ahb: {
        ...idleAhb,
        active: true,
        hwrite: 1,
        haddr: FLASH_R_BASE + 0x04,
        hwdata: FLASH_KEY2,
      },
      unlock: { state: unlockState, locked: unlockState === 'UNLOCKED' ? 0 : 1, lastKey },
      prog: {
        state: 'ST_IDLE',
        hvPumpEn: 0,
        progressPct: 0,
        targetSector: effectiveSector,
        arrErase: 0,
        arrProg: 0,
      },
      activeWires: ['ahb_cmd', 'regs_to_unlock', 'unlock_to_regs'],
      cDriverRange: C_LINES.key2,
      hdlFocus: HDL_RANGES.unlockKey2,
      headline: {
        vi: `Bước mở khóa 2/2: FLASH->KEYR = ${toHex32(FLASH_KEY2)} → UNLOCKED`,
        en: `Unlock Step 2/2: FLASH->KEYR = ${toHex32(FLASH_KEY2)} → UNLOCKED`,
      },
      detail: {
        vi: 'Chuỗi 2 khóa hợp lệ! flash_unlock_fsm hạ locked_o=0, mở khóa thanh ghi CR.LOCK=0 để cho phép ghi điều khiển.',
        en: 'Valid 2-key sequence! flash_unlock_fsm clears locked_o=0, unlocking CR.LOCK=0 for control writes.',
      },
    });
  }

  // 5. Enable EOPIE + ERRIE in CR (2 ticks)
  startPhase('cfg_cr_ie', { vi: 'Bật IRQ', en: 'Enable IE' }, 'CR.IE', '#6366f1');
  for (let i = 0; i < 2; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) regs = { ...regs, CR: (regs.CR | FLASH_CR_EOPIE | FLASH_CR_ERRIE) >>> 0 };
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'CR',
      registerAccess: 'cpu_write',
      ahb: {
        ...idleAhb,
        active: true,
        hwrite: 1,
        haddr: FLASH_R_BASE + 0x10,
        hwdata: (regs.CR | FLASH_CR_EOPIE | FLASH_CR_ERRIE) >>> 0,
      },
      unlock: { state: 'UNLOCKED', locked: 0, lastKey },
      prog: {
        state: 'ST_IDLE',
        hvPumpEn: 0,
        progressPct: 0,
        targetSector: effectiveSector,
        arrErase: 0,
        arrProg: 0,
      },
      activeWires: ['ahb_cmd'],
      cDriverRange: C_LINES.crIe,
      hdlFocus: HDL_RANGES.regsCrWr,
      headline: {
        vi: 'Bật ngắt hoàn tất và ngắt lỗi (EOPIE=1, ERRIE=1)',
        en: 'Enable EOP & Error Interrupts (EOPIE=1, ERRIE=1)',
      },
      detail: {
        vi: 'Khi SR.EOP, WRPERR hoặc PGPERR lên 1, controller sẽ phát irq_o lên NVIC.',
        en: 'Controller will assert irq_o to NVIC whenever SR.EOP, WRPERR, or PGPERR sets.',
      },
    });
  }

  let aborted = false;

  const runWrpAbort = (opNameVi: string, opNameEn: string) => {
    aborted = true;
    startPhase('wrp_abort', { vi: 'Lỗi WRPERR', en: 'WRPERR' }, 'WRPERR', '#e11d48');
    pushEvent(
      'ev_wrperr',
      'error',
      { vi: 'SR.WRPERR=1', en: 'SR.WRPERR=1' },
      {
        vi: `Sector ${effectiveSector} đang bị bảo vệ (OPTCR.nWRP[${effectiveSector}]=0) → hủy ${opNameVi}, bật WRPERR=1 & irq_o=1.`,
        en: `Sector ${effectiveSector} is protected (OPTCR.nWRP[${effectiveSector}]=0) → aborted ${opNameEn}, set WRPERR=1 & irq_o=1.`,
      },
      'SR',
      'WRPERR: 0→1',
    );
    for (let i = 0; i < 4; i++) {
      const prev = cloneRegs(regs);
      if (i === 0) {
        regs = {
          ...regs,
          SR: (regs.SR | FLASH_SR_WRPERR) >>> 0,
          CR: (regs.CR & ~FLASH_CR_STRT) >>> 0,
        };
      }
      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: 'SR',
        registerAccess: 'hw_err',
        ahb: idleAhb,
        unlock: { state: 'UNLOCKED', locked: 0, lastKey },
        prog: {
          state: 'ST_ERR_ABORT',
          hvPumpEn: 0,
          progressPct: 0,
          targetSector: effectiveSector,
          arrErase: 0,
          arrProg: 0,
        },
        activeWires: ['regs_to_prog', 'prog_to_regs', 'irq_line'],
        cDriverRange: opNameEn === 'Erase' ? C_LINES.eraseCmd : C_LINES.progCmd,
        hdlFocus: HDL_RANGES.progWrpCheck,
        headline: {
          vi: `LỖI BẢO VỆ GHI: Sector ${effectiveSector} (nWRP[${effectiveSector}]=0) → WRPERR=1`,
          en: `WRITE PROTECT FAULT: Sector ${effectiveSector} (nWRP[${effectiveSector}]=0) → WRPERR=1`,
        },
        detail: {
          vi: `flash_prog_fsm chặn trước khi bật bơm áp cao HV! Nội dung ${toHex32(sectors[effectiveSector])} được bảo toàn, irq_o=1.`,
          en: `flash_prog_fsm aborts before enabling HV pump! Word ${toHex32(sectors[effectiveSector])} is preserved, irq_o=1.`,
        },
      });
    }
    startPhase('clear_err', { vi: 'Xóa cờ RC_W1', en: 'Clear RC_W1' }, 'CLR ERR', '#f59e0b');
    for (let i = 0; i < 3; i++) {
      const prev = cloneRegs(regs);
      if (i === 1) {
        regs = { ...regs, SR: (regs.SR & ~FLASH_SR_WRPERR) >>> 0 };
      }
      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: 'SR',
        registerAccess: 'cpu_write',
        ahb: {
          ...idleAhb,
          active: true,
          hwrite: 1,
          haddr: FLASH_R_BASE + 0x0c,
          hwdata: FLASH_SR_WRPERR,
        },
        unlock: { state: 'UNLOCKED', locked: 0, lastKey },
        prog: {
          state: 'ST_IDLE',
          hvPumpEn: 0,
          progressPct: 0,
          targetSector: effectiveSector,
          arrErase: 0,
          arrProg: 0,
        },
        activeWires: ['ahb_cmd'],
        cDriverRange: C_LINES.progClr,
        hdlFocus: HDL_RANGES.regsSrClear,
        headline: {
          vi: 'CPU ghi 1 vào SR.WRPERR (RC_W1) → xóa cờ lỗi & tắt IRQ',
          en: 'CPU writes 1 to SR.WRPERR (RC_W1) → clears flag & deasserts IRQ',
        },
        detail: {
          vi: 'Chuẩn RC_W1 (Read/Clear by Writing 1): ghi bit=1 để xóa cờ, các bit ghi 0 được giữ nguyên.',
          en: 'RC_W1 semantics: writing 1 clears the sticky error flag while 0 leaves other flags unchanged.',
        },
      });
    }
  };

  // 6. SECTOR ERASE
  const doErase =
    config.operation === 'erase' ||
    (config.operation === 'erase_program' && config.scenario !== 'bit_error');

  if (doErase) {
    startPhase('erase_cmd', { vi: 'Lệnh Erase', en: 'Erase Cmd' }, 'SER', '#ea580c');
    const crErase =
      ((regs.CR | FLASH_CR_SER | (effectiveSector << FLASH_CR_SNB_SHIFT) | FLASH_CR_STRT) &
        ~FLASH_CR_PG) >>>
      0;
    for (let i = 0; i < 2; i++) {
      const prev = cloneRegs(regs);
      if (i === 1) regs = { ...regs, CR: crErase };
      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: 'CR',
        registerAccess: 'cpu_write',
        ahb: {
          ...idleAhb,
          active: true,
          hwrite: 1,
          haddr: FLASH_R_BASE + 0x10,
          hwdata: crErase,
        },
        unlock: { state: 'UNLOCKED', locked: 0, lastKey },
        prog: {
          state: 'ST_IDLE',
          hvPumpEn: 0,
          progressPct: 0,
          targetSector: effectiveSector,
          arrErase: 0,
          arrProg: 0,
        },
        activeWires: i >= 1 ? ['ahb_cmd', 'regs_to_prog'] : ['ahb_cmd'],
        cDriverRange: C_LINES.eraseCmd,
        hdlFocus: HDL_RANGES.regsCrWr,
        headline: {
          vi: `Kích hoạt Sector Erase: SER=1, SNB=${effectiveSector}, STRT=1`,
          en: `Trigger Sector Erase: SER=1, SNB=${effectiveSector}, STRT=1`,
        },
        detail: {
          vi: `flash_prog_fsm kiểm tra mặt nạ nWRP[${effectiveSector}] = ${(regs.OPTCR >>> (16 + effectiveSector)) & 1} trước khi bật bơm HV.`,
          en: `flash_prog_fsm checks nWRP[${effectiveSector}] = ${(regs.OPTCR >>> (16 + effectiveSector)) & 1} before enabling HV pump.`,
        },
      });
    }

    if (isSectorProtected(regs.OPTCR, effectiveSector)) {
      runWrpAbort('Erase', 'Erase');
    } else {
      startPhase('erase_bsy', { vi: 'Đang Erase', en: 'Erasing' }, 'ERASE', '#f97316');
      pushEvent(
        'ev_erase_start',
        'tx',
        { vi: `Erase S${effectiveSector}`, en: `Erase S${effectiveSector}` },
        {
          vi: `Bật bơm áp cao HV (hv_pump_en=1), kéo SR.BSY=1 & HREADY=0 để xóa Sector ${effectiveSector} về 0xFFFFFFFF.`,
          en: `HV pump ON (hv_pump_en=1), asserts SR.BSY=1 & HREADY=0 to erase Sector ${effectiveSector} to 0xFFFFFFFF.`,
        },
        'SR',
        'BSY: 0→1',
      );
      const ERASE_TICKS = 6;
      for (let i = 0; i < ERASE_TICKS; i++) {
        const prev = cloneRegs(regs);
        if (i === 0) regs = { ...regs, SR: (regs.SR | FLASH_SR_BSY) >>> 0 };
        const isLast = i === ERASE_TICKS - 1;
        if (isLast) {
          sectors[effectiveSector] = 0xffffffff;
        }
        pushSnap({
          regs: cloneRegs(regs),
          prevRegs: prev,
          activeRegister: 'SR',
          registerAccess: 'hw_prog',
          ahb: {
            ...idleAhb,
            hready: 0,
            isStall: true,
          },
          unlock: { state: 'UNLOCKED', locked: 0, lastKey },
          prog: {
            state: 'ST_ERASE_PUMP',
            hvPumpEn: 1,
            progressPct: Math.round(((i + 1) / ERASE_TICKS) * 100),
            targetSector: effectiveSector,
            arrErase: isLast ? 1 : 0,
            arrProg: 0,
          },
          activeWires: isLast
            ? ['regs_to_prog', 'prog_to_array', 'prog_to_regs', 'ahb_hready']
            : ['regs_to_prog', 'prog_to_array', 'ahb_hready'],
          cDriverRange: C_LINES.erasePoll,
          hdlFocus: isLast ? HDL_RANGES.arrayWrite : HDL_RANGES.progErasePump,
          headline: {
            vi: isLast
              ? `Sector ${effectiveSector} đã xóa hoàn toàn → 0xFFFFFFFF`
              : `Đang xóa Sector ${effectiveSector} — HV Pump ON (${Math.round(((i + 1) / ERASE_TICKS) * 100)}%)`,
            en: isLast
              ? `Sector ${effectiveSector} Erased → 0xFFFFFFFF`
              : `Erasing Sector ${effectiveSector} — HV Pump ON (${Math.round(((i + 1) / ERASE_TICKS) * 100)}%)`,
          },
          detail: {
            vi: isLast
              ? 'Xung điện áp cao đưa toàn bộ cell NOR Flash trong sector về mức logic 1 (0xFFFFFFFF).'
              : 'Trong lúc SR.BSY=1, bus AHB bị stall (HREADY=0) để tránh CPU fetch khi mảng đang nạp HV.',
            en: isLast
              ? 'High-voltage pulse restores every NOR Flash cell in the sector to logic 1 (0xFFFFFFFF).'
              : 'While SR.BSY=1, AHB is stalled (HREADY=0) to prevent CPU fetch during HV charge pumping.',
          },
        });
      }

      startPhase('erase_eop', { vi: 'Xong Erase', en: 'Erase EOP' }, 'EOP', '#10b981');
      pushEvent(
        'ev_erase_eop',
        'irq',
        { vi: 'EOP=1 (Erase)', en: 'EOP=1 (Erase)' },
        {
          vi: `Xóa Sector ${effectiveSector} thành công → SR.BSY=0, SR.EOP=1, irq_o=1.`,
          en: `Sector ${effectiveSector} erased → SR.BSY=0, SR.EOP=1, irq_o=1.`,
        },
        'SR',
        'EOP: 0→1',
      );
      for (let i = 0; i < 3; i++) {
        const prev = cloneRegs(regs);
        if (i === 0) {
          regs = {
            ...regs,
            SR: ((regs.SR & ~FLASH_SR_BSY) | FLASH_SR_EOP) >>> 0,
            CR: (regs.CR & ~FLASH_CR_STRT) >>> 0,
          };
        }
        pushSnap({
          regs: cloneRegs(regs),
          prevRegs: prev,
          activeRegister: 'SR',
          registerAccess: 'hw_prog',
          ahb: idleAhb,
          unlock: { state: 'UNLOCKED', locked: 0, lastKey },
          prog: {
            state: 'ST_EOP',
            hvPumpEn: 0,
            progressPct: 100,
            targetSector: effectiveSector,
            arrErase: 0,
            arrProg: 0,
          },
          activeWires: ['prog_to_regs', 'irq_line'],
          cDriverRange: C_LINES.erasePoll,
          hdlFocus: HDL_RANGES.regsIrq,
          headline: {
            vi: `Erase hoàn tất — SR.BSY=0, SR.EOP=1, irq_o=1`,
            en: `Erase Complete — SR.BSY=0, SR.EOP=1, irq_o=1`,
          },
          detail: {
            vi: 'Mạch bơm HV tắt, HREADY=1 trả lại bus cho CPU, ngắt irq_o kích lên NVIC.',
            en: 'HV pump shuts down, HREADY=1 releases AHB, and irq_o notifies NVIC.',
          },
        });
      }

      startPhase('erase_clr', { vi: 'Xóa EOP', en: 'Clear EOP' }, 'CLR', '#14b8a6');
      for (let i = 0; i < 2; i++) {
        const prev = cloneRegs(regs);
        if (i === 1) regs = { ...regs, SR: (regs.SR & ~FLASH_SR_EOP) >>> 0 };
        pushSnap({
          regs: cloneRegs(regs),
          prevRegs: prev,
          activeRegister: 'SR',
          registerAccess: 'cpu_write',
          ahb: {
            ...idleAhb,
            active: true,
            hwrite: 1,
            haddr: FLASH_R_BASE + 0x0c,
            hwdata: FLASH_SR_EOP,
          },
          unlock: { state: 'UNLOCKED', locked: 0, lastKey },
          prog: {
            state: 'ST_IDLE',
            hvPumpEn: 0,
            progressPct: 0,
            targetSector: effectiveSector,
            arrErase: 0,
            arrProg: 0,
          },
          activeWires: ['ahb_cmd'],
          cDriverRange: C_LINES.eraseClr,
          hdlFocus: HDL_RANGES.regsSrClear,
          headline: {
            vi: 'CPU ghi 1 vào SR.EOP (RC_W1) → SR.EOP=0, irq_o=0',
            en: 'CPU writes 1 to SR.EOP (RC_W1) → SR.EOP=0, irq_o=0',
          },
          detail: {
            vi: 'Xác nhận đã xử lý xong ngắt hoàn tất Sector Erase.',
            en: 'Acknowledges Sector Erase completion interrupt via write-1-to-clear.',
          },
        });
      }
    }
  }

  // 7. WORD PROGRAM
  const doProgram =
    !aborted && (config.operation === 'program' || config.operation === 'erase_program');

  if (doProgram) {
    startPhase('prog_cmd', { vi: 'Lệnh Program', en: 'Prog Cmd' }, 'PG', '#2563eb');
    const crProg = ((regs.CR & ~(FLASH_CR_SER | FLASH_CR_STRT)) | FLASH_CR_PG) >>> 0;
    for (let i = 0; i < 2; i++) {
      const prev = cloneRegs(regs);
      if (i === 1) regs = { ...regs, CR: crProg };
      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: 'CR',
        registerAccess: 'cpu_write',
        ahb: {
          ...idleAhb,
          active: true,
          hwrite: 1,
          haddr: i === 1 ? sectorAddr : FLASH_R_BASE + 0x10,
          hwdata: i === 1 ? config.programWord : crProg,
        },
        unlock: { state: 'UNLOCKED', locked: 0, lastKey },
        prog: {
          state: 'ST_IDLE',
          hvPumpEn: 0,
          progressPct: 0,
          targetSector: effectiveSector,
          arrErase: 0,
          arrProg: 0,
        },
        activeWires: i >= 1 ? ['ahb_cmd', 'regs_to_prog', 'array_to_prog_old'] : ['ahb_cmd'],
        cDriverRange: C_LINES.progCmd,
        hdlFocus: HDL_RANGES.regsCrWr,
        headline: {
          vi: `Ghi word ${toHex32(config.programWord)} → Sector ${effectiveSector} (PG=1)`,
          en: `Program ${toHex32(config.programWord)} → Sector ${effectiveSector} (PG=1)`,
        },
        detail: {
          vi: `So sánh oldWord=${toHex32(sectors[effectiveSector])} với dữ liệu mới theo quy tắc NOR Flash: chỉ được chuyển bit 1→0.`,
          en: `Checks oldWord=${toHex32(sectors[effectiveSector])} against new word under NOR rule: only 1→0 flips allowed.`,
        },
      });
    }

    const oldWord = sectors[effectiveSector];
    const illegal0to1 = ((oldWord & config.programWord) >>> 0) !== (config.programWord >>> 0);

    if (isSectorProtected(regs.OPTCR, effectiveSector)) {
      runWrpAbort('Program', 'Program');
    } else if (illegal0to1) {
      aborted = true;
      startPhase('pgperr_abort', { vi: 'Lỗi PGPERR', en: 'PGPERR' }, 'PGPERR', '#e11d48');
      pushEvent(
        'ev_pgperr',
        'error',
        { vi: 'SR.PGPERR=1', en: 'SR.PGPERR=1' },
        {
          vi: `Vi phạm NOR 0→1! old=${toHex32(oldWord)}, new=${toHex32(config.programWord)} → SR.PGPERR=1, irq_o=1.`,
          en: `NOR 0→1 violation! old=${toHex32(oldWord)}, new=${toHex32(config.programWord)} → SR.PGPERR=1, irq_o=1.`,
        },
        'SR',
        'PGPERR: 0→1',
      );
      for (let i = 0; i < 4; i++) {
        const prev = cloneRegs(regs);
        if (i === 0) regs = { ...regs, SR: (regs.SR | FLASH_SR_PGPERR) >>> 0 };
        pushSnap({
          regs: cloneRegs(regs),
          prevRegs: prev,
          activeRegister: 'SR',
          registerAccess: 'hw_err',
          ahb: idleAhb,
          unlock: { state: 'UNLOCKED', locked: 0, lastKey },
          prog: {
            state: 'ST_ERR_ABORT',
            hvPumpEn: 0,
            progressPct: 0,
            targetSector: effectiveSector,
            arrErase: 0,
            arrProg: 0,
          },
          activeWires: ['array_to_prog_old', 'prog_to_regs', 'irq_line'],
          cDriverRange: C_LINES.progPoll,
          hdlFocus: HDL_RANGES.progBitCheck,
          headline: {
            vi: `LỖI NOR FLASH: Yêu cầu lật bit 0→1 → SR.PGPERR=1!`,
            en: `NOR FLASH FAULT: Illegal 0→1 Bit Flip → SR.PGPERR=1!`,
          },
          detail: {
            vi: `Ô nhớ ${toHex32(oldWord)} chưa được Erase về 0xFFFFFFFF trước khi ghi ${toHex32(config.programWord)}. Phát irq_o=1.`,
            en: `Word ${toHex32(oldWord)} was not erased to 0xFFFFFFFF before writing ${toHex32(config.programWord)}. irq_o=1 asserted.`,
          },
        });
      }
      startPhase('clear_err', { vi: 'Xóa cờ RC_W1', en: 'Clear RC_W1' }, 'CLR ERR', '#f59e0b');
      for (let i = 0; i < 3; i++) {
        const prev = cloneRegs(regs);
        if (i === 1) regs = { ...regs, SR: (regs.SR & ~FLASH_SR_PGPERR) >>> 0 };
        pushSnap({
          regs: cloneRegs(regs),
          prevRegs: prev,
          activeRegister: 'SR',
          registerAccess: 'cpu_write',
          ahb: {
            ...idleAhb,
            active: true,
            hwrite: 1,
            haddr: FLASH_R_BASE + 0x0c,
            hwdata: FLASH_SR_PGPERR,
          },
          unlock: { state: 'UNLOCKED', locked: 0, lastKey },
          prog: {
            state: 'ST_IDLE',
            hvPumpEn: 0,
            progressPct: 0,
            targetSector: effectiveSector,
            arrErase: 0,
            arrProg: 0,
          },
          activeWires: ['ahb_cmd'],
          cDriverRange: C_LINES.progClr,
          hdlFocus: HDL_RANGES.regsSrClear,
          headline: {
            vi: 'CPU ghi 1 vào SR.PGPERR (RC_W1) → xóa cờ lỗi',
            en: 'CPU writes 1 to SR.PGPERR (RC_W1) → clears error flag',
          },
          detail: {
            vi: 'Ghi 1 xóa bit PGPERR và hạ ngắt irq_o về 0.',
            en: 'Writing 1 clears PGPERR and deasserts irq_o.',
          },
        });
      }
    } else {
      startPhase('prog_bsy', { vi: 'Đang Program', en: 'Programming' }, 'PROG', '#0284c7');
      pushEvent(
        'ev_prog_start',
        'tx',
        { vi: `Prog S${effectiveSector}`, en: `Prog S${effectiveSector}` },
        {
          vi: `Lập trình ${toHex32(config.programWord)} (1→0) vào Sector ${effectiveSector} với bơm HV.`,
          en: `Programming ${toHex32(config.programWord)} (1→0) into Sector ${effectiveSector} with HV pump.`,
        },
        'SR',
        'BSY: 0→1',
      );
      const PROG_TICKS = 5;
      for (let i = 0; i < PROG_TICKS; i++) {
        const prev = cloneRegs(regs);
        if (i === 0) regs = { ...regs, SR: (regs.SR | FLASH_SR_BSY) >>> 0 };
        const isLast = i === PROG_TICKS - 1;
        if (isLast) {
          sectors[effectiveSector] = (oldWord & config.programWord) >>> 0;
        }
        pushSnap({
          regs: cloneRegs(regs),
          prevRegs: prev,
          activeRegister: 'SR',
          registerAccess: 'hw_prog',
          ahb: {
            ...idleAhb,
            hready: 0,
            isStall: true,
          },
          unlock: { state: 'UNLOCKED', locked: 0, lastKey },
          prog: {
            state: 'ST_PROG_PULSE',
            hvPumpEn: 1,
            progressPct: Math.round(((i + 1) / PROG_TICKS) * 100),
            targetSector: effectiveSector,
            arrErase: 0,
            arrProg: isLast ? 1 : 0,
          },
          activeWires: isLast
            ? ['regs_to_prog', 'prog_to_array', 'prog_to_regs', 'ahb_hready']
            : ['regs_to_prog', 'prog_to_array', 'ahb_hready'],
          cDriverRange: C_LINES.progPoll,
          hdlFocus: isLast ? HDL_RANGES.arrayWrite : HDL_RANGES.progPulse,
          headline: {
            vi: isLast
              ? `Ghi thành công Sector ${effectiveSector} = ${toHex32(sectors[effectiveSector])}`
              : `Đang Program (1→0) — HV Pump ON (${Math.round(((i + 1) / PROG_TICKS) * 100)}%)`,
            en: isLast
              ? `Programmed Sector ${effectiveSector} = ${toHex32(sectors[effectiveSector])}`
              : `Programming (1→0) — HV Pump ON (${Math.round(((i + 1) / PROG_TICKS) * 100)}%)`,
          },
          detail: {
            vi: isLast
              ? `Phép AND vật lý NOR: ${toHex32(oldWord)} & ${toHex32(config.programWord)} = ${toHex32(sectors[effectiveSector])}.`
              : 'Mạch bơm áp cao giữ SR.BSY=1 và kéo HREADY=0 trong lúc nạp electron vào floating gate.',
            en: isLast
              ? `NOR bitwise AND: ${toHex32(oldWord)} & ${toHex32(config.programWord)} = ${toHex32(sectors[effectiveSector])}.`
              : 'HV pump holds SR.BSY=1 and HREADY=0 while injecting electrons into floating gates.',
          },
        });
      }

      startPhase('prog_eop', { vi: 'Xong Program', en: 'Prog EOP' }, 'EOP', '#10b981');
      pushEvent(
        'ev_prog_eop',
        'irq',
        { vi: 'EOP=1 (Prog)', en: 'EOP=1 (Prog)' },
        {
          vi: `Program xong Sector ${effectiveSector} = ${toHex32(sectors[effectiveSector])} → SR.BSY=0, SR.EOP=1, irq_o=1.`,
          en: `Programmed Sector ${effectiveSector} = ${toHex32(sectors[effectiveSector])} → SR.BSY=0, SR.EOP=1, irq_o=1.`,
        },
        'SR',
        'EOP: 0→1',
      );
      for (let i = 0; i < 3; i++) {
        const prev = cloneRegs(regs);
        if (i === 0) {
          regs = {
            ...regs,
            SR: ((regs.SR & ~FLASH_SR_BSY) | FLASH_SR_EOP) >>> 0,
            CR: (regs.CR & ~FLASH_CR_PG) >>> 0,
          };
        }
        pushSnap({
          regs: cloneRegs(regs),
          prevRegs: prev,
          activeRegister: 'SR',
          registerAccess: 'hw_prog',
          ahb: idleAhb,
          unlock: { state: 'UNLOCKED', locked: 0, lastKey },
          prog: {
            state: 'ST_EOP',
            hvPumpEn: 0,
            progressPct: 100,
            targetSector: effectiveSector,
            arrErase: 0,
            arrProg: 0,
          },
          activeWires: ['prog_to_regs', 'irq_line'],
          cDriverRange: C_LINES.progPoll,
          hdlFocus: HDL_RANGES.regsIrq,
          headline: {
            vi: `Program hoàn tất — SR.EOP=1, irq_o=1`,
            en: `Program Complete — SR.EOP=1, irq_o=1`,
          },
          detail: {
            vi: 'Sẵn sàng đọc xác minh dữ liệu qua bus AHB.',
            en: 'Ready to verify programmed word over AHB.',
          },
        });
      }

      startPhase('prog_clr', { vi: 'Xóa EOP', en: 'Clear EOP' }, 'CLR', '#14b8a6');
      for (let i = 0; i < 2; i++) {
        const prev = cloneRegs(regs);
        if (i === 1) regs = { ...regs, SR: (regs.SR & ~FLASH_SR_EOP) >>> 0 };
        pushSnap({
          regs: cloneRegs(regs),
          prevRegs: prev,
          activeRegister: 'SR',
          registerAccess: 'cpu_write',
          ahb: {
            ...idleAhb,
            active: true,
            hwrite: 1,
            haddr: FLASH_R_BASE + 0x0c,
            hwdata: FLASH_SR_EOP,
          },
          unlock: { state: 'UNLOCKED', locked: 0, lastKey },
          prog: {
            state: 'ST_IDLE',
            hvPumpEn: 0,
            progressPct: 0,
            targetSector: effectiveSector,
            arrErase: 0,
            arrProg: 0,
          },
          activeWires: ['ahb_cmd'],
          cDriverRange: C_LINES.progClr,
          hdlFocus: HDL_RANGES.regsSrClear,
          headline: {
            vi: 'CPU ghi 1 vào SR.EOP (RC_W1) → SR.EOP=0, irq_o=0',
            en: 'CPU writes 1 to SR.EOP (RC_W1) → SR.EOP=0, irq_o=0',
          },
          detail: {
            vi: 'Cờ hoàn tất đã xóa, chuẩn bị bước đọc xác minh.',
            en: 'Completion flag cleared; proceeding to AHB readback verification.',
          },
        });
      }
    }
  }

  // 8. Verify Read (runs on normal erase/program/erase_program)
  if (!aborted) {
    runReadPhase('Xác minh AHB', 'AHB Verify');
  }

  // 9. Re-lock CR.LOCK = 1
  startPhase('relock', { vi: 'Khóa lại', en: 'Re-lock' }, 'LOCK', '#64748b');
  pushEvent(
    'ev_relock',
    'cpu',
    { vi: 'CR.LOCK=1', en: 'CR.LOCK=1' },
    {
      vi: 'Ghi CR.LOCK=1 để khóa lại thanh ghi điều khiển Flash sau khi hoàn tất.',
      en: 'Set CR.LOCK=1 to re-lock Flash control registers safely.',
    },
    'CR',
    'LOCK: 0→1',
  );
  for (let i = 0; i < 2; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) {
      unlockState = 'LOCKED';
      regs = { ...regs, CR: (regs.CR | FLASH_CR_LOCK) >>> 0 };
    }
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'CR',
      registerAccess: 'cpu_write',
      ahb: {
        ...idleAhb,
        active: true,
        hwrite: 1,
        haddr: FLASH_R_BASE + 0x10,
        hwdata: (regs.CR | FLASH_CR_LOCK) >>> 0,
      },
      unlock: { state: unlockState, locked: unlockState === 'UNLOCKED' ? 0 : 1, lastKey },
      prog: {
        state: 'ST_IDLE',
        hvPumpEn: 0,
        progressPct: 0,
        targetSector: effectiveSector,
        arrErase: 0,
        arrProg: 0,
      },
      activeWires: ['ahb_cmd', 'unlock_to_regs'],
      cDriverRange: C_LINES.relock,
      hdlFocus: HDL_RANGES.unlockRelock,
      headline: {
        vi: 'Khóa lại bộ điều khiển Flash: CR.LOCK = 1',
        en: 'Re-lock Flash Controller: CR.LOCK = 1',
      },
      detail: {
        vi: 'Ngăn chặn ghi/xóa ngoài ý muốn nếu phần mềm chạy sai.',
        en: 'Prevents accidental erase or program if firmware faults later.',
      },
    });
  }

  // 10. Done summary frame
  startPhase('done', { vi: 'Hoàn tất', en: 'Done' }, 'DONE', aborted ? '#e11d48' : '#10b981');
  pushSnap({
    regs: cloneRegs(regs),
    prevRegs: cloneRegs(regs),
    activeRegister: 'SR',
    registerAccess: 'none',
    ahb: idleAhb,
    unlock: { state: unlockState, locked: 1, lastKey },
    prog: {
      state: 'ST_IDLE',
      hvPumpEn: 0,
      progressPct: 0,
      targetSector: effectiveSector,
      arrErase: 0,
      arrProg: 0,
    },
    activeWires: [],
    cDriverRange: C_LINES.relock,
    hdlFocus: HDL_RANGES.regsReset,
    headline: {
      vi: aborted
        ? `Hoàn tất (đã chặn lỗi an toàn tại Sector ${effectiveSector})`
        : `Hoàn tất — Sector ${effectiveSector} = ${toHex32(sectors[effectiveSector])}`,
      en: aborted
        ? `Finished (fault safely trapped at Sector ${effectiveSector})`
        : `Completed — Sector ${effectiveSector} = ${toHex32(sectors[effectiveSector])}`,
    },
    detail: {
      vi: 'Toàn bộ chu trình mở khóa, xóa/ghi NOR Flash và đọc có Wait States đã hoàn thành.',
      en: 'Full unlock, NOR Flash erase/program, and wait-state readback sequence finished.',
    },
  });

  closePhase();
  return { config, effectiveSector, snapshots, phases, events };
}
