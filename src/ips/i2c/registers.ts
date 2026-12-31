import type { RegisterDef } from '../../platform/types';

export const I2C1_BASE = 0x40005400;
export const I2C1_BASE_HEX = '0x40005400UL';
export const I2C_DEFAULT_PCLK_HZ = 16_000_000;

// Control Register 1 (CR1) bitmasks
export const I2C_CR1_PE = 1 << 0;
export const I2C_CR1_START = 1 << 8;
export const I2C_CR1_STOP = 1 << 9;
export const I2C_CR1_ACK = 1 << 10;
export const I2C_CR1_SWRST = 1 << 15;

// Control Register 2 (CR2) bitmasks
export const I2C_CR2_FREQ_MASK = 0x3f;
export const I2C_CR2_ITERREN = 1 << 8;
export const I2C_CR2_ITEVTEN = 1 << 9;
export const I2C_CR2_ITBUFEN = 1 << 10;

// Own Address Register 1 (OAR1) bitmasks
export const I2C_OAR1_ADD_SHIFT = 1;
export const I2C_OAR1_ADD_MASK = 0x7f << 1;
export const I2C_OAR1_ADDMODE = 1 << 15;

// Status Register 1 (SR1) bitmasks
export const I2C_SR1_SB = 1 << 0;
export const I2C_SR1_ADDR = 1 << 1;
export const I2C_SR1_BTF = 1 << 2;
export const I2C_SR1_RXNE = 1 << 6;
export const I2C_SR1_TXE = 1 << 7;
export const I2C_SR1_BERR = 1 << 8;
export const I2C_SR1_ARLO = 1 << 9;
export const I2C_SR1_AF = 1 << 10;

// Status Register 2 (SR2) bitmasks
export const I2C_SR2_MSL = 1 << 0;
export const I2C_SR2_BUSY = 1 << 1;
export const I2C_SR2_TRA = 1 << 2;

// Clock Control Register (CCR) bitmasks
export const I2C_CCR_MASK = 0x0fff;
export const I2C_CCR_DUTY = 1 << 14;
export const I2C_CCR_FS = 1 << 15;

export type I2cSpeedMode = 'sm' | 'fm';
export type I2cRegisterId = 'CR1' | 'CR2' | 'OAR1' | 'DR' | 'SR1' | 'SR2' | 'CCR';

