import type { BiText } from '../../platform/i18n';
import type { PhaseSpan, SimEvent } from '../../platform/types';
import { C_DRIVER_CODE, findLineRange, GPIO_HDL_MODULES, type LineRange } from './hdl';
import type { GpioHdlModuleId } from './ports';
import {
  applyBsrr,
  GPIO_BSRR_BR_SHIFT,
  GPIO_LCKR_LCKK,
  GPIO_MODE_INPUT,
  GPIO_MODE_OUTPUT,
  GPIO_PUPD_DOWN,
  GPIO_PUPD_NONE,
  GPIO_PUPD_UP,
  setModerPin,
  setPupdrPin,
  toHex16,
  toHex32,
  toHex8,
  type GpioRegisterId,
} from './registers';

export type GpioMode = 'pp' | 'od' | 'input';
export type GpioPull = 'none' | 'up' | 'down';
export type GpioWriteStyle = 'bsrr' | 'rmw';
export type GpioScenario = 'normal' | 'isr_race' | 'lock';
export type PadLevel = 'HIGH' | 'LOW' | 'Hi-Z';
export type RegisterAccessKind =
  | 'none'
  | 'reset'
  | 'cpu_write'
  | 'cpu_read'
  | 'bsrr_atomic'
  | 'isr_write'
  | 'hw_sync'
  | 'lock_blocked';

export type GpioWireId =
  | 'ahb_wr'
  | 'ahb_rd'
  | 'regs_to_bsrr'
  | 'bsrr_to_regs'
  | 'regs_to_pad'
  | 'pad_to_ext'
  | 'ext_to_sync'
  | 'sync_to_regs'
  | 'lock_gate';

export interface GpioSimConfig {
  pin: number; // 0..7 (default 5 -> PA5)
  mode: GpioMode;
  pull: GpioPull;
  writeStyle: GpioWriteStyle;
  scenario: GpioScenario;
}

export const DEFAULT_GPIO_CONFIG: GpioSimConfig = {
  pin: 5,
  mode: 'pp',
  pull: 'none',
  writeStyle: 'bsrr',
  scenario: 'normal',
};

export interface GpioRegValues {
  MODER: number;
  OTYPER: number;
  PUPDR: number;
  IDR: number;
  ODR: number;
  BSRR: number;
  LCKR: number;
}

export interface GpioSnapshot {
  tick: number;
  phaseId: string;
  phaseLabel: BiText;
  bitTime: number; // Cycle index for display
  regs: GpioRegValues;
  prevRegs: GpioRegValues;
  activeRegister: GpioRegisterId;
  registerAccess: RegisterAccessKind;
  ahb: {
    active: boolean;
    write: 0 | 1;
    addr: number;
    wdata: number;
    rdata: number;
    source: 'none' | 'cpu' | 'isr';
  };
  bsrr: {
    active: boolean;
    bsMask: number;
    brMask: number;
    priorityConflict: number; // Bits where BS[n]==1 && BR[n]==1
  };
  pad: {
    pin: number;
    odrPin: 0 | 1;
    pmosOn: 0 | 1;
    nmosOn: 0 | 1;
    pullState: GpioPull;
    padLevel: PadLevel;
    extDrive: 0 | 1 | null;
    schmittIn: 0 | 1;
  };
  sync: {
    ff1: 0 | 1;
    ff2: 0 | 1;
    idrPin: 0 | 1;
    idrByte: number;
    isSyncing: boolean;
  };
  race: {
    isrPin: number;
    cpuCachedOdr: number | null;
    isrUpdated: boolean;
    lostUpdate: boolean;
    bothPreserved: boolean;
  };
  lock: {
    step: 0 | 1 | 2 | 3 | 4;
    locked: boolean;
    writeRejected: boolean;
    attemptedModer: number | null;
  };
  activeWires: GpioWireId[];
  cDriverRange: LineRange;
  hdlFocus: {
    moduleId: GpioHdlModuleId;
    range: LineRange;
  };
  headline: BiText;
  detail: BiText;
}

export interface GpioSimulationResult {
  config: GpioSimConfig;
  isrPin: number;
  snapshots: GpioSnapshot[];
  phases: PhaseSpan[];
  events: SimEvent[];
}

function cloneRegs(r: GpioRegValues): GpioRegValues {
  return { ...r };
}

function pullCode(pull: GpioPull): number {
  if (pull === 'up') return GPIO_PUPD_UP;
  if (pull === 'down') return GPIO_PUPD_DOWN;
  return GPIO_PUPD_NONE;
}

export function resolvePadStage(
  mode: GpioMode,
  pull: GpioPull,
  odrPin: 0 | 1,
  extDrive: 0 | 1 | null,
): { pmosOn: 0 | 1; nmosOn: 0 | 1; padLevel: PadLevel; schmittIn: 0 | 1 } {
  if (mode === 'input') {
    const driven: 0 | 1 = extDrive ?? (pull === 'up' ? 1 : 0);
    return {
      pmosOn: 0,
      nmosOn: 0,
      padLevel: extDrive === null && pull === 'none' ? 'Hi-Z' : driven === 1 ? 'HIGH' : 'LOW',
      schmittIn: driven,
    };
  }
  if (mode === 'pp') {
    return odrPin === 1
      ? { pmosOn: 1, nmosOn: 0, padLevel: 'HIGH', schmittIn: 1 }
      : { pmosOn: 0, nmosOn: 1, padLevel: 'LOW', schmittIn: 0 };
  }
  // Open-Drain: P-MOS is always OFF
  if (odrPin === 0) {
    return { pmosOn: 0, nmosOn: 1, padLevel: 'LOW', schmittIn: 0 };
  }
  if (pull === 'up') {
    return { pmosOn: 0, nmosOn: 0, padLevel: 'HIGH', schmittIn: 1 };
  }
  if (pull === 'down') {
    return { pmosOn: 0, nmosOn: 0, padLevel: 'LOW', schmittIn: 0 };
  }
  return { pmosOn: 0, nmosOn: 0, padLevel: 'Hi-Z', schmittIn: 0 };
}

// Precompute source line ranges once from the actual source strings
const C_LINES = {
  moder: findLineRange(C_DRIVER_CODE, 'GPIOA->MODER = (GPIOA->MODER'),
  otyperPupdr: findLineRange(C_DRIVER_CODE, 'GPIOA->OTYPER =', 'GPIOA->PUPDR  ='),
  bsrrSet: findLineRange(C_DRIVER_CODE, 'GPIOA->BSRR = (1U << pin);'),
  bsrrRst: findLineRange(C_DRIVER_CODE, 'GPIOA->BSRR = (1U << (pin + 16));'),
  bsrrPrio: findLineRange(C_DRIVER_CODE, 'BS priority over BR'),
  rmwRead: findLineRange(C_DRIVER_CODE, 'uint32_t tmp = GPIOA->ODR;'),
  rmwIsr: findLineRange(C_DRIVER_CODE, 'ISR preempts here'),
  rmwWrite: findLineRange(C_DRIVER_CODE, 'GPIOA->ODR = tmp | (1U << pin);'),
  idrRead: findLineRange(C_DRIVER_CODE, 'uint32_t in_val = (GPIOA->IDR'),
  lck1: findLineRange(C_DRIVER_CODE, 'Step 1: write LCKK=1'),
  lck2: findLineRange(C_DRIVER_CODE, 'Step 2: write LCKK=0'),
  lck3: findLineRange(C_DRIVER_CODE, 'Step 3: write LCKK=1'),
  lck4: findLineRange(C_DRIVER_CODE, 'Step 4: read locks MODER'),
  lckBlock: findLineRange(C_DRIVER_CODE, 'BLOCKED by hardware'),
};

