import type { BiText } from '../../platform/i18n';
import type { PhaseSpan, SimEvent } from '../../platform/types';
import { C_DRIVER_CODE, findLineRange, I2C_HDL_MODULES, type LineRange } from './hdl';
import type { I2cHdlModuleId } from './ports';
import {
  computeCcr,
  I2C_CR1_ACK,
  I2C_CR1_PE,
  I2C_CR1_START,
  I2C_CR1_STOP,
  I2C_CR2_ITBUFEN,
  I2C_CR2_ITERREN,
  I2C_CR2_ITEVTEN,
  I2C_DEFAULT_PCLK_HZ,
  I2C_OAR1_ADD_SHIFT,
  I2C_SR1_AF,
  I2C_SR1_ARLO,
  I2C_SR1_BERR,
  I2C_SR1_BTF,
  I2C_SR1_RXNE,
  I2C_SR1_SB,
  I2C_SR1_TXE,
  I2C_SR1_ADDR,
  I2C_SR2_BUSY,
  I2C_SR2_MSL,
  I2C_SR2_TRA,
  toHex16,
  toHex7,
  toHex8,
  type CcrResult,
  type I2cRegisterId,
  type I2cSpeedMode,
} from './registers';

export type I2cDirection = 'write' | 'read';
export type I2cScenario = 'normal' | 'nack' | 'arlo' | 'stretch';
export type I2cFsmState =
  | 'IDLE'
  | 'START'
  | 'ADDR'
  | 'ACK'
  | 'STRETCH'
  | 'DATA'
  | 'STOP'
  | 'ARLO';

export type RegisterAccessKind = 'none' | 'cpu_write' | 'cpu_read' | 'hw_evt' | 'hw_err' | 'reset';

export type I2cWireId =
  | 'apb_bus'
  | 'apb_prdata'
  | 'regs_to_scl'
  | 'scl_tick'
  | 'regs_to_fsm'
  | 'fsm_to_regs'
  | 'scl_line'
  | 'sda_line'
  | 'stretch_fb'
  | 'irq_line';

export const TICKS_PER_SCL = 4;

export interface I2cSimConfig {
  direction: I2cDirection;
  slaveAddr: number; // 7-bit address (0x08..0x77)
  speedMode: I2cSpeedMode;
  dataByte: number; // 8-bit data byte
  scenario: I2cScenario;
  pclkHz: number;
  eventIrqEnable: boolean;
}

export const DEFAULT_I2C_CONFIG: I2cSimConfig = {
  direction: 'write',
  slaveAddr: 0x50, // EEPROM preset
  speedMode: 'sm',
  dataByte: 0xa5,
  scenario: 'normal',
  pclkHz: I2C_DEFAULT_PCLK_HZ,
  eventIrqEnable: true,
};

export interface I2cRegValues {
  CR1: number;
  CR2: number;
  OAR1: number;
  DR: number;
  SR1: number;
  SR2: number;
  CCR: number;
}

export interface I2cSnapshot {
  tick: number;
  phaseId: string;
  phaseLabel: BiText;
  bitTime: number; // SCL clock cycle cursor (float)
  regs: I2cRegValues;
  prevRegs: I2cRegValues;
  activeRegister: I2cRegisterId;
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
  sclGen: {
    enabled: boolean;
    ccr: number;
    speedMode: I2cSpeedMode;
    sclTick: 0 | 1;
    stretchDetected: boolean;
  };
  master: {
    state: I2cFsmState;
    sclOe: 0 | 1;
    sdaOe: 0 | 1;
    shiftReg: number;
    bitIndex: number; // 7..0 or -1
    inData: boolean;
    activeBitLabel: string;
  };
  slave: {
    addr7: number;
    matched: boolean;
    sclOe: 0 | 1; // 1 = clock stretching
    sdaOe: 0 | 1; // 1 = pulling SDA low (ACK or read bit 0)
    shiftReg: number;
    label: string;
  };
  bus: {
    scl: 0 | 1;
    sda: 0 | 1;
    otherMasterSdaOe: 0 | 1;
    isStartCondition: boolean;
    isStopCondition: boolean;
    isAckSlot: boolean;
    isNackSample: boolean;
    isStretch: boolean;
    isArloHit: boolean;
    isSampleTick: boolean;
    slotLabel: string;
  };
  irq: 0 | 1;
  activeWires: I2cWireId[];
  cDriverRange: LineRange;
  hdlFocus: {
    moduleId: I2cHdlModuleId;
    range: LineRange;
  };
  headline: BiText;
  detail: BiText;
}

export interface I2cSimulationResult {
  config: I2cSimConfig;
  addrByte: number;
  ccrInfo: CcrResult;
  snapshots: I2cSnapshot[];
  phases: PhaseSpan[];
  events: SimEvent[];
}

function cloneRegs(r: I2cRegValues): I2cRegValues {
  return { ...r };
}

function buildCr2(pclkHz: number, irqEnable: boolean): number {
  const mhz = Math.max(2, Math.min(50, Math.round(pclkHz / 1_000_000)));
  return irqEnable
    ? mhz | I2C_CR2_ITERREN | I2C_CR2_ITEVTEN | I2C_CR2_ITBUFEN
    : mhz;
}

function calcIrq(sr1: number, cr2: number): 0 | 1 {
  const errEn = (cr2 & I2C_CR2_ITERREN) !== 0;
  const evtEn = (cr2 & I2C_CR2_ITEVTEN) !== 0;
  const bufEn = (cr2 & I2C_CR2_ITBUFEN) !== 0;
  const errHit = errEn && (sr1 & (I2C_SR1_BERR | I2C_SR1_ARLO | I2C_SR1_AF)) !== 0;
  const evtHit =
    evtEn &&
    ((sr1 & (I2C_SR1_SB | I2C_SR1_ADDR | I2C_SR1_BTF)) !== 0 ||
      (bufEn && (sr1 & I2C_SR1_RXNE) !== 0));
  return errHit || evtHit ? 1 : 0;
}

const C_LINES = {
  reset: findLineRange(C_DRIVER_CODE, '1. Reset state'),
  initCfg: findLineRange(C_DRIVER_CODE, 'I2C1->CR2  = cr2_value', 'I2C1->CR1 |= I2C_CR1_PE'),
  start: findLineRange(C_DRIVER_CODE, 'I2C1->CR1 |= I2C_CR1_START', 'while (!(I2C1->SR1 & I2C_SR1_SB))'),
  sendAddr: findLineRange(C_DRIVER_CODE, 'I2C1->DR = (addr7 << 1)'),
  arlo: findLineRange(C_DRIVER_CODE, 'if (I2C1->SR1 & I2C_SR1_ARLO)'),
  nack: findLineRange(C_DRIVER_CODE, 'if (I2C1->SR1 & I2C_SR1_AF)'),
  addrClear: findLineRange(C_DRIVER_CODE, 'while (!(I2C1->SR1 & I2C_SR1_ADDR))', '(void)I2C1->SR1; (void)I2C1->SR2;'),
  stretch: findLineRange(C_DRIVER_CODE, '6. Optional: Slave may hold SCL LOW'),
  writeData: findLineRange(C_DRIVER_CODE, 'I2C1->DR = data;', 'while (!(I2C1->SR1 & I2C_SR1_BTF))'),
  readData: findLineRange(C_DRIVER_CODE, 'I2C1->CR1 &= ~I2C_CR1_ACK;', '(void)rx;'),
  stop: findLineRange(C_DRIVER_CODE, 'I2C1->CR1 |= I2C_CR1_STOP;'),
};

