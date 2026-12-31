import type { BiText } from '../../platform/i18n';
import type { PhaseSpan, SimEvent } from '../../platform/types';
import { C_DRIVER_CODE, findLineRange, WDT_HDL_MODULES, type LineRange } from './hdl';
import type { WdtHdlModuleId } from './ports';
import {
  prescalerToWdgtb,
  toHex8,
  WWDG_CFR_EWI,
  WWDG_CFR_RESET,
  WWDG_CFR_WDGTB_SHIFT,
  WWDG_CR_RESET,
  WWDG_CR_T_MASK,
  WWDG_CR_WDGA,
  WWDG_SR_EWIF,
  WWDG_SR_RESET,
  WWDG_T_EWI_THRESHOLD,
  type WdtRegisterId,
} from './registers';

export type WdtMode = 'window' | 'free';
export type WdtInitialT = 0x4a | 0x4e | 0x52;
export type WdtPrescaler = 1 | 2 | 4;
export type WdtScenario = 'normal_feed' | 'early_feed' | 'timeout';
export type RegisterAccessKind = 'none' | 'cpu_write' | 'cpu_read' | 'hw_update' | 'reset';

export type WdtWireId =
  | 'apb_bus'
  | 'regs_to_psc'
  | 'ck_wdt'
  | 'regs_to_cnt'
  | 'regs_to_chk'
  | 'cnt_to_regs'
  | 'cnt_to_chk'
  | 'chk_ewif'
  | 'irq_line'
  | 'rst_line';

export interface WdtSimConfig {
  mode: WdtMode;
  initialT: WdtInitialT;
  windowW: number;        // 0x44..0x50 (ignored in 'free' mode where W=0x7F)
  prescaler: WdtPrescaler;
  scenario: WdtScenario;
  ewiEnable: boolean;
}

export const DEFAULT_WDT_CONFIG: WdtSimConfig = {
  mode: 'window',
  initialT: 0x4e,
  windowW: 0x49,
  prescaler: 1,
  scenario: 'normal_feed',
  ewiEnable: true,
};

export interface WdtRegValues {
  CR: number;
  CFR: number;
  SR: number;
}

export type WdtMarkerKind = 'FEED_OK' | 'FEED_EARLY' | 'EWI' | 'TIMEOUT_RST';

export interface WdtSnapshot {
  tick: number;
  phaseId: string;
  phaseLabel: BiText;
  bitTime: number; // Elapsed ck_wdt steps (float)
  regs: WdtRegValues;
  prevRegs: WdtRegValues;
  activeRegister: WdtRegisterId;
  registerAccess: RegisterAccessKind;
  apb: {
    active: boolean;
    psel: 0 | 1;
    penable: 0 | 1;
    pwrite: 0 | 1;
    paddr: number;
    pwdata: number;
    prdata: number;
  };
  prescaler: {
    wdgtb: number;
    div: WdtPrescaler;
    cnt: number;
    ckWdt: 0 | 1;
  };
  counter: {
    tVal: number;
    wdga: 0 | 1;
    t6: 0 | 1;
    prevT6: 0 | 1;
    reloaded: boolean;
    underflow: boolean;
  };
  windowChk: {
    windowW: number;
    effectiveW: number;
    inSafeWindow: boolean;
    inForbiddenZone: boolean;
    feedWr: 0 | 1;
    earlyFault: 0 | 1;
    timeoutFault: 0 | 1;
    rstOut: 0 | 1;
    ewif: 0 | 1;
    irqOut: 0 | 1;
  };
  marker?: WdtMarkerKind;
  activeWires: WdtWireId[];
  cDriverRange: LineRange;
  hdlFocus: {
    moduleId: WdtHdlModuleId;
    range: LineRange;
  };
  headline: BiText;
  detail: BiText;
}

export interface WdtSimulationResult {
  config: WdtSimConfig;
  effectiveWindowW: number;
  snapshots: WdtSnapshot[];
  phases: PhaseSpan[];
  events: SimEvent[];
}

function cloneRegs(r: WdtRegValues): WdtRegValues {
  return { ...r };
}

