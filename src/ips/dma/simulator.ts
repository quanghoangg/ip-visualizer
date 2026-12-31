import type { BiText } from '../../platform/i18n';
import type { PhaseSpan, SimEvent } from '../../platform/types';
import { C_DRIVER_CODE, DMA_HDL_MODULES, findLineRange, type LineRange } from './hdl';
import type { DmaHdlModuleId } from './ports';
import {
  DMA_CCR_CIRC,
  DMA_CCR_DIR,
  DMA_CCR_EN,
  DMA_CCR_HTIE,
  DMA_CCR_MEM2MEM,
  DMA_CCR_MINC,
  DMA_CCR_MSIZE_SHIFT,
  DMA_CCR_PINC,
  DMA_CCR_PL_SHIFT,
  DMA_CCR_PSIZE_SHIFT,
  DMA_CCR_TCIE,
  DMA_CCR_TEIE,
  DMA_DEFAULT_CMAR_SRAM,
  DMA_DEFAULT_CPAR_M2M_SRC,
  DMA_DEFAULT_CPAR_PERIPH,
  DMA_IFCR_CGIF1,
  DMA_IFCR_CHTIF1,
  DMA_IFCR_CTCIF1,
  DMA_IFCR_CTEIF1,
  DMA_ISR_GIF1,
  DMA_ISR_HTIF1,
  DMA_ISR_TCIF1,
  DMA_ISR_TEIF1,
  formatWidthHex,
  toHex16,
  toHex32,
  widthBitsToHsize,
  widthBitsToSizeCode,
  type DmaRegisterId,
} from './registers';

export type DmaDirection = 'm2p' | 'p2m' | 'm2m';
export type DmaBeats = 4 | 8;
export type DmaWidthBits = 8 | 16 | 32;
export type DmaFault = 'none' | 'te';
export type DmaAhbState =
  | 'ST_IDLE'
  | 'ST_RD_ADDR'
  | 'ST_RD_DATA'
  | 'ST_WR_ADDR'
  | 'ST_WR_DATA'
  | 'ST_ERR';
export type RegisterAccessKind =
  | 'none'
  | 'cpu_write'
  | 'cpu_read'
  | 'hw_dma'
  | 'hw_err'
  | 'reset';

export type DmaWireId =
  | 'cpu_cfg_bus'
  | 'regs_to_arb'
  | 'regs_to_ahb'
  | 'dreq_line'
  | 'arb_grant'
  | 'ahb_to_fifo'
  | 'fifo_to_ahb'
  | 'ahb_rd_bus'
  | 'ahb_wr_bus'
  | 'ahb_err_bus'
  | 'ahb_to_regs'
  | 'irq_line';

export interface DmaSimConfig {
  direction: DmaDirection;
  beats: DmaBeats;
  widthBits: DmaWidthBits;
  minc: boolean;
  pinc: boolean;
  circular: boolean;
  fault: DmaFault;
}

export const DEFAULT_DMA_CONFIG: DmaSimConfig = {
  direction: 'm2p',
  beats: 4,
  widthBits: 32,
  minc: true,
  pinc: false,
  circular: false,
  fault: 'none',
};

export interface DmaFifoEntry {
  slot: number; // 0..3 ring slot
  beat: number; // 1-indexed beat number
  pass: 1 | 2;
  data: number;
  srcAddr: number;
}

export interface DmaRegValues {
  ISR: number;
  IFCR: number;
  CCR1: number;
  CNDTR1: number;
  CPAR1: number;
  CMAR1: number;
}

export interface DmaSnapshot {
  tick: number;
  phaseId: string;
  phaseLabel: BiText;
  beatTime: number; // Beat progress index (float)
  pass: 1 | 2;
  beatIndex: number; // 0-indexed active beat, -1 when outside beats
  cpuIdle: boolean;
  regs: DmaRegValues;
  prevRegs: DmaRegValues;
  activeRegister: DmaRegisterId;
  registerAccess: RegisterAccessKind;
  cfgBusActive: boolean;
  dreq: 0 | 1;
  gnt: 0 | 1;
  ahbState: DmaAhbState;
  htransActive: 0 | 1;
  hwrite: 0 | 1;
  hrespErr: 0 | 1;
  haddr: number;
  hdata: number;
  hsizeLabel: string;
  srcAddr: number;
  dstAddr: number;
  fifoItems: DmaFifoEntry[];
  fifoWrPtr: number;
  fifoRdPtr: number;
  fifoLevel: number;
  irq: 0 | 1;
  activeWires: DmaWireId[];
  cDriverRange: LineRange;
  hdlFocus: {
    moduleId: DmaHdlModuleId;
    range: LineRange;
  };
  headline: BiText;
  detail: BiText;
}

export interface DmaSimulationResult {
  config: DmaSimConfig;
  stepBytes: number;
  totalBytes: number;
  baseCpar: number;
  baseCmar: number;
  snapshots: DmaSnapshot[];
  phases: PhaseSpan[];
  events: SimEvent[];
}

export const TICKS_PER_BEAT = 8;

function cloneRegs(r: DmaRegValues): DmaRegValues {
  return { ...r };
}

function makeBeatData(beatIdx: number, pass: 1 | 2, widthBits: DmaWidthBits): number {
  const n = beatIdx + 1 + (pass === 2 ? 0x10 : 0);
  if (widthBits === 8) return (0x40 + n) & 0xff; // 'A', 'B', ...
  if (widthBits === 16) return (0x1040 + n) & 0xffff;
  return (0xdead0000 + n) >>> 0;
}

