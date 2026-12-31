import type { RegisterDef } from '../../platform/types';

export const ADC1_BASE = 0x40012400;
export const ADC1_BASE_HEX = '0x40012400UL';
export const ADC_VREF = 3.3;
export const ADC_HTR_DEFAULT = 0x0c00; // 3072 / 4096 * 3.30V = 2.475V (~2.48V)

// Status Register (SR, 0x00) bitmasks
export const ADC_SR_AWD = 1 << 0;
export const ADC_SR_EOC = 1 << 1;
export const ADC_SR_STRT = 1 << 4;
export const ADC_SR_OVR = 1 << 5;

// Control Register 1 (CR1, 0x04) bitmasks
export const ADC_CR1_AWDCH_MASK = 0x1f;
export const ADC_CR1_EOCIE = 1 << 5;
export const ADC_CR1_AWDIE = 1 << 6;
export const ADC_CR1_AWDEN = 1 << 23;
export const ADC_CR1_RES_SHIFT = 24;
export const ADC_CR1_RES_MASK = 0x3 << ADC_CR1_RES_SHIFT;
export const ADC_CR1_OVRIE = 1 << 26;

// Control Register 2 (CR2, 0x08) bitmasks
export const ADC_CR2_ADON = 1 << 0;
export const ADC_CR2_CONT = 1 << 1;
export const ADC_CR2_ALIGN = 1 << 11;
export const ADC_CR2_SWSTART = 1 << 30;

// Sample Time Register (SMPR, 0x0C) bitmasks
export const ADC_SMPR_SMP0_MASK = 0x7;

export type AdcRegisterId = 'SR' | 'CR1' | 'CR2' | 'SMPR' | 'HTR' | 'DR';
export type AdcResolution = 8 | 10 | 12;
export type AdcSampleCycles = 3 | 5 | 7;
export type AdcAlign = 'right' | 'left';

