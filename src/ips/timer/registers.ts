import type { RegisterDef } from '../../platform/types';

export const TIM2_BASE = 0x40000000;
export const TIM2_BASE_HEX = '0x40000000UL';

// CR1 bitmasks
export const TIM_CR1_CEN = 1 << 0;
export const TIM_CR1_UDIS = 1 << 1;
export const TIM_CR1_URS = 1 << 2;
export const TIM_CR1_OPM = 1 << 3;
export const TIM_CR1_DIR = 1 << 4;
export const TIM_CR1_CMS_SHIFT = 5;
export const TIM_CR1_CMS_MASK = 0x3 << TIM_CR1_CMS_SHIFT;
export const TIM_CR1_CMS_EDGE = 0 << TIM_CR1_CMS_SHIFT;
export const TIM_CR1_CMS_CENTER3 = 3 << TIM_CR1_CMS_SHIFT;
export const TIM_CR1_ARPE = 1 << 7;

// DIER bitmasks
export const TIM_DIER_UIE = 1 << 0;
export const TIM_DIER_CC1IE = 1 << 1;

// SR bitmasks
export const TIM_SR_UIF = 1 << 0;
export const TIM_SR_CC1IF = 1 << 1;
export const TIM_SR_CC1OF = 1 << 9;

// CCMR1 bitmasks
export const TIM_CCMR1_CC1S_SHIFT = 0;
export const TIM_CCMR1_CC1S_OUT = 0 << TIM_CCMR1_CC1S_SHIFT;
export const TIM_CCMR1_CC1S_IC_TI1 = 1 << TIM_CCMR1_CC1S_SHIFT;
export const TIM_CCMR1_OC1PE = 1 << 3;
export const TIM_CCMR1_OC1M_SHIFT = 4;
export const TIM_CCMR1_OC1M_PWM1 = 6 << TIM_CCMR1_OC1M_SHIFT; // 3'b110
export const TIM_CCMR1_OC1M_PWM2 = 7 << TIM_CCMR1_OC1M_SHIFT; // 3'b111

// CCER bitmasks
export const TIM_CCER_CC1E = 1 << 0;
export const TIM_CCER_CC1P = 1 << 1;

export type TimerRegisterId =
  | 'CR1'
  | 'DIER'
  | 'SR'
  | 'CCMR1'
  | 'CCER'
  | 'CNT'
  | 'PSC'
  | 'ARR'
  | 'CCR1';

