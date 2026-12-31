import type { BiText } from '../../platform/i18n';
import type { PortDef } from '../../platform/types';

export type SpiBlockId =
  | 'cpu_apb'
  | 'spi_regs'
  | 'spi_clkgen'
  | 'spi_shift'
  | 'spi_slave_model';

export type SpiHdlModuleId =
  | 'spi_top'
  | 'spi_regs'
  | 'spi_clkgen'
  | 'spi_shift'
  | 'spi_slave_model';

export interface SpiBlockDef {
  id: SpiBlockId;
  title: string;
  subtitle: BiText;
  hdlModule: SpiHdlModuleId | null;
  summary: BiText;
  ports: PortDef[];
}

export const SPI_BLOCKS: Record<SpiBlockId, SpiBlockDef> = {
  cpu_apb: {
    id: 'cpu_apb',
    title: 'CPU / APB Master',
    subtitle: {
      vi: 'Arm Cortex / Bus Master + NVIC',
      en: 'Arm Cortex / Bus Master + NVIC',
    },
    hdlModule: 'spi_top',
    summary: {
      vi: 'Thực thi code C (`SPI1->CR2`, `SPI1->CR1`, `SPI1->DR`) qua bus APB và xử lý ngắt `irq_o` (RXNE / OVR / MODF).',
      en: 'Executes C code (`SPI1->CR2`, `SPI1->CR1`, `SPI1->DR`) over APB and handles `irq_o` (RXNE / OVR / MODF).',
    },
    ports: [
      {
        name: 'paddr_i',
        direction: 'output',
        width: 8,
        widthLabel: '[7:0]',
        group: 'apb',
        description: {
          vi: 'Địa chỉ offset thanh ghi (0x00=CR1, 0x04=CR2, 0x08=SR, 0x0C=DR).',
          en: 'Register offset address (0x00=CR1, 0x04=CR2, 0x08=SR, 0x0C=DR).',
        },
      },
      {
        name: 'pwdata_i',
        direction: 'output',
        width: 32,
        widthLabel: '[31:0]',
        group: 'apb',
        description: {
          vi: 'Dữ liệu ghi từ CPU xuống thanh ghi SPI.',
          en: 'Write data driven from CPU into SPI registers.',
        },
      },
      {
        name: 'prdata_o',
        direction: 'input',
        width: 32,
        widthLabel: '[31:0]',
        group: 'apb',
        description: {
          vi: 'Dữ liệu đọc trả về CPU (vd: SR hoặc RX_BUF).',
          en: 'Read data returned to CPU (e.g., SR flags or RX_BUF).',
        },
      },
      {
        name: 'psel_i / penable_i / pwrite_i',
        direction: 'output',
        width: 3,
        widthLabel: '3×[0]',
        group: 'apb',
        description: {
          vi: 'Tín hiệu chọn slave, pha Access và chiều đọc/ghi chuẩn APB.',
          en: 'APB select, Access phase, and read/write direction strobes.',
        },
      },
      {
        name: 'irq_o',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'irq',
        description: {
          vi: 'Ngắt tổng hợp: `(RXNEIE & RXNE) | (ERRIE & (OVR | MODF)) | (TXEIE & TXE)`.',
          en: 'Combined interrupt: `(RXNEIE & RXNE) | (ERRIE & (OVR | MODF)) | (TXEIE & TXE)`.',
        },
      },
    ],
  },

  spi_regs: {
    id: 'spi_regs',
    title: 'spi_regs',
    subtitle: {
      vi: 'Register Bank & Dual TX_BUF / RX_BUF',
      en: 'Register Bank & Dual TX_BUF / RX_BUF',
    },
    hdlModule: 'spi_regs',
    summary: {
      vi: 'Quản lý `CR1`, `CR2`, `SR` và tách đôi `DR` thành hai thanh ghi vật lý `TX_BUF` (ghi) / `RX_BUF` (đọc). Phát hiện lỗi `OVR` và `MODF`.',
      en: 'Manages `CR1`, `CR2`, `SR` and splits `DR` into physical `TX_BUF` (write) / `RX_BUF` (read). Detects `OVR` and `MODF` faults.',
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
        name: 'paddr_i / pwdata_i / prdata_o',
        direction: 'input',
        width: 72,
        widthLabel: 'APB',
        group: 'apb',
        description: {
          vi: 'Giao tiếp bus APB truy cập thanh ghi 0x00..0x0C.',
          en: 'APB register interface covering 0x00..0x0C.',
        },
      },
      {
        name: 'tx_data_o / tx_load_o',
        direction: 'output',
        width: 17,
        widthLabel: '[15:0]+1',
        group: 'internal',
        description: {
          vi: 'Xuất dữ liệu từ TX_BUF và xung `tx_load` sang thanh ghi dịch `spi_shift`.',
          en: 'Outputs TX_BUF word and pulses `tx_load` to `spi_shift`.',
        },
      },
      {
        name: 'rx_data_i / rx_valid_i',
        direction: 'input',
        width: 17,
        widthLabel: '[15:0]+1',
        group: 'internal',
        description: {
          vi: 'Chốt khung dữ liệu thu xong từ `spi_shift` vào `RX_BUF` (bật `OVR` nếu `RXNE=1`).',
          en: 'Latches completed frame into `RX_BUF` (sets `OVR` if `RXNE` is already 1).',
        },
      },
      {
        name: 'modf_i / bsy_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'internal',
        description: {
          vi: '`modf_i` xóa `MSTR`/`SPE` và bật `SR.MODF`; `bsy_i` phản ánh trạng thái bận truyền.',
          en: '`modf_i` clears `MSTR`/`SPE` and sets `SR.MODF`; `bsy_i` drives `SR.BSY`.',
        },
      },
      {
        name: 'irq_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'irq',
        description: {
          vi: 'Yêu cầu ngắt gửi về CPU/NVIC.',
          en: 'Interrupt request output to CPU/NVIC.',
        },
      },
    ],
  },

  spi_clkgen: {
    id: 'spi_clkgen',
    title: 'spi_clkgen',
    subtitle: {
      vi: 'Prescaler (/2../256) & CPOL/CPHA Edge Gen',
      en: 'Prescaler (/2../256) & CPOL/CPHA Edge Gen',
    },
    hdlModule: 'spi_clkgen',
    summary: {
      vi: 'Chia xung `pclk_i` theo `CR1.BR[2:0]`, xuất `sck_o` đúng mức rảnh `CPOL`, đồng thời sinh xung `sample_en_o` và `shift_en_o` theo `CPHA`.',
      en: 'Divides `pclk_i` via `CR1.BR[2:0]`, drives `sck_o` with proper `CPOL` idle polarity, and emits `sample_en_o`/`shift_en_o` per `CPHA`.',
    },
    ports: [
      {
        name: 'br_i',
        direction: 'input',
        width: 3,
        widthLabel: '[2:0]',
        group: 'internal',
        description: {
          vi: 'Hệ số chia prescaler (000=/2 .. 111=/256).',
          en: 'Prescaler code (000=/2 .. 111=/256).',
        },
      },
      {
        name: 'cpol_i / cpha_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'internal',
        description: {
          vi: 'Chọn 1 trong 4 SPI Mode (0..3).',
          en: 'Selects one of the four SPI Modes (0..3).',
        },
      },
      {
        name: 'sck_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'serial',
        description: {
          vi: 'Xung đồng hồ nối tiếp SPI cấp cho Slave (mức rảnh = CPOL).',
          en: 'SPI serial clock driven to Slave (idles at CPOL).',
        },
      },
      {
        name: 'sample_en_o / shift_en_o',
        direction: 'output',
        width: 2,
        widthLabel: '2×[0]',
        group: 'internal',
        description: {
          vi: 'Xung cho phép lấy mẫu `miso_i` và dịch `mosi_o` tương ứng với `CPHA`.',
          en: 'Enable strobes for sampling `miso_i` and shifting `mosi_o` per `CPHA`.',
        },
      },
    ],
  },

  spi_shift: {
    id: 'spi_shift',
    title: 'spi_shift',
    subtitle: {
      vi: 'Full-Duplex Shift Register (8/16-bit, MSB/LSB)',
      en: 'Full-Duplex Shift Register (8/16-bit, MSB/LSB)',
    },
    hdlModule: 'spi_shift',
    summary: {
      vi: 'Thực hiện truyền/nhận song công cùng lúc: dịch `tx_shift_q` ra `mosi_o` và thu `miso_i` vào `rx_shift_q` theo `LSBFIRST` và `DFF`, đồng thời điều khiển `nss_n_o`.',
      en: 'Performs simultaneous full-duplex shifting: drives `tx_shift_q` onto `mosi_o` and captures `miso_i` into `rx_shift_q` per `LSBFIRST`/`DFF`, managing `nss_n_o`.',
    },
    ports: [
      {
        name: 'tx_data_i / tx_load_i',
        direction: 'input',
        width: 17,
        widthLabel: '[15:0]+1',
        group: 'internal',
        description: {
          vi: 'Dữ liệu từ `TX_BUF` nạp vào thanh ghi dịch phát.',
          en: 'Parallel word loaded from `TX_BUF` into TX shift register.',
        },
      },
      {
        name: 'sample_en_i / shift_en_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'internal',
        description: {
          vi: 'Xung điều phối cạnh lấy mẫu/dịch từ `spi_clkgen`.',
          en: 'Sample/shift edge strobes from `spi_clkgen`.',
        },
      },
      {
        name: 'mosi_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'serial',
        description: {
          vi: 'Master Out Slave In — đường dữ liệu phát từ Master sang Slave.',
          en: 'Master Out Slave In — serial transmit data line to Slave.',
        },
      },
      {
        name: 'miso_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'serial',
        description: {
          vi: 'Master In Slave Out — đường dữ liệu thu song công từ Slave.',
          en: 'Master In Slave Out — full-duplex serial receive line from Slave.',
        },
      },
      {
        name: 'nss_n_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'serial',
        description: {
          vi: 'Slave Select tích cực thấp (kéo LOW trong suốt khung truyền).',
          en: 'Active-low Slave Select (asserted LOW throughout the frame).',
        },
      },
      {
        name: 'nss_n_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'serial',
        description: {
          vi: 'Ngõ vào giám sát NSS ngoài — kích `modf_o` nếu bị kéo LOW khi `MSTR=1 & SSOE=0`.',
          en: 'External NSS sense input — triggers `modf_o` if pulled LOW when `MSTR=1 & SSOE=0`.',
        },
      },
      {
        name: 'rx_data_o / rx_valid_o',
        direction: 'output',
        width: 17,
        widthLabel: '[15:0]+1',
        group: 'internal',
        description: {
          vi: 'Khung dữ liệu hoàn chỉnh trả về `RX_BUF` của `spi_regs`.',
          en: 'Completed parallel frame sent back to `RX_BUF` in `spi_regs`.',
        },
      },
    ],
  },

  spi_slave_model: {
    id: 'spi_slave_model',
    title: 'spi_slave_model',
    subtitle: {
      vi: 'External SPI Slave Transceiver',
      en: 'External SPI Slave Transceiver',
    },
    hdlModule: 'spi_slave_model',
    summary: {
      vi: 'Mô hình thiết bị ngoại vi SPI Slave (vd: Flash/Sensor): bám `sck_i` và `nss_n_i`, phát dữ liệu phản hồi lên `miso_o` đồng thời thu khung từ `mosi_i`.',
      en: 'Behavioral external SPI Slave (e.g., Flash/Sensor): tracks `sck_i` and `nss_n_i`, drives response bits onto `miso_o` while capturing `mosi_i`.',
    },
    ports: [
      {
        name: 'sck_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'serial',
        description: {
          vi: 'Clock nối tiếp do Master cấp.',
          en: 'Serial clock driven by the Master.',
        },
      },
      {
        name: 'nss_n_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'serial',
        description: {
          vi: 'Chân chọn chip tích cực thấp từ Master.',
          en: 'Active-low chip-select from the Master.',
        },
      },
      {
        name: 'mosi_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'serial',
        description: {
          vi: 'Dữ liệu nối tiếp nhận từ Master.',
          en: 'Serial data received from Master.',
        },
      },
      {
        name: 'miso_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'serial',
        description: {
          vi: 'Dữ liệu nối tiếp trả về Master cùng lúc trong cùng khung clock.',
          en: 'Serial response shifted back to Master in the same clock frame.',
        },
      },
    ],
  },
};
