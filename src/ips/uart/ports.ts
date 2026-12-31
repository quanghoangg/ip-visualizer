import type { BiText } from '../../platform/i18n';
import type { PortDef } from '../../platform/types';

export type UartBlockId =
  | 'cpu_apb'
  | 'uart_regs'
  | 'baud_gen'
  | 'uart_tx'
  | 'rx_sync'
  | 'uart_rx';

export type UartHdlModuleId =
  | 'uart_top'
  | 'uart_regs'
  | 'baud_gen'
  | 'uart_tx'
  | 'uart_rx';

export interface UartBlockDef {
  id: UartBlockId;
  title: string;
  subtitle: BiText;
  hdlModule: UartHdlModuleId | null;
  summary: BiText;
  ports: PortDef[];
}

export const UART_BLOCKS: Record<UartBlockId, UartBlockDef> = {
  cpu_apb: {
    id: 'cpu_apb',
    title: 'CPU / APB Master',
    subtitle: {
      vi: 'Arm Cortex / Bus Master + NVIC',
      en: 'Arm Cortex / Bus Master + NVIC',
    },
    hdlModule: 'uart_top',
    summary: {
      vi: 'Thực thi code C (`UART1->BRR`, `UART1->CR1`, `UART1->DR`) bằng các chu kỳ đọc/ghi APB và nhận ngắt `irq_o`.',
      en: 'Executes C code (`UART1->BRR`, `UART1->CR1`, `UART1->DR`) via APB read/write transfers and services `irq_o`.',
    },
    ports: [
      {
        name: 'paddr_i',
        direction: 'output',
        width: 8,
        widthLabel: '[7:0]',
        group: 'apb',
        description: {
          vi: 'Địa chỉ offset thanh ghi (0x00=SR, 0x04=DR, 0x08=BRR, 0x0C=CR1, 0x10=CR2).',
          en: 'Register offset address (0x00=SR, 0x04=DR, 0x08=BRR, 0x0C=CR1, 0x10=CR2).',
        },
      },
      {
        name: 'pwdata_i',
        direction: 'output',
        width: 32,
        widthLabel: '[31:0]',
        group: 'apb',
        description: {
          vi: 'Dữ liệu ghi từ CPU xuống thanh ghi UART.',
          en: 'Write data driven from CPU into UART registers.',
        },
      },
      {
        name: 'prdata_o',
        direction: 'input',
        width: 32,
        widthLabel: '[31:0]',
        group: 'apb',
        description: {
          vi: 'Dữ liệu đọc trả về CPU (vd: đọc SR hoặc RDR).',
          en: 'Read data returned to CPU (e.g., SR flags or RDR byte).',
        },
      },
      {
        name: 'psel_i / penable_i / pwrite_i',
        direction: 'output',
        width: 3,
        widthLabel: '3×[0]',
        group: 'apb',
        description: {
          vi: 'Tín hiệu điều khiển pha Setup/Access và hướng đọc/ghi chuẩn APB.',
          en: 'APB Setup/Access phase and read/write direction strobes.',
        },
      },
      {
        name: 'irq_o',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'irq',
        description: {
          vi: 'Ngắt tổng hợp gửi lên NVIC (bật khi RXNEIE=1 & RXNE=1 hoặc ORE=1).',
          en: 'Combined interrupt request sent to NVIC (RXNEIE & (RXNE | ORE)).',
        },
      },
    ],
  },

  uart_regs: {
    id: 'uart_regs',
    title: 'uart_regs',
    subtitle: {
      vi: 'Register Bank & Dual TDR/RDR',
      en: 'Register Bank & Dual TDR/RDR',
    },
    hdlModule: 'uart_regs',
    summary: {
      vi: 'Giải mã địa chỉ APB, chứa các thanh ghi cấu hình (`BRR`, `CR1`, `CR2`), cờ trạng thái (`SR`) và tách riêng 2 bộ đệm `TDR` (ghi) / `RDR` (đọc).',
      en: 'Decodes APB accesses, stores config (`BRR`, `CR1`, `CR2`) & status (`SR`), and splits `DR` into physical `TDR` (write) and `RDR` (read).',
    },
    ports: [
      {
        name: 'pclk_i / presetn_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'clk',
        description: {
          vi: 'Clock ngoại vi APB và reset tích cực thấp.',
          en: 'APB peripheral clock and active-low reset.',
        },
      },
      {
        name: 'paddr_i / pwdata_i / pwrite_i',
        direction: 'input',
        width: 41,
        widthLabel: 'APB',
        group: 'apb',
        description: {
          vi: 'Giao tiếp ghi/đọc thanh ghi từ bus APB.',
          en: 'Register access bus from APB master.',
        },
      },
      {
        name: 'prdata_o',
        direction: 'output',
        width: 32,
        widthLabel: '[31:0]',
        group: 'apb',
        description: {
          vi: 'Xuất giá trị thanh ghi được chọn (`SR`, `RDR`, `BRR`, `CR1`, `CR2`).',
          en: 'Drives selected register value (`SR`, `RDR`, `BRR`, `CR1`, `CR2`).',
        },
      },
      {
        name: 'brr_o',
        direction: 'output',
        width: 16,
        widthLabel: '[15:0]',
        group: 'internal',
        description: {
          vi: 'Hệ số chia baud Q12.4 cấp cho khối `baud_gen`.',
          en: 'Q12.4 baud divider fed into `baud_gen`.',
        },
      },
      {
        name: 'tx_data_o / tx_start_o',
        direction: 'output',
        width: 9,
        widthLabel: '[7:0]+1',
        group: 'internal',
        description: {
          vi: 'Xuất byte từ TDR và xung `tx_start` yêu cầu `uart_tx` nạp vào Shift Register.',
          en: 'Outputs TDR byte and pulses `tx_start` so `uart_tx` loads its shift register.',
        },
      },
      {
        name: 'tx_busy_i / tx_done_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'internal',
        description: {
          vi: 'Phản hồi từ `uart_tx` để cập nhật cờ `TXE` và `TC` trong `SR`.',
          en: 'Handshake from `uart_tx` updating `SR.TXE` and `SR.TC`.',
        },
      },
      {
        name: 'rx_data_i / rx_valid_i',
        direction: 'input',
        width: 9,
        widthLabel: '[7:0]+1',
        group: 'internal',
        description: {
          vi: 'Byte đã thu xong từ `uart_rx` để chốt vào `RDR` và bật `SR.RXNE` (hoặc `ORE` nếu chưa đọc).',
          en: 'Completed RX byte latched into `RDR`, setting `SR.RXNE` (or `ORE` if unread).',
        },
      },
      {
        name: 'rx_fe_i / rx_pe_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'internal',
        description: {
          vi: 'Cờ lỗi Framing Error và Parity Error do `uart_rx` báo về `SR`.',
          en: 'Framing Error and Parity Error flags reported into `SR`.',
        },
      },
      {
        name: 'irq_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'irq',
        description: {
          vi: 'Tín hiệu ngắt kích lên CPU khi `RXNEIE=1` và có dữ liệu/lỗi overrun.',
          en: 'Interrupt line asserted when `RXNEIE=1` and data/overrun is pending.',
        },
      },
    ],
  },

  baud_gen: {
    id: 'baud_gen',
    title: 'baud_gen',
    subtitle: {
      vi: '16× Fractional Baud Generator',
      en: '16× Fractional Baud Generator',
    },
    hdlModule: 'baud_gen',
    summary: {
      vi: 'Chia xung `pclk_i` theo giá trị `BRR` (12-bit Mantissa + 4-bit Fraction) để tạo xung lấy mẫu `baud_tick_16x_o` nhanh gấp 16 lần tốc độ bit.',
      en: 'Divides `pclk_i` using `BRR` (12-bit Mantissa + 4-bit Fraction) to emit `baud_tick_16x_o` at 16× the bit rate.',
    },
    ports: [
      {
        name: 'pclk_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'clk',
        description: {
          vi: 'Clock nguồn hệ thống (vd: 16 MHz).',
          en: 'Source peripheral clock (e.g., 16 MHz).',
        },
      },
      {
        name: 'enable_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Nhận từ bit `CR1.UE`.',
          en: 'Driven by `CR1.UE`.',
        },
      },
      {
        name: 'brr_i',
        direction: 'input',
        width: 16,
        widthLabel: '[15:0]',
        group: 'internal',
        description: {
          vi: '`[15:4]` Mantissa, `[3:0]` Fraction từ thanh ghi `BRR`.',
          en: '`[15:4]` Mantissa and `[3:0]` Fraction from `BRR`.',
        },
      },
      {
        name: 'baud_tick_16x_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Xung enable 1 chu kỳ, 16 xung = đúng 1 bit UART; cấp chung cho `uart_tx` và `uart_rx`.',
          en: 'Single-cycle strobe; 16 ticks = 1 UART bit time, shared by `uart_tx` and `uart_rx`.',
        },
      },
    ],
  },

  uart_tx: {
    id: 'uart_tx',
    title: 'uart_tx',
    subtitle: {
      vi: 'TX FSM + Shift Register (LSB First)',
      en: 'TX FSM + Shift Register (LSB First)',
    },
    hdlModule: 'uart_tx',
    summary: {
      vi: 'Nhận byte từ `TDR`, chốt vào `tx_shift_q` rồi dịch ra chân `tx_o` theo thứ tự: `START(0)` → `D0..Dn` (LSB trước) → `[PARITY]` → `STOP(1)`.',
      en: 'Latches `TDR` into `tx_shift_q` and shifts bits out onto `tx_o`: `START(0)` → `D0..Dn` (LSB first) → `[PARITY]` → `STOP(1)`.',
    },
    ports: [
      {
        name: 'tx_data_i',
        direction: 'input',
        width: 8,
        widthLabel: '[7:0]',
        group: 'internal',
        description: {
          vi: 'Byte song song từ thanh ghi `TDR`.',
          en: 'Parallel byte from `TDR`.',
        },
      },
      {
        name: 'tx_start_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Xung bắt đầu phát khi CPU ghi `DR` và `TE=1`.',
          en: 'Start pulse issued when CPU writes `DR` with `TE=1`.',
        },
      },
      {
        name: 'tick_16x_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Mỗi bit TX được giữ đúng 16 xung `tick_16x_i`.',
          en: 'Each TX bit lasts exactly 16 `tick_16x_i` pulses.',
        },
      },
      {
        name: 'cfg (M/PCE/PS/STOP)',
        direction: 'input',
        width: 5,
        widthLabel: 'cfg',
        group: 'internal',
        description: {
          vi: 'Cấu hình độ dài data, parity chẵn/lẻ và số stop bit từ `CR1`/`CR2`.',
          en: 'Data width, parity mode, and stop bit count from `CR1`/`CR2`.',
        },
      },
      {
        name: 'tx_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'serial',
        description: {
          vi: 'Chân phát nối tiếp (mức HIGH khi rảnh).',
          en: 'Serial transmit pin (idles HIGH).',
        },
      },
      {
        name: 'tx_busy_o / tx_done_o',
        direction: 'output',
        width: 2,
        widthLabel: '2×[0]',
        group: 'internal',
        description: {
          vi: '`tx_done_o` bật `SR.TC = 1` khi vừa kết thúc bit Stop cuối.',
          en: '`tx_done_o` asserts `SR.TC = 1` when the final Stop bit ends.',
        },
      },
    ],
  },

  rx_sync: {
    id: 'rx_sync',
    title: '2-FF Sync',
    subtitle: {
      vi: 'CDC Synchronizer + Edge Detect',
      en: 'CDC Synchronizer + Edge Detect',
    },
    hdlModule: 'uart_rx',
    summary: {
      vi: 'Chân `rx_i` đi từ bên ngoài (không đồng bộ clock `pclk_i`), nên phải qua 2 Flip-Flop chống Metastability rồi mới dò cạnh xuống (`1→0`) để bắt Start bit.',
      en: 'External `rx_i` is asynchronous to `pclk_i`; a 2-FF synchronizer prevents metastability before the falling-edge detector spots Start.',
    },
    ports: [
      {
        name: 'rx_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'serial',
        description: {
          vi: 'Tín hiệu nối tiếp thô từ dây truyền ngoài (có thể bị nhiễu).',
          en: 'Raw asynchronous serial wire input (may carry noise).',
        },
      },
      {
        name: 'rx_sync_q[1:0]',
        direction: 'output',
        width: 2,
        widthLabel: '[1:0]',
        group: 'internal',
        description: {
          vi: 'Thanh ghi dịch 2 tầng FF khử bất ổn định pha (metastability).',
          en: 'Two flip-flop stages resolving metastability.',
        },
      },
      {
        name: 'rx_fall_edge',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Bằng `1` khi `rx_prev_q == 1 && rx_sync_q[1] == 0` (phát hiện Start bit).',
          en: 'Asserts when `rx_prev_q == 1 && rx_sync_q[1] == 0` (Start bit edge).',
        },
      },
    ],
  },

  uart_rx: {
    id: 'uart_rx',
    title: 'uart_rx',
    subtitle: {
      vi: '16× Oversampler + RX Shift Reg',
      en: '16× Oversampler + RX Shift Reg',
    },
    hdlModule: 'uart_rx',
    summary: {
      vi: 'Đếm 16 nhịp oversampling để lấy mẫu ngay giữa bit (`os_cnt = 7`), dịch bit vào `rx_shift_q`, kiểm tra Parity/Stop và báo `rx_valid_o` về `uart_regs`.',
      en: 'Counts 16 oversampling ticks to sample mid-bit (`os_cnt = 7`), shifts into `rx_shift_q`, checks Parity/Stop, and pulses `rx_valid_o`.',
    },
    ports: [
      {
        name: 'rx_sync / rx_fall_edge',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'internal',
        description: {
          vi: 'Dữ liệu đã đồng bộ và xung phát hiện cạnh xuống Start bit.',
          en: 'Synchronized RX level and falling-edge Start trigger.',
        },
      },
      {
        name: 'tick_16x_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Xung tăng bộ đếm lấy mẫu `os_cnt_q` (0..15).',
          en: 'Advances oversampling counter `os_cnt_q` (0..15).',
        },
      },
      {
        name: 'rx_data_o',
        direction: 'output',
        width: 8,
        widthLabel: '[7:0]',
        group: 'internal',
        description: {
          vi: 'Byte đã giải mã song song gửi về thanh ghi `RDR`.',
          en: 'Reassembled parallel byte sent to `RDR`.',
        },
      },
      {
        name: 'rx_valid_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Xung 1 nhịp chốt `rx_data_o` vào `RDR` và bật `SR.RXNE = 1`.',
          en: 'Single-cycle strobe latching `rx_data_o` into `RDR` and setting `SR.RXNE`.',
        },
      },
      {
        name: 'rx_fe_o / rx_pe_o',
        direction: 'output',
        width: 2,
        widthLabel: '2×[0]',
        group: 'internal',
        description: {
          vi: 'Báo lỗi khung (Stop=0) hoặc lỗi chẵn/lẻ Parity.',
          en: 'Reports Framing Error (Stop=0) or Parity Error.',
        },
      },
    ],
  },
};
