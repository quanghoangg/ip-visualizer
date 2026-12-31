import type { BiText } from '../../platform/i18n';
import type { PhaseSpan, SimEvent } from '../../platform/types';
import { ADC_HDL_MODULES, C_DRIVER_CODE, findLineRange, type LineRange } from './hdl';
import type { AdcHdlModuleId } from './ports';
import {
  ADC_CR1_AWDEN,
  ADC_CR1_AWDIE,
  ADC_CR1_EOCIE,
  ADC_CR1_OVRIE,
  ADC_CR2_ADON,
  ADC_CR2_ALIGN,
  ADC_CR2_CONT,
  ADC_CR2_SWSTART,
  ADC_HTR_DEFAULT,
  ADC_SR_AWD,
  ADC_SR_EOC,
  ADC_SR_OVR,
  ADC_SR_STRT,
  ADC_VREF,
  formatAlignedDr,
  resBitsToCr1,
  sampleCyclesToSmpr,
  to12BitEquivalent,
  toBin,
  toHex12,
  toHex16,
  type AdcAlign,
  type AdcRegisterId,
  type AdcResolution,
  type AdcSampleCycles,
} from './registers';

export type AdcScenario = 'normal' | 'awd' | 'ovr';

export type AdcWireId =
  | 'apb_wr'
  | 'apb_rd'
  | 'regs_to_sar'
  | 'regs_to_awd'
  | 'vin_to_sh'
  | 'sh_sample_ctrl'
  | 'vhold_to_sar'
  | 'sar_to_regs'
  | 'sar_to_awd'
  | 'awd_to_regs'
  | 'irq_line';

export type RegisterAccessKind = 'none' | 'reset' | 'cpu_write' | 'cpu_read' | 'hw_sar' | 'hw_awd';

export interface AdcSimConfig {
  vin: number; // 0.00 .. 3.30 V
  resolution: AdcResolution;
  sampleCycles: AdcSampleCycles;
  align: AdcAlign;
  scenario: AdcScenario;
}

export const DEFAULT_ADC_CONFIG: AdcSimConfig = {
  vin: 2.15,
  resolution: 12,
  sampleCycles: 3,
  align: 'right',
  scenario: 'normal',
};

export interface AdcRegsState {
  SR: number;
  CR1: number;
  CR2: number;
  SMPR: number;
  HTR: number;
  DR: number;
}

export interface AdcApbState {
  active: boolean;
  pwrite: boolean;
  penable: boolean;
  paddr: number;
  pwdata: number;
  prdata: number;
}

export interface AdcShState {
  switchClosed: boolean;
  shSample: 0 | 1;
  vCap: number;
  chargePct: number;
  sampleStep: number;
  sampleTotal: number;
}

export interface AdcSarState {
  state: 'ST_IDLE' | 'ST_SAMPLE' | 'ST_CONVERT' | 'ST_DONE';
  bitIdx: number; // -1 when idle/done
  nBits: AdcResolution;
  currentCode: number; // Confirmed bits so far
  trialCode: number; // Candidate code with active trial bit = 1
  decidedMask: number; // Bits already decided
  vDac: number; // DAC voltage during trial (or final quantized)
  compOut: 0 | 1; // 1 if Vin >= Vdac
  lastDecision: 'none' | 'keep' | 'clear';
  sarDone: 0 | 1;
  code12: number;
  passIndex: 1 | 2;
}

export interface AdcSnapshot {
  tick: number;
  bitTime: number;
  phaseId: string;
  headline: BiText;
  detail: BiText;
  activeRegister: AdcRegisterId;
  registerAccess: RegisterAccessKind;
  regs: AdcRegsState;
  prevRegs: AdcRegsState;
  apb: AdcApbState;
  sh: AdcShState;
  sar: AdcSarState;
  awdTrip: 0 | 1;
  irq: 0 | 1;
  effectiveVin: number;
  activeWires: AdcWireId[];
  hdlFocus: { moduleId: AdcHdlModuleId; range: LineRange };
  cDriverRange: LineRange;
}

export interface AdcSimResult {
  snapshots: AdcSnapshot[];
  phases: PhaseSpan[];
  events: SimEvent[];
  effectiveVin: number;
  expectedCode: number;
  expectedDr: number;
  expectedCode12: number;
  awdRaisedVin: boolean;
  htrVolts: number;
}

