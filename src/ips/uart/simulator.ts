import type { BiText } from '../../platform/i18n';
import type { PhaseSpan, SimEvent } from '../../platform/types';
import { C_DRIVER_CODE, findLineRange, UART_HDL_MODULES, type LineRange } from './hdl';
import type { UartHdlModuleId } from './ports';
import {
  computeBrr,
  formatAscii,
  toHex16,
  toHex32,
  toHex8,
  UART_CR1_M,
  UART_CR1_PCE,
  UART_CR1_PS,
  UART_CR1_RE,
  UART_CR1_RXNEIE,
  UART_CR1_TE,
  UART_CR1_UE,
  UART_CR2_STOP_2,
  UART_SR_FE,
  UART_SR_ORE,
  UART_SR_PE,
  UART_SR_RESET,
  UART_SR_RXNE,
  UART_SR_TC,
  UART_SR_TXE,
  type BrrResult,
  type UartRegisterId,
} from './registers';

export type UartParity = 'none' | 'even' | 'odd';
export type UartFault = 'none' | 'parity_noise' | 'baud_mismatch' | 'overrun';
export type UartBaud = 9600 | 19200 | 38400 | 57600 | 115200;
export type UartFsmState = 'ST_IDLE' | 'ST_START' | 'ST_DATA' | 'ST_PARITY' | 'ST_STOP';
export type RegisterAccessKind = 'none' | 'cpu_write' | 'cpu_read' | 'hw_tx' | 'hw_rx' | 'reset';

export type UartWireId =
  | 'apb_bus'
  | 'apb_prdata'
  | 'regs_to_baud'
  | 'baud_tick'
  | 'regs_to_tx_data'
  | 'regs_to_tx_start'
  | 'tx_to_regs_status'
  | 'tx_line'
  | 'rx_sync_to_rx'
  | 'rx_to_regs_data'
  | 'rx_to_regs_err'
  | 'irq_line';

export interface UartSimConfig {
  txByte: number;
  dataBits: 7 | 8;
  parity: UartParity;
  stopBits: 1 | 2;
  pclkHz: number;
  baudRate: UartBaud;
  fault: UartFault;
  rxneInterruptEnable: boolean;
}

export const DEFAULT_UART_CONFIG: UartSimConfig = {
  txByte: 0x41, // 'A'
  dataBits: 8,
  parity: 'none',
  stopBits: 1,
  pclkHz: 16_000_000,
  baudRate: 115200,
  fault: 'none',
  rxneInterruptEnable: true,
};

export interface UartRegValues {
  SR: number;
  DR: number; // Mirrors last accessed DR (TDR on write, RDR on read/display)
  TDR: number;
  RDR: number;
  BRR: number;
  CR1: number;
  CR2: number;
}

export interface UartSnapshot {
  tick: number;
  phaseId: string;
  phaseLabel: BiText;
  bitTime: number; // Frame bit index (float)
  regs: UartRegValues;
  prevRegs: UartRegValues;
  activeRegister: UartRegisterId;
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
  baudGen: {
    enabled: boolean;
    brr: number;
    tick16x: 0 | 1;
    subCycle: number;
  };
  tx: {
    state: UartFsmState;
    shiftReg: number;
    shiftBitsCount: number;
    bitIndex: number; // -1 when not in data
    osCnt: number;
    txPin: 0 | 1;
    busy: 0 | 1;
    txStart: 0 | 1;
    txDone: 0 | 1;
    parityBit: 0 | 1;
    activeBitLabel: string;
  };
  rx: {
    state: UartFsmState;
    syncFF1: 0 | 1;
    syncFF2: 0 | 1;
    fallEdge: 0 | 1;
    shiftReg: number;
    sampledCount: number;
    bitIndex: number;
    osCnt: number;
    isSampling: boolean;
    rxValid: 0 | 1;
    rxFe: 0 | 1;
    rxPe: 0 | 1;
  };
  line: {
    txLevel: 0 | 1;
    rxLevel: 0 | 1;
    bitLabel: string;
    noiseInjected: boolean;
    driftActive: boolean;
  };
  irq: 0 | 1;
  activeWires: UartWireId[];
  cDriverRange: LineRange;
  hdlFocus: {
    moduleId: UartHdlModuleId;
    range: LineRange;
  };
  headline: BiText;
  detail: BiText;
}

export interface UartSimulationResult {
  config: UartSimConfig;
  effectiveParity: UartParity;
  brrInfo: BrrResult;
  expectedParityBit: 0 | 1 | null;
  snapshots: UartSnapshot[];
  phases: PhaseSpan[];
  events: SimEvent[];
}

function calcParity(value: number, dataBits: 7 | 8, parity: UartParity): 0 | 1 {
  if (parity === 'none') return 0;
  let ones = 0;
  for (let i = 0; i < dataBits; i++) {
    ones += (value >> i) & 1;
  }
  const evenBit = ones % 2; // 1 makes total even
  return (parity === 'even' ? evenBit : evenBit ^ 1) as 0 | 1;
}

function buildCr1(config: UartSimConfig, effectiveParity: UartParity): number {
  let cr1 = UART_CR1_UE | UART_CR1_TE | UART_CR1_RE;
  if (config.dataBits === 7 || effectiveParity !== 'none') {
    if (effectiveParity !== 'none' && config.dataBits === 8) {
      cr1 |= UART_CR1_M;
    }
  }
  if (effectiveParity !== 'none') {
    cr1 |= UART_CR1_PCE;
    if (effectiveParity === 'odd') {
      cr1 |= UART_CR1_PS;
    }
  }
  if (config.rxneInterruptEnable) {
    cr1 |= UART_CR1_RXNEIE;
  }
  return cr1 >>> 0;
}

function cloneRegs(r: UartRegValues): UartRegValues {
  return { ...r };
}

// Precompute source anchor line ranges once from the actual code strings
const C_LINES = {
  reset: findLineRange(C_DRIVER_CODE, '1. Reset state'),
  brr: findLineRange(C_DRIVER_CODE, 'UART1->BRR = brr_value'),
  cr2: findLineRange(C_DRIVER_CODE, 'UART1->CR2 = cr2_value'),
  cr1: findLineRange(C_DRIVER_CODE, 'UART1->CR1 = cr1_value'),
  writeDr: findLineRange(C_DRIVER_CODE, 'while (!(UART1->SR & UART_SR_TXE))', 'UART1->DR = byte_to_send'),
  txShift: findLineRange(C_DRIVER_CODE, '6. Hardware shifts Start'),
  rxSample: findLineRange(C_DRIVER_CODE, '7. RX 2-FF sync'),
  rxLatch: findLineRange(C_DRIVER_CODE, '8. On Stop sample'),
  readDr: findLineRange(C_DRIVER_CODE, 'while (!(UART1->SR & UART_SR_RXNE))', 'uint8_t received'),
};

