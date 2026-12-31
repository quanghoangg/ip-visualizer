import type { RegisterDef } from '../../platform/types';

export const SPI1_BASE = 0x40013000;
export const SPI1_BASE_HEX = '0x40013000UL';

// Control Register 1 (CR1) bitmasks
export const SPI_CR1_CPHA = 1 << 0;
export const SPI_CR1_CPOL = 1 << 1;
export const SPI_CR1_MSTR = 1 << 2;
export const SPI_CR1_BR_SHIFT = 3;
export const SPI_CR1_BR_MASK = 0x7 << SPI_CR1_BR_SHIFT;
export const SPI_CR1_SPE = 1 << 6;
export const SPI_CR1_LSBFIRST = 1 << 7;
export const SPI_CR1_SSI = 1 << 8;
export const SPI_CR1_SSM = 1 << 9;
export const SPI_CR1_DFF = 1 << 11;

// Control Register 2 (CR2) bitmasks
export const SPI_CR2_RXDMAEN = 1 << 0;
export const SPI_CR2_TXDMAEN = 1 << 1;
export const SPI_CR2_SSOE = 1 << 2;
export const SPI_CR2_ERRIE = 1 << 5;
export const SPI_CR2_RXNEIE = 1 << 6;
export const SPI_CR2_TXEIE = 1 << 7;

// Status Register (SR) bitmasks
export const SPI_SR_RXNE = 1 << 0;
export const SPI_SR_TXE = 1 << 1;
export const SPI_SR_MODF = 1 << 5;
export const SPI_SR_OVR = 1 << 6;
export const SPI_SR_BSY = 1 << 7;

export const SPI_SR_RESET = SPI_SR_TXE; // 0x00000002

export type SpiRegisterId = 'CR1' | 'CR2' | 'SR' | 'DR';