const SV_HL = {
  topAll: findLineRange(ADC_HDL_MODULES.adc_top.code, 'adc_regs u_regs', 'awd_trip_o(awd_trip_w)'),
  regsReset: findLineRange(ADC_HDL_MODULES.adc_regs.code, 'if (!presetn_i)', 'ovr_q <= 1\'b0'),
  regsCr1: findLineRange(ADC_HDL_MODULES.adc_regs.code, 'ADDR_CR1:'),
  regsCr2: findLineRange(ADC_HDL_MODULES.adc_regs.code, 'ADDR_CR2:'),
  regsSmpr: findLineRange(ADC_HDL_MODULES.adc_regs.code, 'ADDR_SMPR:'),
  regsHtr: findLineRange(ADC_HDL_MODULES.adc_regs.code, 'ADDR_HTR:'),
  regsDone: findLineRange(ADC_HDL_MODULES.adc_regs.code, 'if (sar_done_i)', 'if (awd_trip_i)'),
  regsReadDr: findLineRange(ADC_HDL_MODULES.adc_regs.code, 'if (apb_rd && paddr_i == ADDR_DR)'),
  shSample: findLineRange(ADC_HDL_MODULES.adc_sh_frontend.code, 'if (sh_sample_i)', 'cap_q = vin_a'),
  sarSample: findLineRange(ADC_HDL_MODULES.adc_sar_core.code, 'ST_SAMPLE:', 'smp_cnt_q <= smp_cnt_q + 4\'d1'),
  sarConvert: findLineRange(ADC_HDL_MODULES.adc_sar_core.code, 'ST_CONVERT:', 'bit_idx_q <= bit_idx_q - 4\'d1'),
  sarDone: findLineRange(ADC_HDL_MODULES.adc_sar_core.code, 'ST_DONE:', 'sh_sample_o <= cont_i'),
  awdCheck: findLineRange(ADC_HDL_MODULES.adc_awd.code, 'assign awd_trip_o'),
};

const C_HL = {
  reset: findLineRange(C_DRIVER_CODE, '1. Reset state'),
  cr1: findLineRange(C_DRIVER_CODE, 'ADC1->CR1 ='),
  smpr: findLineRange(C_DRIVER_CODE, 'ADC1->SMPR ='),
  htr: findLineRange(C_DRIVER_CODE, 'ADC1->HTR ='),
  cr2: findLineRange(C_DRIVER_CODE, 'ADC1->CR2 ='),
  swstart: findLineRange(C_DRIVER_CODE, 'ADC1->CR2 |= ADC_CR2_SWSTART'),
  sample: findLineRange(C_DRIVER_CODE, '7. Hardware closes S&H'),
  sar: findLineRange(C_DRIVER_CODE, '8. SAR core runs'),
  eoc: findLineRange(C_DRIVER_CODE, '9. Hardware latches'),
  readDr: findLineRange(C_DRIVER_CODE, 'return (uint16_t)(ADC1->DR'),
};

function computeIrq(regs: AdcRegsState): 0 | 1 {
  const eocIrq = (regs.SR & ADC_SR_EOC) !== 0 && (regs.CR1 & ADC_CR1_EOCIE) !== 0;
  const awdIrq = (regs.SR & ADC_SR_AWD) !== 0 && (regs.CR1 & ADC_CR1_AWDIE) !== 0;
  const ovrIrq = (regs.SR & ADC_SR_OVR) !== 0 && (regs.CR1 & ADC_CR1_OVRIE) !== 0;
  return eocIrq || awdIrq || ovrIrq ? 1 : 0;
}

