import type { BiText } from '../../platform/i18n';
import type { PortDef } from '../../platform/types';

export type I2cBlockId =
  | 'cpu_apb'
  | 'i2c_regs'
  | 'i2c_scl_gen'
  | 'i2c_master_fsm'
  | 'i2c_slave_model';

export type I2cHdlModuleId =
  | 'i2c_top'
  | 'i2c_regs'
  | 'i2c_scl_gen'
  | 'i2c_master_fsm'
  | 'i2c_slave_model';

export interface I2cBlockDef {
  id: I2cBlockId;
  title: string;
  subtitle: BiText;
  hdlModule: I2cHdlModuleId | null;
  summary: BiText;
  ports: PortDef[];
}

export const I2C_BLOCKS: Record<I2cBlockId, I2cBlockDef> = {
  cpu_apb: {
    id: 'cpu_apb',
    title: 'CPU / APB Master',
    subtitle: {
      vi: 'Arm Cortex / Bus Master + NVIC',
      en: 'Arm Cortex / Bus Master + NVIC',
    },
    hdlModule: 'i2c_top',
    summary: {
      vi: 'Thực thi code C (`I2C1->CR2`, `CCR`, `CR1`, `DR`), đọc cặp `SR1`/`SR2` để xóa cờ `ADDR`, và xử lý ngắt sự kiện/lỗi `irq_o`.',
      en: 'Executes C driver (`I2C1->CR2`, `CCR`, `CR1`, `DR`), reads `SR1`/`SR2` to clear `ADDR`, and services `irq_o`.',
    },
    ports: [
      {
        name: 'paddr_i',
        direction: 'output',
        width: 8,
        widthLabel: '[7:0]',
        group: 'apb',
        description: {
          vi: 'Offset thanh ghi I2C (0x00=CR1, 0x04=CR2, 0x08=OAR1, 0x10=DR, 0x14=SR1, 0x18=SR2, 0x1C=CCR).',
          en: 'I2C register offset (0x00=CR1, 0x04=CR2, 0x08=OAR1, 0x10=DR, 0x14=SR1, 0x18=SR2, 0x1C=CCR).',
        },
      },
      {
        name: 'pwdata_i',
        direction: 'output',
        width: 32,
        widthLabel: '[31:0]',
        group: 'apb',
        description: {
          vi: 'Dữ liệu ghi từ CPU xuống thanh ghi điều khiển hoặc DR.',
          en: 'Write data driven from CPU into control registers or DR.',
        },
      },
      {
        name: 'prdata_o',
        direction: 'input',
        width: 32,
        widthLabel: '[31:0]',
        group: 'apb',
        description: {
          vi: 'Dữ liệu đọc trả về CPU (SR1, SR2 hoặc byte nhận trong DR).',
          en: 'Read data returned to CPU (SR1, SR2, or received DR byte).',
        },
      },
      {
        name: 'psel_i / penable_i / pwrite_i',
        direction: 'output',
        width: 3,
        widthLabel: '3×[0]',
        group: 'apb',
        description: {
          vi: 'Điều khiển pha Setup/Access và hướng đọc/ghi trên bus APB.',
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
          vi: 'Ngắt tổng hợp (EV: SB/ADDR/BTF/RXNE, ERR: BERR/ARLO/AF) gửi lên NVIC.',
          en: 'Combined event/error interrupt request (SB/ADDR/BTF/RXNE/BERR/ARLO/AF) to NVIC.',
        },
      },
    ],
  },

  i2c_regs: {
    id: 'i2c_regs',
    title: 'i2c_regs',
    subtitle: {
      vi: 'STM32 Register Bank (CR1/CR2/OAR1/DR/SR1/SR2/CCR)',
      en: 'STM32 Register Bank (CR1/CR2/OAR1/DR/SR1/SR2/CCR)',
    },
    hdlModule: 'i2c_regs',
    summary: {
      vi: 'Giải mã địa chỉ APB, giữ cấu hình (`CR1`, `CR2`, `OAR1`, `CCR`), đệm `DR`, cập nhật cờ `SR1`/`SR2` theo sự kiện từ FSM và tạo tín hiệu `irq_o`.',
      en: 'Decodes APB accesses, stores config (`CR1`, `CR2`, `OAR1`, `CCR`), buffers `DR`, updates `SR1`/`SR2` flags from FSM, and drives `irq_o`.',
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
          vi: 'Kênh ghi/đọc thanh ghi từ CPU.',
          en: 'Register access bus from CPU.',
        },
      },
      {
        name: 'prdata_o',
        direction: 'output',
        width: 32,
        widthLabel: '[31:0]',
        group: 'apb',
        description: {
          vi: 'Xuất giá trị thanh ghi được chọn (`CR1`, `CR2`, `OAR1`, `DR`, `SR1`, `SR2`, `CCR`).',
          en: 'Drives selected register value (`CR1`, `CR2`, `OAR1`, `DR`, `SR1`, `SR2`, `CCR`).',
        },
      },
      {
        name: 'ccr_o / fs_o / pe_o',
        direction: 'output',
        width: 14,
        widthLabel: '[11:0]+2',
        group: 'internal',
        description: {
          vi: 'Hệ số chia `CCR[11:0]`, chọn Sm/Fm (`F_S`) và enable `PE` cấp cho `i2c_scl_gen`.',
          en: 'Divider `CCR[11:0]`, Sm/Fm select (`F_S`), and `PE` enable routed to `i2c_scl_gen`.',
        },
      },
      {
        name: 'start_req_o / stop_req_o / ack_en_o',
        direction: 'output',
        width: 3,
        widthLabel: '3×[0]',
        group: 'internal',
        description: {
          vi: 'Lệnh phát START, STOP và cấu hình ACK/NACK từ `CR1` gửi sang `i2c_master_fsm`.',
          en: 'START/STOP triggers and ACK/NACK control from `CR1` sent to `i2c_master_fsm`.',
        },
      },
      {
        name: 'dr_tx_o / dr_wr_pulse_o',
        direction: 'output',
        width: 9,
        widthLabel: '[7:0]+1',
        group: 'internal',
        description: {
          vi: 'Byte địa chỉ+R/W hoặc byte data khi CPU ghi `DR`.',
          en: 'Address+R/W or data byte emitted when CPU writes `DR`.',
        },
      },
      {
        name: 'evt_sb_i / evt_addr_i / evt_btf_i',
        direction: 'input',
        width: 3,
        widthLabel: '3×[0]',
        group: 'internal',
        description: {
          vi: 'Xung báo sự kiện từ FSM để dựng cờ `SR1.SB`, `SR1.ADDR`, `SR1.BTF`.',
          en: 'Event strobes from FSM setting `SR1.SB`, `SR1.ADDR`, and `SR1.BTF`.',
        },
      },
      {
        name: 'err_af_i / err_arlo_i / err_berr_i',
        direction: 'input',
        width: 3,
        widthLabel: '3×[0]',
        group: 'internal',
        description: {
          vi: 'Xung báo lỗi NACK (`AF`), mất phân xử (`ARLO`) hoặc lỗi bus (`BERR`).',
          en: 'Error strobes for NACK (`AF`), Arbitration Lost (`ARLO`), and Bus Error (`BERR`).',
        },
      },
      {
        name: 'irq_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'irq',
        description: {
          vi: 'Ngắt I2C gửi lên NVIC theo cờ cho phép trong `CR2`.',
          en: 'Combined I2C interrupt gated by `CR2` enable bits.',
        },
      },
    ],
  },

  i2c_scl_gen: {
    id: 'i2c_scl_gen',
    title: 'i2c_scl_gen',
    subtitle: {
      vi: 'Sm/Fm CCR Divider + Stretch Detector',
      en: 'Sm/Fm CCR Divider + Stretch Detector',
    },
    hdlModule: 'i2c_scl_gen',
    summary: {
      vi: 'Chia xung `pclk_i` theo `CCR` và chế độ `F_S` (100 kHz Sm / 400 kHz Fm). Tự động đóng băng bộ đếm khi Slave kéo `scl_bus_i` xuống LOW (clock stretching).',
      en: 'Divides `pclk_i` using `CCR` and `F_S` (100 kHz Sm / 400 kHz Fm). Freezes counter automatically when Slave holds `scl_bus_i` LOW (clock stretching).',
    },
    ports: [
      {
        name: 'pclk_i / presetn_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'clk',
        description: {
          vi: 'Clock hệ thống PCLK1 và reset.',
          en: 'System clock PCLK1 and reset.',
        },
      },
      {
        name: 'enable_i / fs_i / duty_i',
        direction: 'input',
        width: 3,
        widthLabel: '3×[0]',
        group: 'internal',
        description: {
          vi: 'Bật bộ chia từ `CR1.PE` và chọn Sm/Fm/Duty từ `CCR`.',
          en: 'Enable from `CR1.PE` and Sm/Fm/Duty select from `CCR`.',
        },
      },
      {
        name: 'ccr_i',
        direction: 'input',
        width: 12,
        widthLabel: '[11:0]',
        group: 'internal',
        description: {
          vi: 'Hệ số chia `CCR[11:0]` từ thanh ghi `CCR`.',
          en: 'Divider value `CCR[11:0]` from `CCR` register.',
        },
      },
      {
        name: 'scl_bus_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'serial',
        description: {
          vi: 'Đọc ngược chân SCL open-drain để phát hiện Slave đang kéo LOW (stretch).',
          en: 'Senses actual open-drain SCL wire to detect Slave clock stretching.',
        },
      },
      {
        name: 'scl_tick_o / stretch_det_o',
        direction: 'output',
        width: 2,
        widthLabel: '2×[0]',
        group: 'internal',
        description: {
          vi: 'Xung nhịp pha bit (4 tick/SCL) và cờ báo `STRETCH` gửi sang `i2c_master_fsm`.',
          en: 'Bit-phase tick strobe (4 ticks/SCL) and `STRETCH` flag routed to `i2c_master_fsm`.',
        },
      },
    ],
  },

  i2c_master_fsm: {
    id: 'i2c_master_fsm',
    title: 'i2c_master_fsm',
    subtitle: {
      vi: 'Open-Drain Master FSM + Shift Reg',
      en: 'Open-Drain Master FSM + Shift Reg',
    },
    hdlModule: 'i2c_master_fsm',
    summary: {
      vi: 'Điều khiển điều kiện `START`/`STOP`, dịch 7-bit địa chỉ + `R/W` và 8-bit dữ liệu MSB-first theo cơ chế open-drain (`oe=1` kéo 0, `oe=0` thả cho pull-up), đồng thời dò `NACK` và mất phân xử `ARLO`.',
      en: 'Drives `START`/`STOP`, shifts 7-bit address + `R/W` and 8-bit data MSB-first via open-drain (`oe=1` pulls LOW, `oe=0` releases to pull-up), and detects `NACK`/`ARLO`.',
    },
    ports: [
      {
        name: 'scl_tick_i / stretch_det_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'internal',
        description: {
          vi: 'Nhịp pha từ `i2c_scl_gen` và tín hiệu tạm dừng khi Slave kéo SCL.',
          en: 'Phase strobe from `i2c_scl_gen` and hold signal during clock stretching.',
        },
      },
      {
        name: 'tx_byte_i / start_req_i / stop_req_i',
        direction: 'input',
        width: 10,
        widthLabel: '[7:0]+2',
        group: 'internal',
        description: {
          vi: 'Dữ liệu phát từ `DR` và các yêu cầu START/STOP từ `i2c_regs`.',
          en: 'Transmit byte from `DR` and START/STOP commands from `i2c_regs`.',
        },
      },
      {
        name: 'scl_oe_o / sda_oe_o',
        direction: 'output',
        width: 2,
        widthLabel: '2×[0]',
        group: 'serial',
        description: {
          vi: 'Điều khiển kéo thấp open-drain: `1` = kéo xuống GND, `0` = thả High-Z (pull-up).',
          en: 'Open-drain pull-down enables: `1` drives LOW, `0` releases High-Z (pull-up).',
        },
      },
      {
        name: 'scl_bus_i / sda_bus_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'serial',
        description: {
          vi: 'Mức logic thực tế trên bus SCL/SDA để lấy mẫu RX, kiểm tra ACK và dò ARLO.',
          en: 'Actual SCL/SDA bus levels sampled for RX data, ACK check, and ARLO detect.',
        },
      },
      {
        name: 'rx_byte_o / evt_* / err_*',
        direction: 'output',
        width: 14,
        widthLabel: 'bus',
        group: 'internal',
        description: {
          vi: 'Byte nhận được và các xung sự kiện/lỗi cập nhật về `i2c_regs`.',
          en: 'Received byte and event/error strobes updating `i2c_regs`.',
        },
      },
    ],
  },

  i2c_slave_model: {
    id: 'i2c_slave_model',
    title: 'i2c_slave_model',
    subtitle: {
      vi: 'Open-Drain Target (0x50 / 0x68)',
      en: 'Open-Drain Target (0x50 / 0x68)',
    },
    hdlModule: 'i2c_slave_model',
    summary: {
      vi: 'Mô hình thiết bị Slave trên bus (vd: EEPROM `0x50`, MPU/RTC `0x68`): giải mã địa chỉ 7-bit, kéo ACK (hoặc thả NACK), hỗ trợ kéo thấp `SCL` (clock stretching) và phát dữ liệu khi Master Read.',
      en: 'Bus target model (e.g., `0x50` EEPROM, `0x68` MPU/RTC): matches 7-bit address, pulls ACK (or leaves NACK), optionally stretches `SCL` LOW, and drives bytes on Master Read.',
    },
    ports: [
      {
        name: 'scl_bus_i / sda_bus_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'serial',
        description: {
          vi: 'Quan sát cạnh SCL và dữ liệu SDA (bắt START/STOP và lấy mẫu MSB-first).',
          en: 'Monitors SCL edges and SDA level (detects START/STOP and samples MSB-first).',
        },
      },
      {
        name: 'slv_scl_oe_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'serial',
        description: {
          vi: 'Khi =1, Slave kéo giữ SCL xuống LOW (clock stretching).',
          en: 'When 1, Slave holds SCL LOW to perform clock stretching.',
        },
      },
      {
        name: 'slv_sda_oe_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'serial',
        description: {
          vi: 'Kéo SDA xuống 0 để phát ACK hoặc truyền bit `0` khi Master Read.',
          en: 'Pulls SDA LOW to drive ACK or transmit `0` bits during Master Read.',
        },
      },
      {
        name: 'own_addr_i / nack_en_i / stretch_en_i',
        direction: 'input',
        width: 9,
        widthLabel: '[6:0]+2',
        group: 'internal',
        description: {
          vi: 'Cấu hình địa chỉ 7-bit, tiêm lỗi NACK hoặc bật clock stretching.',
          en: 'Configures 7-bit address, NACK injection, or clock stretching.',
        },
      },
    ],
  },
};
