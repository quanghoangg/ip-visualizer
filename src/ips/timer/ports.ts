import type { BiText } from '../../platform/i18n';
import type { PortDef } from '../../platform/types';

export type TimerBlockId =
  | 'cpu_apb'
  | 'tim_regs'
  | 'tim_prescaler'
  | 'tim_counter'
  | 'tim_cc1';

export type TimerHdlModuleId =
  | 'tim_top'
  | 'tim_regs'
  | 'tim_prescaler'
  | 'tim_counter'
  | 'tim_cc1';

export interface TimerBlockDef {
  id: TimerBlockId;
  title: string;
  subtitle: BiText;
  hdlModule: TimerHdlModuleId | null;
  summary: BiText;
  ports: PortDef[];
}

export const TIMER_BLOCKS: Record<TimerBlockId, TimerBlockDef> = {
  cpu_apb: {
    id: 'cpu_apb',
    title: 'CPU / APB Master',
    subtitle: {
      vi: 'Arm Cortex / Bus Master + NVIC',
      en: 'Arm Cortex / Bus Master + NVIC',
    },
    hdlModule: 'tim_top',
    summary: {
      vi: 'Cấu hình `TIM2->PSC`, `ARR`, `CCR1`, `CCMR1`, `CCER`, `DIER`, `CR1` qua bus APB, đọc `CCR1` khi có ngắt Input Capture hoặc xóa `SR.UIF`.',
      en: 'Configures `TIM2->PSC`, `ARR`, `CCR1`, `CCMR1`, `CCER`, `DIER`, `CR1` over APB, reads `CCR1` on Input Capture IRQ, or clears `SR.UIF`.',
    },
    ports: [
      {
        name: 'paddr_i',
        direction: 'output',
        width: 8,
        widthLabel: '[7:0]',
        group: 'apb',
        description: {
          vi: 'Địa chỉ offset thanh ghi (0x00=CR1, 0x0C=DIER, 0x10=SR, 0x18=CCMR1, 0x20=CCER, 0x24=CNT, 0x28=PSC, 0x2C=ARR, 0x34=CCR1).',
          en: 'Register offset address (0x00=CR1 .. 0x34=CCR1).',
        },
      },
      {
        name: 'pwdata_i / prdata_o',
        direction: 'output',
        width: 32,
        widthLabel: '[31:0]',
        group: 'apb',
        description: {
          vi: 'Dữ liệu ghi/đọc thanh ghi timer chuẩn 32-bit.',
          en: '32-bit APB write and read data buses.',
        },
      },
      {
        name: 'psel_i / penable_i / pwrite_i',
        direction: 'output',
        width: 3,
        widthLabel: '3×[0]',
        group: 'apb',
        description: {
          vi: 'Tín hiệu điều khiển Setup/Access và hướng đọc/ghi APB.',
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
          vi: 'Yêu cầu ngắt gửi lên NVIC khi `(UIE & UIF) | (CC1IE & CC1IF)` = 1.',
          en: 'Interrupt line to NVIC when `(UIE & UIF) | (CC1IE & CC1IF)` is asserted.',
        },
      },
    ],
  },

  tim_regs: {
    id: 'tim_regs',
    title: 'tim_regs',
    subtitle: {
      vi: 'Register Bank & IRQ Controller',
      en: 'Register Bank & IRQ Controller',
    },
    hdlModule: 'tim_regs',
    summary: {
      vi: 'Giải mã truy cập APB cho `CR1`, `DIER`, `SR`, `CCMR1`, `CCER`, `CNT`, `PSC`, `ARR`, `CCR1`; cập nhật `SR.UIF`, `SR.CC1IF`, `SR.CC1OF` và phát `irq_o`.',
      en: 'Decodes APB accesses for `CR1`..`CCR1`; latches `SR.UIF`, `SR.CC1IF`, `SR.CC1OF` from hardware events and drives `irq_o`.',
    },
    ports: [
      {
        name: 'pclk_i / presetn_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'clk',
        description: {
          vi: 'Clock ngoại vi `pclk_i` (đóng vai trò `ck_psc`) và reset tích cực thấp.',
          en: 'Peripheral clock `pclk_i` (feeding `ck_psc`) and active-low reset.',
        },
      },
      {
        name: 'psc_o / arr_o',
        direction: 'output',
        width: 16,
        widthLabel: '2×[7:0]',
        group: 'timer',
        description: {
          vi: 'Giá trị chia tần `PSC` và ngưỡng tràn `ARR` cấp cho prescaler & counter.',
          en: 'Prescaler divisor `PSC` and auto-reload limit `ARR`.',
        },
      },
      {
        name: 'ccr1_o',
        direction: 'output',
        width: 8,
        widthLabel: '[7:0]',
        group: 'timer',
        description: {
          vi: 'Ngưỡng so sánh `CCR1` đưa sang `tim_cc1` trong chế độ PWM.',
          en: 'Compare threshold `CCR1` routed to `tim_cc1` in PWM mode.',
        },
      },
      {
        name: 'uev_i / cc1_event_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'timer',
        description: {
          vi: 'Xung sự kiện Update từ `tim_counter` và Capture/Compare từ `tim_cc1`.',
          en: 'Update pulse from `tim_counter` and Capture/Compare pulse from `tim_cc1`.',
        },
      },
      {
        name: 'ic_cap_data_i',
        direction: 'input',
        width: 8,
        widthLabel: '[7:0]',
        group: 'timer',
        description: {
          vi: 'Giá trị `CNT` vừa bắt được từ `tim_cc1` để chốt vào `CCR1` (hoặc đặt `CC1OF`).',
          en: 'Captured `CNT` value from `tim_cc1` latched into `CCR1` (setting `CC1OF` if unread).',
        },
      },
      {
        name: 'irq_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'irq',
        description: {
          vi: 'Ngõ ra ngắt kết hợp `(UIE & UIF) | (CC1IE & CC1IF)`.',
          en: 'Combined interrupt output `(UIE & UIF) | (CC1IE & CC1IF)`.',
        },
      },
    ],
  },

  tim_prescaler: {
    id: 'tim_prescaler',
    title: 'tim_prescaler',
    subtitle: {
      vi: 'Clock Divider ÷(PSC + 1)',
      en: 'Clock Divider ÷(PSC + 1)',
    },
    hdlModule: 'tim_prescaler',
    summary: {
      vi: 'Chia xung `ck_psc` theo hệ số `(PSC + 1)` bằng bộ đếm `psc_cnt_q`. Mỗi khi `psc_cnt_q == PSC`, phát xung enable 1 chu kỳ `ck_cnt_o`.',
      en: 'Divides `ck_psc` by `(PSC + 1)` using `psc_cnt_q`. Emits a single-cycle `ck_cnt_o` enable strobe whenever `psc_cnt_q == PSC`.',
    },
    ports: [
      {
        name: 'ck_psc_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'clk',
        description: {
          vi: 'Clock nguồn đầu vào của timer (đồng pha `pclk_i`).',
          en: 'Input timer clock (synchronous to `pclk_i`).',
        },
      },
      {
        name: 'cen_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Tín hiệu cho phép `CR1.CEN`; khi =0 bộ chia giữ ở 0.',
          en: 'Counter enable `CR1.CEN`; holds divider at 0 when LOW.',
        },
      },
      {
        name: 'psc_i',
        direction: 'input',
        width: 8,
        widthLabel: '[7:0]',
        group: 'timer',
        description: {
          vi: 'Hệ số chia `0..3` tương ứng chia `1..4`.',
          en: 'Prescaler value `0..3` dividing by `1..4`.',
        },
      },
      {
        name: 'ck_cnt_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'clk',
        description: {
          vi: 'Xung enable 1 chu kỳ cấp nhịp cho `tim_counter` tiến 1 bước.',
          en: 'Single-cycle enable strobe advancing `tim_counter` by one step.',
        },
      },
    ],
  },

  tim_counter: {
    id: 'tim_counter',
    title: 'tim_counter',
    subtitle: {
      vi: 'Up / Down / Center-Aligned CNT',
      en: 'Up / Down / Center-Aligned CNT',
    },
    hdlModule: 'tim_counter',
    summary: {
      vi: 'Duy trì thanh ghi `cnt_q` trong dải `[0 .. ARR]`. Hỗ trợ đếm lên (Up), đếm xuống (Down), và đếm tam giác căn tâm (Center CMS=11), sinh xung `uev_o` tại biên.',
      en: 'Maintains `cnt_q` within `[0 .. ARR]`. Supports Up, Down, and symmetric Center-aligned (CMS=11) counting, pulsing `uev_o` at boundaries.',
    },
    ports: [
      {
        name: 'ck_cnt_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'clk',
        description: {
          vi: 'Xung enable từ `tim_prescaler` điều khiển tốc độ thay đổi `CNT`.',
          en: 'Enable strobe from `tim_prescaler` pacing `CNT` updates.',
        },
      },
      {
        name: 'dir_i / cms_i',
        direction: 'input',
        width: 3,
        widthLabel: '1+[1:0]',
        group: 'timer',
        description: {
          vi: 'Chọn chế độ đếm: `CMS=00, DIR=0` (Up), `CMS=00, DIR=1` (Down), `CMS=11` (Center).',
          en: 'Count mode controls: `CMS=00, DIR=0` (Up), `CMS=00, DIR=1` (Down), `CMS=11` (Center).',
        },
      },
      {
        name: 'arr_i',
        direction: 'input',
        width: 8,
        widthLabel: '[7:0]',
        group: 'timer',
        description: {
          vi: 'Giá trị Auto-Reload làm biên trên của bộ đếm.',
          en: 'Auto-reload ceiling boundary for `cnt_q`.',
        },
      },
      {
        name: 'cnt_o',
        direction: 'output',
        width: 8,
        widthLabel: '[7:0]',
        group: 'timer',
        description: {
          vi: 'Giá trị `CNT` hiện tại đưa tới `tim_cc1` (so sánh/bắt mẫu) và `tim_regs`.',
          en: 'Live `CNT` value routed to `tim_cc1` and `tim_regs`.',
        },
      },
      {
        name: 'uev_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'timer',
        description: {
          vi: 'Update Event strobe khi tràn `ARR`, về `0` hoặc đổi hướng ở đỉnh/đáy Center.',
          en: 'Update Event strobe on overflow, underflow, or center-aligned peak/trough.',
        },
      },
    ],
  },

  tim_cc1: {
    id: 'tim_cc1',
    title: 'tim_cc1',
    subtitle: {
      vi: 'PWM Comparator & IC Edge Latch',
      en: 'PWM Comparator & IC Edge Latch',
    },
    hdlModule: 'tim_cc1',
    summary: {
      vi: 'Ở chế độ PWM (`CC1S=00`), so sánh `CNT < CCR1` để lái `ch1_pwm_o` theo `OC1M` (`110`=PWM1, `111`=PWM2). Ở chế độ Input Capture (`CC1S=01`), 2-FF sync dò cạnh lên `ch1_ic_i` để chốt `CNT` vào `CCR1` và phát `cc1_event_o`.',
      en: 'In PWM mode (`CC1S=00`), compares `CNT < CCR1` to drive `ch1_pwm_o` per `OC1M` (`110`=PWM1, `111`=PWM2). In Input Capture (`CC1S=01`), a 2-FF rising-edge detector latches `CNT` into `CCR1` and pulses `cc1_event_o`.',
    },
    ports: [
      {
        name: 'cnt_i / ccr1_i',
        direction: 'input',
        width: 16,
        widthLabel: '2×[7:0]',
        group: 'timer',
        description: {
          vi: 'Giá trị đếm hiện tại và ngưỡng `CCR1` để so sánh PWM hoặc chốt bắt mẫu.',
          en: 'Live counter value and `CCR1` threshold for compare or capture.',
        },
      },
      {
        name: 'cc1s_i / oc1m_i / cc1e_i',
        direction: 'input',
        width: 6,
        widthLabel: 'cfg',
        group: 'internal',
        description: {
          vi: 'Cấu hình hướng kênh, chế độ PWM1/PWM2 và bit bật kênh `CC1E`.',
          en: 'Channel direction, PWM1/PWM2 mode, and `CC1E` enable control.',
        },
      },
      {
        name: 'ch1_ic_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'timer',
        description: {
          vi: 'Tín hiệu đầu vào ngoài để đo chu kỳ / độ rộng xung (qua 2-FF sync).',
          en: 'External input capture signal (synchronized via 2-FF stage).',
        },
      },
      {
        name: 'ch1_pwm_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'timer',
        description: {
          vi: 'Ngõ ra sóng PWM1/PWM2 điều khiển động cơ, LED, Servo.',
          en: 'PWM1/PWM2 output pin driving motors, LEDs, or servos.',
        },
      },
      {
        name: 'cc1_cap_val_o / cc1_event_o',
        direction: 'output',
        width: 9,
        widthLabel: '[7:0]+1',
        group: 'timer',
        description: {
          vi: 'Giá trị `CNT` chốt được và xung báo về `tim_regs` để bật `CC1IF` (hoặc `CC1OF`).',
          en: 'Captured `CNT` value and event strobe raising `SR.CC1IF` (or `SR.CC1OF`).',
        },
      },
    ],
  },
};