const HDL_RANGES: Record<string, { moduleId: UartHdlModuleId; range: LineRange }> = {
  regsReset: {
    moduleId: 'uart_regs',
    range: findLineRange(UART_HDL_MODULES.uart_regs.code, 'if (!presetn_i) begin', 'tx_start_o <= 1\'b0;'),
  },
  regsApbWr: {
    moduleId: 'uart_regs',
    range: findLineRange(UART_HDL_MODULES.uart_regs.code, 'if (apb_wr) begin', 'endcase'),
  },
  regsTxStart: {
    moduleId: 'uart_regs',
    range: findLineRange(UART_HDL_MODULES.uart_regs.code, 'TX Hardware Handshake', 'if (tx_done_i)'),
  },
  regsRxLatch: {
    moduleId: 'uart_regs',
    range: findLineRange(UART_HDL_MODULES.uart_regs.code, 'if (rx_valid_i) begin', 'pe_q   <='),
  },
  regsApbRd: {
    moduleId: 'uart_regs',
    range: findLineRange(UART_HDL_MODULES.uart_regs.code, 'CPU Reads DR', 'ADDR_DR:  prdata_o'),
  },
  baudGen: {
    moduleId: 'baud_gen',
    range: findLineRange(UART_HDL_MODULES.baud_gen.code, 'else if (div_cnt_q', 'Emit 16x sample tick'),
  },
  txIdleLoad: {
    moduleId: 'uart_tx',
    range: findLineRange(UART_HDL_MODULES.uart_tx.code, 'if (tx_start_i) begin', 'state_q      <= ST_START'),
  },
  txStart: {
    moduleId: 'uart_tx',
    range: findLineRange(UART_HDL_MODULES.uart_tx.code, 'ST_START: begin', 'ST_DATA: begin'),
  },
  txData: {
    moduleId: 'uart_tx',
    range: findLineRange(UART_HDL_MODULES.uart_tx.code, 'ST_DATA: begin', 'ST_PARITY: begin'),
  },
  txParity: {
    moduleId: 'uart_tx',
    range: findLineRange(UART_HDL_MODULES.uart_tx.code, 'ST_PARITY: begin', 'ST_STOP: begin'),
  },
  txStop: {
    moduleId: 'uart_tx',
    range: findLineRange(UART_HDL_MODULES.uart_tx.code, 'ST_STOP: begin', 'default: state_q'),
  },
  rxSync: {
    moduleId: 'uart_rx',
    range: findLineRange(UART_HDL_MODULES.uart_rx.code, 'rx_sync_q <= {rx_sync_q[0]', 'rx_prev_q <= rx_s'),
  },
  rxStart: {
    moduleId: 'uart_rx',
    range: findLineRange(UART_HDL_MODULES.uart_rx.code, 'ST_START: if (tick_16x_i)', 'ST_DATA: if (tick_16x_i)'),
  },
  rxData: {
    moduleId: 'uart_rx',
    range: findLineRange(UART_HDL_MODULES.uart_rx.code, 'ST_DATA: if (tick_16x_i)', 'ST_PARITY: if (tick_16x_i)'),
  },
  rxParity: {
    moduleId: 'uart_rx',
    range: findLineRange(UART_HDL_MODULES.uart_rx.code, 'ST_PARITY: if (tick_16x_i)', 'ST_STOP: if (tick_16x_i)'),
  },
  rxStop: {
    moduleId: 'uart_rx',
    range: findLineRange(UART_HDL_MODULES.uart_rx.code, 'ST_STOP: if (tick_16x_i)', 'default: state_q'),
  },
};

