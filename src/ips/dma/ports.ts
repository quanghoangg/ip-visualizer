import type { BiText } from '../../platform/i18n';
import type { PortDef } from '../../platform/types';

export type DmaBlockId =
  | 'cpu_cfg'
  | 'dma_regs'
  | 'dma_arbiter'
  | 'dma_fifo'
  | 'dma_ahb_master'
  | 'endpoints';

export type DmaHdlModuleId =
  | 'dma_top'
  | 'dma_regs'
  | 'dma_arbiter'
  | 'dma_fifo'
  | 'dma_ahb_master';

export interface DmaBlockDef {
  id: DmaBlockId;
  title: string;
  subtitle: BiText;
  hdlModule: DmaHdlModuleId | null;
  summary: BiText;
  ports: PortDef[];
}

export const DMA_BLOCKS: Record<DmaBlockId, DmaBlockDef> = {
  cpu_cfg: {
    id: 'cpu_cfg',
    title: 'CPU / NVIC',
    subtitle: {
      vi: 'Cortex Core (Chỉ cấu hình rồi rảnh)',
      en: 'Cortex Core (Configure & Go Idle)',
    },
    hdlModule: 'dma_top',
    summary: {
      vi: 'Ghi cấu hình `CPAR1`, `CMAR1`, `CNDTR1`, `CCR1` qua giao diện cấu hình rồi chuyển sang trạng thái **CPU IDLE** — 0% tải CPU trong suốt quá trình truyền beat cho đến khi nhận `irq_o`.',
      en: 'Programs `CPAR1`, `CMAR1`, `CNDTR1`, and `CCR1`, then enters **CPU IDLE** with zero bus overhead until `irq_o` signals HTIF1/TCIF1/TEIF1.',
    },
    ports: [
      {
        name: 'cfg_addr_i / cfg_wdata_i',
        direction: 'output',
        width: 40,
        widthLabel: '[7:0]+[31:0]',
        group: 'apb',
        description: {
          vi: 'Bus cấu hình thanh ghi DMA1 (`0x00..0x14`) từ CPU.',
          en: 'CPU register programming bus for DMA1 (`0x00..0x14`).',
        },
      },
      {
        name: 'cfg_sel_i / cfg_write_i',
        direction: 'output',
        width: 2,
        widthLabel: '2×[0]',
        group: 'apb',
        description: {
          vi: 'Tín hiệu chọn và hướng đọc/ghi thanh ghi.',
          en: 'Register select and read/write strobe.',
        },
      },
      {
        name: 'irq_o',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'irq',
        description: {
          vi: 'Ngắt tổng hợp đánh thức CPU khi `HTIF1`, `TCIF1` hoặc `TEIF1` bật (theo bit `IE`).',
          en: 'Combined interrupt waking the CPU on enabled `HTIF1`, `TCIF1`, or `TEIF1`.',
        },
      },
    ],
  },

  dma_regs: {
    id: 'dma_regs',
    title: 'dma_regs',
    subtitle: {
      vi: 'Channel 1 Register Bank & Pointers',
      en: 'Channel 1 Register Bank & Pointers',
    },
    hdlModule: 'dma_regs',
    summary: {
      vi: 'Lưu `CCR1`, `CNDTR1`, `CPAR1`, `CMAR1`, quản lý bộ đếm giảm beat, tự tăng con trỏ theo `PSIZE/MSIZE`, tự nạp lại trong chế độ Circular và sinh cờ `ISR`.',
      en: 'Holds `CCR1`, `CNDTR1`, `CPAR1`, `CMAR1`, handles countdown, width-scaled pointer increments, Circular reload, and `ISR` flags.',
    },
    ports: [
      {
        name: 'hclk_i / hresetn_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'clk',
        description: {
          vi: 'Clock hệ thống AHB và reset tích cực thấp.',
          en: 'AHB system clock and active-low reset.',
        },
      },
      {
        name: 'cndtr_q / cpar_q / cmar_q',
        direction: 'output',
        width: 80,
        widthLabel: '16+32+32',
        group: 'internal',
        description: {
          vi: 'Bộ đếm beat còn lại và hai con trỏ địa chỉ 32-bit đang hoạt động.',
          en: 'Live remaining beat counter and dual 32-bit address pointers.',
        },
      },
      {
        name: 'beat_done_i / bus_err_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'internal',
        description: {
          vi: 'Xung xác nhận hoàn tất beat hoặc báo lỗi `HRESP=ERR` từ AHB Master.',
          en: 'Beat completion strobe or `HRESP=ERR` abort pulse from AHB Master.',
        },
      },
      {
        name: 'irq_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'irq',
        description: {
          vi: 'Ngắt Channel 1 gửi lên NVIC.',
          en: 'Channel 1 interrupt line to NVIC.',
        },
      },
    ],
  },

  dma_arbiter: {
    id: 'dma_arbiter',
    title: 'dma_arbiter',
    subtitle: {
      vi: 'Priority & Request Grant Arbiter',
      en: 'Priority & Request Grant Arbiter',
    },
    hdlModule: 'dma_arbiter',
    summary: {
      vi: 'Nhận `dreq_i` từ ngoại vi (hoặc tự phát request ở chế độ `MEM2MEM`), xét mức ưu tiên `CCR1.PL` và cấp quyền `gnt_ch1_o` cho AHB Master.',
      en: 'Collects peripheral `dreq_i` (or self-triggers in `MEM2MEM`), evaluates `CCR1.PL` priority, and issues `gnt_ch1_o` to the AHB Master.',
    },
    ports: [
      {
        name: 'dreq_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Tín hiệu yêu cầu DMA từ ngoại vi (vd: UART1 TXE/RXNE).',
          en: 'Hardware DMA request line from peripheral (e.g., UART1 TXE/RXNE).',
        },
      },
      {
        name: 'ch1_en_i / mem2mem_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'internal',
        description: {
          vi: 'Điều kiện cho phép kênh và chế độ tự sinh request copy RAM→RAM.',
          en: 'Channel enable and self-requesting Memory-to-Memory mode flags.',
        },
      },
      {
        name: 'pl_i',
        direction: 'input',
        width: 2,
        widthLabel: '[1:0]',
        group: 'internal',
        description: {
          vi: 'Mức ưu tiên Channel 1 (00=Low .. 11=Very High).',
          en: 'Channel 1 priority level (00=Low .. 11=Very High).',
        },
      },
      {
        name: 'gnt_ch1_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Cấp quyền khởi động một beat READ→FIFO→WRITE cho `dma_ahb_master`.',
          en: 'Grants one READ→FIFO→WRITE beat to `dma_ahb_master`.',
        },
      },
    ],
  },

  dma_fifo: {
    id: 'dma_fifo',
    title: 'dma_fifo',
    subtitle: {
      vi: '4-Entry Ring Buffer (32-bit)',
      en: '4-Entry Ring Buffer (32-bit)',
    },
    hdlModule: 'dma_fifo',
    summary: {
      vi: 'Bộ đệm vòng 4 phần tử 32-bit tách nhịp giữa pha AHB READ và AHB WRITE, giúp hấp thụ độ trễ bus và đóng gói theo `PSIZE/MSIZE`.',
      en: '4-entry 32-bit circular FIFO decoupling AHB READ and AHB WRITE phases to absorb bus latency and pack `PSIZE/MSIZE` beats.',
    },
    ports: [
      {
        name: 'push_i / wdata_i',
        direction: 'input',
        width: 33,
        widthLabel: '1+[31:0]',
        group: 'internal',
        description: {
          vi: 'Nạp dữ liệu vừa đọc từ `hrdata_i` vào khe `wr_ptr_q`.',
          en: 'Pushes fetched `hrdata_i` beat into ring slot `wr_ptr_q`.',
        },
      },
      {
        name: 'pop_i / rdata_o',
        direction: 'output',
        width: 33,
        widthLabel: '1+[31:0]',
        group: 'internal',
        description: {
          vi: 'Rút dữ liệu từ khe `rd_ptr_q` đưa ra `hwdata_o` trong pha AHB WRITE.',
          en: 'Pops head entry from `rd_ptr_q` onto `hwdata_o` during AHB WRITE.',
        },
      },
      {
        name: 'level_o / full_o / empty_o',
        direction: 'output',
        width: 5,
        widthLabel: '[2:0]+2',
        group: 'internal',
        description: {
          vi: 'Trạng thái đầy/rỗng và số lượng phần tử hiện có (0..4).',
          en: 'FIFO occupancy counter (0..4) plus full/empty flags.',
        },
      },
    ],
  },

  dma_ahb_master: {
    id: 'dma_ahb_master',
    title: 'dma_ahb_master',
    subtitle: {
      vi: 'AHB-Lite Bus Master FSM',
      en: 'AHB-Lite Bus Master FSM',
    },
    hdlModule: 'dma_ahb_master',
    summary: {
      vi: 'Thực thi giao dịch AHB Master: pha READ (`HWRITE=0`, `HADDR=src`) nạp vào FIFO, rồi pha WRITE (`HWRITE=1`, `HADDR=dst`) đẩy ra đích; bắt lỗi `HRESP=ERR` để hủy kênh ngay lập tức.',
      en: 'Drives AHB Master transactions: READ (`HWRITE=0`, `HADDR=src`) into FIFO, then WRITE (`HWRITE=1`, `HADDR=dst`); traps `HRESP=ERR` to abort immediately.',
    },
    ports: [
      {
        name: 'haddr_o',
        direction: 'output',
        width: 32,
        widthLabel: '[31:0]',
        group: 'ahb',
        description: {
          vi: 'Địa chỉ giao dịch AHB hiện hành (`srcAddr` khi READ, `dstAddr` khi WRITE).',
          en: 'Active AHB address (`srcAddr` on READ, `dstAddr` on WRITE).',
        },
      },
      {
        name: 'htrans_o',
        direction: 'output',
        width: 2,
        widthLabel: '[1:0]',
        group: 'ahb',
        description: {
          vi: '`2\'b00` = IDLE, `2\'b10` = NONSEQ (bắt đầu beat mới).',
          en: '`2\'b00` = IDLE, `2\'b10` = NONSEQ (active beat transfer).',
        },
      },
      {
        name: 'hwrite_o / hsize_o',
        direction: 'output',
        width: 4,
        widthLabel: '1+[2:0]',
        group: 'ahb',
        description: {
          vi: 'Hướng truyền (`0`=READ, `1`=WRITE) và kích thước (`BYTE`/`HALFWORD`/`WORD`).',
          en: 'Transfer direction (`0`=READ, `1`=WRITE) and width (`BYTE`/`HALFWORD`/`WORD`).',
        },
      },
      {
        name: 'hwdata_o / hrdata_i',
        direction: 'output',
        width: 64,
        widthLabel: '2×[31:0]',
        group: 'ahb',
        description: {
          vi: 'Kênh dữ liệu ghi/đọc 32-bit trên bus AHB.',
          en: '32-bit AHB write and read data buses.',
        },
      },
      {
        name: 'hready_i / hresp_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'ahb',
        description: {
          vi: 'Phản hồi hoàn tất và trạng thái lỗi (`0`=OKAY, `1`=ERR) từ slave.',
          en: 'Slave ready handshake and error response (`0`=OKAY, `1`=ERR).',
        },
      },
    ],
  },

  endpoints: {
    id: 'endpoints',
    title: 'SRAM / Peripheral',
    subtitle: {
      vi: 'AHB Slave Targets (Matrix)',
      en: 'AHB Slave Targets (Matrix)',
    },
    hdlModule: 'dma_top',
    summary: {
      vi: 'Hai đầu cuối dữ liệu nối qua AHB Bus Matrix: vùng đệm SRAM (`0x20000100` / `0x20000200`) và thanh ghi ngoại vi `UART1->DR` (`0x40011004`).',
      en: 'AHB Bus Matrix targets: SRAM buffer (`0x20000100` / `0x20000200`) and peripheral `UART1->DR` (`0x40011004`).',
    },
    ports: [
      {
        name: 'SRAM (CMAR1)',
        direction: 'input',
        width: 32,
        widthLabel: 'AHB',
        group: 'ahb',
        description: {
          vi: 'Bộ nhớ đích/nguồn mặc định tại `0x20000100` (tự tăng +1/+2/+4 B khi `MINC=1`).',
          en: 'Default memory buffer at `0x20000100` (advances +1/+2/+4 B when `MINC=1`).',
        },
      },
      {
        name: 'PERIPH (CPAR1)',
        direction: 'input',
        width: 32,
        widthLabel: 'AHB',
        group: 'ahb',
        description: {
          vi: 'Ngoại vi mặc định `UART1->DR` (`0x40011004`) hoặc vùng nguồn SRAM `0x20000200` (M2M).',
          en: 'Peripheral `UART1->DR` (`0x40011004`) or SRAM source `0x20000200` (M2M).',
        },
      },
      {
        name: 'dreq_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Phát xung `dreq` báo sẵn sàng truyền beat kế tiếp (bỏ qua ở M2M).',
          en: 'Asserts `dreq` to trigger the next DMA beat (bypassed in M2M).',
        },
      },
      {
        name: 'hresp_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'ahb',
        description: {
          vi: 'Báo lỗi bus `HRESP=ERR` khi tiêm lỗi TE (Transfer Error).',
          en: 'Signals `HRESP=ERR` during Transfer Error (TE) fault injection.',
        },
      },
    ],
  },
};