export const ADC_REGISTERS: RegisterDef[] = [
  {
    id: 'SR',
    name: 'SR',
    cFieldName: 'SR',
    cType: 'volatile uint32_t',
    offsetHex: '0x00',
    offsetBytes: 0x00,
    resetValue: 0x00000000,
    activeBitsWidth: 8,
    summary: {
      vi: 'Thanh ghi trạng thái (Status Register): báo cờ hoàn tất chuyển đổi EOC, bắt đầu STRT, vượt ngưỡng AWD và tràn OVR.',
      en: 'Status Register: reports end-of-conversion EOC, conversion start STRT, watchdog AWD, and overrun OVR flags.',
    },
    fields: [
      {
        name: 'OVR',
        lsb: 5,
        msb: 5,
        access: 'RC_W0',
        reset: 0,
        isError: true,
        summary: {
          vi: 'Overrun — =1 khi chuyển đổi mới hoàn tất trong lúc CPU chưa đọc DR cũ (EOC vẫn =1).',
          en: 'Overrun — set when a new conversion finishes before the CPU reads the previous DR.',
        },
      },
      {
        name: 'STRT',
        lsb: 4,
        msb: 4,
        access: 'RC_W0',
        reset: 0,
        summary: {
          vi: 'Regular channel Start flag — =1 khi quá trình lấy mẫu/chuyển đổi ADC bắt đầu.',
          en: 'Regular channel Start flag — 1 when ADC sampling/conversion has started.',
        },
      },
      {
        name: 'EOC',
        lsb: 1,
        msb: 1,
        access: 'RC_W0',
        reset: 0,
        summary: {
          vi: 'End of Conversion — =1 khi SAR chốt kết quả vào DR; tự xóa khi CPU đọc DR.',
          en: 'End of Conversion — 1 when SAR latches result into DR; cleared by reading DR.',
        },
      },
      {
        name: 'AWD',
        lsb: 0,
        msb: 0,
        access: 'RC_W0',
        reset: 0,
        isError: true,
        summary: {
          vi: 'Analog Watchdog flag — =1 khi giá trị chuyển đổi vượt ngưỡng cao HTR.',
          en: 'Analog Watchdog flag — 1 when the converted value exceeds high threshold HTR.',
        },
      },
    ],
  },
  {
    id: 'CR1',
    name: 'CR1',
    cFieldName: 'CR1',
    cType: 'volatile uint32_t',
    offsetHex: '0x04',
    offsetBytes: 0x04,
    resetValue: 0x00000000,
    activeBitsWidth: 32,
    summary: {
      vi: 'Thanh ghi điều khiển 1: chọn độ phân giải RES[25:24], kênh watchdog AWDCH và bật các ngắt EOCIE/AWDIE/OVRIE.',
      en: 'Control Register 1: selects resolution RES[25:24], watchdog channel AWDCH, and EOCIE/AWDIE/OVRIE interrupts.',
    },
    fields: [
      {
        name: 'OVRIE',
        lsb: 26,
        msb: 26,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Overrun Interrupt Enable — phát irq_o khi SR.OVR = 1.',
          en: 'Overrun Interrupt Enable — asserts irq_o when SR.OVR = 1.',
        },
      },
      {
        name: 'RES',
        lsb: 24,
        msb: 25,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Resolution — 00=12-bit, 01=10-bit, 10=8-bit, 11=6-bit.',
          en: 'Resolution — 00=12-bit, 01=10-bit, 10=8-bit, 11=6-bit.',
        },
      },
      {
        name: 'AWDEN',
        lsb: 23,
        msb: 23,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Analog Watchdog Enable — kích hoạt bộ so sánh ngưỡng HTR.',
          en: 'Analog Watchdog Enable — enables HTR threshold monitoring.',
        },
      },
      {
        name: 'AWDIE',
        lsb: 6,
        msb: 6,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Analog Watchdog Interrupt Enable — phát irq_o khi SR.AWD = 1.',
          en: 'Analog Watchdog Interrupt Enable — asserts irq_o when SR.AWD = 1.',
        },
      },
      {
        name: 'EOCIE',
        lsb: 5,
        msb: 5,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'End of Conversion Interrupt Enable — phát irq_o khi SR.EOC = 1.',
          en: 'End of Conversion Interrupt Enable — asserts irq_o when SR.EOC = 1.',
        },
      },
      {
        name: 'AWDCH',
        lsb: 0,
        msb: 4,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Analog Watchdog Channel Select — chọn kênh theo dõi (mặc định CH0).',
          en: 'Analog Watchdog Channel Select — chooses monitored channel (default CH0).',
        },
      },
    ],
  },
  {
    id: 'CR2',
    name: 'CR2',
    cFieldName: 'CR2',
    cType: 'volatile uint32_t',
    offsetHex: '0x08',
    offsetBytes: 0x08,
    resetValue: 0x00000000,
    activeBitsWidth: 32,
    summary: {
      vi: 'Thanh ghi điều khiển 2: bật ADC (ADON), chế độ liên tục (CONT), căn lề DR (ALIGN) và kích hoạt bằng phần mềm (SWSTART).',
      en: 'Control Register 2: enables ADC (ADON), continuous mode (CONT), DR alignment (ALIGN), and software trigger (SWSTART).',
    },
    fields: [
      {
        name: 'SWSTART',
        lsb: 30,
        msb: 30,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Start conversion of regular channels — ghi 1 để bắt đầu pha Sample & Hold.',
          en: 'Start conversion of regular channels — write 1 to launch Sample & Hold.',
        },
      },
      {
        name: 'ALIGN',
        lsb: 11,
        msb: 11,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Data Alignment — 0: căn phải (Right), 1: căn trái trong 16-bit DR (Left).',
          en: 'Data Alignment — 0: Right-aligned, 1: Left-aligned in 16-bit DR.',
        },
      },
      {
        name: 'CONT',
        lsb: 1,
        msb: 1,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Continuous Conversion — 1 để tự động bắt đầu lần chuyển đổi kế tiếp.',
          en: 'Continuous Conversion — 1 restarts conversion automatically.',
        },
      },
      {
        name: 'ADON',
        lsb: 0,
        msb: 0,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'A/D Converter ON — cấp nguồn cho khối S&H và lõi SAR.',
          en: 'A/D Converter ON — powers up S&H frontend and SAR core.',
        },
      },
    ],
  },
  {
    id: 'SMPR',
    name: 'SMPR',
    cFieldName: 'SMPR',
    cType: 'volatile uint32_t',
    offsetHex: '0x0C',
    offsetBytes: 0x0c,
    resetValue: 0x00000000,
    activeBitsWidth: 8,
    summary: {
      vi: 'Thanh ghi thời gian lấy mẫu (Sample Time Register): quy định số chu kỳ adc_clk đóng công tắc nạp tụ S&H.',
      en: 'Sample Time Register: sets the adc_clk cycles the S&H switch closes to charge Chold.',
    },
    fields: [
      {
        name: 'SMP0',
        lsb: 0,
        msb: 2,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Channel 0 sampling cycles — 000: 3 ck, 001: 5 ck, 010: 7 ck.',
          en: 'Channel 0 sampling cycles — 000: 3 ck, 001: 5 ck, 010: 7 ck.',
        },
      },
    ],
  },
  {
    id: 'HTR',
    name: 'HTR',
    cFieldName: 'HTR',
    cType: 'volatile uint32_t',
    offsetHex: '0x24',
    offsetBytes: 0x24,
    resetValue: ADC_HTR_DEFAULT,
    activeBitsWidth: 16,
    summary: {
      vi: 'Analog Watchdog High Threshold Register (12-bit): mặc định 0x0C00 (3072 ≈ 2.48V @ 3.30V).',
      en: 'Analog Watchdog High Threshold Register (12-bit): default 0x0C00 (3072 ≈ 2.48V @ 3.30V).',
    },
    fields: [
      {
        name: 'HT',
        lsb: 0,
        msb: 11,
        access: 'RW',
        reset: ADC_HTR_DEFAULT,
        summary: {
          vi: 'Ngưỡng cao 12-bit; nếu mã quy đổi 12-bit > HT khi AWDEN=1 thì bật SR.AWD=1.',
          en: '12-bit high threshold; asserts SR.AWD=1 if 12-bit equivalent code > HT with AWDEN=1.',
        },
      },
    ],
  },
  {
    id: 'DR',
    name: 'DR',
    cFieldName: 'DR',
    cType: 'volatile uint32_t',
    offsetHex: '0x4C',
    offsetBytes: 0x4c,
    resetValue: 0x00000000,
    activeBitsWidth: 16,
    summary: {
      vi: 'Thanh ghi dữ liệu chuyển đổi (Data Register): chứa mã số đã căn phải/trái; đọc DR tự động xóa SR.EOC.',
      en: 'Data Register: holds right- or left-aligned converted code; reading DR clears SR.EOC.',
    },
    fields: [
      {
        name: 'DATA',
        lsb: 0,
        msb: 15,
        access: 'RO',
        reset: 0,
        summary: {
          vi: 'Kết quả chuyển đổi 16-bit (ALIGN=0: bit [N-1:0], ALIGN=1: dịch trái lên bit [15]).',
          en: '16-bit conversion result (ALIGN=0: LSB at bit 0, ALIGN=1: MSB justified to bit 15).',
        },
      },
    ],
  },
];