export const I2C_REGISTERS: RegisterDef[] = [
  {
    id: 'CR1',
    name: 'CR1',
    cFieldName: 'CR1',
    cType: 'volatile uint32_t',
    offsetHex: '0x00',
    offsetBytes: 0x00,
    resetValue: 0x00000000,
    activeBitsWidth: 16,
    summary: {
      vi: 'Thanh ghi điều khiển 1: bật ngoại vi PE, phát START/STOP, điều khiển ACK và soft-reset SWRST.',
      en: 'Control Register 1: enables peripheral PE, generates START/STOP, controls ACK and SWRST.',
    },
    fields: [
      {
        name: 'SWRST',
        lsb: 15,
        msb: 15,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Software Reset — =1 đặt khối I2C về trạng thái reset (giải phóng bus khi bị treo).',
          en: 'Software Reset — 1 holds I2C in reset state (useful to recover a stuck bus).',
        },
      },
      {
        name: 'ACK',
        lsb: 10,
        msb: 10,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Acknowledge Enable — =1 phát ACK sau khi nhận byte; =0 phát NACK trước STOP.',
          en: 'Acknowledge Enable — 1 sends ACK after receiving a byte; 0 sends NACK before STOP.',
        },
      },
      {
        name: 'STOP',
        lsb: 9,
        msb: 9,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Stop Generation — =1 phát điều kiện STOP (SDA 0→1 khi SCL=1) để giải phóng bus.',
          en: 'Stop Generation — 1 generates STOP condition (SDA 0→1 while SCL=1) to release bus.',
        },
      },
      {
        name: 'START',
        lsb: 8,
        msb: 8,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Start Generation — =1 phát điều kiện START (SDA 1→0 khi SCL=1), chuyển sang Master.',
          en: 'Start Generation — 1 generates START condition (SDA 1→0 while SCL=1), entering Master mode.',
        },
      },
      {
        name: 'PE',
        lsb: 0,
        msb: 0,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Peripheral Enable — =1 bật bộ I2C và giải phóng chân SCL/SDA ở chế độ open-drain.',
          en: 'Peripheral Enable — 1 enables the I2C peripheral and open-drain SCL/SDA logic.',
        },
      },
    ],
  },
  {
    id: 'CR2',
    name: 'CR2',
    cFieldName: 'CR2',
    cType: 'volatile uint32_t',
    offsetHex: '0x04',
    offsetBytes: 0x04,
    resetValue: 0x00000000,
    activeBitsWidth: 16,
    summary: {
      vi: 'Thanh ghi điều khiển 2: khai báo tần số APB FREQ[5:0] (MHz) và bật các ngắt sự kiện/bộ đệm/lỗi.',
      en: 'Control Register 2: sets APB clock FREQ[5:0] (MHz) and enables event/buffer/error interrupts.',
    },
    fields: [
      {
        name: 'ITBUFEN',
        lsb: 10,
        msb: 10,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Buffer Interrupt Enable — cho phép phát IRQ khi TXE=1 hoặc RXNE=1 (kết hợp ITEVTEN).',
          en: 'Buffer Interrupt Enable — allows IRQ on TXE=1 or RXNE=1 (when ITEVTEN=1).',
        },
      },
      {
        name: 'ITEVTEN',
        lsb: 9,
        msb: 9,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Event Interrupt Enable — phát IRQ cho các sự kiện SB, ADDR, BTF.',
          en: 'Event Interrupt Enable — asserts IRQ on SB, ADDR, and BTF events.',
        },
      },
      {
        name: 'ITERREN',
        lsb: 8,
        msb: 8,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Error Interrupt Enable — phát IRQ khi gặp lỗi BERR, ARLO hoặc AF (NACK).',
          en: 'Error Interrupt Enable — asserts IRQ on BERR, ARLO, or AF (NACK) errors.',
        },
      },
      {
        name: 'FREQ',
        lsb: 0,
        msb: 5,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Peripheral Clock Frequency — tần số PCLK1 tính theo MHz (vd: 16 MHz → 0x10).',
          en: 'Peripheral Clock Frequency — PCLK1 frequency in MHz (e.g., 16 MHz → 0x10).',
        },
      },
    ],
  },
  {
    id: 'OAR1',
    name: 'OAR1',
    cFieldName: 'OAR1',
    cType: 'volatile uint32_t',
    offsetHex: '0x08',
    offsetBytes: 0x08,
    resetValue: 0x00000000,
    activeBitsWidth: 16,
    summary: {
      vi: 'Own Address Register 1: địa chỉ 7-bit riêng của node (ADD[7:1]) và chế độ địa chỉ ADDMODE.',
      en: 'Own Address Register 1: node 7-bit own address (ADD[7:1]) and addressing mode ADDMODE.',
    },
    fields: [
      {
        name: 'ADDMODE',
        lsb: 15,
        msb: 15,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Addressing Mode — 0 = địa chỉ 7-bit, 1 = địa chỉ 10-bit.',
          en: 'Addressing Mode — 0 = 7-bit slave address, 1 = 10-bit slave address.',
        },
      },
      {
        name: 'ADD',
        lsb: 1,
        msb: 7,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Interface Address [7:1] — địa chỉ 7-bit của chính thiết bị khi hoạt động ở chế độ Slave.',
          en: 'Interface Address [7:1] — 7-bit device address used when acting as Slave.',
        },
      },
    ],
  },
  {
    id: 'DR',
    name: 'DR',
    cFieldName: 'DR',
    cType: 'volatile uint32_t',
    offsetHex: '0x10',
    offsetBytes: 0x10,
    resetValue: 0x00000000,
    activeBitsWidth: 8,
    summary: {
      vi: 'Thanh ghi dữ liệu (Data Register, offset 0x10): chứa byte địa chỉ+R/W hoặc byte dữ liệu phát/nhận MSB-first.',
      en: 'Data Register (offset 0x10): holds address+R/W byte or TX/RX data byte shifted MSB-first.',
    },
    fields: [
      {
        name: 'DR',
        lsb: 0,
        msb: 7,
        access: 'RW',
        reset: 0,
        summary: {
          vi: '8-bit Data — Ghi để phát qua SDA (MSB-first); Đọc để lấy byte vừa thu từ SDA.',
          en: '8-bit Data — Write to transmit onto SDA (MSB-first); Read to fetch received byte.',
        },
      },
    ],
  },
  {
    id: 'SR1',
    name: 'SR1',
    cFieldName: 'SR1',
    cType: 'volatile uint32_t',
    offsetHex: '0x14',
    offsetBytes: 0x14,
    resetValue: 0x00000000,
    activeBitsWidth: 16,
    summary: {
      vi: 'Thanh ghi trạng thái 1: các cờ sự kiện giao thức (SB, ADDR, BTF, RXNE, TXE) và cờ lỗi (BERR, ARLO, AF).',
      en: 'Status Register 1: protocol event flags (SB, ADDR, BTF, RXNE, TXE) and error flags (BERR, ARLO, AF).',
    },
    fields: [
      {
        name: 'AF',
        lsb: 10,
        msb: 10,
        access: 'RC_W0',
        reset: 0,
        isError: true,
        summary: {
          vi: 'Acknowledge Failure (NACK) — Slave không kéo SDA xuống 0 ở nhịp clock thứ 9.',
          en: 'Acknowledge Failure (NACK) — Slave left SDA HIGH during the 9th ACK clock slot.',
        },
      },
      {
        name: 'ARLO',
        lsb: 9,
        msb: 9,
        access: 'RC_W0',
        reset: 0,
        isError: true,
        summary: {
          vi: 'Arbitration Lost — Master khác kéo SDA=0 trong khi ta nhả SDA=1; tự hạ SR2.MSL=0.',
          en: 'Arbitration Lost — another master pulled SDA LOW while we released HIGH; clears SR2.MSL.',
        },
      },
      {
        name: 'BERR',
        lsb: 8,
        msb: 8,
        access: 'RC_W0',
        reset: 0,
        isError: true,
        summary: {
          vi: 'Bus Error — phát hiện START/STOP sai vị trí trong khung dữ liệu.',
          en: 'Bus Error — misplaced START or STOP condition detected mid-byte.',
        },
      },
      {
        name: 'TXE',
        lsb: 7,
        msb: 7,
        access: 'RO',
        reset: 0,
        summary: {
          vi: 'Data Register Empty (TX) — =1 khi DR trống, sẵn sàng nhận byte tiếp theo.',
          en: 'Data Register Empty (TX) — 1 when DR is empty and ready for next byte.',
        },
      },
      {
        name: 'RXNE',
        lsb: 6,
        msb: 6,
        access: 'RO',
        reset: 0,
        summary: {
          vi: 'Data Register Not Empty (RX) — =1 khi nhận đủ byte; xóa khi CPU đọc DR.',
          en: 'Data Register Not Empty (RX) — 1 when byte is received; cleared by reading DR.',
        },
      },
      {
        name: 'BTF',
        lsb: 2,
        msb: 2,
        access: 'RO',
        reset: 0,
        summary: {
          vi: 'Byte Transfer Finished — =1 khi cả DR và thanh ghi dịch hoàn tất byte + ACK.',
          en: 'Byte Transfer Finished — 1 when byte and ACK slot complete.',
        },
      },
      {
        name: 'ADDR',
        lsb: 1,
        msb: 1,
        access: 'RO',
        reset: 0,
        summary: {
          vi: 'Address Sent (Master) — =1 sau khi Slave ACK byte địa chỉ; xóa bằng chuỗi đọc SR1 → SR2.',
          en: 'Address Sent (Master) — 1 after Slave ACKs address byte; cleared by reading SR1 then SR2.',
        },
      },
      {
        name: 'SB',
        lsb: 0,
        msb: 0,
        access: 'RO',
        reset: 0,
        summary: {
          vi: 'Start Bit — =1 khi đã phát xong điều kiện START; xóa bằng đọc SR1 rồi ghi DR.',
          en: 'Start Bit — 1 after START condition is generated; cleared by reading SR1 then writing DR.',
        },
      },
    ],
  },
  {
    id: 'SR2',
    name: 'SR2',
    cFieldName: 'SR2',
    cType: 'volatile uint32_t',
    offsetHex: '0x18',
    offsetBytes: 0x18,
    resetValue: 0x00000000,
    activeBitsWidth: 8,
    summary: {
      vi: 'Thanh ghi trạng thái 2: báo vai trò Master (MSL), trạng thái bus bận (BUSY) và chiều truyền (TRA).',
      en: 'Status Register 2: indicates Master role (MSL), bus BUSY state, and direction (TRA).',
    },
    fields: [
      {
        name: 'TRA',
        lsb: 2,
        msb: 2,
        access: 'RO',
        reset: 0,
        summary: {
          vi: 'Transmitter/Receiver — 1 = đang phát (Master Write), 0 = đang thu (Master Read).',
          en: 'Transmitter/Receiver — 1 = transmitter (Master Write), 0 = receiver (Master Read).',
        },
      },
      {
        name: 'BUSY',
        lsb: 1,
        msb: 1,
        access: 'RO',
        reset: 0,
        summary: {
          vi: 'Bus Busy — =1 từ khi thấy START đến khi thấy STOP trên cặp dây SCL/SDA.',
          en: 'Bus Busy — 1 from START until STOP is observed on SCL/SDA.',
        },
      },
      {
        name: 'MSL',
        lsb: 0,
        msb: 0,
        access: 'RO',
        reset: 0,
        summary: {
          vi: 'Master/Slave — =1 khi ở chế độ Master; tự về 0 sau STOP hoặc mất phân xử ARLO.',
          en: 'Master/Slave — 1 in Master mode; cleared on STOP or Arbitration Lost (ARLO).',
        },
      },
    ],
  },
  {
    id: 'CCR',
    name: 'CCR',
    cFieldName: 'CCR',
    cType: 'volatile uint32_t',
    offsetHex: '0x1C',
    offsetBytes: 0x1c,
    resetValue: 0x00000000,
    activeBitsWidth: 16,
    summary: {
      vi: 'Clock Control Register: chọn chế độ Standard (100 kHz) / Fast (400 kHz), DUTY và hệ số chia CCR[11:0].',
      en: 'Clock Control Register: selects Standard (100 kHz) / Fast (400 kHz), DUTY cycle, and divider CCR[11:0].',
    },
    fields: [
      {
        name: 'F_S',
        lsb: 15,
        msb: 15,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Fast/Standard Mode — 0 = Standard Mode (Sm, ≤100 kHz), 1 = Fast Mode (Fm, ≤400 kHz).',
          en: 'Fast/Standard Mode — 0 = Standard Mode (Sm, ≤100 kHz), 1 = Fast Mode (Fm, ≤400 kHz).',
        },
      },
      {
        name: 'DUTY',
        lsb: 14,
        msb: 14,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Fm Mode Duty Cycle — 0 = t_low/t_high = 2 (div 3), 1 = t_low/t_high = 16/9 (div 25).',
          en: 'Fm Mode Duty Cycle — 0 = t_low/t_high = 2 (div 3), 1 = t_low/t_high = 16/9 (div 25).',
        },
      },
      {
        name: 'CCR',
        lsb: 0,
        msb: 11,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Clock Control Divider — Sm: PCLK/(2×F_scl); Fm(DUTY=0): PCLK/(3×F_scl).',
          en: 'Clock Control Divider — Sm: PCLK/(2×F_scl); Fm(DUTY=0): PCLK/(3×F_scl).',
        },
      },
    ],
  },
];

