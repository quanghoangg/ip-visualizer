import type { RegisterDef } from '../../platform/types';

export const WWDG_BASE = 0x40002c00;
export const WWDG_BASE_HEX = '0x40002C00UL';

// Control Register (CR) bitmasks — offset 0x00, reset 0x0000007F
export const WWDG_CR_T_MASK = 0x7f;       // T[6:0] 7-bit downcounter (0x40..0x7F)
export const WWDG_CR_WDGA = 1 << 7;       // WDGA[7] activation bit (irreversible until reset)
export const WWDG_CR_RESET = 0x0000007f;

// Configuration Register (CFR) bitmasks — offset 0x04, reset 0x0000007F
export const WWDG_CFR_W_MASK = 0x7f;      // W[6:0] window threshold value
export const WWDG_CFR_WDGTB_SHIFT = 7;
export const WWDG_CFR_WDGTB_MASK = 0x3 << WWDG_CFR_WDGTB_SHIFT; // WDGTB[8:7] prescaler
export const WWDG_CFR_EWI = 1 << 9;       // EWI[9] Early Wakeup Interrupt enable
export const WWDG_CFR_RESET = 0x0000007f;

// Status Register (SR) bitmasks — offset 0x08, reset 0x00000000
export const WWDG_SR_EWIF = 1 << 0;       // EWIF[0] Early Wakeup Interrupt Flag (RC_W0)
export const WWDG_SR_RESET = 0x00000000;

export const WWDG_T_EWI_THRESHOLD = 0x40;
export const WWDG_T_RESET_VALUE = 0x3f;

export type WdtRegisterId = 'CR' | 'CFR' | 'SR';

export const WDT_REGISTERS: RegisterDef[] = [
  {
    id: 'CR',
    name: 'CR',
    cFieldName: 'CR',
    cType: 'volatile uint32_t',
    offsetHex: '0x00',
    offsetBytes: 0x00,
    resetValue: WWDG_CR_RESET,
    activeBitsWidth: 8,
    summary: {
      vi: 'Thanh ghi điều khiển (Control Register): chứa bộ đếm xuống 7-bit T[6:0] và bit kích hoạt WDGA (chỉ xóa được khi reset).',
      en: 'Control Register: holds the 7-bit downcounter T[6:0] and activation bit WDGA (irreversible until reset).',
    },
    fields: [
      {
        name: 'WDGA',
        lsb: 7,
        msb: 7,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Activation bit — ghi 1 để bật Window Watchdog. Không thể tắt bằng phần mềm cho đến khi reset.',
          en: 'Activation bit — write 1 to enable WWDG. Cannot be cleared by software until hardware reset.',
        },
      },
      {
        name: 'T',
        lsb: 0,
        msb: 6,
        access: 'RW',
        reset: 0x7f,
        summary: {
          vi: '7-bit downcounter (reset 0x7F). Reset xảy ra khi T[6] chuyển 1→0 (0x40→0x3F) hoặc khi ghi nạp lại lúc T > W.',
          en: '7-bit downcounter (reset 0x7F). Resets MCU when T[6] flips 1→0 (0x40→0x3F) or on reload while T > W.',
        },
      },
    ],
  },
  {
    id: 'CFR',
    name: 'CFR',
    cFieldName: 'CFR',
    cType: 'volatile uint32_t',
    offsetHex: '0x04',
    offsetBytes: 0x04,
    resetValue: WWDG_CFR_RESET,
    activeBitsWidth: 10,
    summary: {
      vi: 'Thanh ghi cấu hình (Configuration Register): đặt ngưỡng cửa sổ W[6:0], bộ chia prescaler WDGTB[8:7] và ngắt sớm EWI.',
      en: 'Configuration Register: sets window threshold W[6:0], prescaler WDGTB[8:7], and Early Wakeup IRQ enable EWI.',
    },
    fields: [
      {
        name: 'EWI',
        lsb: 9,
        msb: 9,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Early Wakeup Interrupt — =1 cho phép phát irq_o khi bộ đếm chạm 0x40 (trước 1 nhịp reset 0x3F).',
          en: 'Early Wakeup Interrupt — 1 enables irq_o assertion when counter reaches 0x40 (1 step before 0x3F reset).',
        },
      },
      {
        name: 'WDGTB',
        lsb: 7,
        msb: 8,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Timer Base prescaler — 00: ÷1, 01: ÷2, 10: ÷4, 11: ÷8 chia từ xung pclk_wdt.',
          en: 'Timer Base prescaler — 00: ÷1, 01: ÷2, 10: ÷4, 11: ÷8 dividing pclk_wdt.',
        },
      },
      {
        name: 'W',
        lsb: 0,
        msb: 6,
        access: 'RW',
        reset: 0x7f,
        summary: {
          vi: 'Window value (reset 0x7F). Chỉ được nạp lại CR.T an toàn khi 0x40 ≤ T ≤ W. Đặt 0x7F để mở toàn dải (như IWDG).',
          en: 'Window value (reset 0x7F). Refreshing CR.T is safe only while 0x40 ≤ T ≤ W. Set 0x7F for free-window (IWDG-like).',
        },
      },
    ],
  },
  {
    id: 'SR',
    name: 'SR',
    cFieldName: 'SR',
    cType: 'volatile uint32_t',
    offsetHex: '0x08',
    offsetBytes: 0x08,
    resetValue: WWDG_SR_RESET,
    activeBitsWidth: 8,
    summary: {
      vi: 'Thanh ghi trạng thái (Status Register): chứa cờ cảnh báo sớm EWIF (xóa bằng cách ghi 0 — RC_W0).',
      en: 'Status Register: holds the Early Wakeup Interrupt Flag EWIF (cleared by writing 0 — RC_W0).',
    },
    fields: [
      {
        name: 'EWIF',
        lsb: 0,
        msb: 0,
        access: 'RC_W0',
        reset: 0,
        isError: true,
        summary: {
          vi: 'Early Wakeup Interrupt Flag — phần cứng đặt =1 khi CR.T == 0x40. CPU ghi 0 để xóa cờ.',
          en: 'Early Wakeup Interrupt Flag — hardware sets 1 when CR.T == 0x40. Software writes 0 to clear.',
        },
      },
    ],
  },
];

export function prescalerToWdgtb(div: 1 | 2 | 4 | 8): number {
  switch (div) {
    case 1:
      return 0;
    case 2:
      return 1;
    case 4:
      return 2;
    case 8:
      return 3;
  }
}

export function wdgtbToPrescaler(wdgtb: number): 1 | 2 | 4 | 8 {
  switch (wdgtb & 0x3) {
    case 1:
      return 2;
    case 2:
      return 4;
    case 3:
      return 8;
    default:
      return 1;
  }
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
