import type { BiText } from '../../platform/i18n';
import type { PortDef } from '../../platform/types';

export type GpioBlockId =
  | 'cpu_ahb'
  | 'gpio_regs'
  | 'gpio_bsrr_logic'
  | 'gpio_pad_driver'
  | 'gpio_input_sync';

export type GpioHdlModuleId =
  | 'gpio_top'
  | 'gpio_regs'
  | 'gpio_bsrr_logic'
  | 'gpio_pad_driver'
  | 'gpio_input_sync';

export interface GpioBlockDef {
  id: GpioBlockId;
  title: string;
  subtitle: BiText;
  hdlModule: GpioHdlModuleId | null;
  summary: BiText;
  ports: PortDef[];
}

export const GPIO_BLOCKS: Record<GpioBlockId, GpioBlockDef> = {
  cpu_ahb: {
    id: 'cpu_ahb',
    title: 'CPU / AHB1 Master',
    subtitle: {
      vi: 'Arm Cortex / AHB-Lite Bus + ISR',
      en: 'Arm Cortex / AHB-Lite Bus + ISR',
    },
    hdlModule: 'gpio_top',
    summary: {
      vi: 'Thực thi code C (`GPIOA->MODER`, `GPIOA->ODR`, `GPIOA->BSRR`, `GPIOA->LCKR`) qua bus tốc độ cao AHB1 (1 chu kỳ).',
      en: 'Executes C accesses (`GPIOA->MODER`, `GPIOA->ODR`, `GPIOA->BSRR`, `GPIOA->LCKR`) over the single-cycle AHB1 bus.',
    },
    ports: [
      {
        name: 'haddr_i',
        direction: 'output',
        width: 8,
        widthLabel: '[7:0]',
        group: 'ahb',
        description: {
          vi: 'Địa chỉ offset thanh ghi GPIO (0x00=MODER, 0x04=OTYPER, 0x0C=PUPDR, 0x10=IDR, 0x14=ODR, 0x18=BSRR, 0x1C=LCKR).',
          en: 'GPIO register offset (0x00=MODER, 0x04=OTYPER, 0x0C=PUPDR, 0x10=IDR, 0x14=ODR, 0x18=BSRR, 0x1C=LCKR).',
        },
      },
      {
        name: 'hwdata_i',
        direction: 'output',
        width: 32,
        widthLabel: '[31:0]',
        group: 'ahb',
        description: {
          vi: 'Dữ liệu ghi từ CPU hoặc ISR xuống GPIO.',
          en: 'Write data driven from CPU or ISR into GPIO.',
        },
      },
      {
        name: 'hrdata_o',
        direction: 'input',
        width: 32,
        widthLabel: '[31:0]',
        group: 'ahb',
        description: {
          vi: 'Dữ liệu đọc trả về (vd: đọc ODR khi RMW, đọc IDR hoặc LCKR bước 4).',
          en: 'Read data returned (e.g., ODR during RMW, IDR sample, or LCKR step 4).',
        },
      },
      {
        name: 'hsel_i / hwrite_i / htrans_i',
        direction: 'output',
        width: 4,
        widthLabel: 'AHB',
        group: 'ahb',
        description: {
          vi: 'Tín hiệu điều khiển chọn slave, hướng đọc/ghi và loại truyền AHB-Lite.',
          en: 'AHB-Lite slave select, write direction, and transfer type strobes.',
        },
      },
    ],
  },

  gpio_regs: {
    id: 'gpio_regs',
    title: 'gpio_regs',
    subtitle: {
      vi: 'Register Bank & Lock Key FSM',
      en: 'Register Bank & Lock Key FSM',
    },
    hdlModule: 'gpio_regs',
    summary: {
      vi: 'Chứa các thanh ghi `MODER`, `OTYPER`, `PUPDR`, `ODR`, đọc `IDR` và thực thi FSM khóa 4 bước `LCKR` (`1→0→1→read`) bảo vệ `MODER`.',
      en: 'Stores `MODER`, `OTYPER`, `PUPDR`, `ODR`, exposes `IDR`, and implements the 4-step `LCKR` lock FSM (`1→0→1→read`) protecting `MODER`.',
    },
    ports: [
      {
        name: 'hclk_i / hresetn_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'clk',
        description: {
          vi: 'Clock bus AHB1 và tín hiệu reset tích cực thấp.',
          en: 'AHB1 bus clock and active-low reset.',
        },
      },
      {
        name: 'haddr_i / hwdata_i / hwrite_i',
        direction: 'input',
        width: 41,
        widthLabel: 'AHB',
        group: 'ahb',
        description: {
          vi: 'Bus giải mã ghi/đọc thanh ghi từ AHB1 Master.',
          en: 'Register access bus from AHB1 master.',
        },
      },
      {
        name: 'hrdata_o',
        direction: 'output',
        width: 32,
        widthLabel: '[31:0]',
        group: 'ahb',
        description: {
          vi: 'Trả giá trị thanh ghi được đọc; riêng BSRR luôn đọc về 0x00000000.',
          en: 'Returns selected register value; BSRR always reads as 0x00000000.',
        },
      },
      {
        name: 'odr_bsrr_next_i / bsrr_we_i',
        direction: 'input',
        width: 9,
        widthLabel: '[7:0]+1',
        group: 'internal',
        description: {
          vi: 'Giá trị ODR tiếp theo đã được cập nhật nguyên tử bởi khối `gpio_bsrr_logic`.',
          en: 'Atomically merged next ODR value from `gpio_bsrr_logic`.',
        },
      },
      {
        name: 'moder_o / otyper_o / pupdr_o',
        direction: 'output',
        width: 40,
        widthLabel: 'cfg',
        group: 'gpio',
        description: {
          vi: 'Cấu hình hướng chân, kiểu Push-Pull/Open-Drain và trở kéo tới `gpio_pad_driver`.',
          en: 'Pin direction, Push-Pull/Open-Drain type, and pull-resistor controls to `gpio_pad_driver`.',
        },
      },
      {
        name: 'odr_o',
        direction: 'output',
        width: 8,
        widthLabel: '[7:0]',
        group: 'gpio',
        description: {
          vi: 'Dữ liệu chốt ngõ ra cấp cho tầng MOSFET và quay lại `gpio_bsrr_logic`.',
          en: 'Latched output data driving the MOSFET stage and fed back to `gpio_bsrr_logic`.',
        },
      },
      {
        name: 'idr_sync_i',
        direction: 'input',
        width: 8,
        widthLabel: '[7:0]',
        group: 'internal',
        description: {
          vi: 'Mức logic pad đã qua 2-FF synchronizer từ `gpio_input_sync`.',
          en: '2-FF synchronized pad input data from `gpio_input_sync`.',
        },
      },
      {
        name: 'lock_active_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Cờ báo khóa `LCKK=1`: phần cứng chặn mọi lệnh ghi vào bit `MODER` bị khóa.',
          en: 'Lock active flag (`LCKK=1`): blocks writes to locked `MODER` bits.',
        },
      },
    ],
  },

  gpio_bsrr_logic: {
    id: 'gpio_bsrr_logic',
    title: 'gpio_bsrr_logic',
    subtitle: {
      vi: 'Single-Cycle Atomic Set/Reset',
      en: 'Single-Cycle Atomic Set/Reset',
    },
    hdlModule: 'gpio_bsrr_logic',
    summary: {
      vi: 'Khối tổ hợp thuần túy tính `odr_next = (odr & ~br) | bs`. Hoàn tất trong 1 chu kỳ HCLK không cần đọc ODR, loại bỏ race condition với ISR. `BS` ưu tiên hơn `BR`.',
      en: 'Pure combinational logic computing `odr_next = (odr & ~br) | bs`. Completes in 1 HCLK cycle without reading ODR, eliminating ISR races. `BS` takes priority over `BR`.',
    },
    ports: [
      {
        name: 'bsrr_wr_en_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Xung cho phép khi CPU/ISR ghi vào offset 0x18 (`BSRR`).',
          en: 'Write strobe asserted when CPU/ISR accesses offset 0x18 (`BSRR`).',
        },
      },
      {
        name: 'bsrr_wdata_i',
        direction: 'input',
        width: 32,
        widthLabel: '[31:0]',
        group: 'internal',
        description: {
          vi: '`[7:0]` = mặt nạ Bit Set (`BS`), `[23:16]` = mặt nạ Bit Reset (`BR`).',
          en: '`[7:0]` = Bit Set mask (`BS`), `[23:16]` = Bit Reset mask (`BR`).',
        },
      },
      {
        name: 'odr_curr_i',
        direction: 'input',
        width: 8,
        widthLabel: '[7:0]',
        group: 'internal',
        description: {
          vi: 'Trạng thái `odr_q` hiện tại được giữ trực tiếp trong phần cứng.',
          en: 'Current hardware `odr_q` register value.',
        },
      },
      {
        name: 'odr_next_o',
        direction: 'output',
        width: 8,
        widthLabel: '[7:0]',
        group: 'internal',
        description: {
          vi: 'Giá trị ODR mới sau phép hợp nhất nguyên tử `(odr_curr & ~br) | bs`.',
          en: 'Merged next ODR value `(odr_curr & ~br) | bs`.',
        },
      },
      {
        name: 'bs_priority_hit_o',
        direction: 'output',
        width: 8,
        widthLabel: '[7:0]',
        group: 'internal',
        description: {
          vi: 'Cờ báo những chân bị ghi đồng thời `BS[n]=1` và `BR[n]=1` (phần cứng ưu tiên Set).',
          en: 'Flags pins where both `BS[n]=1` and `BR[n]=1` were written (hardware gives Set priority).',
        },
      },
    ],
  },

  gpio_pad_driver: {
    id: 'gpio_pad_driver',
    title: 'gpio_pad_driver',
    subtitle: {
      vi: 'P-MOS / N-MOS + Pull-Up/Down Stage',
      en: 'P-MOS / N-MOS + Pull-Up/Down Stage',
    },
    hdlModule: 'gpio_pad_driver',
    summary: {
      vi: 'Tầng công suất ngõ ra: Push-Pull bật P-MOS (kéo VDD) hoặc N-MOS (kéo GND). Open-Drain ngắt P-MOS — khi ODR=1 chân ở trạng thái `Hi-Z` nếu không có trở kéo.',
      en: 'Output driver stage: Push-Pull drives P-MOS (VDD) or N-MOS (GND). Open-Drain disables P-MOS — when ODR=1 the pad is `Hi-Z` unless pulled.',
    },
    ports: [
      {
        name: 'mode_i',
        direction: 'input',
        width: 2,
        widthLabel: '[1:0]',
        group: 'gpio',
        description: {
          vi: 'Trích từ `MODER`: `00` = Input (tắt cả hai MOSFET), `01` = Output.',
          en: 'From `MODER`: `00` = Input (both MOSFETs OFF), `01` = Output.',
        },
      },
      {
        name: 'ot_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'gpio',
        description: {
          vi: 'Từ `OTYPER`: `0` = Push-Pull, `1` = Open-Drain (khóa P-MOS).',
          en: 'From `OTYPER`: `0` = Push-Pull, `1` = Open-Drain (P-MOS disabled).',
        },
      },
      {
        name: 'pupd_i',
        direction: 'input',
        width: 2,
        widthLabel: '[1:0]',
        group: 'gpio',
        description: {
          vi: 'Từ `PUPDR`: `01` nối trở Pull-Up lên VDD, `10` nối Pull-Down xuống GND.',
          en: 'From `PUPDR`: `01` enables Pull-Up to VDD, `10` enables Pull-Down to GND.',
        },
      },
      {
        name: 'odr_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'gpio',
        description: {
          vi: 'Mức dữ liệu ngõ ra cần phát ra chân pad.',
          en: 'Output data bit driving the transistor stage.',
        },
      },
      {
        name: 'pmos_on_o / nmos_on_o',
        direction: 'output',
        width: 2,
        widthLabel: '2×[0]',
        group: 'gpio',
        description: {
          vi: 'Trạng thái dẫn của transistor P-MOS (kéo lên VDD) và N-MOS (kéo xuống GND).',
          en: 'Conduction state of the high-side P-MOS (VDD) and low-side N-MOS (GND).',
        },
      },
      {
        name: 'pad_io',
        direction: 'output',
        width: 1,
        widthLabel: 'tri',
        group: 'gpio',
        description: {
          vi: 'Chân vật lý `PAx` (mức `HIGH` / `LOW` / `Hi-Z`).',
          en: 'Physical pin `PAx` (`HIGH` / `LOW` / `Hi-Z`).',
        },
      },
    ],
  },

  gpio_input_sync: {
    id: 'gpio_input_sync',
    title: 'gpio_input_sync',
    subtitle: {
      vi: 'Schmitt Trigger + 2-FF CDC Sync',
      en: 'Schmitt Trigger + 2-FF CDC Sync',
    },
    hdlModule: 'gpio_input_sync',
    summary: {
      vi: 'Tín hiệu điện áp từ pad `PAx` đi qua Schmitt Trigger (khử nhiễu trễ) rồi qua 2 Flip-Flop (`sync_ff1_q` → `sync_ff2_q`) chống metastability trước khi cập nhật `IDR`.',
      en: 'Voltage on pad `PAx` passes through a Schmitt Trigger (hysteresis) and 2 Flip-Flops (`sync_ff1_q` → `sync_ff2_q`) to prevent metastability before updating `IDR`.',
    },
    ports: [
      {
        name: 'pad_in_i',
        direction: 'input',
        width: 8,
        widthLabel: '[7:0]',
        group: 'gpio',
        description: {
          vi: 'Mức logic thô từ các pad `PA0..PA7` (cả khi ở Input hay đọc ngược ngõ ra).',
          en: 'Raw asynchronous voltage levels from pads `PA0..PA7`.',
        },
      },
      {
        name: 'hclk_i / hresetn_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'clk',
        description: {
          vi: 'Clock lấy mẫu đồng bộ (2 cạnh lên từ pad tới `IDR`).',
          en: 'Sampling clock (2 rising-edge latency from pad to `IDR`).',
        },
      },
      {
        name: 'sync_ff1_o / sync_ff2_o',
        direction: 'output',
        width: 16,
        widthLabel: '2×[7:0]',
        group: 'internal',
        description: {
          vi: 'Giá trị 2 tầng thanh ghi đồng bộ CDC nội bộ.',
          en: 'Internal outputs of the two CDC synchronizer flip-flops.',
        },
      },
      {
        name: 'idr_sync_o',
        direction: 'output',
        width: 8,
        widthLabel: '[7:0]',
        group: 'internal',
        description: {
          vi: 'Đầu ra sạch nối thẳng vào thanh ghi đọc `IDR` (0x10).',
          en: 'Clean synchronized output feeding the read-only `IDR` register (0x10).',
        },
      },
    ],
  },
};