export interface CcrResult {
  ccrReg: number;
  divider: number;
  fastMode: boolean;
  duty: 0 | 1;
  targetHz: number;
  actualHz: number;
  errorPct: number;
}

/**
 * Computes STM32-style I2C CCR register value for Sm (100 kHz) or Fm (400 kHz).
 * - Sm (F_S=0):       T_scl = 2 * CCR * T_pclk
 * - Fm (F_S=1,DUTY=0): T_scl = 3 * CCR * T_pclk (t_low/t_high = 2/1)
 * - Fm (F_S=1,DUTY=1): T_scl = 25 * CCR * T_pclk (t_low/t_high = 16/9)
 */
export function computeCcr(
  pclkHz: number,
  speedMode: I2cSpeedMode,
  duty: 0 | 1 = 0,
): CcrResult {
  const fastMode = speedMode === 'fm';
  const targetHz = fastMode ? 400_000 : 100_000;
  const effectiveDuty: 0 | 1 = fastMode ? duty : 0;
  const mult = !fastMode ? 2 : effectiveDuty === 0 ? 3 : 25;

  const dividerRaw = Math.round(pclkHz / (mult * targetHz));
  const minDiv = fastMode ? 1 : 4;
  const divider = Math.max(minDiv, Math.min(0x0fff, dividerRaw));

  const ccrReg =
    (fastMode ? I2C_CCR_FS : 0) |
    (effectiveDuty === 1 ? I2C_CCR_DUTY : 0) |
    (divider & I2C_CCR_MASK);

  const actualHz = pclkHz / (mult * divider);
  const errorPct = ((actualHz - targetHz) / targetHz) * 100;

  return {
    ccrReg: ccrReg >>> 0,
    divider,
    fastMode,
    duty: effectiveDuty,
    targetHz,
    actualHz,
    errorPct,
  };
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

export function toHex7(val: number): string {
  return '0x' + (val & 0x7f).toString(16).toUpperCase().padStart(2, '0');
}

export function toBin(val: number, width: number): string {
  return (val >>> 0).toString(2).padStart(width, '0').slice(-width);
}