function buildCcr1(config: DmaSimConfig): number {
  const sizeCode = widthBitsToSizeCode(config.widthBits);
  let ccr = DMA_CCR_EN | DMA_CCR_TCIE | DMA_CCR_HTIE | DMA_CCR_TEIE;
  ccr |= 0x2 << DMA_CCR_PL_SHIFT; // High priority
  ccr |= sizeCode << DMA_CCR_PSIZE_SHIFT;
  ccr |= sizeCode << DMA_CCR_MSIZE_SHIFT;
  if (config.direction === 'm2p') ccr |= DMA_CCR_DIR;
  if (config.direction === 'm2m') ccr |= DMA_CCR_MEM2MEM;
  if (config.circular) ccr |= DMA_CCR_CIRC;
  if (config.pinc) ccr |= DMA_CCR_PINC;
  if (config.minc) ccr |= DMA_CCR_MINC;
  return ccr >>> 0;
}

function calcIrq(isr: number, ccr1: number): 0 | 1 {
  const tc = (isr & DMA_ISR_TCIF1) !== 0 && (ccr1 & DMA_CCR_TCIE) !== 0;
  const ht = (isr & DMA_ISR_HTIF1) !== 0 && (ccr1 & DMA_CCR_HTIE) !== 0;
  const te = (isr & DMA_ISR_TEIF1) !== 0 && (ccr1 & DMA_CCR_TEIE) !== 0;
  return tc || ht || te ? 1 : 0;
}

const C_LINES = {
  reset: findLineRange(C_DRIVER_CODE, '1. Reset state'),
  cpar: findLineRange(C_DRIVER_CODE, 'DMA1->CPAR1 = cpar'),
  cmar: findLineRange(C_DRIVER_CODE, 'DMA1->CMAR1 = cmar'),
  cndtr: findLineRange(C_DRIVER_CODE, 'DMA1->CNDTR1 = beats'),
  ccr: findLineRange(C_DRIVER_CODE, 'DMA1->CCR1 = ccr'),
  cpuIdle: findLineRange(C_DRIVER_CODE, '6. CPU enters IDLE', '__WFI();'),
  htif: findLineRange(C_DRIVER_CODE, 'Half transfer'),
  tcif: findLineRange(C_DRIVER_CODE, 'Complete (CNDTR1 == 0)'),
  teif: findLineRange(C_DRIVER_CODE, 'AHB HRESP=ERR'),
  ifcr: findLineRange(C_DRIVER_CODE, 'DMA1->IFCR ='),
};

const HDL_RANGES: Record<string, { moduleId: DmaHdlModuleId; range: LineRange }> = {
  regsReset: {
    moduleId: 'dma_regs',
    range: findLineRange(DMA_HDL_MODULES.dma_regs.code, 'if (!hresetn_i) begin', 'teif_q <= 1\'b0;'),
  },
  regsWrite: {
    moduleId: 'dma_regs',
    range: findLineRange(DMA_HDL_MODULES.dma_regs.code, 'if (cfg_sel_i && cfg_write_i)', 'endcase'),
  },
  regsUpdate: {
    moduleId: 'dma_regs',
    range: findLineRange(DMA_HDL_MODULES.dma_regs.code, 'else if (beat_done_i', 'htif_q <= 1\'b1'),
  },
  regsCirc: {
    moduleId: 'dma_regs',
    range: findLineRange(DMA_HDL_MODULES.dma_regs.code, 'if (cndtr_q == 16\'d1)', 'cmar_q  <= cmar_base_q'),
  },
  regsBusErr: {
    moduleId: 'dma_regs',
    range: findLineRange(DMA_HDL_MODULES.dma_regs.code, 'if (bus_err_i) begin', 'Clear EN to halt DMA'),
  },
  arbGrant: {
    moduleId: 'dma_arbiter',
    range: findLineRange(DMA_HDL_MODULES.dma_arbiter.code, 'assign req_pending_d', 'Grant AHB bus'),
  },
  fifoPush: {
    moduleId: 'dma_fifo',
    range: findLineRange(DMA_HDL_MODULES.dma_fifo.code, '2\'b10: begin', 'count_q         <= count_q + 3\'d1'),
  },
  fifoPop: {
    moduleId: 'dma_fifo',
    range: findLineRange(DMA_HDL_MODULES.dma_fifo.code, '2\'b01: begin', 'count_q  <= count_q - 3\'d1'),
  },
  ahbRd: {
    moduleId: 'dma_ahb_master',
    range: findLineRange(DMA_HDL_MODULES.dma_ahb_master.code, 'ST_RD_ADDR: begin', 'ST_WR_ADDR: begin'),
  },
  ahbWr: {
    moduleId: 'dma_ahb_master',
    range: findLineRange(DMA_HDL_MODULES.dma_ahb_master.code, 'ST_WR_ADDR: begin', 'ST_ERR: begin'),
  },
  ahbErr: {
    moduleId: 'dma_ahb_master',
    range: findLineRange(DMA_HDL_MODULES.dma_ahb_master.code, 'ST_ERR: begin', 'default: state_d'),
  },
};

