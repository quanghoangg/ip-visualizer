import type { RegisterDef } from '../../platform/types';

export const UART1_BASE = 0x40011000;
export const UART1_BASE_HEX = '0x40011000UL';

// Status Register (SR) bitmasks
export const UART_SR_PE = 1 << 0;
export const UART_SR_FE = 1 << 1;
export const UART_SR_ORE = 1 << 3;
export const UART_SR_IDLE = 1 << 4;
export const UART_SR_RXNE = 1 << 5;
export const UART_SR_TC = 1 << 6;
export const UART_SR_TXE = 1 << 7;

// Control Register 1 (CR1) bitmasks
export const UART_CR1_RE = 1 << 2;
export const UART_CR1_TE = 1 << 3;
export const UART_CR1_RXNEIE = 1 << 5;
export const UART_CR1_TXEIE = 1 << 7;
export const UART_CR1_PS = 1 << 9;
export const UART_CR1_PCE = 1 << 10;
export const UART_CR1_M = 1 << 12;
export const UART_CR1_UE = 1 << 13;

// Control Register 2 (CR2) bitmasks
export const UART_CR2_STOP_SHIFT = 12;
export const UART_CR2_STOP_2 = 2 << UART_CR2_STOP_SHIFT;

export const UART_SR_RESET = UART_SR_TXE | UART_SR_TC; // 0x000000C0

export type UartRegisterId = 'SR' | 'DR' | 'BRR' | 'CR1' | 'CR2';