export const TIMER_REGISTERS: RegisterDef[] = [
  {
    id: 'CR1',
    name: 'CR1',
    cFieldName: 'CR1',
    cType: 'volatile uint32_t',
    offsetHex: '0x00',
    offsetBytes: 0x00,
    resetValue: 0x00000000,
    activeBitsWidth: 8,
    summary: {
      vi: 'Thanh ghi điều khiển 1: bật bộ đếm (CEN), chọn hướng (DIR), kiểu căn tâm (CMS) và ARPE.',
      en: 'Control Register 1: enables counter (CEN), selects direction (DIR), center mode (CMS), and ARPE.',
    },
    fields: [
      {
        name: 'ARPE',
        lsb: 7,
        msb: 7,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Auto-reload preload enable — đệm ARR vào shadow register, cập nhật khi có UEV.',
          en: 'Auto-reload preload enable — buffers ARR in shadow register until next UEV.',
        },
      },
      {
        name: 'CMS',
        lsb: 5,
        msb: 6,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Center-aligned mode — 00: edge-aligned (Up/Down), 11: center-aligned (UEV ở cả đỉnh & đáy).',
          en: 'Center-aligned mode — 00: edge-aligned (Up/Down), 11: center-aligned (UEV at peak & trough).',
        },
      },
      {
        name: 'DIR',
        lsb: 4,
        msb: 4,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Direction — 0: đếm lên (Up), 1: đếm xuống (Down) khi CMS=00.',
          en: 'Direction — 0: upcounter, 1: downcounter when CMS=00.',
        },
      },
      {
        name: 'OPM',
        lsb: 3,
        msb: 3,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'One-pulse mode — dừng bộ đếm ngay sau lần update event đầu tiên.',
          en: 'One-pulse mode — stops the counter on the next update event.',
        },
      },
      {
        name: 'URS',
        lsb: 2,
        msb: 2,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Update request source — chỉ tràn/dưới tràn CNT mới sinh UIF/ngắt.',
          en: 'Update request source — only counter overflow/underflow raises UIF/IRQ.',
        },
      },
      {
        name: 'UDIS',
        lsb: 1,
        msb: 1,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Update disable — =1 tạm khóa sinh sự kiện cập nhật (UEV).',
          en: 'Update disable — 1 suppresses update event (UEV) generation.',
        },
      },
      {
        name: 'CEN',
        lsb: 0,
        msb: 0,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Counter enable — =1 bắt đầu chạy prescaler và bộ đếm CNT.',
          en: 'Counter enable — 1 starts the prescaler and CNT counter.',
        },
      },
    ],
  },
  {
    id: 'DIER',
    name: 'DIER',
    cFieldName: 'DIER',
    cType: 'volatile uint32_t',
    offsetHex: '0x0C',
    offsetBytes: 0x0c,
    resetValue: 0x00000000,
    activeBitsWidth: 8,
    summary: {
      vi: 'Thanh ghi cho phép ngắt (Interrupt Enable): bật ngắt Update (UIE) và Capture/Compare 1 (CC1IE).',
      en: 'DMA/Interrupt Enable Register: enables Update (UIE) and Capture/Compare 1 (CC1IE) interrupts.',
    },
    fields: [
      {
        name: 'CC1IE',
        lsb: 1,
        msb: 1,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Capture/Compare 1 interrupt enable — phát irq_o khi SR.CC1IF = 1.',
          en: 'Capture/Compare 1 interrupt enable — asserts irq_o when SR.CC1IF = 1.',
        },
      },
      {
        name: 'UIE',
        lsb: 0,
        msb: 0,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Update interrupt enable — phát irq_o khi SR.UIF = 1.',
          en: 'Update interrupt enable — asserts irq_o when SR.UIF = 1.',
        },
      },
    ],
  },
  {
    id: 'SR',
    name: 'SR',
    cFieldName: 'SR',
    cType: 'volatile uint32_t',
    offsetHex: '0x10',
    offsetBytes: 0x10,
    resetValue: 0x00000000,
    activeBitsWidth: 16,
    summary: {
      vi: 'Thanh ghi trạng thái (Status Register): báo cờ Update (UIF), Capture/Compare 1 (CC1IF) và tràn bắt mẫu (CC1OF).',
      en: 'Status Register: holds Update (UIF), Capture/Compare 1 (CC1IF), and Overcapture (CC1OF) flags.',
    },
    fields: [
      {
        name: 'CC1OF',
        lsb: 9,
        msb: 9,
        access: 'RC_W0',
        reset: 0,
        isError: true,
        summary: {
          vi: 'Capture/Compare 1 overcapture flag — =1 khi cạnh IC mới đến lúc CC1IF vẫn đang =1 (chưa đọc CCR1).',
          en: 'Capture/Compare 1 overcapture flag — set when a new IC edge arrives while CC1IF is still 1.',
        },
      },
      {
        name: 'CC1IF',
        lsb: 1,
        msb: 1,
        access: 'RC_W0',
        reset: 0,
        summary: {
          vi: 'Capture/Compare 1 flag — IC: =1 khi chốt CNT vào CCR1 (tự xóa khi đọc CCR1). OC: =1 khi CNT khớp CCR1.',
          en: 'Capture/Compare 1 flag — IC: set when CNT latches into CCR1 (cleared on read). OC: set on compare match.',
        },
      },
      {
        name: 'UIF',
        lsb: 0,
        msb: 0,
        access: 'RC_W0',
        reset: 0,
        summary: {
          vi: 'Update interrupt flag — =1 khi xảy ra Update Event (tràn ARR, về 0 hoặc đỉnh/đáy center). Xóa bằng ghi 0.',
          en: 'Update interrupt flag — set on Update Event (overflow, underflow, or center peak/trough). Write 0 to clear.',
        },
      },
    ],
  },
  {
    id: 'CCMR1',
    name: 'CCMR1',
    cFieldName: 'CCMR1',
    cType: 'volatile uint32_t',
    offsetHex: '0x18',
    offsetBytes: 0x18,
    resetValue: 0x00000000,
    activeBitsWidth: 8,
    summary: {
      vi: 'Capture/Compare Mode 1: chọn hướng kênh CH1 (Output/Input) và chế độ PWM1 (110) / PWM2 (111).',
      en: 'Capture/Compare Mode 1: configures CH1 direction (Output/Input) and PWM1 (110) / PWM2 (111) mode.',
    },
    fields: [
      {
        name: 'OC1M',
        lsb: 4,
        msb: 6,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Output Compare 1 mode — 110: PWM1 (HIGH khi CNT < CCR1), 111: PWM2 (LOW khi CNT < CCR1).',
          en: 'Output Compare 1 mode — 110: PWM1 (active while CNT < CCR1), 111: PWM2 (inactive while CNT < CCR1).',
        },
      },
      {
        name: 'OC1PE',
        lsb: 3,
        msb: 3,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Output Compare 1 preload enable — dùng shadow register cho CCR1.',
          en: 'Output Compare 1 preload enable — buffers CCR1 in shadow register.',
        },
      },
      {
        name: 'CC1S',
        lsb: 0,
        msb: 1,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Channel 1 selection — 00: Output (PWM), 01: Input mapped on TI1 (ch1_ic_i).',
          en: 'Channel 1 selection — 00: Output (PWM), 01: Input mapped on TI1 (ch1_ic_i).',
        },
      },
    ],
  },
  {
    id: 'CCER',
    name: 'CCER',
    cFieldName: 'CCER',
    cType: 'volatile uint32_t',
    offsetHex: '0x20',
    offsetBytes: 0x20,
    resetValue: 0x00000000,
    activeBitsWidth: 8,
    summary: {
      vi: 'Capture/Compare Enable Register: bật ngõ ra/vào kênh CH1 và chọn cực tính (CC1P).',
      en: 'Capture/Compare Enable Register: enables channel CH1 output/capture and polarity (CC1P).',
    },
    fields: [
      {
        name: 'CC1P',
        lsb: 1,
        msb: 1,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Channel 1 polarity — 0: active high / bắt cạnh lên (rising edge), 1: active low / cạnh xuống.',
          en: 'Channel 1 polarity — 0: active high / rising edge capture, 1: active low / falling edge.',
        },
      },
      {
        name: 'CC1E',
        lsb: 0,
        msb: 0,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Channel 1 enable — =1 xuất ch1_pwm_o (OC) hoặc cho phép bắt xung ch1_ic_i (IC).',
          en: 'Channel 1 enable — 1 drives ch1_pwm_o (OC) or enables ch1_ic_i capture (IC).',
        },
      },
    ],
  },
  {
    id: 'CNT',
    name: 'CNT',
    cFieldName: 'CNT',
    cType: 'volatile uint32_t',
    offsetHex: '0x24',
    offsetBytes: 0x24,
    resetValue: 0x00000000,
    activeBitsWidth: 8,
    summary: {
      vi: 'Thanh ghi bộ đếm thời gian thực (Counter): tăng/giảm 1 đơn vị mỗi xung enable ck_cnt từ prescaler.',
      en: 'Live Counter value: increments/decrements by 1 on each ck_cnt enable pulse from the prescaler.',
    },
    fields: [
      {
        name: 'CNT',
        lsb: 0,
        msb: 7,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Giá trị đếm hiện tại trong dải [0 .. ARR]. (Trong demo mô phỏng giới hạn 8-bit để dễ quan sát).',
          en: 'Current count value in [0 .. ARR]. (Shown as 8-bit slice for clarity in simulation).',
        },
      },
    ],
  },
  {
    id: 'PSC',
    name: 'PSC',
    cFieldName: 'PSC',
    cType: 'volatile uint32_t',
    offsetHex: '0x28',
    offsetBytes: 0x28,
    resetValue: 0x00000000,
    activeBitsWidth: 8,
    summary: {
      vi: 'Thanh ghi chia tần (Prescaler): chia xung ck_psc cho (PSC + 1) để tạo xung enable ck_cnt.',
      en: 'Prescaler register: divides ck_psc by (PSC + 1) to generate ck_cnt enable pulses.',
    },
    fields: [
      {
        name: 'PSC',
        lsb: 0,
        msb: 7,
        access: 'RW',
        reset: 0,
        summary: {
          vi: 'Hệ số chia tần: ck_cnt = ck_psc / (PSC + 1). Ví dụ PSC=1 → chia 2.',
          en: 'Divider factor: ck_cnt = ck_psc / (PSC + 1). Example: PSC=1 → divide by 2.',
        },
      },
    ],
  },
  {
    id: 'ARR',
    name: 'ARR',
    cFieldName: 'ARR',
    cType: 'volatile uint32_t',
    offsetHex: '0x2C',
    offsetBytes: 0x2c,
    resetValue: 0x00000007,
    activeBitsWidth: 8,
    summary: {
      vi: 'Auto-Reload Register: giá trị đỉnh chu kỳ đếm. Chu kỳ = (PSC + 1) × (ARR + 1) nhịp ck_psc (Up/Down).',
      en: 'Auto-Reload Register: counter ceiling. Period = (PSC + 1) × (ARR + 1) ck_psc ticks (Up/Down).',
    },
    fields: [
      {
        name: 'ARR',
        lsb: 0,
        msb: 7,
        access: 'RW',
        reset: 7,
        summary: {
          vi: 'Giới hạn trên của bộ đếm CNT (4..12 trong demo). Khi chạm biên sẽ phát sinh UEV.',
          en: 'Upper limit of CNT (4..12 in this visualizer). Reaching the boundary fires UEV.',
        },
      },
    ],
  },
  {
    id: 'CCR1',
    name: 'CCR1',
    cFieldName: 'CCR1',
    cType: 'volatile uint32_t',
    offsetHex: '0x34',
    offsetBytes: 0x34,
    resetValue: 0x00000003,
    activeBitsWidth: 8,
    summary: {
      vi: 'Capture/Compare Register 1: PWM dùng làm ngưỡng so sánh duty cycle; Input Capture dùng để chốt CNT khi có cạnh lên.',
      en: 'Capture/Compare Register 1: PWM threshold for duty cycle; Input Capture latches CNT on input edge.',
    },
    fields: [
      {
        name: 'CCR1',
        lsb: 0,
        msb: 7,
        access: 'RW',
        reset: 3,
        summary: {
          vi: 'Trong PWM: so sánh trực tiếp với CNT. Trong IC: lưu giá trị CNT vừa bắt được (đọc để xóa CC1IF).',
          en: 'PWM: compared against CNT. IC: stores captured CNT value (reading clears CC1IF).',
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
