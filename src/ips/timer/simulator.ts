import type { BiText } from '../../platform/i18n';
import type { PhaseSpan, SimEvent } from '../../platform/types';
import { C_DRIVER_CODE, findLineRange, TIMER_HDL_MODULES, type LineRange } from './hdl';
import type { TimerHdlModuleId } from './ports';
import {
  TIM_CCER_CC1E,
  TIM_CCMR1_CC1S_IC_TI1,
  TIM_CCMR1_CC1S_OUT,
  TIM_CCMR1_OC1M_PWM1,
  TIM_CCMR1_OC1M_PWM2,
  TIM_CCMR1_OC1PE,
  TIM_CR1_ARPE,
  TIM_CR1_CEN,
  TIM_CR1_CMS_CENTER3,
  TIM_CR1_DIR,
  TIM_DIER_CC1IE,
  TIM_DIER_UIE,
  TIM_SR_CC1IF,
  TIM_SR_CC1OF,
  TIM_SR_UIF,
  toHex16,
  toHex8,
  type TimerRegisterId,
} from './registers';

export type TimerFunc = 'pwm1' | 'pwm2' | 'input_capture';
export type TimerCountMode = 'up' | 'down' | 'center';
export type TimerPrescaler = 0 | 1 | 2 | 3;
export type TimerScenario = 'normal' | 'overcapture';
export type RegisterAccessKind = 'none' | 'cpu_write' | 'cpu_read' | 'hw_update' | 'hw_capture' | 'reset';

export type TimerWireId =
  | 'apb_bus'
  | 'apb_prdata'
  | 'regs_to_psc'
  | 'ck_cnt_wire'
  | 'regs_to_cnt'
  | 'cnt_to_cc1'
  | 'cnt_to_regs'
  | 'uev_wire'
  | 'regs_to_cc1'
  | 'ch1_pwm_wire'
  | 'ch1_ic_wire'
  | 'cc1_to_regs'
  | 'irq_line';

export interface TimerSimConfig {
  func: TimerFunc;
  countMode: TimerCountMode;
  psc: TimerPrescaler;
  arr: number; // 4..12
  ccr1: number; // 1..arr-1
  scenario: TimerScenario;
}

export const DEFAULT_TIMER_CONFIG: TimerSimConfig = {
  func: 'pwm1',
  countMode: 'up',
  psc: 1, // divide by 2
  arr: 7, // 8 steps (0..7)
  ccr1: 3, // 3/8 = 37.5% PWM1 duty
  scenario: 'normal',
};

export interface TimerRegValues {
  CR1: number;
  DIER: number;
  SR: number;
  CCMR1: number;
  CCER: number;
  CNT: number;
  PSC: number;
  ARR: number;
  CCR1: number;
}

export interface TimerSnapshot {
  tick: number;
  phaseId: string;
  phaseLabel: BiText;
  bitTime: number; // Elapsed ck_cnt steps (float)
  stepLabel: string;
  regs: TimerRegValues;
  prevRegs: TimerRegValues;
  activeRegister: TimerRegisterId;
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
    pscCnt: number;
    divFactor: number;
    ckCnt: 0 | 1;
  };
  counter: {
    cnt: number;
    arr: number;
    dir: 'up' | 'down';
    uev: 0 | 1;
  };
  cc1: {
    ch1Pwm: 0 | 1;
    ch1Ic: 0 | 1;
    icRise: 0 | 1;
    cmpMatch: boolean;
    capturedVal: number | null;
  };
  irq: 0 | 1;
  activeWires: TimerWireId[];
  cDriverRange: LineRange;
  hdlFocus: {
    moduleId: TimerHdlModuleId;
    range: LineRange;
  };
  headline: BiText;
  detail: BiText;
}

export interface TimerSimulationResult {
  config: TimerSimConfig;
  divFactor: number;
  periodCounts: number;
  periodPscTicks: number;
  dutyPct: number;
  snapshots: TimerSnapshot[];
  phases: PhaseSpan[];
  events: SimEvent[];
}

export function calcTimerMetrics(config: TimerSimConfig): {
  divFactor: number;
  periodCounts: number;
  periodPscTicks: number;
  dutyPct: number;
} {
  const arr = Math.max(4, Math.min(12, Math.round(config.arr)));
  const ccr1 = Math.max(1, Math.min(arr - 1, Math.round(config.ccr1)));
  const divFactor = config.psc + 1;
  const periodCounts = config.countMode === 'center' ? 2 * arr : arr + 1;
  const periodPscTicks = periodCounts * divFactor;

  let activeCounts = 0;
  if (config.countMode === 'center') {
    // One full triangle visits 0 once, ARR once, and 1..ARR-1 twice.
    // Using rule (CNT < CCR1): 0 is visited 1x, 1..CCR1-1 visited 2x.
    activeCounts = 1 + 2 * (ccr1 - 1);
  } else {
    // Up or Down visits 0..ARR once each; CNT < CCR1 holds for {0..CCR1-1}.
    activeCounts = ccr1;
  }

  const pwm1Pct = (activeCounts / periodCounts) * 100;
  const dutyPct = config.func === 'pwm2' ? 100 - pwm1Pct : pwm1Pct;
  return { divFactor, periodCounts, periodPscTicks, dutyPct };
}

