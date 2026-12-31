import type { BiText } from '../../platform/i18n';
import type { PortDef } from '../../platform/types';

export type FlashBlockId =
  | 'cpu_ahb'
  | 'flash_regs'
  | 'flash_unlock_fsm'
  | 'flash_prog_fsm'
  | 'flash_array_model';

export type FlashHdlModuleId =
  | 'flash_top'
  | 'flash_regs'
  | 'flash_unlock_fsm'
  | 'flash_prog_fsm'
  | 'flash_array_model';

export interface FlashBlockDef {
  id: FlashBlockId;
  title: string;
  subtitle: BiText;
  hdlModule: FlashHdlModuleId | null;
  summary: BiText;
  ports: PortDef[];
}

export const FLASH_BLOCKS: Record<FlashBlockId, FlashBlockDef> = {
  cpu_ahb: {
    id: 'cpu_ahb',
    title: 'CPU / AHB Master',
    subtitle: {
      vi: 'Arm Cortex I-Code/D-Code + NVIC',
      en: 'Arm Cortex I-Code/D-Code + NVIC',
    },
    hdlModule: 'flash_top',
    summary: {
      vi: 'Truy cập thanh ghi `FLASH->*` (0x40023C00) và đọc/ghi trực tiếp mảng nhớ `0x08000000`. Khi `hready_o=0`, CPU bị stall chờ Wait States hoặc hoàn tất Erase/Program.',
      en: 'Accesses `FLASH->*` registers (0x40023C00) and memory array `0x08000000`. When `hready_o=0`, the CPU stalls for wait states or active Erase/Program.',
    },
    ports: [
      {
        name: 'haddr_i',
        direction: 'output',
        width: 32,
        widthLabel: '[31:0]',
        group: 'ahb',
        description: {
          vi: 'Địa chỉ AHB (0x40023Cxx cho thanh ghi, 0x0800xxxx cho mảng NOR Flash).',
          en: 'AHB address (0x40023Cxx for registers, 0x0800xxxx for NOR Flash array).',
        },
      },
      {
        name: 'hwdata_i',
        direction: 'output',
        width: 32,
        widthLabel: '[31:0]',
        group: 'ahb',
        description: {
          vi: 'Dữ liệu ghi 32-bit (vd: KEY1/KEY2 vào KEYR hoặc word lập trình vào Flash).',
          en: '32-bit write data (e.g., KEY1/KEY2 to KEYR or program word to Flash).',
        },
      },
      {
        name: 'hrdata_o',
        direction: 'input',
        width: 32,
        widthLabel: '[31:0]',
        group: 'ahb',
        description: {
          vi: 'Dữ liệu đọc trả về CPU sau khi hết chu kỳ Wait States.',
          en: 'Read data returned to CPU once wait-state cycles complete.',
        },
      },
      {
        name: 'hready_o',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'ahb',
        description: {
          vi: 'Bằng 0 để stall CPU khi đang chờ latency đọc (0..3 WS) hoặc đang BSY.',
          en: 'Deasserted (0) to stall CPU during read wait states (0..3 WS) or BSY.',
        },
      },
      {
        name: 'hsel_i / hwrite_i',
        direction: 'output',
        width: 2,
        widthLabel: '2×[0]',
        group: 'ahb',
        description: {
          vi: 'Tín hiệu chọn slave AHB và hướng đọc/ghi.',
          en: 'AHB slave select and read/write direction strobes.',
        },
      },
      {
        name: 'irq_o',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'irq',
        description: {
          vi: 'Ngắt gửi lên NVIC khi EOP (EOPIE=1) hoặc lỗi WRPERR/PGPERR (ERRIE=1).',
          en: 'Interrupt to NVIC on EOP (EOPIE=1) or WRPERR/PGPERR (ERRIE=1).',
        },
      },
    ],
  },

  flash_regs: {
    id: 'flash_regs',
    title: 'flash_regs',
    subtitle: {
      vi: 'CSR Bank (ACR, KEYR, SR, CR, OPTCR)',
      en: 'CSR Bank (ACR, KEYR, SR, CR, OPTCR)',
    },
    hdlModule: 'flash_regs',
    summary: {
      vi: 'Giải mã truy cập thanh ghi tại `0x40023C00`. Xử lý `KEYR` kiểu Write-Only, xóa cờ lỗi kiểu `RC_W1`, giữ `CR.LOCK=1` sau reset và cung cấp `nWRP` cho FSM.',
      en: 'Decodes register accesses at `0x40023C00`. Enforces Write-Only `KEYR`, `RC_W1` flag clearing, reset-high `CR.LOCK=1`, and routes `nWRP` to the FSM.',
    },
    ports: [
      {
        name: 'hclk_i / hresetn_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'clk',
        description: {
          vi: 'Clock bus AHB và reset tích cực thấp.',
          en: 'AHB bus clock and active-low reset.',
        },
      },
      {
        name: 'reg_addr_i / reg_wdata_i',
        direction: 'input',
        width: 40,
        widthLabel: 'AHB',
        group: 'ahb',
        description: {
          vi: 'Offset thanh ghi và dữ liệu ghi từ bus AHB.',
          en: 'Register offset and write data from AHB bus.',
        },
      },
      {
        name: 'key_wr_o / key_wdata_o',
        direction: 'output',
        width: 33,
        widthLabel: '[31:0]+1',
        group: 'flash',
        description: {
          vi: 'Đẩy xung ghi KEYR và giá trị khóa 32-bit sang `flash_unlock_fsm`.',
          en: 'Forwards KEYR write strobe and 32-bit key to `flash_unlock_fsm`.',
        },
      },
      {
        name: 'locked_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'flash',
        description: {
          vi: 'Trạng thái khóa từ `flash_unlock_fsm`, ánh xạ trực tiếp vào `CR.LOCK[31]`.',
          en: 'Lock state from `flash_unlock_fsm`, reflected directly in `CR.LOCK[31]`.',
        },
      },
      {
        name: 'latency_o',
        direction: 'output',
        width: 3,
        widthLabel: '[2:0]',
        group: 'flash',
        description: {
          vi: 'Số chu kỳ Wait States (0..3) cấp cho bộ đếm stall của `flash_array_model`.',
          en: 'Wait-state count (0..3) driving `flash_array_model` stall counter.',
        },
      },
      {
        name: 'nwrp_o',
        direction: 'output',
        width: 4,
        widthLabel: '[3:0]',
        group: 'flash',
        description: {
          vi: "Mặt nạ bảo vệ ghi từng sector (mặc định 4'b1110 → bảo vệ Sector 0).",
          en: "Per-sector write-protect mask (default 4'b1110 → Sector 0 protected).",
        },
      },
      {
        name: 'eop_i / wrperr_i / pgperr_i',
        direction: 'input',
        width: 3,
        widthLabel: '3×[0]',
        group: 'internal',
        description: {
          vi: 'Xung báo hoàn tất hoặc lỗi từ `flash_prog_fsm` chốt vào thanh ghi `SR`.',
          en: 'Completion and error strobes from `flash_prog_fsm` latched into `SR`.',
        },
      },
      {
        name: 'irq_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'irq',
        description: {
          vi: 'Ngắt tổng hợp: `(EOPIE & EOP) | (ERRIE & (WRPERR | PGPERR | PGAERR | OPERR))`.',
          en: 'Combined interrupt: `(EOPIE & EOP) | (ERRIE & (WRPERR | PGPERR | PGAERR | OPERR))`.',
        },
      },
    ],
  },

  flash_unlock_fsm: {
    id: 'flash_unlock_fsm',
    title: 'flash_unlock_fsm',
    subtitle: {
      vi: '2-Key Security Guard FSM',
      en: '2-Key Security Guard FSM',
    },
    hdlModule: 'flash_unlock_fsm',
    summary: {
      vi: 'Bảo vệ mảng Flash khỏi ghi nhầm khi code lỗi. Chỉ mở `locked_o=0` khi nhận đúng `KEY1` rồi `KEY2`. Ghi sai `KEY2` đưa máy trạng thái vào `HARD_LOCK` cho tới lần reset kế tiếp.',
      en: 'Guards Flash against runaway writes. Clears `locked_o=0` only after `KEY1` followed immediately by `KEY2`. Wrong `KEY2` traps into `HARD_LOCK` until reset.',
    },
    ports: [
      {
        name: 'key_wr_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'flash',
        description: {
          vi: 'Xung báo CPU vừa ghi vào thanh ghi KEYR (0x04).',
          en: 'Pulse asserted when CPU writes to KEYR (0x04).',
        },
      },
      {
        name: 'key_wdata_i',
        direction: 'input',
        width: 32,
        widthLabel: '[31:0]',
        group: 'flash',
        description: {
          vi: 'So sánh với KEY1 (0x45670123) và KEY2 (0xCDEF89AB).',
          en: 'Compared against KEY1 (0x45670123) and KEY2 (0xCDEF89AB).',
        },
      },
      {
        name: 'relock_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'CPU ghi `CR.LOCK = 1` để chủ động khóa lại sau khi xong thao tác.',
          en: 'CPU writes `CR.LOCK = 1` to re-lock Flash after programming.',
        },
      },
      {
        name: 'locked_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'flash',
        description: {
          vi: 'Bằng 1 ở `LOCKED`, `KEY1_OK`, `HARD_LOCK`; bằng 0 chỉ ở `UNLOCKED`.',
          en: '1 in `LOCKED`, `KEY1_OK`, `HARD_LOCK`; 0 only in `UNLOCKED`.',
        },
      },
      {
        name: 'state_o',
        direction: 'output',
        width: 2,
        widthLabel: '[1:0]',
        group: 'internal',
        description: {
          vi: 'Trạng thái FSM: `LOCKED`, `KEY1_OK`, `UNLOCKED`, `HARD_LOCK`.',
          en: 'FSM state: `LOCKED`, `KEY1_OK`, `UNLOCKED`, `HARD_LOCK`.',
        },
      },
    ],
  },

  flash_prog_fsm: {
    id: 'flash_prog_fsm',
    title: 'flash_prog_fsm',
    subtitle: {
      vi: 'Erase/Program & HV Charge Pump FSM',
      en: 'Erase/Program & HV Charge Pump FSM',
    },
    hdlModule: 'flash_prog_fsm',
    summary: {
      vi: 'Kiểm tra `nWRP` (bảo vệ sector) và quy tắc NOR Flash (`0→1` bất hợp lệ). Điều khiển bơm điện áp cao `hv_pump_en_o`, giữ `SR.BSY=1` và tạo xung `arr_erase_o` / `arr_prog_o`.',
      en: 'Checks `nWRP` protection and NOR Flash `0→1` rule. Drives `hv_pump_en_o`, holds `SR.BSY=1`, and emits `arr_erase_o` / `arr_prog_o` strobes.',
    },
    ports: [
      {
        name: 'cmd_erase_i / cmd_prog_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'flash',
        description: {
          vi: 'Lệnh Sector Erase (`SER & STRT`) hoặc Word Program (`PG`) khi `CR.LOCK=0`.',
          en: 'Sector Erase (`SER & STRT`) or Word Program (`PG`) trigger when `CR.LOCK=0`.',
        },
      },
      {
        name: 'sector_i / nwrp_i',
        direction: 'input',
        width: 6,
        widthLabel: '[1:0]+[3:0]',
        group: 'flash',
        description: {
          vi: 'Sector mục tiêu và mặt nạ `OPTCR.nWRP` để kiểm tra lỗi `WRPERR`.',
          en: 'Target sector index and `OPTCR.nWRP` mask checked for `WRPERR`.',
        },
      },
      {
        name: 'old_word_i / prog_word_i',
        direction: 'input',
        width: 64,
        widthLabel: '2×[31:0]',
        group: 'internal',
        description: {
          vi: 'Kiểm tra `(old_word & prog_word) != prog_word` để phát hiện lỗi `PGPERR` (đòi lật bit `0→1`).',
          en: 'Checks `(old_word & prog_word) != prog_word` to catch illegal `0→1` flips (`PGPERR`).',
        },
      },
      {
        name: 'hv_pump_en_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'flash',
        description: {
          vi: 'Bật mạch bơm áp cao (~12V) cấp cho cell NOR Flash trong pha Erase/Program.',
          en: 'Enables internal high-voltage charge pump for NOR Flash Erase/Program.',
        },
      },
      {
        name: 'bsy_o / eop_o',
        direction: 'output',
        width: 2,
        widthLabel: '2×[0]',
        group: 'internal',
        description: {
          vi: 'Cập nhật cờ `SR.BSY` (stall AHB) và xung `SR.EOP` khi hoàn tất.',
          en: 'Drives `SR.BSY` (AHB stall) and `SR.EOP` strobe upon completion.',
        },
      },
      {
        name: 'wrperr_o / pgperr_o',
        direction: 'output',
        width: 2,
        widthLabel: '2×[0]',
        group: 'internal',
        description: {
          vi: 'Báo lỗi bảo vệ ghi (`WRPERR`) hoặc lỗi ghi bit 0→1 (`PGPERR`).',
          en: 'Signals write protection fault (`WRPERR`) or illegal 0→1 write (`PGPERR`).',
        },
      },
    ],
  },

  flash_array_model: {
    id: 'flash_array_model',
    title: 'flash_array_model',
    subtitle: {
      vi: '4-Sector NOR Flash + Wait-State Engine',
      en: '4-Sector NOR Flash + Wait-State Engine',
    },
    hdlModule: 'flash_array_model',
    summary: {
      vi: 'Mô hình mảng NOR Flash 4 sector (0x0800_0000..0x0800_C000). Đọc chèn đúng `LATENCY` (0..3) chu kỳ `hready_o=0`. Xóa đưa về `0xFFFFFFFF`; ghi thực hiện phép AND bit (`1→0`).',
      en: '4-sector NOR Flash array (0x0800_0000..0x0800_C000). Reads stall `hready_o=0` for `LATENCY` (0..3) cycles. Erase sets `0xFFFFFFFF`; program performs bitwise AND (`1→0`).',
    },
    ports: [
      {
        name: 'latency_i',
        direction: 'input',
        width: 3,
        widthLabel: '[2:0]',
        group: 'flash',
        description: {
          vi: 'Số chu kỳ Wait States lấy từ `ACR.LATENCY[2:0]`.',
          en: 'Wait-state cycle count from `ACR.LATENCY[2:0]`.',
        },
      },
      {
        name: 'rd_req_i / rd_sector_i',
        direction: 'input',
        width: 3,
        widthLabel: '1+[1:0]',
        group: 'ahb',
        description: {
          vi: 'Yêu cầu đọc mảng Flash từ CPU qua bus AHB.',
          en: 'AHB memory read request and sector selector.',
        },
      },
      {
        name: 'arr_erase_i / arr_prog_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'flash',
        description: {
          vi: 'Xung xóa về `0xFFFFFFFF` hoặc AND dữ liệu mới vào sector từ `flash_prog_fsm`.',
          en: 'Strobes from `flash_prog_fsm` to erase to `0xFFFFFFFF` or AND-program a word.',
        },
      },
      {
        name: 'rd_data_o',
        direction: 'output',
        width: 32,
        widthLabel: '[31:0]',
        group: 'ahb',
        description: {
          vi: 'Dữ liệu 32-bit của sector đọc trả về `hrdata_o`.',
          en: '32-bit sector word returned on `hrdata_o`.',
        },
      },
      {
        name: 'rd_stall_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'ahb',
        description: {
          vi: 'Bằng 1 trong đúng `LATENCY` chu kỳ để kéo `hready_o=0`.',
          en: 'Asserts for exactly `LATENCY` cycles to pull `hready_o=0`.',
        },
      },
    ],
  },
};