const HDL_RANGES: Record<string, { moduleId: I2cHdlModuleId; range: LineRange }> = {
  topBus: {
    moduleId: 'i2c_top',
    range: findLineRange(I2C_HDL_MODULES.i2c_top.code, 'Open-drain wired-AND resolution', 'assign pready_o'),
  },
  regsReset: {
    moduleId: 'i2c_regs',
    range: findLineRange(I2C_HDL_MODULES.i2c_regs.code, 'if (!presetn_i) begin', "sr1_read_q <= 1'b0;"),
  },
  regsApbWr: {
    moduleId: 'i2c_regs',
    range: findLineRange(I2C_HDL_MODULES.i2c_regs.code, 'if (apb_wr) begin', 'endcase'),
  },
  regsClear: {
    moduleId: 'i2c_regs',
    range: findLineRange(I2C_HDL_MODULES.i2c_regs.code, 'Clear sequence tracking', "ADDR_DR) rxne_q <= 1'b0;"),
  },
  regsHwEvt: {
    moduleId: 'i2c_regs',
    range: findLineRange(I2C_HDL_MODULES.i2c_regs.code, 'Hardware events & errors', 'if (err_af_i)'),
  },
  sclStretch: {
    moduleId: 'i2c_scl_gen',
    range: findLineRange(I2C_HDL_MODULES.i2c_scl_gen.code, 'else if (stretch_det_o)', "scl_tick_o <= 1'b0;"),
  },
  sclDiv: {
    moduleId: 'i2c_scl_gen',
    range: findLineRange(I2C_HDL_MODULES.i2c_scl_gen.code, "else if (cnt_q + 12'd1", "scl_tick_o <= 1'b1;"),
  },
  fsmIdle: {
    moduleId: 'i2c_master_fsm',
    range: findLineRange(I2C_HDL_MODULES.i2c_master_fsm.code, 'ST_IDLE: begin', 'end'),
  },
  fsmStart: {
    moduleId: 'i2c_master_fsm',
    range: findLineRange(I2C_HDL_MODULES.i2c_master_fsm.code, 'ST_START: begin', 'end'),
  },
  fsmAddr: {
    moduleId: 'i2c_master_fsm',
    range: findLineRange(I2C_HDL_MODULES.i2c_master_fsm.code, 'ST_ADDR: begin', 'phase_q <= phase_q'),
  },
  fsmAck: {
    moduleId: 'i2c_master_fsm',
    range: findLineRange(I2C_HDL_MODULES.i2c_master_fsm.code, 'ST_ACK: begin', 'phase_q <= phase_q'),
  },
  fsmStretch: {
    moduleId: 'i2c_master_fsm',
    range: findLineRange(I2C_HDL_MODULES.i2c_master_fsm.code, 'ST_STRETCH: begin', 'end'),
  },
  fsmData: {
    moduleId: 'i2c_master_fsm',
    range: findLineRange(I2C_HDL_MODULES.i2c_master_fsm.code, 'ST_DATA: begin', 'phase_q <= phase_q'),
  },
  fsmStop: {
    moduleId: 'i2c_master_fsm',
    range: findLineRange(I2C_HDL_MODULES.i2c_master_fsm.code, 'ST_STOP: begin', 'end'),
  },
  fsmArlo: {
    moduleId: 'i2c_master_fsm',
    range: findLineRange(I2C_HDL_MODULES.i2c_master_fsm.code, 'ST_ARLO: begin', 'end'),
  },
  slaveAck: {
    moduleId: 'i2c_slave_model',
    range: findLineRange(I2C_HDL_MODULES.i2c_slave_model.code, 'else if (in_ack_q) begin', 'Optional clock stretch plateau'),
  },
  slaveRead: {
    moduleId: 'i2c_slave_model',
    range: findLineRange(I2C_HDL_MODULES.i2c_slave_model.code, 'else if (rw_q && addr_match_q) begin', "scl_oe_o <= 1'b0;"),
  },
};

function findArloBitIndex(addrByte: number): number {
  // Pick a mid-address bit (bit 6..1) where our master releases SDA=1 (bit=1)
  for (let b = 5; b >= 1; b--) {
    if (((addrByte >> b) & 1) === 1) return b;
  }
  for (let b = 7; b >= 0; b--) {
    if (((addrByte >> b) & 1) === 1) return b;
  }
  return 0;
}

const IDLE_APB = {
  active: false,
  psel: 0 as const,
  penable: 0 as const,
  pwrite: 0 as const,
  paddr: 0,
  pwdata: 0,
  prdata: 0,
};