function buildCr1(config: TimerSimConfig): number {
  let cr1 = TIM_CR1_ARPE | TIM_CR1_CEN;
  if (config.countMode === 'down') {
    cr1 |= TIM_CR1_DIR;
  } else if (config.countMode === 'center') {
    cr1 |= TIM_CR1_CMS_CENTER3;
  }
  return cr1 >>> 0;
}

function buildCcmr1(config: TimerSimConfig): number {
  if (config.func === 'input_capture') {
    return TIM_CCMR1_CC1S_IC_TI1;
  }
  if (config.func === 'pwm2') {
    return TIM_CCMR1_CC1S_OUT | TIM_CCMR1_OC1PE | TIM_CCMR1_OC1M_PWM2;
  }
  return TIM_CCMR1_CC1S_OUT | TIM_CCMR1_OC1PE | TIM_CCMR1_OC1M_PWM1;
}

function cloneRegs(r: TimerRegValues): TimerRegValues {
  return { ...r };
}

// Precompute highlight line ranges dynamically from actual source strings
const C_LINES = {
  reset: findLineRange(C_DRIVER_CODE, '1. Reset state'),
  pscArr: findLineRange(C_DRIVER_CODE, 'TIM2->PSC', 'TIM2->ARR'),
  cc1Cfg: findLineRange(C_DRIVER_CODE, 'TIM2->CCR1', 'TIM2->CCER'),
  dier: findLineRange(C_DRIVER_CODE, 'TIM2->DIER'),
  cr1: findLineRange(C_DRIVER_CODE, 'TIM2->CR1'),
  count: findLineRange(C_DRIVER_CODE, '6. Hardware counts CNT'),
  pwm: findLineRange(C_DRIVER_CODE, '7. PWM: ch1_pwm_o'),
  uev: findLineRange(C_DRIVER_CODE, '8. UEV:', 'TIM2->SR   &='),
  ic: findLineRange(C_DRIVER_CODE, '9. IC:', 'uint32_t captured'),
};

const HDL_RANGES: Record<string, { moduleId: TimerHdlModuleId; range: LineRange }> = {
  regsReset: {
    moduleId: 'tim_regs',
    range: findLineRange(TIMER_HDL_MODULES.tim_regs.code, 'if (!presetn_i) begin', 'uif_q <= 1\'b0'),
  },
  regsApbWr: {
    moduleId: 'tim_regs',
    range: findLineRange(TIMER_HDL_MODULES.tim_regs.code, 'if (apb_wr) begin', 'endcase'),
  },
  regsUev: {
    moduleId: 'tim_regs',
    range: findLineRange(TIMER_HDL_MODULES.tim_regs.code, 'if (uev_i) uif_q'),
  },
  regsIcLatch: {
    moduleId: 'tim_regs',
    range: findLineRange(TIMER_HDL_MODULES.tim_regs.code, 'if (cc1_event_i && ic_en)', 'cc1if_q <= 1\'b1;'),
  },
  regsReadCcr1: {
    moduleId: 'tim_regs',
    range: findLineRange(TIMER_HDL_MODULES.tim_regs.code, 'CPU reading CCR1 clears'),
  },
  pscTick: {
    moduleId: 'tim_prescaler',
    range: findLineRange(TIMER_HDL_MODULES.tim_prescaler.code, 'else if (psc_cnt_q >= psc_i)', 'ck_cnt_o  = 1\'b1;'),
  },
  cntUp: {
    moduleId: 'tim_counter',
    range: findLineRange(TIMER_HDL_MODULES.tim_counter.code, 'Up-counting:', 'else cnt_d = cnt_q + 8\'d1'),
  },
  cntDown: {
    moduleId: 'tim_counter',
    range: findLineRange(TIMER_HDL_MODULES.tim_counter.code, 'Down-counting:', 'else cnt_d = cnt_q - 8\'d1'),
  },
  cntCenter: {
    moduleId: 'tim_counter',
    range: findLineRange(TIMER_HDL_MODULES.tim_counter.code, 'if (is_center) begin', 'else cnt_d = cnt_q - 8\'d1;'),
  },
  cc1Pwm: {
    moduleId: 'tim_cc1',
    range: findLineRange(TIMER_HDL_MODULES.tim_cc1.code, 'case (oc1m_i)', 'endcase'),
  },
  cc1Ic: {
    moduleId: 'tim_cc1',
    range: findLineRange(TIMER_HDL_MODULES.tim_cc1.code, 'if (cc1e_i && cc1s_i == 2\'b01', 'cc1_event_o   <= 1\'b1;'),
  },
};

