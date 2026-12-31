import type { TimerHdlModuleId } from './ports';

export interface HdlModuleSource {
  id: TimerHdlModuleId;
  fileName: string;
  title: string;
  code: string;
}

export interface LineRange {
  start: number; // 1-indexed inclusive
  end: number;   // 1-indexed inclusive
}

/**
 * Finds the 1-indexed line range spanning from a start substring to an end substring.
 * Keeps highlights guaranteed to match the actual source text without fragile hardcoded numbers.
 */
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

export const TIMER_HDL_MODULES: Record<TimerHdlModuleId, HdlModuleSource> = {
  tim_top: {
    id: 'tim_top',
    fileName: 'tim_top.sv',
    title: 'tim_top.sv (Top Integration)',
    code: `// Top-level General-Purpose Timer / PWM IP (STM32 TIM2-style, APB)
module tim_top (
  input  logic        pclk_i,      // Also serves as ck_psc
  input  logic        presetn_i,
  // APB Slave Interface
  input  logic        psel_i,
  input  logic        penable_i,
  input  logic        pwrite_i,
  input  logic [7:0]  paddr_i,
  input  logic [31:0] pwdata_i,
  output logic [31:0] prdata_o,
  output logic        pready_o,
  // External Channel 1 & Interrupt Pins
  input  logic        ch1_ic_i,
  output logic        ch1_pwm_o,
  output logic        irq_o
);
  logic        cen_w, dir_w, cc1e_w;
  logic [1:0]  cms_w, cc1s_w;
  logic [2:0]  oc1m_w;
  logic [7:0]  psc_w, arr_w, cnt_w, ccr1_w, cap_val_w;
  logic        ck_cnt_w, uev_w, cc1_ev_w;

  assign pready_o = 1'b1; // Zero-wait-state APB slave

  tim_regs u_regs (
    .pclk_i(pclk_i), .presetn_i(presetn_i),
    .psel_i(psel_i), .penable_i(penable_i), .pwrite_i(pwrite_i),
    .paddr_i(paddr_i), .pwdata_i(pwdata_i), .prdata_o(prdata_o),
    .cen_o(cen_w), .dir_o(dir_w), .cms_o(cms_w),
    .cc1s_o(cc1s_w), .oc1m_o(oc1m_w), .cc1e_o(cc1e_w),
    .psc_o(psc_w), .arr_o(arr_w), .ccr1_o(ccr1_w),
    .cnt_i(cnt_w), .uev_i(uev_w),
    .cc1_event_i(cc1_ev_w), .ic_cap_data_i(cap_val_w),
    .irq_o(irq_o)
  );

  tim_prescaler u_psc (
    .ck_psc_i(pclk_i), .presetn_i(presetn_i),
    .cen_i(cen_w), .psc_i(psc_w),
    .ck_cnt_o(ck_cnt_w)
  );

  tim_counter u_cnt (
    .ck_psc_i(pclk_i), .presetn_i(presetn_i),
    .cen_i(cen_w), .ck_cnt_i(ck_cnt_w),
    .dir_i(dir_w), .cms_i(cms_w), .arr_i(arr_w),
    .cnt_o(cnt_w), .uev_o(uev_w)
  );

  tim_cc1 u_cc1 (
    .pclk_i(pclk_i), .presetn_i(presetn_i),
    .cc1e_i(cc1e_w), .cc1s_i(cc1s_w), .oc1m_i(oc1m_w),
    .cnt_i(cnt_w), .ccr1_i(ccr1_w),
    .ch1_ic_i(ch1_ic_i), .ch1_pwm_o(ch1_pwm_o),
    .cc1_event_o(cc1_ev_w), .cc1_cap_val_o(cap_val_w)
  );
endmodule`,
  },

  tim_regs: {
    id: 'tim_regs',
    fileName: 'tim_regs.sv',
    title: 'tim_regs.sv (Register Bank)',
    code: `// STM32-style TIM Register Bank (CR1, DIER, SR, CCMR1, CCER, CNT, PSC, ARR, CCR1)
module tim_regs (
  input  logic        pclk_i, presetn_i,
  input  logic        psel_i, penable_i, pwrite_i,
  input  logic [7:0]  paddr_i,
  input  logic [31:0] pwdata_i,
  output logic [31:0] prdata_o,
  output logic        cen_o, dir_o, cc1e_o,
  output logic [1:0]  cms_o, cc1s_o,
  output logic [2:0]  oc1m_o,
  output logic [7:0]  psc_o, arr_o, ccr1_o,
  input  logic [7:0]  cnt_i, ic_cap_data_i,
  input  logic        uev_i, cc1_event_i,
  output logic        irq_o
);
  localparam logic [7:0] ADDR_CR1   = 8'h00;
  localparam logic [7:0] ADDR_DIER  = 8'h0C;
  localparam logic [7:0] ADDR_SR    = 8'h10;
  localparam logic [7:0] ADDR_CCMR1 = 8'h18;
  localparam logic [7:0] ADDR_CCER  = 8'h20;
  localparam logic [7:0] ADDR_CNT   = 8'h24;
  localparam logic [7:0] ADDR_PSC   = 8'h28;
  localparam logic [7:0] ADDR_ARR   = 8'h2C;
  localparam logic [7:0] ADDR_CCR1  = 8'h34;

  logic [7:0] cr1_q, dier_q, ccmr1_q, ccer_q;
  logic [7:0] psc_q, arr_q, ccr1_q;
  logic       uif_q, cc1if_q, cc1of_q;

  wire apb_wr = psel_i & penable_i & pwrite_i;
  wire apb_rd = psel_i & penable_i & ~pwrite_i;
  wire ic_en  = (ccmr1_q[1:0] == 2'b01);

  always_ff @(posedge pclk_i or negedge presetn_i) begin
    if (!presetn_i) begin
      cr1_q <= '0; dier_q <= '0; ccmr1_q <= '0; ccer_q <= '0;
      psc_q <= '0; arr_q <= 8'd7; ccr1_q <= 8'd3;
      uif_q <= 1'b0; cc1if_q <= 1'b0; cc1of_q <= 1'b0;
    end else begin
      // APB Writes (CPU -> TIM2)
      if (apb_wr) begin
        case (paddr_i)
          ADDR_CR1:   cr1_q   <= pwdata_i[7:0];
          ADDR_DIER:  dier_q  <= pwdata_i[7:0];
          ADDR_SR: begin // RC_W0: writing 0 clears flag
            if (!pwdata_i[0]) uif_q   <= 1'b0;
            if (!pwdata_i[1]) cc1if_q <= 1'b0;
            if (!pwdata_i[9]) cc1of_q <= 1'b0;
          end
          ADDR_CCMR1: ccmr1_q <= pwdata_i[7:0];
          ADDR_CCER:  ccer_q  <= pwdata_i[7:0];
          ADDR_PSC:   psc_q   <= pwdata_i[7:0];
          ADDR_ARR:   arr_q   <= pwdata_i[7:0];
          ADDR_CCR1:  ccr1_q  <= pwdata_i[7:0];
          default: ;
        endcase
      end
      // Update Event sets SR.UIF
      if (uev_i) uif_q <= 1'b1;
      // Input Capture latches CNT -> CCR1 and checks overcapture
      if (cc1_event_i && ic_en) begin
        if (cc1if_q) cc1of_q <= 1'b1; // Overcapture! Unread CCR1
        ccr1_q  <= ic_cap_data_i;
        cc1if_q <= 1'b1;
      end
      // CPU reading CCR1 clears SR.CC1IF (leaves CC1OF intact)
      if (apb_rd && paddr_i == ADDR_CCR1 && ic_en) cc1if_q <= 1'b0;
    end
  end

  assign {cms_o, dir_o, cen_o} = {cr1_q[6:5], cr1_q[4], cr1_q[0]};
  assign {oc1m_o, cc1s_o}      = {ccmr1_q[6:4], ccmr1_q[1:0]};
  assign cc1e_o                = ccer_q[0];
  assign {psc_o, arr_o, ccr1_o} = {psc_q, arr_q, ccr1_q};
  assign irq_o = (dier_q[0] & uif_q) | (dier_q[1] & cc1if_q);

  always_comb begin
    case (paddr_i)
      ADDR_CR1:   prdata_o = {24'd0, cr1_q};
      ADDR_DIER:  prdata_o = {24'd0, dier_q};
      ADDR_SR:    prdata_o = {22'd0, cc1of_q, 7'd0, cc1if_q, uif_q};
      ADDR_CCMR1: prdata_o = {24'd0, ccmr1_q};
      ADDR_CCER:  prdata_o = {24'd0, ccer_q};
      ADDR_CNT:   prdata_o = {24'd0, cnt_i};
      ADDR_PSC:   prdata_o = {24'd0, psc_q};
      ADDR_ARR:   prdata_o = {24'd0, arr_q};
      ADDR_CCR1:  prdata_o = {24'd0, ccr1_q};
      default:    prdata_o = 32'd0;
    endcase
  end
endmodule`,
  },

  tim_prescaler: {
    id: 'tim_prescaler',
    fileName: 'tim_prescaler.sv',
    title: 'tim_prescaler.sv (÷(PSC+1) Divider)',
    code: `// Timer Prescaler: divides ck_psc_i by (PSC + 1) to emit ck_cnt_o enable
module tim_prescaler (
  input  logic       ck_psc_i,
  input  logic       presetn_i,
  input  logic       cen_i,
  input  logic [7:0] psc_i,
  output logic       ck_cnt_o   // Single-cycle enable strobe
);
  logic [7:0] psc_cnt_q, psc_cnt_d;

  always_comb begin
    ck_cnt_o  = 1'b0;
    psc_cnt_d = psc_cnt_q;
    if (!cen_i) begin
      psc_cnt_d = 8'd0;
    end else if (psc_cnt_q >= psc_i) begin
      psc_cnt_d = 8'd0;
      ck_cnt_o  = 1'b1; // 1 pulse every (PSC + 1) ticks
    end else begin
      psc_cnt_d = psc_cnt_q + 8'd1;
    end
  end

  always_ff @(posedge ck_psc_i or negedge presetn_i) begin
    if (!presetn_i) psc_cnt_q <= 8'd0;
    else            psc_cnt_q <= psc_cnt_d;
  end
endmodule`,
  },

  tim_counter: {
    id: 'tim_counter',
    fileName: 'tim_counter.sv',
    title: 'tim_counter.sv (Up / Down / Center)',
    code: `// Auto-Reload Counter supporting Up, Down, and Center-Aligned (CMS=11)
module tim_counter (
  input  logic       ck_psc_i,
  input  logic       presetn_i,
  input  logic       cen_i,
  input  logic       ck_cnt_i,
  input  logic       dir_i,     // 0=Up, 1=Down (when CMS=00)
  input  logic [1:0] cms_i,     // 2'b11 = Center-aligned
  input  logic [7:0] arr_i,
  output logic [7:0] cnt_o,
  output logic       uev_o
);
  logic [7:0] cnt_q, cnt_d;
  logic       cdir_q, cdir_d; // Internal direction for Center mode
  wire        is_center = (cms_i == 2'b11);

  always_comb begin
    cnt_d  = cnt_q;
    cdir_d = cdir_q;
    uev_o  = 1'b0;

    if (cen_i && ck_cnt_i) begin
      if (is_center) begin
        // Symmetric triangle: UEV at both peak (ARR) and trough (0)
        if (!cdir_q) begin
          if (cnt_q >= arr_i) begin cnt_d = arr_i - 8'd1; cdir_d = 1'b1; uev_o = 1'b1; end
          else cnt_d = cnt_q + 8'd1;
        end else begin
          if (cnt_q == 8'd0)  begin cnt_d = 8'd1; cdir_d = 1'b0; uev_o = 1'b1; end
          else cnt_d = cnt_q - 8'd1;
        end
      end else if (!dir_i) begin
        // Up-counting: 0 -> ARR -> 0 (UEV on wrap)
        if (cnt_q >= arr_i) begin cnt_d = 8'd0; uev_o = 1'b1; end
        else cnt_d = cnt_q + 8'd1;
      end else begin
        // Down-counting: ARR -> 0 -> ARR (UEV on underflow)
        if (cnt_q == 8'd0)  begin cnt_d = arr_i; uev_o = 1'b1; end
        else cnt_d = cnt_q - 8'd1;
      end
    end
  end

  always_ff @(posedge ck_psc_i or negedge presetn_i) begin
    if (!presetn_i) begin cnt_q <= 8'd0; cdir_q <= 1'b0; end
    else begin            cnt_q <= cnt_d; cdir_q <= cdir_d; end
  end

  assign cnt_o = cnt_q;
endmodule`,
  },

  tim_cc1: {
    id: 'tim_cc1',
    fileName: 'tim_cc1.sv',
    title: 'tim_cc1.sv (PWM Compare & IC Latch)',
    code: `// Channel 1: Output Compare (PWM1 / PWM2) & Input Capture (2-FF edge detect)
module tim_cc1 (
  input  logic       pclk_i,
  input  logic       presetn_i,
  input  logic       cc1e_i,
  input  logic [1:0] cc1s_i,       // 00=Output(PWM), 01=Input(TI1)
  input  logic [2:0] oc1m_i,       // 110=PWM1, 111=PWM2
  input  logic [7:0] cnt_i,
  input  logic [7:0] ccr1_i,
  input  logic       ch1_ic_i,
  output logic       ch1_pwm_o,
  output logic       cc1_event_o,
  output logic [7:0] cc1_cap_val_o
);
  // Output Compare (STM32 RM0008): PWM1 active when CNT < CCR1; PWM2 inverse
  wire cmp_lt = (cnt_i < ccr1_i);
  always_comb begin
    ch1_pwm_o = 1'b0;
    if (cc1e_i && cc1s_i == 2'b00) begin
      case (oc1m_i)
        3'b110:  ch1_pwm_o = cmp_lt;  // PWM Mode 1
        3'b111:  ch1_pwm_o = ~cmp_lt; // PWM Mode 2
        default: ch1_pwm_o = 1'b0;
      endcase
    end
  end

  // Input Capture: 2-FF CDC synchronizer + rising-edge detector
  logic [1:0] ic_sync_q;
  logic       ic_prev_q;
  wire        ic_rise_w = ic_sync_q[1] & ~ic_prev_q;

  always_ff @(posedge pclk_i or negedge presetn_i) begin
    if (!presetn_i) begin
      ic_sync_q <= 2'b00; ic_prev_q <= 1'b0;
      cc1_event_o <= 1'b0; cc1_cap_val_o <= 8'd0;
    end else begin
      ic_sync_q   <= {ic_sync_q[0], ch1_ic_i};
      ic_prev_q   <= ic_sync_q[1];
      cc1_event_o <= 1'b0;
      if (cc1e_i && cc1s_i == 2'b01 && ic_rise_w) begin
        cc1_cap_val_o <= cnt_i; // Latch live CNT on rising edge
        cc1_event_o   <= 1'b1;  // Signal tim_regs -> CC1IF / CC1OF
      end
    end
  end
endmodule`,
  },
};

