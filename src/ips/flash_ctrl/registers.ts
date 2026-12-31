import type { RegisterDef } from '../../platform/types';

export const FLASH_R_BASE = 0x40023c00;
export const FLASH_R_BASE_HEX = '0x40023C00UL';
export const FLASH_MEM_BASE = 0x08000000;

// Unlock keys written sequentially to KEYR
export const FLASH_KEY1 = 0x45670123;
export const FLASH_KEY2 = 0xcdef89ab;
export const FLASH_BAD_KEY = 0xdeadbeef;

// ACR (0x00) bitmasks
export const FLASH_ACR_LATENCY_MASK = 0x7;
export const FLASH_ACR_PRFTEN = 1 << 8;
export const FLASH_ACR_ICEN = 1 << 9;

// SR (0x0C) bitmasks
export const FLASH_SR_EOP = 1 << 0;
export const FLASH_SR_OPERR = 1 << 1;
export const FLASH_SR_WRPERR = 1 << 4;
export const FLASH_SR_PGAERR = 1 << 5;
export const FLASH_SR_PGPERR = 1 << 6;
export const FLASH_SR_BSY = 1 << 16;

// CR (0x10) bitmasks
export const FLASH_CR_PG = 1 << 0;
export const FLASH_CR_SER = 1 << 1;
export const FLASH_CR_SNB_SHIFT = 3;
export const FLASH_CR_SNB_MASK = 0xf << FLASH_CR_SNB_SHIFT;
export const FLASH_CR_STRT = 1 << 16;
export const FLASH_CR_EOPIE = 1 << 24;
export const FLASH_CR_ERRIE = 1 << 25;
export const FLASH_CR_LOCK = 1 << 31;

// OPTCR (0x14) bitmasks
export const FLASH_OPTCR_NWRP_SHIFT = 16;
export const FLASH_OPTCR_NWRP_MASK = 0xf << FLASH_OPTCR_NWRP_SHIFT;

// Reset values (STM32F4-style: LOCK=1, nWRP=0xE → Sector 0 write-protected, Sectors 1..3 writable)
export const FLASH_CR_RESET = FLASH_CR_LOCK >>> 0;
export const FLASH_OPTCR_RESET = (0xe << FLASH_OPTCR_NWRP_SHIFT) >>> 0;

export const FLASH_SECTOR_ADDRS = [
  0x08000000,
  0x08004000,
  0x08008000,
  0x0800c000,
] as const;

export type FlashRegisterId = 'ACR' | 'KEYR' | 'SR' | 'CR' | 'OPTCR';

