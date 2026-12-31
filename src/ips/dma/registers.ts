import type { RegisterDef } from '../../platform/types';

export const DMA1_BASE = 0x40020000;
export const DMA1_BASE_HEX = '0x40020000UL';

// Default endpoint addresses (STM32-style memory map)
export const DMA_DEFAULT_CPAR_PERIPH = 0x40011004; // UART1->DR
export const DMA_DEFAULT_CMAR_SRAM = 0x20000100;   // SRAM buffer
export const DMA_DEFAULT_CPAR_M2M_SRC = 0x20000200; // SRAM source buffer (M2M)

// Interrupt Status Register (ISR) bitmasks — Channel 1
export const DMA_ISR_GIF1 = 1 << 0;
export const DMA_ISR_TCIF1 = 1 << 1;
export const DMA_ISR_HTIF1 = 1 << 2;
export const DMA_ISR_TEIF1 = 1 << 3;

// Interrupt Flag Clear Register (IFCR) bitmasks — Channel 1
export const DMA_IFCR_CGIF1 = 1 << 0;
export const DMA_IFCR_CTCIF1 = 1 << 1;
export const DMA_IFCR_CHTIF1 = 1 << 2;
export const DMA_IFCR_CTEIF1 = 1 << 3;

// Channel 1 Configuration Register (CCR1) bitmasks
export const DMA_CCR_EN = 1 << 0;
export const DMA_CCR_TCIE = 1 << 1;
export const DMA_CCR_HTIE = 1 << 2;
export const DMA_CCR_TEIE = 1 << 3;
export const DMA_CCR_DIR = 1 << 4;     // 0 = read from peripheral (P2M / M2M src=CPAR), 1 = read from memory (M2P)
export const DMA_CCR_CIRC = 1 << 5;
export const DMA_CCR_PINC = 1 << 6;
export const DMA_CCR_MINC = 1 << 7;
export const DMA_CCR_PSIZE_SHIFT = 8;
export const DMA_CCR_PSIZE_MASK = 0x3 << DMA_CCR_PSIZE_SHIFT;
export const DMA_CCR_MSIZE_SHIFT = 10;
export const DMA_CCR_MSIZE_MASK = 0x3 << DMA_CCR_MSIZE_SHIFT;
export const DMA_CCR_PL_SHIFT = 12;
export const DMA_CCR_PL_MASK = 0x3 << DMA_CCR_PL_SHIFT;
export const DMA_CCR_MEM2MEM = 1 << 14;

export type DmaRegisterId = 'ISR' | 'IFCR' | 'CCR1' | 'CNDTR1' | 'CPAR1' | 'CMAR1';

