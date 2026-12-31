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
    status: 'ready',
    summary: {
      vi: 'Mô phỏng đầy đủ từ C struct (CR1/CR2/SR/DR), APB bus, 4 chế độ CPOL/CPHA, chia clock BR (/2..256), khung 8/16-bit MSB/LSB, dịch song công MOSI/MISO, NSS và lỗi OVR/MODF.',
      en: 'Full-stack simulation from C register struct (CR1/CR2/SR/DR) and APB bus to CPOL/CPHA modes 0–3, BR prescaler (/2..256), 8/16-bit MSB/LSB full-duplex MOSI/MISO shifting, NSS, and OVR/MODF faults.',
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
    status: 'ready',
    summary: {
      vi: 'Mô phỏng đầy đủ thanh ghi CR1/CR2/OAR1/DR/SR1/SR2/CCR, bus open-drain SDA/SCL có pull-up, START/STOP, địa chỉ 7-bit + R/W, Sm/Fm (100k/400k), ACK/NACK (AF), mất trọng tài (ARLO) và clock stretching.',
      en: 'Full-stack simulation of CR1/CR2/OAR1/DR/SR1/SR2/CCR registers, open-drain SDA/SCL with pull-ups, START/STOP, 7-bit address + R/W, Sm/Fm (100k/400k), ACK/NACK (AF), arbitration lost (ARLO), and clock stretching.',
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
    status: 'ready',
    summary: {
      vi: 'Mô phỏng thanh ghi CR1/DIER/SR/CCMR1/CCER/CNT/PSC/ARR/CCR1, chia tần PSC (ck_cnt), đếm Up/Down/Center (CMS=11), PWM Mode 1/2, Input Capture và lỗi Overcapture (CC1OF).',
      en: 'Full-stack simulation of CR1/DIER/SR/CCMR1/CCER/CNT/PSC/ARR/CCR1 registers, PSC divider (ck_cnt), Up/Down/Center (CMS=11) counting, PWM Mode 1/2, Input Capture, and Overcapture (CC1OF) fault.',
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
    status: 'ready',
    summary: {
      vi: 'Mô phỏng thanh ghi ISR/IFCR/CCR1/CNDTR1/CPAR1/CMAR1 trên bus AHB, truyền M2P/P2M/M2M tự động (CPU IDLE) qua FIFO 4 phần tử, tăng con trỏ 8/16/32-bit, cờ HTIF1/TCIF1, Circular reload và lỗi AHB (TEIF1).',
      en: 'Full-stack AHB simulation of ISR/IFCR/CCR1/CNDTR1/CPAR1/CMAR1 registers with CPU-offloaded M2P/P2M/M2M transfers, 4-entry FIFO buffering, 8/16/32-bit MINC/PINC increments, HTIF1/TCIF1 flags, Circular reload, and AHB error abort (TEIF1).',
    },
  },
];