export const FLASH_REGISTERS: RegisterDef[] = [
  {
    id: 'ACR',
    name: 'ACR',
    cFieldName: 'ACR',
    cType: 'volatile uint32_t',
    offsetHex: '0x00',
    offsetBytes: 0x00,
    resetValue: 0x00000000,
    activeBitsWidth: 16,
    summary: {
      vi: 'Access Control Register: cấu hình số chu kỳ chờ (Wait States), Prefetch buffer và Instruction Cache.',
      en: 'Access Control Register: configures AHB read Wait States, Prefetch buffer, and Instruction Cache.',
    },
    fields: [
      {
        name: 'ICEN',
        lsb: 9,
        msb: 9,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Instruction Cache Enable — =1 bật bộ đệm lệnh để giảm stall bus AHB.',
          en: 'Instruction Cache Enable — 1 enables instruction cache to reduce AHB stalls.',
        },
      },
      {
        name: 'PRFTEN',
        lsb: 8,
        msb: 8,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Prefetch Enable — =1 nạp trước word tiếp theo từ mảng NOR Flash.',
          en: 'Prefetch Enable — 1 prefetches sequential words from NOR Flash.',
        },
      },
      {
        name: 'LATENCY',
        lsb: 0,
        msb: 2,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Wait States (0..3 WS) — số chu kỳ giữ HREADY=0 trước khi trả dữ liệu đọc.',
          en: 'Wait States (0..3 WS) — cycles holding HREADY=0 before returning read data.',
        },
      },
    ],
  },
  {
    id: 'KEYR',
    name: 'KEYR',
    cFieldName: 'KEYR',
    cType: 'volatile uint32_t',
    offsetHex: '0x04',
    offsetBytes: 0x04,
    resetValue: 0x00000000,
    activeBitsWidth: 32,
    summary: {
      vi: 'Key Register (WO): ghi tuần tự KEY1 (0x45670123) rồi KEY2 (0xCDEF89AB) để mở khóa CR.LOCK.',
      en: 'Key Register (WO): write KEY1 (0x45670123) then KEY2 (0xCDEF89AB) sequentially to clear CR.LOCK.',
    },
    fields: [
      {
        name: 'KEY',
        lsb: 0,
        msb: 31,
        access: 'WO',
        reset: 0,
        summary: {
          vi: 'Chỉ ghi (Write-Only) — đọc luôn trả về 0x00000000. Sai KEY2 sẽ khóa cứng (HARD_LOCK) đến khi reset.',
          en: 'Write-Only — reads always return 0x00000000. A wrong KEY2 enters HARD_LOCK until system reset.',
        },
      },
    ],
  },
  {
    id: 'SR',
    name: 'SR',
    cFieldName: 'SR',
    cType: 'volatile uint32_t',
    offsetHex: '0x0C',
    offsetBytes: 0x0c,
    resetValue: 0x00000000,
    activeBitsWidth: 32,
    summary: {
      vi: 'Status Register: phản ánh cờ bận BSY (RO), hoàn tất EOP và các cờ lỗi ghi/bảo vệ (RC_W1 — ghi 1 để xóa).',
      en: 'Status Register: reports BSY (RO), End-of-Operation EOP, and error flags (RC_W1 — write 1 to clear).',
    },
    fields: [
      {
        name: 'BSY',
        lsb: 16,
        msb: 16,
        access: 'RO',
        reset: 0,
        summary: {
          vi: 'Busy — =1 khi đang Erase hoặc Program; mạch bơm áp cao HV đang hoạt động và AHB bị stall.',
          en: 'Busy — 1 while Erase or Program runs; HV charge pump is active and AHB is stalled.',
        },
      },
      {
        name: 'PGPERR',
        lsb: 6,
        msb: 6,
        access: 'RC_W1',
        reset: 0,
        isError: true,
        summary: {
          vi: 'Programming Error — vi phạm quy tắc NOR Flash (cố ghi bit 0→1 trên ô chưa xóa 0xFFFFFFFF). Ghi 1 để xóa.',
          en: 'Programming Error — NOR Flash rule violated (attempted 0→1 flip on non-erased word). Write 1 to clear.',
        },
      },
      {
        name: 'PGAERR',
        lsb: 5,
        msb: 5,
        access: 'RC_W1',
        reset: 0,
        isError: true,
        summary: {
          vi: 'Programming Alignment Error — địa chỉ ghi không căn lề word 32-bit.',
          en: 'Programming Alignment Error — write address is not 32-bit word-aligned.',
        },
      },
      {
        name: 'WRPERR',
        lsb: 4,
        msb: 4,
        access: 'RC_W1',
        reset: 0,
        isError: true,
        summary: {
          vi: 'Write Protection Error — thao tác Erase/Program vào sector đang bị bảo vệ (nWRP=0, vd: Sector 0).',
          en: 'Write Protection Error — Erase/Program targeted a protected sector (nWRP=0, e.g., Sector 0).',
        },
      },
      {
        name: 'OPERR',
        lsb: 1,
        msb: 1,
        access: 'RC_W1',
        reset: 0,
        isError: true,
        summary: {
          vi: 'Operation Error — lỗi thao tác phần cứng trong chu trình Erase/Program.',
          en: 'Operation Error — hardware operation fault during Erase/Program.',
        },
      },
      {
        name: 'EOP',
        lsb: 0,
        msb: 0,
        access: 'RC_W1',
        reset: 0,
        summary: {
          vi: 'End of Operation — =1 khi Erase hoặc Program hoàn tất thành công; phát ngắt nếu EOPIE=1. Ghi 1 để xóa.',
          en: 'End of Operation — 1 when Erase or Program finishes; triggers IRQ if EOPIE=1. Write 1 to clear.',
        },
      },
    ],
  },
  {
    id: 'CR',
    name: 'CR',
    cFieldName: 'CR',
    cType: 'volatile uint32_t',
    offsetHex: '0x10',
    offsetBytes: 0x10,
    resetValue: FLASH_CR_RESET,
    activeBitsWidth: 32,
    summary: {
      vi: 'Control Register: mặc định khóa (LOCK=1); điều khiển PG, SER, chọn sector SNB, khởi chạy STRT và ngắt.',
      en: 'Control Register: locked on reset (LOCK=1); controls PG, SER, sector SNB, STRT trigger, and IRQs.',
    },
    fields: [
      {
        name: 'LOCK',
        lsb: 31,
        msb: 31,
        access: 'RW',
        reset: 1,
        summary: {
          vi: 'Lock — =1 sau reset, chặn ghi các bit điều khiển. Xóa về 0 chỉ bằng chuỗi KEY1→KEY2 qua KEYR.',
          en: 'Lock — 1 on reset, blocks control writes. Cleared only by KEY1→KEY2 via KEYR.',
        },
      },
      {
        name: 'ERRIE',
        lsb: 25,
        msb: 25,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Error Interrupt Enable — =1 phát irq_o khi WRPERR, PGPERR, PGAERR hoặc OPERR lên 1.',
          en: 'Error Interrupt Enable — 1 asserts irq_o on WRPERR, PGPERR, PGAERR, or OPERR.',
        },
      },
      {
        name: 'EOPIE',
        lsb: 24,
        msb: 24,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'End of Operation Interrupt Enable — =1 phát irq_o khi SR.EOP lên 1.',
          en: 'End of Operation Interrupt Enable — 1 asserts irq_o when SR.EOP=1.',
        },
      },
      {
        name: 'STRT',
        lsb: 16,
        msb: 16,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Start — ghi 1 để kích hoạt chu trình Sector Erase; phần cứng tự xóa khi xong.',
          en: 'Start — write 1 to start Sector Erase; hardware clears once finished.',
        },
      },
      {
        name: 'SNB',
        lsb: 3,
        msb: 6,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Sector Number (0..3) — chọn sector mục tiêu cho lệnh Sector Erase.',
          en: 'Sector Number (0..3) — selects target sector for Sector Erase.',
        },
      },
      {
        name: 'SER',
        lsb: 1,
        msb: 1,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Sector Erase — =1 kích hoạt chế độ xóa toàn bộ sector về 0xFFFFFFFF.',
          en: 'Sector Erase — 1 selects full sector erase to 0xFFFFFFFF.',
        },
      },
      {
        name: 'PG',
        lsb: 0,
        msb: 0,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Programming — =1 cho phép ghi word 32-bit vào mảng Flash (chỉ chuyển bit 1→0).',
          en: 'Programming — 1 enables 32-bit word programming (1→0 transitions only).',
        },
      },
    ],
  },
  {
    id: 'OPTCR',
    name: 'OPTCR',
    cFieldName: 'OPTCR',
    cType: 'volatile uint32_t',
    offsetHex: '0x14',
    offsetBytes: 0x14,
    resetValue: FLASH_OPTCR_RESET,
    activeBitsWidth: 32,
    summary: {
      vi: 'Option Control Register: mặt nạ bảo vệ ghi từng sector nWRP[19:16] (active-low: 0 = bảo vệ, 1 = cho ghi).',
      en: 'Option Control Register: per-sector write protection mask nWRP[19:16] (active-low: 0=protected, 1=writable).',
    },
    fields: [
      {
        name: 'nWRP',
        lsb: 16,
        msb: 19,
        access: 'RW',
        reset: 0xe,
        summary: {
          vi: "Mặc định 0xE (4'b1110): Sector 0 bị bảo vệ ghi (Bootloader), Sectors 1–3 cho phép xóa/ghi.",
          en: "Default 0xE (4'b1110): Sector 0 write-protected (Bootloader), Sectors 1–3 writable.",
        },
      },
    ],
  },
];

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