// Precompute source anchor line ranges from actual source strings
const C_LINES = {
  reset: findLineRange(C_DRIVER_CODE, '1. Reset state'),
  cfgCfr: findLineRange(C_DRIVER_CODE, 'WWDG->CFR ='),
  cfgCr: findLineRange(C_DRIVER_CODE, '3. Load initial counter', 'WWDG->CR = 0x80U | (init_t'),
  countdown: findLineRange(C_DRIVER_CODE, '4. Hardware prescaler'),
  safeFeed: findLineRange(C_DRIVER_CODE, '5a. Safe refresh', 'Reloads cleanly'),
  earlyFeed: findLineRange(C_DRIVER_CODE, '5b. FAULT (early feed)'),
  ewi: findLineRange(C_DRIVER_CODE, '6.  If CPU hangs'),
  timeout: findLineRange(C_DRIVER_CODE, '7.  Next ck_wdt'),
};

const HDL_RANGES: Record<string, { moduleId: WdtHdlModuleId; range: LineRange }> = {
  regsReset: {
    moduleId: 'wdt_regs',
    range: findLineRange(WDT_HDL_MODULES.wdt_regs.code, 'if (!presetn_i) begin', 'feed_wr_q <= 1\'b0;'),
  },
  regsCfr: {
    moduleId: 'wdt_regs',
    range: findLineRange(WDT_HDL_MODULES.wdt_regs.code, 'ADDR_CFR: begin', 'ewi_d   = pwdata_i[9];'),
  },
  regsCr: {
    moduleId: 'wdt_regs',
    range: findLineRange(WDT_HDL_MODULES.wdt_regs.code, 'ADDR_CR:  wdga_d'),
  },
  pscDiv: {
    moduleId: 'wdt_prescaler',
    range: findLineRange(WDT_HDL_MODULES.wdt_prescaler.code, 'assign ck_wdt_o', 'psc_cnt_d = psc_cnt_q'),
  },
  cntDec: {
    moduleId: 'wdt_counter',
    range: findLineRange(WDT_HDL_MODULES.wdt_counter.code, 'else if (wdga_i && ck_wdt_i)', 't_d = t_q - 7\'d1;'),
  },
  cntReload: {
    moduleId: 'wdt_counter',
    range: findLineRange(WDT_HDL_MODULES.wdt_counter.code, 'if (feed_wr_i)', 't_d = load_t_i;'),
  },
  cntT6Fall: {
    moduleId: 'wdt_counter',
    range: findLineRange(WDT_HDL_MODULES.wdt_counter.code, 'assign hit_ewi_o', 'assign t6_fall_o'),
  },
  chkEarly: {
    moduleId: 'wdt_window_chk',
    range: findLineRange(WDT_HDL_MODULES.wdt_window_chk.code, 'assign early_hit_w'),
  },
  chkTimeout: {
    moduleId: 'wdt_window_chk',
    range: findLineRange(WDT_HDL_MODULES.wdt_window_chk.code, 'assign timeout_hit_w'),
  },
  chkEwi: {
    moduleId: 'wdt_window_chk',
    range: findLineRange(WDT_HDL_MODULES.wdt_window_chk.code, 'assign ewif_set_o', 'assign irq_ewi_o'),
  },
};