export function simulateTimer(rawConfig: TimerSimConfig): TimerSimulationResult {
  const arr = Math.max(4, Math.min(12, Math.round(rawConfig.arr)));
  const ccr1 = Math.max(1, Math.min(arr - 1, Math.round(rawConfig.ccr1)));
  const config: TimerSimConfig = { ...rawConfig, arr, ccr1 };

  const metrics = calcTimerMetrics(config);
  const { divFactor, periodCounts } = metrics;
  const cr1Target = buildCr1(config);
  const ccmr1Target = buildCcmr1(config);
  const ccerTarget = TIM_CCER_CC1E;
  const dierTarget = TIM_DIER_UIE | TIM_DIER_CC1IE;
  const isIc = config.func === 'input_capture';
  const isOvercap = isIc && config.scenario === 'overcapture';

  const snapshots: TimerSnapshot[] = [];
  const phases: PhaseSpan[] = [];
  const events: SimEvent[] = [];

  let regs: TimerRegValues = {
    CR1: 0,
    DIER: 0,
    SR: 0,
    CCMR1: 0,
    CCER: 0,
    CNT: 0,
    PSC: 0,
    ARR: arr,
    CCR1: isIc ? 0 : ccr1,
  };

  let currentPhase: PhaseSpan | null = null;
  let ckCntCount = 0;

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

  const calcIrq = (sr: number, dier: number): 0 | 1 => {
    const uif = (sr & TIM_SR_UIF) !== 0 && (dier & TIM_DIER_UIE) !== 0;
    const cc1if = (sr & TIM_SR_CC1IF) !== 0 && (dier & TIM_DIER_CC1IE) !== 0;
    return uif || cc1if ? 1 : 0;
  };

  const calcPwm = (cntVal: number, ccrVal: number, enabled: boolean): 0 | 1 => {
    if (!enabled || isIc) return 0;
    const lt = cntVal < ccrVal;
    return config.func === 'pwm1' ? (lt ? 1 : 0) : lt ? 0 : 1;
  };

  const idleApb: TimerSnapshot['apb'] = {
    active: false,
    psel: 0,
    penable: 0,
    pwrite: 0,
    paddr: 0,
    pwdata: 0,
    prdata: 0,
  };

  const pushSnap = (
    opts: Omit<TimerSnapshot, 'tick' | 'phaseId' | 'phaseLabel' | 'bitTime' | 'stepLabel' | 'irq'>,
  ) => {
    const phase = currentPhase!;
    const tick = snapshots.length;
    const irq = calcIrq(opts.regs.SR, opts.regs.DIER);
    snapshots.push({
      ...opts,
      tick,
      phaseId: phase.id,
      phaseLabel: phase.label,
      bitTime: ckCntCount,
      stepLabel: `CNT = ${opts.counter.cnt} / ${arr}`,
      irq,
    });
  };

  // 1. RESET phase (2 ticks)
  startPhase('reset', { vi: 'Reset', en: 'Reset' }, 'RST', '#64748b');
  pushEvent(
    'ev_reset',
    'cpu',
    { vi: 'RST', en: 'RST' },
    {
      vi: `Trạng thái reset: CNT=0, SR=0, CR1.CEN=0 (sẵn sàng cấu hình TIM2).`,
      en: `Reset state: CNT=0, SR=0, CR1.CEN=0 (ready to configure TIM2).`,
    },
    'CR1',
    '0x00',
  );
  for (let i = 0; i < 2; i++) {
    const prev = cloneRegs(regs);
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'CR1',
      registerAccess: 'reset',
      apb: idleApb,
      prescaler: { pscCnt: 0, divFactor, ckCnt: 0 },
      counter: { cnt: 0, arr, dir: config.countMode === 'down' ? 'down' : 'up', uev: 0 },
      cc1: { ch1Pwm: 0, ch1Ic: 0, icRise: 0, cmpMatch: false, capturedVal: null },
      activeWires: [],
      cDriverRange: C_LINES.reset,
      hdlFocus: HDL_RANGES.regsReset,
      headline: { vi: 'Trạng thái Reset (TIM2->CR1.CEN = 0)', en: 'Post-Reset State (TIM2->CR1.CEN = 0)' },
      detail: {
        vi: 'Prescaler và bộ đếm CNT dừng ở 0. Các cờ trạng thái SR (UIF, CC1IF, CC1OF) đều bằng 0.',
        en: 'Prescaler and CNT are held at 0. All status flags (UIF, CC1IF, CC1OF) are cleared.',
      },
    });
  }

  // 2. INIT PSC & ARR (2 ticks)
  startPhase('init_psc', { vi: 'Ghi PSC/ARR', en: 'Write PSC/ARR' }, 'PSC', '#3b82f6');
  pushEvent(
    'ev_psc_arr',
    'cpu',
    { vi: `PSC=${config.psc}, ARR=${arr}`, en: `PSC=${config.psc}, ARR=${arr}` },
    {
      vi: `CPU ghi PSC=${config.psc} (chia ${divFactor}) và ARR=${arr} → chu kỳ ${periodCounts * divFactor} nhịp ck_psc.`,
      en: `CPU writes PSC=${config.psc} (÷${divFactor}) and ARR=${arr} → period = ${periodCounts * divFactor} ck_psc ticks.`,
    },
    'ARR',
    `0x${arr.toString(16).toUpperCase()}`,
  );
  for (let i = 0; i < 2; i++) {
    const prev = cloneRegs(regs);
    const isArr = i === 1;
    if (i === 0) regs = { ...regs, PSC: config.psc };
    if (i === 1) regs = { ...regs, ARR: arr };
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: isArr ? 'ARR' : 'PSC',
      registerAccess: 'cpu_write',
      apb: {
        active: true,
        psel: 1,
        penable: 1,
        pwrite: 1,
        paddr: isArr ? 0x2c : 0x28,
        pwdata: isArr ? arr : config.psc,
        prdata: 0,
      },
      prescaler: { pscCnt: 0, divFactor, ckCnt: 0 },
      counter: { cnt: 0, arr, dir: config.countMode === 'down' ? 'down' : 'up', uev: 0 },
      cc1: { ch1Pwm: 0, ch1Ic: 0, icRise: 0, cmpMatch: false, capturedVal: null },
      activeWires: isArr ? ['apb_bus', 'regs_to_cnt'] : ['apb_bus', 'regs_to_psc'],
      cDriverRange: C_LINES.pscArr,
      hdlFocus: HDL_RANGES.regsApbWr,
      headline: {
        vi: isArr
          ? `CPU ghi TIM2->ARR = ${arr} (0x2C)`
          : `CPU ghi TIM2->PSC = ${config.psc} (0x28)`,
        en: isArr
          ? `CPU writes TIM2->ARR = ${arr} (0x2C)`
          : `CPU writes TIM2->PSC = ${config.psc} (0x28)`,
      },
      detail: {
        vi: isArr
          ? `Đặt biên chu kỳ ARR=${arr} (${config.countMode === 'center' ? `tam giác 2×ARR=${periodCounts}` : `ARR+1=${periodCounts}`} bước đếm).`
          : `Hệ số chia tần: ck_cnt = ck_psc / (${config.psc} + 1) = ck_psc / ${divFactor}.`,
        en: isArr
          ? `Sets reload ceiling ARR=${arr} (${config.countMode === 'center' ? `triangle 2×ARR=${periodCounts}` : `ARR+1=${periodCounts}`} counts).`
          : `Divider configured: ck_cnt = ck_psc / (${config.psc} + 1) = ck_psc / ${divFactor}.`,
      },
    });
  }

  // 3. INIT CCR1 / CCMR1 / CCER (3 ticks)
  startPhase('init_cc1', { vi: 'Cấu hình CH1', en: 'Config CH1' }, 'CC1', '#6366f1');
  for (let i = 0; i < 3; i++) {
    const prev = cloneRegs(regs);
    const activeReg: TimerRegisterId = i === 0 ? 'CCR1' : i === 1 ? 'CCMR1' : 'CCER';
    const addr = i === 0 ? 0x34 : i === 1 ? 0x18 : 0x20;
    const val = i === 0 ? (isIc ? 0 : ccr1) : i === 1 ? ccmr1Target : ccerTarget;
    if (i === 0) regs = { ...regs, CCR1: val };
    if (i === 1) regs = { ...regs, CCMR1: val };
    if (i === 2) regs = { ...regs, CCER: val };
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: activeReg,
      registerAccess: 'cpu_write',
      apb: { active: true, psel: 1, penable: 1, pwrite: 1, paddr: addr, pwdata: val, prdata: 0 },
      prescaler: { pscCnt: 0, divFactor, ckCnt: 0 },
      counter: { cnt: 0, arr, dir: config.countMode === 'down' ? 'down' : 'up', uev: 0 },
      cc1: { ch1Pwm: 0, ch1Ic: 0, icRise: 0, cmpMatch: false, capturedVal: null },
      activeWires: ['apb_bus', 'regs_to_cc1'],
      cDriverRange: C_LINES.cc1Cfg,
      hdlFocus: HDL_RANGES.regsApbWr,
      headline: {
        vi: `CPU ghi TIM2->${activeReg} = ${toHex8(val)}`,
        en: `CPU writes TIM2->${activeReg} = ${toHex8(val)}`,
      },
      detail: {
        vi: isIc
          ? 'Cấu hình CH1 làm Input Capture (CC1S=01, bắt cạnh lên ch1_ic_i).'
          : `Cấu hình ${config.func === 'pwm1' ? 'PWM1 (OC1M=110)' : 'PWM2 (OC1M=111)'}, ngưỡng CCR1=${ccr1} (Duty ≈ ${metrics.dutyPct.toFixed(1)}%).`,
        en: isIc
          ? 'Configures CH1 for Input Capture (CC1S=01, rising edge on ch1_ic_i).'
          : `Configures ${config.func === 'pwm1' ? 'PWM1 (OC1M=110)' : 'PWM2 (OC1M=111)'}, CCR1=${ccr1} (Duty ≈ ${metrics.dutyPct.toFixed(1)}%).`,
      },
    });
  }

  // 4. INIT DIER & CR1.CEN = 1 (2 ticks)
  startPhase('init_en', { vi: 'Bật Timer', en: 'Enable TIM' }, 'EN', '#8b5cf6');
  pushEvent(
    'ev_cen',
    'cpu',
    { vi: 'CEN=1', en: 'CEN=1' },
    {
      vi: `Bật DIER=${toHex8(dierTarget)} và CR1=${toHex8(cr1Target)} (CEN=1, mode=${config.countMode}).`,
      en: `Enables DIER=${toHex8(dierTarget)} and CR1=${toHex8(cr1Target)} (CEN=1, mode=${config.countMode}).`,
    },
    'CR1',
    `CEN: 0→1`,
  );

  let cntVal = config.countMode === 'down' ? arr : 0;
  let cdir: 'up' | 'down' = config.countMode === 'down' ? 'down' : 'up';

  for (let i = 0; i < 2; i++) {
    const prev = cloneRegs(regs);
    const isCr1 = i === 1;
    if (!isCr1) {
      regs = { ...regs, DIER: dierTarget };
    } else {
      regs = { ...regs, CR1: cr1Target, CNT: cntVal };
    }
    const pwmNow = isCr1 ? calcPwm(cntVal, regs.CCR1, true) : 0;
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: isCr1 ? 'CR1' : 'DIER',
      registerAccess: 'cpu_write',
      apb: {
        active: true,
        psel: 1,
        penable: 1,
        pwrite: 1,
        paddr: isCr1 ? 0x00 : 0x0c,
        pwdata: isCr1 ? cr1Target : dierTarget,
        prdata: 0,
      },
      prescaler: { pscCnt: 0, divFactor, ckCnt: 0 },
      counter: { cnt: regs.CNT, arr, dir: cdir, uev: 0 },
      cc1: { ch1Pwm: pwmNow, ch1Ic: 0, icRise: 0, cmpMatch: false, capturedVal: null },
      activeWires: isCr1 ? ['apb_bus', 'regs_to_psc', 'regs_to_cnt'] : ['apb_bus'],
      cDriverRange: isCr1 ? C_LINES.cr1 : C_LINES.dier,
      hdlFocus: HDL_RANGES.regsApbWr,
      headline: {
        vi: isCr1
          ? `Bật bộ đếm: TIM2->CR1 = ${toHex16(cr1Target)} (CEN=1)`
          : `Cho phép ngắt: TIM2->DIER = ${toHex8(dierTarget)} (UIE=1, CC1IE=1)`,
        en: isCr1
          ? `Start counter: TIM2->CR1 = ${toHex16(cr1Target)} (CEN=1)`
          : `Enable IRQs: TIM2->DIER = ${toHex8(dierTarget)} (UIE=1, CC1IE=1)`,
      },
      detail: {
        vi: isCr1
          ? `Prescaler bắt đầu chia ck_psc theo ÷${divFactor}. CNT khởi đầu = ${cntVal}.`
          : 'Cho phép ngắt Update Event (UIE) và Capture/Compare 1 (CC1IE).',
        en: isCr1
          ? `Prescaler begins dividing ck_psc by ÷${divFactor}. Initial CNT = ${cntVal}.`
          : 'Enables Update Event (UIE) and Capture/Compare 1 (CC1IE) interrupts.',
      },
    });
  }

  // 5. RUN phase — tick-accurate prescaler + counter + PWM / Input Capture
  // Pick enough ck_cnt steps so user sees ≥ 1.6 full cycles (and bounded nicely).
  const targetCkCntSteps = isIc
    ? Math.max(12, Math.min(18, arr + 7))
    : config.countMode === 'center'
      ? Math.min(26, periodCounts + 4)
      : Math.min(22, periodCounts * 2 + 1);

  const totalRunTicks = targetCkCntSteps * divFactor;

  // Input capture edge schedule (measured in ck_cnt step indices)
  const icEdge1Step = Math.max(2, Math.floor(targetCkCntSteps * 0.25));
  const icRead1Step = icEdge1Step + 2; // Normal mode reads CCR1 promptly
  const icEdge2Step = Math.max(icEdge1Step + 4, Math.floor(targetCkCntSteps * 0.64));
  const icRead2Step = Math.min(targetCkCntSteps - 1, icEdge2Step + 2);

  startPhase(
    'run',
    {
      vi: isIc ? 'Bắt mẫu IC' : config.func === 'pwm1' ? 'Phát PWM1' : 'Phát PWM2',
      en: isIc ? 'IC Running' : config.func === 'pwm1' ? 'PWM1 Run' : 'PWM2 Run',
    },
    isIc ? 'IC' : config.func === 'pwm1' ? 'PWM1' : 'PWM2',
    isIc ? '#059669' : '#ea580c',
  );

  let pscCnt = 0;
  let uifClearCountdown = 0;
  let lastIcPin: 0 | 1 = 0;
  let uevEventsSeen = 0;
  let firstCapturedVal: number | null = null;
  let secondCapturedVal: number | null = null;

  for (let runTick = 0; runTick < totalRunTicks; runTick++) {
    const prev = cloneRegs(regs);

    // Prescaler emits single-cycle ck_cnt pulse when pscCnt == config.psc
    const ckCnt: 0 | 1 = pscCnt >= config.psc ? 1 : 0;
    const pscCntShown = pscCnt;
    pscCnt = ckCnt ? 0 : pscCnt + 1;

    let uev: 0 | 1 = 0;
    let activeReg: TimerRegisterId = isIc ? 'CNT' : 'CCR1';
    let regAccess: RegisterAccessKind = 'none';
    let apb = idleApb;
    let hdlFocus =
      config.countMode === 'center'
        ? HDL_RANGES.cntCenter
        : config.countMode === 'down'
          ? HDL_RANGES.cntDown
          : HDL_RANGES.cntUp;
    let cRange = isIc ? C_LINES.ic : C_LINES.pwm;
    let headline: BiText = {
      vi: `CNT = ${cntVal} (ck_cnt=${ckCnt})`,
      en: `CNT = ${cntVal} (ck_cnt=${ckCnt})`,
    };
    let detail: BiText = {
      vi: `Prescaler đang đếm ${pscCntShown}/${config.psc} (÷${divFactor}).`,
      en: `Prescaler counting ${pscCntShown}/${config.psc} (÷${divFactor}).`,
    };
    const activeWires: TimerWireId[] = ['regs_to_psc'];

    if (ckCnt === 1) {
      ckCntCount += 1;
      activeWires.push('ck_cnt_wire');
      let nextCnt = cntVal;
      let nextDir = cdir;

      if (config.countMode === 'center') {
        if (cdir === 'up') {
          if (cntVal >= arr) {
            nextCnt = arr - 1;
            nextDir = 'down';
            uev = 1;
          } else {
            nextCnt = cntVal + 1;
          }
        } else {
          if (cntVal === 0) {
            nextCnt = 1;
            nextDir = 'up';
            uev = 1;
          } else {
            nextCnt = cntVal - 1;
          }
        }
      } else if (config.countMode === 'up') {
        if (cntVal >= arr) {
          nextCnt = 0;
          uev = 1;
        } else {
          nextCnt = cntVal + 1;
        }
      } else {
        if (cntVal === 0) {
          nextCnt = arr;
          uev = 1;
        } else {
          nextCnt = cntVal - 1;
        }
      }

      cntVal = nextCnt;
      cdir = nextDir;
      regs = { ...regs, CNT: cntVal };
      activeWires.push('cnt_to_regs', 'cnt_to_cc1');
      regAccess = 'hw_update';
      activeReg = 'CNT';
    } else if (divFactor > 1) {
      hdlFocus = HDL_RANGES.pscTick;
      cRange = C_LINES.count;
    }

    // Handle UEV flag + clear previous UIF a couple ticks later so user sees clear pulse
    if (uev === 1) {
      uevEventsSeen += 1;
      regs = { ...regs, SR: regs.SR | TIM_SR_UIF };
      uifClearCountdown = Math.max(2, divFactor + 1);
      activeWires.push('uev_wire');
      if ((regs.DIER & TIM_DIER_UIE) !== 0) activeWires.push('irq_line');
      activeReg = 'SR';
      regAccess = 'hw_update';
      hdlFocus = HDL_RANGES.regsUev;
      cRange = C_LINES.uev;

      if (uevEventsSeen <= 3) {
        pushEvent(
          `ev_uev_${uevEventsSeen}`,
          'irq',
          { vi: `UEV #${uevEventsSeen}`, en: `UEV #${uevEventsSeen}` },
          {
            vi: `Update Event (${config.countMode}): CNT=${cntVal}, SR.UIF=1${!isIc ? ', irq_o=1' : ''}.`,
            en: `Update Event (${config.countMode}): CNT=${cntVal}, SR.UIF=1${!isIc ? ', irq_o=1' : ''}.`,
          },
          'SR',
          'UIF: 0→1',
        );
      }
      headline = {
        vi: `Update Event (UEV) → SR.UIF = 1`,
        en: `Update Event (UEV) → SR.UIF = 1`,
      };
      detail = {
        vi:
          config.countMode === 'center'
            ? `Chế độ Center (CMS=11): đổi chiều tại ${cdir === 'down' ? `đỉnh ARR=${arr}` : 'đáy 0'}, bật SR.UIF=1.`
            : config.countMode === 'up'
              ? `CNT tràn ARR=${arr} → quay về 0, phần cứng bật SR.UIF=1.`
              : `CNT về 0 → nạp lại ARR=${arr}, phần cứng bật SR.UIF=1.`,
        en:
          config.countMode === 'center'
            ? `Center mode (CMS=11): turned around at ${cdir === 'down' ? `peak ARR=${arr}` : 'trough 0'}, setting SR.UIF=1.`
            : config.countMode === 'up'
              ? `CNT overflowed ARR=${arr} → wrapped to 0, setting SR.UIF=1.`
              : `CNT underflowed 0 → reloaded ARR=${arr}, setting SR.UIF=1.`,
      };
    } else if (!isIc && uifClearCountdown > 0) {
      uifClearCountdown -= 1;
      if (uifClearCountdown === 0 && (regs.SR & TIM_SR_UIF) !== 0) {
        // Simulated ISR clears SR.UIF via RC_W0 write 0
        regs = { ...regs, SR: regs.SR & ~TIM_SR_UIF };
        activeReg = 'SR';
        regAccess = 'cpu_write';
        apb = { active: true, psel: 1, penable: 1, pwrite: 1, paddr: 0x10, pwdata: regs.SR, prdata: 0 };
        activeWires.push('apb_bus');
        hdlFocus = HDL_RANGES.regsApbWr;
        cRange = C_LINES.uev;
        headline = {
          vi: 'ISR xóa cờ SR.UIF = 0 (RC_W0)',
          en: 'ISR clears SR.UIF = 0 (RC_W0)',
        };
        detail = {
          vi: 'Phần mềm ghi 0 vào bit UIF để xác nhận ngắt Update, hạ irq_o về 0.',
          en: 'Firmware writes 0 to SR.UIF (read-clear write-0) to acknowledge the update IRQ.',
        };
      }
    }

    // Input Capture pulse logic
    let ch1Ic: 0 | 1 = 0;
    let icRise: 0 | 1 = 0;
    let capturedVal: number | null = null;
    if (isIc) {
      const inPulse1 = ckCntCount >= icEdge1Step && ckCntCount < icEdge1Step + 2;
      const inPulse2 = ckCntCount >= icEdge2Step && ckCntCount < icEdge2Step + 2;
      ch1Ic = inPulse1 || inPulse2 ? 1 : 0;
      if (ch1Ic === 1 && lastIcPin === 0) {
        icRise = 1;
        activeWires.push('ch1_ic_wire', 'cc1_to_regs');
        capturedVal = cntVal;
        const alreadySet = (regs.SR & TIM_SR_CC1IF) !== 0;

        if (alreadySet) {
          regs = { ...regs, CCR1: cntVal, SR: regs.SR | TIM_SR_CC1IF | TIM_SR_CC1OF };
          secondCapturedVal = cntVal;
          activeReg = 'SR';
          regAccess = 'hw_capture';
          hdlFocus = HDL_RANGES.regsIcLatch;
          cRange = C_LINES.ic;
          activeWires.push('irq_line');
          pushEvent(
            'ev_overcap',
            'error',
            { vi: 'CC1OF=1!', en: 'CC1OF=1!' },
            {
              vi: `OVERCAPTURE! Cạnh lên thứ 2 đến khi CC1IF vẫn =1 → SR.CC1OF=1, ghi đè CCR1=${cntVal}.`,
              en: `OVERCAPTURE! 2nd rising edge arrived while CC1IF=1 → SR.CC1OF=1, CCR1 overwritten with ${cntVal}.`,
            },
            'SR',
            `CC1OF=1, CCR1=${cntVal}`,
          );
          headline = {
            vi: `OVERCAPTURE! SR.CC1OF = 1 (CCR1 ← ${cntVal})`,
            en: `OVERCAPTURE! SR.CC1OF = 1 (CCR1 ← ${cntVal})`,
          };
          detail = {
            vi: 'CPU chưa kịp đọc CCR1 từ lần bắt trước nên CC1IF vẫn =1. Phần cứng báo lỗi SR.CC1OF=1 và ghi đè giá trị mới.',
            en: 'CPU missed reading CCR1 while CC1IF was still 1. Hardware raises SR.CC1OF=1 and overwrites CCR1 with the new CNT.',
          };
        } else {
          regs = { ...regs, CCR1: cntVal, SR: regs.SR | TIM_SR_CC1IF };
          if (firstCapturedVal === null) firstCapturedVal = cntVal;
          else secondCapturedVal = cntVal;
          activeReg = 'CCR1';
          regAccess = 'hw_capture';
          hdlFocus = HDL_RANGES.cc1Ic;
          cRange = C_LINES.ic;
          activeWires.push('irq_line');
          pushEvent(
            `ev_cap_${firstCapturedVal === cntVal && secondCapturedVal === null ? 1 : 2}`,
            'rx',
            { vi: `IC←${cntVal}`, en: `IC←${cntVal}` },
            {
              vi: `Cạnh lên ch1_ic_i: chốt CNT=${cntVal} vào CCR1, bật SR.CC1IF=1 & irq_o=1.`,
              en: `Rising edge on ch1_ic_i: latched CNT=${cntVal} into CCR1, raised SR.CC1IF=1 & irq_o=1.`,
            },
            'CCR1',
            `CCR1=${cntVal}`,
          );
          headline = {
            vi: `Input Capture: CCR1 ← ${cntVal}, SR.CC1IF = 1`,
            en: `Input Capture: CCR1 ← ${cntVal}, SR.CC1IF = 1`,
          };
          detail = {
            vi: 'Phát hiện cạnh lên trên chân ch1_ic_i (sau 2-FF sync). Chốt CNT tức thời vào CCR1 và kích ngắt irq_o.',
            en: 'Rising edge detected on ch1_ic_i (via 2-FF sync). Latched live CNT into CCR1 and raised irq_o.',
          };
        }
      } else if (ch1Ic === 1) {
        activeWires.push('ch1_ic_wire');
      }

      // CPU reads CCR1 after edge 1 (only in normal scenario), and after edge 2 in both
      const isRead1 = !isOvercap && ckCnt === 1 && ckCntCount === icRead1Step && (regs.SR & TIM_SR_CC1IF) !== 0;
      const isRead2 = ckCnt === 1 && ckCntCount === icRead2Step && (regs.SR & TIM_SR_CC1IF) !== 0;
      if (isRead1 || isRead2) {
        regs = { ...regs, SR: regs.SR & ~TIM_SR_CC1IF };
        activeReg = 'CCR1';
        regAccess = 'cpu_read';
        apb = {
          active: true,
          psel: 1,
          penable: 1,
          pwrite: 0,
          paddr: 0x34,
          pwdata: 0,
          prdata: regs.CCR1,
        };
        activeWires.push('apb_prdata');
        hdlFocus = HDL_RANGES.regsReadCcr1;
        cRange = C_LINES.ic;
        pushEvent(
          isRead1 ? 'ev_rd_ccr1_1' : 'ev_rd_ccr1_2',
          'cpu',
          { vi: `RD CCR1=${regs.CCR1}`, en: `RD CCR1=${regs.CCR1}` },
          {
            vi: `CPU đọc TIM2->CCR1 (${regs.CCR1}) → tự động xóa SR.CC1IF=0${(regs.SR & TIM_SR_CC1OF) ? ' (CC1OF vẫn giữ 1!)' : ''}.`,
            en: `CPU reads TIM2->CCR1 (${regs.CCR1}) → clears SR.CC1IF=0${(regs.SR & TIM_SR_CC1OF) ? ' (CC1OF stays 1!)' : ''}.`,
          },
          'CCR1',
          'CC1IF: 1→0',
        );
        headline = {
          vi: `CPU đọc CCR1 = ${regs.CCR1} → xóa CC1IF`,
          en: `CPU reads CCR1 = ${regs.CCR1} → clears CC1IF`,
        };
        detail = {
          vi: (regs.SR & TIM_SR_CC1OF)
            ? 'Đọc CCR1 chỉ xóa CC1IF. Cờ lỗi SR.CC1OF vẫn =1 cho tới khi phần mềm ghi 0 xóa nó.'
            : 'Đọc CCR1 tự động xóa cờ ngắt CC1IF về 0 và hạ irq_o.',
          en: (regs.SR & TIM_SR_CC1OF)
            ? 'Reading CCR1 only clears CC1IF. Overcapture flag SR.CC1OF remains latched until cleared by writing 0.'
            : 'Reading CCR1 clears SR.CC1IF automatically and deasserts irq_o.',
        };
      }
      lastIcPin = ch1Ic;
    }

    // PWM output computation
    const ch1Pwm = calcPwm(cntVal, regs.CCR1, true);
    const cmpMatch = !isIc && cntVal === regs.CCR1;
    if (!isIc) {
      activeWires.push('regs_to_cc1');
      if (ch1Pwm === 1) activeWires.push('ch1_pwm_wire');
      if (uev === 0 && regAccess !== 'cpu_write') {
        headline = {
          vi: `${config.func === 'pwm1' ? 'PWM1' : 'PWM2'}: CNT=${cntVal} ${cntVal < regs.CCR1 ? '<' : '≥'} CCR1(${regs.CCR1}) → CH1=${ch1Pwm}`,
          en: `${config.func === 'pwm1' ? 'PWM1' : 'PWM2'}: CNT=${cntVal} ${cntVal < regs.CCR1 ? '<' : '≥'} CCR1(${regs.CCR1}) → CH1=${ch1Pwm}`,
        };
        detail = {
          vi: `Quy tắc STM32 RM0008: ${config.func === 'pwm1' ? 'HIGH khi CNT < CCR1' : 'LOW khi CNT < CCR1'} (Duty = ${metrics.dutyPct.toFixed(1)}%, ÷${divFactor}).`,
          en: `STM32 RM0008 rule: ${config.func === 'pwm1' ? 'active HIGH while CNT < CCR1' : 'active LOW while CNT < CCR1'} (Duty = ${metrics.dutyPct.toFixed(1)}%, ÷${divFactor}).`,
        };
        if (cmpMatch) {
          hdlFocus = HDL_RANGES.cc1Pwm;
        }
      }
    } else if (uev === 0 && icRise === 0 && regAccess !== 'cpu_read' && regAccess !== 'cpu_write') {
      headline = {
        vi: `Input Capture: CNT=${cntVal}, CCR1=${regs.CCR1}`,
        en: `Input Capture: CNT=${cntVal}, CCR1=${regs.CCR1}`,
      };
      detail = {
        vi: (regs.SR & TIM_SR_CC1OF)
          ? 'SR.CC1OF đang =1 (đã xảy ra mất mẫu do không đọc CCR1 kịp).'
          : (regs.SR & TIM_SR_CC1IF)
            ? 'SR.CC1IF = 1 đang chờ CPU đọc CCR1.'
            : 'Chờ cạnh lên trên chân ngoài ch1_ic_i để chốt CNT.',
        en: (regs.SR & TIM_SR_CC1OF)
          ? 'SR.CC1OF is latched HIGH (previous capture was missed).'
          : (regs.SR & TIM_SR_CC1IF)
            ? 'SR.CC1IF = 1 awaiting CPU read of CCR1.'
            : 'Waiting for a rising edge on external ch1_ic_i to latch CNT.',
      };
    }

    if (calcIrq(regs.SR, regs.DIER) === 1 && !activeWires.includes('irq_line')) {
      activeWires.push('irq_line');
    }

    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: activeReg,
      registerAccess: regAccess,
      apb,
      prescaler: { pscCnt: pscCntShown, divFactor, ckCnt },
      counter: { cnt: cntVal, arr, dir: cdir, uev },
      cc1: { ch1Pwm, ch1Ic, icRise, cmpMatch, capturedVal },
      activeWires,
      cDriverRange: cRange,
      hdlFocus,
      headline,
      detail,
    });
  }

  closePhase();

  return {
    config,
    ...metrics,
    snapshots,
    phases,
    events,
  };
}
