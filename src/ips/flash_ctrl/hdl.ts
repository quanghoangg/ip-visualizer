import type { FlashHdlModuleId } from './ports';

export interface HdlModuleSource {
  id: FlashHdlModuleId;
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
 * Keeps highlights guaranteed to match actual source text without hardcoded line numbers.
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

export const FLASH_HDL_MODULES: Record<FlashHdlModuleId, HdlModuleSource> = {
  flash_top: {
    id: 'flash_top',
    fileName: 'flash_top.sv',
    title: 'flash_top.sv (Top Integration)',
    code: `// Top-level NOR Flash Controller with AHB-Lite Slave interface
module flash_top (
  input  logic        hclk_i,
  input  logic        hresetn_i,
  // AHB-Lite Slave Interface
  input  logic        hsel_i,
  input  logic [1:0]  htrans_i,
  input  logic        hwrite_i,
  input  logic [31:0] haddr_i,
  input  logic [31:0] hwdata_i,
  output logic [31:0] hrdata_o,
  output logic        hready_o,
  // Interrupt Output
  output logic        irq_o
);
  logic        reg_sel_w, mem_sel_w;
  logic        key_wr_w, relock_w, locked_w;
  logic [31:0] key_wdata_w, reg_rdata_w, arr_rdata_w;
  logic [1:0]  unlock_state_w, sector_w;
  logic [2:0]  latency_w;
  logic [3:0]  nwrp_w;
  logic        cmd_erase_w, cmd_prog_w;
  logic        bsy_w, eop_w, wrperr_w, pgperr_w;
  logic        hv_pump_en_w, arr_erase_w, arr_prog_w, rd_stall_w;
  logic [31:0] old_word_w, prog_word_w;

  assign reg_sel_w = hsel_i & htrans_i[1] & (haddr_i[31:12] == 20'h40023);
  assign mem_sel_w = hsel_i & htrans_i[1] & (haddr_i[31:20] == 12'h080);
  assign hready_o  = ~(bsy_w | rd_stall_w);
  assign hrdata_o  = mem_sel_w ? arr_rdata_w : reg_rdata_w;

  flash_regs u_regs (
    .hclk_i(hclk_i), .hresetn_i(hresetn_i),
    .reg_sel_i(reg_sel_w), .hwrite_i(hwrite_i),
    .reg_addr_i(haddr_i[7:0]), .hwdata_i(hwdata_i), .prdata_o(reg_rdata_w),
    .locked_i(locked_w), .key_wr_o(key_wr_w), .key_wdata_o(key_wdata_w),
    .relock_o(relock_w), .latency_o(latency_w), .nwrp_o(nwrp_w),
    .sector_o(sector_w), .cmd_erase_o(cmd_erase_w), .cmd_prog_o(cmd_prog_w),
    .bsy_i(bsy_w), .eop_i(eop_w), .wrperr_i(wrperr_w), .pgperr_i(pgperr_w),
    .irq_o(irq_o)
  );

  flash_unlock_fsm u_unlock (
    .hclk_i(hclk_i), .hresetn_i(hresetn_i),
    .key_wr_i(key_wr_w), .key_wdata_i(key_wdata_w), .relock_i(relock_w),
    .locked_o(locked_w), .state_o(unlock_state_w)
  );

  flash_prog_fsm u_prog (
    .hclk_i(hclk_i), .hresetn_i(hresetn_i),
    .locked_i(locked_w), .cmd_erase_i(cmd_erase_w), .cmd_prog_i(cmd_prog_w),
    .sector_i(sector_w), .nwrp_i(nwrp_w),
    .old_word_i(old_word_w), .prog_word_i(hwdata_i),
    .hv_pump_en_o(hv_pump_en_w), .bsy_o(bsy_w), .eop_o(eop_w),
    .wrperr_o(wrperr_w), .pgperr_o(pgperr_w),
    .arr_erase_o(arr_erase_w), .arr_prog_o(arr_prog_w), .prog_word_o(prog_word_w)
  );

  flash_array_model u_array (
    .hclk_i(hclk_i), .hresetn_i(hresetn_i),
    .latency_i(latency_w), .rd_req_i(mem_sel_w & ~hwrite_i),
    .sector_i(haddr_i[15:14]), .arr_erase_i(arr_erase_w),
    .arr_prog_i(arr_prog_w), .prog_word_i(prog_word_w),
    .old_word_o(old_word_w), .rd_data_o(arr_rdata_w), .rd_stall_o(rd_stall_w)
  );
endmodule`,
  },

  flash_regs: {
    id: 'flash_regs',
    fileName: 'flash_regs.sv',
    title: 'flash_regs.sv (Register Bank)',
    code: `// STM32F4-style Flash Register Bank (ACR, KEYR, SR, CR, OPTCR)
module flash_regs (
  input  logic        hclk_i, hresetn_i,
  input  logic        reg_sel_i, hwrite_i,
  input  logic [7:0]  reg_addr_i,
  input  logic [31:0] hwdata_i,
  output logic [31:0] prdata_o,
  input  logic        locked_i,
  output logic        key_wr_o, relock_o,
  output logic [31:0] key_wdata_o,
  output logic [2:0]  latency_o,
  output logic [3:0]  nwrp_o,
  output logic [1:0]  sector_o,
  output logic        cmd_erase_o, cmd_prog_o,
  input  logic        bsy_i, eop_i, wrperr_i, pgperr_i,
  output logic        irq_o
);
  localparam logic [7:0] ADDR_ACR   = 8'h00;
  localparam logic [7:0] ADDR_KEYR  = 8'h04;
  localparam logic [7:0] ADDR_SR    = 8'h0C;
  localparam logic [7:0] ADDR_CR    = 8'h10;
  localparam logic [7:0] ADDR_OPTCR = 8'h14;

  logic [31:0] acr_q, cr_q, optcr_q;
  logic        eop_q, operr_q, wrperr_q, pgaerr_q, pgperr_q;

  assign key_wr_o    = reg_sel_i & hwrite_i & (reg_addr_i == ADDR_KEYR);
  assign key_wdata_o = hwdata_i;
  assign relock_o    = reg_sel_i & hwrite_i & (reg_addr_i == ADDR_CR) & hwdata_i[31];
  assign latency_o   = acr_q[2:0];
  assign nwrp_o      = optcr_q[19:16];
  assign sector_o    = cr_q[4:3];
  assign cmd_erase_o = ~locked_i & cr_q[1] & cr_q[16];
  assign cmd_prog_o  = ~locked_i & cr_q[0];

  always_ff @(posedge hclk_i or negedge hresetn_i) begin
    if (!hresetn_i) begin
      acr_q   <= 32'h0000_0000;
      cr_q    <= 32'h8000_0000; // LOCK=1 after reset
      optcr_q <= 32'h000E_0000; // nWRP=0xE: Sector 0 protected
      eop_q <= 1'b0; operr_q <= 1'b0; wrperr_q <= 1'b0;
      pgaerr_q <= 1'b0; pgperr_q <= 1'b0;
    end else begin
      // Hardware flag pulses from flash_prog_fsm
      if (eop_i)    eop_q    <= 1'b1;
      if (wrperr_i) wrperr_q <= 1'b1;
      if (pgperr_i) pgperr_q <= 1'b1;
      // Clear STRT once erase finishes
      if (eop_i || wrperr_i) cr_q[16] <= 1'b0;
      // Keep CR.LOCK mirrored from unlock FSM
      cr_q[31] <= locked_i;

      if (reg_sel_i && hwrite_i) begin
        case (reg_addr_i)
          ADDR_ACR: acr_q <= hwdata_i;
          ADDR_SR: begin
            // RC_W1: writing 1 clears sticky status flags
            if (hwdata_i[0]) eop_q    <= 1'b0;
            if (hwdata_i[1]) operr_q  <= 1'b0;
            if (hwdata_i[4]) wrperr_q <= 1'b0;
            if (hwdata_i[5]) pgaerr_q <= 1'b0;
            if (hwdata_i[6]) pgperr_q <= 1'b0;
          end
          ADDR_CR: if (!locked_i) cr_q[30:0] <= hwdata_i[30:0];
          ADDR_OPTCR: if (!locked_i) optcr_q <= hwdata_i;
          default: ;
        endcase
      end
    end
  end

  assign irq_o = (cr_q[24] & eop_q) | (cr_q[25] & (operr_q | wrperr_q | pgaerr_q | pgperr_q));
  always_comb begin
    case (reg_addr_i)
      ADDR_ACR:   prdata_o = acr_q;
      ADDR_KEYR:  prdata_o = 32'h0000_0000; // WO register reads as 0
      ADDR_SR:    prdata_o = {15'd0, bsy_i, 9'd0, pgperr_q, pgaerr_q, wrperr_q, 2'd0, operr_q, eop_q};
      ADDR_CR:    prdata_o = {locked_i, cr_q[30:0]};
      ADDR_OPTCR: prdata_o = optcr_q;
      default:    prdata_o = 32'h0000_0000;
    endcase
  end
endmodule`,
  },

  flash_unlock_fsm: {
    id: 'flash_unlock_fsm',
    fileName: 'flash_unlock_fsm.sv',
    title: 'flash_unlock_fsm.sv (2-Key Guard)',
    code: `// Two-step KEYR unlock guard FSM with permanent HARD_LOCK until reset
module flash_unlock_fsm (
  input  logic        hclk_i,
  input  logic        hresetn_i,
  input  logic        key_wr_i,
  input  logic [31:0] key_wdata_i,
  input  logic        relock_i,
  output logic        locked_o,
  output logic [1:0]  state_o
);
  localparam logic [31:0] KEY1 = 32'h4567_0123;
  localparam logic [31:0] KEY2 = 32'hCDEF_89AB;

  typedef enum logic [1:0] {
    ST_LOCKED    = 2'd0,
    ST_KEY1_OK   = 2'd1,
    ST_UNLOCKED  = 2'd2,
    ST_HARD_LOCK = 2'd3
  } unlock_state_e;

  unlock_state_e state_q, state_d;

  always_comb begin
    state_d = state_q;
    case (state_q)
      ST_LOCKED: begin
        if (key_wr_i)
          state_d = (key_wdata_i == KEY1) ? ST_KEY1_OK : ST_HARD_LOCK;
      end
      ST_KEY1_OK: begin
        if (key_wr_i)
          state_d = (key_wdata_i == KEY2) ? ST_UNLOCKED : ST_HARD_LOCK;
      end
      ST_UNLOCKED: begin
        if (relock_i) state_d = ST_LOCKED;
      end
      ST_HARD_LOCK: begin
        state_d = ST_HARD_LOCK; // Latched until system reset!
      end
      default: state_d = ST_LOCKED;
    endcase
  end

  always_ff @(posedge hclk_i or negedge hresetn_i) begin
    if (!hresetn_i) state_q <= ST_LOCKED;
    else            state_q <= state_d;
  end

  assign locked_o = (state_q != ST_UNLOCKED);
  assign state_o  = state_q;
endmodule`,
  },

  flash_prog_fsm: {
    id: 'flash_prog_fsm',
    fileName: 'flash_prog_fsm.sv',
    title: 'flash_prog_fsm.sv (Erase/Program & HV Pump)',
    code: `// Flash Erase & Program FSM with nWRP guard and NOR 1->0 rule check
module flash_prog_fsm (
  input  logic        hclk_i, hresetn_i,
  input  logic        locked_i, cmd_erase_i, cmd_prog_i,
  input  logic [1:0]  sector_i,
  input  logic [3:0]  nwrp_i,
  input  logic [31:0] old_word_i, prog_word_i,
  output logic        hv_pump_en_o, bsy_o, eop_o,
  output logic        wrperr_o, pgperr_o,
  output logic        arr_erase_o, arr_prog_o,
  output logic [31:0] prog_word_o
);
  typedef enum logic [2:0] {
    ST_IDLE, ST_ERASE_PUMP, ST_PROG_PULSE, ST_EOP, ST_ERR_ABORT
  } prog_state_e;

  prog_state_e state_q;
  logic [3:0]  cnt_q;
  wire sector_protected = ~nwrp_i[sector_i];
  wire illegal_0to1     = ((old_word_i & prog_word_i) != prog_word_i);

  assign bsy_o        = (state_q == ST_ERASE_PUMP) || (state_q == ST_PROG_PULSE);
  assign hv_pump_en_o = bsy_o;
  assign prog_word_o  = prog_word_i;

  always_ff @(posedge hclk_i or negedge hresetn_i) begin
    if (!hresetn_i) begin
      state_q <= ST_IDLE; cnt_q <= 4'd0;
      eop_o <= 1'b0; wrperr_o <= 1'b0; pgperr_o <= 1'b0;
      arr_erase_o <= 1'b0; arr_prog_o <= 1'b0;
    end else begin
      eop_o <= 1'b0; wrperr_o <= 1'b0; pgperr_o <= 1'b0;
      arr_erase_o <= 1'b0; arr_prog_o <= 1'b0;
      case (state_q)
        ST_IDLE: if (!locked_i) begin
          if (cmd_erase_i) begin
            if (sector_protected) begin wrperr_o <= 1'b1; state_q <= ST_ERR_ABORT; end
            else begin cnt_q <= 4'd0; state_q <= ST_ERASE_PUMP; end
          end else if (cmd_prog_i) begin
            if (sector_protected) begin wrperr_o <= 1'b1; state_q <= ST_ERR_ABORT; end
            else if (illegal_0to1) begin pgperr_o <= 1'b1; state_q <= ST_ERR_ABORT; end
            else begin cnt_q <= 4'd0; state_q <= ST_PROG_PULSE; end
          end
        end
        ST_ERASE_PUMP: begin
          if (cnt_q == 4'd5) begin arr_erase_o <= 1'b1; eop_o <= 1'b1; state_q <= ST_EOP; end
          else cnt_q <= cnt_q + 4'd1;
        end
        ST_PROG_PULSE: begin
          if (cnt_q == 4'd4) begin arr_prog_o <= 1'b1; eop_o <= 1'b1; state_q <= ST_EOP; end
          else cnt_q <= cnt_q + 4'd1;
        end
        ST_EOP, ST_ERR_ABORT: state_q <= ST_IDLE;
        default: state_q <= ST_IDLE;
      endcase
    end
  end
endmodule`,
  },

  flash_array_model: {
    id: 'flash_array_model',
    fileName: 'flash_array_model.sv',
    title: 'flash_array_model.sv (4-Sector NOR Array)',
    code: `// 4-Sector NOR Flash Array Model with configurable AHB Wait States
module flash_array_model (
  input  logic        hclk_i, hresetn_i,
  input  logic [2:0]  latency_i,       // 0..3 wait states from ACR.LATENCY
  input  logic        rd_req_i,
  input  logic [1:0]  sector_i,
  input  logic        arr_erase_i,
  input  logic        arr_prog_i,
  input  logic [31:0] prog_word_i,
  output logic [31:0] old_word_o,
  output logic [31:0] rd_data_o,
  output logic        rd_stall_o
);
  logic [31:0] sector_q [0:3];
  logic [2:0]  ws_cnt_q;

  assign old_word_o = sector_q[sector_i];
  assign rd_data_o  = sector_q[sector_i];
  assign rd_stall_o = rd_req_i && (ws_cnt_q < latency_i);

  always_ff @(posedge hclk_i or negedge hresetn_i) begin
    if (!hresetn_i) begin
      sector_q[0] <= 32'h0800_1234; // Sector 0: Bootloader (protected)
      sector_q[1] <= 32'h55AA_00FF; // Sector 1: Config
      sector_q[2] <= 32'h1200_3400; // Sector 2: App Data
      sector_q[3] <= 32'h2000_4000; // Sector 3: Log Storage
      ws_cnt_q    <= 3'd0;
    end else begin
      // Wait-state stall counter (holds HREADY=0 for LATENCY cycles)
      if (rd_req_i && ws_cnt_q < latency_i)
        ws_cnt_q <= ws_cnt_q + 3'd1;
      else
        ws_cnt_q <= 3'd0;

      // NOR Flash physics: Erase restores all 1s; Program only clears 1->0
      if (arr_erase_i)
        sector_q[sector_i] <= 32'hFFFF_FFFF;
      else if (arr_prog_i)
        sector_q[sector_i] <= sector_q[sector_i] & prog_word_i;
    end
  end
endmodule`,
  },
};

export const C_DRIVER_CODE = `// STM32 / CMSIS-style NOR Flash Controller Register Map
typedef struct {
  volatile uint32_t ACR;    /* 0x00 Access Control  (LATENCY[2:0], PRFTEN, ICEN) */
  volatile uint32_t KEYR;   /* 0x04 Key Register    (WO: KEY1, then KEY2) */
  volatile uint32_t SR;     /* 0x0C Status Register (BSY, PGPERR, WRPERR, EOP) */
  volatile uint32_t CR;     /* 0x10 Control Reg     (LOCK, EOPIE, ERRIE, STRT, SER, PG) */
  volatile uint32_t OPTCR;  /* 0x14 Option Control  (nWRP[19:16] = 0xE default) */
} FLASH_TypeDef;

#define FLASH_R_BASE  0x40023C00UL
#define FLASH         ((FLASH_TypeDef *)FLASH_R_BASE)
#define FLASH_KEY1    0x45670123UL
#define FLASH_KEY2    0xCDEF89ABUL

void flash_erase_and_program(uint32_t sector, uint32_t word) {
  /* 1. Reset state: CR.LOCK=1, OPTCR.nWRP=0xE (Sector 0 protected) */
  /* 2. Configure Wait States & caches in ACR */
  FLASH->ACR = (wait_states & 0x7U) | FLASH_ACR_PRFTEN | FLASH_ACR_ICEN;

  /* 3. Unlock CR using 2-step KEYR sequence (wrong KEY2 -> HARD_LOCK!) */
  FLASH->KEYR = FLASH_KEY1;
  FLASH->KEYR = FLASH_KEY2;

  /* 4. Enable EOP and Error interrupts */
  FLASH->CR |= FLASH_CR_EOPIE | FLASH_CR_ERRIE;

  /* 5. Sector Erase: set SER, SNB, STRT -> poll BSY, then clear EOP (RC_W1) */
  FLASH->CR |= FLASH_CR_SER | (sector << 3) | FLASH_CR_STRT;
  while (FLASH->SR & FLASH_SR_BSY) { }   /* HV pump active; AHB stalled */
  FLASH->SR = FLASH_SR_EOP;              /* Write 1 to clear (RC_W1) */

  /* 6. Word Program: NOR rule allows 1->0 only (0->1 triggers PGPERR) */
  FLASH->CR = (FLASH->CR & ~FLASH_CR_SER) | FLASH_CR_PG;
  *(volatile uint32_t *)(0x08000000UL + sector * 0x4000UL) = word;
  while (FLASH->SR & FLASH_SR_BSY) { }
  FLASH->SR = FLASH_SR_EOP;              /* Clear EOP or error flag */

  /* 7. AHB Read verify (inserts ACR.LATENCY wait states via HREADY=0) */
  uint32_t verify = *(volatile uint32_t *)(0x08000000UL + sector * 0x4000UL);

  /* 8. Re-lock control register for safety */
  FLASH->CR |= FLASH_CR_LOCK;
}`;