export const C_DRIVER_CODE = `// STM32 / CMSIS-style General-Purpose Timer Register Map
typedef struct {
  volatile uint32_t CR1;   /* 0x00 Control Reg 1   (CEN, DIR, CMS, ARPE) */
  volatile uint32_t DIER;  /* 0x0C Interrupt En    (UIE, CC1IE) */
  volatile uint32_t SR;    /* 0x10 Status Reg      (UIF, CC1IF, CC1OF) */
  volatile uint32_t CCMR1; /* 0x18 Cap/Cmp Mode 1  (CC1S, OC1PE, OC1M) */
  volatile uint32_t CCER;  /* 0x20 Cap/Cmp Enable  (CC1E, CC1P) */
  volatile uint32_t CNT;   /* 0x24 Counter Value   (live 0..ARR) */
  volatile uint32_t PSC;   /* 0x28 Prescaler       (div = PSC + 1) */
  volatile uint32_t ARR;   /* 0x2C Auto-Reload     (period ceiling) */
  volatile uint32_t CCR1;  /* 0x34 Cap/Cmp Reg 1   (PWM duty / IC latch) */
} TIM_TypeDef;

#define TIM2_BASE   0x40000000UL
#define TIM2        ((TIM_TypeDef *)TIM2_BASE)

void tim2_init_and_run(void) {
  /* 1. Reset state: CNT=0, SR=0, CR1.CEN=0 */
  /* 2. Configure prescaler & auto-reload ceiling */
  TIM2->PSC   = psc_value;     /* ck_cnt = ck_psc / (PSC + 1) */
  TIM2->ARR   = arr_value;     /* Period boundary */

  /* 3. Set PWM duty threshold (or IC input channel) */
  TIM2->CCR1  = ccr1_value;
  TIM2->CCMR1 = ccmr1_value;   /* OC1M=110 (PWM1), 111 (PWM2), or CC1S=01 (IC) */
  TIM2->CCER  = TIM_CCER_CC1E; /* Enable CH1 pin */

  /* 4. Enable Update & Capture/Compare interrupts */
  TIM2->DIER  = TIM_DIER_UIE | TIM_DIER_CC1IE;

  /* 5. Start prescaler & counter (CR1.CEN = 1) */
  TIM2->CR1   = cr1_value;

  /* 6. Hardware counts CNT on every ck_cnt pulse */
  /* 7. PWM: ch1_pwm_o = (CNT < CCR1) [PWM1] or !(CNT < CCR1) [PWM2] */
  /* 8. UEV: Counter boundary sets SR.UIF = 1 -> irq_o = 1 */
  TIM2->SR   &= ~TIM_SR_UIF;   /* Clear UIF by writing 0 (RC_W0) */

  /* 9. IC: Rising edge latches CNT -> CCR1, sets CC1IF (or CC1OF if unread!) */
  uint32_t captured = TIM2->CCR1;  /* Reading CCR1 clears CC1IF */
}`;