export function simulateWdt(config: WdtSimConfig): WdtSimulationResult {
  const effectiveW =
    config.mode === 'free' ? WWDG_CR_T_MASK : Math.max(0x41, Math.min(0x7f, config.windowW));
  const wdgtb = prescalerToWdgtb(config.prescaler);
  const cfrTarget =
    ((config.ewiEnable ? WWDG_CFR_EWI : 0) |
      (wdgtb << WWDG_CFR_WDGTB_SHIFT) |
      (effectiveW & WWDG_CR_T_MASK)) >>>
    0;
  const crInitTarget = (WWDG_CR_WDGA | (config.initialT & WWDG_CR_T_MASK)) >>> 0;

  const snapshots: WdtSnapshot[] = [];
  const phases: PhaseSpan[] = [];
  const events: SimEvent[] = [];

  let regs: WdtRegValues = {
    CR: WWDG_CR_RESET,
    CFR: WWDG_CFR_RESET,
    SR: WWDG_SR_RESET,
  };
  let tVal = WWDG_CR_RESET & WWDG_CR_T_MASK;
  let prevT6: 0 | 1 = 1;
  let wdga: 0 | 1 = 0;
  let pscCnt = 0;
  let ckWdtSteps = 0;
  let earlyFault: 0 | 1 = 0;
  let timeoutFault: 0 | 1 = 0;
  let currentPhase: PhaseSpan | null = null;

  const closePhase = () => {
    if (currentPhase) {
      currentPhase.endTick = snapshots.length - 1;
      phases.push(currentPhase);
      currentPhase = null;
    }
  };

  const startPhase = (id: string, label: BiText, shortLabel: string, color: string) => {
    if (currentPhase?.id === id) return;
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

  const syncCr = () => {
    regs = { ...regs, CR: ((wdga ? WWDG_CR_WDGA : 0) | (tVal & WWDG_CR_T_MASK)) >>> 0 };
  };

  const idleApb = {
    active: false,
    psel: 0 as const,
    penable: 0 as const,
    pwrite: 0 as const,
    paddr: 0,
    pwdata: 0,
    prdata: 0,
  };

  const pushSnap = (opts: {
    prevRegs: WdtRegValues;
    activeRegister: WdtRegisterId;
    registerAccess: RegisterAccessKind;
    apb: WdtSnapshot['apb'];
    ckWdt: 0 | 1;
    pscCntSnap: number;
    reloaded: boolean;
    underflow: boolean;
    feedWr: 0 | 1;
    prevT6Snap: 0 | 1;
    marker?: WdtMarkerKind;
    activeWires: WdtWireId[];
    cDriverRange: LineRange;
    hdlFocus: { moduleId: WdtHdlModuleId; range: LineRange };
    headline: BiText;
    detail: BiText;
  }) => {
    const ewif: 0 | 1 = (regs.SR & WWDG_SR_EWIF) !== 0 ? 1 : 0;
    const irqOut: 0 | 1 = config.ewiEnable && ewif === 1 ? 1 : 0;
    const rstOut: 0 | 1 = earlyFault === 1 || timeoutFault === 1 ? 1 : 0;
    const inSafeWindow = wdga === 1 && tVal >= WWDG_T_EWI_THRESHOLD && tVal <= effectiveW;
    const inForbiddenZone = wdga === 1 && tVal > effectiveW;

    snapshots.push({
      tick: snapshots.length,
      phaseId: currentPhase!.id,
      phaseLabel: currentPhase!.label,
      bitTime: ckWdtSteps,
      regs: cloneRegs(regs),
      prevRegs: opts.prevRegs,
      activeRegister: opts.activeRegister,
      registerAccess: opts.registerAccess,
      apb: opts.apb,
      prescaler: {
        wdgtb,
        div: config.prescaler,
        cnt: opts.pscCntSnap,
        ckWdt: opts.ckWdt,
      },
      counter: {
        tVal,
        wdga,
        t6: ((tVal >> 6) & 1) as 0 | 1,
        prevT6: opts.prevT6Snap,
        reloaded: opts.reloaded,
        underflow: opts.underflow,
      },
      windowChk: {
        windowW: config.windowW,
        effectiveW,
        inSafeWindow,
        inForbiddenZone,
        feedWr: opts.feedWr,
        earlyFault,
        timeoutFault,
        rstOut,
        ewif,
        irqOut,
      },
      marker: opts.marker,
      activeWires: opts.activeWires,
      cDriverRange: opts.cDriverRange,
      hdlFocus: opts.hdlFocus,
      headline: opts.headline,
      detail: opts.detail,
    });
  };

  // 1. RESET phase (2 ticks)
  startPhase('reset', { vi: 'Reset', en: 'Reset' }, 'RST', '#64748b');
  pushEvent(
    'ev_reset',
    'cpu',
    { vi: 'RST', en: 'RST' },
    {
      vi: 'Sau reset: CR=0x7F (WDGA=0), CFR=0x7F, SR=0x00.',
      en: 'After reset: CR=0x7F (WDGA=0), CFR=0x7F, SR=0x00.',
    },
    'CR',
    '0x7F',
  );
  for (let i = 0; i < 2; i++) {
    const prev = cloneRegs(regs);
    pushSnap({
      prevRegs: prev,
      activeRegister: 'CR',
      registerAccess: 'reset',
      apb: idleApb,
      ckWdt: 0,
      pscCntSnap: 0,
      reloaded: false,
      underflow: false,
      feedWr: 0,
      prevT6Snap: 1,
      activeWires: [],
      cDriverRange: C_LINES.reset,
      hdlFocus: HDL_RANGES.regsReset,
      headline: {
        vi: 'Trạng thái sau Reset (WWDG tắt)',
        en: 'Post-Reset State (WWDG disabled)',
      },
      detail: {
        vi: 'CR.T=0x7F, CR.WDGA=0, CFR.W=0x7F, SR.EWIF=0. Bộ đếm đứng yên chờ CPU cấu hình.',
        en: 'CR.T=0x7F, CR.WDGA=0, CFR.W=0x7F, SR.EWIF=0. Counter is idle awaiting CPU setup.',
      },
    });
  }

  // 2. Write CFR (2 ticks)
  startPhase('cfg_cfr', { vi: 'Ghi CFR', en: 'Write CFR' }, 'CFR', '#3b82f6');
  pushEvent(
    'ev_cfr',
    'cpu',
    { vi: `W=${toHex8(effectiveW)}`, en: `W=${toHex8(effectiveW)}` },
    {
      vi: `CPU ghi CFR: W=${toHex8(effectiveW)}, WDGTB=÷${config.prescaler}, EWI=${config.ewiEnable ? 1 : 0}.`,
      en: `CPU writes CFR: W=${toHex8(effectiveW)}, WDGTB=÷${config.prescaler}, EWI=${config.ewiEnable ? 1 : 0}.`,
    },
    'CFR',
    `÷${config.prescaler}`,
  );
  for (let i = 0; i < 2; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) regs = { ...regs, CFR: cfrTarget };
    pushSnap({
      prevRegs: prev,
      activeRegister: 'CFR',
      registerAccess: 'cpu_write',
      apb: {
        active: true,
        psel: 1,
        penable: i === 1 ? 1 : 0,
        pwrite: 1,
        paddr: 0x04,
        pwdata: cfrTarget,
        prdata: 0,
      },
      ckWdt: 0,
      pscCntSnap: 0,
      reloaded: false,
      underflow: false,
      feedWr: 0,
      prevT6Snap: 1,
      activeWires: i === 1 ? ['apb_bus', 'regs_to_psc', 'regs_to_chk'] : ['apb_bus'],
      cDriverRange: C_LINES.cfgCfr,
      hdlFocus: HDL_RANGES.regsCfr,
      headline: {
        vi: `CPU ghi WWDG->CFR = 0x${cfrTarget.toString(16).toUpperCase().padStart(3, '0')}`,
        en: `CPU writes WWDG->CFR = 0x${cfrTarget.toString(16).toUpperCase().padStart(3, '0')}`,
      },
      detail: {
        vi:
          config.mode === 'free'
            ? `Chế độ Tự do (W=0x7F như IWDG), chia prescaler ÷${config.prescaler}, EWI=${config.ewiEnable ? 1 : 0}.`
            : `Đặt cửa sổ an toàn [0x40..${toHex8(effectiveW)}], vùng cấm > ${toHex8(effectiveW)}, prescaler ÷${config.prescaler}.`,
        en:
          config.mode === 'free'
            ? `Free-window mode (W=0x7F like IWDG), prescaler ÷${config.prescaler}, EWI=${config.ewiEnable ? 1 : 0}.`
            : `Sets safe feed window [0x40..${toHex8(effectiveW)}], forbidden early > ${toHex8(effectiveW)}, prescaler ÷${config.prescaler}.`,
      },
    });
  }

  // 3. Write CR: load initial T and assert WDGA=1 (2 ticks)
  startPhase('cfg_cr', { vi: 'Bật WDGA', en: 'Enable WDGA' }, 'EN', '#0ea5e9');
  pushEvent(
    'ev_en',
    'cpu',
    { vi: `T←${toHex8(config.initialT)}`, en: `T←${toHex8(config.initialT)}` },
    {
      vi: `CPU ghi CR = ${toHex8(crInitTarget)} (WDGA=1, T=${toHex8(config.initialT)}). Watchdog đã bật và khóa cứng!`,
      en: `CPU writes CR = ${toHex8(crInitTarget)} (WDGA=1, T=${toHex8(config.initialT)}). WWDG is armed and locked!`,
    },
    'CR',
    `WDGA=1`,
  );
  for (let i = 0; i < 2; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) {
      wdga = 1;
      tVal = config.initialT;
      prevT6 = ((tVal >> 6) & 1) as 0 | 1;
      syncCr();
    }
    pushSnap({
      prevRegs: prev,
      activeRegister: 'CR',
      registerAccess: 'cpu_write',
      apb: {
        active: true,
        psel: 1,
        penable: i === 1 ? 1 : 0,
        pwrite: 1,
        paddr: 0x00,
        pwdata: crInitTarget,
        prdata: 0,
      },
      ckWdt: 0,
      pscCntSnap: 0,
      reloaded: i === 1,
      underflow: false,
      feedWr: i === 1 ? 1 : 0,
      prevT6Snap: prevT6,
      activeWires: i === 1 ? ['apb_bus', 'regs_to_cnt', 'regs_to_psc'] : ['apb_bus'],
      cDriverRange: C_LINES.cfgCr,
      hdlFocus: HDL_RANGES.regsCr,
      headline: {
        vi: `CPU kích hoạt: CR.WDGA = 1, T = ${toHex8(config.initialT)}`,
        en: `CPU enables WWDG: CR.WDGA = 1, T = ${toHex8(config.initialT)}`,
      },
      detail: {
        vi: 'WDGA chỉ có thể xóa bởi reset phần cứng. Prescaler bắt đầu chia xung pclk_wdt để giảm T[6:0].',
        en: 'WDGA cannot be cleared by software until reset. Prescaler starts dividing pclk_wdt to decrement T[6:0].',
      },
    });
  }

  // Determine target T value for feed scenarios
  const safeFeedTargetT = Math.max(
    WWDG_T_EWI_THRESHOLD + 1,
    Math.min(effectiveW - 1, config.initialT - 2),
  );
  // In window mode early_feed: pick a T strictly above effectiveW if possible
  const earlyFeedTargetT =
    config.mode === 'window' && config.initialT > effectiveW
      ? Math.max(effectiveW + 1, config.initialT - 2)
      : Math.max(WWDG_T_EWI_THRESHOLD + 1, config.initialT - 2);

  // Helper: advance one pclk tick (prescaler counts, ck_wdt pulses every `prescaler` ticks)
  const runCountdownTick = (
    phaseId: string,
    phaseLabel: BiText,
    shortLabel: string,
    color: string,
    allowEwi = true,
  ): { decremented: boolean; hitEwi: boolean; hitTimeout: boolean } => {
    startPhase(phaseId, phaseLabel, shortLabel, color);
    const prev = cloneRegs(regs);
    const oldT6 = ((tVal >> 6) & 1) as 0 | 1;
    const isCk = pscCnt === config.prescaler - 1;
    const pscSnap = pscCnt;
    pscCnt = isCk ? 0 : pscCnt + 1;

    let hitEwi = false;
    let hitTimeout = false;

    if (isCk) {
      tVal = (tVal - 1) & 0x7f;
      ckWdtSteps += 1;
      syncCr();

      if (allowEwi && tVal === WWDG_T_EWI_THRESHOLD) {
        regs = { ...regs, SR: regs.SR | WWDG_SR_EWIF };
        hitEwi = true;
      }
      if (oldT6 === 1 && ((tVal >> 6) & 1) === 0) {
        timeoutFault = 1;
        hitTimeout = true;
      }
    }

    const wires: WdtWireId[] = isCk
      ? ['regs_to_psc', 'ck_wdt', 'cnt_to_regs', 'cnt_to_chk']
      : ['regs_to_psc', 'cnt_to_chk'];
    if (hitEwi) {
      wires.push('chk_ewif');
      if (config.ewiEnable) wires.push('irq_line');
    } else if ((regs.SR & WWDG_SR_EWIF) !== 0 && config.ewiEnable) {
      wires.push('irq_line');
    }
    if (hitTimeout) wires.push('rst_line');

    if (hitEwi) {
      pushEvent(
        `ev_ewi_${snapshots.length}`,
        'irq',
        { vi: 'EWIF=1', en: 'EWIF=1' },
        {
          vi: `T chạm 0x40! Phần cứng bật SR.EWIF=1${config.ewiEnable ? ' và kéo irq_ewi_o=1' : ' (EWI=0 nên chưa phát IRQ)'}.`,
          en: `T hit 0x40! Hardware sets SR.EWIF=1${config.ewiEnable ? ' and asserts irq_ewi_o=1' : ' (EWI=0 masks IRQ)'}.`,
        },
        'SR',
        'EWIF: 0→1',
      );
    }
    if (hitTimeout) {
      pushEvent(
        `ev_timeout_${snapshots.length}`,
        'error',
        { vi: 'RST 0x3F', en: 'RST 0x3F' },
        {
          vi: 'T rơi 0x40→0x3F (bit T[6]: 1→0) → wdt_rst_o = 1! Hệ thống bị reset do timeout.',
          en: 'T crossed 0x40→0x3F (bit T[6]: 1→0) → wdt_rst_o = 1! System reset triggered by timeout.',
        },
        'CR',
        '0x40→0x3F',
      );
    }

    pushSnap({
      prevRegs: prev,
      activeRegister: hitEwi ? 'SR' : 'CR',
      registerAccess: isCk ? 'hw_update' : 'none',
      apb: idleApb,
      ckWdt: isCk ? 1 : 0,
      pscCntSnap: pscSnap,
      reloaded: false,
      underflow: hitTimeout,
      feedWr: 0,
      prevT6Snap: oldT6,
      marker: hitTimeout ? 'TIMEOUT_RST' : hitEwi ? 'EWI' : undefined,
      activeWires: wires,
      cDriverRange: hitTimeout ? C_LINES.timeout : hitEwi ? C_LINES.ewi : C_LINES.countdown,
      hdlFocus: hitTimeout
        ? HDL_RANGES.chkTimeout
        : hitEwi
          ? HDL_RANGES.chkEwi
          : isCk
            ? HDL_RANGES.cntDec
            : HDL_RANGES.pscDiv,
      headline: hitTimeout
        ? { vi: 'TIMEOUT! T = 0x3F → wdt_rst_o = 1', en: 'TIMEOUT! T = 0x3F → wdt_rst_o = 1' }
        : hitEwi
          ? {
              vi: `Cảnh báo sớm: T = 0x40 → SR.EWIF = 1${config.ewiEnable ? ', IRQ = 1' : ''}`,
              en: `Early Wakeup: T = 0x40 → SR.EWIF = 1${config.ewiEnable ? ', IRQ = 1' : ''}`,
            }
          : isCk
            ? {
                vi: `ck_wdt xung: CR.T giảm xuống ${toHex8(tVal)}`,
                en: `ck_wdt pulse: CR.T decrements to ${toHex8(tVal)}`,
              }
            : {
                vi: `Prescaler ÷${config.prescaler} đang đếm (${pscSnap + 1}/${config.prescaler})`,
                en: `Prescaler ÷${config.prescaler} counting (${pscSnap + 1}/${config.prescaler})`,
              },
      detail: hitTimeout
        ? {
            vi: 'CPU không kịp nạp lại CR.T; cạnh xuống của bit MSB T[6] (0x40→0x3F) kích hoạt reset phần cứng ngay lập tức.',
            en: 'CPU failed to reload CR.T; falling edge on T[6] (0x40→0x3F) asserts hardware reset immediately.',
          }
        : hitEwi
          ? {
              vi: 'Còn đúng 1 nhịp ck_wdt cuối cùng trước khi T rơi xuống 0x3F gây reset — đây là cơ hội cuối để ISR cứu hệ thống.',
              en: 'Only 1 ck_wdt step remains before T hits 0x3F and resets the MCU — final chance for an ISR rescue feed.',
            }
          : tVal > effectiveW
            ? {
                vi: `T = ${toHex8(tVal)} > W (${toHex8(effectiveW)}): đang ở vùng CẤM feed sớm. Nạp lại lúc này sẽ gây reset!`,
                en: `T = ${toHex8(tVal)} > W (${toHex8(effectiveW)}): inside FORBIDDEN early zone. Reloading now triggers reset!`,
              }
            : {
                vi: `T = ${toHex8(tVal)} trong vùng AN TOÀN [0x40..${toHex8(effectiveW)}]: CPU có thể nạp lại CR.T bình thường.`,
                en: `T = ${toHex8(tVal)} inside SAFE window [0x40..${toHex8(effectiveW)}]: CPU may safely reload CR.T.`,
              },
    });

    prevT6 = ((tVal >> 6) & 1) as 0 | 1;
    return { decremented: isCk, hitEwi, hitTimeout };
  };

  // Helper: execute a CPU feed write (CR = WDGA | initialT). Returns true if window violation reset triggered.
  const runCpuFeed = (): boolean => {
    const isViolation = tVal > effectiveW;
    const prev = cloneRegs(regs);
    const oldT = tVal;
    const oldT6 = ((tVal >> 6) & 1) as 0 | 1;

    if (isViolation) {
      earlyFault = 1;
      startPhase('early_rst', { vi: 'Feed Sớm!', en: 'Early Feed!' }, 'RST!', '#e11d48');
      pushEvent(
        'ev_early_rst',
        'error',
        { vi: 'EARLY RST', en: 'EARLY RST' },
        {
          vi: `CPU nạp CR khi T=${toHex8(oldT)} > W=${toHex8(effectiveW)} → wdt_rst_o = 1!`,
          en: `CPU wrote CR while T=${toHex8(oldT)} > W=${toHex8(effectiveW)} → wdt_rst_o = 1!`,
        },
        'CR',
        `${toHex8(oldT)}>${toHex8(effectiveW)}`,
      );
    } else {
      tVal = config.initialT;
      pscCnt = 0;
      syncCr();
      startPhase('feed_ok', { vi: 'Feed An Toàn', en: 'Safe Feed' }, 'FEED', '#059669');
      pushEvent(
        'ev_feed_ok',
        'tx',
        { vi: `FEED ${toHex8(config.initialT)}`, en: `FEED ${toHex8(config.initialT)}` },
        {
          vi: `CPU nạp lại CR.T = ${toHex8(config.initialT)} khi T=${toHex8(oldT)} ≤ W=${toHex8(effectiveW)} → An toàn, không reset.`,
          en: `CPU reloaded CR.T = ${toHex8(config.initialT)} while T=${toHex8(oldT)} ≤ W=${toHex8(effectiveW)} → Safe, no reset.`,
        },
        'CR',
        `${toHex8(oldT)}→${toHex8(config.initialT)}`,
      );
    }

    pushSnap({
      prevRegs: prev,
      activeRegister: 'CR',
      registerAccess: 'cpu_write',
      apb: {
        active: true,
        psel: 1,
        penable: 1,
        pwrite: 1,
        paddr: 0x00,
        pwdata: crInitTarget,
        prdata: 0,
      },
      ckWdt: 0,
      pscCntSnap: pscCnt,
      reloaded: !isViolation,
      underflow: false,
      feedWr: 1,
      prevT6Snap: oldT6,
      marker: isViolation ? 'FEED_EARLY' : 'FEED_OK',
      activeWires: isViolation
        ? ['apb_bus', 'regs_to_cnt', 'regs_to_chk', 'cnt_to_chk', 'rst_line']
        : ['apb_bus', 'regs_to_cnt', 'regs_to_chk', 'cnt_to_chk'],
      cDriverRange: isViolation ? C_LINES.earlyFeed : C_LINES.safeFeed,
      hdlFocus: isViolation ? HDL_RANGES.chkEarly : HDL_RANGES.cntReload,
      headline: isViolation
        ? {
            vi: `VI PHẠM CỬA SỔ! Feed sớm (${toHex8(oldT)} > ${toHex8(effectiveW)}) → wdt_rst_o = 1`,
            en: `WINDOW VIOLATION! Early feed (${toHex8(oldT)} > ${toHex8(effectiveW)}) → wdt_rst_o = 1`,
          }
        : {
            vi: `Feed an toàn: CR.T nạp lại ${toHex8(oldT)} → ${toHex8(config.initialT)}`,
            en: `Safe feed: CR.T reloaded ${toHex8(oldT)} → ${toHex8(config.initialT)}`,
          },
      detail: isViolation
        ? {
            vi: 'wdt_window_chk phát hiện feed_wr=1 trong khi T > CFR.W, lập tức kích hoạt reset hệ thống (ngăn lỗi vòng lặp kẹt refresh).',
            en: 'wdt_window_chk caught feed_wr=1 while T > CFR.W and asserted reset immediately (prevents runaway refresh loops).',
          }
        : {
            vi:
              config.mode === 'free'
                ? `Chế độ Tự do (W=0x7F): T=${toHex8(oldT)} luôn ≤ 0x7F nên nạp sớm vẫn hợp lệ và bộ đếm quay về ${toHex8(config.initialT)}.`
                : `T=${toHex8(oldT)} nằm trong cửa sổ [0x40..${toHex8(effectiveW)}], bộ đếm nạp lại ${toHex8(config.initialT)} và tiếp tục đếm sạch.`,
            en:
              config.mode === 'free'
                ? `Free-window mode (W=0x7F): T=${toHex8(oldT)} is always ≤ 0x7F so early reload succeeds back to ${toHex8(config.initialT)}.`
                : `T=${toHex8(oldT)} is inside [0x40..${toHex8(effectiveW)}]; counter reloads ${toHex8(config.initialT)} and continues cleanly.`,
          },
    });
    prevT6 = ((tVal >> 6) & 1) as 0 | 1;
    return isViolation;
  };

  // Helper: hold fault/reset state for visibility
  const holdResetTicks = (count: number, reason: 'early' | 'timeout') => {
    for (let i = 0; i < count; i++) {
      const prev = cloneRegs(regs);
      pushSnap({
        prevRegs: prev,
        activeRegister: 'CR',
        registerAccess: 'none',
        apb: idleApb,
        ckWdt: 0,
        pscCntSnap: pscCnt,
        reloaded: false,
        underflow: false,
        feedWr: 0,
        prevT6Snap: prevT6,
        activeWires:
          reason === 'timeout' && config.ewiEnable
            ? ['cnt_to_chk', 'rst_line', 'irq_line']
            : ['cnt_to_chk', 'rst_line'],
        cDriverRange: reason === 'early' ? C_LINES.earlyFeed : C_LINES.timeout,
        hdlFocus: reason === 'early' ? HDL_RANGES.chkEarly : HDL_RANGES.chkTimeout,
        headline: {
          vi: reason === 'early' ? 'wdt_rst_o = 1 (Do feed quá sớm)' : 'wdt_rst_o = 1 (Do Timeout 0x3F)',
          en: reason === 'early' ? 'wdt_rst_o = 1 (Early feed violation)' : 'wdt_rst_o = 1 (0x3F timeout)',
        },
        detail: {
          vi: 'Tín hiệu reset giữ ở mức cao để Reset Controller khởi động lại toàn bộ MCU về trạng thái an toàn.',
          en: 'Reset stays asserted so the Reset Controller reboots the MCU back into a safe state.',
        },
      });
    }
  };

  // 4. Scenario Execution
  if (config.scenario === 'normal_feed') {
    const maxSteps = 200;
    for (let i = 0; i < maxSteps && tVal > safeFeedTargetT; i++) {
      runCountdownTick('countdown', { vi: 'Đếm giảm', en: 'Countdown' }, 'CNT', '#f59e0b');
    }
    runCpuFeed();
    // Run 4 more decrements after reload to clearly illustrate clean recovery
    const targetAfter = Math.max(WWDG_T_EWI_THRESHOLD + 1, config.initialT - 4);
    for (let i = 0; i < maxSteps && tVal > targetAfter; i++) {
      runCountdownTick('post_feed', { vi: 'Tiếp tục đếm', en: 'Resume' }, 'RUN', '#10b981');
    }
  } else if (config.scenario === 'early_feed') {
    const maxSteps = 200;
    for (let i = 0; i < maxSteps && tVal > earlyFeedTargetT; i++) {
      runCountdownTick('countdown', { vi: 'Đếm giảm', en: 'Countdown' }, 'CNT', '#f59e0b');
    }
    const triggeredReset = runCpuFeed();
    if (triggeredReset) {
      holdResetTicks(3, 'early');
    } else {
      // Free mode (W=0x7F) allows early feed — show clean resumed counting
      const targetAfter = Math.max(WWDG_T_EWI_THRESHOLD + 1, config.initialT - 4);
      for (let i = 0; i < maxSteps && tVal > targetAfter; i++) {
        runCountdownTick('post_feed', { vi: 'Tiếp tục đếm', en: 'Resume' }, 'RUN', '#10b981');
      }
    }
  } else {
    // timeout: CPU hangs, let T count down through 0x40 (EWIF=1) -> 0x3F (wdt_rst_o=1)
    const maxSteps = 250;
    let timeoutHit = false;
    for (let i = 0; i < maxSteps && tVal >= WWDG_T_EWI_THRESHOLD; i++) {
      const res = runCountdownTick(
        tVal === WWDG_T_EWI_THRESHOLD + 1 ? 'ewi_zone' : 'countdown',
        tVal === WWDG_T_EWI_THRESHOLD + 1
          ? { vi: 'Cảnh báo EWI', en: 'EWI Alert' }
          : { vi: 'Đếm giảm', en: 'Countdown' },
        tVal === WWDG_T_EWI_THRESHOLD + 1 ? 'EWI' : 'CNT',
        tVal === WWDG_T_EWI_THRESHOLD + 1 ? '#d97706' : '#f59e0b',
      );
      if (res.hitTimeout) {
        timeoutHit = true;
        break;
      }
    }
    if (!timeoutHit) {
      // Ensure final timeout transition happens
      for (let i = 0; i < config.prescaler + 1 && !timeoutHit; i++) {
        const res = runCountdownTick('timeout_rst', { vi: 'Hết giờ!', en: 'Timeout!' }, 'RST!', '#e11d48');
        if (res.hitTimeout) timeoutHit = true;
      }
    }
    holdResetTicks(3, 'timeout');
  }

  closePhase();

  return {
    config,
    effectiveWindowW: effectiveW,
    snapshots,
    phases,
    events,
  };
}
