import type { BiText } from '../../platform/i18n';
import type { PhaseSpan, SimEvent } from '../../platform/types';
import { C_DRIVER_CODE, findLineRange, SPI_HDL_MODULES, type LineRange } from './hdl';
import type { SpiBlockId, SpiHdlModuleId } from './ports';
import {
  prescalerDiv,
  SPI_CR1_BR_SHIFT,
  SPI_CR1_CPHA,
  SPI_CR1_CPOL,
  SPI_CR1_DFF,
  SPI_CR1_LSBFIRST,
  SPI_CR1_MSTR,
  SPI_CR1_SPE,
  SPI_CR1_SSI,
  SPI_CR2_ERRIE,
  SPI_CR2_RXNEIE,
  SPI_CR2_SSOE,
  SPI_SR_BSY,
  SPI_SR_MODF,
  SPI_SR_OVR,
  SPI_SR_RESET,
  SPI_SR_RXNE,
  SPI_SR_TXE,
  spiModeOf,
  toHex16,
  toHex32,
  toHexData,
  type SpiRegisterId,
} from './registers';

export type SpiBitOrder = 'msb' | 'lsb';
export type SpiFault = 'none' | 'ovr' | 'modf';
export type SpiDataBits = 8 | 16;
export type SpiFsmState = 'ST_IDLE' | 'ST_SETUP' | 'ST_SHIFT' | 'ST_HOLD';
export type RegisterAccessKind =
  | 'none'
  | 'cpu_write'
  | 'cpu_read'
  | 'hw_tx'
  | 'hw_rx'
  | 'hw_fault'
  | 'reset';

export type SpiWireId =
  | 'apb_bus'
  | 'apb_prdata'
  | 'regs_to_clkgen'
  | 'clkgen_to_shift'
  | 'regs_to_shift_tx'
  | 'shift_to_regs_rx'
  | 'shift_to_regs_status'
  | 'sck_line'
  | 'nss_line'
  | 'mosi_line'
  | 'miso_line'
  | 'irq_line';

export interface SpiSimConfig {
  cpol: 0 | 1;
  cpha: 0 | 1;
  br: number; // 0..7 -> PCLK / (2 << br)
  dataBits: SpiDataBits;
  bitOrder: SpiBitOrder;
  txData: number;
  rxData: number;
  fault: SpiFault;
}

export const DEFAULT_SPI_CONFIG: SpiSimConfig = {
  cpol: 0,
  cpha: 0,
  br: 2, // PCLK / 8
  dataBits: 8,
  bitOrder: 'msb',
  txData: 0xa5,
  rxData: 0x3c,
  fault: 'none',
};

export interface SpiRegValues {
  CR1: number;
  CR2: number;
  SR: number;
  DR: number;
  TX_BUF: number;
  RX_BUF: number;
}

export interface SpiSnapshot {
  tick: number;
  phaseId: string;
  phaseLabel: BiText;
  bitTime: number;
  regs: SpiRegValues;
  prevRegs: SpiRegValues;
  activeRegister: SpiRegisterId;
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
  clkGen: {
    enabled: boolean;
    cpol: 0 | 1;
    cpha: 0 | 1;
    br: number;
    sckLevel: 0 | 1;
    isLeadingEdge: boolean;
    isTrailingEdge: boolean;
    isSamplingEdge: boolean;
    isShiftingEdge: boolean;
  };
  shift: {
    state: SpiFsmState;
    txShift: number;
    rxShift: number;
    bitIndex: number; // -1 when not shifting
    sampledCount: number;
    frameIndex: 1 | 2;
    activeBitLabel: string;
    txLoad: 0 | 1;
    rxValid: 0 | 1;
    bsy: 0 | 1;
    modf: 0 | 1;
  };
  slave: {
    txShift: number;
    rxShift: number;
    sampledCount: number;
  };
  pins: {
    sck: 0 | 1;
    nssN: 0 | 1;
    nssIn: 0 | 1;
    mosi: 0 | 1;
    miso: 0 | 1;
    sampleArrow: 'rise' | 'fall' | null;
  };
  irq: 0 | 1;
  activeWires: SpiWireId[];
  activeBlocks: SpiBlockId[];
  cDriverRange: LineRange;
  hdlFocus: {
    moduleId: SpiHdlModuleId;
    range: LineRange;
  };
  headline: BiText;
  detail: BiText;
}

export interface SpiSimulationResult {
  config: SpiSimConfig;
  mode: 0 | 1 | 2 | 3;
  prescaler: number;
  ticksPerBit: number;
  snapshots: SpiSnapshot[];
  phases: PhaseSpan[];
  events: SimEvent[];
}

export const SPI_TICKS_PER_BIT = 8;

function cloneRegs(r: SpiRegValues): SpiRegValues {
  return { ...r };
}

function getTxBitAt(word: number, bitIdx: number, dataBits: SpiDataBits, bitOrder: SpiBitOrder): 0 | 1 {
  const pos = bitOrder === 'msb' ? dataBits - 1 - bitIdx : bitIdx;
  return ((word >>> pos) & 1) as 0 | 1;
}

function shiftOutStep(word: number, dataBits: SpiDataBits, bitOrder: SpiBitOrder): number {
  const mask = dataBits === 16 ? 0xffff : 0xff;
  return bitOrder === 'msb' ? (word << 1) & mask : (word >>> 1) & mask;
}

function shiftInStep(word: number, bit: 0 | 1, dataBits: SpiDataBits, bitOrder: SpiBitOrder): number {
  const mask = dataBits === 16 ? 0xffff : 0xff;
  if (bitOrder === 'msb') {
    return ((word << 1) | bit) & mask;
  }
  return ((word >>> 1) | (bit << (dataBits - 1))) & mask;
}

const C_LINES = {
  reset: findLineRange(C_DRIVER_CODE, '1. Reset state'),
  cr2: findLineRange(C_DRIVER_CODE, 'SPI1->CR2 = cr2_value'),
  cr1: findLineRange(C_DRIVER_CODE, 'SPI1->CR1 = cr1_value'),
  writeDr: findLineRange(C_DRIVER_CODE, 'while (!(SPI1->SR & SPI_SR_TXE))', 'SPI1->DR = tx_word'),
  loadShift: findLineRange(C_DRIVER_CODE, '5. TX_BUF loads'),
  shifting: findLineRange(C_DRIVER_CODE, '6. Pull NSS LOW'),
  modf: findLineRange(C_DRIVER_CODE, '7. Fault check: MODF'),
  rxLatch: findLineRange(C_DRIVER_CODE, '8. Frame complete'),
  readDr: findLineRange(C_DRIVER_CODE, 'while (!(SPI1->SR & SPI_SR_RXNE))', 'uint16_t rx_word'),
};