const HDL_RANGES: Record<string, { moduleId: GpioHdlModuleId; range: LineRange }> = {
  regsReset: {
    moduleId: 'gpio_regs',
    range: findLineRange(GPIO_HDL_MODULES.gpio_regs.code, 'if (!hresetn_i) begin', 'lck_state_q <= LCK_IDLE;'),
  },
  regsModer: {
    moduleId: 'gpio_regs',
    range: findLineRange(GPIO_HDL_MODULES.gpio_regs.code, 'ADDR_MODER: begin', 'moder_q[i*2 +: 2]'),
  },
  regsOtyperPupdr: {
    moduleId: 'gpio_regs',
    range: findLineRange(GPIO_HDL_MODULES.gpio_regs.code, 'ADDR_OTYPER:', 'ADDR_PUPDR:'),
  },
  regsOdr: {
    moduleId: 'gpio_regs',
    range: findLineRange(GPIO_HDL_MODULES.gpio_regs.code, 'ADDR_ODR:'),
  },
  regsBsrr: {
    moduleId: 'gpio_regs',
    range: findLineRange(GPIO_HDL_MODULES.gpio_regs.code, 'ADDR_BSRR:'),
  },
  regsIdr: {
    moduleId: 'gpio_regs',
    range: findLineRange(GPIO_HDL_MODULES.gpio_regs.code, 'ADDR_IDR:'),
  },
  regsLckWr: {
    moduleId: 'gpio_regs',
    range: findLineRange(GPIO_HDL_MODULES.gpio_regs.code, 'ADDR_LCKR: if (!lock_active_o)', 'lck_state_q <= LCK_IDLE;'),
  },
  regsLckRd: {
    moduleId: 'gpio_regs',
    range: findLineRange(GPIO_HDL_MODULES.gpio_regs.code, 'Step 4: Read LCKR', 'lck_state_q <= LCK_LOCKED;'),
  },
  bsrrLogic: {
    moduleId: 'gpio_bsrr_logic',
    range: findLineRange(GPIO_HDL_MODULES.gpio_bsrr_logic.code, 'if (bsrr_wr_en_i)', 'odr_next_o = odr_curr_i;'),
  },
  bsrrPrio: {
    moduleId: 'gpio_bsrr_logic',
    range: findLineRange(GPIO_HDL_MODULES.gpio_bsrr_logic.code, 'bs_priority_hit_o =', 'odr_next_o = (odr_curr_i'),
  },
  padDriver: {
    moduleId: 'gpio_pad_driver',
    range: findLineRange(GPIO_HDL_MODULES.gpio_pad_driver.code, 'assign pmos_on_o =', 'assign nmos_on_o ='),
  },
  padPull: {
    moduleId: 'gpio_pad_driver',
    range: findLineRange(GPIO_HDL_MODULES.gpio_pad_driver.code, 'assign (weak1, weak0) pad_io', '1\'bz;'),
  },
  inputSync: {
    moduleId: 'gpio_input_sync',
    range: findLineRange(GPIO_HDL_MODULES.gpio_input_sync.code, 'sync_ff1_q <= schmitt_w;', 'sync_ff2_q <= sync_ff1_q;'),
  },
};

