import type { IpModuleMeta } from '../platform/types';

export const IP_REGISTRY: IpModuleMeta[] = [
  {
    id: 'uart',
    shortName: 'UART',
    name: {
      vi: 'UART (STM32 / CMSIS)',
      en: 'UART (STM32 / CMSIS)',
    },
    category: {
      vi: 'Serial Peripheral',
      en: 'Serial Peripheral',
    },
    bus: 'APB',
    hdl: 'SystemVerilog',
    status: 'ready',
    summary: {
      vi: 'Mô phỏng đầy đủ từ C struct thanh ghi (SR/DR/BRR/CR1/CR2), APB bus, 16× fractional baud generator đến TX/RX shift register, 2-FF sync và lỗi FE/PE/ORE.',
      en: 'Full-stack simulation from C register struct (SR/DR/BRR/CR1/CR2) and APB bus to 16× fractional baud generator, TX/RX shift registers, 2-FF sync, and FE/PE/ORE faults.',
    },
  },
  {
    id: 'spi',
    shortName: 'SPI',
    name: {
      vi: 'SPI Master / Slave',
      en: 'SPI Master / Slave',
    },
    category: {
      vi: 'Serial Peripheral',
      en: 'Serial Peripheral',
    },
    bus: 'APB',
    hdl: 'SystemVerilog',
    status: 'planned',
    summary: {
      vi: 'Sẽ mô phỏng 4 chế độ CPOL/CPHA, dịch song công MOSI/MISO, điều khiển NSS và thanh ghi CR1/SR/DR.',
      en: 'Will visualize CPOL/CPHA modes 0–3, full-duplex MOSI/MISO shifting, NSS control, and CR1/SR/DR registers.',
    },
  },
  {
    id: 'i2c',
    shortName: 'I2C',
    name: {
      vi: 'I2C Controller',
      en: 'I2C Controller',
    },
    category: {
      vi: 'Serial Peripheral',
      en: 'Serial Peripheral',
    },
    bus: 'APB',
    hdl: 'SystemVerilog',
    status: 'planned',
    summary: {
      vi: 'Sẽ mô phỏng START/STOP, open-drain SDA/SCL, địa chỉ 7-bit, ACK/NACK và FSM truyền/nhận byte.',
      en: 'Will visualize START/STOP conditions, open-drain SDA/SCL, 7-bit addressing, ACK/NACK, and byte FSM.',
    },
  },
  {
    id: 'timer',
    shortName: 'Timer/PWM',
    name: {
      vi: 'Timer & PWM',
      en: 'Timer & PWM',
    },
    category: {
      vi: 'Timing Peripheral',
      en: 'Timing Peripheral',
    },
    bus: 'APB',
    hdl: 'SystemVerilog',
    status: 'planned',
    summary: {
      vi: 'Sẽ mô phỏng PSC/ARR/CNT/CCR1, sự kiện Update Interrupt, Input Capture và sinh xung PWM.',
      en: 'Will visualize PSC/ARR/CNT/CCR1 registers, Update events, Input Capture, and PWM output compare.',
    },
  },
  {
    id: 'dma',
    shortName: 'DMA',
    name: {
      vi: 'DMA Controller',
      en: 'DMA Controller',
    },
    category: {
      vi: 'Bus Master',
      en: 'Bus Master',
    },
    bus: 'AHB',
    hdl: 'SystemVerilog',
    status: 'planned',
    summary: {
      vi: 'Sẽ mô phỏng truyền dữ liệu Memory ↔ Peripheral tự động không tốn CPU kèm FIFO và cờ HT/TC.',
      en: 'Will visualize CPU-offloaded Memory ↔ Peripheral transfers with FIFO buffering and HT/TC flags.',
    },
  },
];