export const UART_REGISTERS: RegisterDef[] = [
  {
    id: 'SR',
    name: 'SR',
    cFieldName: 'SR',
    cType: 'volatile uint32_t',
    offsetHex: '0x00',
    offsetBytes: 0x00,
    resetValue: UART_SR_RESET,
    activeBitsWidth: 8,
    summary: {
      vi: 'Thanh ghi trạng thái (Status Register): phản ánh trạng thái bộ đệm TX/RX và các cờ lỗi phần cứng.',
      en: 'Status Register: reflects TX/RX buffer states and hardware error flags.',
    },
    fields: [
      {
        name: 'TXE',
        lsb: 7,
        msb: 7,
        access: 'RO',
        reset: 1,
        summary: {
          vi: 'Transmit Data Register Empty — =1 khi TDR trống, sẵn sàng nhận byte mới từ CPU.',
          en: 'Transmit Data Register Empty — 1 when TDR is empty and ready for CPU write.',
        },
      },
      {
        name: 'TC',
        lsb: 6,
        msb: 6,
        access: 'RC_W0',
        reset: 1,
        summary: {
          vi: 'Transmission Complete — =1 khi cả TDR và TX Shift Register đã phát xong bit Stop.',
          en: 'Transmission Complete — 1 when both TDR and TX Shift Register finish the Stop bit.',
        },
      },
      {
        name: 'RXNE',
        lsb: 5,
        msb: 5,
        access: 'RC_W0',
        reset: 0,
        summary: {
          vi: 'Read Data Register Not Empty — =1 khi RDR có byte mới; tự xóa khi CPU đọc DR.',
          en: 'Read Data Register Not Empty — 1 when RDR holds a new byte; cleared by reading DR.',
        },
      },
      {
        name: 'IDLE',
        lsb: 4,
        msb: 4,
        access: 'RO',
        reset: 0,
        summary: {
          vi: 'IDLE Line Detected — phát hiện đường RX rảnh liên tục 1 khung bit.',
          en: 'IDLE Line Detected — RX line stayed idle for one full frame.',
        },
      },
      {
        name: 'ORE',
        lsb: 3,
        msb: 3,
        access: 'RO',
        reset: 0,
        isError: true,
        summary: {
          vi: 'Overrun Error — byte mới đến khi RXNE vẫn =1 (CPU chưa kịp đọc DR).',
          en: 'Overrun Error — new byte arrived while RXNE was still 1 (CPU missed reading DR).',
        },
      },
      {
        name: 'FE',
        lsb: 1,
        msb: 1,
        access: 'RO',
        reset: 0,
        isError: true,
        summary: {
          vi: 'Framing Error — không thấy mức HIGH ở bit Stop (thường do lệch baudrate hoặc nhiễu).',
          en: 'Framing Error — expected Stop bit was LOW (typically baud mismatch or noise).',
        },
      },
      {
        name: 'PE',
        lsb: 0,
        msb: 0,
        access: 'RO',
        reset: 0,
        isError: true,
        summary: {
          vi: 'Parity Error — bit chẵn/lẻ nhận được không khớp dữ liệu.',
          en: 'Parity Error — received parity bit does not match data bits.',
        },
      },
    ],
  },
  {
    id: 'DR',
    name: 'DR',
    cFieldName: 'DR',
    cType: 'volatile uint32_t',
    offsetHex: '0x04',
    offsetBytes: 0x04,
    resetValue: 0x00000000,
    activeBitsWidth: 9,
    summary: {
      vi: 'Thanh ghi dữ liệu (Data Register): cùng địa chỉ 0x04 nhưng bên trong tách 2 thanh ghi vật lý — Ghi vào TDR, Đọc từ RDR.',
      en: 'Data Register: shared address 0x04 backed by two physical registers — CPU writes TDR, reads RDR.',
    },
    fields: [
      {
        name: 'DR',
        lsb: 0,
        msb: 8,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Ghi: nạp byte phát vào TDR (xóa TXE). Đọc: lấy byte nhận từ RDR (xóa RXNE).',
          en: 'Write: loads transmit byte into TDR (clears TXE). Read: fetches received byte from RDR (clears RXNE).',
        },
      },
    ],
  },
  {
    id: 'BRR',
    name: 'BRR',
    cFieldName: 'BRR',
    cType: 'volatile uint32_t',
    offsetHex: '0x08',
    offsetBytes: 0x08,
    resetValue: 0x00000000,
    activeBitsWidth: 16,
    summary: {
      vi: 'Thanh ghi tốc độ Baud (Baud Rate Register): chia xung PCLK cho 16× oversampling theo dạng fixed-point Q12.4.',
      en: 'Baud Rate Register: Q12.4 fixed-point divider feeding the 16× oversampling baud generator.',
    },
    fields: [
      {
        name: 'DIV_Mantissa',
        lsb: 4,
        msb: 15,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Phần nguyên của USARTDIV = PCLK / (16 × Baud).',
          en: 'Integer part of USARTDIV = PCLK / (16 × Baud).',
        },
      },
      {
        name: 'DIV_Fraction',
        lsb: 0,
        msb: 3,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Phần thập phân (bước 1/16) của USARTDIV, đã làm tròn.',
          en: 'Fractional part (1/16 step) of USARTDIV, rounded.',
        },
      },
    ],
  },
  {
    id: 'CR1',
    name: 'CR1',
    cFieldName: 'CR1',
    cType: 'volatile uint32_t',
    offsetHex: '0x0C',
    offsetBytes: 0x0c,
    resetValue: 0x00000000,
    activeBitsWidth: 16,
    summary: {
      vi: 'Thanh ghi điều khiển 1: bật/tắt khối UART, TX/RX, độ dài khung, parity và ngắt.',
      en: 'Control Register 1: enables UART, TX/RX engines, word length, parity, and interrupts.',
    },
    fields: [
      {
        name: 'UE',
        lsb: 13,
        msb: 13,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'USART Enable — =1 để bật toàn bộ khối ngoại vi UART.',
          en: 'USART Enable — 1 enables the entire UART peripheral.',
        },
      },
      {
        name: 'M',
        lsb: 12,
        msb: 12,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Word Length — trong bản mô phỏng này: 0 = 8 bit (khi không parity), 1 = thêm 1 bit parity / mở rộng khung.',
          en: 'Word Length — 0 = 8 data bits, 1 = 9-bit frame (e.g., 8 data + 1 parity).',
        },
      },
      {
        name: 'PCE',
        lsb: 10,
        msb: 10,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Parity Control Enable — =1 để bật bộ sinh và kiểm tra bit Parity.',
          en: 'Parity Control Enable — 1 enables parity generation and checking.',
        },
      },
      {
        name: 'PS',
        lsb: 9,
        msb: 9,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Parity Selection — 0 = Even (chẵn), 1 = Odd (lẻ).',
          en: 'Parity Selection — 0 = Even parity, 1 = Odd parity.',
        },
      },
      {
        name: 'TXEIE',
        lsb: 7,
        msb: 7,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'TXE Interrupt Enable — phát IRQ khi SR.TXE = 1.',
          en: 'TXE Interrupt Enable — asserts IRQ when SR.TXE = 1.',
        },
      },
      {
        name: 'RXNEIE',
        lsb: 5,
        msb: 5,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'RXNE Interrupt Enable — phát IRQ khi SR.RXNE = 1 hoặc SR.ORE = 1.',
          en: 'RXNE Interrupt Enable — asserts IRQ when SR.RXNE = 1 or SR.ORE = 1.',
        },
      },
      {
        name: 'TE',
        lsb: 3,
        msb: 3,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Transmitter Enable — kích hoạt khối phát uart_tx.',
          en: 'Transmitter Enable — activates uart_tx.',
        },
      },
      {
        name: 'RE',
        lsb: 2,
        msb: 2,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Receiver Enable — kích hoạt khối thu uart_rx & bộ oversampling.',
          en: 'Receiver Enable — activates uart_rx & oversampling engine.',
        },
      },
    ],
  },
  {
    id: 'CR2',
    name: 'CR2',
    cFieldName: 'CR2',
    cType: 'volatile uint32_t',
    offsetHex: '0x10',
    offsetBytes: 0x10,
    resetValue: 0x00000000,
    activeBitsWidth: 16,
    summary: {
      vi: 'Thanh ghi điều khiển 2: cấu hình số lượng bit Stop (00 = 1 stop, 10 = 2 stop).',
      en: 'Control Register 2: configures Stop bit count (00 = 1 stop, 10 = 2 stop).',
    },
    fields: [
      {
        name: 'STOP',
        lsb: 12,
        msb: 13,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'STOP bits — 2b00 = 1 bit Stop, 2b10 = 2 bit Stop.',
          en: 'STOP bits — 2b00 = 1 Stop bit, 2b10 = 2 Stop bits.',
        },
      },
    ],
  },
];