export function simulateI2c(config: I2cSimConfig): I2cSimulationResult {
  const slaveAddr = config.slaveAddr & 0x7f;
  const dataByte = config.dataByte & 0xff;
  const isRead = config.direction === 'read';
  const addrByte = ((slaveAddr << 1) | (isRead ? 1 : 0)) & 0xff;
  const ownAddrReg = (0x12 << I2C_OAR1_ADD_SHIFT) & 0xff; // Master own addr 0x12
  const cr2Target = buildCr2(config.pclkHz, config.eventIrqEnable);
  const ccrInfo = computeCcr(config.pclkHz, config.speedMode, 0);
  const arloBitIdx = findArloBitIndex(addrByte);

  const snapshots: I2cSnapshot[] = [];
  const phases: PhaseSpan[] = [];
  const events: SimEvent[] = [];

  let regs: I2cRegValues = {
    CR1: 0,
    CR2: 0,
    OAR1: 0,
    DR: 0,
    SR1: 0,
    SR2: 0,
    CCR: 0,
  };

  let sclBitCursor = 0;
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
    opts: Omit<I2cSnapshot, 'tick' | 'phaseId' | 'phaseLabel' | 'bitTime' | 'irq'>,
  ) => {
    const phase = currentPhase!;
    const tick = snapshots.length;
    const irq = calcIrq(opts.regs.SR1, opts.regs.CR2);
    snapshots.push({
      ...opts,
      tick,
      phaseId: phase.id,
      phaseLabel: phase.label,
      bitTime: sclBitCursor / TICKS_PER_SCL,
      irq,
    });
  };

  const makeBus = (
    mstSclOe: 0 | 1,
    mstSdaOe: 0 | 1,
    slvSclOe: 0 | 1,
    slvSdaOe: 0 | 1,
    otherSdaOe: 0 | 1 = 0,
    extra: Partial<I2cSnapshot['bus']> = {},
  ): I2cSnapshot['bus'] => {
    const scl: 0 | 1 = mstSclOe || slvSclOe ? 0 : 1;
    const sda: 0 | 1 = mstSdaOe || slvSdaOe || otherSdaOe ? 0 : 1;
    return {
      scl,
      sda,
      otherMasterSdaOe: otherSdaOe,
      isStartCondition: false,
      isStopCondition: false,
      isAckSlot: false,
      isNackSample: false,
      isStretch: false,
      isArloHit: false,
      isSampleTick: false,
      slotLabel: 'IDLE',
      ...extra,
    };
  };

  // Helper for common idle master/slave state
  const idleMaster = (state: I2cFsmState = 'IDLE', label = 'IDLE'): I2cSnapshot['master'] => ({
    state,
    sclOe: 0,
    sdaOe: 0,
    shiftReg: regs.DR,
    bitIndex: -1,
    inData: false,
    activeBitLabel: label,
  });

  const idleSlave = (matched = false, shiftReg = 0, label = 'LISTEN'): I2cSnapshot['slave'] => ({
    addr7: slaveAddr,
    matched,
    sclOe: 0,
    sdaOe: 0,
    shiftReg,
    label,
  });

  // 1. RESET (3 ticks)
  startPhase('reset', { vi: 'Reset', en: 'Reset' }, 'RST', '#64748b');
  pushEvent(
    'ev_reset',
    'cpu',
    { vi: 'RST', en: 'RST' },
    {
      vi: 'Sau Reset: điện trở kéo lên (pull-up) giữ SCL=1, SDA=1. Tất cả cờ SR1/SR2 = 0.',
      en: 'Post-reset: pull-up resistors keep open-drain SCL=1 and SDA=1. SR1/SR2 = 0.',
    },
    'CR1',
    '0x0000',
  );
  for (let i = 0; i < 3; i++) {
    const prev = cloneRegs(regs);
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'CR1',
      registerAccess: 'reset',
      apb: IDLE_APB,
      sclGen: { enabled: false, ccr: 0, speedMode: config.speedMode, sclTick: 0, stretchDetected: false },
      master: idleMaster('IDLE', 'IDLE'),
      slave: idleSlave(false, 0, 'IDLE'),
      bus: makeBus(0, 0, 0, 0, 0, { slotLabel: 'IDLE' }),
      activeWires: [],
      cDriverRange: C_LINES.reset,
      hdlFocus: HDL_RANGES.regsReset,
      headline: { vi: 'Trạng thái sau Reset (Open-Drain Idle)', en: 'Post-Reset State (Open-Drain Idle)' },
      detail: {
        vi: 'Không thiết bị nào kéo bus → điện trở pull-up giữ SCL=1, SDA=1. Sẵn sàng cấu hình CR2/CCR/CR1.',
        en: 'No device drives LOW → pull-up resistors hold SCL=1 and SDA=1. Ready to configure CR2/CCR/CR1.',
      },
    });
  }

  // 2. INIT: CR2, CCR, OAR1, CR1.PE (8 ticks)
  startPhase('init_cfg', { vi: 'Cấu hình', en: 'Init Cfg' }, 'INIT', '#3b82f6');
  pushEvent(
    'ev_init',
    'cpu',
    { vi: `CCR=${toHex16(ccrInfo.ccrReg)}`, en: `CCR=${toHex16(ccrInfo.ccrReg)}` },
    {
      vi: `Cấu hình CR2=${toHex16(cr2Target)}, CCR=${toHex16(ccrInfo.ccrReg)} (${config.speedMode === 'fm' ? '400 kHz Fm' : '100 kHz Sm'}), bật CR1.PE=1.`,
      en: `Writes CR2=${toHex16(cr2Target)}, CCR=${toHex16(ccrInfo.ccrReg)} (${config.speedMode === 'fm' ? '400 kHz Fm' : '100 kHz Sm'}), enables CR1.PE=1.`,
    },
    'CCR',
    toHex16(ccrInfo.ccrReg),
  );
  const initSteps: Array<{
    reg: I2cRegisterId;
    addr: number;
    val: number;
    headline: BiText;
    detail: BiText;
  }> = [
    {
      reg: 'CR2',
      addr: 0x04,
      val: cr2Target,
      headline: { vi: `Ghi I2C1->CR2 = ${toHex16(cr2Target)}`, en: `Write I2C1->CR2 = ${toHex16(cr2Target)}` },
      detail: {
        vi: `FREQ = ${Math.round(config.pclkHz / 1_000_000)} MHz${config.eventIrqEnable ? ', bật ITERREN/ITEVTEN/ITBUFEN' : ', tắt IRQ'}.`,
        en: `FREQ = ${Math.round(config.pclkHz / 1_000_000)} MHz${config.eventIrqEnable ? ', enables ITERREN/ITEVTEN/ITBUFEN' : ', IRQ disabled'}.`,
      },
    },
    {
      reg: 'CCR',
      addr: 0x1c,
      val: ccrInfo.ccrReg,
      headline: { vi: `Ghi I2C1->CCR = ${toHex16(ccrInfo.ccrReg)}`, en: `Write I2C1->CCR = ${toHex16(ccrInfo.ccrReg)}` },
      detail: {
        vi: `${config.speedMode === 'fm' ? 'Fast Mode (F_S=1, 400 kHz)' : 'Standard Mode (F_S=0, 100 kHz)'} · div=${ccrInfo.divider} → ${(ccrInfo.actualHz / 1000).toFixed(1)} kHz.`,
        en: `${config.speedMode === 'fm' ? 'Fast Mode (F_S=1, 400 kHz)' : 'Standard Mode (F_S=0, 100 kHz)'} · div=${ccrInfo.divider} → ${(ccrInfo.actualHz / 1000).toFixed(1)} kHz.`,
      },
    },
    {
      reg: 'OAR1',
      addr: 0x08,
      val: ownAddrReg,
      headline: { vi: `Ghi I2C1->OAR1 = ${toHex16(ownAddrReg)}`, en: `Write I2C1->OAR1 = ${toHex16(ownAddrReg)}` },
      detail: {
        vi: 'Địa chỉ riêng 7-bit (ADD[7:1] = 0x12, ADDMODE = 0).',
        en: 'Own 7-bit interface address (ADD[7:1] = 0x12, ADDMODE = 0).',
      },
    },
    {
      reg: 'CR1',
      addr: 0x00,
      val: I2C_CR1_PE | (isRead ? I2C_CR1_ACK : 0),
      headline: { vi: 'Bật ngoại vi I2C1->CR1.PE = 1', en: 'Enable I2C1->CR1.PE = 1' },
      detail: {
        vi: 'Khối i2c_scl_gen và i2c_master_fsm sẵn sàng phát xung và điều khiển open-drain.',
        en: 'i2c_scl_gen and i2c_master_fsm are enabled and ready for open-drain framing.',
      },
    },
  ];
  for (const step of initSteps) {
    for (let i = 0; i < 2; i++) {
      const prev = cloneRegs(regs);
      if (i === 1) {
        regs = { ...regs, [step.reg]: step.val };
      }
      const peOn = (regs.CR1 & I2C_CR1_PE) !== 0;
      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: step.reg,
        registerAccess: 'cpu_write',
        apb: { active: true, psel: 1, penable: i as 0 | 1, pwrite: 1, paddr: step.addr, pwdata: step.val, prdata: 0 },
        sclGen: { enabled: peOn, ccr: ccrInfo.divider, speedMode: config.speedMode, sclTick: 0, stretchDetected: false },
        master: idleMaster('IDLE', 'IDLE'),
        slave: idleSlave(false, 0, 'LISTEN'),
        bus: makeBus(0, 0, 0, 0, 0, { slotLabel: 'IDLE' }),
        activeWires: step.reg === 'CCR' ? ['apb_bus', 'regs_to_scl'] : ['apb_bus'],
        cDriverRange: C_LINES.initCfg,
        hdlFocus: step.reg === 'CCR' && i === 1 ? HDL_RANGES.sclDiv : HDL_RANGES.regsApbWr,
        headline: step.headline,
        detail: step.detail,
      });
    }
  }

  // 3. CPU sets CR1.START=1 (2 ticks)
  startPhase('start_cmd', { vi: 'Lệnh START', en: 'Set START' }, 'CR1.S', '#6366f1');
  for (let i = 0; i < 2; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) {
      regs = { ...regs, CR1: regs.CR1 | I2C_CR1_START };
    }
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'CR1',
      registerAccess: 'cpu_write',
      apb: { active: true, psel: 1, penable: i as 0 | 1, pwrite: 1, paddr: 0x00, pwdata: regs.CR1 | I2C_CR1_START, prdata: 0 },
      sclGen: { enabled: true, ccr: ccrInfo.divider, speedMode: config.speedMode, sclTick: 0, stretchDetected: false },
      master: idleMaster('IDLE', 'REQ S'),
      slave: idleSlave(false, 0, 'LISTEN'),
      bus: makeBus(0, 0, 0, 0, 0, { slotLabel: 'IDLE' }),
      activeWires: ['apb_bus', 'regs_to_fsm'],
      cDriverRange: C_LINES.start,
      hdlFocus: HDL_RANGES.fsmIdle,
      headline: { vi: 'CPU đặt CR1.START = 1', en: 'CPU sets CR1.START = 1' },
      detail: {
        vi: 'Yêu cầu FSM giành quyền bus và phát điều kiện START (S).',
        en: 'Requests Master FSM to claim the bus and issue a START (S) condition.',
      },
    });
  }

  // 4. START condition (S): SDA falls 1->0 while SCL=1 (4 ticks)
  startPhase('start', { vi: 'START (S)', en: 'START (S)' }, 'S', '#ea580c');
  pushEvent(
    'ev_start',
    'tx',
    { vi: 'START (S)', en: 'START (S)' },
    {
      vi: 'SDA kéo xuống 0 trong khi SCL=1 → SR1.SB=1, SR2.MSL=1, SR2.BUSY=1.',
      en: 'SDA falls LOW while SCL=1 → sets SR1.SB=1, SR2.MSL=1, SR2.BUSY=1.',
    },
    'SR1',
    'SB=1, BUSY=1',
  );
  for (let i = 0; i < 4; i++) {
    const prev = cloneRegs(regs);
    const mstSdaOe: 0 | 1 = i >= 1 ? 1 : 0;
    const mstSclOe: 0 | 1 = i === 3 ? 1 : 0;
    if (i === 1) {
      regs = {
        ...regs,
        CR1: regs.CR1 & ~I2C_CR1_START,
        SR1: regs.SR1 | I2C_SR1_SB,
        SR2: regs.SR2 | I2C_SR2_MSL | I2C_SR2_BUSY,
      };
    }
    const isS = i === 1;
    const activeWires: I2cWireId[] = ['sda_line', 'scl_line', 'fsm_to_regs', 'scl_tick'];
    if (calcIrq(regs.SR1, regs.CR2)) activeWires.push('irq_line');
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: i >= 1 ? 'SR1' : 'CR1',
      registerAccess: i >= 1 ? 'hw_evt' : 'none',
      apb: IDLE_APB,
      sclGen: { enabled: true, ccr: ccrInfo.divider, speedMode: config.speedMode, sclTick: 1, stretchDetected: false },
      master: {
        state: 'START',
        sclOe: mstSclOe,
        sdaOe: mstSdaOe,
        shiftReg: regs.DR,
        bitIndex: -1,
        inData: false,
        activeBitLabel: 'START',
      },
      slave: idleSlave(false, 0, isS ? 'SEE S!' : 'LISTEN'),
      bus: makeBus(mstSclOe, mstSdaOe, 0, 0, 0, {
        isStartCondition: isS,
        slotLabel: isS ? 'S' : i === 0 ? 'IDLE' : 'START',
      }),
      activeWires,
      cDriverRange: C_LINES.start,
      hdlFocus: HDL_RANGES.fsmStart,
      headline: { vi: 'Điều kiện START (S): SDA 1→0 khi SCL=1', en: 'START (S): SDA falls 1→0 while SCL=1' },
      detail: {
        vi: 'Phần cứng chốt SR1.SB=1, SR2.MSL=1 (Master), SR2.BUSY=1 và tự xóa CR1.START.',
        en: 'Hardware asserts SR1.SB=1, SR2.MSL=1 (Master), SR2.BUSY=1 and clears CR1.START.',
      },
    });
    sclBitCursor++;
  }

  // 5. CPU writes (addr7 << 1 | R/W) to DR (2 ticks)
  startPhase('addr_wr', { vi: 'Ghi Addr', en: 'Wr Addr' }, 'DR←ADR', '#0284c7');
  pushEvent(
    'ev_addr_dr',
    'cpu',
    { vi: `DR←${toHex8(addrByte)}`, en: `DR←${toHex8(addrByte)}` },
    {
      vi: `CPU ghi địa chỉ ${toHex7(slaveAddr)} + ${isRead ? 'R(1)' : 'W(0)'} = ${toHex8(addrByte)} vào DR (xóa SB).`,
      en: `CPU writes ${toHex7(slaveAddr)} + ${isRead ? 'R(1)' : 'W(0)'} = ${toHex8(addrByte)} to DR (clears SB).`,
    },
    'DR',
    toHex8(addrByte),
  );
  for (let i = 0; i < 2; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) {
      regs = {
        ...regs,
        DR: addrByte,
        SR1: regs.SR1 & ~I2C_SR1_SB,
      };
    }
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'DR',
      registerAccess: 'cpu_write',
      apb: { active: true, psel: 1, penable: i as 0 | 1, pwrite: 1, paddr: 0x10, pwdata: addrByte, prdata: 0 },
      sclGen: { enabled: true, ccr: ccrInfo.divider, speedMode: config.speedMode, sclTick: 0, stretchDetected: false },
      master: { state: 'ADDR', sclOe: 1, sdaOe: 1, shiftReg: addrByte, bitIndex: 7, inData: false, activeBitLabel: 'LOAD' },
      slave: idleSlave(false, 0, 'WAIT A6'),
      bus: makeBus(1, 1, 0, 0, 0, { slotLabel: 'LOAD' }),
      activeWires: ['apb_bus', 'regs_to_fsm', 'scl_line', 'sda_line'],
      cDriverRange: C_LINES.sendAddr,
      hdlFocus: HDL_RANGES.regsApbWr,
      headline: {
        vi: `CPU ghi DR = ${toHex8(addrByte)} (${toHex7(slaveAddr)} + ${isRead ? 'R=1' : 'W=0'})`,
        en: `CPU writes DR = ${toHex8(addrByte)} (${toHex7(slaveAddr)} + ${isRead ? 'R=1' : 'W=0'})`,
      },
      detail: {
        vi: 'Chuỗi đọc SR1 → ghi DR (EV5) tự xóa cờ SR1.SB=0 và nạp thanh ghi dịch để phát MSB-first.',
        en: 'Reading SR1 then writing DR (EV5) clears SR1.SB=0 and loads the shift register MSB-first.',
      },
    });
  }

  // 6. 7-bit Address (MSB-first A6..A0) + R/W bit (8 slots × 4 ticks)
  let slaveAddrAccum = 0;
  let arloTriggered = false;

  for (let bitIdx = 7; bitIdx >= 0; bitIdx--) {
    const bitVal = ((addrByte >> bitIdx) & 1) as 0 | 1;
    const isRw = bitIdx === 0;
    const label = isRw ? `R/W=${bitVal}` : `A${bitIdx - 1}=${bitVal}`;
    const shortLabel = isRw ? (isRead ? 'R' : 'W') : `A${bitIdx - 1}`;
    startPhase(
      isRw ? 'rw' : `a${bitIdx - 1}`,
      { vi: isRw ? `Bit R/W=${bitVal}` : `Addr A${bitIdx - 1}=${bitVal}`, en: isRw ? `R/W=${bitVal}` : `Addr A${bitIdx - 1}=${bitVal}` },
      shortLabel,
      isRw ? '#9333ea' : '#f97316',
    );

    const arloThisBit = config.scenario === 'arlo' && bitIdx === arloBitIdx;
    if (arloThisBit) {
      pushEvent(
        'ev_arlo',
        'error',
        { vi: 'ARLO!', en: 'ARLO!' },
        {
          vi: `Master khác kéo SDA=0 khi ta nhả SDA=1 tại bit ${shortLabel} → SR1.ARLO=1, SR2.MSL=0!`,
          en: `Another master pulls SDA=0 while we release SDA=1 on ${shortLabel} → SR1.ARLO=1, SR2.MSL=0!`,
        },
        'SR1',
        'ARLO=1, MSL=0',
      );
    }

    for (let t = 0; t < TICKS_PER_SCL; t++) {
      const prev = cloneRegs(regs);
      const mstSclOe: 0 | 1 = t < 2 ? 1 : 0;
      const mstSdaOe: 0 | 1 = bitVal === 0 ? 1 : 0;
      const otherSdaOe: 0 | 1 = arloThisBit ? 1 : 0;
      const isSample = t === 2;

      if (isSample && !arloThisBit) {
        slaveAddrAccum = ((slaveAddrAccum << 1) | bitVal) & 0xff;
      }

      let isArloHit = false;
      if (arloThisBit && isSample) {
        isArloHit = true;
        arloTriggered = true;
        regs = {
          ...regs,
          SR1: regs.SR1 | I2C_SR1_ARLO,
          SR2: regs.SR2 & ~I2C_SR2_MSL,
        };
      }

      const activeWires: I2cWireId[] = ['scl_tick', 'scl_line', 'sda_line'];
      if (isArloHit) activeWires.push('fsm_to_regs');
      if (calcIrq(regs.SR1, regs.CR2)) activeWires.push('irq_line');

      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: isArloHit ? 'SR1' : 'DR',
        registerAccess: isArloHit ? 'hw_err' : 'none',
        apb: IDLE_APB,
        sclGen: { enabled: true, ccr: ccrInfo.divider, speedMode: config.speedMode, sclTick: t === 0 || t === 2 ? 1 : 0, stretchDetected: false },
        master: {
          state: isArloHit ? 'ARLO' : 'ADDR',
          sclOe: mstSclOe,
          sdaOe: mstSdaOe,
          shiftReg: addrByte,
          bitIndex: bitIdx,
          inData: false,
          activeBitLabel: isArloHit ? 'ARLO!' : label,
        },
        slave: idleSlave(false, slaveAddrAccum, `SH ${toHex8(slaveAddrAccum)}`),
        bus: makeBus(mstSclOe, mstSdaOe, 0, 0, otherSdaOe, {
          isSampleTick: isSample,
          isArloHit,
          slotLabel: isArloHit ? 'ARLO!' : shortLabel,
        }),
        activeWires,
        cDriverRange: isArloHit ? C_LINES.arlo : C_LINES.sendAddr,
        hdlFocus: isArloHit ? HDL_RANGES.fsmArlo : HDL_RANGES.fsmAddr,
        headline: isArloHit
          ? { vi: `Mất phân xử (ARLO) tại bit ${shortLabel}!`, en: `Arbitration Lost (ARLO) on ${shortLabel}!` }
          : {
              vi: `Phát ${label} (MSB-first, open-drain)`,
              en: `Shifting ${label} (MSB-first, open-drain)`,
            },
        detail: isArloHit
          ? {
              vi: 'Ta nhả SDA=1 (High-Z) nhưng bus thực tế là 0 do Master khác kéo → SR1.ARLO=1, SR2.MSL=0, ngắt IRQ=1.',
              en: 'We released SDA=1 (High-Z) yet sensed LOW driven by another master → SR1.ARLO=1, SR2.MSL=0, IRQ=1.',
            }
          : arloThisBit
            ? {
                vi: 'Xung đột đa chủ: Master thứ 2 đang kéo SDA=0 trong khi ta nhả High-Z (1). Chờ cạnh lên SCL để phát hiện.',
                en: 'Multi-master contention: another master pulls SDA=0 while we release High-Z (1). Detected on SCL rise.',
              }
            : {
                vi:
                  bitVal === 0
                    ? 'Master bật pull-down (sda_oe=1) kéo SDA xuống 0 khi SCL=0; giữ ổn định lúc SCL=1.'
                    : 'Master thả High-Z (sda_oe=0) để pull-up kéo SDA lên 1 khi SCL=0; giữ ổn định lúc SCL=1.',
                en:
                  bitVal === 0
                    ? 'Master enables pull-down (sda_oe=1) driving SDA LOW while SCL=0; stable on SCL=1.'
                    : 'Master releases High-Z (sda_oe=0) so pull-up raises SDA HIGH; sampled on SCL=1.',
              },
      });
      sclBitCursor++;
    }

    if (arloTriggered) break;
  }

  // Handle ARLO backoff & exit early
  if (arloTriggered) {
    startPhase('arlo_backoff', { vi: 'Backoff (ARLO)', en: 'ARLO Backoff' }, 'ARLO', '#e11d48');
    for (let i = 0; i < 6; i++) {
      const prev = cloneRegs(regs);
      const otherActive: 0 | 1 = i < 3 ? 1 : 0;
      const activeWires: I2cWireId[] = ['scl_line', 'sda_line', 'irq_line'];
      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: 'SR1',
        registerAccess: 'none',
        apb: IDLE_APB,
        sclGen: { enabled: true, ccr: ccrInfo.divider, speedMode: config.speedMode, sclTick: 0, stretchDetected: false },
        master: idleMaster('ARLO', 'BACKOFF'),
        slave: idleSlave(false, slaveAddrAccum, 'OTHER MST'),
        bus: makeBus(0, 0, 0, 0, otherActive, {
          isArloHit: i === 0,
          slotLabel: i < 3 ? 'MST2' : 'IDLE',
        }),
        activeWires,
        cDriverRange: C_LINES.arlo,
        hdlFocus: HDL_RANGES.fsmArlo,
        headline: { vi: 'Master nhả bus SCL/SDA (ARLO=1, MSL=0)', en: 'Master releases SCL/SDA (ARLO=1, MSL=0)' },
        detail: {
          vi: 'Master tự rút về chế độ Slave (MSL=0) và ngưng phát clock để tránh hỏng dữ liệu của Master thắng.',
          en: 'Master switches to Slave mode (MSL=0) and releases both lines so the winning master continues cleanly.',
        },
      });
      sclBitCursor++;
    }

    closePhase();
    return { config, addrByte, ccrInfo, snapshots, phases, events };
  }

  // 7. Address ACK/NACK Slot (9th clock, 4 ticks)
  const isAddrNack = config.scenario === 'nack';
  startPhase('addr_ack', { vi: isAddrNack ? 'NACK!' : 'Addr ACK', en: isAddrNack ? 'NACK!' : 'Addr ACK' }, isAddrNack ? 'NACK' : 'ACK', isAddrNack ? '#e11d48' : '#059669');
  pushEvent(
    'ev_addr_ack',
    isAddrNack ? 'error' : 'rx',
    { vi: isAddrNack ? 'NACK (AF=1)' : 'ADDR=1', en: isAddrNack ? 'NACK (AF=1)' : 'ADDR=1' },
    isAddrNack
      ? {
          vi: `Slave ${toHex7(slaveAddr)} không kéo SDA=0 ở xung thứ 9 → SR1.AF=1, irq_o=1.`,
          en: `Slave ${toHex7(slaveAddr)} left SDA=1 on 9th clock → SR1.AF=1, irq_o=1.`,
        }
      : {
          vi: `Slave ${toHex7(slaveAddr)} kéo ACK (SDA=0) → SR1.ADDR=1, SR2.TRA=${isRead ? 0 : 1}.`,
          en: `Slave ${toHex7(slaveAddr)} pulls ACK (SDA=0) → SR1.ADDR=1, SR2.TRA=${isRead ? 0 : 1}.`,
        },
    'SR1',
    isAddrNack ? 'AF=1' : `ADDR=1, TRA=${isRead ? 0 : 1}`,
  );
  for (let t = 0; t < TICKS_PER_SCL; t++) {
    const prev = cloneRegs(regs);
    const mstSclOe: 0 | 1 = t < 2 ? 1 : 0;
    const slvSdaOe: 0 | 1 = isAddrNack ? 0 : 1;
    const isSample = t === 2;
    if (isSample) {
      if (isAddrNack) {
        regs = { ...regs, SR1: regs.SR1 | I2C_SR1_AF };
      } else {
        regs = {
          ...regs,
          SR1: regs.SR1 | I2C_SR1_ADDR | (isRead ? 0 : I2C_SR1_TXE),
          SR2: isRead ? regs.SR2 & ~I2C_SR2_TRA : regs.SR2 | I2C_SR2_TRA,
        };
      }
    }
    const activeWires: I2cWireId[] = ['scl_tick', 'scl_line', 'sda_line', 'fsm_to_regs'];
    if (calcIrq(regs.SR1, regs.CR2)) activeWires.push('irq_line');
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: isSample ? 'SR1' : 'DR',
      registerAccess: isSample ? (isAddrNack ? 'hw_err' : 'hw_evt') : 'none',
      apb: IDLE_APB,
      sclGen: { enabled: true, ccr: ccrInfo.divider, speedMode: config.speedMode, sclTick: t === 0 || t === 2 ? 1 : 0, stretchDetected: false },
      master: {
        state: 'ACK',
        sclOe: mstSclOe,
        sdaOe: 0, // Master releases SDA to listen for ACK/NACK
        shiftReg: addrByte,
        bitIndex: -1,
        inData: false,
        activeBitLabel: isAddrNack ? 'NACK' : 'ACK',
      },
      slave: {
        addr7: slaveAddr,
        matched: !isAddrNack,
        sclOe: 0,
        sdaOe: slvSdaOe,
        shiftReg: slaveAddrAccum,
        label: isAddrNack ? 'NO MATCH' : 'PULL ACK',
      },
      bus: makeBus(mstSclOe, 0, 0, slvSdaOe, 0, {
        isAckSlot: true,
        isNackSample: isAddrNack && isSample,
        isSampleTick: isSample,
        slotLabel: isAddrNack ? 'NACK' : 'ACK',
      }),
      activeWires,
      cDriverRange: isAddrNack ? C_LINES.nack : C_LINES.addrClear,
      hdlFocus: isSample ? HDL_RANGES.fsmAck : HDL_RANGES.slaveAck,
      headline: isAddrNack
        ? { vi: 'Slave không phản hồi: NACK (SR1.AF=1)', en: 'No ACK from Slave: NACK (SR1.AF=1)' }
        : { vi: `Slave ${toHex7(slaveAddr)} ACK → SR1.ADDR=1`, en: `Slave ${toHex7(slaveAddr)} ACK → SR1.ADDR=1` },
      detail: isAddrNack
        ? {
            vi: 'Master thả SDA=1, Slave cũng không kéo 0 → SR1.AF=1, ngắt lỗi IRQ=1. Master chuẩn bị gửi STOP.',
            en: 'Master released SDA and Slave left it HIGH → SR1.AF=1, error IRQ=1. Master will issue STOP.',
          }
        : {
            vi: `Slave khớp địa chỉ và kéo SDA=0 ở xung thứ 9. SR2.TRA=${isRead ? '0 (Read)' : '1 (Write)'}.`,
            en: `Slave matched and pulled SDA LOW on clock 9. SR2.TRA=${isRead ? '0 (Read)' : '1 (Write)'}.`,
          },
    });
    sclBitCursor++;
  }

  // If NACK: Master sends STOP to release bus and finishes
  const emitStopAndDone = (reasonNack: boolean) => {
    startPhase('stop', { vi: 'STOP (P)', en: 'STOP (P)' }, 'P', '#ea580c');
    pushEvent(
      'ev_stop',
      'tx',
      { vi: 'STOP (P)', en: 'STOP (P)' },
      {
        vi: 'SDA tăng 0→1 trong khi SCL=1 → giải phóng bus, SR2.BUSY=0, SR2.MSL=0.',
        en: 'SDA rises 0→1 while SCL=1 → bus released, SR2.BUSY=0, SR2.MSL=0.',
      },
      'SR2',
      'BUSY=0, MSL=0',
    );
    for (let i = 0; i < 4; i++) {
      const prev = cloneRegs(regs);
      const mstSclOe: 0 | 1 = i === 0 ? 1 : 0;
      const mstSdaOe: 0 | 1 = i < 2 ? 1 : 0;
      if (i === 0) {
        regs = { ...regs, CR1: regs.CR1 | I2C_CR1_STOP };
      } else if (i === 2) {
        regs = {
          ...regs,
          CR1: regs.CR1 & ~I2C_CR1_STOP,
          SR1: regs.SR1 & ~(I2C_SR1_BTF | I2C_SR1_TXE),
          SR2: regs.SR2 & ~(I2C_SR2_BUSY | I2C_SR2_MSL | I2C_SR2_TRA),
        };
      }
      const isP = i === 2;
      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: i >= 2 ? 'SR2' : 'CR1',
        registerAccess: i === 0 ? 'cpu_write' : i === 2 ? 'hw_evt' : 'none',
        apb: i === 0 ? { active: true, psel: 1, penable: 1, pwrite: 1, paddr: 0x00, pwdata: regs.CR1, prdata: 0 } : IDLE_APB,
        sclGen: { enabled: true, ccr: ccrInfo.divider, speedMode: config.speedMode, sclTick: 1, stretchDetected: false },
        master: {
          state: 'STOP',
          sclOe: mstSclOe,
          sdaOe: mstSdaOe,
          shiftReg: regs.DR,
          bitIndex: -1,
          inData: false,
          activeBitLabel: 'STOP',
        },
        slave: idleSlave(!reasonNack, regs.DR, isP ? 'SEE P!' : 'DONE'),
        bus: makeBus(mstSclOe, mstSdaOe, 0, 0, 0, {
          isStopCondition: isP,
          slotLabel: isP ? 'P' : i < 2 ? 'STOP' : 'IDLE',
        }),
        activeWires:
          i === 0
            ? ['apb_bus', 'regs_to_fsm', 'scl_line', 'sda_line']
            : ['scl_line', 'sda_line', 'fsm_to_regs', ...(calcIrq(regs.SR1, regs.CR2) ? (['irq_line'] as I2cWireId[]) : [])],
        cDriverRange: reasonNack ? C_LINES.nack : C_LINES.stop,
        hdlFocus: HDL_RANGES.fsmStop,
        headline: { vi: 'Điều kiện STOP (P): SDA 0→1 khi SCL=1', en: 'STOP (P): SDA rises 0→1 while SCL=1' },
        detail: reasonNack
          ? {
              vi: 'Sau lỗi NACK (SR1.AF=1), Master vẫn phát STOP để trả lại bus rảnh cho các node khác.',
              en: 'After NACK (SR1.AF=1), Master issues STOP to free the bus (AF remains set until cleared by SW).',
            }
          : {
              vi: 'Chuyển tiếp 0→1 trên SDA lúc SCL=1 kết thúc khung giao dịch: SR2.BUSY=0, SR2.MSL=0.',
              en: 'Rising SDA while SCL=1 ends the transaction: SR2.BUSY=0, SR2.MSL=0.',
            },
      });
      sclBitCursor++;
    }

    startPhase('done', { vi: 'Hoàn tất', en: 'Done' }, 'DONE', reasonNack ? '#e11d48' : '#10b981');
    for (let i = 0; i < 4; i++) {
      const prev = cloneRegs(regs);
      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: reasonNack ? 'SR1' : 'SR2',
        registerAccess: 'none',
        apb: IDLE_APB,
        sclGen: { enabled: true, ccr: ccrInfo.divider, speedMode: config.speedMode, sclTick: 0, stretchDetected: false },
        master: idleMaster('IDLE', reasonNack ? 'AF=1' : 'IDLE'),
        slave: idleSlave(!reasonNack, regs.DR, 'IDLE'),
        bus: makeBus(0, 0, 0, 0, 0, { slotLabel: 'IDLE' }),
        activeWires: calcIrq(regs.SR1, regs.CR2) ? ['irq_line'] : [],
        cDriverRange: reasonNack ? C_LINES.nack : C_LINES.stop,
        hdlFocus: HDL_RANGES.topBus,
        headline: reasonNack
          ? { vi: 'Kết thúc với lỗi NACK (SR1.AF = 1)', en: 'Aborted on NACK (SR1.AF = 1)' }
          : {
              vi: config.scenario === 'stretch' ? 'Hoàn tất (đã xử lý Clock Stretch)' : 'Giao dịch I2C hoàn tất!',
              en: config.scenario === 'stretch' ? 'Complete (Clock Stretch handled)' : 'I2C transfer complete!',
            },
        detail: reasonNack
          ? {
              vi: 'Bus đã về trạng thái rảnh (SCL=1, SDA=1). CPU cần xóa cờ AF bằng ghi 0 vào SR1[10].',
              en: 'Bus is idle again (SCL=1, SDA=1). Software must clear SR1.AF by writing 0 to bit 10.',
            }
          : {
              vi: `Bus rảnh (SCL=1, SDA=1), SR2.BUSY=0. Byte ${toHex8(dataByte)} đã truyền ${isRead ? 'từ Slave về Master' : 'từ Master tới Slave'}.`,
              en: `Bus idle (SCL=1, SDA=1), SR2.BUSY=0. Byte ${toHex8(dataByte)} transferred ${isRead ? 'Slave → Master' : 'Master → Slave'}.`,
            },
      });
    }
  };

  if (isAddrNack) {
    emitStopAndDone(true);
    closePhase();
    return { config, addrByte, ccrInfo, snapshots, phases, events };
  }

  // 8. Optional Clock Stretching Plateau (10 ticks)
  if (config.scenario === 'stretch') {
    startPhase('stretch', { vi: 'SCL Stretch', en: 'SCL Stretch' }, 'STR', '#7c3aed');
    pushEvent(
      'ev_stretch',
      'rx',
      { vi: 'STRETCH', en: 'STRETCH' },
      {
        vi: 'Slave giữ SCL=0 trong 10 nhịp để xử lý nội bộ; i2c_scl_gen đóng băng bộ đếm chờ SCL lên lại.',
        en: 'Slave holds SCL=0 for 10 ticks while busy; i2c_scl_gen freezes until SCL is released.',
      },
      'SR2',
      'SCL held LOW',
    );
    for (let i = 0; i < 10; i++) {
      const prev = cloneRegs(regs);
      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: 'SR2',
        registerAccess: 'none',
        apb: IDLE_APB,
        sclGen: { enabled: true, ccr: ccrInfo.divider, speedMode: config.speedMode, sclTick: 0, stretchDetected: true },
        master: {
          state: 'STRETCH',
          sclOe: 0, // Master released SCL!
          sdaOe: 0,
          shiftReg: addrByte,
          bitIndex: -1,
          inData: false,
          activeBitLabel: `WAIT ${i + 1}`,
        },
        slave: {
          addr7: slaveAddr,
          matched: true,
          sclOe: 1, // Slave forces SCL LOW!
          sdaOe: 0,
          shiftReg: dataByte,
          label: 'STRETCH SCL',
        },
        bus: makeBus(0, 0, 1, 0, 0, { isStretch: true, slotLabel: i === 4 ? 'STRETCH' : 'WAIT' }),
        activeWires: ['scl_line', 'stretch_fb'],
        cDriverRange: C_LINES.stretch,
        hdlFocus: i % 2 === 0 ? HDL_RANGES.sclStretch : HDL_RANGES.fsmStretch,
        headline: { vi: 'Clock Stretching: Slave đang giữ SCL=0', en: 'Clock Stretching: Slave holds SCL=0' },
        detail: {
          vi: 'Master đã nhả SCL (scl_oe=0) nhưng scl_bus vẫn = 0 vì Slave kéo LOW → i2c_scl_gen tạm dừng bộ đếm.',
          en: 'Master released SCL (scl_oe=0) yet scl_bus stays 0 because Slave pulls LOW → divider frozen.',
        },
      });
      sclBitCursor++;
    }
  }

  // 9. EV6: CPU clears ADDR (SR1->SR2 read); on Write loads data byte into DR
  startPhase('ev6_dr', { vi: isRead ? 'EV6 (Đọc SR)' : 'EV6 + DR', en: isRead ? 'EV6 (Clr)' : 'EV6 + DR' }, isRead ? 'EV6' : 'DR←DAT', '#0284c7');
  for (let i = 0; i < 3; i++) {
    const prev = cloneRegs(regs);
    const isWrData = !isRead && i === 2;
    if (i === 1) {
      regs = {
        ...regs,
        SR1: regs.SR1 & ~I2C_SR1_ADDR,
        CR1: isRead ? regs.CR1 & ~I2C_CR1_ACK : regs.CR1, // Single-byte read: prepare NACK
      };
    } else if (isWrData) {
      regs = {
        ...regs,
        DR: dataByte,
        SR1: regs.SR1 & ~I2C_SR1_TXE,
      };
    }
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: i === 2 && !isRead ? 'DR' : i === 1 ? 'SR2' : 'SR1',
      registerAccess: isWrData ? 'cpu_write' : 'cpu_read',
      apb: {
        active: true,
        psel: 1,
        penable: 1,
        pwrite: isWrData ? 1 : 0,
        paddr: isWrData ? 0x10 : i === 1 ? 0x18 : 0x14,
        pwdata: isWrData ? dataByte : 0,
        prdata: isWrData ? 0 : i === 1 ? regs.SR2 : regs.SR1,
      },
      sclGen: { enabled: true, ccr: ccrInfo.divider, speedMode: config.speedMode, sclTick: 0, stretchDetected: false },
      master: {
        state: 'DATA',
        sclOe: 1,
        sdaOe: 0,
        shiftReg: isRead ? 0 : regs.DR,
        bitIndex: 7,
        inData: true,
        activeBitLabel: isWrData ? 'LOAD' : 'EV6',
      },
      slave: idleSlave(true, isRead ? dataByte : 0, isRead ? 'PREP TX' : 'WAIT D7'),
      bus: makeBus(1, 0, 0, 0, 0, { slotLabel: 'EV6' }),
      activeWires: isWrData ? ['apb_bus', 'regs_to_fsm'] : ['apb_prdata'],
      cDriverRange: isWrData ? C_LINES.writeData : C_LINES.addrClear,
      hdlFocus: isWrData ? HDL_RANGES.regsApbWr : HDL_RANGES.regsClear,
      headline: isWrData
        ? { vi: `CPU ghi DR = ${toHex8(dataByte)} để bắt đầu phát`, en: `CPU writes DR = ${toHex8(dataByte)} to transmit` }
        : { vi: 'EV6: CPU đọc SR1 → SR2 để xóa cờ ADDR', en: 'EV6: CPU reads SR1 → SR2 to clear ADDR' },
      detail: isWrData
        ? {
            vi: 'Nạp byte dữ liệu vào thanh ghi dịch và xóa cờ TXE.',
            en: 'Loads data byte into the shift register and clears SR1.TXE.',
          }
        : {
            vi: isRead
              ? 'Xóa ADDR và hạ CR1.ACK=0 để chuẩn bị gửi NACK sau khi nhận 1 byte.'
              : 'Chuỗi đọc SR1 rồi SR2 giải phóng đồng hồ sang pha dữ liệu.',
            en: isRead
              ? 'Clears ADDR and clears CR1.ACK=0 to issue NACK after receiving this single byte.'
              : 'Reading SR1 then SR2 clears ADDR and proceeds to data phase.',
          },
    });
  }

  // 10. Data Byte Transfer (8 bits MSB-first D7..D0 × 4 ticks)
  let rxAccum = 0;
  for (let bitIdx = 7; bitIdx >= 0; bitIdx--) {
    const bitVal = ((dataByte >> bitIdx) & 1) as 0 | 1;
    const shortLabel = `D${bitIdx}`;
    const label = `${shortLabel}=${bitVal}`;
    startPhase(
      `d${bitIdx}`,
      { vi: `Data ${label}`, en: `Data ${label}` },
      shortLabel,
      isRead ? '#059669' : '#d97706',
    );

    for (let t = 0; t < TICKS_PER_SCL; t++) {
      const prev = cloneRegs(regs);
      const mstSclOe: 0 | 1 = t < 2 ? 1 : 0;
      const mstSdaOe: 0 | 1 = !isRead && bitVal === 0 ? 1 : 0;
      const slvSdaOe: 0 | 1 = isRead && bitVal === 0 ? 1 : 0;
      const isSample = t === 2;

      if (isSample) {
        rxAccum = ((rxAccum << 1) | bitVal) & 0xff;
      }

      const lastBitDone = bitIdx === 0 && t === 3;
      if (lastBitDone) {
        if (isRead) {
          regs = { ...regs, DR: rxAccum, SR1: regs.SR1 | I2C_SR1_RXNE };
        } else {
          regs = { ...regs, SR1: regs.SR1 | I2C_SR1_TXE };
        }
      }

      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: lastBitDone ? 'SR1' : 'DR',
        registerAccess: lastBitDone ? 'hw_evt' : 'none',
        apb: IDLE_APB,
        sclGen: { enabled: true, ccr: ccrInfo.divider, speedMode: config.speedMode, sclTick: t === 0 || t === 2 ? 1 : 0, stretchDetected: false },
        master: {
          state: 'DATA',
          sclOe: mstSclOe,
          sdaOe: mstSdaOe,
          shiftReg: isRead ? rxAccum : dataByte,
          bitIndex: bitIdx,
          inData: true,
          activeBitLabel: label,
        },
        slave: {
          addr7: slaveAddr,
          matched: true,
          sclOe: 0,
          sdaOe: slvSdaOe,
          shiftReg: isRead ? dataByte : rxAccum,
          label: isRead ? `DRV ${label}` : `SMP ${toHex8(rxAccum)}`,
        },
        bus: makeBus(mstSclOe, mstSdaOe, 0, slvSdaOe, 0, {
          isSampleTick: isSample,
          slotLabel: shortLabel,
        }),
        activeWires: [
          'scl_tick',
          'scl_line',
          'sda_line',
          ...(lastBitDone ? (['fsm_to_regs'] as I2cWireId[]) : []),
          ...(calcIrq(regs.SR1, regs.CR2) ? (['irq_line'] as I2cWireId[]) : []),
        ],
        cDriverRange: isRead ? C_LINES.readData : C_LINES.writeData,
        hdlFocus: isRead && t < 2 ? HDL_RANGES.slaveRead : HDL_RANGES.fsmData,
        headline: {
          vi: isRead ? `Slave phát ${label} → Master lấy mẫu` : `Master phát ${label} → Slave lấy mẫu`,
          en: isRead ? `Slave drives ${label} → Master samples` : `Master drives ${label} → Slave samples`,
        },
        detail: {
          vi: isRead
            ? `Slave ${toHex7(slaveAddr)} đẩy bit MSB-first lên SDA open-drain; Master chốt lúc SCL=1.`
            : 'Master đẩy bit MSB-first lên SDA open-drain; Slave chốt lúc SCL=1.',
          en: isRead
            ? `Slave ${toHex7(slaveAddr)} drives MSB-first onto open-drain SDA; Master samples on SCL=1.`
            : 'Master drives MSB-first onto open-drain SDA; Slave samples on SCL=1.',
        },
      });
      sclBitCursor++;
    }
  }

  // 11. Data ACK (on Write) or Master NACK before STOP (on single-byte Read)
  startPhase(
    'data_ack',
    { vi: isRead ? 'Master NACK' : 'Data ACK', en: isRead ? 'Master NACK' : 'Data ACK' },
    isRead ? 'M-NACK' : 'D-ACK',
    isRead ? '#b45309' : '#059669',
  );
  pushEvent(
    'ev_data_ack',
    isRead ? 'rx' : 'tx',
    { vi: isRead ? 'RXNE=1' : 'BTF=1', en: isRead ? 'RXNE=1' : 'BTF=1' },
    isRead
      ? {
          vi: `Nhận xong ${toHex8(rxAccum)}: SR1.RXNE=1, Master phát NACK (SDA=1) báo kết thúc đọc.`,
          en: `Received ${toHex8(rxAccum)}: SR1.RXNE=1, Master sends NACK (SDA=1) before STOP.`,
        }
      : {
          vi: `Slave ACK byte ${toHex8(dataByte)} → SR1.BTF=1 (Byte Transfer Finished).`,
          en: `Slave ACKs ${toHex8(dataByte)} → SR1.BTF=1 (Byte Transfer Finished).`,
        },
    'SR1',
    isRead ? 'RXNE=1' : 'BTF=1',
  );
  for (let t = 0; t < TICKS_PER_SCL; t++) {
    const prev = cloneRegs(regs);
    const mstSclOe: 0 | 1 = t < 2 ? 1 : 0;
    const slvSdaOe: 0 | 1 = isRead ? 0 : 1; // Slave ACKs write; Master leaves SDA=1 (NACK) on read
    const isSample = t === 2;
    if (!isRead && isSample) {
      regs = { ...regs, SR1: regs.SR1 | I2C_SR1_BTF };
    }
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'SR1',
      registerAccess: isSample ? 'hw_evt' : 'none',
      apb: IDLE_APB,
      sclGen: { enabled: true, ccr: ccrInfo.divider, speedMode: config.speedMode, sclTick: t === 0 || t === 2 ? 1 : 0, stretchDetected: false },
      master: {
        state: 'ACK',
        sclOe: mstSclOe,
        sdaOe: 0,
        shiftReg: isRead ? rxAccum : dataByte,
        bitIndex: -1,
        inData: true,
        activeBitLabel: isRead ? 'NACK' : 'ACK',
      },
      slave: {
        addr7: slaveAddr,
        matched: true,
        sclOe: 0,
        sdaOe: slvSdaOe,
        shiftReg: isRead ? dataByte : rxAccum,
        label: isRead ? 'END RD' : 'PULL ACK',
      },
      bus: makeBus(mstSclOe, 0, 0, slvSdaOe, 0, {
        isAckSlot: true,
        isSampleTick: isSample,
        slotLabel: isRead ? 'NACK' : 'ACK',
      }),
      activeWires: [
        'scl_tick',
        'scl_line',
        'sda_line',
        'fsm_to_regs',
        ...(calcIrq(regs.SR1, regs.CR2) ? (['irq_line'] as I2cWireId[]) : []),
      ],
      cDriverRange: isRead ? C_LINES.readData : C_LINES.writeData,
      hdlFocus: HDL_RANGES.fsmAck,
      headline: isRead
        ? { vi: 'Master gửi NACK trước STOP (đọc 1 byte)', en: 'Master sends NACK before STOP (single-byte read)' }
        : { vi: 'Slave ACK byte dữ liệu → SR1.BTF = 1', en: 'Slave ACKs data byte → SR1.BTF = 1' },
      detail: isRead
        ? {
            vi: 'Vì CR1.ACK=0, Master giữ SDA=1 ở nhịp thứ 9 để báo Slave nhả bus chuẩn bị STOP.',
            en: 'With CR1.ACK=0, Master leaves SDA HIGH on clock 9 telling Slave to release the bus for STOP.',
          }
        : {
            vi: 'Slave kéo SDA=0 xác nhận nhận đúng dữ liệu. Cờ BTF=1 báo có thể kết thúc bằng STOP.',
            en: 'Slave pulls SDA LOW acknowledging the byte. SR1.BTF=1 signals ready for STOP.',
          },
    });
    sclBitCursor++;
  }

  // 12. On Read: CPU reads DR to clear RXNE
  if (isRead) {
    startPhase('cpu_rd_dr', { vi: 'CPU đọc DR', en: 'CPU Rd DR' }, 'RD DR', '#0f766e');
    for (let i = 0; i < 3; i++) {
      const prev = cloneRegs(regs);
      if (i === 1) {
        regs = { ...regs, SR1: regs.SR1 & ~I2C_SR1_RXNE };
      }
      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: 'DR',
        registerAccess: 'cpu_read',
        apb: { active: true, psel: 1, penable: 1, pwrite: 0, paddr: 0x10, pwdata: 0, prdata: regs.DR },
        sclGen: { enabled: true, ccr: ccrInfo.divider, speedMode: config.speedMode, sclTick: 0, stretchDetected: false },
        master: { state: 'DATA', sclOe: 1, sdaOe: 0, shiftReg: regs.DR, bitIndex: -1, inData: true, activeBitLabel: 'RD DR' },
        slave: idleSlave(true, dataByte, 'DONE'),
        bus: makeBus(1, 0, 0, 0, 0, { slotLabel: 'RD' }),
        activeWires: ['apb_prdata'],
        cDriverRange: C_LINES.readData,
        hdlFocus: HDL_RANGES.regsClear,
        headline: { vi: `CPU đọc DR = ${toHex8(regs.DR)} (xóa RXNE)`, en: `CPU reads DR = ${toHex8(regs.DR)} (clears RXNE)` },
        detail: {
          vi: 'Đọc thanh ghi DR qua APB lấy byte từ Slave và tự xóa SR1.RXNE=0.',
          en: 'Reading DR over APB returns the Slave byte and automatically clears SR1.RXNE=0.',
        },
      });
    }
  }

  // 13. STOP (P) & Done
  emitStopAndDone(false);
  closePhase();

  return { config, addrByte, ccrInfo, snapshots, phases, events };
}