const HDL_RANGES: Record<string, { moduleId: SpiHdlModuleId; range: LineRange }> = {
  regsReset: {
    moduleId: 'spi_regs',
    range: findLineRange(SPI_HDL_MODULES.spi_regs.code, 'if (!presetn_i) begin', 'tx_load_o <= 1\'b0;'),
  },
  regsApbWr: {
    moduleId: 'spi_regs',
    range: findLineRange(SPI_HDL_MODULES.spi_regs.code, 'if (apb_wr) begin', 'endcase'),
  },
  regsTxLoad: {
    moduleId: 'spi_regs',
    range: findLineRange(SPI_HDL_MODULES.spi_regs.code, 'TX_BUF -> Shift Register', 'if (tx_load_o'),
  },
  regsRxLatch: {
    moduleId: 'spi_regs',
    range: findLineRange(SPI_HDL_MODULES.spi_regs.code, 'if (rx_valid_i) begin', 'rxne_q <= 1\'b1;'),
  },
  regsApbRd: {
    moduleId: 'spi_regs',
    range: findLineRange(SPI_HDL_MODULES.spi_regs.code, 'CPU Reads DR', 'ADDR_DR:  prdata_o'),
  },
  regsModf: {
    moduleId: 'spi_regs',
    range: findLineRange(SPI_HDL_MODULES.spi_regs.code, 'if (modf_i) begin', 'cr1_q[6]'),
  },
  clkgenEdge: {
    moduleId: 'spi_clkgen',
    range: findLineRange(SPI_HDL_MODULES.spi_clkgen.code, 'if (is_leading_w) begin', 'end else if (is_trailing_w)'),
  },
  clkgenIdle: {
    moduleId: 'spi_clkgen',
    range: findLineRange(SPI_HDL_MODULES.spi_clkgen.code, 'sck_q       <= cpol_i', 'shift_en_o  <= 1\'b0;'),
  },
  shiftLoad: {
    moduleId: 'spi_shift',
    range: findLineRange(SPI_HDL_MODULES.spi_shift.code, 'ST_IDLE: begin', 'state_q    <= ST_SETUP;'),
  },
  shiftSetup: {
    moduleId: 'spi_shift',
    range: findLineRange(SPI_HDL_MODULES.spi_shift.code, 'ST_SETUP: begin', 'state_q <= ST_SHIFT;'),
  },
  shiftSample: {
    moduleId: 'spi_shift',
    range: findLineRange(SPI_HDL_MODULES.spi_shift.code, 'if (sample_en_i) begin', 'if (bit_cnt_q + 5\'d1'),
  },
  shiftOut: {
    moduleId: 'spi_shift',
    range: findLineRange(
      SPI_HDL_MODULES.spi_shift.code,
      'if (shift_en_i) begin',
      ": {tx_shift_q[14:0], 1'b0};",
    ),
  },
  shiftHold: {
    moduleId: 'spi_shift',
    range: findLineRange(SPI_HDL_MODULES.spi_shift.code, 'ST_HOLD: begin', 'state_q    <= ST_IDLE;'),
  },
  shiftModf: {
    moduleId: 'spi_shift',
    range: findLineRange(SPI_HDL_MODULES.spi_shift.code, 'assign modf_o', 'External NSS pulled LOW'),
  },
};