export function resBitsToCr1(res: AdcResolution): number {
  if (res === 10) return 1 << ADC_CR1_RES_SHIFT;
  if (res === 8) return 2 << ADC_CR1_RES_SHIFT;
  return 0; // 12-bit
}

export function sampleCyclesToSmpr(cycles: AdcSampleCycles): number {
  if (cycles === 5) return 0b001;
  if (cycles === 7) return 0b010;
  return 0b000; // 3 cycles
}

export function lsbStepMv(res: AdcResolution, vref = ADC_VREF): number {
  return (vref * 1000) / (1 << res);
}

/**
 * Computes exact quantized code produced by a binary-search SAR ADC
 * testing `vin >= (trial / 2^res) * vref` from MSB down to LSB.
 */
export function quantizeVin(vin: number, res: AdcResolution, vref = ADC_VREF): number {
  const clamped = Math.max(0, Math.min(vref, vin));
  const levels = 1 << res;
  let code = 0;
  for (let bit = res - 1; bit >= 0; bit--) {
    const trial = code | (1 << bit);
    const vDac = (trial / levels) * vref;
    if (clamped + 1e-12 >= vDac) {
      code = trial;
    }
  }
  return code;
}

export function to12BitEquivalent(code: number, res: AdcResolution): number {
  return code << (12 - res);
}

export function codeToVolts(code: number, res: AdcResolution, vref = ADC_VREF): number {
  return (code / (1 << res)) * vref;
}

/**
 * STM32-style DR alignment inside a 16-bit halfword.
 * Right: code in [res-1:0]. Left: MSB justified to bit 15.
 */
export function formatAlignedDr(code: number, res: AdcResolution, align: AdcAlign): number {
  const mask = (1 << res) - 1;
  const clean = code & mask;
  if (align === 'left') {
    return (clean << (16 - res)) & 0xffff;
  }
  return clean;
}

export function toHex32(val: number): string {
  return '0x' + (val >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

export function toHex16(val: number): string {
  return '0x' + (val & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}

export function toHex12(val: number): string {
  return '0x' + (val & 0x0fff).toString(16).toUpperCase().padStart(3, '0');
}

export function toBin(val: number, width: number): string {
  return (val >>> 0).toString(2).padStart(width, '0').slice(-width);
}
