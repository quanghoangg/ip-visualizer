import type { RegisterDef } from '../../platform/types';

export const GPIOA_BASE = 0x40020000;
export const GPIOA_BASE_HEX = '0x40020000UL';

// MODER 2-bit pin modes
export const GPIO_MODE_INPUT = 0b00;
export const GPIO_MODE_OUTPUT = 0b01;
export const GPIO_MODE_AF = 0b10;
export const GPIO_MODE_ANALOG = 0b11;

// PUPDR 2-bit pull configurations
export const GPIO_PUPD_NONE = 0b00;
export const GPIO_PUPD_UP = 0b01;
export const GPIO_PUPD_DOWN = 0b10;

// LCKR key bit (bit 16)
export const GPIO_LCKR_LCKK = 1 << 16;

// BSRR reset shift (BR[23:16])
export const GPIO_BSRR_BR_SHIFT = 16;

export const GPIO_PIN_COUNT = 8; // Modeling PA0..PA7

export type GpioRegisterId = 'MODER' | 'OTYPER' | 'PUPDR' | 'IDR' | 'ODR' | 'BSRR' | 'LCKR';

export const GPIO_REGISTERS: RegisterDef[] = [
  {
    id: 'MODER',
    name: 'MODER',
    cFieldName: 'MODER',
    cType: 'volatile uint32_t',
    offsetHex: '0x00',
    offsetBytes: 0x00,
    resetValue: 0x00000000,
    activeBitsWidth: 16,
    summary: {
      vi: 'Thanh ghi chế độ chân (Mode Register): 2 bit cho mỗi chân PA0..PA7 (00=Input, 01=Output, 10=AF, 11=Analog). Bị khóa khi LCKR.LCKK=1.',
      en: 'Port Mode Register: 2 bits per pin PA0..PA7 (00=Input, 01=Output, 10=AF, 11=Analog). Protected when LCKR.LCKK=1.',
    },
    fields: Array.from({ length: GPIO_PIN_COUNT }, (_, idx) => {
      const i = GPIO_PIN_COUNT - 1 - idx;
      return {
        name: `MODE${i}`,
        lsb: i * 2,
        msb: i * 2 + 1,
        access: 'RW' as const,
        reset: 0,
        summary: {
          vi: `Chế độ chân PA${i}: 00=Input, 01=Output, 10=Alternate Function, 11=Analog.`,
          en: `PA${i} mode: 00=Input, 01=Output, 10=Alternate Function, 11=Analog.`,
        },
      };
    }),
  },
  {
    id: 'OTYPER',
    name: 'OTYPER',
    cFieldName: 'OTYPER',
    cType: 'volatile uint32_t',
    offsetHex: '0x04',
    offsetBytes: 0x04,
    resetValue: 0x00000000,
    activeBitsWidth: 8,
    summary: {
      vi: 'Thanh ghi kiểu ngõ ra (Output Type Register): 0 = Push-Pull (cặp P-MOS + N-MOS), 1 = Open-Drain (chỉ N-MOS, cần Pull-Up).',
      en: 'Output Type Register: 0 = Push-Pull (P-MOS + N-MOS), 1 = Open-Drain (N-MOS only, needs Pull-Up for HIGH).',
    },
    fields: Array.from({ length: GPIO_PIN_COUNT }, (_, idx) => {
      const i = GPIO_PIN_COUNT - 1 - idx;
      return {
        name: `OT${i}`,
        lsb: i,
        msb: i,
        access: 'RW' as const,
        reset: 0,
        summary: {
          vi: `Kiểu ngõ ra PA${i}: 0 = Push-Pull, 1 = Open-Drain.`,
          en: `PA${i} output type: 0 = Push-Pull, 1 = Open-Drain.`,
        },
      };
    }),
  },
  {
    id: 'PUPDR',
    name: 'PUPDR',
    cFieldName: 'PUPDR',
    cType: 'volatile uint32_t',
    offsetHex: '0x0C',
    offsetBytes: 0x0c,
    resetValue: 0x00000000,
    activeBitsWidth: 16,
    summary: {
      vi: 'Thanh ghi trở kéo (Pull-Up/Pull-Down Register): 2 bit mỗi chân (00=None/Floating, 01=Pull-Up tới VDD, 10=Pull-Down tới GND).',
      en: 'Pull-Up/Pull-Down Register: 2 bits per pin (00=None/Floating, 01=Pull-Up to VDD, 10=Pull-Down to GND).',
    },
    fields: Array.from({ length: GPIO_PIN_COUNT }, (_, idx) => {
      const i = GPIO_PIN_COUNT - 1 - idx;
      return {
        name: `PUPD${i}`,
        lsb: i * 2,
        msb: i * 2 + 1,
        access: 'RW' as const,
        reset: 0,
        summary: {
          vi: `Trở kéo PA${i}: 00=No pull, 01=Pull-Up, 10=Pull-Down.`,
          en: `PA${i} pull resistor: 00=No pull, 01=Pull-Up, 10=Pull-Down.`,
        },
      };
    }),
  },
  {
    id: 'IDR',
    name: 'IDR',
    cFieldName: 'IDR',
    cType: 'volatile uint32_t',
    offsetHex: '0x10',
    offsetBytes: 0x10,
    resetValue: 0x00000000,
    activeBitsWidth: 8,
    summary: {
      vi: 'Thanh ghi dữ liệu vào (Input Data Register, RO): phản ánh mức logic trên pad PA0..PA7 sau Schmitt Trigger và 2-FF Synchronizer.',
      en: 'Input Data Register (RO): reflects pad PA0..PA7 levels after Schmitt Trigger and 2-FF Synchronizer.',
    },
    fields: Array.from({ length: GPIO_PIN_COUNT }, (_, idx) => {
      const i = GPIO_PIN_COUNT - 1 - idx;
      return {
        name: `ID${i}`,
        lsb: i,
        msb: i,
        access: 'RO' as const,
        reset: 0,
        summary: {
          vi: `Dữ liệu ngõ vào đồng bộ hóa của chân PA${i}.`,
          en: `Synchronized input logic level sampled from PA${i}.`,
        },
      };
    }),
  },
  {
    id: 'ODR',
    name: 'ODR',
    cFieldName: 'ODR',
    cType: 'volatile uint32_t',
    offsetHex: '0x14',
    offsetBytes: 0x14,
    resetValue: 0x00000000,
    activeBitsWidth: 8,
    summary: {
      vi: 'Thanh ghi dữ liệu ra (Output Data Register, RW): điều khiển tầng P-MOS/N-MOS. Lưu ý: ghi RMW vào ODR dễ gặp race condition với ISR!',
      en: 'Output Data Register (RW): drives the P-MOS/N-MOS stage. Caution: RMW updates to ODR are vulnerable to ISR race conditions!',
    },
    fields: Array.from({ length: GPIO_PIN_COUNT }, (_, idx) => {
      const i = GPIO_PIN_COUNT - 1 - idx;
      return {
        name: `OD${i}`,
        lsb: i,
        msb: i,
        access: 'RW' as const,
        reset: 0,
        summary: {
          vi: `Giá trị ngõ ra của chân PA${i}. Có thể cập nhật nguyên tử thông qua BSRR.`,
          en: `Output data latch for PA${i}. Can be updated atomically via BSRR.`,
        },
      };
    }),
  },
  {
    id: 'BSRR',
    name: 'BSRR',
    cFieldName: 'BSRR',
    cType: 'volatile uint32_t',
    offsetHex: '0x18',
    offsetBytes: 0x18,
    resetValue: 0x00000000,
    activeBitsWidth: 24,
    summary: {
      vi: 'Bit Set/Reset Register (WO): ghi nguyên tử 1 chu kỳ HCLK không cần đọc ODR. BS[7:0] đặt mức 1, BR[23:16] xóa về 0 (BS ưu tiên hơn BR).',
      en: 'Bit Set/Reset Register (WO): single-cycle atomic write with no ODR read. BS[7:0] sets pins, BR[23:16] resets pins (BS wins over BR).',
    },
    fields: [
      {
        name: 'BR[7:0]',
        lsb: 16,
        msb: 23,
        access: 'WO',
        reset: 0,
        summary: {
          vi: 'Bit Reset (bits 23:16): ghi 1 để xóa ODR[n] = 0 nguyên tử.',
          en: 'Bit Reset (bits 23:16): writing 1 atomically clears ODR[n] = 0.',
        },
      },
      {
        name: 'BS[7:0]',
        lsb: 0,
        msb: 7,
        access: 'WO',
        reset: 0,
        summary: {
          vi: 'Bit Set (bits 7:0): ghi 1 để đặt ODR[n] = 1 nguyên tử (ưu tiên cao hơn BR khi cùng ghi 1).',
          en: 'Bit Set (bits 7:0): writing 1 atomically sets ODR[n] = 1 (takes priority over BR if both are 1).',
        },
      },
    ],
  },
  {
    id: 'LCKR',
    name: 'LCKR',
    cFieldName: 'LCKR',
    cType: 'volatile uint32_t',
    offsetHex: '0x1C',
    offsetBytes: 0x1c,
    resetValue: 0x00000000,
    activeBitsWidth: 24,
    summary: {
      vi: 'Configuration Lock Register: khóa MODER cho tới lần Reset kế tiếp qua chuỗi khóa 4 bước trên LCKK[16]: ghi 1 → ghi 0 → ghi 1 → đọc.',
      en: 'Configuration Lock Register: locks MODER until next reset via the 4-step key sequence on LCKK[16]: write 1 → write 0 → write 1 → read.',
    },
    fields: [
      {
        name: 'LCKK',
        lsb: 16,
        msb: 16,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Lock Key bit [16]: thực hiện đúng chuỗi 1→0→1→read để chốt trạng thái khóa.',
          en: 'Lock Key bit [16]: execute exact 1→0→1→read sequence to activate lock.',
        },
      },
      {
        name: 'LCK[7:0]',
        lsb: 0,
        msb: 7,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Mặt nạ các chân PA0..PA7 cần khóa thanh ghi cấu hình MODER.',
          en: 'Bitmask selecting which pins PA0..PA7 have their MODER bits locked.',
        },
      },
    ],
  },
];

