import type { AdcHdlModuleId } from './ports';

export interface HdlModuleSource {
  id: AdcHdlModuleId;
  fileName: string;
  title: string;
  code: string;
}

export interface LineRange {
  start: number;
  end: number;
}

export function findLineRange(source: string, startMarker: string, endMarker?: string): LineRange {
  const lines = source.split('\n');
  let start = 1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes(startMarker)) {
      start = i + 1;
      break;
    }
  }
  let end = start;
  if (endMarker) {
    for (let i = start - 1; i < lines.length; i++) {
      if (lines[i].includes(endMarker)) {
        end = i + 1;
        break;
      }
    }
  }
  return { start, end };
}

export const ADC_HDL_MODULES: Record<AdcHdlModuleId, HdlModuleSource> = {
  adc_top: {
    id: 'adc_top',
    fileName: 'adc_top.sv',
    title: 'adc_top.sv (Top Integration)',
    code: `// Top-level 12-bit SAR ADC IP with APB2 Slave interface (STM32-style)
module adc_top (
  input  logic        pclk_i,
  input  logic        presetn_i,
  // APB2 Slave Interface
  input  logic        psel_i,
  input  logic        penable_i,
  input  logic        pwrite_i,
  input  logic [7:0]  paddr_i,
  input  logic [31:0] pwdata_i,
  output logic [31:0] prdata_o,
  output logic        pready_o,
  // Analog & Interrupt Interface
  input  real         vin_a,
  input  real         vref_a,
  output logic        irq_o
);
  logic [1:0]  res_w;
  logic [2:0]  smp_w;
  logic        align_w, adon_w, cont_w, swstart_w, awden_w;
  logic [11:0] htr_w, sar_code_w, code12_w;
  logic        sh_sample_w, sar_done_w, awd_trip_w, comp_w;
  real         vhold_w, vdac_w;

  assign pready_o = 1'b1;

  adc_regs u_regs (
    .pclk_i(pclk_i), .presetn_i(presetn_i),
    .psel_i(psel_i), .penable_i(penable_i), .pwrite_i(pwrite_i),
    .paddr_i(paddr_i), .pwdata_i(pwdata_i), .prdata_o(prdata_o),
    .res_o(res_w), .smp_o(smp_w), .align_o(align_w),
    .adon_o(adon_w), .cont_o(cont_w), .swstart_o(swstart_w),
    .awden_o(awden_w), .htr_o(htr_w),
    .sar_code_i(sar_code_w), .sar_done_i(sar_done_w),
    .awd_trip_i(awd_trip_w), .irq_o(irq_o)
  );

  adc_sh_frontend u_sh (
    .vin_a(vin_a), .sh_sample_i(sh_sample_w), .vhold_a(vhold_w)
  );

  adc_sar_core u_sar (
    .adc_clk_i(pclk_i), .presetn_i(presetn_i),
    .adon_i(adon_w), .cont_i(cont_w), .swstart_i(swstart_w),
    .res_i(res_w), .smp_i(smp_w),
    .vhold_a(vhold_w), .vref_a(vref_a),
    .sh_sample_o(sh_sample_w), .vdac_a(vdac_w), .comp_o(comp_w),
    .sar_code_o(sar_code_w), .code12_o(code12_w), .sar_done_o(sar_done_w)
  );

  adc_awd u_awd (
    .awden_i(awden_w), .valid_i(sar_done_w),
    .code12_i(code12_w), .htr_i(htr_w), .awd_trip_o(awd_trip_w)
  );
endmodule`,
  },

  adc_regs: {
    id: 'adc_regs',
    fileName: 'adc_regs.sv',
    title: 'adc_regs.sv (Register Bank)',
    code: `// STM32-style ADC Register Bank (SR, CR1, CR2, SMPR, HTR, DR)
module adc_regs (
  input  logic        pclk_i, presetn_i,
  input  logic        psel_i, penable_i, pwrite_i,
  input  logic [7:0]  paddr_i,
  input  logic [31:0] pwdata_i,
  output logic [31:0] prdata_o,
  output logic [1:0]  res_o,
  output logic [2:0]  smp_o,
  output logic        align_o, adon_o, cont_o, swstart_o, awden_o,
  output logic [11:0] htr_o,
  input  logic [11:0] sar_code_i,
  input  logic        sar_done_i, awd_trip_i,
  output logic        irq_o
);
  localparam logic [7:0] ADDR_SR   = 8'h00;
  localparam logic [7:0] ADDR_CR1  = 8'h04;
  localparam logic [7:0] ADDR_CR2  = 8'h08;
  localparam logic [7:0] ADDR_SMPR = 8'h0C;
  localparam logic [7:0] ADDR_HTR  = 8'h24;
  localparam logic [7:0] ADDR_DR   = 8'h4C;

  logic [31:0] cr1_q, cr2_q;
  logic [2:0]  smpr_q;
  logic [11:0] htr_q;
  logic [15:0] dr_q;
  logic        awd_q, eoc_q, strt_q, ovr_q;

  wire apb_wr = psel_i & penable_i & pwrite_i;
  wire apb_rd = psel_i & penable_i & ~pwrite_i;

  function automatic logic [15:0] align_code(
    input logic [11:0] code, input logic [1:0] res, input logic align
  );
    if (!align) return {4'd0, code};
    case (res)
      2'b00:   return {code, 4'd0};          // 12-bit left-aligned
      2'b01:   return {code[9:0], 6'd0};     // 10-bit left-aligned
      2'b10:   return {code[7:0], 8'd0};     //  8-bit left-aligned
      default: return {code[5:0], 10'd0};
    endcase
  endfunction

  always_ff @(posedge pclk_i or negedge presetn_i) begin
    if (!presetn_i) begin
      cr1_q <= '0; cr2_q <= '0; smpr_q <= '0;
      htr_q <= 12'hC00; dr_q <= '0;
      awd_q <= 1'b0; eoc_q <= 1'b0; strt_q <= 1'b0; ovr_q <= 1'b0;
    end else begin
      if (apb_wr) begin
        case (paddr_i)
          ADDR_SR:   begin
            if (!pwdata_i[0]) awd_q  <= 1'b0;
            if (!pwdata_i[1]) eoc_q  <= 1'b0;
            if (!pwdata_i[4]) strt_q <= 1'b0;
            if (!pwdata_i[5]) ovr_q  <= 1'b0;
          end
          ADDR_CR1:  cr1_q  <= pwdata_i;
          ADDR_CR2:  begin cr2_q <= pwdata_i; if (pwdata_i[30]) strt_q <= 1'b1; end
          ADDR_SMPR: smpr_q <= pwdata_i[2:0];
          ADDR_HTR:  htr_q  <= pwdata_i[11:0];
          default: ;
        endcase
      end
      // SAR done -> latch aligned DR or raise OVR if prior EOC unread
      if (sar_done_i) begin
        if (eoc_q) ovr_q <= 1'b1; // Overrun: CPU missed prior DR read!
        else       dr_q  <= align_code(sar_code_i, cr1_q[25:24], cr2_q[11]);
        eoc_q <= 1'b1;
        if (awd_trip_i) awd_q <= 1'b1;
      end
      // Reading DR clears SR.EOC
      if (apb_rd && paddr_i == ADDR_DR) eoc_q <= 1'b0;
    end
  end

  assign res_o     = cr1_q[25:24];
  assign awden_o   = cr1_q[23];
  assign adon_o    = cr2_q[0];
  assign cont_o    = cr2_q[1];
  assign align_o   = cr2_q[11];
  assign swstart_o = cr2_q[30];
  assign smp_o     = smpr_q;
  assign htr_o     = htr_q;
  assign irq_o     = (eoc_q & cr1_q[5]) | (awd_q & cr1_q[6]) | (ovr_q & cr1_q[26]);

  always_comb begin
    case (paddr_i)
      ADDR_SR:   prdata_o = {26'd0, ovr_q, strt_q, 2'b00, eoc_q, awd_q};
      ADDR_CR1:  prdata_o = cr1_q;
      ADDR_CR2:  prdata_o = cr2_q;
      ADDR_SMPR: prdata_o = {29'd0, smpr_q};
      ADDR_HTR:  prdata_o = {20'd0, htr_q};
      ADDR_DR:   prdata_o = {16'd0, dr_q};
      default:   prdata_o = 32'd0;
    endcase
  end
endmodule`,
  },

  adc_sh_frontend: {
    id: 'adc_sh_frontend',
    fileName: 'adc_sh_frontend.sv',
    title: 'adc_sh_frontend.sv (Sample & Hold)',
    code: `// Behavioral Analog Sample-and-Hold Frontend (Switch + Chold)
module adc_sh_frontend (
  input  real  vin_a,        // External analog input (0.00V .. 3.30V)
  input  logic sh_sample_i,  // 1 = switch closed (track/charge), 0 = hold
  output real  vhold_a       // Held capacitor voltage to comparator (+)
);
  real cap_q;

  // During sample phase, Chold tracks Vin through switch resistance.
  // When sh_sample_i falls to 0, capacitor holds sampled voltage steady.
  always @(sh_sample_i or vin_a) begin
    if (sh_sample_i) begin
      cap_q = vin_a; // Ideal end-of-sample equilibrium
    end
  end

  assign vhold_a = cap_q;
endmodule`,
  },

  adc_sar_core: {
    id: 'adc_sar_core',
    fileName: 'adc_sar_core.sv',
    title: 'adc_sar_core.sv (SAR Binary Search)',
    code: `// Successive Approximation Register (SAR) Core (MSB -> LSB)
module adc_sar_core (
  input  logic        adc_clk_i, presetn_i,
  input  logic        adon_i, cont_i, swstart_i,
  input  logic [1:0]  res_i,
  input  logic [2:0]  smp_i,
  input  real         vhold_a, vref_a,
  output logic        sh_sample_o,
  output real         vdac_a,
  output logic        comp_o,
  output logic [11:0] sar_code_o,
  output logic [11:0] code12_o,
  output logic        sar_done_o
);
  typedef enum logic [1:0] { ST_IDLE, ST_SAMPLE, ST_CONVERT, ST_DONE } state_e;
  state_e      state_q;
  logic [3:0]  smp_cnt_q, bit_idx_q, n_bits_w;
  logic [11:0] code_q, trial_w;

  always_comb begin
    case (res_i)
      2'b01:   n_bits_w = 4'd10;
      2'b10:   n_bits_w = 4'd8;
      default: n_bits_w = 4'd12;
    endcase
    trial_w = code_q | (12'd1 << bit_idx_q);
    vdac_a  = (real'(trial_w) / real'(1 << n_bits_w)) * vref_a;
    comp_o  = (vhold_a >= vdac_a); // 1 = keep trial bit, 0 = clear bit
  end

  always_ff @(posedge adc_clk_i or negedge presetn_i) begin
    if (!presetn_i || !adon_i) begin
      state_q <= ST_IDLE; sh_sample_o <= 1'b0;
      code_q <= '0; sar_done_o <= 1'b0;
    end else begin
      sar_done_o <= 1'b0;
      case (state_q)
        ST_IDLE: if (swstart_i) begin
          sh_sample_o <= 1'b1; smp_cnt_q <= '0; code_q <= '0;
          state_q <= ST_SAMPLE;
        end
        ST_SAMPLE: begin
          if (smp_cnt_q + 4'd1 >= (4'd3 + {smp_i, 1'b0})) begin
            sh_sample_o <= 1'b0;               // Open switch -> Hold Vin
            bit_idx_q   <= n_bits_w - 4'd1;    // Start from MSB
            state_q     <= ST_CONVERT;
          end else smp_cnt_q <= smp_cnt_q + 4'd1;
        end
        ST_CONVERT: begin
          code_q <= comp_o ? trial_w : code_q; // Binary search decision
          if (bit_idx_q == 4'd0) state_q <= ST_DONE;
          else bit_idx_q <= bit_idx_q - 4'd1;
        end
        ST_DONE: begin
          sar_code_o <= code_q;
          code12_o   <= code_q << (4'd12 - n_bits_w);
          sar_done_o <= 1'b1;                  // Latch DR & assert SR.EOC
          state_q    <= cont_i ? ST_SAMPLE : ST_IDLE;
          sh_sample_o <= cont_i;
        end
        default: state_q <= ST_IDLE;
      endcase
    end
  end
endmodule`,
  },

  adc_awd: {
    id: 'adc_awd',
    fileName: 'adc_awd.sv',
    title: 'adc_awd.sv (Analog Watchdog)',
    code: `// Analog Watchdog High-Threshold Comparator
module adc_awd (
  input  logic        awden_i,     // From CR1.AWDEN
  input  logic        valid_i,     // From sar_done_o
  input  logic [11:0] code12_i,    // Normalized 12-bit result
  input  logic [11:0] htr_i,       // High threshold (default 0x0C00)
  output logic        awd_trip_o   // High when code exceeds HTR
);
  // Compare normalized 12-bit code against HTR threshold
  assign awd_trip_o = awden_i & valid_i & (code12_i > htr_i);
endmodule`,
  },
};