export function simulateDma(config: DmaSimConfig): DmaSimulationResult {
  const stepBytes = config.widthBits / 8;
  const totalBytes = config.beats * stepBytes;
  const baseCpar =
    config.direction === 'm2m' ? DMA_DEFAULT_CPAR_M2M_SRC : DMA_DEFAULT_CPAR_PERIPH;
  const baseCmar = DMA_DEFAULT_CMAR_SRAM;
  const ccrTarget = buildCcr1(config);
  const hsizeLabel = widthBitsToHsize(config.widthBits);
  const isM2m = config.direction === 'm2m';
  const dirLabel =
    config.direction === 'm2p' ? 'M2P' : config.direction === 'p2m' ? 'P2M' : 'M2M';
  const faultBeatIdx = 1; // Beat 2 (1-indexed)

  const snapshots: DmaSnapshot[] = [];
  const phases: PhaseSpan[] = [];
  const events: SimEvent[] = [];

  let regs: DmaRegValues = {
    ISR: 0,
    IFCR: 0,
    CCR1: 0,
    CNDTR1: 0,
    CPAR1: 0,
    CMAR1: 0,
  };

  let fifoItems: DmaFifoEntry[] = [];
  let fifoWrPtr = 0;
  let fifoRdPtr = 0;
  let currentPhase: PhaseSpan | null = null;
  let beatProgress = 0;

  const activeSrc = () => (config.direction === 'm2p' ? regs.CMAR1 : regs.CPAR1);
  const activeDst = () => (config.direction === 'm2p' ? regs.CPAR1 : regs.CMAR1);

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
    opts: Omit<
      DmaSnapshot,
      'tick' | 'phaseId' | 'phaseLabel' | 'beatTime' | 'irq' | 'hsizeLabel' | 'fifoItems' | 'fifoWrPtr' | 'fifoRdPtr' | 'fifoLevel'
    >,
  ) => {
    const phase = currentPhase!;
    snapshots.push({
      ...opts,
      tick: snapshots.length,
      phaseId: phase.id,
      phaseLabel: phase.label,
      beatTime: beatProgress,
      irq: calcIrq(opts.regs.ISR, opts.regs.CCR1),
      hsizeLabel,
      fifoItems: fifoItems.map((e) => ({ ...e })),
      fifoWrPtr,
      fifoRdPtr,
      fifoLevel: fifoItems.length,
    });
  };

  const idleBase = (beatIndex: number, pass: 1 | 2, cpuIdle: boolean) => ({
    pass,
    beatIndex,
    cpuIdle,
    cfgBusActive: false,
    dreq: 0 as const,
    gnt: 0 as const,
    ahbState: 'ST_IDLE' as DmaAhbState,
    htransActive: 0 as const,
    hwrite: 0 as const,
    hrespErr: 0 as const,
    haddr: 0,
    hdata: 0,
    srcAddr: activeSrc(),
    dstAddr: activeDst(),
  });

  // 1. RESET phase (3 ticks)
  startPhase('reset', { vi: 'Reset', en: 'Reset' }, 'RST', '#64748b');
  pushEvent(
    'ev_reset',
    'cpu',
    { vi: 'RST', en: 'RST' },
    {
      vi: 'Sau reset: CCR1=0, CNDTR1=0, ISR=0, fifo_level=0.',
      en: 'Post-reset: CCR1=0, CNDTR1=0, ISR=0, fifo_level=0.',
    },
    'CCR1',
    '0x00000000',
  );
  for (let i = 0; i < 3; i++) {
    const prev = cloneRegs(regs);
    pushSnap({
      ...idleBase(-1, 1, false),
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'CCR1',
      registerAccess: 'reset',
      activeWires: [],
      cDriverRange: C_LINES.reset,
      hdlFocus: HDL_RANGES.regsReset,
      headline: { vi: 'Trạng thái sau Reset (DMA1_Channel1 tắt)', en: 'Post-Reset State (DMA1_Channel1 Disabled)' },
      detail: {
        vi: 'Tất cả thanh ghi về 0, AHB Master ở trạng thái IDLE, 4 khe FIFO rỗng.',
        en: 'All registers reset to 0, AHB Master is IDLE, and the 4-entry FIFO is empty.',
      },
    });
  }

  // 2. Config phase: CPAR1, CMAR1, CNDTR1, CCR1
  startPhase('cfg_cpar', { vi: 'Cấu hình CPAR1', en: 'Set CPAR1' }, 'CPAR', '#3b82f6');
  for (let i = 0; i < 2; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) regs = { ...regs, CPAR1: baseCpar };
    pushSnap({
      ...idleBase(-1, 1, false),
      cfgBusActive: true,
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'CPAR1',
      registerAccess: 'cpu_write',
      activeWires: ['cpu_cfg_bus'],
      cDriverRange: C_LINES.cpar,
      hdlFocus: HDL_RANGES.regsWrite,
      headline: {
        vi: `CPU ghi CPAR1 = ${toHex32(baseCpar)}`,
        en: `CPU writes CPAR1 = ${toHex32(baseCpar)}`,
      },
      detail: {
        vi: isM2m
          ? 'Chế độ MEM2MEM: CPAR1 trỏ tới vùng đệm nguồn SRAM (0x20000200).'
          : 'CPAR1 trỏ tới thanh ghi dữ liệu ngoại vi UART1->DR (0x40011004).',
        en: isM2m
          ? 'MEM2MEM mode: CPAR1 points to SRAM source buffer (0x20000200).'
          : 'CPAR1 points to peripheral UART1->DR (0x40011004).',
      },
    });
  }

  startPhase('cfg_cmar', { vi: 'Cấu hình CMAR1', en: 'Set CMAR1' }, 'CMAR', '#3b82f6');
  for (let i = 0; i < 2; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) regs = { ...regs, CMAR1: baseCmar };
    pushSnap({
      ...idleBase(-1, 1, false),
      cfgBusActive: true,
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'CMAR1',
      registerAccess: 'cpu_write',
      activeWires: ['cpu_cfg_bus'],
      cDriverRange: C_LINES.cmar,
      hdlFocus: HDL_RANGES.regsWrite,
      headline: {
        vi: `CPU ghi CMAR1 = ${toHex32(baseCmar)}`,
        en: `CPU writes CMAR1 = ${toHex32(baseCmar)}`,
      },
      detail: {
        vi: `Con trỏ SRAM buffer (${config.minc ? `MINC=1, +${stepBytes} B/beat` : 'MINC=0, cố định'}).`,
        en: `SRAM buffer pointer (${config.minc ? `MINC=1, +${stepBytes} B/beat` : 'MINC=0, fixed'}).`,
      },
    });
  }

  startPhase('cfg_cndtr', { vi: 'Cấu hình CNDTR1', en: 'Set CNDTR1' }, 'CNDTR', '#6366f1');
  for (let i = 0; i < 2; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) regs = { ...regs, CNDTR1: config.beats };
    pushSnap({
      ...idleBase(-1, 1, false),
      cfgBusActive: true,
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'CNDTR1',
      registerAccess: 'cpu_write',
      activeWires: ['cpu_cfg_bus'],
      cDriverRange: C_LINES.cndtr,
      hdlFocus: HDL_RANGES.regsWrite,
      headline: {
        vi: `CPU ghi CNDTR1 = ${config.beats} beats (${totalBytes} bytes)`,
        en: `CPU writes CNDTR1 = ${config.beats} beats (${totalBytes} bytes)`,
      },
      detail: {
        vi: `Tổng dung lượng ${config.beats} × ${stepBytes} B = ${totalBytes} B; mốc Half-Transfer ở ${config.beats / 2} beat còn lại.`,
        en: `Total size ${config.beats} × ${stepBytes} B = ${totalBytes} B; Half-Transfer triggers at ${config.beats / 2} remaining.`,
      },
    });
  }

  startPhase('cfg_ccr', { vi: 'Bật CCR1.EN', en: 'Enable CCR1' }, 'EN=1', '#8b5cf6');
  pushEvent(
    'ev_en',
    'cpu',
    { vi: `EN=1 (${dirLabel})`, en: `EN=1 (${dirLabel})` },
    {
      vi: `CPU ghi CCR1=${toHex16(ccrTarget)} (EN=1, ${dirLabel}, ${config.widthBits}-bit${config.circular ? ', CIRC' : ''}) rồi vào CPU IDLE.`,
      en: `CPU writes CCR1=${toHex16(ccrTarget)} (EN=1, ${dirLabel}, ${config.widthBits}-bit${config.circular ? ', CIRC' : ''}) and enters CPU IDLE.`,
    },
    'CCR1',
    `0 → ${toHex16(ccrTarget)}`,
  );
  for (let i = 0; i < 3; i++) {
    const prev = cloneRegs(regs);
    if (i === 1) regs = { ...regs, CCR1: ccrTarget };
    const cpuNowIdle = i === 2;
    pushSnap({
      ...idleBase(-1, 1, cpuNowIdle),
      cfgBusActive: !cpuNowIdle,
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: 'CCR1',
      registerAccess: cpuNowIdle ? 'none' : 'cpu_write',
      activeWires: cpuNowIdle ? ['regs_to_arb', 'regs_to_ahb'] : ['cpu_cfg_bus', 'regs_to_arb'],
      cDriverRange: cpuNowIdle ? C_LINES.cpuIdle : C_LINES.ccr,
      hdlFocus: cpuNowIdle ? HDL_RANGES.arbGrant : HDL_RANGES.regsWrite,
      headline: cpuNowIdle
        ? { vi: 'CPU vào chế độ IDLE (0% tải bus)', en: 'CPU enters IDLE (0% Bus Overhead)' }
        : { vi: `CPU ghi CCR1 = ${toHex16(ccrTarget)} (EN=1)`, en: `CPU writes CCR1 = ${toHex16(ccrTarget)} (EN=1)` },
      detail: cpuNowIdle
        ? {
            vi: 'Từ giờ DMA tự động điều phối toàn bộ READ → FIFO → WRITE mà không cần CPU.',
            en: 'DMA now autonomously drives all READ → FIFO → WRITE beats without CPU intervention.',
          }
        : {
            vi: `Bật EN=1, TCIE=1, HTIE=1, TEIE=1, ${dirLabel}, PSIZE=MSIZE=${config.widthBits}-bit.`,
            en: `Enables EN=1, TCIE=1, HTIE=1, TEIE=1, ${dirLabel}, PSIZE=MSIZE=${config.widthBits}-bit.`,
          },
    });
  }

  // Helper to run a single 8-tick DMA beat
  let aborted = false;
  const runBeat = (b: number, pass: 1 | 2, allowFault: boolean) => {
    const beatNum = b + 1;
    const isErrBeat = allowFault && config.fault === 'te' && b === faultBeatIdx;
    const srcAddr = activeSrc();
    const dstAddr = activeDst();
    const beatData = makeBeatData(b, pass, config.widthBits);
    const phaseId = pass === 1 ? `b${b}` : `p2_b${b}`;
    const shortLbl = pass === 1 ? `B${beatNum}` : `P2·B${beatNum}`;

    startPhase(
      phaseId,
      {
        vi: pass === 1 ? `Beat ${beatNum}/${config.beats}` : `Vòng 2 · Beat ${beatNum}`,
        en: pass === 1 ? `Beat ${beatNum}/${config.beats}` : `Pass 2 · Beat ${beatNum}`,
      },
      shortLbl,
      isErrBeat ? '#e11d48' : pass === 2 ? '#0891b2' : '#ea580c',
    );

    if (b === 0 && pass === 1) {
      pushEvent(
        'ev_b0',
        'tx',
        { vi: 'Beat 1', en: 'Beat 1' },
        {
          vi: `Bắt đầu truyền tự động (${dirLabel}): ${toHex32(srcAddr)} → ${toHex32(dstAddr)}.`,
          en: `Autonomous transfer starts (${dirLabel}): ${toHex32(srcAddr)} → ${toHex32(dstAddr)}.`,
        },
        'CNDTR1',
        `${regs.CNDTR1}`,
      );
    }

    // Sub-tick 0: dreq_i (or M2M auto-request)
    beatProgress = (pass === 1 ? b : config.beats + b) + 0.1;
    pushSnap({
      ...idleBase(b, pass, true),
      dreq: 1,
      regs: cloneRegs(regs),
      prevRegs: cloneRegs(regs),
      activeRegister: 'CNDTR1',
      registerAccess: 'none',
      activeWires: isM2m ? ['regs_to_arb'] : ['dreq_line', 'regs_to_arb'],
      cDriverRange: C_LINES.cpuIdle,
      hdlFocus: HDL_RANGES.arbGrant,
      headline: {
        vi: `${shortLbl}: ${isM2m ? 'MEM2MEM tự sinh request' : 'Ngoại vi phát dreq_i = 1'}`,
        en: `${shortLbl}: ${isM2m ? 'MEM2MEM auto-request' : 'Peripheral asserts dreq_i = 1'}`,
      },
      detail: {
        vi: `CPU đang IDLE. dma_arbiter kiểm tra EN=1 & CNDTR1=${regs.CNDTR1} > 0.`,
        en: `CPU stays IDLE. dma_arbiter checks EN=1 & CNDTR1=${regs.CNDTR1} > 0.`,
      },
    });

    // Sub-tick 1: Arbiter grants Channel 1
    beatProgress = (pass === 1 ? b : config.beats + b) + 0.25;
    pushSnap({
      ...idleBase(b, pass, true),
      dreq: 1,
      gnt: 1,
      regs: cloneRegs(regs),
      prevRegs: cloneRegs(regs),
      activeRegister: 'CCR1',
      registerAccess: 'none',
      activeWires: ['regs_to_arb', 'arb_grant', 'regs_to_ahb'],
      cDriverRange: C_LINES.cpuIdle,
      hdlFocus: HDL_RANGES.arbGrant,
      headline: {
        vi: `${shortLbl}: Arbiter cấp quyền gnt_ch1_o = 1`,
        en: `${shortLbl}: Arbiter grants gnt_ch1_o = 1`,
      },
      detail: {
        vi: `Channel 1 (PL=High) chiếm bus AHB-Lite để thực hiện 1 beat READ→FIFO→WRITE.`,
        en: `Channel 1 (PL=High) wins AHB-Lite bus for one READ→FIFO→WRITE beat.`,
      },
    });

    // Sub-ticks 2-3: AHB READ (Address phase then Data phase)
    for (let r = 0; r < 2; r++) {
      beatProgress = (pass === 1 ? b : config.beats + b) + (r === 0 ? 0.38 : 0.5);
      const isErrNow = isErrBeat && r === 1;
      const prev = cloneRegs(regs);

      if (isErrNow) {
        regs = {
          ...regs,
          ISR: regs.ISR | DMA_ISR_TEIF1 | DMA_ISR_GIF1,
          CCR1: regs.CCR1 & ~DMA_CCR_EN,
        };
        fifoItems = [];
        fifoWrPtr = 0;
        fifoRdPtr = 0;
        aborted = true;
        pushEvent(
          'ev_te',
          'error',
          { vi: 'TEIF1!', en: 'TEIF1!' },
          {
            vi: `AHB Slave trả HRESP=ERR tại ${toHex32(srcAddr)}! Đặt ISR.TEIF1=1, xóa CCR1.EN=0, hủy truyền.`,
            en: `AHB Slave returns HRESP=ERR at ${toHex32(srcAddr)}! Sets ISR.TEIF1=1, clears CCR1.EN=0, aborts.`,
          },
          'ISR',
          'TEIF1=1, EN→0',
        );
      }

      pushSnap({
        pass,
        beatIndex: b,
        cpuIdle: !isErrNow,
        cfgBusActive: false,
        dreq: 0,
        gnt: 1,
        ahbState: isErrNow ? 'ST_ERR' : r === 0 ? 'ST_RD_ADDR' : 'ST_RD_DATA',
        htransActive: isErrNow ? 0 : r === 0 ? 1 : 0,
        hwrite: 0,
        hrespErr: isErrNow ? 1 : 0,
        haddr: srcAddr,
        hdata: isErrNow ? 0 : r === 1 ? beatData : 0,
        srcAddr,
        dstAddr,
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: isErrNow ? 'ISR' : config.direction === 'm2p' ? 'CMAR1' : 'CPAR1',
        registerAccess: isErrNow ? 'hw_err' : 'none',
        activeWires: isErrNow
          ? ['ahb_err_bus', 'ahb_to_regs', 'irq_line']
          : ['ahb_rd_bus', 'regs_to_ahb'],
        cDriverRange: isErrNow ? C_LINES.teif : C_LINES.cpuIdle,
        hdlFocus: isErrNow ? HDL_RANGES.ahbErr : HDL_RANGES.ahbRd,
        headline: isErrNow
          ? {
              vi: `LỖI BUS AHB! HRESP=ERR tại ${toHex32(srcAddr)}`,
              en: `AHB BUS ERROR! HRESP=ERR at ${toHex32(srcAddr)}`,
            }
          : {
              vi: `${shortLbl}: AHB READ ${r === 0 ? 'ADDR' : 'DATA'} ← ${toHex32(srcAddr)}`,
              en: `${shortLbl}: AHB READ ${r === 0 ? 'ADDR' : 'DATA'} ← ${toHex32(srcAddr)}`,
            },
        detail: isErrNow
          ? {
              vi: 'dma_regs bật ISR.TEIF1=1, GIF1=1, tự xóa CCR1.EN=0 và phát irq_o=1 đánh thức CPU.',
              en: 'dma_regs asserts ISR.TEIF1=1, GIF1=1, clears CCR1.EN=0, and raises irq_o=1.',
            }
          : {
              vi:
                r === 0
                  ? `HTRANS=NONSEQ, HWRITE=0, HSIZE=${hsizeLabel} (${config.widthBits}-bit).`
                  : `Nhận dữ liệu ${formatWidthHex(beatData, config.widthBits)} từ slave, sẵn sàng nạp FIFO.`,
              en:
                r === 0
                  ? `HTRANS=NONSEQ, HWRITE=0, HSIZE=${hsizeLabel} (${config.widthBits}-bit).`
                  : `Sampled ${formatWidthHex(beatData, config.widthBits)} from slave, ready to push into FIFO.`,
            },
      });

      if (isErrNow) return;
    }

    // Sub-tick 4: Push into 4-entry dma_fifo
    const slot = fifoWrPtr;
    fifoItems = [...fifoItems.slice(-3), { slot, beat: beatNum, pass, data: beatData, srcAddr }];
    fifoWrPtr = (fifoWrPtr + 1) % 4;
    beatProgress = (pass === 1 ? b : config.beats + b) + 0.62;
    pushSnap({
      pass,
      beatIndex: b,
      cpuIdle: true,
      cfgBusActive: false,
      dreq: 0,
      gnt: 0,
      ahbState: 'ST_RD_DATA',
      htransActive: 0,
      hwrite: 0,
      hrespErr: 0,
      haddr: srcAddr,
      hdata: beatData,
      srcAddr,
      dstAddr,
      regs: cloneRegs(regs),
      prevRegs: cloneRegs(regs),
      activeRegister: 'CNDTR1',
      registerAccess: 'none',
      activeWires: ['ahb_to_fifo'],
      cDriverRange: C_LINES.cpuIdle,
      hdlFocus: HDL_RANGES.fifoPush,
      headline: {
        vi: `${shortLbl}: Nạp FIFO khe [${slot}] ← ${formatWidthHex(beatData, config.widthBits)}`,
        en: `${shortLbl}: FIFO Push slot [${slot}] ← ${formatWidthHex(beatData, config.widthBits)}`,
      },
      detail: {
        vi: `Bộ đệm vòng 4 khe tách nhịp READ và WRITE (mức FIFO: ${fifoItems.length}/4).`,
        en: `4-entry ring FIFO decouples READ and WRITE phases (occupancy: ${fifoItems.length}/4).`,
      },
    });

    // Sub-ticks 5-6: AHB WRITE draining FIFO head
    for (let w = 0; w < 2; w++) {
      beatProgress = (pass === 1 ? b : config.beats + b) + (w === 0 ? 0.74 : 0.86);
      pushSnap({
        pass,
        beatIndex: b,
        cpuIdle: true,
        cfgBusActive: false,
        dreq: 0,
        gnt: 0,
        ahbState: w === 0 ? 'ST_WR_ADDR' : 'ST_WR_DATA',
        htransActive: w === 0 ? 1 : 0,
        hwrite: 1,
        hrespErr: 0,
        haddr: dstAddr,
        hdata: beatData,
        srcAddr,
        dstAddr,
        regs: cloneRegs(regs),
        prevRegs: cloneRegs(regs),
        activeRegister: config.direction === 'm2p' ? 'CPAR1' : 'CMAR1',
        registerAccess: 'none',
        activeWires: ['fifo_to_ahb', 'ahb_wr_bus'],
        cDriverRange: C_LINES.cpuIdle,
        hdlFocus: w === 0 ? HDL_RANGES.ahbWr : HDL_RANGES.fifoPop,
        headline: {
          vi: `${shortLbl}: AHB WRITE ${w === 0 ? 'ADDR' : 'DATA'} → ${toHex32(dstAddr)}`,
          en: `${shortLbl}: AHB WRITE ${w === 0 ? 'ADDR' : 'DATA'} → ${toHex32(dstAddr)}`,
        },
        detail: {
          vi:
            w === 0
              ? `HTRANS=NONSEQ, HWRITE=1, đẩy dữ liệu từ khe FIFO [${slot}] ra đích.`
              : `Hoàn tất ghi ${formatWidthHex(beatData, config.widthBits)} (HREADY=1, HRESP=OKAY).`,
          en:
            w === 0
              ? `HTRANS=NONSEQ, HWRITE=1, popping FIFO slot [${slot}] to destination.`
              : `Completed write of ${formatWidthHex(beatData, config.widthBits)} (HREADY=1, HRESP=OKAY).`,
        },
      });
    }

    // Pop FIFO head & update CNDTR1 / pointers / flags
    fifoItems = fifoItems.slice(1);
    fifoRdPtr = (fifoRdPtr + 1) % 4;

    const prev = cloneRegs(regs);
    const nextCndtr = Math.max(0, regs.CNDTR1 - 1);
    const nextCpar = config.pinc ? regs.CPAR1 + stepBytes : regs.CPAR1;
    const nextCmar = config.minc ? regs.CMAR1 + stepBytes : regs.CMAR1;
    let nextIsr = regs.ISR;
    let hitHt = false;
    let hitTc = false;

    if (nextCndtr === config.beats / 2) {
      nextIsr |= DMA_ISR_HTIF1 | DMA_ISR_GIF1;
      hitHt = true;
      pushEvent(
        `ev_ht_p${pass}`,
        'irq',
        { vi: 'HTIF1=1', en: 'HTIF1=1' },
        {
          vi: `Nửa chừng! CNDTR1 = ${nextCndtr}/${config.beats} → ISR.HTIF1=1, GIF1=1, irq_o=1.`,
          en: `Half Transfer! CNDTR1 = ${nextCndtr}/${config.beats} → ISR.HTIF1=1, GIF1=1, irq_o=1.`,
        },
        'ISR',
        `HTIF1=1`,
      );
    }
    if (nextCndtr === 0) {
      nextIsr |= DMA_ISR_TCIF1 | DMA_ISR_GIF1;
      hitTc = true;
      pushEvent(
        `ev_tc_p${pass}`,
        'irq',
        { vi: 'TCIF1=1', en: 'TCIF1=1' },
        {
          vi: `Hoàn tất! CNDTR1 = 0 → ISR.TCIF1=1, GIF1=1, irq_o=1.`,
          en: `Transfer Complete! CNDTR1 = 0 → ISR.TCIF1=1, GIF1=1, irq_o=1.`,
        },
        'ISR',
        `TCIF1=1`,
      );
    }

    regs = {
      ...regs,
      CNDTR1: nextCndtr,
      CPAR1: nextCpar >>> 0,
      CMAR1: nextCmar >>> 0,
      ISR: nextIsr >>> 0,
    };

    beatProgress = pass === 1 ? b + 1 : config.beats + b + 1;
    pushSnap({
      ...idleBase(b, pass, true),
      regs: cloneRegs(regs),
      prevRegs: prev,
      activeRegister: hitHt || hitTc ? 'ISR' : 'CNDTR1',
      registerAccess: 'hw_dma',
      activeWires: hitHt || hitTc ? ['ahb_to_regs', 'irq_line'] : ['ahb_to_regs'],
      cDriverRange: hitTc ? C_LINES.tcif : hitHt ? C_LINES.htif : C_LINES.cpuIdle,
      hdlFocus: hitTc ? HDL_RANGES.regsCirc : HDL_RANGES.regsUpdate,
      headline: hitTc
        ? {
            vi: `${shortLbl} XONG · CNDTR1=0 → TCIF1=1, irq_o=1!`,
            en: `${shortLbl} DONE · CNDTR1=0 → TCIF1=1, irq_o=1!`,
          }
        : hitHt
          ? {
              vi: `${shortLbl} XONG · CNDTR1=${nextCndtr} (N/2) → HTIF1=1, irq_o=1!`,
              en: `${shortLbl} DONE · CNDTR1=${nextCndtr} (N/2) → HTIF1=1, irq_o=1!`,
            }
          : {
              vi: `${shortLbl} XONG · CNDTR1: ${prev.CNDTR1}→${nextCndtr}`,
              en: `${shortLbl} DONE · CNDTR1: ${prev.CNDTR1}→${nextCndtr}`,
            },
      detail: {
        vi: `Cập nhật con trỏ: CPAR1=${toHex32(regs.CPAR1)}${config.pinc ? ` (+${stepBytes}B)` : ''}, CMAR1=${toHex32(regs.CMAR1)}${config.minc ? ` (+${stepBytes}B)` : ''}.`,
        en: `Pointers updated: CPAR1=${toHex32(regs.CPAR1)}${config.pinc ? ` (+${stepBytes}B)` : ''}, CMAR1=${toHex32(regs.CMAR1)}${config.minc ? ` (+${stepBytes}B)` : ''}.`,
      },
    });
  };

  // 3. Execute Pass 1 beats
  for (let b = 0; b < config.beats; b++) {
    runBeat(b, 1, true);
    if (aborted) break;
  }

  // 4. Ending: TE abort | Circular Reload + Pass 2 Beat 1 | Normal IFCR Clear
  if (aborted) {
    startPhase('te_abort', { vi: 'TEIF1 Abort', en: 'TEIF1 Abort' }, 'ABORT', '#e11d48');
    for (let i = 0; i < 4; i++) {
      const prev = cloneRegs(regs);
      pushSnap({
        ...idleBase(faultBeatIdx, 1, false),
        ahbState: 'ST_ERR',
        hrespErr: 1,
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: 'ISR',
        registerAccess: 'hw_err',
        activeWires: ['irq_line'],
        cDriverRange: C_LINES.teif,
        hdlFocus: HDL_RANGES.regsBusErr,
        headline: {
          vi: 'DMA đã DỪNG vì lỗi AHB Bus (TEIF1=1, EN=0)',
          en: 'DMA HALTED on AHB Bus Error (TEIF1=1, EN=0)',
        },
        detail: {
          vi: `Còn ${regs.CNDTR1} beat chưa truyền. CPU đã thoát IDLE để xử lý ISR lỗi bus.`,
          en: `${regs.CNDTR1} beats remain untransferred. CPU woke from IDLE to service the fault ISR.`,
        },
      });
    }
  } else if (config.circular) {
    startPhase('circ_reload', { vi: 'Circular Reload', en: 'Circular Reload' }, 'RELOAD', '#0891b2');
    pushEvent(
      'ev_reload',
      'tx',
      { vi: 'CIRC Reload', en: 'CIRC Reload' },
      {
        vi: `CIRC=1: tự nạp lại CNDTR1=${config.beats}, CPAR1=${toHex32(baseCpar)}, CMAR1=${toHex32(baseCmar)} để chạy vòng 2.`,
        en: `CIRC=1: auto-reloads CNDTR1=${config.beats}, CPAR1=${toHex32(baseCpar)}, CMAR1=${toHex32(baseCmar)} for Pass 2.`,
      },
      'CNDTR1',
      `0 → ${config.beats}`,
    );
    for (let i = 0; i < 3; i++) {
      const prev = cloneRegs(regs);
      if (i === 1) {
        regs = {
          ...regs,
          CNDTR1: config.beats,
          CPAR1: baseCpar,
          CMAR1: baseCmar,
        };
      }
      pushSnap({
        ...idleBase(-1, 2, true),
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: 'CNDTR1',
        registerAccess: 'hw_dma',
        activeWires: ['regs_to_arb', 'irq_line'],
        cDriverRange: C_LINES.tcif,
        hdlFocus: HDL_RANGES.regsCirc,
        headline: {
          vi: `Circular Mode: Tự nạp lại CNDTR1=${config.beats} & địa chỉ gốc`,
          en: `Circular Mode: Auto-reloading CNDTR1=${config.beats} & base pointers`,
        },
        detail: {
          vi: `Không cần CPU can thiệp: vòng 2 sẽ bắt đầu lại từ CPAR1=${toHex32(baseCpar)}, CMAR1=${toHex32(baseCmar)}.`,
          en: `Zero CPU reload overhead: Pass 2 restarts at CPAR1=${toHex32(baseCpar)}, CMAR1=${toHex32(baseCmar)}.`,
        },
      });
    }

    // Run Beat 1 of Pass 2 so the reload is visibly proven
    runBeat(0, 2, false);

    startPhase('done', { vi: 'Vòng lặp', en: 'Looping' }, 'LOOP', '#059669');
    for (let i = 0; i < 2; i++) {
      const prev = cloneRegs(regs);
      pushSnap({
        ...idleBase(0, 2, true),
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: 'CNDTR1',
        registerAccess: 'none',
        activeWires: ['regs_to_arb', 'irq_line'],
        cDriverRange: C_LINES.tcif,
        hdlFocus: HDL_RANGES.regsCirc,
        headline: {
          vi: `Vòng 2 đang chạy liên tục (CNDTR1=${regs.CNDTR1}/${config.beats})`,
          en: `Pass 2 running continuously (CNDTR1=${regs.CNDTR1}/${config.beats})`,
        },
        detail: {
          vi: 'Ở chế độ Circular, DMA sẽ lặp vô hạn cho đến khi CPU ghi CCR1.EN=0.',
          en: 'In Circular mode, DMA loops indefinitely until software clears CCR1.EN=0.',
        },
      });
    }
  } else {
    startPhase('done', { vi: 'Xóa cờ IFCR', en: 'Clear IFCR' }, 'DONE', '#059669');
    const clearVal = DMA_IFCR_CTCIF1 | DMA_IFCR_CHTIF1 | DMA_IFCR_CTEIF1 | DMA_IFCR_CGIF1;
    pushEvent(
      'ev_ifcr',
      'cpu',
      { vi: 'IFCR Clear', en: 'IFCR Clear' },
      {
        vi: 'CPU thức dậy từ __WFI(), ghi IFCR để xóa toàn bộ cờ ngắt Channel 1 (irq_o→0).',
        en: 'CPU wakes from __WFI() and writes IFCR to clear all Channel 1 flags (irq_o→0).',
      },
      'IFCR',
      'ISR → 0',
    );
    for (let i = 0; i < 4; i++) {
      const prev = cloneRegs(regs);
      if (i === 1) {
        regs = {
          ...regs,
          IFCR: clearVal,
          ISR: 0,
        };
      } else if (i >= 2) {
        regs = { ...regs, IFCR: 0 };
      }
      pushSnap({
        ...idleBase(-1, 1, false),
        cfgBusActive: i <= 1,
        regs: cloneRegs(regs),
        prevRegs: prev,
        activeRegister: i <= 1 ? 'IFCR' : 'ISR',
        registerAccess: i <= 1 ? 'cpu_write' : 'none',
        activeWires: i === 0 ? ['irq_line', 'cpu_cfg_bus'] : i === 1 ? ['cpu_cfg_bus'] : [],
        cDriverRange: C_LINES.ifcr,
        hdlFocus: HDL_RANGES.regsWrite,
        headline:
          i === 0
            ? { vi: 'CPU thức dậy xử lý ngắt TCIF1!', en: 'CPU wakes up to service TCIF1 IRQ!' }
            : {
                vi: `Hoàn tất ${totalBytes} bytes · Đã xóa cờ ngắt (irq_o = 0)`,
                en: `Completed ${totalBytes} bytes · Flags cleared (irq_o = 0)`,
              },
        detail: {
          vi:
            i <= 1
              ? 'Ghi 1 vào IFCR (CTCIF1 | CHTIF1 | CGIF1) để xóa cờ ISR.'
              : `Đã truyền xong ${config.beats} beat × ${stepBytes} B = ${totalBytes} B với 0% tải CPU trong lúc truyền.`,
          en:
            i <= 1
              ? 'Writing 1s to IFCR (CTCIF1 | CHTIF1 | CGIF1) clears ISR flags.'
              : `Transferred ${config.beats} beats × ${stepBytes} B = ${totalBytes} B with zero CPU overhead.`,
        },
      });
    }
  }

  closePhase();

  return {
    config,
    stepBytes,
    totalBytes,
    baseCpar,
    baseCmar,
    snapshots,
    phases,
    events,
  };
}