export function simulateUart(config: UartSimConfig): UartSimulationResult {
  const dataMask = config.dataBits === 7 ? 0x7f : 0xff;
  const txByte = config.txByte & dataMask;
  const effectiveParity: UartParity =
    config.fault === 'parity_noise' && config.parity === 'none' ? 'even' : config.parity;

  const brrInfo = computeBrr(config.pclkHz, config.baudRate);
  const cr1Target = buildCr1(config, effectiveParity);
  const cr2Target = config.stopBits === 2 ? UART_CR2_STOP_2 : 0;
  const expectedParityBit = effectiveParity === 'none' ? null : calcParity(txByte, config.dataBits, effectiveParity);
  const noiseFlipBitIndex = Math.min(3, config.dataBits - 1);

  const snapshots: UartSnapshot[] = [];
  const phases: PhaseSpan[] = [];
  const events: SimEvent[] = [];

  let regs: UartRegValues = {
    SR: UART_SR_RESET,
    DR: 0,
    TDR: 0,
    RDR: 0,
    BRR: 0,
    CR1: 0,
    CR2: 0,
  };

  let syncFF1: 0 | 1 = 1;
  let syncFF2: 0 | 1 = 1;
  let prevSync2: 0 | 1 = 1;
  let rxShiftReg = 0;
  let rxSampledCount = 0;
  let txShiftReg = 0;
  let frameTickCursor = 0;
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

  const calcIrq = (sr: number, cr1: number): 0 | 1 => {
    const rxneie = (cr1 & UART_CR1_RXNEIE) !== 0;
    const rxne = (sr & UART_SR_RXNE) !== 0;
    const ore = (sr & UART_SR_ORE) !== 0;
    return rxneie && (rxne || ore) ? 1 : 0;
  };

  const pushSnap = (
    opts: Omit<UartSnapshot, 'tick' | 'phaseId' | 'phaseLabel' | 'bitTime' | 'irq'>,
  ) => {
    const phase = currentPhase!;
    const tick = snapshots.length;
    const irq = calcIrq(opts.regs.SR, opts.regs.CR1);
    snapshots.push({
      ...opts,
      tick,
      phaseId: phase.id,
      phaseLabel: phase.label,
      bitTime: frameTickCursor / 16,
      irq,
    });
    prevSync2 = opts.rx.syncFF2;
  };

  const advanceSync = (rxLevel: 0 | 1): { ff1: 0 | 1; ff2: 0 | 1; fall: 0 | 1 } => {
    const nextFF2 = syncFF1;
    const nextFF1 = rxLevel;
    const fall: 0 | 1 = prevSync2 === 1 && nextFF2 === 0 ? 1 : 0;
    syncFF1 = nextFF1;
    syncFF2 = nextFF2;
    return { ff1: syncFF1, ff2: syncFF2, fall };
  };

  const baseIdleApb = {
    active: false,
    psel: 0 as const,
    penable: 0 as const,
    pwrite: 0 as const,
    paddr: 0,
    pwdata: 0,
    prdata: 0,
  };

  // 1. RESET phase (4 ticks)
  startPhase('reset', { vi: 'Reset', en: 'Reset' }, 'RST', '#64748b');
  pushEvent(
    'ev_reset',
    'cpu',
    { vi: 'RST', en: 'RST' },
    {
      vi: 'Sau reset: SR = 0x000000C0 (TXE=1, TC=1), chân tx_o ở mức rảnh HIGH.',
      en: 'After reset: SR = 0x000000C0 (TXE=1, TC=1), tx_o idles HIGH.',
    },
    'SR',
    '0x000000C0',
  );
  for (let i = 0; i < 4; i++) {
    const prev = cloneRegs(regs);
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'SR',
      registerAccess: 'reset',
      apb: baseIdleApb,
      baudGen: { enabled: false, brr: 0, tick16x: 0, subCycle: 0 },
      tx: {
        state: 'ST_IDLE',
        shiftReg: 0,
        shiftBitsCount: 0,
        bitIndex: -1,
        osCnt: 0,
        txPin: 1,
        busy: 0,
        txStart: 0,
        txDone: 0,
        parityBit: 0,
        activeBitLabel: 'IDLE',
      },
      rx: {
        state: 'ST_IDLE',
        syncFF1: 1,
        syncFF2: 1,
        fallEdge: 0,
        shiftReg: 0,
        sampledCount: 0,
        bitIndex: -1,
        osCnt: 0,
        isSampling: false,
        rxValid: 0,
        rxFe: 0,
        rxPe: 0,
      },
      line: { txLevel: 1, rxLevel: 1, bitLabel: 'IDLE', noiseInjected: false, driftActive: false },
      activeWires: [],
      cDriverRange: C_LINES.reset,
      hdlFocus: HDL_RANGES.regsReset,
      headline: { vi: 'Trạng thái sau Reset (SR = 0x000000C0)', en: 'Post-Reset State (SR = 0x000000C0)' },
      detail: {
        vi: 'Phần cứng đặt SR.TXE=1 (TDR trống) và SR.TC=1 (rảnh). Đường truyền TX/RX giữ mức logic 1.',
        en: 'Hardware initializes SR.TXE=1 (TDR empty) and SR.TC=1 (idle). TX/RX lines stay HIGH.',
      },
    });
  }

  // 2. INIT BRR (4 ticks)
  startPhase('init_brr', { vi: 'Ghi BRR', en: 'Write BRR' }, 'BRR', '#3b82f6');
  pushEvent(
    'ev_brr',
    'cpu',
    { vi: `BRR=${toHex16(brrInfo.brr)}`, en: `BRR=${toHex16(brrInfo.brr)}` },
    {
      vi: `CPU ghi UART1->BRR = ${toHex16(brrInfo.brr)} (Mantissa=${brrInfo.mantissa}, Fraction=${brrInfo.fraction}) cho ${config.baudRate} bps.`,
      en: `CPU writes UART1->BRR = ${toHex16(brrInfo.brr)} (Mantissa=${brrInfo.mantissa}, Fraction=${brrInfo.fraction}) for ${config.baudRate} bps.`,
    },
    'BRR',
    `0 → ${toHex16(brrInfo.brr)}`,
  );
  for (let i = 0; i < 4; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) {
      regs = { ...regs, BRR: brrInfo.brr };
    }
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'BRR',
      registerAccess: 'cpu_write',
      apb: {
        active: true,
        psel: 1,
        penable: i >= 1 ? 1 : 0,
        pwrite: 1,
        paddr: 0x08,
        pwdata: brrInfo.brr,
        prdata: 0,
      },
      baudGen: { enabled: false, brr: regs.BRR, tick16x: 0, subCycle: i },
      tx: {
        state: 'ST_IDLE',
        shiftReg: 0,
        shiftBitsCount: 0,
        bitIndex: -1,
        osCnt: 0,
        txPin: 1,
        busy: 0,
        txStart: 0,
        txDone: 0,
        parityBit: 0,
        activeBitLabel: 'IDLE',
      },
      rx: {
        state: 'ST_IDLE',
        syncFF1: 1,
        syncFF2: 1,
        fallEdge: 0,
        shiftReg: 0,
        sampledCount: 0,
        bitIndex: -1,
        osCnt: 0,
        isSampling: false,
        rxValid: 0,
        rxFe: 0,
        rxPe: 0,
      },
      line: { txLevel: 1, rxLevel: 1, bitLabel: 'IDLE', noiseInjected: false, driftActive: false },
      activeWires: i >= 1 ? ['apb_bus', 'regs_to_baud'] : ['apb_bus'],
      cDriverRange: C_LINES.brr,
      hdlFocus: i >= 2 ? HDL_RANGES.baudGen : HDL_RANGES.regsApbWr,
      headline: {
        vi: `CPU ghi UART1->BRR = ${toHex16(brrInfo.brr)} (0x08)`,
        en: `CPU writes UART1->BRR = ${toHex16(brrInfo.brr)} (0x08)`,
      },
      detail: {
        vi: `Bus APB ghi offset 0x08: Mantissa=${brrInfo.mantissa}, Fraction=${brrInfo.fraction} → baud thực tế ${Math.round(brrInfo.actualBaud)} bps (sai số ${brrInfo.errorPct.toFixed(2)}%).`,
        en: `APB write to 0x08: Mantissa=${brrInfo.mantissa}, Fraction=${brrInfo.fraction} → actual ${Math.round(brrInfo.actualBaud)} bps (${brrInfo.errorPct.toFixed(2)}% error).`,
      },
    });
  }

  // 3. INIT CR2 (4 ticks)
  startPhase('init_cr2', { vi: 'Ghi CR2', en: 'Write CR2' }, 'CR2', '#6366f1');
  for (let i = 0; i < 4; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) {
      regs = { ...regs, CR2: cr2Target };
    }
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'CR2',
      registerAccess: 'cpu_write',
      apb: {
        active: true,
        psel: 1,
        penable: i >= 1 ? 1 : 0,
        pwrite: 1,
        paddr: 0x10,
        pwdata: cr2Target,
        prdata: 0,
      },
      baudGen: { enabled: false, brr: regs.BRR, tick16x: 0, subCycle: 0 },
      tx: {
        state: 'ST_IDLE',
        shiftReg: 0,
        shiftBitsCount: 0,
        bitIndex: -1,
        osCnt: 0,
        txPin: 1,
        busy: 0,
        txStart: 0,
        txDone: 0,
        parityBit: 0,
        activeBitLabel: 'IDLE',
      },
      rx: {
        state: 'ST_IDLE',
        syncFF1: 1,
        syncFF2: 1,
        fallEdge: 0,
        shiftReg: 0,
        sampledCount: 0,
        bitIndex: -1,
        osCnt: 0,
        isSampling: false,
        rxValid: 0,
        rxFe: 0,
        rxPe: 0,
      },
      line: { txLevel: 1, rxLevel: 1, bitLabel: 'IDLE', noiseInjected: false, driftActive: false },
      activeWires: ['apb_bus'],
      cDriverRange: C_LINES.cr2,
      hdlFocus: HDL_RANGES.regsApbWr,
      headline: {
        vi: `CPU ghi UART1->CR2 = ${toHex32(cr2Target)} (0x10)`,
        en: `CPU writes UART1->CR2 = ${toHex32(cr2Target)} (0x10)`,
      },
      detail: {
        vi: `Cấu hình trường STOP[13:12] = ${config.stopBits === 2 ? "2'b10 (2 Stop bits)" : "2'b00 (1 Stop bit)"}.`,
        en: `Sets STOP[13:12] = ${config.stopBits === 2 ? "2'b10 (2 Stop bits)" : "2'b00 (1 Stop bit)"}.`,
      },
    });
  }

  // 4. INIT CR1 (4 ticks)
  startPhase('init_cr1', { vi: 'Ghi CR1', en: 'Write CR1' }, 'CR1', '#8b5cf6');
  pushEvent(
    'ev_cr1',
    'cpu',
    { vi: `CR1=${toHex16(cr1Target)}`, en: `CR1=${toHex16(cr1Target)}` },
    {
      vi: `Bật UE=1, TE=1, RE=1${effectiveParity !== 'none' ? `, PCE=1 (${effectiveParity})` : ''}${config.rxneInterruptEnable ? ', RXNEIE=1' : ''}.`,
      en: `Enables UE=1, TE=1, RE=1${effectiveParity !== 'none' ? `, PCE=1 (${effectiveParity})` : ''}${config.rxneInterruptEnable ? ', RXNEIE=1' : ''}.`,
    },
    'CR1',
    `0 → ${toHex16(cr1Target)}`,
  );
  for (let i = 0; i < 4; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) {
      regs = { ...regs, CR1: cr1Target };
    }
    const enabled = (regs.CR1 & UART_CR1_UE) !== 0;
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'CR1',
      registerAccess: 'cpu_write',
      apb: {
        active: true,
        psel: 1,
        penable: i >= 1 ? 1 : 0,
        pwrite: 1,
        paddr: 0x0c,
        pwdata: cr1Target,
        prdata: 0,
      },
      baudGen: { enabled, brr: regs.BRR, tick16x: enabled && i === 3 ? 1 : 0, subCycle: i },
      tx: {
        state: 'ST_IDLE',
        shiftReg: 0,
        shiftBitsCount: 0,
        bitIndex: -1,
        osCnt: 0,
        txPin: 1,
        busy: 0,
        txStart: 0,
        txDone: 0,
        parityBit: 0,
        activeBitLabel: 'IDLE',
      },
      rx: {
        state: 'ST_IDLE',
        syncFF1: 1,
        syncFF2: 1,
        fallEdge: 0,
        shiftReg: 0,
        sampledCount: 0,
        bitIndex: -1,
        osCnt: 0,
        isSampling: false,
        rxValid: 0,
        rxFe: 0,
        rxPe: 0,
      },
      line: { txLevel: 1, rxLevel: 1, bitLabel: 'IDLE', noiseInjected: false, driftActive: false },
      activeWires: enabled ? ['apb_bus', 'regs_to_baud', 'baud_tick'] : ['apb_bus'],
      cDriverRange: C_LINES.cr1,
      hdlFocus: HDL_RANGES.regsApbWr,
      headline: {
        vi: `CPU bật ngoại vi: UART1->CR1 = ${toHex32(cr1Target)}`,
        en: `CPU enables UART: UART1->CR1 = ${toHex32(cr1Target)}`,
      },
      detail: {
        vi: 'Các bit UE, TE, RE đã lên 1 — baud_gen bắt đầu tạo xung lấy mẫu 16× cho uart_tx và uart_rx.',
        en: 'UE, TE, and RE are asserted — baud_gen begins emitting 16× ticks for uart_tx and uart_rx.',
      },
    });
  }

  // 5. CPU WRITE DR (4 ticks)
  startPhase('cpu_wr_dr', { vi: 'CPU→DR', en: 'CPU→DR' }, 'WR DR', '#0ea5e9');
  pushEvent(
    'ev_wr_dr',
    'cpu',
    { vi: `DR←${toHex8(txByte)}`, en: `DR←${toHex8(txByte)}` },
    {
      vi: `CPU ghi ${toHex8(txByte)} (${formatAscii(txByte)}) vào DR (TDR) → SR.TXE: 1→0, SR.TC: 1→0.`,
      en: `CPU writes ${toHex8(txByte)} (${formatAscii(txByte)}) to DR (TDR) → SR.TXE: 1→0, SR.TC: 1→0.`,
    },
    'DR',
    `TDR=${toHex8(txByte)}`,
  );
  for (let i = 0; i < 4; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) {
      regs = {
        ...regs,
        TDR: txByte,
        DR: txByte,
        SR: regs.SR & ~(UART_SR_TXE | UART_SR_TC),
      };
    }
    const wrActive = i >= 1;
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: wrActive ? 'DR' : 'SR',
      registerAccess: 'cpu_write',
      apb: {
        active: true,
        psel: 1,
        penable: wrActive ? 1 : 0,
        pwrite: 1,
        paddr: wrActive ? 0x04 : 0x00,
        pwdata: wrActive ? txByte : 0,
        prdata: wrActive ? 0 : regs.SR,
      },
      baudGen: { enabled: true, brr: regs.BRR, tick16x: i === 3 ? 1 : 0, subCycle: i },
      tx: {
        state: 'ST_IDLE',
        shiftReg: txShiftReg,
        shiftBitsCount: 0,
        bitIndex: -1,
        osCnt: 0,
        txPin: 1,
        busy: 0,
        txStart: i >= 2 ? 1 : 0,
        txDone: 0,
        parityBit: expectedParityBit ?? 0,
        activeBitLabel: 'LOAD',
      },
      rx: {
        state: 'ST_IDLE',
        syncFF1: 1,
        syncFF2: 1,
        fallEdge: 0,
        shiftReg: 0,
        sampledCount: 0,
        bitIndex: -1,
        osCnt: 0,
        isSampling: false,
        rxValid: 0,
        rxFe: 0,
        rxPe: 0,
      },
      line: { txLevel: 1, rxLevel: 1, bitLabel: 'IDLE', noiseInjected: false, driftActive: false },
      activeWires:
        i >= 2 ? ['apb_bus', 'regs_to_tx_data', 'regs_to_tx_start'] : ['apb_bus'],
      cDriverRange: C_LINES.writeDr,
      hdlFocus: HDL_RANGES.regsApbWr,
      headline: {
        vi: `CPU ghi DR = ${toHex8(txByte)} (${formatAscii(txByte)}) → Nạp vào TDR`,
        en: `CPU writes DR = ${toHex8(txByte)} (${formatAscii(txByte)}) → Loaded into TDR`,
      },
      detail: {
        vi: 'Ghi vào offset 0x04 đi vào thanh ghi vật lý TDR (không chạm RDR). Phần cứng lập tức xóa SR.TXE=0 và SR.TC=0.',
        en: 'Writing offset 0x04 targets physical TDR (leaving RDR untouched). Hardware clears SR.TXE=0 and SR.TC=0.',
      },
    });
  }

  // 6. TDR -> TX Shift Register (4 ticks)
  startPhase('tdr_shift', { vi: 'TDR→Shift', en: 'TDR→Shift' }, 'LOAD', '#06b6d4');
  pushEvent(
    'ev_load',
    'tx',
    { vi: 'TXE=1', en: 'TXE=1' },
    {
      vi: `uart_tx chốt ${toHex8(txByte)} từ TDR vào tx_shift_q → SR.TXE trở lại 1 (TC vẫn = 0).`,
      en: `uart_tx latches ${toHex8(txByte)} from TDR into tx_shift_q → SR.TXE returns to 1 (TC stays 0).`,
    },
    'SR',
    'TXE: 0→1',
  );
  for (let i = 0; i < 4; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) {
      txShiftReg = txByte;
      regs = { ...regs, SR: regs.SR | UART_SR_TXE };
    }
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'SR',
      registerAccess: 'hw_tx',
      apb: baseIdleApb,
      baudGen: { enabled: true, brr: regs.BRR, tick16x: i === 3 ? 1 : 0, subCycle: i },
      tx: {
        state: 'ST_IDLE',
        shiftReg: txShiftReg,
        shiftBitsCount: config.dataBits,
        bitIndex: -1,
        osCnt: 0,
        txPin: 1,
        busy: i >= 1 ? 1 : 0,
        txStart: i === 0 ? 1 : 0,
        txDone: 0,
        parityBit: expectedParityBit ?? 0,
        activeBitLabel: 'LATCH',
      },
      rx: {
        state: 'ST_IDLE',
        syncFF1: 1,
        syncFF2: 1,
        fallEdge: 0,
        shiftReg: 0,
        sampledCount: 0,
        bitIndex: -1,
        osCnt: 0,
        isSampling: false,
        rxValid: 0,
        rxFe: 0,
        rxPe: 0,
      },
      line: { txLevel: 1, rxLevel: 1, bitLabel: 'IDLE', noiseInjected: false, driftActive: false },
      activeWires: ['regs_to_tx_data', 'regs_to_tx_start', 'tx_to_regs_status'],
      cDriverRange: C_LINES.txShift,
      hdlFocus: HDL_RANGES.txIdleLoad,
      headline: {
        vi: `Chốt TDR → TX Shift Reg (SR.TXE: 0 → 1, SR.TC = 0)`,
        en: `TDR → TX Shift Reg Latched (SR.TXE: 0 → 1, SR.TC = 0)`,
      },
      detail: {
        vi: 'Vì TDR đã chuyển sang tx_shift_q nên TDR lại trống (TXE=1, CPU có thể nạp byte kế tiếp ngay), nhưng đường truyền vẫn đang bận (TC=0).',
        en: 'Once TDR transfers into tx_shift_q, TDR is empty again (TXE=1, ready for next byte) while transmission is active (TC=0).',
      },
    });
  }

  // Helper to run one full UART frame (used once normally, or twice in Overrun mode)
  const runFrame = (byteVal: number, frameNumber: 1 | 2) => {
    const suffix = frameNumber === 2 ? '_2' : '';
    const isSecondOverrun = frameNumber === 2;
    const pBit = effectiveParity === 'none' ? 0 : calcParity(byteVal, config.dataBits, effectiveParity);
    let currentTxShift = byteVal;
    let rxParityErrorLatched: 0 | 1 = 0;
    let rxFrameErrorLatched: 0 | 1 = 0;
    let rxParitySeen: 0 | 1 = 0;
    let frameTxDone = false;

    rxShiftReg = 0;
    rxSampledCount = 0;

    // START bit (16 ticks)
    startPhase(
      `start${suffix}`,
      { vi: frameNumber === 2 ? 'Start #2' : 'Start Bit', en: frameNumber === 2 ? 'Start #2' : 'Start Bit' },
      frameNumber === 2 ? 'ST2' : 'START',
      '#eab308',
    );
    pushEvent(
      `ev_start${suffix}`,
      'tx',
      { vi: frameNumber === 2 ? 'START #2' : 'START', en: frameNumber === 2 ? 'START #2' : 'START' },
      {
        vi: `tx_o kéo xuống 0 (Start bit) trong 16 tick; bộ 2-FF Sync bên RX bắt cạnh xuống.`,
        en: `tx_o drives LOW (Start bit) for 16 ticks; RX 2-FF Sync captures the falling edge.`,
      },
      'SR',
      'tx_o=0',
    );
    for (let os = 0; os < 16; os++) {
      const prev = cloneRegs(regs);
      const { ff1, ff2, fall } = advanceSync(0);
      const isSample = os === 9; // Mid-bit after 2-FF sync delay
      const activeWires: UartWireId[] = ['baud_tick', 'tx_line', 'rx_sync_to_rx'];
      if (fall) activeWires.push('rx_sync_to_rx');

      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: 'SR',
        registerAccess: 'none',
        apb: baseIdleApb,
        baudGen: { enabled: true, brr: regs.BRR, tick16x: 1, subCycle: os },
        tx: {
          state: 'ST_START',
          shiftReg: currentTxShift,
          shiftBitsCount: config.dataBits,
          bitIndex: -1,
          osCnt: os,
          txPin: 0,
          busy: 1,
          txStart: 0,
          txDone: 0,
          parityBit: pBit,
          activeBitLabel: 'START(0)',
        },
        rx: {
          state: os >= 2 ? 'ST_START' : 'ST_IDLE',
          syncFF1: ff1,
          syncFF2: ff2,
          fallEdge: fall,
          shiftReg: 0,
          sampledCount: 0,
          bitIndex: -1,
          osCnt: Math.max(0, os - 2),
          isSampling: isSample,
          rxValid: 0,
          rxFe: 0,
          rxPe: 0,
        },
        line: {
          txLevel: 0,
          rxLevel: 0,
          bitLabel: 'START',
          noiseInjected: false,
          driftActive: config.fault === 'baud_mismatch',
        },
        activeWires,
        cDriverRange: os >= 2 ? C_LINES.rxSample : C_LINES.txShift,
        hdlFocus: os >= 2 ? (fall ? HDL_RANGES.rxSync : HDL_RANGES.rxStart) : HDL_RANGES.txStart,
        headline: {
          vi: fall
            ? '2-FF Sync phát hiện cạnh xuống (1 → 0) — Bắt Start bit!'
            : isSample
              ? 'RX lấy mẫu giữa Start bit (os_cnt = 7) → xác nhận hợp lệ'
              : `Đang phát bit START = 0 (tick ${os + 1}/16)`,
          en: fall
            ? '2-FF Sync detects falling edge (1 → 0) — Start bit locked!'
            : isSample
              ? 'RX samples Start bit at mid-bit (os_cnt = 7) → valid'
              : `Transmitting START bit = 0 (tick ${os + 1}/16)`,
        },
        detail: {
          vi: fall
            ? 'Tín hiệu rx_i sau 2 tầng FF chống metastability đã chuyển 1→0, kích hoạt máy trạng thái uart_rx.'
            : 'tx_o giữ mức LOW đúng 16 xung baud_tick_16x. RX đếm đến giữa bit để tránh nhiễu ở biên.',
          en: 'After 2 flip-flops resolve metastability, rx_fall_edge fires and transitions uart_rx into ST_START.',
        },
      });
      frameTickCursor++;
    }

    // DATA bits (dataBits * 16 ticks, LSB first)
    for (let b = 0; b < config.dataBits; b++) {
      const txBit = ((byteVal >> b) & 1) as 0 | 1;
      const noiseHere = config.fault === 'parity_noise' && frameNumber === 1 && b === noiseFlipBitIndex;
      const wireBit = (noiseHere ? txBit ^ 1 : txBit) as 0 | 1;

      // In baud mismatch mode, RX drifts late and samples wrong bit near Stop boundary
      const sampleOs = config.fault === 'baud_mismatch' ? 12 : 9;

      startPhase(
        `d${b}${suffix}`,
        { vi: `Bit D${b}`, en: `Bit D${b}` },
        `D${b}=${wireBit}`,
        b % 2 === 0 ? '#0284c7' : '#0369a1',
      );
      if (noiseHere) {
        pushEvent(
          'ev_noise',
          'error',
          { vi: `NHIỄU D${b}`, en: `NOISE D${b}` },
          {
            vi: `Nhiễu trên dây lật bit D${b} từ ${txBit} → ${wireBit}! RX sẽ phát hiện Parity Error.`,
            en: `Line noise flips bit D${b} from ${txBit} → ${wireBit}! RX will detect Parity Error.`,
          },
          'SR',
          `D${b}: ${txBit}→${wireBit}`,
        );
      }

      for (let os = 0; os < 16; os++) {
        const prev = cloneRegs(regs);
        const { ff1, ff2, fall } = advanceSync(wireBit);
        const isSample = os === sampleOs;

        if (isSample) {
          rxShiftReg = (rxShiftReg | (ff2 << b)) & dataMask;
          rxSampledCount = b + 1;
        }
        if (os === 15) {
          currentTxShift = currentTxShift >>> 1;
        }

        const activeWires: UartWireId[] = ['baud_tick', 'tx_line', 'rx_sync_to_rx'];
        pushSnap({
          regs: cloneRegs(regs),
          prevRegs: prev,
          activeRegister: 'DR',
          registerAccess: 'none',
          apb: baseIdleApb,
          baudGen: { enabled: true, brr: regs.BRR, tick16x: 1, subCycle: os },
          tx: {
            state: 'ST_DATA',
            shiftReg: currentTxShift,
            shiftBitsCount: config.dataBits - b,
            bitIndex: b,
            osCnt: os,
            txPin: txBit,
            busy: 1,
            txStart: 0,
            txDone: 0,
            parityBit: pBit,
            activeBitLabel: `D${b}=${txBit}`,
          },
          rx: {
            state: 'ST_DATA',
            syncFF1: ff1,
            syncFF2: ff2,
            fallEdge: fall,
            shiftReg: rxShiftReg,
            sampledCount: rxSampledCount,
            bitIndex: b,
            osCnt: os,
            isSampling: isSample,
            rxValid: 0,
            rxFe: 0,
            rxPe: 0,
          },
          line: {
            txLevel: txBit,
            rxLevel: wireBit,
            bitLabel: noiseHere ? `D${b}!${wireBit}` : `D${b}=${wireBit}`,
            noiseInjected: noiseHere,
            driftActive: config.fault === 'baud_mismatch',
          },
          activeWires,
          cDriverRange: isSample ? C_LINES.rxSample : C_LINES.txShift,
          hdlFocus: isSample ? HDL_RANGES.rxData : HDL_RANGES.txData,
          headline: {
            vi: noiseHere
              ? `⚡ NHIỄU trên dây tại D${b}: TX=${txBit} nhưng RX=${wireBit}!`
              : isSample
                ? `RX lấy mẫu D${b} = ${ff2} → dịch vào rx_shift_q (${toHex8(rxShiftReg)})`
                : `Đang dịch bit D${b} = ${txBit} (LSB trước, tick ${os + 1}/16)`,
            en: noiseHere
              ? `⚡ LINE NOISE on D${b}: TX=${txBit} flipped to RX=${wireBit}!`
              : isSample
                ? `RX samples D${b} = ${ff2} → shifted into rx_shift_q (${toHex8(rxShiftReg)})`
                : `Shifting data bit D${b} = ${txBit} (LSB first, tick ${os + 1}/16)`,
          },
          detail: {
            vi: noiseHere
              ? 'Bit bị đảo trên đường truyền vật lý. Khối TX không biết, nhưng khối RX sẽ bắt lệch khi kiểm tra Parity.'
              : `tx_shift_q xuất LSB ra tx_o; rx_shift_q tích lũy ${rxSampledCount}/${config.dataBits} bit đã thu.`,
            en: noiseHere
              ? 'Physical wire flipped the bit. TX is unaware, and RX parity checker will catch the mismatch.'
              : `tx_shift_q shifts LSB onto tx_o; rx_shift_q holds ${rxSampledCount}/${config.dataBits} sampled bits.`,
          },
        });
        frameTickCursor++;
      }
    }

    // PARITY bit (16 ticks when enabled)
    if (effectiveParity !== 'none') {
      startPhase(
        `par${suffix}`,
        { vi: 'Parity Bit', en: 'Parity Bit' },
        `P=${pBit}`,
        '#a855f7',
      );
      for (let os = 0; os < 16; os++) {
        const prev = cloneRegs(regs);
        const { ff1, ff2, fall } = advanceSync(pBit);
        const isSample = os === 9;
        if (isSample) {
          rxParitySeen = ff2;
          const expectedFromRx = calcParity(rxShiftReg, config.dataBits, effectiveParity);
          if (rxParitySeen !== expectedFromRx) {
            rxParityErrorLatched = 1;
          }
        }
        pushSnap({
          regs: cloneRegs(regs),
          prevRegs: prev,
          activeRegister: 'SR',
          registerAccess: 'none',
          apb: baseIdleApb,
          baudGen: { enabled: true, brr: regs.BRR, tick16x: 1, subCycle: os },
          tx: {
            state: 'ST_PARITY',
            shiftReg: 0,
            shiftBitsCount: 0,
            bitIndex: -1,
            osCnt: os,
            txPin: pBit,
            busy: 1,
            txStart: 0,
            txDone: 0,
            parityBit: pBit,
            activeBitLabel: `PAR=${pBit}`,
          },
          rx: {
            state: 'ST_PARITY',
            syncFF1: ff1,
            syncFF2: ff2,
            fallEdge: fall,
            shiftReg: rxShiftReg,
            sampledCount: config.dataBits,
            bitIndex: -1,
            osCnt: os,
            isSampling: isSample,
            rxValid: 0,
            rxFe: 0,
            rxPe: rxParityErrorLatched,
          },
          line: {
            txLevel: pBit,
            rxLevel: pBit,
            bitLabel: `PAR=${pBit}`,
            noiseInjected: false,
            driftActive: config.fault === 'baud_mismatch',
          },
          activeWires: rxParityErrorLatched
            ? ['baud_tick', 'tx_line', 'rx_sync_to_rx', 'rx_to_regs_err']
            : ['baud_tick', 'tx_line', 'rx_sync_to_rx'],
          cDriverRange: C_LINES.rxSample,
          hdlFocus: isSample ? HDL_RANGES.rxParity : HDL_RANGES.txParity,
          headline: {
            vi: rxParityErrorLatched
              ? 'Kiểm tra Parity THẤT BẠI → chốt cờ lỗi PE!'
              : `Đang truyền bit Parity (${effectiveParity}) = ${pBit}`,
            en: rxParityErrorLatched
              ? 'Parity check FAILED → latching PE error flag!'
              : `Transmitting Parity bit (${effectiveParity}) = ${pBit}`,
          },
          detail: {
            vi: rxParityErrorLatched
              ? `Bit parity thu được (${rxParitySeen}) không khớp với dữ liệu ${toHex8(rxShiftReg)}. SR.PE sẽ bật lên 1 khi chốt khung.`
              : 'Khối RX so sánh bit Parity nhận được với phép XOR của các bit dữ liệu đã thu.',
            en: rxParityErrorLatched
              ? `Received parity (${rxParitySeen}) mismatches data ${toHex8(rxShiftReg)}. SR.PE will assert on frame commit.`
              : 'RX compares the sampled parity bit against the XOR parity of received data bits.',
          },
        });
        frameTickCursor++;
      }
    }

    // STOP bit(s) (stopBits * 16 ticks)
    const totalStopTicks = config.stopBits * 16;
    startPhase(
      `stop${suffix}`,
      { vi: `Stop Bit`, en: `Stop Bit` },
      config.stopBits === 2 ? 'STOP×2' : 'STOP',
      '#10b981',
    );
    for (let os = 0; os < totalStopTicks; os++) {
      const prev = cloneRegs(regs);
      // In baud mismatch mode, RX samples LOW during Stop check to trigger Framing Error (FE)
      const isStopSample = os === 9;
      const simulatedRxWire: 0 | 1 =
        config.fault === 'baud_mismatch' && os >= 6 && os <= 11 ? 0 : 1;
      const { ff1, ff2, fall } = advanceSync(simulatedRxWire);

      let rxValidNow: 0 | 1 = 0;
      let txDoneNow: 0 | 1 = 0;

      if (isStopSample) {
        rxValidNow = 1;
        if (ff2 === 0 || config.fault === 'baud_mismatch') {
          rxFrameErrorLatched = 1;
        }
        let nextSr = regs.SR | UART_SR_RXNE;
        let nextRdr = regs.RDR;
        if (rxFrameErrorLatched) nextSr |= UART_SR_FE;
        if (rxParityErrorLatched) nextSr |= UART_SR_PE;

        if ((regs.SR & UART_SR_RXNE) !== 0 && isSecondOverrun) {
          // Overrun: previous byte still unread in RDR!
          nextSr |= UART_SR_ORE;
          pushEvent(
            'ev_ore',
            'error',
            { vi: 'ORE=1!', en: 'ORE=1!' },
            {
              vi: `Byte thứ 2 (${toHex8(rxShiftReg)}) đến khi SR.RXNE=1 (CPU chưa đọc) → bật SR.ORE=1!`,
              en: `Second byte (${toHex8(rxShiftReg)}) arrived while SR.RXNE=1 (unread) → SR.ORE=1!`,
            },
            'SR',
            'ORE: 0→1',
          );
        } else {
          nextRdr = rxShiftReg;
          pushEvent(
            `ev_rx_valid${suffix}`,
            rxFrameErrorLatched || rxParityErrorLatched ? 'error' : 'rx',
            {
              vi: rxFrameErrorLatched ? 'FE=1!' : rxParityErrorLatched ? 'PE=1!' : 'RXNE=1',
              en: rxFrameErrorLatched ? 'FE=1!' : rxParityErrorLatched ? 'PE=1!' : 'RXNE=1',
            },
            {
              vi: `uart_rx chốt ${toHex8(rxShiftReg)} vào RDR → SR.RXNE=1${rxFrameErrorLatched ? ', FE=1' : ''}${rxParityErrorLatched ? ', PE=1' : ''}${config.rxneInterruptEnable ? ', kích irq_o=1' : ''}.`,
              en: `uart_rx latches ${toHex8(rxShiftReg)} into RDR → SR.RXNE=1${rxFrameErrorLatched ? ', FE=1' : ''}${rxParityErrorLatched ? ', PE=1' : ''}${config.rxneInterruptEnable ? ', asserts irq_o=1' : ''}.`,
            },
            'SR',
            `RDR=${toHex8(rxShiftReg)}`,
          );
        }

        regs = {
          ...regs,
          RDR: nextRdr,
          DR: nextRdr,
          SR: nextSr,
        };
      }

      if (os === totalStopTicks - 1) {
        txDoneNow = 1;
        frameTxDone = true;
        regs = { ...regs, SR: regs.SR | UART_SR_TC };
        if (frameNumber === 1) {
          pushEvent(
            'ev_tc',
            'tx',
            { vi: 'TC=1', en: 'TC=1' },
            {
              vi: 'Kết thúc bit Stop → uart_tx phát tx_done, bật SR.TC = 1.',
              en: 'Stop bit ends → uart_tx pulses tx_done, setting SR.TC = 1.',
            },
            'SR',
            'TC: 0→1',
          );
        }
      }

      const activeWires: UartWireId[] = ['baud_tick', 'tx_line', 'rx_sync_to_rx'];
      if (rxValidNow) {
        activeWires.push('rx_to_regs_data');
        if (rxFrameErrorLatched || rxParityErrorLatched || (regs.SR & UART_SR_ORE)) {
          activeWires.push('rx_to_regs_err');
        }
      }
      if (calcIrq(regs.SR, regs.CR1)) {
        activeWires.push('irq_line');
      }
      if (txDoneNow) {
        activeWires.push('tx_to_regs_status');
      }

      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: rxValidNow || txDoneNow ? 'SR' : 'DR',
        registerAccess: rxValidNow ? 'hw_rx' : txDoneNow ? 'hw_tx' : 'none',
        apb: baseIdleApb,
        baudGen: { enabled: true, brr: regs.BRR, tick16x: 1, subCycle: os % 16 },
        tx: {
          state: frameTxDone ? 'ST_IDLE' : 'ST_STOP',
          shiftReg: 0,
          shiftBitsCount: 0,
          bitIndex: -1,
          osCnt: os % 16,
          txPin: 1,
          busy: frameTxDone ? 0 : 1,
          txStart: 0,
          txDone: txDoneNow,
          parityBit: pBit,
          activeBitLabel: 'STOP(1)',
        },
        rx: {
          state: os >= 10 ? 'ST_IDLE' : 'ST_STOP',
          syncFF1: ff1,
          syncFF2: ff2,
          fallEdge: fall,
          shiftReg: rxShiftReg,
          sampledCount: config.dataBits,
          bitIndex: -1,
          osCnt: os % 16,
          isSampling: isStopSample,
          rxValid: rxValidNow,
          rxFe: rxFrameErrorLatched,
          rxPe: rxParityErrorLatched,
        },
        line: {
          txLevel: 1,
          rxLevel: simulatedRxWire,
          bitLabel: simulatedRxWire === 0 ? 'DRIFT=0' : 'STOP=1',
          noiseInjected: simulatedRxWire === 0,
          driftActive: config.fault === 'baud_mismatch',
        },
        activeWires,
        cDriverRange: isStopSample ? C_LINES.rxLatch : C_LINES.txShift,
        hdlFocus: rxValidNow ? HDL_RANGES.regsRxLatch : txDoneNow ? HDL_RANGES.txStop : HDL_RANGES.rxStop,
        headline: {
          vi: rxValidNow
            ? (regs.SR & UART_SR_ORE) && isSecondOverrun
              ? '⚠ OVERRUN ERROR (SR.ORE = 1) — CPU chưa kịp đọc byte cũ!'
              : rxFrameErrorLatched
                ? '⚠ FRAMING ERROR (SR.FE = 1) — Stop bit bị lấy mẫu = 0!'
                : rxParityErrorLatched
                  ? `⚠ PARITY ERROR (SR.PE = 1) — Chốt RDR = ${toHex8(regs.RDR)}, RXNE = 1`
                  : `RX hoàn tất: chốt RDR = ${toHex8(regs.RDR)} (${formatAscii(regs.RDR)}) → SR.RXNE = 1`
            : txDoneNow
              ? 'TX phát xong Stop bit → SR.TC = 1 (Transmission Complete)'
              : `Đang truyền bit STOP = 1 (tick ${os + 1}/${totalStopTicks})`,
          en: rxValidNow
            ? (regs.SR & UART_SR_ORE) && isSecondOverrun
              ? '⚠ OVERRUN ERROR (SR.ORE = 1) — CPU failed to read prior byte!'
              : rxFrameErrorLatched
                ? '⚠ FRAMING ERROR (SR.FE = 1) — Stop bit sampled LOW!'
                : rxParityErrorLatched
                  ? `⚠ PARITY ERROR (SR.PE = 1) — Latched RDR = ${toHex8(regs.RDR)}, RXNE = 1`
                  : `RX complete: latched RDR = ${toHex8(regs.RDR)} (${formatAscii(regs.RDR)}) → SR.RXNE = 1`
            : txDoneNow
              ? 'TX Stop bit done → SR.TC = 1 (Transmission Complete)'
              : `Transmitting STOP bit = 1 (tick ${os + 1}/${totalStopTicks})`,
        },
        detail: {
          vi: rxValidNow
            ? isSecondOverrun
              ? 'Vì SR.RXNE vẫn =1 khi khung thứ 2 tới, phần cứng giữ nguyên byte cũ trong RDR và dựng cờ SR.ORE=1.'
              : 'uart_rx phát xung rx_valid_o, uart_regs ghi byte nhận vào RDR, bật RXNE và cập nhật cờ lỗi FE/PE.'
            : 'Stop bit giữ mức HIGH để đồng bộ khung. Khi xong, tx_done_o đặt SR.TC=1.',
          en: rxValidNow
            ? isSecondOverrun
              ? 'Because SR.RXNE was still 1 on the 2nd frame, hardware keeps the old RDR byte and raises SR.ORE=1.'
              : 'uart_rx pulses rx_valid_o; uart_regs latches the byte into RDR, sets RXNE, and updates FE/PE flags.'
            : 'Stop bit holds HIGH to delimit the frame. When done, tx_done_o sets SR.TC=1.',
        },
      });
      frameTickCursor++;
    }
  };

  // Run primary byte frame
  runFrame(txByte, 1);

  // If fault === 'overrun', run a second frame WITHOUT CPU reading DR first
  if (config.fault === 'overrun') {
    const secondByte = (txByte ^ 0x01) & dataMask;
    startPhase('gap_ovr', { vi: 'Không đọc DR', en: 'Missed Read' }, 'MISS', '#ef4444');
    for (let i = 0; i < 4; i++) {
      const prev = cloneRegs(regs);
      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: 'SR',
        registerAccess: 'none',
        apb: baseIdleApb,
        baudGen: { enabled: true, brr: regs.BRR, tick16x: i === 3 ? 1 : 0, subCycle: i },
        tx: {
          state: 'ST_IDLE',
          shiftReg: secondByte,
          shiftBitsCount: config.dataBits,
          bitIndex: -1,
          osCnt: 0,
          txPin: 1,
          busy: 0,
          txStart: i === 3 ? 1 : 0,
          txDone: 0,
          parityBit: calcParity(secondByte, config.dataBits, effectiveParity),
          activeBitLabel: 'NEXT',
        },
        rx: {
          state: 'ST_IDLE',
          syncFF1: 1,
          syncFF2: 1,
          fallEdge: 0,
          shiftReg: rxShiftReg,
          sampledCount: config.dataBits,
          bitIndex: -1,
          osCnt: 0,
          isSampling: false,
          rxValid: 0,
          rxFe: 0,
          rxPe: 0,
        },
        line: { txLevel: 1, rxLevel: 1, bitLabel: 'IDLE', noiseInjected: false, driftActive: false },
        activeWires: calcIrq(regs.SR, regs.CR1) ? ['irq_line'] : [],
        cDriverRange: C_LINES.rxLatch,
        hdlFocus: HDL_RANGES.regsRxLatch,
        headline: {
          vi: `CPU bỏ lỡ đọc DR (RXNE=1) — Byte thứ 2 (${toHex8(secondByte)}) sắp tới!`,
          en: `CPU misses reading DR (RXNE=1) — 2nd byte (${toHex8(secondByte)}) incoming!`,
        },
        detail: {
          vi: 'Cố tình không đọc RDR trước khi khung thứ 2 tới để kích hoạt lỗi Overrun (SR.ORE = 1).',
          en: 'Intentionally skipping the DR read before the 2nd frame arrives to trigger Overrun Error (SR.ORE = 1).',
        },
      });
    }
    regs = { ...regs, SR: regs.SR & ~UART_SR_TC };
    runFrame(secondByte, 2);
  }

  // CPU READ DR (6 ticks)
  startPhase('cpu_rd_dr', { vi: 'CPU←DR', en: 'CPU←DR' }, 'RD DR', '#f59e0b');
  pushEvent(
    'ev_rd_dr',
    'irq',
    { vi: `CPU đọc ${toHex8(regs.RDR)}`, en: `CPU reads ${toHex8(regs.RDR)}` },
    {
      vi: `CPU đọc DR (RDR=${toHex8(regs.RDR)}) qua APB → xóa SR.RXNE: 1→0${config.rxneInterruptEnable ? ', hạ irq_o=0' : ''}.`,
      en: `CPU reads DR (RDR=${toHex8(regs.RDR)}) via APB → clears SR.RXNE: 1→0${config.rxneInterruptEnable ? ', deasserts irq_o=0' : ''}.`,
    },
    'DR',
    `RXNE: 1→0`,
  );
  for (let i = 0; i < 6; i++) {
    const prev = cloneRegs(regs);
    if (i === 2) {
      regs = { ...regs, SR: regs.SR & ~UART_SR_RXNE, DR: regs.RDR };
    }
    const isReadPhase = i >= 1 && i <= 4;
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: i === 0 ? 'SR' : 'DR',
      registerAccess: 'cpu_read',
      apb: {
        active: isReadPhase,
        psel: isReadPhase ? 1 : 0,
        penable: i >= 2 && i <= 4 ? 1 : 0,
        pwrite: 0,
        paddr: 0x04,
        pwdata: 0,
        prdata: regs.RDR,
      },
      baudGen: { enabled: true, brr: regs.BRR, tick16x: 0, subCycle: 0 },
      tx: {
        state: 'ST_IDLE',
        shiftReg: 0,
        shiftBitsCount: 0,
        bitIndex: -1,
        osCnt: 0,
        txPin: 1,
        busy: 0,
        txStart: 0,
        txDone: 0,
        parityBit: 0,
        activeBitLabel: 'IDLE',
      },
      rx: {
        state: 'ST_IDLE',
        syncFF1: 1,
        syncFF2: 1,
        fallEdge: 0,
        shiftReg: rxShiftReg,
        sampledCount: config.dataBits,
        bitIndex: -1,
        osCnt: 0,
        isSampling: false,
        rxValid: 0,
        rxFe: (regs.SR & UART_SR_FE) ? 1 : 0,
        rxPe: (regs.SR & UART_SR_PE) ? 1 : 0,
      },
      line: { txLevel: 1, rxLevel: 1, bitLabel: 'IDLE', noiseInjected: false, driftActive: false },
      activeWires: isReadPhase
        ? calcIrq(regs.SR, regs.CR1)
          ? ['apb_prdata', 'irq_line']
          : ['apb_prdata']
        : [],
      cDriverRange: C_LINES.readDr,
      hdlFocus: HDL_RANGES.regsApbRd,
      headline: {
        vi: `CPU đọc UART1->DR → nhận ${toHex8(regs.RDR)} (${formatAscii(regs.RDR)}) từ RDR`,
        en: `CPU reads UART1->DR → fetches ${toHex8(regs.RDR)} (${formatAscii(regs.RDR)}) from RDR`,
      },
      detail: {
        vi: 'Thao tác đọc offset 0x04 trả về thanh ghi vật lý RDR qua prdata_o và tự động xóa cờ SR.RXNE về 0.',
        en: 'Reading offset 0x04 returns physical RDR on prdata_o and automatically clears SR.RXNE to 0.',
      },
    });
  }

  // IDLE DONE (4 ticks)
  startPhase('done', { vi: 'Hoàn tất', en: 'Done' }, 'DONE', '#22c55e');
  for (let i = 0; i < 4; i++) {
    const prev = cloneRegs(regs);
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'SR',
      registerAccess: 'none',
      apb: baseIdleApb,
      baudGen: { enabled: true, brr: regs.BRR, tick16x: 0, subCycle: 0 },
      tx: {
        state: 'ST_IDLE',
        shiftReg: 0,
        shiftBitsCount: 0,
        bitIndex: -1,
        osCnt: 0,
        txPin: 1,
        busy: 0,
        txStart: 0,
        txDone: 0,
        parityBit: 0,
        activeBitLabel: 'IDLE',
      },
      rx: {
        state: 'ST_IDLE',
        syncFF1: 1,
        syncFF2: 1,
        fallEdge: 0,
        shiftReg: rxShiftReg,
        sampledCount: config.dataBits,
        bitIndex: -1,
        osCnt: 0,
        isSampling: false,
        rxValid: 0,
        rxFe: (regs.SR & UART_SR_FE) ? 1 : 0,
        rxPe: (regs.SR & UART_SR_PE) ? 1 : 0,
      },
      line: { txLevel: 1, rxLevel: 1, bitLabel: 'IDLE', noiseInjected: false, driftActive: false },
      activeWires: calcIrq(regs.SR, regs.CR1) ? ['irq_line'] : [],
      cDriverRange: C_LINES.readDr,
      hdlFocus: HDL_RANGES.regsReset,
      headline: {
        vi: `Giao dịch hoàn tất — SR = ${toHex32(regs.SR)}`,
        en: `Transaction Complete — SR = ${toHex32(regs.SR)}`,
      },
      detail: {
        vi: 'Kéo thanh trượt ngược lại để soi từng bước chuyển thanh ghi, tín hiệu APB, FSM và xung oversampling.',
        en: 'Scrub the timeline backward to inspect every register change, APB cycle, FSM state, and oversampling tick.',
      },
    });
  }

  // Close final phase
  closePhase();

  return {
    config,
    effectiveParity,
    brrInfo,
    expectedParityBit,
    snapshots,
    phases,
    events,
  };
}