export function simulateAdc(config: AdcSimConfig): AdcSimResult {
  const clampedVin = Math.max(0, Math.min(ADC_VREF, Number(config.vin.toFixed(3))));
  const awdRaisedVin = config.scenario === 'awd' && clampedVin < 2.95;
  const effectiveVin = awdRaisedVin ? 2.95 : clampedVin;
  const res = config.resolution;
  const levels = 1 << res;
  const htr = ADC_HTR_DEFAULT;
  const htrVolts = (htr / 4096) * ADC_VREF;

  const snapshots: AdcSnapshot[] = [];
  const events: SimEvent[] = [];
  const phaseMarks: Array<{
    id: string;
    label: BiText;
    shortLabel: string;
    startTick: number;
    endTick: number;
    color: string;
  }> = [];

  let regs: AdcRegsState = {
    SR: 0,
    CR1: 0,
    CR2: 0,
    SMPR: 0,
    HTR: htr,
    DR: 0,
  };
  let prevRegs: AdcRegsState = { ...regs };

  const pushSnap = (
    phaseId: string,
    headline: BiText,
    detail: BiText,
    opts: {
      activeRegister: AdcRegisterId;
      registerAccess: RegisterAccessKind;
      apb?: Partial<AdcApbState>;
      sh: AdcShState;
      sar: AdcSarState;
      awdTrip?: 0 | 1;
      activeWires: AdcWireId[];
      hdlFocus: { moduleId: AdcHdlModuleId; range: LineRange };
      cDriverRange: LineRange;
    }
  ) => {
    const tick = snapshots.length;
    const irq = computeIrq(regs);
    snapshots.push({
      tick,
      bitTime: tick,
      phaseId,
      headline,
      detail,
      activeRegister: opts.activeRegister,
      registerAccess: opts.registerAccess,
      regs: { ...regs },
      prevRegs: { ...prevRegs },
      apb: {
        active: false,
        pwrite: false,
        penable: false,
        paddr: 0,
        pwdata: 0,
        prdata: 0,
        ...opts.apb,
      },
      sh: { ...opts.sh },
      sar: { ...opts.sar },
      awdTrip: opts.awdTrip ?? 0,
      irq,
      effectiveVin,
      activeWires: opts.activeWires,
      hdlFocus: opts.hdlFocus,
      cDriverRange: opts.cDriverRange,
    });
    prevRegs = { ...regs };
  };

  const idleSh: AdcShState = {
    switchClosed: false,
    shSample: 0,
    vCap: 0,
    chargePct: 0,
    sampleStep: 0,
    sampleTotal: config.sampleCycles,
  };

  const idleSar: AdcSarState = {
    state: 'ST_IDLE',
    bitIdx: -1,
    nBits: res,
    currentCode: 0,
    trialCode: 0,
    decidedMask: 0,
    vDac: 0,
    compOut: 0,
    lastDecision: 'none',
    sarDone: 0,
    code12: 0,
    passIndex: 1,
  };

  const addPhase = (id: string, label: BiText, shortLabel: string, color: string, fn: () => void) => {
    const startTick = snapshots.length;
    fn();
    const endTick = Math.max(startTick, snapshots.length - 1);
    phaseMarks.push({ id, label, shortLabel, startTick, endTick, color });
  };

  // Phase 1: Reset
  addPhase(
    'reset',
    { vi: 'Reset', en: 'Reset' },
    'RST',
    '#78716c',
    () => {
      pushSnap(
        'reset',
        {
          vi: 'Trạng thái Reset — ADC1 sẵn sàng chờ cấu hình',
          en: 'Reset State — ADC1 idle and awaiting APB2 config',
        },
        {
          vi: `SR=0, DR=0, HTR=${toHex12(htr)} (≈ ${htrVolts.toFixed(2)}V @ Vref=3.30V).`,
          en: `SR=0, DR=0, HTR=${toHex12(htr)} (≈ ${htrVolts.toFixed(2)}V @ Vref=3.30V).`,
        },
        {
          activeRegister: 'SR',
          registerAccess: 'reset',
          sh: idleSh,
          sar: idleSar,
          activeWires: [],
          hdlFocus: { moduleId: 'adc_regs', range: SV_HL.regsReset },
          cDriverRange: C_HL.reset,
        }
      );
      events.push({
        id: 'ev-reset',
        tick: 0,
        category: 'cpu',
        shortLabel: { vi: 'Reset ADC1', en: 'ADC1 Reset' },
        register: 'HTR',
        delta: toHex12(htr),
        description: {
          vi: `Các cờ SR=0; ngưỡng cao HTR mặc định ${toHex12(htr)} (${htr}).`,
          en: `SR flags cleared; default high threshold HTR=${toHex12(htr)} (${htr}).`,
        },
      });
    }
  );

  // Phase 2: APB2 Configuration
  addPhase(
    'cfg',
    { vi: 'Cấu hình APB2', en: 'APB2 Config' },
    'CFG',
    '#2563eb',
    () => {
      const cr1Val =
        resBitsToCr1(res) |
        ADC_CR1_AWDEN |
        ADC_CR1_EOCIE |
        (config.scenario === 'awd' ? ADC_CR1_AWDIE : 0) |
        (config.scenario === 'ovr' ? ADC_CR1_OVRIE : 0);
      regs.CR1 = cr1Val;
      pushSnap(
        'cfg',
        {
          vi: `APB2 ghi CR1 — ${res}-bit, AWDEN=1, EOCIE=1`,
          en: `APB2 write CR1 — ${res}-bit, AWDEN=1, EOCIE=1`,
        },
        {
          vi: `Cấu hình độ phân giải ${res}-bit (RES=${(cr1Val >>> 24) & 3}), bật giám sát ngưỡng HTR và ngắt.`,
          en: `Set ${res}-bit resolution (RES=${(cr1Val >>> 24) & 3}), enable HTR watchdog and IRQ masks.`,
        },
        {
          activeRegister: 'CR1',
          registerAccess: 'cpu_write',
          apb: { active: true, pwrite: true, penable: true, paddr: 0x04, pwdata: cr1Val },
          sh: idleSh,
          sar: idleSar,
          activeWires: ['apb_wr', 'regs_to_sar', 'regs_to_awd'],
          hdlFocus: { moduleId: 'adc_regs', range: SV_HL.regsCr1 },
          cDriverRange: C_HL.cr1,
        }
      );

      const smprVal = sampleCyclesToSmpr(config.sampleCycles);
      regs.SMPR = smprVal;
      pushSnap(
        'cfg',
        {
          vi: `APB2 ghi SMPR — thời gian lấy mẫu ${config.sampleCycles} chu kỳ`,
          en: `APB2 write SMPR — sample time ${config.sampleCycles} cycles`,
        },
        {
          vi: `SMP0=0b${toBin(smprVal, 3)} giữ công tắc S&H đóng trong ${config.sampleCycles} nhịp adc_clk.`,
          en: `SMP0=0b${toBin(smprVal, 3)} holds the S&H switch closed for ${config.sampleCycles} adc_clk cycles.`,
        },
        {
          activeRegister: 'SMPR',
          registerAccess: 'cpu_write',
          apb: { active: true, pwrite: true, penable: true, paddr: 0x0c, pwdata: smprVal },
          sh: idleSh,
          sar: idleSar,
          activeWires: ['apb_wr', 'regs_to_sar'],
          hdlFocus: { moduleId: 'adc_regs', range: SV_HL.regsSmpr },
          cDriverRange: C_HL.smpr,
        }
      );

      regs.HTR = htr;
      pushSnap(
        'cfg',
        {
          vi: `APB2 xác nhận HTR = ${toHex12(htr)} (≈ ${htrVolts.toFixed(2)}V)`,
          en: `APB2 confirm HTR = ${toHex12(htr)} (≈ ${htrVolts.toFixed(2)}V)`,
        },
        {
          vi: 'Khối adc_awd sẽ so mã 12-bit quy đổi với ngưỡng cao HTR.',
          en: 'adc_awd compares the normalized 12-bit code against HTR.',
        },
        {
          activeRegister: 'HTR',
          registerAccess: 'cpu_write',
          apb: { active: true, pwrite: true, penable: true, paddr: 0x24, pwdata: htr },
          sh: idleSh,
          sar: idleSar,
          activeWires: ['apb_wr', 'regs_to_awd'],
          hdlFocus: { moduleId: 'adc_regs', range: SV_HL.regsHtr },
          cDriverRange: C_HL.htr,
        }
      );

      const cr2Base =
        ADC_CR2_ADON |
        (config.align === 'left' ? ADC_CR2_ALIGN : 0) |
        (config.scenario === 'ovr' ? ADC_CR2_CONT : 0);
      regs.CR2 = cr2Base;
      pushSnap(
        'cfg',
        {
          vi: `APB2 ghi CR2 — ADON=1, ALIGN=${config.align === 'left' ? 'LEFT' : 'RIGHT'}${config.scenario === 'ovr' ? ', CONT=1' : ''}`,
          en: `APB2 write CR2 — ADON=1, ALIGN=${config.align === 'left' ? 'LEFT' : 'RIGHT'}${config.scenario === 'ovr' ? ', CONT=1' : ''}`,
        },
        {
          vi: 'Cấp nguồn cho frontend S&H và lõi SAR; chọn kiểu căn lề ghi vào DR.',
          en: 'Powers S&H frontend and SAR core; selects DR alignment.',
        },
        {
          activeRegister: 'CR2',
          registerAccess: 'cpu_write',
          apb: { active: true, pwrite: true, penable: true, paddr: 0x08, pwdata: cr2Base },
          sh: idleSh,
          sar: idleSar,
          activeWires: ['apb_wr', 'regs_to_sar'],
          hdlFocus: { moduleId: 'adc_regs', range: SV_HL.regsCr2 },
          cDriverRange: C_HL.cr2,
        }
      );

      regs.CR2 = cr2Base | ADC_CR2_SWSTART;
      regs.SR |= ADC_SR_STRT;
      const startTick = snapshots.length;
      pushSnap(
        'cfg',
        {
          vi: 'SWSTART=1 — Bắt đầu chuyển đổi (SR.STRT=1)',
          en: 'SWSTART=1 — Conversion triggered (SR.STRT=1)',
        },
        {
          vi: `Kích hoạt pha lấy mẫu cho Vin = ${effectiveVin.toFixed(2)}V.`,
          en: `Launches Sample & Hold phase for Vin = ${effectiveVin.toFixed(2)}V.`,
        },
        {
          activeRegister: 'CR2',
          registerAccess: 'cpu_write',
          apb: { active: true, pwrite: true, penable: true, paddr: 0x08, pwdata: regs.CR2 },
          sh: idleSh,
          sar: idleSar,
          activeWires: ['apb_wr', 'regs_to_sar', 'sh_sample_ctrl'],
          hdlFocus: { moduleId: 'adc_regs', range: SV_HL.regsCr2 },
          cDriverRange: C_HL.swstart,
        }
      );
      events.push({
        id: 'ev-swstart',
        tick: startTick,
        category: 'cpu',
        shortLabel: { vi: 'Kích SWSTART', en: 'SWSTART Trigger' },
        register: 'CR2',
        delta: 'STRT=1',
        description: {
          vi: `CR2.SWSTART=1 khởi chạy lấy mẫu (${config.sampleCycles} ck) và SAR ${res}-bit.`,
          en: `CR2.SWSTART=1 starts ${config.sampleCycles}-cycle sampling and ${res}-bit SAR.`,
        },
      });
    }
  );

  // Helper to run one full Sample-and-Hold + SAR conversion pass
  const runConversionPass = (passIndex: 1 | 2, vinForPass: number) => {
    const suffix = passIndex === 2 ? ' (Pass 2)' : '';
    const samplePhaseId = passIndex === 1 ? 'sample' : 'sample2';
    const sarPhaseId = passIndex === 1 ? 'sar' : 'sar2';
    let finalCode = 0;

    // Sample & Hold phase
    addPhase(
      samplePhaseId,
      { vi: `Lấy mẫu S&H${suffix}`, en: `Sample & Hold${suffix}` },
      passIndex === 1 ? 'S&H' : 'S&H2',
      '#0891b2',
      () => {
        for (let s = 1; s <= config.sampleCycles; s++) {
          const frac = s === config.sampleCycles ? 1 : 1 - Math.exp((-2.8 * s) / config.sampleCycles);
          const vCap = Number((vinForPass * frac).toFixed(3));
          const pct = Math.round(frac * 100);
          pushSnap(
            samplePhaseId,
            {
              vi: `S&H đóng công tắc (${s}/${config.sampleCycles}) — Chold ≈ ${vCap.toFixed(2)}V`,
              en: `S&H switch closed (${s}/${config.sampleCycles}) — Chold ≈ ${vCap.toFixed(2)}V`,
            },
            {
              vi: `sh_sample=1: tụ giữ đang nạp ${pct}% tới Vin=${vinForPass.toFixed(2)}V.`,
              en: `sh_sample=1: hold capacitor charged ${pct}% toward Vin=${vinForPass.toFixed(2)}V.`,
            },
            {
              activeRegister: 'SMPR',
              registerAccess: 'hw_sar',
              sh: {
                switchClosed: true,
                shSample: 1,
                vCap,
                chargePct: pct,
                sampleStep: s,
                sampleTotal: config.sampleCycles,
              },
              sar: {
                ...idleSar,
                state: 'ST_SAMPLE',
                passIndex,
              },
              activeWires: ['vin_to_sh', 'sh_sample_ctrl', 'vhold_to_sar'],
              hdlFocus: {
                moduleId: s === 1 ? 'adc_sh_frontend' : 'adc_sar_core',
                range: s === 1 ? SV_HL.shSample : SV_HL.sarSample,
              },
              cDriverRange: C_HL.sample,
            }
          );
        }
      }
    );

    // SAR Binary Search phase (MSB -> LSB)
    let currentCode = 0;
    let decidedMask = 0;
    addPhase(
      sarPhaseId,
      { vi: `SAR Tìm nhị phân${suffix}`, en: `SAR Search${suffix}` },
      passIndex === 1 ? 'SAR' : 'SAR2',
      '#ea580c',
      () => {
        for (let bitIdx = res - 1; bitIdx >= 0; bitIdx--) {
          const trialCode = currentCode | (1 << bitIdx);
          const vDac = (trialCode / levels) * ADC_VREF;
          const keepBit = vinForPass + 1e-12 >= vDac;
          const nextCode = keepBit ? trialCode : currentCode;
          decidedMask |= 1 << bitIdx;

          if (bitIdx === res - 1) {
            events.push({
              id: `ev-sar-start-${passIndex}`,
              tick: snapshots.length,
              category: 'tx',
              shortLabel: { vi: `Bắt đầu SAR${suffix}`, en: `SAR Start${suffix}` },
              description: {
                vi: `Mở công tắc S&H (giữ ${vinForPass.toFixed(2)}V), thử MSB b${bitIdx} với Vdac=${vDac.toFixed(2)}V.`,
                en: `S&H opens (holding ${vinForPass.toFixed(2)}V); trials MSB b${bitIdx} at Vdac=${vDac.toFixed(2)}V.`,
              },
            });
          }

          pushSnap(
            sarPhaseId,
            {
              vi: `SAR b${bitIdx}: Vdac=${vDac.toFixed(3)}V vs Vin=${vinForPass.toFixed(2)}V → ${keepBit ? 'GIỮ (1)' : 'XÓA (0)'}`,
              en: `SAR b${bitIdx}: Vdac=${vDac.toFixed(3)}V vs Vin=${vinForPass.toFixed(2)}V → ${keepBit ? 'KEEP (1)' : 'CLEAR (0)'}`,
            },
            {
              vi: `Mã thử 0b${toBin(trialCode, res)} → sau so sánh comp_o=${keepBit ? 1 : 0}: 0b${toBin(nextCode, res)} (${nextCode}).`,
              en: `Trial 0b${toBin(trialCode, res)} → comp_o=${keepBit ? 1 : 0}: confirmed 0b${toBin(nextCode, res)} (${nextCode}).`,
            },
            {
              activeRegister: 'DR',
              registerAccess: 'hw_sar',
              sh: {
                switchClosed: false,
                shSample: 0,
                vCap: vinForPass,
                chargePct: 100,
                sampleStep: config.sampleCycles,
                sampleTotal: config.sampleCycles,
              },
              sar: {
                state: 'ST_CONVERT',
                bitIdx,
                nBits: res,
                currentCode: nextCode,
                trialCode,
                decidedMask,
                vDac,
                compOut: keepBit ? 1 : 0,
                lastDecision: keepBit ? 'keep' : 'clear',
                sarDone: 0,
                code12: to12BitEquivalent(nextCode, res),
                passIndex,
              },
              activeWires: ['vhold_to_sar'],
              hdlFocus: { moduleId: 'adc_sar_core', range: SV_HL.sarConvert },
              cDriverRange: C_HL.sar,
            }
          );

          currentCode = nextCode;
        }
        finalCode = currentCode;
      }
    );

    return finalCode;
  };

  // Run first conversion pass
  const code1 = runConversionPass(1, effectiveVin);
  const dr1 = formatAlignedDr(code1, res, config.align);
  const code12Pass1 = to12BitEquivalent(code1, res);
  const awdTriggered1 = config.scenario === 'awd' || code12Pass1 > htr;

  // Phase 5: EOC latch (+ AWD check if enabled & exceeded)
  addPhase(
    'eoc',
    { vi: 'Chốt DR & EOC', en: 'Latch DR & EOC' },
    'EOC',
    '#059669',
    () => {
      regs.DR = dr1;
      regs.SR = (regs.SR & ~ADC_SR_STRT) | ADC_SR_EOC;
      const eocTick = snapshots.length;
      pushSnap(
        'eoc',
        {
          vi: `Chốt DR=${toHex16(dr1)} (${code1}, ${config.align === 'left' ? 'Left' : 'Right'}) · SR.EOC=1`,
          en: `Latch DR=${toHex16(dr1)} (${code1}, ${config.align === 'left' ? 'Left' : 'Right'}) · SR.EOC=1`,
        },
        {
          vi: `Hoàn tất SAR ${res}-bit. Vì EOCIE=1 nên kéo irq_o=1 báo CPU đọc DR.`,
          en: `Completed ${res}-bit SAR. EOCIE=1 asserts irq_o=1 to notify CPU.`,
        },
        {
          activeRegister: 'DR',
          registerAccess: 'hw_sar',
          sh: {
            switchClosed: false,
            shSample: 0,
            vCap: effectiveVin,
            chargePct: 100,
            sampleStep: config.sampleCycles,
            sampleTotal: config.sampleCycles,
          },
          sar: {
            state: 'ST_DONE',
            bitIdx: -1,
            nBits: res,
            currentCode: code1,
            trialCode: code1,
            decidedMask: levels - 1,
            vDac: (code1 / levels) * ADC_VREF,
            compOut: 0,
            lastDecision: 'none',
            sarDone: 1,
            code12: code12Pass1,
            passIndex: 1,
          },
          activeWires: ['sar_to_regs', 'sar_to_awd', 'irq_line'],
          hdlFocus: { moduleId: 'adc_regs', range: SV_HL.regsDone },
          cDriverRange: C_HL.eoc,
        }
      );

      events.push({
        id: 'ev-eoc1',
        tick: eocTick,
        category: 'irq',
        shortLabel: { vi: 'Hoàn tất EOC=1', en: 'EOC=1 Latch' },
        register: 'DR',
        delta: toHex16(dr1),
        description: {
          vi: `DR←${toHex16(dr1)} (mã ${code1}, ${config.align}), SR.EOC=1, irq_o=1.`,
          en: `DR←${toHex16(dr1)} (code ${code1}, ${config.align}), SR.EOC=1, irq_o=1.`,
        },
      });

      if (awdTriggered1 && config.scenario !== 'ovr') {
        regs.SR |= ADC_SR_AWD;
        const awdTick = snapshots.length;
        pushSnap(
          'eoc',
          {
            vi: `CẢNH BÁO AWD! ${toHex12(code12Pass1)} > HTR ${toHex12(htr)} → SR.AWD=1`,
            en: `AWD TRIP! ${toHex12(code12Pass1)} > HTR ${toHex12(htr)} → SR.AWD=1`,
          },
          {
            vi: `Điện áp quy đổi vượt ngưỡng cao ${htrVolts.toFixed(2)}V! adc_awd kéo awd_trip_o=1, kích irq_o=1.`,
            en: `Converted value exceeded ${htrVolts.toFixed(2)}V threshold! adc_awd asserts awd_trip_o=1 & irq_o=1.`,
          },
          {
            activeRegister: 'SR',
            registerAccess: 'hw_awd',
            sh: {
              switchClosed: false,
              shSample: 0,
              vCap: effectiveVin,
              chargePct: 100,
              sampleStep: config.sampleCycles,
              sampleTotal: config.sampleCycles,
            },
            sar: {
              state: 'ST_DONE',
              bitIdx: -1,
              nBits: res,
              currentCode: code1,
              trialCode: code1,
              decidedMask: levels - 1,
              vDac: (code1 / levels) * ADC_VREF,
              compOut: 0,
              lastDecision: 'none',
              sarDone: 1,
              code12: code12Pass1,
              passIndex: 1,
            },
            awdTrip: 1,
            activeWires: ['sar_to_awd', 'awd_to_regs', 'irq_line'],
            hdlFocus: { moduleId: 'adc_awd', range: SV_HL.awdCheck },
            cDriverRange: C_HL.eoc,
          }
        );

        events.push({
          id: 'ev-awd',
          tick: awdTick,
          category: 'error',
          shortLabel: { vi: 'Vượt ngưỡng AWD', en: 'AWD Trip' },
          register: 'SR',
          delta: 'AWD=1',
          description: {
            vi: `code12=${toHex12(code12Pass1)} > HTR=${toHex12(htr)} (${htrVolts.toFixed(2)}V).`,
            en: `code12=${toHex12(code12Pass1)} > HTR=${toHex12(htr)} (${htrVolts.toFixed(2)}V).`,
          },
        });
      }
    }
  );

  // Branch: Overrun scenario runs a 2nd conversion BEFORE CPU reads DR
  if (config.scenario === 'ovr') {
    const code2 = runConversionPass(2, effectiveVin);
    const code12Pass2 = to12BitEquivalent(code2, res);

    addPhase(
      'ovr',
      { vi: 'Lỗi tràn OVR', en: 'Overrun OVR' },
      'OVR',
      '#e11d48',
      () => {
        regs.SR |= ADC_SR_OVR;
        const ovrTick = snapshots.length;
        pushSnap(
          'ovr',
          {
            vi: 'LỖI OVERRUN! Chuyển đổi #2 xong khi EOC vẫn =1 → SR.OVR=1',
            en: 'OVERRUN FAULT! Pass #2 finished while EOC=1 → SR.OVR=1',
          },
          {
            vi: `CPU chưa kịp đọc DR=${toHex16(regs.DR)}, phần cứng giữ nguyên DR cũ và bật SR.OVR=1, irq_o=1.`,
            en: `CPU missed reading DR=${toHex16(regs.DR)}; hardware preserves old DR and raises SR.OVR=1, irq_o=1.`,
          },
          {
            activeRegister: 'SR',
            registerAccess: 'hw_sar',
            sh: {
              switchClosed: false,
              shSample: 0,
              vCap: effectiveVin,
              chargePct: 100,
              sampleStep: config.sampleCycles,
              sampleTotal: config.sampleCycles,
            },
            sar: {
              state: 'ST_DONE',
              bitIdx: -1,
              nBits: res,
              currentCode: code2,
              trialCode: code2,
              decidedMask: levels - 1,
              vDac: (code2 / levels) * ADC_VREF,
              compOut: 0,
              lastDecision: 'none',
              sarDone: 1,
              code12: code12Pass2,
              passIndex: 2,
            },
            activeWires: ['sar_to_regs', 'irq_line'],
            hdlFocus: { moduleId: 'adc_regs', range: SV_HL.regsDone },
            cDriverRange: C_HL.eoc,
          }
        );

        events.push({
          id: 'ev-ovr',
          tick: ovrTick,
          category: 'error',
          shortLabel: { vi: 'Tràn dữ liệu OVR', en: 'OVR Overrun' },
          register: 'SR',
          delta: 'OVR=1',
          description: {
            vi: 'Kết quả #2 bị bỏ qua vì CPU chưa đọc DR của lần #1; bật SR.OVR=1.',
            en: 'Pass #2 dropped because CPU did not read DR from pass #1; SR.OVR=1 set.',
          },
        });
      }
    );
  } else {
    // Normal / AWD: CPU reads DR and clears SR.EOC
    addPhase(
      'cpu_rd',
      { vi: 'CPU đọc DR', en: 'CPU Read DR' },
      'RD',
      '#d97706',
      () => {
        const readVal = regs.DR;
        regs.SR &= ~ADC_SR_EOC;
        const rdTick = snapshots.length;
        pushSnap(
          'cpu_rd',
          {
            vi: `CPU đọc DR=${toHex16(readVal)} — Tự xóa SR.EOC=0`,
            en: `CPU reads DR=${toHex16(readVal)} — Auto-clears SR.EOC=0`,
          },
          {
            vi:
              (regs.SR & ADC_SR_AWD) !== 0
                ? 'Đã lấy DR nhưng cờ SR.AWD vẫn giữ =1 cho tới khi phần mềm xóa.'
                : 'Đã đọc xong kết quả và giải phóng cờ ngắt EOC (irq_o=0).',
            en:
              (regs.SR & ADC_SR_AWD) !== 0
                ? 'Fetched DR, while SR.AWD remains latched until cleared by software.'
                : 'Fetched result and released EOC interrupt (irq_o=0).',
          },
          {
            activeRegister: 'DR',
            registerAccess: 'cpu_read',
            apb: { active: true, pwrite: false, penable: true, paddr: 0x4c, prdata: readVal },
            sh: {
              switchClosed: false,
              shSample: 0,
              vCap: effectiveVin,
              chargePct: 100,
              sampleStep: config.sampleCycles,
              sampleTotal: config.sampleCycles,
            },
            sar: {
              state: 'ST_IDLE',
              bitIdx: -1,
              nBits: res,
              currentCode: code1,
              trialCode: code1,
              decidedMask: levels - 1,
              vDac: (code1 / levels) * ADC_VREF,
              compOut: 0,
              lastDecision: 'none',
              sarDone: 0,
              code12: code12Pass1,
              passIndex: 1,
            },
            awdTrip: (regs.SR & ADC_SR_AWD) !== 0 ? 1 : 0,
            activeWires: ['apb_rd', ...((regs.SR & ADC_SR_AWD) !== 0 ? (['irq_line'] as AdcWireId[]) : [])],
            hdlFocus: { moduleId: 'adc_regs', range: SV_HL.regsReadDr },
            cDriverRange: C_HL.readDr,
          }
        );

        events.push({
          id: 'ev-rd',
          tick: rdTick,
          category: 'rx',
          shortLabel: { vi: 'CPU đọc DR', en: 'CPU Reads DR' },
          register: 'DR',
          delta: 'EOC=0',
          description: {
            vi: `Đọc DR=${toHex16(readVal)} (mã ${code1}), tự xóa SR.EOC.`,
            en: `Read DR=${toHex16(readVal)} (code ${code1}), clearing SR.EOC.`,
          },
        });
      }
    );
  }

  // Final Done summary snapshot
  addPhase(
    'done',
    { vi: 'Hoàn tất', en: 'Done' },
    'END',
    '#57534e',
    () => {
      pushSnap(
        'done',
        {
          vi:
            config.scenario === 'ovr'
              ? 'Kết thúc mô phỏng — Đã bắt lỗi tràn SR.OVR=1'
              : (regs.SR & ADC_SR_AWD) !== 0
                ? 'Kết thúc mô phỏng — Đã kích cảnh báo SR.AWD=1'
                : `Hoàn tất — Vin=${effectiveVin.toFixed(2)}V → mã ${code1} (${toHex16(dr1)})`,
          en:
            config.scenario === 'ovr'
              ? 'Simulation complete — Overrun fault SR.OVR=1 captured'
              : (regs.SR & ADC_SR_AWD) !== 0
                ? 'Simulation complete — Watchdog alert SR.AWD=1 triggered'
                : `Complete — Vin=${effectiveVin.toFixed(2)}V → code ${code1} (${toHex16(dr1)})`,
        },
        {
          vi: 'Dùng thanh tua hoặc nhấp đồ thị sóng để kiểm tra từng bước thử bit SAR.',
          en: 'Scrub the timeline or click the waveform to inspect each SAR bit trial.',
        },
        {
          activeRegister: 'SR',
          registerAccess: 'none',
          sh: {
            switchClosed: false,
            shSample: 0,
            vCap: effectiveVin,
            chargePct: 100,
            sampleStep: config.sampleCycles,
            sampleTotal: config.sampleCycles,
          },
          sar: {
            state: 'ST_IDLE',
            bitIdx: -1,
            nBits: res,
            currentCode: code1,
            trialCode: code1,
            decidedMask: levels - 1,
            vDac: (code1 / levels) * ADC_VREF,
            compOut: 0,
            lastDecision: 'none',
            sarDone: 0,
            code12: code12Pass1,
            passIndex: config.scenario === 'ovr' ? 2 : 1,
          },
          awdTrip: (regs.SR & ADC_SR_AWD) !== 0 ? 1 : 0,
          activeWires: computeIrq(regs) ? ['irq_line'] : [],
          hdlFocus: { moduleId: 'adc_top', range: SV_HL.topAll },
          cDriverRange: C_HL.readDr,
        }
      );
    }
  );

  return {
    snapshots,
    phases: phaseMarks,
    events,
    effectiveVin,
    expectedCode: code1,
    expectedDr: dr1,
    expectedCode12: code12Pass1,
    awdRaisedVin,
    htrVolts,
  };
}