export const C_DRIVER_CODE = `// STM32 / CMSIS-style SAR ADC Register Map
typedef struct {
  volatile uint32_t SR;    /* 0x00 Status Register  (AWD, EOC, STRT, OVR) */
  volatile uint32_t CR1;   /* 0x04 Control Reg 1    (RES, AWDEN, *IE) */
  volatile uint32_t CR2;   /* 0x08 Control Reg 2    (ADON, CONT, ALIGN, SWSTART) */
  volatile uint32_t SMPR;  /* 0x0C Sample Time Reg  (SMP0[2:0]) */
  volatile uint32_t HTR;   /* 0x24 High Threshold   (default 0x0C00 ~ 2.48V) */
  volatile uint32_t DR;    /* 0x4C Data Register    (Right/Left aligned) */
} ADC_TypeDef;

#define ADC1_BASE  0x40012400UL
#define ADC1       ((ADC_TypeDef *)ADC1_BASE)

uint16_t adc1_read_ch0(void) {
  /* 1. Reset state: SR=0, HTR=0x0C00, DR=0 */
  /* 2. Configure resolution, AWD & interrupt enables in CR1 */
  ADC1->CR1 = (res_bits << 24) | ADC_CR1_AWDEN | ADC_CR1_EOCIE;

  /* 3. Set S&H sampling time (3 / 5 / 7 adc_clk cycles) */
  ADC1->SMPR = smp_code;

  /* 4. Confirm Analog Watchdog high threshold (default 0x0C00) */
  ADC1->HTR = 0x0C00UL;

  /* 5. Power on ADC (ADON), choose alignment (ALIGN) & CONT */
  ADC1->CR2 = ADC_CR2_ADON | (align_left << 11) | (cont << 1);

  /* 6. Software start conversion (sets SR.STRT=1) */
  ADC1->CR2 |= ADC_CR2_SWSTART;

  /* 7. Hardware closes S&H switch, charges Chold to Vin */
  /* 8. SAR core runs MSB->LSB binary search comparing Vin >= Vdac */
  /* 9. Hardware latches aligned DR, sets SR.EOC=1 (& AWD/OVR if triggered) */
  while (!(ADC1->SR & ADC_SR_EOC)) { }

  /* 10. Reading DR fetches result and clears SR.EOC */
  return (uint16_t)(ADC1->DR & 0xFFFFU);
}`;
