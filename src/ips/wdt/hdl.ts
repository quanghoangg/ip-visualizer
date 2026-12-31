import type { WdtHdlModuleId } from './ports';

export interface HdlModuleSource {
  id: WdtHdlModuleId;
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
 * Keeps highlights guaranteed to match actual source lines without brittle hardcoded indices.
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

export const WDT_HDL_MODULES: Record<WdtHdlModuleId, HdlModuleSource> = {
  wdt_top: {
    id: 'wdt_top',
    fileName: 'wdt_top.sv',
    title: 'wdt_top.sv (Top Integration)',
    code: `// Top-level Window Watchdog (STM32 WWDG-style) with APB1 Slave interface
module wdt_top (
  input  logic        pclk_i,
  input  logic        presetn_i,
  // APB1 Slave Interface
  input  logic        psel_i,
  input  logic        penable_i,
  input  logic        pwrite_i,
  input  logic [7:0]  paddr_i,
  input  logic [31:0] pwdata_i,
  output logic [31:0] prdata_o,
  output logic        pready_o,
  // Watchdog Interrupt & System Reset Outputs
  output logic        irq_ewi_o,
  output logic        wdt_rst_o
);
  logic [1:0] wdgtb_w;
  logic [6:0] w_thresh_w, load_t_w, t_curr_w;
  logic       wdga_w, ewi_w, feed_wr_w, ck_wdt_w;
  logic       hit_ewi_w, t6_fall_w, ewif_set_w;
  logic       early_fault_w, timeout_fault_w;

  assign pready_o = 1'b1; // Zero-wait-state APB1 slave

  wdt_regs u_regs (
    .pclk_i(pclk_i), .presetn_i(presetn_i),
    .psel_i(psel_i), .penable_i(penable_i), .pwrite_i(pwrite_i),
    .paddr_i(paddr_i), .pwdata_i(pwdata_i), .prdata_o(prdata_o),
    .wdgtb_o(wdgtb_w), .w_o(w_thresh_w), .ewi_o(ewi_w),
    .wdga_o(wdga_w), .feed_wr_o(feed_wr_w), .load_t_o(load_t_w),
    .t_curr_i(t_curr_w), .ewif_set_i(ewif_set_w)
  );

  wdt_prescaler u_prescaler (
    .pclk_i(pclk_i), .presetn_i(presetn_i),
    .en_i(wdga_w), .wdgtb_i(wdgtb_w),
    .ck_wdt_o(ck_wdt_w)
  );

  wdt_counter u_counter (
    .pclk_i(pclk_i), .presetn_i(presetn_i),
    .wdga_i(wdga_w), .ck_wdt_i(ck_wdt_w),
    .feed_wr_i(feed_wr_w), .load_t_i(load_t_w),
    .t_curr_o(t_curr_w), .hit_ewi_o(hit_ewi_w), .t6_fall_o(t6_fall_w)
  );

  wdt_window_chk u_window_chk (
    .pclk_i(pclk_i), .presetn_i(presetn_i),
    .wdga_i(wdga_w), .feed_wr_i(feed_wr_w),
    .t_curr_i(t_curr_w), .w_i(w_thresh_w),
    .hit_ewi_i(hit_ewi_w), .t6_fall_i(t6_fall_w), .ewi_i(ewi_w),
    .ewif_set_o(ewif_set_w), .early_fault_o(early_fault_w),
    .timeout_fault_o(timeout_fault_w), .irq_ewi_o(irq_ewi_o),
    .wdt_rst_o(wdt_rst_o)
  );
endmodule`,
  },

  wdt_regs: {
    id: 'wdt_regs',
    fileName: 'wdt_regs.sv',
    title: 'wdt_regs.sv (Register Bank)',
    code: `// STM32 WWDG Register Bank (CR=0x00, CFR=0x04, SR=0x08)
module wdt_regs (
  input  logic        pclk_i, presetn_i,
  input  logic        psel_i, penable_i, pwrite_i,
  input  logic [7:0]  paddr_i,
  input  logic [31:0] pwdata_i,
  output logic [31:0] prdata_o,
  output logic [1:0]  wdgtb_o,
  output logic [6:0]  w_o,
  output logic        ewi_o,
  output logic        wdga_o,
  output logic        feed_wr_o,
  output logic [6:0]  load_t_o,
  input  logic [6:0]  t_curr_i,
  input  logic        ewif_set_i
);
  localparam logic [7:0] ADDR_CR  = 8'h00;
  localparam logic [7:0] ADDR_CFR = 8'h04;
  localparam logic [7:0] ADDR_SR  = 8'h08;

  logic       wdga_q, wdga_d;
  logic [6:0] w_q, w_d, load_t_q;
  logic [1:0] wdgtb_q, wdgtb_d;
  logic       ewi_q, ewi_d;
  logic       ewif_q, ewif_d;
  logic       feed_wr_q;

  wire apb_wr = psel_i & penable_i & pwrite_i;

  always_comb begin
    wdga_d  = wdga_q;
    w_d     = w_q;
    wdgtb_d = wdgtb_q;
    ewi_d   = ewi_q;
    ewif_d  = ewif_q | ewif_set_i;

    if (apb_wr) begin
      case (paddr_i)
        ADDR_CR:  wdga_d = wdga_q | pwdata_i[7]; // WDGA latches high until reset
        ADDR_CFR: begin
          w_d     = pwdata_i[6:0];
          wdgtb_d = pwdata_i[8:7];
          ewi_d   = pwdata_i[9];
        end
        ADDR_SR:  if (!pwdata_i[0]) ewif_d = 1'b0; // RC_W0 clear EWIF
        default: ;
      endcase
    end
  end

  always_ff @(posedge pclk_i or negedge presetn_i) begin
    if (!presetn_i) begin
      wdga_q    <= 1'b0;
      w_q       <= 7'h7F;
      wdgtb_q   <= 2'd0;
      ewi_q     <= 1'b0;
      ewif_q    <= 1'b0;
      load_t_q  <= 7'h7F;
      feed_wr_q <= 1'b0;
    end else begin
      wdga_q    <= wdga_d;
      w_q       <= w_d;
      wdgtb_q   <= wdgtb_d;
      ewi_q     <= ewi_d;
      ewif_q    <= ewif_d;
      feed_wr_q <= apb_wr && (paddr_i == ADDR_CR);
      if (apb_wr && (paddr_i == ADDR_CR))
        load_t_q <= pwdata_i[6:0];
    end
  end

  assign wdgtb_o   = wdgtb_q;
  assign w_o       = w_q;
  assign ewi_o     = ewi_q;
  assign wdga_o    = wdga_q;
  assign feed_wr_o = feed_wr_q;
  assign load_t_o  = load_t_q;

  always_comb begin
    case (paddr_i)
      ADDR_CR:  prdata_o = {24'd0, wdga_q, t_curr_i};
      ADDR_CFR: prdata_o = {22'd0, ewi_q, wdgtb_q, w_q};
      ADDR_SR:  prdata_o = {31'd0, ewif_q};
      default:  prdata_o = 32'd0;
    endcase
  end
endmodule`,
  },

  wdt_prescaler: {
    id: 'wdt_prescaler',
    fileName: 'wdt_prescaler.sv',
    title: 'wdt_prescaler.sv (WDGTB Divider)',
    code: `// Programmable Watchdog Prescaler (divides pclk_i by 1, 2, 4, or 8)
module wdt_prescaler (
  input  logic       pclk_i,
  input  logic       presetn_i,
  input  logic       en_i,      // From CR.WDGA
  input  logic [1:0] wdgtb_i,   // From CFR.WDGTB[8:7]
  output logic       ck_wdt_o   // Single-cycle count enable pulse
);
  logic [2:0] div_limit_w;
  logic [2:0] psc_cnt_q, psc_cnt_d;

  always_comb begin
    case (wdgtb_i)
      2'b00:   div_limit_w = 3'd0; // ÷1
      2'b01:   div_limit_w = 3'd1; // ÷2
      2'b10:   div_limit_w = 3'd3; // ÷4
      default: div_limit_w = 3'd7; // ÷8
    endcase
  end

  assign ck_wdt_o = en_i && (psc_cnt_q == div_limit_w);

  always_comb begin
    if (!en_i || psc_cnt_q >= div_limit_w)
      psc_cnt_d = 3'd0;
    else
      psc_cnt_d = psc_cnt_q + 3'd1;
  end

  always_ff @(posedge pclk_i or negedge presetn_i) begin
    if (!presetn_i) psc_cnt_q <= 3'd0;
    else            psc_cnt_q <= psc_cnt_d;
  end
endmodule`,
  },

  wdt_counter: {
    id: 'wdt_counter',
    fileName: 'wdt_counter.sv',
    title: 'wdt_counter.sv (7-bit Downcounter)',
    code: `// 7-bit Window Watchdog Downcounter (CR.T[6:0])
module wdt_counter (
  input  logic       pclk_i,
  input  logic       presetn_i,
  input  logic       wdga_i,
  input  logic       ck_wdt_i,
  input  logic       feed_wr_i,
  input  logic [6:0] load_t_i,
  output logic [6:0] t_curr_o,
  output logic       hit_ewi_o,  // High when T == 0x40
  output logic       t6_fall_o   // High on 0x40 -> 0x3F transition (T[6]: 1->0)
);
  localparam logic [6:0] T_RESET_VAL = 7'h7F;
  localparam logic [6:0] T_EWI_VAL   = 7'h40;

  logic [6:0] t_q, t_d;
  logic       t6_prev_q;

  always_comb begin
    t_d = t_q;
    if (feed_wr_i)
      t_d = load_t_i;            // CPU reload ("feed dog")
    else if (wdga_i && ck_wdt_i)
      t_d = t_q - 7'd1;          // Decrement on prescaled tick
  end

  always_ff @(posedge pclk_i or negedge presetn_i) begin
    if (!presetn_i) begin
      t_q       <= T_RESET_VAL;
      t6_prev_q <= 1'b1;
    end else begin
      t_q       <= t_d;
      t6_prev_q <= t_q[6];
    end
  end

  assign t_curr_o  = t_q;
  assign hit_ewi_o = wdga_i && (t_q == T_EWI_VAL);
  assign t6_fall_o = wdga_i && (t6_prev_q && !t_q[6]); // 0x40 -> 0x3F
endmodule`,
  },

  wdt_window_chk: {
    id: 'wdt_window_chk',
    fileName: 'wdt_window_chk.sv',
    title: 'wdt_window_chk.sv (Window Guard & Reset)',
    code: `// Window Comparator, Early Wakeup IRQ & System Reset Generator
module wdt_window_chk (
  input  logic       pclk_i,
  input  logic       presetn_i,
  input  logic       wdga_i,
  input  logic       feed_wr_i,
  input  logic [6:0] t_curr_i,
  input  logic [6:0] w_i,
  input  logic       hit_ewi_i,
  input  logic       t6_fall_i,
  input  logic       ewi_i,
  output logic       ewif_set_o,
  output logic       early_fault_o,
  output logic       timeout_fault_o,
  output logic       irq_ewi_o,
  output logic       wdt_rst_o
);
  logic early_fault_q, timeout_fault_q;
  logic early_hit_w, timeout_hit_w;

  // Safe feed window is [0x40 .. W]; refreshing while T > W causes immediate reset!
  assign early_hit_w   = wdga_i && feed_wr_i && (t_curr_i > w_i);
  assign timeout_hit_w = wdga_i && t6_fall_i;

  always_ff @(posedge pclk_i or negedge presetn_i) begin
    if (!presetn_i) begin
      early_fault_q   <= 1'b0;
      timeout_fault_q <= 1'b0;
    end else begin
      if (early_hit_w)   early_fault_q   <= 1'b1;
      if (timeout_hit_w) timeout_fault_q <= 1'b1;
    end
  end

  assign ewif_set_o      = hit_ewi_i;
  assign early_fault_o   = early_fault_q | early_hit_w;
  assign timeout_fault_o = timeout_fault_q | timeout_hit_w;
  assign irq_ewi_o       = ewi_i && hit_ewi_i;
  assign wdt_rst_o       = early_fault_o | timeout_fault_o;
endmodule`,
  },
};

export const C_DRIVER_CODE = `// STM32 / CMSIS-style Window Watchdog (WWDG) Register Map
typedef struct {
  volatile uint32_t CR;   /* 0x00 Control Reg       (WDGA[7], T[6:0], reset 0x7F) */
  volatile uint32_t CFR;  /* 0x04 Config Reg        (EWI[9], WDGTB[8:7], W[6:0]) */
  volatile uint32_t SR;   /* 0x08 Status Reg        (EWIF[0] RC_W0) */
} WWDG_TypeDef;

#define WWDG_BASE  0x40002C00UL
#define WWDG       ((WWDG_TypeDef *)WWDG_BASE)

void wwdg_init_and_service(uint8_t init_t, uint8_t win_w, uint8_t wdgtb) {
  /* 1. Reset state: CR=0x7F (WDGA=0), CFR=0x7F, SR=0x00 */
  /* 2. Configure Window threshold W[6:0], Prescaler WDGTB & EWI */
  WWDG->CFR = (ewi_en << 9) | ((wdgtb & 0x3) << 7) | (win_w & 0x7F);

  /* 3. Load initial counter T[6:0] and set WDGA=1 (irreversible!) */
  WWDG->CR = 0x80U | (init_t & 0x7F);

  /* 4. Hardware prescaler divides pclk_wdt -> ck_wdt; T decrements */
  /* 5a. Safe refresh: wait until 0x40 <= T <= W, then reload CR.T */
  WWDG->CR = 0x80U | (init_t & 0x7F);  /* Reloads cleanly, NO reset */

  /* 5b. FAULT (early feed): writing CR while T > W -> wdt_rst_o = 1! */
  /* 6.  If CPU hangs: at T == 0x40, SR.EWIF = 1 -> irq_ewi_o = EWI */
  /* 7.  Next ck_wdt: 0x40 -> 0x3F (T[6]: 1->0) -> wdt_rst_o = 1! */
}`;
