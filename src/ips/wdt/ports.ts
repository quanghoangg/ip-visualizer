import type { BiText } from '../../platform/i18n';
import type { PortDef } from '../../platform/types';

export type WdtBlockId =
  | 'cpu_apb'
  | 'wdt_regs'
  | 'wdt_prescaler'
  | 'wdt_counter'
  | 'wdt_window_chk';

export type WdtHdlModuleId =
  | 'wdt_top'
  | 'wdt_regs'
  | 'wdt_prescaler'
  | 'wdt_counter'
  | 'wdt_window_chk';

export interface WdtBlockDef {
  id: WdtBlockId;
  title: string;
  subtitle: BiText;
  hdlModule: WdtHdlModuleId | null;
  summary: BiText;
  ports: PortDef[];
}

export const WDT_BLOCKS: Record<WdtBlockId, WdtBlockDef> = {
  cpu_apb: {
    id: 'cpu_apb',
    title: 'CPU / NVIC',
    subtitle: {
      vi: 'APB1 Master + Reset Controller',
      en: 'APB1 Master + Reset Controller',
    },
    hdlModule: 'wdt_top',
    summary: {
      vi: 'Thực thi code C (`WWDG->CFR`, `WWDG->CR`, `WWDG->SR`) qua bus APB1, nhận ngắt cảnh báo sớm `irq_ewi_o` và tín hiệu reset `wdt_rst_o`.',
      en: 'Executes C code (`WWDG->CFR`, `WWDG->CR`, `WWDG->SR`) over APB1, receives early wakeup `irq_ewi_o` and system reset `wdt_rst_o`.',
    },
    ports: [
      {
        name: 'paddr_i',
        direction: 'output',
        width: 8,
        widthLabel: '[7:0]',
        group: 'apb',
        description: {
          vi: 'Địa chỉ offset thanh ghi: 0x00=CR, 0x04=CFR, 0x08=SR.',
          en: 'Register offset address: 0x00=CR, 0x04=CFR, 0x08=SR.',
        },
      },
      {
        name: 'pwdata_i',
        direction: 'output',
        width: 32,
        widthLabel: '[31:0]',
        group: 'apb',
        description: {
          vi: 'Dữ liệu ghi từ CPU để cấu hình CFR hoặc nạp lại CR.T ("feed dog").',
          en: 'Write data driven by CPU to configure CFR or reload CR.T ("feed dog").',
        },
      },
      {
        name: 'prdata_o',
        direction: 'input',
        width: 32,
        widthLabel: '[31:0]',
        group: 'apb',
        description: {
          vi: 'Dữ liệu đọc trả về CPU (CR, CFR, SR).',
          en: 'Read data returned to CPU (CR, CFR, SR).',
        },
      },
      {
        name: 'psel_i / penable_i / pwrite_i',
        direction: 'output',
        width: 3,
        widthLabel: '3×[0]',
        group: 'apb',
        description: {
          vi: 'Tín hiệu điều khiển pha Setup/Access và đọc/ghi APB1.',
          en: 'APB1 Setup/Access phase and read/write direction strobes.',
        },
      },
      {
        name: 'irq_ewi_o',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'irq',
        description: {
          vi: 'Ngắt cảnh báo sớm (Early Wakeup) kích lên NVIC khi T == 0x40 và CFR.EWI = 1.',
          en: 'Early Wakeup Interrupt routed to NVIC when T == 0x40 and CFR.EWI = 1.',
        },
      },
      {
        name: 'wdt_rst_o',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'irq',
        description: {
          vi: 'Tín hiệu reset hệ thống tích cực cao khi feed sớm (T > W) hoặc hết giờ (T = 0x3F).',
          en: 'Active-high system reset asserted on early feed (T > W) or timeout (T = 0x3F).',
        },
      },
    ],
  },

  wdt_regs: {
    id: 'wdt_regs',
    title: 'wdt_regs',
    subtitle: {
      vi: 'Register Bank (CR / CFR / SR)',
      en: 'Register Bank (CR / CFR / SR)',
    },
    hdlModule: 'wdt_regs',
    summary: {
      vi: 'Giải mã truy cập APB1, lưu cấu hình `CFR` (`W`, `WDGTB`, `EWI`), chốt bit `WDGA` một chiều, phát xung `feed_wr_o` và quản lý cờ `SR.EWIF` (RC_W0).',
      en: 'Decodes APB1 accesses, stores `CFR` (`W`, `WDGTB`, `EWI`), latches one-way `WDGA`, emits `feed_wr_o`, and manages `SR.EWIF` (RC_W0).',
    },
    ports: [
      {
        name: 'pclk_i / presetn_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'clk',
        description: {
          vi: 'Clock ngoại vi APB1 (`pclk_wdt`) và reset tích cực thấp.',
          en: 'APB1 peripheral clock (`pclk_wdt`) and active-low reset.',
        },
      },
      {
        name: 'psel_i / penable_i / pwrite_i',
        direction: 'input',
        width: 3,
        widthLabel: '3×[0]',
        group: 'apb',
        description: {
          vi: 'Tín hiệu điều khiển giao dịch ghi/đọc trên bus APB1.',
          en: 'APB1 read/write transaction control strobes.',
        },
      },
      {
        name: 'paddr_i / pwdata_i / prdata_o',
        direction: 'input',
        width: 72,
        widthLabel: 'APB',
        group: 'apb',
        description: {
          vi: 'Bus địa chỉ 8-bit và dữ liệu đọc/ghi 32-bit.',
          en: '8-bit address and 32-bit read/write data buses.',
        },
      },
      {
        name: 'wdgtb_o',
        direction: 'output',
        width: 2,
        widthLabel: '[1:0]',
        group: 'internal',
        description: {
          vi: 'Hệ số chia prescaler gửi sang `wdt_prescaler` (00=÷1, 01=÷2, 10=÷4, 11=÷8).',
          en: 'Prescaler select sent to `wdt_prescaler` (00=÷1, 01=÷2, 10=÷4, 11=÷8).',
        },
      },
      {
        name: 'w_o / ewi_o',
        direction: 'output',
        width: 8,
        widthLabel: '[6:0]+1',
        group: 'internal',
        description: {
          vi: 'Ngưỡng cửa sổ `W[6:0]` và bit cho phép ngắt `EWI` gửi sang `wdt_window_chk`.',
          en: 'Window threshold `W[6:0]` and `EWI` enable sent to `wdt_window_chk`.',
        },
      },
      {
        name: 'wdga_o / feed_wr_o / load_t_o',
        direction: 'output',
        width: 9,
        widthLabel: '1+1+[6:0]',
        group: 'internal',
        description: {
          vi: 'Kích hoạt `WDGA`, xung ghi nạp `CR.T` và giá trị mới gửi sang `wdt_counter` & `wdt_window_chk`.',
          en: '`WDGA` enable, `CR.T` write strobe, and reload value routed to `wdt_counter` & `wdt_window_chk`.',
        },
      },
      {
        name: 't_curr_i / ewif_set_i',
        direction: 'input',
        width: 8,
        widthLabel: '[6:0]+1',
        group: 'internal',
        description: {
          vi: 'Giá trị đếm hiện tại `T[6:0]` đọc về `CR` và xung đặt cờ `SR.EWIF` khi `T == 0x40`.',
          en: 'Live counter value `T[6:0]` mirrored in `CR` and strobe setting `SR.EWIF` at `T == 0x40`.',
        },
      },
      {
        name: 'irq_ewi_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'irq',
        description: {
          vi: 'Đường ngắt Early Wakeup: `CFR.EWI & SR.EWIF`.',
          en: 'Early Wakeup interrupt line: `CFR.EWI & SR.EWIF`.',
        },
      },
    ],
  },

  wdt_prescaler: {
    id: 'wdt_prescaler',
    title: 'wdt_prescaler',
    subtitle: {
      vi: 'WDGTB Prescaler (÷1 / ÷2 / ÷4 / ÷8)',
      en: 'WDGTB Prescaler (÷1 / ÷2 / ÷4 / ÷8)',
    },
    hdlModule: 'wdt_prescaler',
    summary: {
      vi: 'Chia xung `pclk_i` theo trường `CFR.WDGTB[1:0]` thành xung cho phép đếm `ck_wdt_o` 1 chu kỳ.',
      en: 'Divides `pclk_i` by `CFR.WDGTB[1:0]` to emit single-cycle `ck_wdt_o` count-enable pulses.',
    },
    ports: [
      {
        name: 'pclk_i / presetn_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'clk',
        description: {
          vi: 'Clock nguồn `pclk_wdt` và reset tích cực thấp.',
          en: 'Source clock `pclk_wdt` and active-low reset.',
        },
      },
      {
        name: 'en_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Nhận từ bit `CR.WDGA` (chỉ chạy khi watchdog đã kích hoạt).',
          en: 'Driven by `CR.WDGA` (runs only after watchdog activation).',
        },
      },
      {
        name: 'wdgtb_i',
        direction: 'input',
        width: 2,
        widthLabel: '[1:0]',
        group: 'internal',
        description: {
          vi: 'Chọn hệ số chia: 0=÷1, 1=÷2, 2=÷4, 3=÷8.',
          en: 'Divider selection: 0=÷1, 1=÷2, 2=÷4, 3=÷8.',
        },
      },
      {
        name: 'ck_wdt_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Xung đếm giảm gửi tới `wdt_counter` mỗi 1/2/4/8 nhịp `pclk_wdt`.',
          en: 'Decrement tick delivered to `wdt_counter` every 1/2/4/8 `pclk_wdt` cycles.',
        },
      },
    ],
  },

  wdt_counter: {
    id: 'wdt_counter',
    title: 'wdt_counter',
    subtitle: {
      vi: '7-bit Downcounter CR.T[6:0]',
      en: '7-bit Downcounter CR.T[6:0]',
    },
    hdlModule: 'wdt_counter',
    summary: {
      vi: 'Giảm `t_q` mỗi khi có xung `ck_wdt_i` (nếu `wdga_i=1`), nạp lại khi `feed_wr_i=1`, và xuất cờ `t6_fall_o` khi `T` đi từ `0x40` xuống `0x3F`.',
      en: 'Decrements `t_q` on every `ck_wdt_i` strobe (when `wdga_i=1`), reloads on `feed_wr_i=1`, and flags `t6_fall_o` as `T` crosses `0x40→0x3F`.',
    },
    ports: [
      {
        name: 'pclk_i / presetn_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'clk',
        description: {
          vi: 'Clock hệ thống `pclk_wdt` và reset tích cực thấp (nạp `0x7F`).',
          en: 'System clock `pclk_wdt` and active-low reset (initializes `0x7F`).',
        },
      },
      {
        name: 'ck_wdt_i / wdga_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'internal',
        description: {
          vi: 'Xung enable từ `wdt_prescaler` và cờ kích hoạt từ `CR.WDGA`.',
          en: 'Enable strobe from `wdt_prescaler` and activation flag from `CR.WDGA`.',
        },
      },
      {
        name: 'feed_wr_i / load_t_i',
        direction: 'input',
        width: 8,
        widthLabel: '1+[6:0]',
        group: 'internal',
        description: {
          vi: 'Xung nạp lại và giá trị `T[6:0]` mới khi CPU ghi `WWDG->CR`.',
          en: 'Reload strobe and new `T[6:0]` value written by CPU to `WWDG->CR`.',
        },
      },
      {
        name: 't_curr_o',
        direction: 'output',
        width: 7,
        widthLabel: '[6:0]',
        group: 'internal',
        description: {
          vi: 'Giá trị bộ đếm hiện tại gửi về `wdt_regs` và `wdt_window_chk`.',
          en: 'Live counter value sent to `wdt_regs` and `wdt_window_chk`.',
        },
      },
      {
        name: 't6_fall_o / hit_ewi_o',
        direction: 'output',
        width: 2,
        widthLabel: '2×[0]',
        group: 'internal',
        description: {
          vi: '`hit_ewi_o` =1 tại `T == 0x40`; `t6_fall_o` =1 khi `T[6]` rơi `1→0` (`0x40→0x3F`).',
          en: '`hit_ewi_o` asserts at `T == 0x40`; `t6_fall_o` asserts when `T[6]` falls `1→0` (`0x40→0x3F`).',
        },
      },
    ],
  },

  wdt_window_chk: {
    id: 'wdt_window_chk',
    title: 'wdt_window_chk',
    subtitle: {
      vi: 'Window Comparator & Reset Gen',
      en: 'Window Comparator & Reset Gen',
    },
    hdlModule: 'wdt_window_chk',
    summary: {
      vi: 'Giám sát thời điểm CPU ghi `CR.T`: nếu `T > W` → reset ngay lập tức (feed quá sớm). Đồng thời phát `ewif_set_o` ở `0x40` và `wdt_rst_o` ở `0x3F`.',
      en: 'Guards CPU writes to `CR.T`: asserts immediate reset if `T > W` (too-early refresh). Also fires `ewif_set_o` at `0x40` and `wdt_rst_o` at `0x3F`.',
    },
    ports: [
      {
        name: 't_curr_i / w_i',
        direction: 'input',
        width: 14,
        widthLabel: '2×[6:0]',
        group: 'internal',
        description: {
          vi: 'So sánh giá trị đếm hiện tại `T[6:0]` với ngưỡng cửa sổ `CFR.W[6:0]`.',
          en: 'Compares live counter `T[6:0]` against window threshold `CFR.W[6:0]`.',
        },
      },
      {
        name: 'wdga_i / feed_wr_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'internal',
        description: {
          vi: 'Chỉ kiểm tra vi phạm cửa sổ khi watchdog đang bật (`WDGA=1`) và có thao tác ghi `CR`.',
          en: 'Window check is armed only when `WDGA=1` and CPU writes `CR`.',
        },
      },
      {
        name: 't6_fall_i / hit_ewi_i / ewi_i',
        direction: 'input',
        width: 3,
        widthLabel: '3×[0]',
        group: 'internal',
        description: {
          vi: 'Tín hiệu chạm `0x40` (cảnh báo sớm), rơi `0x40→0x3F` (hết giờ) và bit cho phép ngắt `EWI`.',
          en: 'Indicators for hitting `0x40` (early wakeup), `0x40→0x3F` (timeout), and `EWI` mask.',
        },
      },
      {
        name: 'early_fault_o / timeout_fault_o',
        direction: 'output',
        width: 2,
        widthLabel: '2×[0]',
        group: 'internal',
        description: {
          vi: 'Cờ nguyên nhân reset nội bộ: vi phạm cửa sổ sớm hay quá thời gian chờ.',
          en: 'Internal reset-cause flags: early-window violation or counter timeout.',
        },
      },
      {
        name: 'ewif_set_o / irq_ewi_o',
        direction: 'output',
        width: 2,
        widthLabel: '2×[0]',
        group: 'irq',
        description: {
          vi: 'Đặt cờ `SR.EWIF=1` tại `0x40` và kích hoạt ngắt `irq_ewi_o` khi `CFR.EWI=1`.',
          en: 'Sets `SR.EWIF=1` at `0x40` and asserts `irq_ewi_o` when `CFR.EWI=1`.',
        },
      },
      {
        name: 'wdt_rst_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'irq',
        description: {
          vi: 'Ngõ ra reset hệ thống: `early_fault_o | timeout_fault_o`.',
          en: 'System reset output: `early_fault_o | timeout_fault_o`.',
        },
      },
    ],
  },
};