export function simulateSpi(config: SpiSimConfig): SpiSimulationResult {
  const mask = config.dataBits === 16 ? 0xffff : 0xff;
  const txWord1 = config.txData & mask;
  const rxWord1 = config.rxData & mask;
  const txWord2 = (txWord1 ^ (config.dataBits === 16 ? 0x55aa : 0x55)) & mask;
  const rxWord2 = (rxWord1 ^ (config.dataBits === 16 ? 0x33cc : 0x3c)) & mask;

  const mode = spiModeOf(config.cpol, config.cpha);
  const prescaler = prescalerDiv(config.br);
  const idleSck: 0 | 1 = config.cpol;
  const activeSck: 0 | 1 = (config.cpol ^ 1) as 0 | 1;

  const cr1Target =
    ((config.cpha ? SPI_CR1_CPHA : 0) |
      (config.cpol ? SPI_CR1_CPOL : 0) |
      SPI_CR1_MSTR |
      ((config.br & 0x7) << SPI_CR1_BR_SHIFT) |
      SPI_CR1_SPE |
      (config.bitOrder === 'lsb' ? SPI_CR1_LSBFIRST : 0) |
      (config.dataBits === 16 ? SPI_CR1_DFF : 0) |
      (config.fault === 'modf' ? 0 : SPI_CR1_SSI)) >>>
    0;

  // For MODF demonstration, SSOE must be 0 so external NSS acts as fault input.
  const cr2Target =
    ((config.fault === 'modf' ? 0 : SPI_CR2_SSOE) | SPI_CR2_ERRIE | SPI_CR2_RXNEIE) >>> 0;

  const snapshots: SpiSnapshot[] = [];
  const phases: PhaseSpan[] = [];
  const events: SimEvent[] = [];

  let regs: SpiRegValues = {
    CR1: 0,
    CR2: 0,
    SR: SPI_SR_RESET,
    DR: 0,
    TX_BUF: 0,
    RX_BUF: 0,
  };

  let masterTxShift = 0;
  let masterRxShift = 0;
  let slaveTxShift = rxWord1;
  let slaveRxShift = 0;
  let mosiPin: 0 | 1 = 0;
  let misoPin: 0 | 1 = 0;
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

  const calcIrq = (sr: number, cr2: number): 0 | 1 => {
    const rxneIrq = (cr2 & SPI_CR2_RXNEIE) !== 0 && (sr & SPI_SR_RXNE) !== 0;
    const errIrq = (cr2 & SPI_CR2_ERRIE) !== 0 && (sr & (SPI_SR_OVR | SPI_SR_MODF)) !== 0;
    return rxneIrq || errIrq ? 1 : 0;
  };

  const pushSnap = (
    opts: Omit<SpiSnapshot, 'tick' | 'phaseId' | 'phaseLabel' | 'bitTime' | 'irq'>,
  ) => {
    const phase = currentPhase!;
    const tick = snapshots.length;
    const irq = calcIrq(opts.regs.SR, opts.regs.CR2);
    snapshots.push({
      ...opts,
      tick,
      phaseId: phase.id,
      phaseLabel: phase.label,
      bitTime: frameTickCursor / SPI_TICKS_PER_BIT,
      irq,
    });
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

  const makeClkState = (
    sckLevel: 0 | 1,
    enabled: boolean,
    isLeadingEdge = false,
    isTrailingEdge = false,
    isSamplingEdge = false,
    isShiftingEdge = false,
  ) => ({
    enabled,
    cpol: config.cpol,
    cpha: config.cpha,
    br: config.br,
    sckLevel,
    isLeadingEdge,
    isTrailingEdge,
    isSamplingEdge,
    isShiftingEdge,
  });

  // 1. RESET (4 ticks)
  startPhase('reset', { vi: 'Reset', en: 'Reset' }, 'RST', '#64748b');
  pushEvent(
    'ev_reset',
    'cpu',
    { vi: 'RST', en: 'RST' },
    {
      vi: `Sau reset: SR = 0x00000002 (TXE=1), NSS=1, SCK rảnh ở mức ${idleSck} (CPOL=${config.cpol}).`,
      en: `After reset: SR = 0x00000002 (TXE=1), NSS=1, SCK idles at ${idleSck} (CPOL=${config.cpol}).`,
    },
    'SR',
    '0x00000002',
  );
  for (let i = 0; i < 4; i++) {
    const prev = cloneRegs(regs);
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'SR',
      registerAccess: 'reset',
      apb: idleApb,
      clkGen: makeClkState(idleSck, false),
      shift: {
        state: 'ST_IDLE',
        txShift: 0,
        rxShift: 0,
        bitIndex: -1,
        sampledCount: 0,
        frameIndex: 1,
        activeBitLabel: 'IDLE',
        txLoad: 0,
        rxValid: 0,
        bsy: 0,
        modf: 0,
      },
      slave: { txShift: rxWord1, rxShift: 0, sampledCount: 0 },
      pins: { sck: idleSck, nssN: 1, nssIn: 1, mosi: 0, miso: 0, sampleArrow: null },
      activeWires: [],
      activeBlocks: ['spi_regs'],
      cDriverRange: C_LINES.reset,
      hdlFocus: HDL_RANGES.regsReset,
      headline: {
        vi: 'Trạng thái sau Reset (SR = 0x00000002)',
        en: 'Post-Reset State (SR = 0x00000002)',
      },
      detail: {
        vi: `SR.TXE=1 (TX_BUF trống), SR.RXNE=0, SR.BSY=0. Chế độ SPI Mode ${mode} (CPOL=${config.cpol}, CPHA=${config.cpha}).`,
        en: `SR.TXE=1 (TX_BUF empty), SR.RXNE=0, SR.BSY=0. SPI Mode ${mode} (CPOL=${config.cpol}, CPHA=${config.cpha}).`,
      },
    });
  }

  // 2. INIT CR2 (3 ticks)
  startPhase('init_cr2', { vi: 'Ghi CR2', en: 'Write CR2' }, 'CR2', '#6366f1');
  pushEvent(
    'ev_cr2',
    'cpu',
    { vi: `CR2=${toHex16(cr2Target)}`, en: `CR2=${toHex16(cr2Target)}` },
    {
      vi: `CPU ghi CR2: SSOE=${config.fault === 'modf' ? 0 : 1}, RXNEIE=1, ERRIE=1.`,
      en: `CPU writes CR2: SSOE=${config.fault === 'modf' ? 0 : 1}, RXNEIE=1, ERRIE=1.`,
    },
    'CR2',
    `0 → ${toHex16(cr2Target)}`,
  );
  for (let i = 0; i < 3; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) regs = { ...regs, CR2: cr2Target };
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
        paddr: 0x04,
        pwdata: cr2Target,
        prdata: 0,
      },
      clkGen: makeClkState(idleSck, false),
      shift: {
        state: 'ST_IDLE',
        txShift: 0,
        rxShift: 0,
        bitIndex: -1,
        sampledCount: 0,
        frameIndex: 1,
        activeBitLabel: 'IDLE',
        txLoad: 0,
        rxValid: 0,
        bsy: 0,
        modf: 0,
      },
      slave: { txShift: rxWord1, rxShift: 0, sampledCount: 0 },
      pins: { sck: idleSck, nssN: 1, nssIn: 1, mosi: 0, miso: 0, sampleArrow: null },
      activeWires: ['apb_bus'],
      activeBlocks: ['cpu_apb', 'spi_regs'],
      cDriverRange: C_LINES.cr2,
      hdlFocus: HDL_RANGES.regsApbWr,
      headline: {
        vi: `CPU ghi SPI1->CR2 = ${toHex32(cr2Target)}`,
        en: `CPU writes SPI1->CR2 = ${toHex32(cr2Target)}`,
      },
      detail: {
        vi:
          config.fault === 'modf'
            ? 'SSOE=0 (chế độ multi-master): chân NSS giám sát xung đột MODF. ERRIE=1 bật ngắt lỗi.'
            : 'SSOE=1 (single-master NSS output), RXNEIE=1 và ERRIE=1 đã được kích hoạt.',
        en:
          config.fault === 'modf'
            ? 'SSOE=0 (multi-master): external NSS input monitors MODF. ERRIE=1 enables error IRQ.'
            : 'SSOE=1 (single-master NSS output), RXNEIE=1, and ERRIE=1 enabled.',
      },
    });
  }

  // 3. INIT CR1 (3 ticks)
  startPhase('init_cr1', { vi: 'Ghi CR1', en: 'Write CR1' }, 'CR1', '#8b5cf6');
  pushEvent(
    'ev_cr1',
    'cpu',
    { vi: `Mode ${mode}`, en: `Mode ${mode}` },
    {
      vi: `CR1=${toHex16(cr1Target)}: MSTR=1, SPE=1, CPOL=${config.cpol}, CPHA=${config.cpha}, PCLK/${prescaler}, ${config.dataBits}-bit, ${config.bitOrder.toUpperCase()}-first.`,
      en: `CR1=${toHex16(cr1Target)}: MSTR=1, SPE=1, CPOL=${config.cpol}, CPHA=${config.cpha}, PCLK/${prescaler}, ${config.dataBits}-bit, ${config.bitOrder.toUpperCase()}-first.`,
    },
    'CR1',
    `0 → ${toHex16(cr1Target)}`,
  );
  for (let i = 0; i < 3; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) regs = { ...regs, CR1: cr1Target };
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
        paddr: 0x00,
        pwdata: cr1Target,
        prdata: 0,
      },
      clkGen: makeClkState(idleSck, false),
      shift: {
        state: 'ST_IDLE',
        txShift: 0,
        rxShift: 0,
        bitIndex: -1,
        sampledCount: 0,
        frameIndex: 1,
        activeBitLabel: 'IDLE',
        txLoad: 0,
        rxValid: 0,
        bsy: 0,
        modf: 0,
      },
      slave: { txShift: rxWord1, rxShift: 0, sampledCount: 0 },
      pins: { sck: idleSck, nssN: 1, nssIn: 1, mosi: 0, miso: 0, sampleArrow: null },
      activeWires: i >= 1 ? ['apb_bus', 'regs_to_clkgen'] : ['apb_bus'],
      activeBlocks: i >= 1 ? ['cpu_apb', 'spi_regs', 'spi_clkgen'] : ['cpu_apb', 'spi_regs'],
      cDriverRange: C_LINES.cr1,
      hdlFocus: i >= 2 ? HDL_RANGES.clkgenIdle : HDL_RANGES.regsApbWr,
      headline: {
        vi: `CPU bật SPI1: Mode ${mode}, PCLK/${prescaler}, ${config.dataBits}-bit ${config.bitOrder.toUpperCase()}`,
        en: `CPU enables SPI1: Mode ${mode}, PCLK/${prescaler}, ${config.dataBits}-bit ${config.bitOrder.toUpperCase()}`,
      },
      detail: {
        vi: `CPOL=${config.cpol} → SCK rảnh ở mức ${idleSck}. CPHA=${config.cpha} → lấy mẫu ở cạnh ${config.cpha === 0 ? 'đầu (leading)' : 'sau (trailing)'}.`,
        en: `CPOL=${config.cpol} → SCK idles ${idleSck}. CPHA=${config.cpha} → sample on ${config.cpha === 0 ? 'leading' : 'trailing'} edge.`,
      },
    });
  }

  // 4. CPU WRITE DR -> TX_BUF (3 ticks)
  startPhase('cpu_wr_dr', { vi: 'CPU→DR', en: 'CPU→DR' }, 'WR DR', '#0ea5e9');
  pushEvent(
    'ev_wr_dr',
    'cpu',
    { vi: `DR←${toHexData(txWord1, config.dataBits)}`, en: `DR←${toHexData(txWord1, config.dataBits)}` },
    {
      vi: `CPU ghi ${toHexData(txWord1, config.dataBits)} vào TX_BUF → SR.TXE: 1→0, SR.BSY: 0→1.`,
      en: `CPU writes ${toHexData(txWord1, config.dataBits)} into TX_BUF → SR.TXE: 1→0, SR.BSY: 0→1.`,
    },
    'DR',
    `TXE=0 BSY=1`,
  );
  for (let i = 0; i < 3; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) {
      regs = {
        ...regs,
        TX_BUF: txWord1,
        DR: txWord1,
        SR: (regs.SR & ~SPI_SR_TXE) | SPI_SR_BSY,
      };
    }
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'DR',
      registerAccess: 'cpu_write',
      apb: {
        active: true,
        psel: 1,
        penable: i >= 1 ? 1 : 0,
        pwrite: 1,
        paddr: 0x0c,
        pwdata: txWord1,
        prdata: 0,
      },
      clkGen: makeClkState(idleSck, false),
      shift: {
        state: 'ST_IDLE',
        txShift: masterTxShift,
        rxShift: masterRxShift,
        bitIndex: -1,
        sampledCount: 0,
        frameIndex: 1,
        activeBitLabel: 'LOAD',
        txLoad: i >= 2 ? 1 : 0,
        rxValid: 0,
        bsy: i >= 1 ? 1 : 0,
        modf: 0,
      },
      slave: { txShift: slaveTxShift, rxShift: slaveRxShift, sampledCount: 0 },
      pins: { sck: idleSck, nssN: 1, nssIn: 1, mosi: 0, miso: 0, sampleArrow: null },
      activeWires: i >= 2 ? ['apb_bus', 'regs_to_shift_tx'] : ['apb_bus'],
      activeBlocks: i >= 2 ? ['cpu_apb', 'spi_regs', 'spi_shift'] : ['cpu_apb', 'spi_regs'],
      cDriverRange: C_LINES.writeDr,
      hdlFocus: HDL_RANGES.regsApbWr,
      headline: {
        vi: `CPU ghi DR = ${toHexData(txWord1, config.dataBits)} → TX_BUF`,
        en: `CPU writes DR = ${toHexData(txWord1, config.dataBits)} → TX_BUF`,
      },
      detail: {
        vi: 'Ghi vào offset 0x0C nạp TX_BUF (không ảnh hưởng RX_BUF). Phần cứng xóa SR.TXE=0 và bật SR.BSY=1.',
        en: 'Writing offset 0x0C targets TX_BUF (leaving RX_BUF intact). Hardware clears SR.TXE=0 and asserts SR.BSY=1.',
      },
    });
  }

  // 5. TX_BUF -> Shift Register (3 ticks)
  startPhase('load_shift', { vi: 'Nạp Shift', en: 'Load Shift' }, 'LOAD', '#06b6d4');
  pushEvent(
    'ev_load',
    'tx',
    { vi: 'TXE=1', en: 'TXE=1' },
    {
      vi: `TX_BUF nạp ${toHexData(txWord1, config.dataBits)} vào tx_shift_q → SR.TXE quay lại 1 (BSY vẫn = 1).`,
      en: `TX_BUF loads ${toHexData(txWord1, config.dataBits)} into tx_shift_q → SR.TXE returns to 1 (BSY stays 1).`,
    },
    'SR',
    'TXE: 0→1',
  );
  for (let i = 0; i < 3; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) {
      masterTxShift = txWord1;
      masterRxShift = 0;
      slaveTxShift = rxWord1;
      slaveRxShift = 0;
      regs = { ...regs, SR: regs.SR | SPI_SR_TXE };
    }
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'SR',
      registerAccess: 'hw_tx',
      apb: idleApb,
      clkGen: makeClkState(idleSck, false),
      shift: {
        state: 'ST_IDLE',
        txShift: masterTxShift,
        rxShift: masterRxShift,
        bitIndex: -1,
        sampledCount: 0,
        frameIndex: 1,
        activeBitLabel: 'LATCH',
        txLoad: i === 0 ? 1 : 0,
        rxValid: 0,
        bsy: 1,
        modf: 0,
      },
      slave: { txShift: slaveTxShift, rxShift: slaveRxShift, sampledCount: 0 },
      pins: { sck: idleSck, nssN: 1, nssIn: 1, mosi: 0, miso: 0, sampleArrow: null },
      activeWires: ['regs_to_shift_tx', 'shift_to_regs_status'],
      activeBlocks: ['spi_regs', 'spi_shift'],
      cDriverRange: C_LINES.loadShift,
      hdlFocus: i === 1 ? HDL_RANGES.regsTxLoad : HDL_RANGES.shiftLoad,
      headline: {
        vi: `Nạp ${toHexData(txWord1, config.dataBits)} vào TX Shift Register → TXE=1`,
        en: `Loaded ${toHexData(txWord1, config.dataBits)} into TX Shift Register → TXE=1`,
      },
      detail: {
        vi: 'Kiến trúc double-buffer cho phép CPU chuẩn bị word tiếp theo ngay khi khung hiện tại bắt đầu dịch.',
        en: 'Double-buffering lets the CPU stage the next word as soon as the current frame enters the shift register.',
      },
    });
  }

  // Helper to run one full-duplex frame
  const runFrame = (
    frameIndex: 1 | 2,
    txWord: number,
    rxWord: number,
    ticksPerBit: number,
    phasePrefix: string,
    abortForModf: boolean,
  ) => {
    const halfBit = Math.floor(ticksPerBit / 2);

    // NSS Setup (3 ticks for frame 1, 2 ticks for frame 2)
    const setupTicks = frameIndex === 1 ? 3 : 2;
    startPhase(
      `${phasePrefix}nss_setup`,
      { vi: 'Kéo NSS=0', en: 'NSS Setup' },
      'NSS↓',
      '#f97316',
    );
    if (config.cpha === 0) {
      mosiPin = getTxBitAt(txWord, 0, config.dataBits, config.bitOrder);
      misoPin = getTxBitAt(rxWord, 0, config.dataBits, config.bitOrder);
    }
    for (let i = 0; i < setupTicks; i++) {
      const prev = cloneRegs(regs);
      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: 'SR',
        registerAccess: 'none',
        apb: idleApb,
        clkGen: makeClkState(idleSck, false),
        shift: {
          state: 'ST_SETUP',
          txShift: masterTxShift,
          rxShift: masterRxShift,
          bitIndex: -1,
          sampledCount: 0,
          frameIndex,
          activeBitLabel: config.cpha === 0 ? 'PRE-B0' : 'NSS=0',
          txLoad: 0,
          rxValid: 0,
          bsy: 1,
          modf: 0,
        },
        slave: { txShift: slaveTxShift, rxShift: slaveRxShift, sampledCount: 0 },
        pins: { sck: idleSck, nssN: 0, nssIn: 1, mosi: mosiPin, miso: misoPin, sampleArrow: null },
        activeWires: config.cpha === 0 ? ['nss_line', 'mosi_line', 'miso_line'] : ['nss_line'],
        activeBlocks: ['spi_shift', 'spi_slave_model'],
        cDriverRange: C_LINES.shifting,
        hdlFocus: HDL_RANGES.shiftSetup,
        headline: {
          vi: `Khung ${frameIndex}: Kéo NSS=0 (chọn Slave)${config.cpha === 0 ? ' & đặt sẵn bit đầu' : ''}`,
          en: `Frame ${frameIndex}: Assert NSS=0${config.cpha === 0 ? ' & pre-drive first bit' : ''}`,
        },
        detail: {
          vi:
            config.cpha === 0
              ? `CPHA=0: MOSI=${mosiPin} và MISO=${misoPin} phải ổn định trước cạnh clock đầu tiên.`
              : 'CPHA=1: đường dữ liệu chờ cạnh clock đầu tiên (leading edge) mới bắt đầu dịch bit.',
          en:
            config.cpha === 0
              ? `CPHA=0: MOSI=${mosiPin} and MISO=${misoPin} stabilize prior to the first SCK edge.`
              : 'CPHA=1: data lines wait for the leading SCK edge before shifting the first bit.',
        },
      });
    }

    // If MODF fault: trigger right after NSS setup (external master pulls nss_n_i low!)
    if (abortForModf) {
      startPhase('modf_fault', { vi: 'Lỗi MODF', en: 'MODF Fault' }, 'MODF!', '#e11d48');
      pushEvent(
        'ev_modf',
        'error',
        { vi: 'MODF!', en: 'MODF!' },
        {
          vi: 'Chân NSS ngoài bị kéo LOW khi MSTR=1 & SSOE=0 → SR.MODF=1, tự xóa MSTR=0, SPE=0, irq_o=1!',
          en: 'External NSS pulled LOW while MSTR=1 & SSOE=0 → SR.MODF=1, MSTR=0, SPE=0, irq_o=1!',
        },
        'SR',
        'MODF=1',
      );
      for (let i = 0; i < 6; i++) {
        const prev = cloneRegs(regs);
        if (i === 1) {
          regs = {
            ...regs,
            CR1: regs.CR1 & ~(SPI_CR1_MSTR | SPI_CR1_SPE),
            SR: (regs.SR | SPI_SR_MODF) & ~SPI_SR_BSY,
          };
        }
        pushSnap({
          regs: cloneRegs(regs),
          prevRegs: prev,
          activeRegister: i === 1 ? 'CR1' : 'SR',
          registerAccess: 'hw_fault',
          apb: idleApb,
          clkGen: makeClkState(idleSck, false),
          shift: {
            state: 'ST_IDLE',
            txShift: masterTxShift,
            rxShift: masterRxShift,
            bitIndex: -1,
            sampledCount: 0,
            frameIndex: 1,
            activeBitLabel: 'MODF!',
            txLoad: 0,
            rxValid: 0,
            bsy: i === 0 ? 1 : 0,
            modf: 1,
          },
          slave: { txShift: slaveTxShift, rxShift: slaveRxShift, sampledCount: 0 },
          pins: { sck: idleSck, nssN: 1, nssIn: 0, mosi: mosiPin, miso: misoPin, sampleArrow: null },
          activeWires: ['nss_line', 'shift_to_regs_status', 'irq_line'],
          activeBlocks: ['cpu_apb', 'spi_regs', 'spi_shift'],
          cDriverRange: C_LINES.modf,
          hdlFocus: i <= 1 ? HDL_RANGES.shiftModf : HDL_RANGES.regsModf,
          headline: {
            vi: 'CẢNH BÁO MODF: Xung đột Master trên chân NSS!',
            en: 'MODE FAULT (MODF): External NSS collision!',
          },
          detail: {
            vi: 'SSOE=0 nên nss_n_i bị kéo LOW kích lỗi phần cứng: SR.MODF=1, CR1.MSTR=0, CR1.SPE=0, irq_o=1.',
            en: 'With SSOE=0, nss_n_i driven LOW triggers hardware abort: SR.MODF=1, CR1.MSTR=0, CR1.SPE=0, irq_o=1.',
          },
        });
      }
      return;
    }

    // Shift all dataBits bits
    let sampledCount = 0;
    for (let k = 0; k < config.dataBits; k++) {
      const bitPos = config.bitOrder === 'msb' ? config.dataBits - 1 - k : k;
      const bitLabel = `B${bitPos}`;
      const txBit = getTxBitAt(txWord, k, config.dataBits, config.bitOrder);
      const rxBit = getTxBitAt(rxWord, k, config.dataBits, config.bitOrder);
      const phaseColor = k % 2 === 0 ? '#ea580c' : '#d97706';

      startPhase(
        `${phasePrefix}b${k}`,
        { vi: `Bit ${bitPos}`, en: `Bit ${bitPos}` },
        frameIndex === 1 ? `b${bitPos}` : `2·b${bitPos}`,
        phaseColor,
      );

      for (let sub = 0; sub < ticksPerBit; sub++) {
        const prev = cloneRegs(regs);
        const isLeadingEdge = sub === 0;
        const isTrailingEdge = sub === halfBit;
        const sckLevel: 0 | 1 = sub < halfBit ? activeSck : idleSck;
        const isSamplingEdge = config.cpha === 0 ? isLeadingEdge : isTrailingEdge;
        const isShiftingEdge = config.cpha === 0 ? isTrailingEdge : isLeadingEdge;

        // Apply shift/sample transitions on the exact edge
        if (config.cpha === 1 && isLeadingEdge) {
          // CPHA=1: drive current bit onto MOSI/MISO on leading edge
          mosiPin = txBit;
          misoPin = rxBit;
        }

        if (isSamplingEdge) {
          masterRxShift = shiftInStep(masterRxShift, misoPin, config.dataBits, config.bitOrder);
          slaveRxShift = shiftInStep(slaveRxShift, mosiPin, config.dataBits, config.bitOrder);
          sampledCount = k + 1;
        }

        if (config.cpha === 0 && isTrailingEdge) {
          // CPHA=0: shift register & present next bit on trailing edge
          masterTxShift = shiftOutStep(masterTxShift, config.dataBits, config.bitOrder);
          slaveTxShift = shiftOutStep(slaveTxShift, config.dataBits, config.bitOrder);
          if (k + 1 < config.dataBits) {
            mosiPin = getTxBitAt(txWord, k + 1, config.dataBits, config.bitOrder);
            misoPin = getTxBitAt(rxWord, k + 1, config.dataBits, config.bitOrder);
          }
        }

        if (config.cpha === 1 && isTrailingEdge) {
          // Shift internal TX shift registers after sampling edge completes
          masterTxShift = shiftOutStep(masterTxShift, config.dataBits, config.bitOrder);
          slaveTxShift = shiftOutStep(slaveTxShift, config.dataBits, config.bitOrder);
        }

        const sampleArrow: 'rise' | 'fall' | null = isSamplingEdge
          ? sckLevel === 1
            ? 'rise'
            : 'fall'
          : null;

        const wires: SpiWireId[] = ['clkgen_to_shift', 'sck_line', 'nss_line', 'mosi_line', 'miso_line'];
        if (regs.SR & SPI_SR_RXNE) wires.push('irq_line');

        const blocks: SpiBlockId[] = ['spi_clkgen', 'spi_shift', 'spi_slave_model'];
        if (regs.SR & SPI_SR_RXNE) blocks.push('spi_regs');

        const edgeDescVi = isSamplingEdge
          ? `Cạnh LẤY MẪU (${sckLevel === 1 ? '↑' : '↓'}): chốt MISO=${misoPin}, Slave chốt MOSI=${mosiPin}.`
          : isShiftingEdge
            ? `Cạnh DỊCH (${sckLevel === 1 ? '↑' : '↓'}): chuẩn bị bit MOSI=${mosiPin} / MISO=${misoPin}.`
            : `Song công: Master→MOSI(${mosiPin}), Slave→MISO(${misoPin}) (${sampledCount}/${config.dataBits} bit).`;

        const edgeDescEn = isSamplingEdge
          ? `SAMPLE edge (${sckLevel === 1 ? '↑' : '↓'}): latches MISO=${misoPin}, Slave latches MOSI=${mosiPin}.`
          : isShiftingEdge
            ? `SHIFT edge (${sckLevel === 1 ? '↑' : '↓'}): drives MOSI=${mosiPin} / MISO=${misoPin}.`
            : `Full-duplex: Master→MOSI(${mosiPin}), Slave→MISO(${misoPin}) (${sampledCount}/${config.dataBits} bits).`;

        pushSnap({
          regs: cloneRegs(regs),
          prevRegs: prev,
          activeRegister: 'SR',
          registerAccess: 'none',
          apb: idleApb,
          clkGen: makeClkState(
            sckLevel,
            true,
            isLeadingEdge,
            isTrailingEdge,
            isSamplingEdge,
            isShiftingEdge,
          ),
          shift: {
            state: 'ST_SHIFT',
            txShift: masterTxShift,
            rxShift: masterRxShift,
            bitIndex: k,
            sampledCount,
            frameIndex,
            activeBitLabel: `${bitLabel}:${mosiPin}/${misoPin}`,
            txLoad: 0,
            rxValid: 0,
            bsy: 1,
            modf: 0,
          },
          slave: {
            txShift: slaveTxShift,
            rxShift: slaveRxShift,
            sampledCount,
          },
          pins: {
            sck: sckLevel,
            nssN: 0,
            nssIn: 1,
            mosi: mosiPin,
            miso: misoPin,
            sampleArrow,
          },
          activeWires: wires,
          activeBlocks: blocks,
          cDriverRange: C_LINES.shifting,
          hdlFocus: isSamplingEdge
            ? HDL_RANGES.shiftSample
            : isShiftingEdge
              ? HDL_RANGES.clkgenEdge
              : HDL_RANGES.shiftOut,
          headline: {
            vi: `Khung ${frameIndex} · ${bitLabel} (${config.bitOrder.toUpperCase()}) · MOSI=${mosiPin} / MISO=${misoPin}`,
            en: `Frame ${frameIndex} · ${bitLabel} (${config.bitOrder.toUpperCase()}) · MOSI=${mosiPin} / MISO=${misoPin}`,
          },
          detail: { vi: edgeDescVi, en: edgeDescEn },
        });
        frameTickCursor += frameIndex === 1 ? 1 : 0;
      }
    }

    // Frame complete -> RX Latch (and NSS release)
    const isOverrun = frameIndex === 2 && (regs.SR & SPI_SR_RXNE) !== 0;
    startPhase(
      isOverrun ? 'ovr_fault' : `${phasePrefix}rx_latch`,
      isOverrun ? { vi: 'Lỗi OVR!', en: 'OVR Fault!' } : { vi: 'Chốt RX_BUF', en: 'RX Latch' },
      isOverrun ? 'OVR!' : 'RXNE',
      isOverrun ? '#e11d48' : '#059669',
    );
    if (isOverrun) {
      pushEvent(
        'ev_ovr',
        'error',
        { vi: 'OVR!', en: 'OVR!' },
        {
          vi: `Khung 2 hoàn tất khi RXNE vẫn =1 (CPU chưa đọc DR)! SR.OVR=1, giữ nguyên RX_BUF=${toHexData(regs.RX_BUF, config.dataBits)}, irq_o=1.`,
          en: `Frame 2 arrived while RXNE=1! SR.OVR=1, unread RX_BUF=${toHexData(regs.RX_BUF, config.dataBits)} preserved, irq_o=1.`,
        },
        'SR',
        'OVR=1',
      );
    } else {
      pushEvent(
        `ev_rx_valid_${frameIndex}`,
        'rx',
        { vi: `RX=${toHexData(rxWord, config.dataBits)}`, en: `RX=${toHexData(rxWord, config.dataBits)}` },
        {
          vi: `Chốt rx_shift_q=${toHexData(rxWord, config.dataBits)} vào RX_BUF → SR.RXNE=1, irq_o=1.`,
          en: `Latches rx_shift_q=${toHexData(rxWord, config.dataBits)} into RX_BUF → SR.RXNE=1, irq_o=1.`,
        },
        'DR',
        `RXNE=1`,
      );
    }

    const latchTicks = isOverrun ? 5 : 4;
    for (let i = 0; i < latchTicks; i++) {
      const prev = cloneRegs(regs);
      const releaseNss = !(config.fault === 'ovr' && frameIndex === 1) || i >= 2;
      if (i === 1) {
        if (isOverrun) {
          regs = {
            ...regs,
            SR: (regs.SR | SPI_SR_OVR | SPI_SR_RXNE) & ~SPI_SR_BSY,
          };
        } else {
          regs = {
            ...regs,
            RX_BUF: masterRxShift,
            DR: masterRxShift,
            SR: (regs.SR | SPI_SR_RXNE) & (config.fault === 'ovr' ? ~0 : ~SPI_SR_BSY),
          };
        }
      }
      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: isOverrun ? 'SR' : 'DR',
        registerAccess: isOverrun ? 'hw_fault' : 'hw_rx',
        apb: idleApb,
        clkGen: makeClkState(idleSck, false),
        shift: {
          state: 'ST_HOLD',
          txShift: masterTxShift,
          rxShift: masterRxShift,
          bitIndex: -1,
          sampledCount: config.dataBits,
          frameIndex,
          activeBitLabel: isOverrun ? 'OVR!' : 'DONE',
          txLoad: 0,
          rxValid: i === 0 ? 1 : 0,
          bsy: config.fault === 'ovr' && frameIndex === 1 ? 1 : 0,
          modf: 0,
        },
        slave: { txShift: slaveTxShift, rxShift: slaveRxShift, sampledCount: config.dataBits },
        pins: {
          sck: idleSck,
          nssN: releaseNss ? 1 : 0,
          nssIn: 1,
          mosi: mosiPin,
          miso: misoPin,
          sampleArrow: null,
        },
        activeWires: ['shift_to_regs_rx', 'shift_to_regs_status', 'irq_line'],
        activeBlocks: ['cpu_apb', 'spi_regs', 'spi_shift'],
        cDriverRange: C_LINES.rxLatch,
        hdlFocus: i === 0 ? HDL_RANGES.shiftHold : HDL_RANGES.regsRxLatch,
        headline: isOverrun
          ? {
              vi: `LỖI TRÀN OVR: Khung 2 (${toHexData(rxWord, config.dataBits)}) bị bỏ qua!`,
              en: `OVERRUN ERROR (OVR): Frame 2 (${toHexData(rxWord, config.dataBits)}) discarded!`,
            }
          : {
              vi: `Chốt RX_BUF = ${toHexData(masterRxShift, config.dataBits)} · SR.RXNE=1, irq_o=1`,
              en: `Latched RX_BUF = ${toHexData(masterRxShift, config.dataBits)} · SR.RXNE=1, irq_o=1`,
            },
        detail: isOverrun
          ? {
              vi: `CPU chưa đọc DR nên RXNE vẫn =1. Phần cứng bật SR.OVR=1 và giữ nguyên RX_BUF=${toHexData(regs.RX_BUF, config.dataBits)}.`,
              en: `CPU did not read DR while RXNE=1. Hardware sets SR.OVR=1 and preserves RX_BUF=${toHexData(regs.RX_BUF, config.dataBits)}.`,
            }
          : {
              vi: `Thu xong ${config.dataBits} bit song công: Slave nhận ${toHexData(slaveRxShift, config.dataBits)}, Master chốt ${toHexData(masterRxShift, config.dataBits)} vào RX_BUF.`,
              en: `Completed ${config.dataBits}-bit full-duplex: Slave got ${toHexData(slaveRxShift, config.dataBits)}, Master latched ${toHexData(masterRxShift, config.dataBits)}.`,
            },
      });
    }
  };

  // Run Frame 1
  runFrame(1, txWord1, rxWord1, SPI_TICKS_PER_BIT, '', config.fault === 'modf');

  // If OVR fault: load Frame 2 WITHOUT CPU reading DR, then run compact Frame 2
  if (config.fault === 'ovr') {
    startPhase('ovr_reload', { vi: 'Ghi khung 2', en: 'Frame 2 Load' }, 'DR#2', '#f59e0b');
    pushEvent(
      'ev_ovr_load',
      'tx',
      { vi: 'DR#2', en: 'DR#2' },
      {
        vi: `CPU bỏ qua chưa đọc DR (RXNE=1), ghi tiếp khung 2 (${toHexData(txWord2, config.dataBits)}) → nguy cơ OVR!`,
        en: `CPU skips reading DR (RXNE=1) and writes Frame 2 (${toHexData(txWord2, config.dataBits)}) → OVR imminent!`,
      },
      'DR',
      `TX=${toHexData(txWord2, config.dataBits)}`,
    );
    for (let i = 0; i < 3; i++) {
      const prev = cloneRegs(regs);
      if (i === 1) {
        masterTxShift = txWord2;
        masterRxShift = 0;
        slaveTxShift = rxWord2;
        slaveRxShift = 0;
        regs = { ...regs, TX_BUF: txWord2, DR: txWord2, SR: regs.SR | SPI_SR_BSY };
      }
      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: 'DR',
        registerAccess: 'cpu_write',
        apb: {
          active: true,
          psel: 1,
          penable: i >= 1 ? 1 : 0,
          pwrite: 1,
          paddr: 0x0c,
          pwdata: txWord2,
          prdata: 0,
        },
        clkGen: makeClkState(idleSck, false),
        shift: {
          state: 'ST_IDLE',
          txShift: masterTxShift,
          rxShift: masterRxShift,
          bitIndex: -1,
          sampledCount: 0,
          frameIndex: 2,
          activeBitLabel: 'LOAD#2',
          txLoad: 1,
          rxValid: 0,
          bsy: 1,
          modf: 0,
        },
        slave: { txShift: slaveTxShift, rxShift: slaveRxShift, sampledCount: 0 },
        pins: { sck: idleSck, nssN: 1, nssIn: 1, mosi: mosiPin, miso: misoPin, sampleArrow: null },
        activeWires: ['apb_bus', 'regs_to_shift_tx', 'irq_line'],
        activeBlocks: ['cpu_apb', 'spi_regs', 'spi_shift'],
        cDriverRange: C_LINES.writeDr,
        hdlFocus: HDL_RANGES.regsApbWr,
        headline: {
          vi: `Khung 2 (${toHexData(txWord2, config.dataBits)}) nạp khi RXNE vẫn =1!`,
          en: `Frame 2 (${toHexData(txWord2, config.dataBits)}) loaded while RXNE is still 1!`,
        },
        detail: {
          vi: `CPU chưa đọc RX_BUF=${toHexData(regs.RX_BUF, config.dataBits)} của khung 1 trước khi khung 2 bắt đầu.`,
          en: `CPU has not read Frame 1's RX_BUF=${toHexData(regs.RX_BUF, config.dataBits)} before Frame 2 begins.`,
        },
      });
    }
    runFrame(2, txWord2, rxWord2, 4, 'f2_', false);
  }

  // Normal CPU Read DR (clears RXNE & IRQ)
  if (config.fault === 'none') {
    startPhase('cpu_rd_dr', { vi: 'CPU←DR', en: 'CPU←DR' }, 'RD DR', '#10b981');
    pushEvent(
      'ev_rd_dr',
      'cpu',
      { vi: `RD ${toHexData(regs.RX_BUF, config.dataBits)}`, en: `RD ${toHexData(regs.RX_BUF, config.dataBits)}` },
      {
        vi: `CPU đọc DR (RX_BUF) = ${toHexData(regs.RX_BUF, config.dataBits)} → xóa SR.RXNE=0, irq_o=0.`,
        en: `CPU reads DR (RX_BUF) = ${toHexData(regs.RX_BUF, config.dataBits)} → clears SR.RXNE=0, irq_o=0.`,
      },
      'DR',
      'RXNE: 1→0',
    );
    for (let i = 0; i < 4; i++) {
      const prev = cloneRegs(regs);
      const rdVal = regs.RX_BUF;
      if (i === 1) {
        regs = { ...regs, DR: rdVal, SR: regs.SR & ~SPI_SR_RXNE };
      }
      pushSnap({
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: 'DR',
        registerAccess: 'cpu_read',
        apb: {
          active: true,
          psel: 1,
          penable: i >= 1 ? 1 : 0,
          pwrite: 0,
          paddr: 0x0c,
          pwdata: 0,
          prdata: rdVal,
        },
        clkGen: makeClkState(idleSck, false),
        shift: {
          state: 'ST_IDLE',
          txShift: masterTxShift,
          rxShift: masterRxShift,
          bitIndex: -1,
          sampledCount: config.dataBits,
          frameIndex: 1,
          activeBitLabel: 'IDLE',
          txLoad: 0,
          rxValid: 0,
          bsy: 0,
          modf: 0,
        },
        slave: { txShift: slaveTxShift, rxShift: slaveRxShift, sampledCount: config.dataBits },
        pins: { sck: idleSck, nssN: 1, nssIn: 1, mosi: mosiPin, miso: misoPin, sampleArrow: null },
        activeWires: ['apb_prdata'],
        activeBlocks: ['cpu_apb', 'spi_regs'],
        cDriverRange: C_LINES.readDr,
        hdlFocus: HDL_RANGES.regsApbRd,
        headline: {
          vi: `CPU đọc DR = ${toHexData(rdVal, config.dataBits)} → xóa RXNE & IRQ`,
          en: `CPU reads DR = ${toHexData(rdVal, config.dataBits)} → clears RXNE & IRQ`,
        },
        detail: {
          vi: 'Đọc offset 0x0C trả về RX_BUF (tách biệt TX_BUF), phần cứng tự hạ SR.RXNE=0 và ngắt irq_o=0.',
          en: 'Reading offset 0x0C returns RX_BUF (independent of TX_BUF), clearing SR.RXNE=0 and irq_o=0.',
        },
      });
    }
  }

  // Final DONE summary frame (2 ticks)
  startPhase('done', { vi: 'Hoàn tất', en: 'Done' }, 'DONE', '#475569');
  for (let i = 0; i < 2; i++) {
    const prev = cloneRegs(regs);
    pushSnap({
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'SR',
      registerAccess: 'none',
      apb: idleApb,
      clkGen: makeClkState(idleSck, false),
      shift: {
        state: 'ST_IDLE',
        txShift: masterTxShift,
        rxShift: masterRxShift,
        bitIndex: -1,
        sampledCount: config.fault === 'modf' ? 0 : config.dataBits,
        frameIndex: config.fault === 'ovr' ? 2 : 1,
        activeBitLabel: config.fault === 'none' ? 'DONE' : config.fault.toUpperCase(),
        txLoad: 0,
        rxValid: 0,
        bsy: 0,
        modf: config.fault === 'modf' ? 1 : 0,
      },
      slave: {
        txShift: slaveTxShift,
        rxShift: slaveRxShift,
        sampledCount: config.fault === 'modf' ? 0 : config.dataBits,
      },
      pins: {
        sck: idleSck,
        nssN: 1,
        nssIn: config.fault === 'modf' ? 0 : 1,
        mosi: mosiPin,
        miso: misoPin,
        sampleArrow: null,
      },
      activeWires: config.fault === 'none' ? [] : ['irq_line'],
      activeBlocks: config.fault === 'none' ? [] : ['cpu_apb', 'spi_regs'],
      cDriverRange:
        config.fault === 'modf'
          ? C_LINES.modf
          : config.fault === 'ovr'
            ? C_LINES.rxLatch
            : C_LINES.readDr,
      hdlFocus:
        config.fault === 'modf'
          ? HDL_RANGES.regsModf
          : config.fault === 'ovr'
            ? HDL_RANGES.regsRxLatch
            : HDL_RANGES.regsApbRd,
      headline:
        config.fault === 'none'
          ? {
              vi: `Hoàn tất song công Mode ${mode}: TX=${toHexData(txWord1, config.dataBits)} ↔ RX=${toHexData(rxWord1, config.dataBits)}`,
              en: `Mode ${mode} Full-Duplex Complete: TX=${toHexData(txWord1, config.dataBits)} ↔ RX=${toHexData(rxWord1, config.dataBits)}`,
            }
          : config.fault === 'ovr'
            ? {
                vi: `Kết thúc với lỗi OVR: RX_BUF giữ ${toHexData(regs.RX_BUF, config.dataBits)}, irq_o=1`,
                en: `Finished with OVR Fault: RX_BUF holds ${toHexData(regs.RX_BUF, config.dataBits)}, irq_o=1`,
              }
            : {
                vi: 'Kết thúc với lỗi MODF: MSTR=0, SPE=0, irq_o=1',
                en: 'Finished with MODF Fault: MSTR=0, SPE=0, irq_o=1',
              },
      detail:
        config.fault === 'none'
          ? {
              vi: `Tất cả ${config.dataBits} bit đã trao đổi chính xác theo thứ tự ${config.bitOrder.toUpperCase()}-first, NSS=1, SCK rảnh ở mức ${idleSck}.`,
              en: `All ${config.dataBits} bits exchanged ${config.bitOrder.toUpperCase()}-first; NSS=1, SCK idle at ${idleSck}.`,
            }
          : config.fault === 'ovr'
            ? {
                vi: 'Cần đọc DR trước khi khung mới đến để tránh mất dữ liệu và lỗi Overrun.',
                en: 'Read DR before the next frame arrives to prevent data loss and Overrun.',
              }
            : {
                vi: 'Khi có multi-master, đặt SSM=1/SSI=1 hoặc SSOE=1 để tránh xung đột NSS ngoài.',
                en: 'In single-master designs, set SSOE=1 or SSM=1/SSI=1 to prevent spurious MODF.',
              },
    });
  }

  closePhase();

  return {
    config,
    mode,
    prescaler,
    ticksPerBit: SPI_TICKS_PER_BIT,
    snapshots,
    phases,
    events,
  };
}