export const DMA_REGISTERS: RegisterDef[] = [
  {
    id: 'ISR',
    name: 'ISR',
    cFieldName: 'ISR',
    cType: 'volatile uint32_t',
    offsetHex: '0x00',
    offsetBytes: 0x00,
    resetValue: 0x00000000,
    activeBitsWidth: 8,
    summary: {
      vi: 'Thanh ghi trạng thái ngắt DMA (Interrupt Status Register): phản ánh cờ toàn cục, hoàn tất, nửa chừng và lỗi bus của Channel 1.',
      en: 'DMA Interrupt Status Register: reports global, transfer-complete, half-transfer, and bus error flags for Channel 1.',
    },
    fields: [
      {
        name: 'TEIF1',
        lsb: 3,
        msb: 3,
        access: 'RO',
        reset: 0,
        isError: true,
        summary: {
          vi: 'Transfer Error Flag — =1 khi AHB slave trả về HRESP=ERR giữa chừng; phần cứng tự xóa CCR1.EN.',
          en: 'Transfer Error Flag — 1 when AHB slave returns HRESP=ERR; hardware automatically clears CCR1.EN.',
        },
      },
      {
        name: 'HTIF1',
        lsb: 2,
        msb: 2,
        access: 'RO',
        reset: 0,
        summary: {
          vi: 'Half Transfer Flag — =1 khi CNDTR1 giảm còn đúng N/2 beat.',
          en: 'Half Transfer Flag — 1 when CNDTR1 reaches exactly N/2 remaining beats.',
        },
      },
      {
        name: 'TCIF1',
        lsb: 1,
        msb: 1,
        access: 'RO',
        reset: 0,
        summary: {
          vi: 'Transfer Complete Flag — =1 khi CNDTR1 chạm 0 (đã xong đủ N beat).',
          en: 'Transfer Complete Flag — 1 when CNDTR1 hits 0 (all N beats transferred).',
        },
      },
      {
        name: 'GIF1',
        lsb: 0,
        msb: 0,
        access: 'RO',
        reset: 0,
        summary: {
          vi: 'Global Interrupt Flag — =1 khi bất kỳ cờ TEIF1 / HTIF1 / TCIF1 nào bật.',
          en: 'Global Interrupt Flag — 1 when any of TEIF1, HTIF1, or TCIF1 is asserted.',
        },
      },
    ],
  },
  {
    id: 'IFCR',
    name: 'IFCR',
    cFieldName: 'IFCR',
    cType: 'volatile uint32_t',
    offsetHex: '0x04',
    offsetBytes: 0x04,
    resetValue: 0x00000000,
    activeBitsWidth: 8,
    summary: {
      vi: 'Thanh ghi xóa cờ ngắt (Interrupt Flag Clear Register — Write-Only): ghi 1 để xóa cờ tương ứng trong ISR.',
      en: 'Interrupt Flag Clear Register (Write-Only): write 1 to clear the matching flag in ISR.',
    },
    fields: [
      {
        name: 'CTEIF1',
        lsb: 3,
        msb: 3,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Clear TEIF1 — ghi 1 để xóa cờ lỗi truyền.',
          en: 'Clear TEIF1 — write 1 to clear the transfer error flag.',
        },
      },
      {
        name: 'CHTIF1',
        lsb: 2,
        msb: 2,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Clear HTIF1 — ghi 1 để xóa cờ nửa chừng.',
          en: 'Clear HTIF1 — write 1 to clear the half-transfer flag.',
        },
      },
      {
        name: 'CTCIF1',
        lsb: 1,
        msb: 1,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Clear TCIF1 — ghi 1 để xóa cờ hoàn tất.',
          en: 'Clear TCIF1 — write 1 to clear the transfer-complete flag.',
        },
      },
      {
        name: 'CGIF1',
        lsb: 0,
        msb: 0,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Clear GIF1 — ghi 1 để xóa đồng thời toàn bộ cờ Channel 1.',
          en: 'Clear GIF1 — write 1 to clear all Channel 1 flags at once.',
        },
      },
    ],
  },
  {
    id: 'CCR1',
    name: 'CCR1',
    cFieldName: 'CCR1',
    cType: 'volatile uint32_t',
    offsetHex: '0x08',
    offsetBytes: 0x08,
    resetValue: 0x00000000,
    activeBitsWidth: 16,
    summary: {
      vi: 'Thanh ghi cấu hình Channel 1: hướng truyền, độ rộng dữ liệu (8/16/32-bit), tự tăng địa chỉ, chế độ vòng (Circular) và ngắt.',
      en: 'Channel 1 Configuration Register: direction, data width (8/16/32-bit), address increment, circular mode, and interrupt enables.',
    },
    fields: [
      {
        name: 'MEM2MEM',
        lsb: 14,
        msb: 14,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Memory-to-Memory mode — =1 bỏ qua dreq_i, tự sinh request copy SRAM→SRAM.',
          en: 'Memory-to-Memory mode — 1 bypasses dreq_i and self-triggers SRAM→SRAM copies.',
        },
      },
      {
        name: 'PL',
        lsb: 12,
        msb: 13,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Priority Level — 00=Low, 01=Medium, 10=High, 11=Very High (dùng bởi dma_arbiter).',
          en: 'Priority Level — 00=Low, 01=Medium, 10=High, 11=Very High (used by dma_arbiter).',
        },
      },
      {
        name: 'MSIZE',
        lsb: 10,
        msb: 11,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Memory Data Size — 00=8-bit, 01=16-bit, 10=32-bit (bước tăng +1/+2/+4 B).',
          en: 'Memory Data Size — 00=8-bit, 01=16-bit, 10=32-bit (+1/+2/+4 B stride).',
        },
      },
      {
        name: 'PSIZE',
        lsb: 8,
        msb: 9,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Peripheral Data Size — 00=8-bit, 01=16-bit, 10=32-bit.',
          en: 'Peripheral Data Size — 00=8-bit, 01=16-bit, 10=32-bit.',
        },
      },
      {
        name: 'MINC',
        lsb: 7,
        msb: 7,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Memory Increment — =1 tự tăng CMAR1 sau mỗi beat.',
          en: 'Memory Increment — 1 auto-increments CMAR1 after each beat.',
        },
      },
      {
        name: 'PINC',
        lsb: 6,
        msb: 6,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Peripheral Increment — =1 tự tăng CPAR1 sau mỗi beat.',
          en: 'Peripheral Increment — 1 auto-increments CPAR1 after each beat.',
        },
      },
      {
        name: 'CIRC',
        lsb: 5,
        msb: 5,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Circular Mode — khi CNDTR1 chạm 0 tự nạp lại số beat và địa chỉ gốc.',
          en: 'Circular Mode — automatically reloads CNDTR1 and base pointers when count hits 0.',
        },
      },
      {
        name: 'DIR',
        lsb: 4,
        msb: 4,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Direction — 0 = đọc từ CPAR1 (P2M / M2M), 1 = đọc từ CMAR1 (M2P).',
          en: 'Direction — 0 = read from CPAR1 (P2M / M2M), 1 = read from CMAR1 (M2P).',
        },
      },
      {
        name: 'TEIE',
        lsb: 3,
        msb: 3,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Transfer Error Interrupt Enable — phát irq_o khi ISR.TEIF1=1.',
          en: 'Transfer Error Interrupt Enable — asserts irq_o when ISR.TEIF1=1.',
        },
      },
      {
        name: 'HTIE',
        lsb: 2,
        msb: 2,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Half Transfer Interrupt Enable — phát irq_o khi ISR.HTIF1=1.',
          en: 'Half Transfer Interrupt Enable — asserts irq_o when ISR.HTIF1=1.',
        },
      },
      {
        name: 'TCIE',
        lsb: 1,
        msb: 1,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Transfer Complete Interrupt Enable — phát irq_o khi ISR.TCIF1=1.',
          en: 'Transfer Complete Interrupt Enable — asserts irq_o when ISR.TCIF1=1.',
        },
      },
      {
        name: 'EN',
        lsb: 0,
        msb: 0,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Channel Enable — =1 kích hoạt DMA Channel 1 chạy độc lập khỏi CPU.',
          en: 'Channel Enable — 1 enables autonomous DMA Channel 1 transfers.',
        },
      },
    ],
  },
  {
    id: 'CNDTR1',
    name: 'CNDTR1',
    cFieldName: 'CNDTR1',
    cType: 'volatile uint32_t',
    offsetHex: '0x0C',
    offsetBytes: 0x0c,
    resetValue: 0x00000000,
    activeBitsWidth: 16,
    summary: {
      vi: 'Số lượng beat còn lại (Number of Data to Transfer): giảm 1 sau mỗi beat hoàn tất; tự nạp lại khi CIRC=1.',
      en: 'Remaining transfer beat count: decrements by 1 after each completed beat; auto-reloads when CIRC=1.',
    },
    fields: [
      {
        name: 'NDT',
        lsb: 0,
        msb: 15,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Số beat còn lại cần truyền (mô phỏng: 4 hoặc 8 beat).',
          en: 'Remaining beats to transfer (simulated: 4 or 8 beats).',
        },
      },
    ],
  },
  {
    id: 'CPAR1',
    name: 'CPAR1',
    cFieldName: 'CPAR1',
    cType: 'volatile uint32_t',
    offsetHex: '0x10',
    offsetBytes: 0x10,
    resetValue: 0x00000000,
    activeBitsWidth: 32,
    summary: {
      vi: 'Địa chỉ ngoại vi (Peripheral Address Register): mặc định UART1->DR (0x40011004); trong M2M đóng vai trò nguồn SRAM.',
      en: 'Peripheral Address Register: defaults to UART1->DR (0x40011004); acts as SRAM source pointer in M2M mode.',
    },
    fields: [
      {
        name: 'PA',
        lsb: 0,
        msb: 31,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Con trỏ địa chỉ 32-bit (tăng theo PSIZE nếu PINC=1).',
          en: '32-bit address pointer (advances by PSIZE when PINC=1).',
        },
      },
    ],
  },
  {
    id: 'CMAR1',
    name: 'CMAR1',
    cFieldName: 'CMAR1',
    cType: 'volatile uint32_t',
    offsetHex: '0x14',
    offsetBytes: 0x14,
    resetValue: 0x00000000,
    activeBitsWidth: 32,
    summary: {
      vi: 'Địa chỉ bộ nhớ (Memory Address Register): mặc định vùng đệm SRAM (0x20000100).',
      en: 'Memory Address Register: defaults to SRAM buffer (0x20000100).',
    },
    fields: [
      {
        name: 'MA',
        lsb: 0,
        msb: 31,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Con trỏ địa chỉ 32-bit (tăng theo MSIZE nếu MINC=1).',
          en: '32-bit address pointer (advances by MSIZE when MINC=1).',
        },
      },
    ],
  },
];

export function widthBitsToSizeCode(widthBits: 8 | 16 | 32): number {
  if (widthBits === 16) return 1;
  if (widthBits === 32) return 2;
  return 0;
}

export function widthBitsToHsize(widthBits: 8 | 16 | 32): string {
  if (widthBits === 16) return 'HALFWORD';
  if (widthBits === 32) return 'WORD';
  return 'BYTE';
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

export function formatWidthHex(val: number, widthBits: 8 | 16 | 32): string {
  if (widthBits === 32) return toHex32(val);
  if (widthBits === 16) return toHex16(val);
  return toHex8(val);
}

export function toBin(val: number, width: number): string {
  return (val >>> 0).toString(2).padStart(width, '0').slice(-width);
}