export const SPI_REGISTERS: RegisterDef[] = [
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
      vi: 'Thanh ghi điều khiển 1: chọn SPI Mode (CPOL/CPHA), Master, tốc độ BR, độ rộng DFF (8/16-bit), thứ tự bit và bật SPE.',
      en: 'Control Register 1: configures SPI Mode (CPOL/CPHA), Master, BR prescaler, DFF width (8/16-bit), bit order, and SPE enable.',
    },
    fields: [
      {
        name: 'DFF',
        lsb: 11,
        msb: 11,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Data Frame Format — 0 = 8-bit data, 1 = 16-bit data.',
          en: 'Data Frame Format — 0 = 8-bit frame, 1 = 16-bit frame.',
        },
      },
      {
        name: 'SSM',
        lsb: 9,
        msb: 9,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Software Slave Management — 1 = NSS nội bộ lấy từ bit SSI; 0 = dùng chân NSS phần cứng.',
          en: 'Software Slave Management — 1 = internal NSS driven by SSI; 0 = hardware NSS pin.',
        },
      },
      {
        name: 'SSI',
        lsb: 8,
        msb: 8,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Internal Slave Select — giá trị NSS nội bộ khi SSM=1 (giữ =1 ở Master để tránh MODF).',
          en: 'Internal Slave Select — internal NSS level when SSM=1 (keep 1 in Master to avoid MODF).',
        },
      },
      {
        name: 'LSBFIRST',
        lsb: 7,
        msb: 7,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Frame Format — 0 = MSB first (chuẩn), 1 = LSB first.',
          en: 'Frame Format — 0 = MSB transmitted first, 1 = LSB transmitted first.',
        },
      },
      {
        name: 'SPE',
        lsb: 6,
        msb: 6,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'SPI Enable — =1 bật ngoại vi SPI. Tự bị xóa về 0 khi xảy ra lỗi MODF.',
          en: 'SPI Enable — 1 enables the SPI peripheral. Automatically cleared by hardware on MODF.',
        },
      },
      {
        name: 'BR',
        lsb: 3,
        msb: 5,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Baud Rate Control — chia tần PCLK từ /2 (000) đến /256 (111) để sinh xung SCK.',
          en: 'Baud Rate Control — divides PCLK from /2 (000) up to /256 (111) to generate SCK.',
        },
      },
      {
        name: 'MSTR',
        lsb: 2,
        msb: 2,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Master Selection — 1 = Master, 0 = Slave. Tự xóa về 0 khi xảy ra lỗi MODF.',
          en: 'Master Selection — 1 = Master, 0 = Slave. Automatically cleared by hardware on MODF.',
        },
      },
      {
        name: 'CPOL',
        lsb: 1,
        msb: 1,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Clock Polarity — mức logic của SCK khi rảnh (0 = LOW, 1 = HIGH).',
          en: 'Clock Polarity — SCK idle level (0 = LOW, 1 = HIGH).',
        },
      },
      {
        name: 'CPHA',
        lsb: 0,
        msb: 0,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Clock Phase — 0 = lấy mẫu ở cạnh đầu (leading edge), 1 = lấy mẫu ở cạnh sau (trailing edge).',
          en: 'Clock Phase — 0 = sample on leading clock edge, 1 = sample on trailing clock edge.',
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
    activeBitsWidth: 8,
    summary: {
      vi: 'Thanh ghi điều khiển 2: quản lý chân NSS output (SSOE), DMA và các ngắt TXEIE/RXNEIE/ERRIE.',
      en: 'Control Register 2: controls NSS output enable (SSOE), DMA requests, and TXEIE/RXNEIE/ERRIE interrupts.',
    },
    fields: [
      {
        name: 'TXEIE',
        lsb: 7,
        msb: 7,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Tx Buffer Empty Interrupt Enable — bật ngắt khi SR.TXE = 1.',
          en: 'Tx Buffer Empty Interrupt Enable — asserts IRQ when SR.TXE = 1.',
        },
      },
      {
        name: 'RXNEIE',
        lsb: 6,
        msb: 6,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Rx Buffer Not Empty Interrupt Enable — bật ngắt khi SR.RXNE = 1.',
          en: 'Rx Buffer Not Empty Interrupt Enable — asserts IRQ when SR.RXNE = 1.',
        },
      },
      {
        name: 'ERRIE',
        lsb: 5,
        msb: 5,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Error Interrupt Enable — bật ngắt khi SR.OVR = 1 hoặc SR.MODF = 1.',
          en: 'Error Interrupt Enable — asserts IRQ when SR.OVR = 1 or SR.MODF = 1.',
        },
      },
      {
        name: 'SSOE',
        lsb: 2,
        msb: 2,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'SS Output Enable — 1 = Master tự xuất chân NSS; 0 = NSS làm ngõ vào giám sát MODF.',
          en: 'SS Output Enable — 1 = Master drives NSS output; 0 = NSS acts as input enabling MODF detection.',
        },
      },
      {
        name: 'TXDMAEN',
        lsb: 1,
        msb: 1,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Tx Buffer DMA Enable — phát yêu cầu DMA khi TXE = 1.',
          en: 'Tx Buffer DMA Enable — asserts DMA request when TXE = 1.',
        },
      },
      {
        name: 'RXDMAEN',
        lsb: 0,
        msb: 0,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Rx Buffer DMA Enable — phát yêu cầu DMA khi RXNE = 1.',
          en: 'Rx Buffer DMA Enable — asserts DMA request when RXNE = 1.',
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
    resetValue: SPI_SR_RESET,
    activeBitsWidth: 8,
    summary: {
      vi: 'Thanh ghi trạng thái (reset 0x00000002, TXE=1): cờ TXE, RXNE, BSY và cờ lỗi OVR/MODF.',
      en: 'Status Register (reset 0x00000002, TXE=1): TXE, RXNE, BSY flags and OVR/MODF error flags.',
    },
    fields: [
      {
        name: 'BSY',
        lsb: 7,
        msb: 7,
        access: 'RO',
        reset: 0,
        summary: {
          vi: 'Busy Flag — =1 khi SPI đang bận truyền/nhận hoặc TX_BUF chưa rỗng.',
          en: 'Busy Flag — 1 while SPI is actively shifting or TX_BUF is pending.',
        },
      },
      {
        name: 'OVR',
        lsb: 6,
        msb: 6,
        access: 'RO',
        reset: 0,
        isError: true,
        summary: {
          vi: 'Overrun Flag — khung dữ liệu thứ 2 đến khi CPU chưa kịp đọc DR (RXNE=1).',
          en: 'Overrun Flag — second frame arrived before CPU read DR (RXNE was still 1).',
        },
      },
      {
        name: 'MODF',
        lsb: 5,
        msb: 5,
        access: 'RO',
        reset: 0,
        isError: true,
        summary: {
          vi: 'Mode Fault — chân NSS ngoài bị kéo LOW khi MSTR=1 & SSOE=0; phần cứng tự xóa MSTR và SPE.',
          en: 'Mode Fault — external NSS pulled LOW while MSTR=1 & SSOE=0; clears MSTR and SPE.',
        },
      },
      {
        name: 'TXE',
        lsb: 1,
        msb: 1,
        access: 'RO',
        reset: 1,
        summary: {
          vi: 'Transmit Buffer Empty — =1 khi TX_BUF trống, sẵn sàng ghi DR mới.',
          en: 'Transmit Buffer Empty — 1 when TX_BUF is empty and ready for a new DR write.',
        },
      },
      {
        name: 'RXNE',
        lsb: 0,
        msb: 0,
        access: 'RO',
        reset: 0,
        summary: {
          vi: 'Receive Buffer Not Empty — =1 khi RX_BUF có dữ liệu hợp lệ; tự xóa khi CPU đọc DR.',
          en: 'Receive Buffer Not Empty — 1 when RX_BUF holds valid data; cleared by reading DR.',
        },
      },
    ],
  },
  {
    id: 'DR',
    name: 'DR',
    cFieldName: 'DR',
    cType: 'volatile uint32_t',
    offsetHex: '0x0C',
    offsetBytes: 0x0c,
    resetValue: 0x00000000,
    activeBitsWidth: 16,
    summary: {
      vi: 'Thanh ghi dữ liệu (dual buffer): cùng offset 0x0C nhưng Ghi vào TX_BUF, Đọc từ RX_BUF (8-bit hoặc 16-bit).',
      en: 'Data Register (dual buffer): shared offset 0x0C — CPU writes TX_BUF, reads RX_BUF (8-bit or 16-bit).',
    },
    fields: [
      {
        name: 'DR',
        lsb: 0,
        msb: 15,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Ghi: nạp dữ liệu vào TX_BUF (xóa TXE). Đọc: lấy dữ liệu từ RX_BUF (xóa RXNE).',
          en: 'Write: loads transmit word into TX_BUF (clears TXE). Read: fetches received word from RX_BUF (clears RXNE).',
        },
      },
    ],
  },
];

export function prescalerDiv(br: number): number {
  return 2 << (br & 0x7);
}

export function spiModeOf(cpol: 0 | 1, cpha: 0 | 1): 0 | 1 | 2 | 3 {
  return ((cpol << 1) | cpha) as 0 | 1 | 2 | 3;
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

export function toHexData(val: number, dataBits: 8 | 16): string {
  return dataBits === 16 ? toHex16(val) : toHex8(val);
}

export function toBin(val: number, width: number): string {
  return (val >>> 0).toString(2).padStart(width, '0').slice(-width);
}