export function simulateGpio(rawConfig: GpioSimConfig): GpioSimulationResult {
  const pin = Math.max(0, Math.min(7, Math.floor(rawConfig.pin)));
  const config: GpioSimConfig = { ...rawConfig, pin };
  const pinMask = 1 << pin;
  const isrPin = (pin + 1) % 8;
  const isrMask = 1 << isrPin;
  const pinName = `PA${pin}`;
  const isrName = `PA${isrPin}`;

  const snapshots: GpioSnapshot[] = [];
  const phases: PhaseSpan[] = [];
  const events: SimEvent[] = [];

  let regs: GpioRegValues = {
    MODER: 0,
    OTYPER: 0,
    PUPDR: 0,
    IDR: 0,
    ODR: 0,
    BSRR: 0,
    LCKR: 0,
  };

  let syncFF1Byte = 0;
  let syncFF2Byte = 0;
  let currentPhase: PhaseSpan | null = null;
  let lockStep: 0 | 1 | 2 | 3 | 4 = 0;
  let locked = false;
  let cpuCachedOdr: number | null = null;
  let isrUpdated = false;
  let lostUpdate = false;
  let bothPreserved = false;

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

  const advanceSyncByte = (schmittByte: number) => {
    syncFF2Byte = syncFF1Byte;
    syncFF1Byte = schmittByte & 0xff;
    regs = { ...regs, IDR: syncFF2Byte };
  };

  const buildSchmittByte = (mode: GpioMode, pull: GpioPull, odr: number, extDrive: 0 | 1 | null): number => {
    let out = 0;
    for (let i = 0; i < 8; i++) {
      const odrBit = ((odr >>> i) & 1) as 0 | 1;
      const stage = resolvePadStage(
        i === pin ? mode : mode === 'input' ? 'input' : 'pp',
        i === pin ? pull : 'none',
        odrBit,
        i === pin ? extDrive : null,
      );
      if (stage.schmittIn === 1) out |= 1 << i;
    }
    return out;
  };

  const pushSnap = (opts: {
    activeRegister: GpioRegisterId;
    registerAccess: RegisterAccessKind;
    prevRegs: GpioRegValues;
    ahb?: GpioSnapshot['ahb'];
    bsrr?: GpioSnapshot['bsrr'];
    extDrive?: 0 | 1 | null;
    writeRejected?: boolean;
    attemptedModer?: number | null;
    activeWires: GpioWireId[];
    cDriverRange: LineRange;
    hdlFocus: { moduleId: GpioHdlModuleId; range: LineRange };
    headline: BiText;
    detail: BiText;
    syncOverrideMode?: GpioMode;
    isSyncing?: boolean;
  }) => {
    const phase = currentPhase!;
    const tick = snapshots.length;
    const effMode = opts.syncOverrideMode ?? config.mode;
    const odrPin = ((regs.ODR >>> pin) & 1) as 0 | 1;
    const ext = opts.extDrive ?? null;
    const padStage = resolvePadStage(effMode, config.pull, odrPin, ext);
    const ff1Pin = ((syncFF1Byte >>> pin) & 1) as 0 | 1;
    const ff2Pin = ((syncFF2Byte >>> pin) & 1) as 0 | 1;
    const idrPin = ((regs.IDR >>> pin) & 1) as 0 | 1;

    snapshots.push({
      tick,
      phaseId: phase.id,
      phaseLabel: phase.label,
      bitTime: tick,
      regs: cloneRegs(regs),
      prevRegs: opts.prevRegs,
      activeRegister: opts.activeRegister,
      registerAccess: opts.registerAccess,
      ahb: opts.ahb ?? { active: false, write: 0, addr: 0, wdata: 0, rdata: 0, source: 'none' },
      bsrr: opts.bsrr ?? { active: false, bsMask: 0, brMask: 0, priorityConflict: 0 },
      pad: {
        pin,
        odrPin,
        pmosOn: padStage.pmosOn,
        nmosOn: padStage.nmosOn,
        pullState: config.pull,
        padLevel: padStage.padLevel,
        extDrive: ext,
        schmittIn: padStage.schmittIn,
      },
      sync: {
        ff1: ff1Pin,
        ff2: ff2Pin,
        idrPin,
        idrByte: regs.IDR,
        isSyncing: Boolean(opts.isSyncing),
      },
      race: {
        isrPin,
        cpuCachedOdr,
        isrUpdated,
        lostUpdate,
        bothPreserved,
      },
      lock: {
        step: lockStep,
        locked,
        writeRejected: Boolean(opts.writeRejected),
        attemptedModer: opts.attemptedModer ?? null,
      },
      activeWires: opts.activeWires,
      cDriverRange: opts.cDriverRange,
      hdlFocus: opts.hdlFocus,
      headline: opts.headline,
      detail: opts.detail,
    });
  };

  // Helper: sync step keeping non-BSRR ticks clearing WO BSRR readout
  const stepResetBsrr = () => {
    regs = { ...regs, BSRR: 0 };
  };

  // ====== COMMON RESET PHASE (2 ticks) ======
  startPhase('reset', { vi: 'Reset', en: 'Reset' }, 'RST', '#64748b');
  pushEvent(
    'ev_reset',
    'cpu',
    { vi: 'RST', en: 'RST' },
    {
      vi: `Sau reset: tất cả thanh ghi GPIOA = 0x00000000, ${pinName} ở chế độ Input.`,
      en: `After reset: all GPIOA registers = 0x00000000, ${pinName} defaults to Input mode.`,
    },
    'MODER',
    '0x00000000',
  );
  for (let i = 0; i < 2; i++) {
    const prev = cloneRegs(regs);
    pushSnap({
      activeRegister: 'MODER',
      registerAccess: 'reset',
      prevRegs: prev,
      extDrive: config.mode === 'input' ? 0 : null,
      activeWires: [],
      cDriverRange: C_LINES.moder,
      hdlFocus: HDL_RANGES.regsReset,
      headline: { vi: `Trạng thái Reset — ${pinName} (Input Hi-Z)`, en: `Reset State — ${pinName} (Input Hi-Z)` },
      detail: {
        vi: 'Mọi thanh ghi về 0. P-MOS và N-MOS đều ngắt để bảo vệ chân khi khởi động.',
        en: 'All registers reset to 0. Both P-MOS and N-MOS are OFF to keep pads safe at boot.',
      },
      syncOverrideMode: 'input',
    });
  }

  // ====== SCENARIO 1: NORMAL ======
  if (config.scenario === 'normal') {
    const targetModer = setModerPin(
      0,
      pin,
      config.mode === 'input' ? GPIO_MODE_INPUT : GPIO_MODE_OUTPUT,
    );
    const targetOtyper = config.mode === 'od' ? pinMask : 0;
    const targetPupdr = setPupdrPin(0, pin, pullCode(config.pull));

    // Config MODER (2 ticks)
    startPhase('cfg_moder', { vi: 'Cấu hình MODER', en: 'Config MODER' }, 'MODE', '#3b82f6');
    pushEvent(
      'ev_moder',
      'cpu',
      { vi: `MODER`, en: `MODER` },
      {
        vi: `Cấu hình ${pinName} thành ${config.mode === 'input' ? 'Input (00)' : 'Output (01)'} trong MODER.`,
        en: `Configure ${pinName} as ${config.mode === 'input' ? 'Input (00)' : 'Output (01)'} in MODER.`,
      },
      'MODER',
      toHex16(targetModer),
    );
    for (let i = 0; i < 2; i++) {
      const prev = cloneRegs(regs);
      if (i === 1) {
        regs = { ...regs, MODER: targetModer };
      }
      pushSnap({
        activeRegister: 'MODER',
        registerAccess: 'cpu_write',
        prevRegs: prev,
        ahb: { active: true, write: 1, addr: 0x00, wdata: targetModer, rdata: 0, source: 'cpu' },
        extDrive: config.mode === 'input' ? 0 : null,
        activeWires: i === 1 ? ['ahb_wr', 'regs_to_pad'] : ['ahb_wr'],
        cDriverRange: C_LINES.moder,
        hdlFocus: HDL_RANGES.regsModer,
        headline: {
          vi: `Ghi GPIOA->MODER = ${toHex16(targetModer)} (${pinName}: ${config.mode === 'input' ? 'Input' : 'Output'})`,
          en: `Write GPIOA->MODER = ${toHex16(targetModer)} (${pinName}: ${config.mode === 'input' ? 'Input' : 'Output'})`,
        },
        detail: {
          vi: `Mỗi chân chiếm 2 bit trong MODER. ${pinName} dùng bit [${pin * 2 + 1}:${pin * 2}].`,
          en: `Each pin occupies 2 bits in MODER. ${pinName} uses bits [${pin * 2 + 1}:${pin * 2}].`,
        },
      });
    }

    // Config OTYPER & PUPDR (2 ticks)
    startPhase('cfg_pad', { vi: 'OTYPER/PUPDR', en: 'OTYPER/PUPDR' }, 'PAD', '#6366f1');
    for (let i = 0; i < 2; i++) {
      const prev = cloneRegs(regs);
      if (i === 0) {
        regs = { ...regs, OTYPER: targetOtyper };
      } else {
        regs = { ...regs, PUPDR: targetPupdr };
        const schmitt = buildSchmittByte(config.mode, config.pull, regs.ODR, config.mode === 'input' ? 0 : null);
        advanceSyncByte(schmitt);
      }
      pushSnap({
        activeRegister: i === 0 ? 'OTYPER' : 'PUPDR',
        registerAccess: 'cpu_write',
        prevRegs: prev,
        ahb: {
          active: true,
          write: 1,
          addr: i === 0 ? 0x04 : 0x0c,
          wdata: i === 0 ? targetOtyper : targetPupdr,
          rdata: 0,
          source: 'cpu',
        },
        extDrive: config.mode === 'input' ? 0 : null,
        activeWires: ['ahb_wr', 'regs_to_pad'],
        cDriverRange: C_LINES.otyperPupdr,
        hdlFocus: i === 0 ? HDL_RANGES.regsOtyperPupdr : HDL_RANGES.padPull,
        headline: {
          vi:
            i === 0
              ? `OTYPER = ${toHex8(targetOtyper)} (${config.mode === 'od' ? 'Open-Drain' : 'Push-Pull'})`
              : `PUPDR = ${toHex16(targetPupdr)} (Pull: ${config.pull.toUpperCase()})`,
          en:
            i === 0
              ? `OTYPER = ${toHex8(targetOtyper)} (${config.mode === 'od' ? 'Open-Drain' : 'Push-Pull'})`
              : `PUPDR = ${toHex16(targetPupdr)} (Pull: ${config.pull.toUpperCase()})`,
        },
        detail: {
          vi:
            i === 0
              ? config.mode === 'od'
                ? 'Open-Drain tắt vĩnh viễn P-MOS: chỉ có N-MOS kéo LOW.'
                : 'Push-Pull kích hoạt cả P-MOS và N-MOS để lái chủ động HIGH/LOW.'
              : config.pull === 'up'
                ? 'Trở Pull-Up nội nối pad lên VDD khi ngõ ra ở Hi-Z.'
                : config.pull === 'down'
                  ? 'Trở Pull-Down nội kéo pad về GND khi ngõ ra ở Hi-Z.'
                  : 'Không gắn trở kéo nội (Floating nếu không có nguồn lái).',
          en:
            i === 0
              ? config.mode === 'od'
                ? 'Open-Drain permanently disables P-MOS: only N-MOS pulls LOW.'
                : 'Push-Pull enables both P-MOS and N-MOS for active HIGH/LOW drive.'
              : config.pull === 'up'
                ? 'Internal Pull-Up ties pad weakly to VDD when driver is Hi-Z.'
                : config.pull === 'down'
                  ? 'Internal Pull-Down ties pad weakly to GND when driver is Hi-Z.'
                  : 'No internal pull resistor (pin floats when driver is Hi-Z).',
        },
      });
    }

    if (config.mode === 'input') {
      // INPUT MODE: external stimulus toggles pad LOW -> HIGH -> LOW demonstrating 2-FF sync latency!
      startPhase('ext_low', { vi: 'Pad LOW', en: 'Pad LOW' }, 'IN=0', '#64748b');
      for (let i = 0; i < 2; i++) {
        const prev = cloneRegs(regs);
        advanceSyncByte(buildSchmittByte('input', config.pull, regs.ODR, 0));
        pushSnap({
          activeRegister: 'IDR',
          registerAccess: 'hw_sync',
          prevRegs: prev,
          extDrive: 0,
          activeWires: ['ext_to_sync', 'sync_to_regs'],
          cDriverRange: C_LINES.idrRead,
          hdlFocus: HDL_RANGES.inputSync,
          headline: { vi: `Nguồn ngoài lái ${pinName} = LOW`, en: `External stimulus drives ${pinName} = LOW` },
          detail: {
            vi: 'Cả P-MOS và N-MOS đều tắt. Pad ổn định mức 0 → FF1=0, FF2=0, IDR=0.',
            en: 'Both P-MOS and N-MOS are OFF. Pad settles LOW → FF1=0, FF2=0, IDR=0.',
          },
        });
      }

      // Pulse HIGH — 2 clock edges to propagate to IDR!
      startPhase('ext_high', { vi: '2-FF Sync HIGH', en: '2-FF Sync HIGH' }, 'SYNC↑', '#059669');
      pushEvent(
        'ev_in_hi',
        'rx',
        { vi: 'PAD↑', en: 'PAD↑' },
        {
          vi: `Chân ${pinName} lên HIGH: cần đúng 2 chu kỳ HCLK qua FF1→FF2 để IDR cập nhật = 1.`,
          en: `${pinName} rises HIGH: takes exactly 2 HCLK cycles through FF1→FF2 before IDR becomes 1.`,
        },
        'IDR',
        `ID${pin}: 0→1`,
      );
      for (let i = 0; i < 5; i++) {
        const prev = cloneRegs(regs);
        advanceSyncByte(buildSchmittByte('input', config.pull, regs.ODR, 1));
        const ff1 = (syncFF1Byte >>> pin) & 1;
        const ff2 = (syncFF2Byte >>> pin) & 1;
        pushSnap({
          activeRegister: 'IDR',
          registerAccess: 'hw_sync',
          prevRegs: prev,
          extDrive: 1,
          isSyncing: i < 2,
          activeWires: i === 0 ? ['ext_to_sync'] : ['ext_to_sync', 'sync_to_regs'],
          cDriverRange: C_LINES.idrRead,
          hdlFocus: HDL_RANGES.inputSync,
          headline: {
            vi:
              i === 0
                ? `Cạnh 1: FF1 chốt = ${ff1}, FF2 vẫn = ${ff2} (đang chống metastability!)`
                : i === 1
                  ? `Cạnh 2: FF2 = ${ff2} → IDR[${pin}] cập nhật = 1!`
                  : `Ổn định: IDR[${pin}] = 1 phản ánh mức HIGH trên ${pinName}`,
            en:
              i === 0
                ? `Edge 1: FF1 latches ${ff1}, FF2 still ${ff2} (resolving metastability!)`
                : i === 1
                  ? `Edge 2: FF2 = ${ff2} → IDR[${pin}] updates to 1!`
                  : `Stable: IDR[${pin}] = 1 mirrors HIGH on ${pinName}`,
          },
          detail: {
            vi:
              i === 0
                ? 'Pad vừa lên HIGH nhưng IDR vẫn bằng 0 vì tín hiệu mới qua tầng Flip-Flop đầu tiên.'
                : i === 1
                  ? 'Sau đúng 2 chu kỳ HCLK, ngõ ra đồng bộ FF2 chốt vào thanh ghi đọc IDR.'
                  : 'CPU đọc GPIOA->IDR sẽ nhận mức logic sạch không bị nhiễu.',
            en:
              i === 0
                ? 'Pad is already HIGH but IDR remains 0 because the edge is only at FF1.'
                : i === 1
                  ? 'After exactly 2 HCLK cycles, synchronized FF2 propagates into read-only IDR.'
                  : 'Reading GPIOA->IDR now returns a glitch-free synchronized logic 1.',
          },
        });
      }

      // Drop back LOW — 2-FF falling sync
      startPhase('ext_fall', { vi: '2-FF Sync LOW', en: '2-FF Sync LOW' }, 'SYNC↓', '#0ea5e9');
      for (let i = 0; i < 4; i++) {
        const prev = cloneRegs(regs);
        advanceSyncByte(buildSchmittByte('input', config.pull, regs.ODR, 0));
        const ff1 = (syncFF1Byte >>> pin) & 1;
        const ff2 = (syncFF2Byte >>> pin) & 1;
        pushSnap({
          activeRegister: 'IDR',
          registerAccess: 'hw_sync',
          prevRegs: prev,
          extDrive: 0,
          isSyncing: i < 2,
          activeWires: ['ext_to_sync', 'sync_to_regs'],
          cDriverRange: C_LINES.idrRead,
          hdlFocus: HDL_RANGES.inputSync,
          headline: {
            vi: i === 0 ? `Pad về LOW: FF1=${ff1}, FF2=${ff2} (trễ 2 chu kỳ)` : `IDR[${pin}] = ${ff2}`,
            en: i === 0 ? `Pad drops LOW: FF1=${ff1}, FF2=${ff2} (2-cycle latency)` : `IDR[${pin}] = ${ff2}`,
          },
          detail: {
            vi: 'Độ trễ 2 chu kỳ clock giúp lọc metastability khi đọc tín hiệu bất đồng bộ từ bên ngoài.',
            en: 'The 2-cycle pipeline prevents metastability when sampling asynchronous external signals.',
          },
        });
      }
    } else {
      // OUTPUT MODE (PP or OD)
      // Step 1: Set pin = 1
      startPhase('set_pin', { vi: 'Đặt ODR=1', en: 'Set Pin=1' }, 'SET 1', '#ea580c');
      const setBsrr = pinMask;
      pushEvent(
        'ev_set',
        'tx',
        { vi: config.writeStyle === 'bsrr' ? 'BSRR SET' : 'ODR SET', en: config.writeStyle === 'bsrr' ? 'BSRR SET' : 'ODR SET' },
        {
          vi:
            config.writeStyle === 'bsrr'
              ? `Ghi nguyên tử BSRR = ${toHex32(setBsrr)} → ODR[${pin}]=1 trong 1 chu kỳ HCLK.`
              : `Đọc-Sửa-Ghi (RMW) thanh ghi ODR để đặt ODR[${pin}]=1.`,
          en:
            config.writeStyle === 'bsrr'
              ? `Atomic BSRR = ${toHex32(setBsrr)} sets ODR[${pin}]=1 in 1 HCLK cycle.`
              : `Read-Modify-Write (RMW) on ODR sets ODR[${pin}]=1.`,
        },
        config.writeStyle === 'bsrr' ? 'BSRR' : 'ODR',
        `OD${pin}: 0→1`,
      );

      if (config.writeStyle === 'bsrr') {
        for (let i = 0; i < 3; i++) {
          const prev = cloneRegs(regs);
          if (i === 0) {
            regs = { ...regs, BSRR: setBsrr, ODR: applyBsrr(regs.ODR, setBsrr) };
          } else {
            stepResetBsrr();
          }
          advanceSyncByte(buildSchmittByte(config.mode, config.pull, regs.ODR, null));
          const stage = resolvePadStage(config.mode, config.pull, 1, null);
          pushSnap({
            activeRegister: i === 0 ? 'BSRR' : 'ODR',
            registerAccess: i === 0 ? 'bsrr_atomic' : 'none',
            prevRegs: prev,
            ahb: i === 0 ? { active: true, write: 1, addr: 0x18, wdata: setBsrr, rdata: 0, source: 'cpu' } : undefined,
            bsrr: i === 0 ? { active: true, bsMask: pinMask, brMask: 0, priorityConflict: 0 } : undefined,
            activeWires:
              i === 0
                ? ['ahb_wr', 'regs_to_bsrr', 'bsrr_to_regs', 'regs_to_pad', 'pad_to_ext']
                : ['regs_to_pad', 'pad_to_ext', 'ext_to_sync', 'sync_to_regs'],
            cDriverRange: C_LINES.bsrrSet,
            hdlFocus: i === 0 ? HDL_RANGES.bsrrLogic : HDL_RANGES.padDriver,
            headline: {
              vi: `BSRR Set ${pinName} → Pad = ${stage.padLevel} (P-MOS=${stage.pmosOn}, N-MOS=${stage.nmosOn})`,
              en: `BSRR Set ${pinName} → Pad = ${stage.padLevel} (P-MOS=${stage.pmosOn}, N-MOS=${stage.nmosOn})`,
            },
            detail: {
              vi:
                config.mode === 'pp'
                  ? 'Push-Pull: P-MOS dẫn nối pad lên VDD → mức HIGH mạnh.'
                  : config.pull === 'up'
                    ? 'Open-Drain + Pull-Up: cả hai MOSFET tắt, trở Pull-Up kéo nhẹ lên HIGH.'
                    : config.pull === 'down'
                      ? 'Open-Drain + Pull-Down: cả hai MOSFET tắt, trở Pull-Down giữ LOW.'
                      : 'Open-Drain không trở kéo: cả hai MOSFET tắt → chân thả nổi Hi-Z!',
              en:
                config.mode === 'pp'
                  ? 'Push-Pull: P-MOS conducts and pulls pad strongly to VDD (HIGH).'
                  : config.pull === 'up'
                    ? 'Open-Drain + Pull-Up: both MOSFETs OFF, internal Pull-Up drives weak HIGH.'
                    : config.pull === 'down'
                      ? 'Open-Drain + Pull-Down: both MOSFETs OFF, Pull-Down holds weak LOW.'
                      : 'Open-Drain with no pull: both MOSFETs OFF → pad floats in Hi-Z!',
            },
          });
        }

        // Demonstrate BS priority over BR conflict (1 cycle + 2 hold)
        startPhase('bsrr_prio', { vi: 'Ưu tiên BS>BR', en: 'BS > BR Priority' }, 'PRIO', '#d97706');
        const conflictBsrr = pinMask | (pinMask << GPIO_BSRR_BR_SHIFT);
        pushEvent(
          'ev_prio',
          'irq',
          { vi: 'BS>BR', en: 'BS>BR' },
          {
            vi: `Ghi đồng thời BS[${pin}]=1 và BR[${pin}]=1 vào BSRR: phần cứng ưu tiên BS nên ${pinName} vẫn = 1.`,
            en: `Simultaneous BS[${pin}]=1 and BR[${pin}]=1 in BSRR: hardware gives BS priority so ${pinName} stays 1.`,
          },
          'BSRR',
          `BS=${toHex8(pinMask)} BR=${toHex8(pinMask)}`,
        );
        for (let i = 0; i < 3; i++) {
          const prev = cloneRegs(regs);
          if (i === 0) {
            regs = { ...regs, BSRR: conflictBsrr, ODR: applyBsrr(regs.ODR, conflictBsrr) };
          } else {
            stepResetBsrr();
          }
          advanceSyncByte(buildSchmittByte(config.mode, config.pull, regs.ODR, null));
          pushSnap({
            activeRegister: 'BSRR',
            registerAccess: 'bsrr_atomic',
            prevRegs: prev,
            ahb: i === 0 ? { active: true, write: 1, addr: 0x18, wdata: conflictBsrr, rdata: 0, source: 'cpu' } : undefined,
            bsrr:
              i === 0
                ? { active: true, bsMask: pinMask, brMask: pinMask, priorityConflict: pinMask }
                : undefined,
            activeWires: i === 0 ? ['ahb_wr', 'regs_to_bsrr', 'bsrr_to_regs', 'regs_to_pad'] : ['regs_to_pad', 'pad_to_ext'],
            cDriverRange: C_LINES.bsrrPrio,
            hdlFocus: HDL_RANGES.bsrrPrio,
            headline: {
              vi: `Xung đột BSRR: BS[${pin}]=1 & BR[${pin}]=1 → BS thắng (${pinName} giữ 1)`,
              en: `BSRR Conflict: BS[${pin}]=1 & BR[${pin}]=1 → BS wins (${pinName} stays 1)`,
            },
            detail: {
              vi: 'Trong gpio_bsrr_logic.sv, phép | bs_mask được thực hiện sau & ~br_mask nên Set luôn ưu tiên hơn Reset.',
              en: 'In gpio_bsrr_logic.sv, | bs_mask overrides & ~br_mask, guaranteeing Set always beats Reset.',
            },
          });
        }
      } else {
        // RMW Set sequence: Read ODR -> Modify -> Write ODR
        for (let i = 0; i < 3; i++) {
          const prev = cloneRegs(regs);
          const isRead = i === 0;
          const isWrite = i === 2;
          if (isWrite) {
            regs = { ...regs, ODR: regs.ODR | pinMask };
          }
          advanceSyncByte(buildSchmittByte(config.mode, config.pull, regs.ODR, null));
          pushSnap({
            activeRegister: 'ODR',
            registerAccess: isRead ? 'cpu_read' : isWrite ? 'cpu_write' : 'none',
            prevRegs: prev,
            ahb: isRead
              ? { active: true, write: 0, addr: 0x14, wdata: 0, rdata: regs.ODR, source: 'cpu' }
              : isWrite
                ? { active: true, write: 1, addr: 0x14, wdata: regs.ODR, rdata: 0, source: 'cpu' }
                : undefined,
            activeWires: isRead ? ['ahb_rd'] : isWrite ? ['ahb_wr', 'regs_to_pad', 'pad_to_ext'] : [],
            cDriverRange: isRead ? C_LINES.rmwRead : C_LINES.rmwWrite,
            hdlFocus: HDL_RANGES.regsOdr,
            headline: {
              vi: isRead ? 'RMW bước 1: CPU đọc ODR' : isWrite ? `RMW bước 3: Ghi lại ODR=${toHex8(regs.ODR)}` : 'RMW bước 2: ALU OR bit',
              en: isRead ? 'RMW Step 1: CPU reads ODR' : isWrite ? `RMW Step 3: Write back ODR=${toHex8(regs.ODR)}` : 'RMW Step 2: ALU OR bit',
            },
            detail: {
              vi: 'Ghi bằng ODR |= (1<<pin) tốn nhiều chu kỳ (đọc → sửa → ghi), dễ bị ISR chen ngang.',
              en: 'Updating via ODR |= (1<<pin) takes multiple cycles (read → modify → write) and is not ISR-safe.',
            },
          });
        }
      }

      // Step 2: Reset pin = 0
      startPhase('rst_pin', { vi: 'Xóa ODR=0', en: 'Reset Pin=0' }, 'RST 0', '#0ea5e9');
      const rstBsrr = pinMask << GPIO_BSRR_BR_SHIFT;
      pushEvent(
        'ev_rst_pin',
        'tx',
        { vi: config.writeStyle === 'bsrr' ? 'BSRR RST' : 'ODR RST', en: config.writeStyle === 'bsrr' ? 'BSRR RST' : 'ODR RST' },
        {
          vi:
            config.writeStyle === 'bsrr'
              ? `Ghi nguyên tử BSRR = ${toHex32(rstBsrr)} → ODR[${pin}]=0, N-MOS dẫn kéo LOW.`
              : `Ghi ODR xóa bit ${pin} về 0, N-MOS dẫn kéo pad LOW.`,
          en:
            config.writeStyle === 'bsrr'
              ? `Atomic BSRR = ${toHex32(rstBsrr)} clears ODR[${pin}]=0, N-MOS pulls LOW.`
              : `ODR write clears bit ${pin} to 0, N-MOS pulls pad LOW.`,
        },
        config.writeStyle === 'bsrr' ? 'BSRR' : 'ODR',
        `OD${pin}: 1→0`,
      );
      for (let i = 0; i < 4; i++) {
        const prev = cloneRegs(regs);
        if (i === 0) {
          if (config.writeStyle === 'bsrr') {
            regs = { ...regs, BSRR: rstBsrr, ODR: applyBsrr(regs.ODR, rstBsrr) };
          } else {
            regs = { ...regs, ODR: regs.ODR & ~pinMask };
          }
        } else {
          stepResetBsrr();
        }
        advanceSyncByte(buildSchmittByte(config.mode, config.pull, regs.ODR, null));
        pushSnap({
          activeRegister: i === 0 && config.writeStyle === 'bsrr' ? 'BSRR' : 'ODR',
          registerAccess: i === 0 ? (config.writeStyle === 'bsrr' ? 'bsrr_atomic' : 'cpu_write') : 'none',
          prevRegs: prev,
          ahb:
            i === 0
              ? {
                  active: true,
                  write: 1,
                  addr: config.writeStyle === 'bsrr' ? 0x18 : 0x14,
                  wdata: config.writeStyle === 'bsrr' ? rstBsrr : regs.ODR,
                  rdata: 0,
                  source: 'cpu',
                }
              : undefined,
          bsrr:
            i === 0 && config.writeStyle === 'bsrr'
              ? { active: true, bsMask: 0, brMask: pinMask, priorityConflict: 0 }
              : undefined,
          activeWires:
            i === 0
              ? config.writeStyle === 'bsrr'
                ? ['ahb_wr', 'regs_to_bsrr', 'bsrr_to_regs', 'regs_to_pad', 'pad_to_ext']
                : ['ahb_wr', 'regs_to_pad', 'pad_to_ext']
              : ['regs_to_pad', 'pad_to_ext', 'ext_to_sync', 'sync_to_regs'],
          cDriverRange: config.writeStyle === 'bsrr' ? C_LINES.bsrrRst : C_LINES.rmwWrite,
          hdlFocus: i === 0 && config.writeStyle === 'bsrr' ? HDL_RANGES.bsrrLogic : HDL_RANGES.padDriver,
          headline: {
            vi: `Reset ${pinName} → N-MOS ON, Pad = LOW (GND)`,
            en: `Reset ${pinName} → N-MOS ON, Pad = LOW (GND)`,
          },
          detail: {
            vi: 'Cả Push-Pull và Open-Drain đều bật N-MOS khi ODR=0 để xả pad chắc chắn xuống mức GND.',
            en: 'Both Push-Pull and Open-Drain turn N-MOS ON when ODR=0 to sink the pad firmly to GND.',
          },
        });
      }
    }
  }

  // ====== SCENARIO 2: ISR RACE (RMW LOST UPDATE vs BSRR ATOMIC) ======
  if (config.scenario === 'isr_race') {
    const moderBoth = setModerPin(setModerPin(0, pin, GPIO_MODE_OUTPUT), isrPin, GPIO_MODE_OUTPUT);
    const otyperVal = config.mode === 'od' ? pinMask | isrMask : 0;
    const pupdrVal = setPupdrPin(0, pin, pullCode(config.pull));

    startPhase('cfg_both', { vi: `Cấu hình ${pinName}&${isrName}`, en: `Cfg ${pinName}&${isrName}` }, 'CFG', '#3b82f6');
    for (let i = 0; i < 2; i++) {
      const prev = cloneRegs(regs);
      if (i === 1) {
        regs = { ...regs, MODER: moderBoth, OTYPER: otyperVal, PUPDR: pupdrVal };
      }
      pushSnap({
        activeRegister: 'MODER',
        registerAccess: 'cpu_write',
        prevRegs: prev,
        ahb: { active: true, write: 1, addr: 0x00, wdata: moderBoth, rdata: 0, source: 'cpu' },
        activeWires: ['ahb_wr', 'regs_to_pad'],
        cDriverRange: C_LINES.moder,
        hdlFocus: HDL_RANGES.regsModer,
        headline: {
          vi: `Đặt ${pinName} (Main Task) & ${isrName} (ISR) cùng làm Output`,
          en: `Configure ${pinName} (Main Task) & ${isrName} (ISR) as Outputs`,
        },
        detail: {
          vi:
            config.writeStyle === 'rmw'
              ? 'So sánh: CPU sắp thực hiện Read-Modify-Write trên ODR trong khi ISR chen ngang!'
              : 'So sánh: CPU và ISR đều dùng BSRR nguyên tử 1 chu kỳ — không bao giờ mất bit!',
          en:
            config.writeStyle === 'rmw'
              ? 'Race demo: CPU is about to run Read-Modify-Write on ODR while an ISR preempts!'
              : 'Safe demo: Both CPU and ISR use single-cycle atomic BSRR — zero lost updates!',
        },
      });
    }

    if (config.writeStyle === 'rmw') {
      // Step 1: CPU reads ODR = 0x00
      startPhase('cpu_rd', { vi: 'CPU đọc ODR', en: 'CPU Read ODR' }, 'RD', '#2563eb');
      for (let i = 0; i < 2; i++) {
        const prev = cloneRegs(regs);
        if (i === 0) cpuCachedOdr = regs.ODR;
        pushSnap({
          activeRegister: 'ODR',
          registerAccess: 'cpu_read',
          prevRegs: prev,
          ahb: { active: true, write: 0, addr: 0x14, wdata: 0, rdata: regs.ODR, source: 'cpu' },
          activeWires: ['ahb_rd'],
          cDriverRange: C_LINES.rmwRead,
          hdlFocus: HDL_RANGES.regsOdr,
          headline: {
            vi: `Main Task đọc ODR = ${toHex8(cpuCachedOdr ?? 0)} vào thanh ghi CPU`,
            en: `Main Task reads ODR = ${toHex8(cpuCachedOdr ?? 0)} into CPU register`,
          },
          detail: {
            vi: `CPU lưu tạm giá trị cũ tmp = ${toHex8(cpuCachedOdr ?? 0)} trước khi tính tmp | (1<<${pin}).`,
            en: `CPU caches stale snapshot tmp = ${toHex8(cpuCachedOdr ?? 0)} before computing tmp | (1<<${pin}).`,
          },
        });
      }

      // Step 2: ISR preempts and sets isrPin!
      startPhase('isr_hit', { vi: 'ISR chen ngang', en: 'ISR Preempts' }, 'ISR!', '#7c3aed');
      pushEvent(
        'ev_isr',
        'irq',
        { vi: `ISR ${isrName}=1`, en: `ISR ${isrName}=1` },
        {
          vi: `ISR ngắt ngang giữa chừng, bật ${isrName}=1 qua BSRR → ODR = ${toHex8(isrMask)}.`,
          en: `ISR preempts mid-RMW and sets ${isrName}=1 via BSRR → ODR = ${toHex8(isrMask)}.`,
        },
        'BSRR',
        `OD${isrPin}: 0→1`,
      );
      for (let i = 0; i < 3; i++) {
        const prev = cloneRegs(regs);
        if (i === 0) {
          regs = { ...regs, BSRR: isrMask, ODR: applyBsrr(regs.ODR, isrMask) };
          isrUpdated = true;
        } else {
          stepResetBsrr();
        }
        advanceSyncByte(buildSchmittByte(config.mode, config.pull, regs.ODR, null));
        pushSnap({
          activeRegister: i === 0 ? 'BSRR' : 'ODR',
          registerAccess: 'isr_write',
          prevRegs: prev,
          ahb:
            i === 0
              ? { active: true, write: 1, addr: 0x18, wdata: isrMask, rdata: 0, source: 'isr' }
              : undefined,
          bsrr: i === 0 ? { active: true, bsMask: isrMask, brMask: 0, priorityConflict: 0 } : undefined,
          activeWires: i === 0 ? ['ahb_wr', 'regs_to_bsrr', 'bsrr_to_regs', 'regs_to_pad'] : ['regs_to_pad'],
          cDriverRange: C_LINES.rmwIsr,
          hdlFocus: HDL_RANGES.bsrrLogic,
          headline: {
            vi: `⚡ ISR chiếm quyền: bật ${isrName} = 1 → ODR = ${toHex8(regs.ODR)}`,
            en: `⚡ ISR preempts: sets ${isrName} = 1 → ODR = ${toHex8(regs.ODR)}`,
          },
          detail: {
            vi: `Bây giờ giá trị tmp = ${toHex8(cpuCachedOdr ?? 0)} trong CPU đã trở nên CŨ (lỗi thời)!`,
            en: `The CPU's cached tmp = ${toHex8(cpuCachedOdr ?? 0)} is now STALE!`,
          },
        });
      }

      // Step 3: CPU writes stale value -> LOST UPDATE!
      startPhase('race_bug', { vi: 'Mất bit ISR!', en: 'Lost Update!' }, 'BUG!', '#e11d48');
      const staleWriteVal = (cpuCachedOdr ?? 0) | pinMask;
      pushEvent(
        'ev_lost',
        'error',
        { vi: 'MẤT BIT!', en: 'LOST!' },
        {
          vi: `LỖI RACE: CPU ghi đè ODR = ${toHex8(staleWriteVal)} (từ tmp cũ), XÓA MẤT bit ${isrName} mà ISR vừa bật!`,
          en: `RACE BUG: CPU writes stale ODR = ${toHex8(staleWriteVal)}, OVERWRITING and losing ${isrName} set by ISR!`,
        },
        'ODR',
        `${isrName}: 1→0 (MẤT!)`,
      );
      for (let i = 0; i < 4; i++) {
        const prev = cloneRegs(regs);
        if (i === 0) {
          regs = { ...regs, ODR: staleWriteVal };
          lostUpdate = true;
        }
        advanceSyncByte(buildSchmittByte(config.mode, config.pull, regs.ODR, null));
        pushSnap({
          activeRegister: 'ODR',
          registerAccess: 'cpu_write',
          prevRegs: prev,
          ahb:
            i === 0
              ? { active: true, write: 1, addr: 0x14, wdata: staleWriteVal, rdata: 0, source: 'cpu' }
              : undefined,
          activeWires: i === 0 ? ['ahb_wr', 'regs_to_pad'] : ['regs_to_pad'],
          cDriverRange: C_LINES.rmwWrite,
          hdlFocus: HDL_RANGES.regsOdr,
          headline: {
            vi: `❌ LOST UPDATE! ODR = ${toHex8(regs.ODR)} (${pinName}=1, nhưng ${isrName}=0!)`,
            en: `❌ LOST UPDATE! ODR = ${toHex8(regs.ODR)} (${pinName}=1, but ${isrName}=0!)`,
          },
          detail: {
            vi: 'Hãy chuyển Write Style sang BSRR để thấy cách sửa lỗi race condition triệt để ở mức phần cứng.',
            en: 'Switch Write Style to BSRR to see how hardware eliminates this race condition completely.',
          },
        });
      }
    } else {
      // SAFE ATOMIC BSRR RACE SCENARIO
      startPhase('cpu_prep', { vi: 'Chuẩn bị BSRR', en: 'Prepare BSRR' }, 'PREP', '#0ea5e9');
      for (let i = 0; i < 2; i++) {
        const prev = cloneRegs(regs);
        pushSnap({
          activeRegister: 'BSRR',
          registerAccess: 'none',
          prevRegs: prev,
          activeWires: [],
          cDriverRange: C_LINES.bsrrSet,
          hdlFocus: HDL_RANGES.bsrrLogic,
          headline: {
            vi: `Main Task không cần đọc ODR — chuẩn bị ghi BSRR = ${toHex32(pinMask)}`,
            en: `Main Task skips ODR read — prepares atomic BSRR = ${toHex32(pinMask)}`,
          },
          detail: {
            vi: 'Vì không có bước đọc-sửa trung gian, dù ISR có chen vào cũng không tạo ra dữ liệu cũ.',
            en: 'With no read-modify cache, an intervening ISR cannot make anything stale.',
          },
        });
      }

      startPhase('isr_hit', { vi: 'ISR chen ngang', en: 'ISR Preempts' }, 'ISR!', '#7c3aed');
      pushEvent(
        'ev_isr_safe',
        'irq',
        { vi: `ISR ${isrName}=1`, en: `ISR ${isrName}=1` },
        {
          vi: `ISR bật ${isrName}=1 bằng BSRR → ODR = ${toHex8(isrMask)}.`,
          en: `ISR sets ${isrName}=1 via BSRR → ODR = ${toHex8(isrMask)}.`,
        },
        'BSRR',
        `OD${isrPin}: 0→1`,
      );
      for (let i = 0; i < 3; i++) {
        const prev = cloneRegs(regs);
        if (i === 0) {
          regs = { ...regs, BSRR: isrMask, ODR: applyBsrr(regs.ODR, isrMask) };
          isrUpdated = true;
        } else {
          stepResetBsrr();
        }
        advanceSyncByte(buildSchmittByte(config.mode, config.pull, regs.ODR, null));
        pushSnap({
          activeRegister: i === 0 ? 'BSRR' : 'ODR',
          registerAccess: 'isr_write',
          prevRegs: prev,
          ahb: i === 0 ? { active: true, write: 1, addr: 0x18, wdata: isrMask, rdata: 0, source: 'isr' } : undefined,
          bsrr: i === 0 ? { active: true, bsMask: isrMask, brMask: 0, priorityConflict: 0 } : undefined,
          activeWires: i === 0 ? ['ahb_wr', 'regs_to_bsrr', 'bsrr_to_regs', 'regs_to_pad'] : ['regs_to_pad'],
          cDriverRange: C_LINES.rmwIsr,
          hdlFocus: HDL_RANGES.bsrrLogic,
          headline: {
            vi: `⚡ ISR chiếm quyền: bật ${isrName}=1 → ODR = ${toHex8(regs.ODR)}`,
            en: `⚡ ISR preempts: sets ${isrName}=1 → ODR = ${toHex8(regs.ODR)}`,
          },
          detail: {
            vi: `Trạng thái ${isrName}=1 đã nằm an toàn trong thanh ghi phần cứng odr_q.`,
            en: `${isrName}=1 is safely latched inside hardware register odr_q.`,
          },
        });
      }

      startPhase('race_safe', { vi: 'An toàn!', en: 'Atomic Safe!' }, 'SAFE', '#059669');
      pushEvent(
        'ev_safe',
        'rx',
        { vi: 'AN TOÀN', en: 'PRESERVED' },
        {
          vi: `BSRR nguyên tử gộp ${pinName}=1 vào odr_q hiện tại → giữ NGUYÊN cả ${pinName}=1 lẫn ${isrName}=1!`,
          en: `Atomic BSRR merges ${pinName}=1 with live odr_q → BOTH ${pinName}=1 and ${isrName}=1 preserved!`,
        },
        'ODR',
        `${pinName}=1 & ${isrName}=1`,
      );
      for (let i = 0; i < 4; i++) {
        const prev = cloneRegs(regs);
        if (i === 0) {
          regs = { ...regs, BSRR: pinMask, ODR: applyBsrr(regs.ODR, pinMask) };
          bothPreserved = true;
        } else {
          stepResetBsrr();
        }
        advanceSyncByte(buildSchmittByte(config.mode, config.pull, regs.ODR, null));
        pushSnap({
          activeRegister: i === 0 ? 'BSRR' : 'ODR',
          registerAccess: i === 0 ? 'bsrr_atomic' : 'none',
          prevRegs: prev,
          ahb: i === 0 ? { active: true, write: 1, addr: 0x18, wdata: pinMask, rdata: 0, source: 'cpu' } : undefined,
          bsrr: i === 0 ? { active: true, bsMask: pinMask, brMask: 0, priorityConflict: 0 } : undefined,
          activeWires: i === 0 ? ['ahb_wr', 'regs_to_bsrr', 'bsrr_to_regs', 'regs_to_pad'] : ['regs_to_pad'],
          cDriverRange: C_LINES.bsrrSet,
          hdlFocus: HDL_RANGES.bsrrLogic,
          headline: {
            vi: `✅ ATOMIC SAFE! ODR = ${toHex8(regs.ODR)} (${pinName}=1 VÀ ${isrName}=1)`,
            en: `✅ ATOMIC SAFE! ODR = ${toHex8(regs.ODR)} (${pinName}=1 AND ${isrName}=1)`,
          },
          detail: {
            vi: 'gpio_bsrr_logic chỉ thay đổi bit được ghi 1 trong BS/BR và giữ nguyên mọi bit còn lại.',
            en: 'gpio_bsrr_logic only modifies bits flagged in BS/BR and leaves all other pins untouched.',
          },
        });
      }
    }
  }

  // ====== SCENARIO 3: LCKR 4-STEP LOCK SEQUENCE ======
  if (config.scenario === 'lock') {
    const initialModer = setModerPin(0, pin, GPIO_MODE_OUTPUT);
    const attemptModer = setModerPin(0, pin, GPIO_MODE_INPUT);

    startPhase('cfg_init', { vi: 'Ghi MODER', en: 'Set MODER' }, 'MODE', '#3b82f6');
    for (let i = 0; i < 2; i++) {
      const prev = cloneRegs(regs);
      if (i === 1) regs = { ...regs, MODER: initialModer };
      pushSnap({
        activeRegister: 'MODER',
        registerAccess: 'cpu_write',
        prevRegs: prev,
        ahb: { active: true, write: 1, addr: 0x00, wdata: initialModer, rdata: 0, source: 'cpu' },
        activeWires: ['ahb_wr', 'regs_to_pad'],
        cDriverRange: C_LINES.moder,
        hdlFocus: HDL_RANGES.regsModer,
        headline: {
          vi: `Khởi tạo MODER cho ${pinName} = Output (01) trước khi khóa`,
          en: `Initialize MODER for ${pinName} = Output (01) before locking`,
        },
        detail: {
          vi: 'Cấu hình chân an toàn trước khi chạy chuỗi khóa 4 bước trên thanh ghi LCKR.',
          en: 'Set the safe pin mode before executing the 4-step LCKR lock sequence.',
        },
      });
    }

    const steps: Array<{
      id: string;
      short: string;
      color: string;
      val: number;
      isRead: boolean;
      stepNum: 1 | 2 | 3 | 4;
      cRange: LineRange;
      viHead: string;
      enHead: string;
      viDet: string;
      enDet: string;
    }> = [
      {
        id: 'lck_1',
        short: 'LCK 1',
        color: '#8b5cf6',
        val: GPIO_LCKR_LCKK | pinMask,
        isRead: false,
        stepNum: 1,
        cRange: C_LINES.lck1,
        viHead: `Bước 1/4: Ghi LCKR = ${toHex32(GPIO_LCKR_LCKK | pinMask)} (LCKK=1)`,
        enHead: `Step 1/4: Write LCKR = ${toHex32(GPIO_LCKR_LCKK | pinMask)} (LCKK=1)`,
        viDet: 'FSM chuyển LCK_IDLE → LCK_WR1 và lưu mặt nạ chân cần khóa.',
        enDet: 'FSM moves LCK_IDLE → LCK_WR1 and captures the target pin mask.',
      },
      {
        id: 'lck_2',
        short: 'LCK 0',
        color: '#a855f7',
        val: pinMask,
        isRead: false,
        stepNum: 2,
        cRange: C_LINES.lck2,
        viHead: `Bước 2/4: Ghi LCKR = ${toHex32(pinMask)} (LCKK=0)`,
        enHead: `Step 2/4: Write LCKR = ${toHex32(pinMask)} (LCKK=0)`,
        viDet: 'FSM chuyển LCK_WR1 → LCK_WR0.',
        enDet: 'FSM moves LCK_WR1 → LCK_WR0.',
      },
      {
        id: 'lck_3',
        short: 'LCK 1',
        color: '#9333ea',
        val: GPIO_LCKR_LCKK | pinMask,
        isRead: false,
        stepNum: 3,
        cRange: C_LINES.lck3,
        viHead: `Bước 3/4: Ghi LCKR = ${toHex32(GPIO_LCKR_LCKK | pinMask)} (LCKK=1)`,
        enHead: `Step 3/4: Write LCKR = ${toHex32(GPIO_LCKR_LCKK | pinMask)} (LCKK=1)`,
        viDet: 'FSM chuyển LCK_WR0 → LCK_WR1_AGAIN, chờ bước đọc xác nhận.',
        enDet: 'FSM moves LCK_WR0 → LCK_WR1_AGAIN, waiting for the confirm read.',
      },
      {
        id: 'lck_4',
        short: 'RD LCK',
        color: '#059669',
        val: GPIO_LCKR_LCKK | pinMask,
        isRead: true,
        stepNum: 4,
        cRange: C_LINES.lck4,
        viHead: `Bước 4/4: Đọc LCKR → LCKK=1 ĐÃ KHÓA!`,
        enHead: `Step 4/4: Read LCKR → LCKK=1 LOCKED!`,
        viDet: `Khóa thành công! Từ lúc này mọi lệnh ghi sửa MODER[${pin * 2 + 1}:${pin * 2}] đều bị phần cứng chặn tới lần Reset.`,
        enDet: `Lock engaged! Writes to MODER[${pin * 2 + 1}:${pin * 2}] are now blocked in hardware until reset.`,
      },
    ];

    for (const st of steps) {
      startPhase(st.id, { vi: st.viHead, en: st.enHead }, st.short, st.color);
      if (st.stepNum === 4) {
        pushEvent(
          'ev_locked',
          'irq',
          { vi: 'LOCKED', en: 'LOCKED' },
          {
            vi: `Hoàn tất chuỗi 1→0→1→read: ${pinName} MODER đã khóa cứng.`,
            en: `1→0→1→read sequence complete: ${pinName} MODER is now hardware-locked.`,
          },
          'LCKR',
          'LCKK=1',
        );
      }
      for (let i = 0; i < 2; i++) {
        const prev = cloneRegs(regs);
        if (i === 0) {
          lockStep = st.stepNum;
          regs = { ...regs, LCKR: st.val };
          if (st.isRead) locked = true;
        }
        pushSnap({
          activeRegister: 'LCKR',
          registerAccess: st.isRead ? 'cpu_read' : 'cpu_write',
          prevRegs: prev,
          ahb: {
            active: true,
            write: st.isRead ? 0 : 1,
            addr: 0x1c,
            wdata: st.isRead ? 0 : st.val,
            rdata: st.isRead ? st.val : 0,
            source: 'cpu',
          },
          activeWires: st.isRead ? ['ahb_rd', 'lock_gate'] : ['ahb_wr', 'lock_gate'],
          cDriverRange: st.cRange,
          hdlFocus: st.isRead ? HDL_RANGES.regsLckRd : HDL_RANGES.regsLckWr,
          headline: { vi: st.viHead, en: st.enHead },
          detail: { vi: st.viDet, en: st.enDet },
        });
      }
    }

    // Attempt forbidden MODER write!
    startPhase('moder_blocked', { vi: 'Ghi bị chặn!', en: 'Write Blocked!' }, 'BLOCK', '#e11d48');
    pushEvent(
      'ev_blocked',
      'error',
      { vi: 'CHẶN!', en: 'BLOCKED' },
      {
        vi: `CPU thử ghi MODER = ${toHex16(attemptModer)} nhưng phần cứng TỪ CHỐI vì LCKR.LCKK=1!`,
        en: `CPU attempts MODER = ${toHex16(attemptModer)}, but hardware REJECTS it because LCKR.LCKK=1!`,
      },
      'MODER',
      `${toHex16(initialModer)} (giữ nguyên)`,
    );
    for (let i = 0; i < 4; i++) {
      const prev = cloneRegs(regs);
      pushSnap({
        activeRegister: 'MODER',
        registerAccess: 'lock_blocked',
        prevRegs: prev,
        ahb:
          i < 2
            ? { active: true, write: 1, addr: 0x00, wdata: attemptModer, rdata: 0, source: 'cpu' }
            : undefined,
        writeRejected: true,
        attemptedModer: attemptModer,
        activeWires: i < 2 ? ['ahb_wr', 'lock_gate'] : ['lock_gate'],
        cDriverRange: C_LINES.lckBlock,
        hdlFocus: HDL_RANGES.regsModer,
        headline: {
          vi: `🔒 BỊ CHẶN! MODER giữ nguyên ${toHex16(regs.MODER)} (bỏ qua ${toHex16(attemptModer)})`,
          en: `🔒 BLOCKED! MODER stays ${toHex16(regs.MODER)} (ignored ${toHex16(attemptModer)})`,
        },
        detail: {
          vi: `Cổng khóa (!(lock_active_o && lck_mask_q[${pin}])) chặn lệnh ghi sai lệch từ firmware bị lỗi.`,
          en: `Hardware gate (!(lock_active_o && lck_mask_q[${pin}])) protects pin direction against stray writes.`,
        },
      });
    }
  }

  // ====== FINAL DONE HOLD PHASE (2 ticks) ======
  startPhase('done', { vi: 'Hoàn tất', en: 'Done' }, 'DONE', '#64748b');
  for (let i = 0; i < 2; i++) {
    const prev = cloneRegs(regs);
    stepResetBsrr();
    pushSnap({
      activeRegister: config.scenario === 'lock' ? 'MODER' : config.mode === 'input' ? 'IDR' : 'ODR',
      registerAccess: 'none',
      prevRegs: prev,
      extDrive: config.mode === 'input' ? 0 : null,
      activeWires: ['regs_to_pad', 'pad_to_ext', 'ext_to_sync', 'sync_to_regs'],
      cDriverRange:
        config.scenario === 'lock'
          ? C_LINES.lckBlock
          : config.scenario === 'isr_race'
            ? config.writeStyle === 'rmw'
              ? C_LINES.rmwWrite
              : C_LINES.bsrrSet
            : config.mode === 'input'
              ? C_LINES.idrRead
              : C_LINES.bsrrSet,
      hdlFocus:
        config.scenario === 'lock'
          ? HDL_RANGES.regsModer
          : config.mode === 'input'
            ? HDL_RANGES.inputSync
            : HDL_RANGES.padDriver,
      headline: { vi: 'Hoàn tất mô phỏng chu kỳ GPIO', en: 'GPIO Simulation Complete' },
      detail: {
        vi: 'Thay đổi chế độ (PP/OD/Input), trở kéo, kiểu ghi (BSRR/RMW) hoặc kịch bản ở thanh cấu hình phía trên.',
        en: 'Change mode (PP/OD/Input), pull resistor, write style (BSRR/RMW), or scenario in the config bar above.',
      },
    });
  }

  closePhase();

  return {
    config,
    isrPin,
    snapshots,
    phases,
    events,
  };
}
