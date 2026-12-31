import type { BiText } from '../../platform/i18n';
import type { PortDef } from '../../platform/types';

export type AdcBlockId =
  | 'cpu_apb'
  | 'adc_regs'
  | 'adc_sh_frontend'
  | 'adc_sar_core'
  | 'adc_awd';

export type AdcHdlModuleId =
  | 'adc_top'
  | 'adc_regs'
  | 'adc_sh_frontend'
  | 'adc_sar_core'
  | 'adc_awd';

export interface AdcBlockDef {
  id: AdcBlockId;
  title: string;
  subtitle: BiText;
  hdlModule: AdcHdlModuleId | null;
  summary: BiText;
  ports: PortDef[];
}

export const ADC_BLOCKS: Record<AdcBlockId, AdcBlockDef> = {
  cpu_apb: {
    id: 'cpu_apb',
    title: 'CPU / APB2 Master',
    subtitle: {
      vi: 'Arm Cortex / Bus Master + NVIC',
      en: 'Arm Cortex / Bus Master + NVIC',
    },
    hdlModule: 'adc_top',
    summary: {
      vi: 'Cấu hình `ADC1->CR1/CR2/SMPR/HTR`, kích `SWSTART`, đọc `ADC1->DR` và xử lý ngắt `irq_o` (`EOC`/`AWD`/`OVR`).',
      en: 'Configures `ADC1->CR1/CR2/SMPR/HTR`, asserts `SWSTART`, reads `ADC1->DR`, and services `irq_o` (`EOC`/`AWD`/`OVR`).',
    },
    ports: [
      {
        name: 'paddr_i',
        direction: 'output',
        width: 8,
        widthLabel: '[7:0]',
        group: 'apb',
        description: {
          vi: 'Địa chỉ offset thanh ghi ADC (`0x00` SR, `0x04` CR1, `0x08` CR2, `0x0C` SMPR, `0x24` HTR, `0x4C` DR).',
          en: 'ADC register offset (`0x00` SR, `0x04` CR1, `0x08` CR2, `0x0C` SMPR, `0x24` HTR, `0x4C` DR).',
        },
      },
      {
        name: 'pwdata_i',
        direction: 'output',
        width: 32,
        widthLabel: '[31:0]',
        group: 'apb',
        description: {
          vi: 'Dữ liệu cấu hình CPU ghi xuống thanh ghi ADC.',
          en: 'Configuration data written from CPU to ADC registers.',
        },
      },
      {
        name: 'prdata_o',
        direction: 'input',
        width: 32,
        widthLabel: '[31:0]',
        group: 'apb',
        description: {
          vi: 'Giá trị đọc về CPU (cờ `SR` hoặc kết quả chuyển đổi `DR`).',
          en: 'Readback data returned to CPU (`SR` flags or converted `DR`).',
        },
      },
      {
        name: 'psel_i / penable_i / pwrite_i',
        direction: 'output',
        width: 3,
        widthLabel: '3×[0]',
        group: 'apb',
        description: {
          vi: 'Tín hiệu điều khiển pha Setup/Access và hướng đọc/ghi APB2.',
          en: 'APB2 Setup/Access phase and read/write direction strobes.',
        },
      },
      {
        name: 'irq_o',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'irq',
        description: {
          vi: 'Ngắt tổng hợp gửi lên NVIC từ `(EOC & EOCIE) | (AWD & AWDIE) | (OVR & OVRIE)`.',
          en: 'Combined interrupt to NVIC: `(EOC & EOCIE) | (AWD & AWDIE) | (OVR & OVRIE)`.',
        },
      },
    ],
  },

  adc_regs: {
    id: 'adc_regs',
    title: 'adc_regs',
    subtitle: {
      vi: 'APB2 Register Bank & IRQ Logic',
      en: 'APB2 Register Bank & IRQ Logic',
    },
    hdlModule: 'adc_regs',
    summary: {
      vi: 'Giải mã APB2, lưu cấu hình (`CR1`, `CR2`, `SMPR`, `HTR`), căn lề kết quả `DR`, cập nhật cờ `SR` (`STRT/EOC/AWD/OVR`) và sinh `irq_o`.',
      en: 'Decodes APB2, holds config (`CR1`, `CR2`, `SMPR`, `HTR`), aligns `DR`, updates `SR` (`STRT/EOC/AWD/OVR`), and drives `irq_o`.',
    },
    ports: [
      {
        name: 'pclk_i / presetn_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'clk',
        description: {
          vi: 'Xung clock ngoại vi APB2 và reset tích cực thấp.',
          en: 'APB2 peripheral clock and active-low reset.',
        },
      },
      {
        name: 'paddr_i / pwdata_i / prdata_o',
        direction: 'input',
        width: 72,
        widthLabel: 'APB2',
        group: 'apb',
        description: {
          vi: 'Bus địa chỉ/dữ liệu thanh ghi STM32 `ADC_TypeDef`.',
          en: 'STM32 `ADC_TypeDef` register address/data bus.',
        },
      },
      {
        name: 'res_o / smp_o / align_o',
        direction: 'output',
        width: 6,
        widthLabel: 'cfg',
        group: 'internal',
        description: {
          vi: 'Độ phân giải `RES[1:0]`, thời gian lấy mẫu `SMP0[2:0]` và bit căn lề `ALIGN`.',
          en: 'Resolution `RES[1:0]`, sample cycles `SMP0[2:0]`, and `ALIGN` bit.',
        },
      },
      {
        name: 'swstart_o / adon_o / cont_o',
        direction: 'output',
        width: 3,
        widthLabel: '3×[0]',
        group: 'internal',
        description: {
          vi: 'Lệnh kích hoạt chuyển đổi, bật nguồn và chạy liên tục.',
          en: 'Conversion trigger, power enable, and continuous mode control.',
        },
      },
      {
        name: 'sar_code_i / sar_done_i',
        direction: 'input',
        width: 13,
        widthLabel: '[11:0]+1',
        group: 'internal',
        description: {
          vi: 'Mã số 12-bit/10-bit/8-bit và xung hoàn tất từ `adc_sar_core`.',
          en: 'Converted code and completion strobe from `adc_sar_core`.',
        },
      },
      {
        name: 'awd_trip_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Cờ vượt ngưỡng cao `code12 > HTR` từ khối `adc_awd`.',
          en: 'High-threshold violation pulse (`code12 > HTR`) from `adc_awd`.',
        },
      },
      {
        name: 'irq_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'irq',
        description: {
          vi: 'Đường ngắt tổng hợp lên NVIC.',
          en: 'Combined interrupt request line to NVIC.',
        },
      },
    ],
  },

  adc_sh_frontend: {
    id: 'adc_sh_frontend',
    title: 'adc_sh_frontend',
    subtitle: {
      vi: 'Sample & Hold Switch + Chold',
      en: 'Sample & Hold Switch + Chold',
    },
    hdlModule: 'adc_sh_frontend',
    summary: {
      vi: 'Đóng công tắc tương tự trong đúng `SMP0` chu kỳ để nạp tụ giữ `Chold` lên mức `Vin`, sau đó mở công tắc để giữ ổn định `vhold_a` suốt pha SAR.',
      en: 'Closes the analog switch for `SMP0` cycles to charge `Chold` to `Vin`, then opens to hold `vhold_a` steady throughout SAR.',
    },
    ports: [
      {
        name: 'vin_a',
        direction: 'input',
        width: 1,
        widthLabel: 'analog',
        group: 'analog',
        description: {
          vi: 'Điện áp ngõ vào kênh `IN0` (`0.00V .. 3.30V`).',
          en: 'Analog input voltage on channel `IN0` (`0.00V .. 3.30V`).',
        },
      },
      {
        name: 'vref_a',
        direction: 'input',
        width: 1,
        widthLabel: 'analog',
        group: 'analog',
        description: {
          vi: 'Điện áp tham chiếu toàn thang `VREF+ = 3.30V`.',
          en: 'Full-scale reference voltage `VREF+ = 3.30V`.',
        },
      },
      {
        name: 'sh_sample_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Lệnh đóng (`1`) / mở (`0`) công tắc lấy mẫu từ FSM SAR.',
          en: 'Switch close (`1`) / hold (`0`) strobe driven by SAR FSM.',
        },
      },
      {
        name: 'vhold_a',
        direction: 'output',
        width: 1,
        widthLabel: 'analog',
        group: 'analog',
        description: {
          vi: 'Điện áp giữ trên tụ `Chold` cấp cho đầu vào (+) bộ so sánh.',
          en: 'Held capacitor voltage feeding the comparator non-inverting input.',
        },
      },
    ],
  },

  adc_sar_core: {
    id: 'adc_sar_core',
    title: 'adc_sar_core',
    subtitle: {
      vi: 'Binary-Search SAR + Capacitive DAC',
      en: 'Binary-Search SAR + Capacitive DAC',
    },
    hdlModule: 'adc_sar_core',
    summary: {
      vi: 'Thử từng bit từ `MSB → LSB`: bật bit thử, xuất `vdac_a`, so sánh `Vin >= Vdac` qua `comp_o` để giữ (`1`) hoặc xóa (`0`) bit đó.',
      en: 'Tests bits `MSB → LSB`: asserts trial bit, drives `vdac_a`, and compares `Vin >= Vdac` via `comp_o` to keep (`1`) or clear (`0`).',
    },
    ports: [
      {
        name: 'adc_clk_i / presetn_i',
        direction: 'input',
        width: 2,
        widthLabel: '2×[0]',
        group: 'clk',
        description: {
          vi: 'Clock chuyển đổi ADC (mỗi bit SAR mất 1 chu kỳ `adc_clk`).',
          en: 'ADC conversion clock (1 `adc_clk` cycle per SAR bit trial).',
        },
      },
      {
        name: 'vhold_a',
        direction: 'input',
        width: 1,
        widthLabel: 'analog',
        group: 'analog',
        description: {
          vi: 'Điện áp giữ từ tụ `Chold` đưa vào bộ so sánh.',
          en: 'Held sample voltage from `Chold` entering comparator.',
        },
      },
      {
        name: 'vdac_a',
        direction: 'output',
        width: 1,
        widthLabel: 'analog',
        group: 'analog',
        description: {
          vi: 'Điện áp DAC nội bộ theo mã thử `trial_code / 2^N × Vref`.',
          en: 'Internal capacitive DAC output `trial_code / 2^N × Vref`.',
        },
      },
      {
        name: 'comp_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Kết quả so sánh: `1` nếu `vhold_a >= vdac_a` (giữ bit), `0` nếu nhỏ hơn (xóa bit).',
          en: 'Comparator output: `1` if `vhold_a >= vdac_a` (keep bit), else `0` (clear).',
        },
      },
      {
        name: 'sh_sample_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Tín hiệu điều khiển đóng/mở công tắc `adc_sh_frontend`.',
          en: 'Sample switch control sent to `adc_sh_frontend`.',
        },
      },
      {
        name: 'sar_code_o / sar_done_o',
        direction: 'output',
        width: 13,
        widthLabel: '[11:0]+1',
        group: 'internal',
        description: {
          vi: 'Mã nhị phân hội tụ xong và xung báo `EOC` gửi về `adc_regs` và `adc_awd`.',
          en: 'Converged binary code and `EOC` strobe sent to `adc_regs` and `adc_awd`.',
        },
      },
    ],
  },

  adc_awd: {
    id: 'adc_awd',
    title: 'adc_awd',
    subtitle: {
      vi: 'Analog Watchdog Comparator',
      en: 'Analog Watchdog Comparator',
    },
    hdlModule: 'adc_awd',
    summary: {
      vi: 'Khi `AWDEN=1`, so sánh mã quy đổi 12-bit với ngưỡng cao `HTR` (`0x0C00` ≈ 2.48V). Nếu vượt ngưỡng sẽ kéo `awd_trip_o=1` báo `SR.AWD`.',
      en: 'With `AWDEN=1`, compares the 12-bit equivalent code against `HTR` (`0x0C00` ≈ 2.48V), pulsing `awd_trip_o=1` for `SR.AWD`.',
    },
    ports: [
      {
        name: 'awden_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Bit cho phép từ `CR1.AWDEN`.',
          en: 'Enable bit driven by `CR1.AWDEN`.',
        },
      },
      {
        name: 'code12_i',
        direction: 'input',
        width: 12,
        widthLabel: '[11:0]',
        group: 'internal',
        description: {
          vi: 'Mã chuyển đổi chuẩn hóa về thang 12-bit để so cùng đơn vị với `HTR`.',
          en: 'Converted code normalized to 12-bit scale to match `HTR`.',
        },
      },
      {
        name: 'htr_i',
        direction: 'input',
        width: 12,
        widthLabel: '[11:0]',
        group: 'internal',
        description: {
          vi: 'Ngưỡng cao 12-bit từ thanh ghi `HTR`.',
          en: '12-bit high threshold from `HTR`.',
        },
      },
      {
        name: 'valid_i',
        direction: 'input',
        width: 1,
        widthLabel: '[0]',
        group: 'internal',
        description: {
          vi: 'Xung `sar_done_o` xác nhận mã `code12_i` đã hợp lệ.',
          en: '`sar_done_o` strobe qualifying `code12_i`.',
        },
      },
      {
        name: 'awd_trip_o',
        direction: 'output',
        width: 1,
        widthLabel: '[0]',
        group: 'irq',
        description: {
          vi: 'Bật `1` khi `awden_i && valid_i && (code12_i > htr_i)`.',
          en: 'Asserts `1` when `awden_i && valid_i && (code12_i > htr_i)`.',
        },
      },
    ],
  },
};