export interface BrrResult {
  brr: number;
  mantissa: number;
  fraction: number;
  usartDiv: number;
  actualBaud: number;
  errorPct: number;
}

/**
 * Computes STM32-style fractional BRR (Q12.4) for 16x oversampling.
 */
export function computeBrr(pclkHz: number, baud: number): BrrResult {
  const usartDiv = pclkHz / (16 * baud);
  const mantissa = Math.floor(usartDiv);
  const fractionRaw = Math.round((usartDiv - mantissa) * 16);

  const adjustedMantissa = fractionRaw === 16 ? mantissa + 1 : mantissa;
  const adjustedFraction = fractionRaw === 16 ? 0 : fractionRaw;
  const brr = ((adjustedMantissa & 0x0fff) << 4) | (adjustedFraction & 0x0f);

  const effectiveDiv = adjustedMantissa + adjustedFraction / 16;
  const actualBaud = pclkHz / (16 * effectiveDiv);
  const errorPct = ((actualBaud - baud) / baud) * 100;

  return {
    brr,
    mantissa: adjustedMantissa,
    fraction: adjustedFraction,
    usartDiv,
    actualBaud,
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

export function toBin(val: number, width: number): string {
  return (val >>> 0).toString(2).padStart(width, '0').slice(-width);
}

export function formatAscii(byte: number): string {
  const b = byte & 0xff;
  if (b >= 32 && b <= 126) {
    return `'${String.fromCharCode(b)}'`;
  }
  return 'CTRL';
}
