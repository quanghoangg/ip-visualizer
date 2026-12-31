import type { GpioHdlModuleId } from './ports';

export interface HdlModuleSource {
  id: GpioHdlModuleId;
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

export const GPIO_HDL_MODULES: Record<GpioHdlModuleId, HdlModuleSource> = {
  gpio_top: {
    id: 'gpio_top',
    fileName: 'gpio_top.sv',
    title: 'gpio_top.sv (Top Integration)',
    code: `// Top-level GPIO Port A (PA0..PA7) on AHB1 Bus
module gpio_top (
  input  logic        hclk_i,
  input  logic        hresetn_i,
  // AHB-Lite Slave Interface
  input  logic        hsel_i,
  input  logic        hwrite_i,
  input  logic [1:0]  htrans_i,
  input  logic [7:0]  haddr_i,
  input  logic [31:0] hwdata_i,
  output logic [31:0] hrdata_o,
  output logic        hready_o,
  // Bidirectional Pad Interface (PA0..PA7)
  inout  tri   [7:0]  pad_io
);
  logic [15:0] moder_w, pupdr_w;
  logic [7:0]  otyper_w, odr_w, odr_bsrr_w, idr_sync_w;
  logic [7:0]  bs_prio_hit_w, pmos_on_w, nmos_on_w, pad_in_w;
  logic        bsrr_we_w, lock_active_w;

  assign hready_o = 1'b1; // Zero-wait-state AHB1 GPIO slave

  gpio_bsrr_logic u_bsrr (
    .bsrr_wr_en_i      (bsrr_we_w),
    .bsrr_wdata_i      (hwdata_i),
    .odr_curr_i        (odr_w),
    .odr_next_o        (odr_bsrr_w),
    .bs_priority_hit_o (bs_prio_hit_w)
  );

  gpio_regs u_regs (
    .hclk_i          (hclk_i),      .hresetn_i     (hresetn_i),
    .hsel_i          (hsel_i),      .hwrite_i      (hwrite_i),
    .htrans_i        (htrans_i),    .haddr_i       (haddr_i),
    .hwdata_i        (hwdata_i),    .hrdata_o      (hrdata_o),
    .odr_bsrr_next_i (odr_bsrr_w),  .bsrr_we_o     (bsrr_we_w),
    .idr_sync_i      (idr_sync_w),  .moder_o       (moder_w),
    .otyper_o        (otyper_w),    .pupdr_o       (pupdr_w),
    .odr_o           (odr_w),       .lock_active_o (lock_active_w)
  );

  genvar g;
  generate
    for (g = 0; g < 8; g++) begin : gen_pad
      gpio_pad_driver u_pad (
        .mode_i    (moder_w[g*2 +: 2]),
        .ot_i      (otyper_w[g]),
        .pupd_i    (pupdr_w[g*2 +: 2]),
        .odr_i     (odr_w[g]),
        .pmos_on_o (pmos_on_w[g]),
        .nmos_on_o (nmos_on_w[g]),
        .pad_io    (pad_io[g])
      );
      assign pad_in_w[g] = pad_io[g];
    end
  endgenerate

  gpio_input_sync u_sync (
    .hclk_i     (hclk_i),
    .hresetn_i  (hresetn_i),
    .pad_in_i   (pad_in_w),
    .idr_sync_o (idr_sync_w)
  );
endmodule`,
  },

  gpio_regs: {
    id: 'gpio_regs',
    fileName: 'gpio_regs.sv',
    title: 'gpio_regs.sv (Register Bank & LCKR FSM)',
    code: `// STM32-style GPIO Register Bank (MODER, OTYPER, PUPDR, IDR, ODR, BSRR, LCKR)
module gpio_regs (
  input  logic        hclk_i, hresetn_i,
  input  logic        hsel_i, hwrite_i,
  input  logic [1:0]  htrans_i,
  input  logic [7:0]  haddr_i,
  input  logic [31:0] hwdata_i,
  output logic [31:0] hrdata_o,
  input  logic [7:0]  odr_bsrr_next_i,
  output logic        bsrr_we_o,
  input  logic [7:0]  idr_sync_i,
  output logic [15:0] moder_o, pupdr_o,
  output logic [7:0]  otyper_o, odr_o,
  output logic        lock_active_o
);
  localparam logic [7:0] ADDR_MODER  = 8'h00;
  localparam logic [7:0] ADDR_OTYPER = 8'h04;
  localparam logic [7:0] ADDR_PUPDR  = 8'h0C;
  localparam logic [7:0] ADDR_IDR    = 8'h10;
  localparam logic [7:0] ADDR_ODR    = 8'h14;
  localparam logic [7:0] ADDR_BSRR   = 8'h18;
  localparam logic [7:0] ADDR_LCKR   = 8'h1C;

  typedef enum logic [2:0] {
    LCK_IDLE, LCK_WR1, LCK_WR0, LCK_WR1_AGAIN, LCK_LOCKED
  } lck_state_e;

  logic [15:0] moder_q, pupdr_q;
  logic [7:0]  otyper_q, odr_q, lck_mask_q;
  lck_state_e  lck_state_q;

  wire ahb_valid = hsel_i & htrans_i[1];
  wire ahb_wr    = ahb_valid & hwrite_i;
  wire ahb_rd    = ahb_valid & ~hwrite_i;
  assign bsrr_we_o     = ahb_wr & (haddr_i == ADDR_BSRR);
  assign lock_active_o = (lck_state_q == LCK_LOCKED);

  always_ff @(posedge hclk_i or negedge hresetn_i) begin
    if (!hresetn_i) begin
      moder_q <= '0; otyper_q <= '0; pupdr_q <= '0;
      odr_q   <= '0; lck_mask_q <= '0; lck_state_q <= LCK_IDLE;
    end else begin
      // Register Writes (AHB1)
      if (ahb_wr) begin
        case (haddr_i)
          ADDR_MODER: begin
            // Hardware ignores writes to pins locked by LCKR
            for (int i = 0; i < 8; i++) begin
              if (!(lock_active_o && lck_mask_q[i]))
                moder_q[i*2 +: 2] <= hwdata_i[i*2 +: 2];
            end
          end
          ADDR_OTYPER: otyper_q <= hwdata_i[7:0];
          ADDR_PUPDR:  pupdr_q  <= hwdata_i[15:0];
          ADDR_ODR:    odr_q    <= hwdata_i[7:0];      // Direct/RMW write
          ADDR_BSRR:   odr_q    <= odr_bsrr_next_i;    // Single-cycle atomic!
          ADDR_LCKR: if (!lock_active_o) begin
            // 4-step key sequence: WR LCKK=1 -> WR LCKK=0 -> WR LCKK=1 -> RD
            if (lck_state_q == LCK_IDLE && hwdata_i[16]) begin
              lck_mask_q  <= hwdata_i[7:0];
              lck_state_q <= LCK_WR1;
            end else if (lck_state_q == LCK_WR1 && !hwdata_i[16]) begin
              lck_state_q <= LCK_WR0;
            end else if (lck_state_q == LCK_WR0 && hwdata_i[16]) begin
              lck_state_q <= LCK_WR1_AGAIN;
            end else begin
              lck_state_q <= LCK_IDLE;
            end
          end
          default: ;
        endcase
      end
      // Step 4: Read LCKR completes the hardware lock
      if (ahb_rd && haddr_i == ADDR_LCKR && lck_state_q == LCK_WR1_AGAIN)
        lck_state_q <= LCK_LOCKED;
    end
  end

  assign {moder_o, otyper_o, pupdr_o, odr_o} = {moder_q, otyper_q, pupdr_q, odr_q};
  always_comb begin
    case (haddr_i)
      ADDR_MODER:  hrdata_o = {16'd0, moder_q};
      ADDR_OTYPER: hrdata_o = {24'd0, otyper_q};
      ADDR_PUPDR:  hrdata_o = {16'd0, pupdr_q};
      ADDR_IDR:    hrdata_o = {24'd0, idr_sync_i}; // Synchronized pad input
      ADDR_ODR:    hrdata_o = {24'd0, odr_q};
      ADDR_BSRR:   hrdata_o = 32'd0;               // Write-only register
      ADDR_LCKR:   hrdata_o = {15'd0, lock_active_o, 8'd0, lck_mask_q};
      default:     hrdata_o = 32'd0;
    endcase
  end
endmodule`,
  },

  gpio_bsrr_logic: {
    id: 'gpio_bsrr_logic',
    fileName: 'gpio_bsrr_logic.sv',
    title: 'gpio_bsrr_logic.sv (Atomic Bit Set/Reset)',
    code: `// Single-cycle Atomic BSRR Combinational Logic (BS priority over BR)
module gpio_bsrr_logic (
  input  logic        bsrr_wr_en_i,
  input  logic [31:0] bsrr_wdata_i,      // [23:16] BR, [7:0] BS
  input  logic [7:0]  odr_curr_i,        // Current ODR register state
  output logic [7:0]  odr_next_o,        // Atomic next ODR value
  output logic [7:0]  bs_priority_hit_o  // High where BS[n] & BR[n] both set
);
  logic [7:0] bs_mask_w;
  logic [7:0] br_mask_w;

  assign bs_mask_w = bsrr_wdata_i[7:0];
  assign br_mask_w = bsrr_wdata_i[23:16];

  // Detect simultaneous BS[n]=1 and BR[n]=1 conflict
  assign bs_priority_hit_o = bsrr_wr_en_i ? (bs_mask_w & br_mask_w) : 8'd0;

  // Apply BR first (~br_mask_w), then BS (| bs_mask_w) so BS always wins!
  always_comb begin
    if (bsrr_wr_en_i)
      odr_next_o = (odr_curr_i & ~br_mask_w) | bs_mask_w;
    else
      odr_next_o = odr_curr_i;
  end
endmodule`,
  },

  gpio_pad_driver: {
    id: 'gpio_pad_driver',
    fileName: 'gpio_pad_driver.sv',
    title: 'gpio_pad_driver.sv (MOSFET & Pull Stage)',
    code: `// GPIO Output Buffer: P-MOS / N-MOS Stage + Pull-Up / Pull-Down Resistors
module gpio_pad_driver (
  input  logic [1:0] mode_i,    // 00=Input, 01=Output, 10=AF, 11=Analog
  input  logic       ot_i,      // 0=Push-Pull, 1=Open-Drain
  input  logic [1:0] pupd_i,    // 00=None, 01=Pull-Up, 10=Pull-Down
  input  logic       odr_i,     // Output latch bit
  output logic       pmos_on_o, // High-side P-MOS (pulls to VDD)
  output logic       nmos_on_o, // Low-side N-MOS (pulls to GND)
  inout  tri         pad_io     // External physical pin
);
  localparam logic [1:0] MODE_OUT  = 2'b01;
  localparam logic [1:0] PUPD_UP   = 2'b01;
  localparam logic [1:0] PUPD_DOWN = 2'b10;

  // Only drive MOSFETs when MODER == Output (2'b01)
  wire is_output_w = (mode_i == MODE_OUT);

  // Push-Pull (ot_i=0): ODR=1 turns P-MOS ON, ODR=0 turns N-MOS ON
  // Open-Drain (ot_i=1): P-MOS is ALWAYS OFF; ODR=1 leaves pad Hi-Z
  assign pmos_on_o = is_output_w & (~ot_i) & odr_i;
  assign nmos_on_o = is_output_w & (~odr_i);

  // Weak internal pull resistors (active when driver is Hi-Z / Input)
  assign (weak1, weak0) pad_io = (pupd_i == PUPD_UP)   ? 1'b1 :
                                 (pupd_i == PUPD_DOWN) ? 1'b0 : 1'bz;

  // Strong active MOSFET drive overrides weak pulls
  assign pad_io = pmos_on_o ? 1'b1 :
                  nmos_on_o ? 1'b0 : 1'bz;
endmodule`,
  },

  gpio_input_sync: {
    id: 'gpio_input_sync',
    fileName: 'gpio_input_sync.sv',
    title: 'gpio_input_sync.sv (Schmitt & 2-FF Sync)',
    code: `// Schmitt Trigger + 2-FF CDC Synchronizer feeding IDR (0x10)
module gpio_input_sync (
  input  logic       hclk_i,
  input  logic       hresetn_i,
  input  logic [7:0] pad_in_i,     // Asynchronous external pad levels
  output logic [7:0] sync_ff1_o,
  output logic [7:0] sync_ff2_o,
  output logic [7:0] idr_sync_o    // Synchronized input register value
);
  logic [7:0] schmitt_w;
  logic [7:0] sync_ff1_q;
  logic [7:0] sync_ff2_q;

  // Schmitt Trigger stage provides hysteresis noise immunity
  assign schmitt_w = pad_in_i;

  // 2-FF Synchronizer resolves metastability (2 HCLK latency)
  always_ff @(posedge hclk_i or negedge hresetn_i) begin
    if (!hresetn_i) begin
      sync_ff1_q <= 8'd0;
      sync_ff2_q <= 8'd0;
    end else begin
      sync_ff1_q <= schmitt_w;  // Stage 1: sample external pad
      sync_ff2_q <= sync_ff1_q; // Stage 2: stable synchronized bit
    end
  end

  assign sync_ff1_o = sync_ff1_q;
  assign sync_ff2_o = sync_ff2_q;
  assign idr_sync_o = sync_ff2_q; // Connects directly to GPIOA->IDR
endmodule`,
  },
};

export const C_DRIVER_CODE = `// STM32 / CMSIS-style GPIOA Register Map (AHB1)
typedef struct {
  volatile uint32_t MODER;   /* 0x00 Mode Register        (2-bit/pin) */
  volatile uint32_t OTYPER;  /* 0x04 Output Type          (0=PP, 1=OD) */
  volatile uint32_t OSPEEDR; /* 0x08 Output Speed         (reserved in sim) */
  volatile uint32_t PUPDR;   /* 0x0C Pull-Up / Pull-Down  (2-bit/pin) */
  volatile uint32_t IDR;     /* 0x10 Input Data Reg  (RO, 2-FF synced) */
  volatile uint32_t ODR;     /* 0x14 Output Data Reg (RW) */
  volatile uint32_t BSRR;    /* 0x18 Bit Set/Reset   (WO, atomic 1-cycle) */
  volatile uint32_t LCKR;    /* 0x1C Config Lock Reg (LCKK[16] 4-step) */
} GPIO_TypeDef;

#define GPIOA_BASE  0x40020000UL
#define GPIOA       ((GPIO_TypeDef *)GPIOA_BASE)

void gpio_configure_and_drive(uint8_t pin) {
  /* 1. Configure pin mode in MODER (00=Input, 01=Output) */
  GPIOA->MODER = (GPIOA->MODER & ~(3U << (pin * 2))) | (mode << (pin * 2));

  /* 2. Configure output type (OTYPER) and pull resistors (PUPDR) */
  GPIOA->OTYPER = (GPIOA->OTYPER & ~(1U << pin)) | (ot << pin);
  GPIOA->PUPDR  = (GPIOA->PUPDR & ~(3U << (pin * 2))) | (pull << (pin * 2));

  /* 3a. Atomic single-cycle SET / RESET via BSRR (ISR-safe!) */
  GPIOA->BSRR = (1U << pin);          /* Set pin HIGH (BS[7:0]) */
  GPIOA->BSRR = (1U << (pin + 16));   /* Reset pin LOW (BR[23:16]) */
  GPIOA->BSRR = (1U << pin) | (1U << (pin + 16)); /* BS priority over BR */

  /* 3b. Unsafe RMW on ODR (vulnerable to ISR preemption!) */
  uint32_t tmp = GPIOA->ODR;          /* Read current ODR */
  /* <--- ISR preempts here & modifies another pin via BSRR! ---> */
  GPIOA->ODR = tmp | (1U << pin);     /* Stale write OVERWRITES ISR pin! */

  /* 4. Input path: External Pad -> Schmitt -> 2-FF Sync -> IDR */
  uint32_t in_val = (GPIOA->IDR >> pin) & 1U;

  /* 5. Hardware lock sequence on LCKR (LCKK[16]: 1 -> 0 -> 1 -> read) */
  GPIOA->LCKR = (1U << 16) | (1U << pin); /* Step 1: write LCKK=1 */
  GPIOA->LCKR = (0U << 16) | (1U << pin); /* Step 2: write LCKK=0 */
  GPIOA->LCKR = (1U << 16) | (1U << pin); /* Step 3: write LCKK=1 */
  (void)GPIOA->LCKR;                      /* Step 4: read locks MODER */
  GPIOA->MODER = attempt_val;             /* BLOCKED by hardware! */
}`;