/**
 * Single-cycle STM32 BSRR update rule: BS[7:0] takes priority over BR[23:16].
 */
export function applyBsrr(odr: number, bsrr: number): number {
  const bs = bsrr & 0xff;
  const br = (bsrr >>> GPIO_BSRR_BR_SHIFT) & 0xff;
  return ((odr & ~br) | bs) & 0xff;
}

export function setModerPin(moder: number, pin: number, mode: number): number {
  const shift = pin * 2;
  return ((moder & ~(0b11 << shift)) | ((mode & 0b11) << shift)) >>> 0;
}

export function getModerPin(moder: number, pin: number): number {
  return (moder >>> (pin * 2)) & 0b11;
}

export function setPupdrPin(pupdr: number, pin: number, pull: number): number {
  const shift = pin * 2;
  return ((pupdr & ~(0b11 << shift)) | ((pull & 0b11) << shift)) >>> 0;
}

export function getPupdrPin(pupdr: number, pin: number): number {
  return (pupdr >>> (pin * 2)) & 0b11;
}

export function toHex32(val: number): string {
  return '0x' + (val >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

export function toHex16(val: number): string {
  return '0x' + (val & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}

export function toHex8(val: number): string {
  return '0x' + (val & 0xff).toString(16).toUpperCase().padStart(2, '0');
}

export function toBin(val: number, width: number): string {
  return (val >>> 0).toString(2).padStart(width, '0').slice(-width);
}
