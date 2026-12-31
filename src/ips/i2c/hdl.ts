import type { I2cHdlModuleId } from './ports';

export interface HdlModuleSource {
  id: I2cHdlModuleId;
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

export const I2C_HDL_MODULES: Record<I2cHdlModuleId, HdlModuleSource> = {
  i2c_top: {
    id: 'i2c_top',
    fileName: 'i2c_top.sv',
    title: 'i2c_top.sv (Top + Open-Drain Bus)',
    code: `// Top-level I2C Master IP + Open-Drain Wired-AND Bus + Slave Model
module i2c_top (
  input  logic        pclk_i,
  input  logic        presetn_i,
  // APB Slave Interface
  input  logic        psel_i,
  input  logic        penable_i,
  input  logic        pwrite_i,
  input  logic [7:0]  paddr_i,
  input  logic [31:0] pwdata_i,
  output logic [31:0] prdata_o,
  output logic        pready_o,
  // External Arbitration / Pull-up Bus Signals
  input  logic        other_sda_oe_i,
  output logic        scl_bus_o,
  output logic        sda_bus_o,
  output logic        irq_o
);
  logic        pe_w, fs_w, duty_w, start_req_w, stop_req_w, ack_en_w;
  logic [11:0] ccr_w;
  logic [6:0]  oar_addr_w;
  logic [7:0]  dr_tx_w, rx_byte_w;
  logic        dr_wr_pulse_w, scl_tick_w, stretch_det_w;
  logic        evt_sb_w, evt_addr_w, evt_btf_w, evt_rxne_w, evt_txe_w;
  logic        err_af_w, err_arlo_w, err_berr_w, msl_w, busy_w, tra_w;
  logic        mst_scl_oe_w, mst_sda_oe_w, slv_scl_oe_w, slv_sda_oe_w;

  // Open-drain wired-AND resolution (pull-up resistors keep idle HIGH)
  assign scl_bus_o = ~(mst_scl_oe_w | slv_scl_oe_w);
  assign sda_bus_o = ~(mst_sda_oe_w | slv_sda_oe_w | other_sda_oe_i);
  assign pready_o  = 1'b1;

  i2c_regs u_regs (
    .pclk_i(pclk_i), .presetn_i(presetn_i),
    .psel_i(psel_i), .penable_i(penable_i), .pwrite_i(pwrite_i),
    .paddr_i(paddr_i), .pwdata_i(pwdata_i), .prdata_o(prdata_o),
    .pe_o(pe_w), .fs_o(fs_w), .duty_o(duty_w), .ccr_o(ccr_w),
    .oar_addr_o(oar_addr_w), .start_req_o(start_req_w),
    .stop_req_o(stop_req_w), .ack_en_o(ack_en_w),
    .dr_tx_o(dr_tx_w), .dr_wr_pulse_o(dr_wr_pulse_w),
    .rx_byte_i(rx_byte_w), .evt_sb_i(evt_sb_w), .evt_addr_i(evt_addr_w),
    .evt_btf_i(evt_btf_w), .evt_rxne_i(evt_rxne_w), .evt_txe_i(evt_txe_w),
    .err_af_i(err_af_w), .err_arlo_i(err_arlo_w), .err_berr_i(err_berr_w),
    .msl_i(msl_w), .busy_i(busy_w), .tra_i(tra_w), .irq_o(irq_o)
  );

  i2c_scl_gen u_scl (
    .pclk_i(pclk_i), .presetn_i(presetn_i),
    .enable_i(pe_w), .fs_i(fs_w), .duty_i(duty_w), .ccr_i(ccr_w),
    .scl_oe_i(mst_scl_oe_w), .scl_bus_i(scl_bus_o),
    .scl_tick_o(scl_tick_w), .stretch_det_o(stretch_det_w)
  );

  i2c_master_fsm u_master (
    .pclk_i(pclk_i), .presetn_i(presetn_i), .pe_i(pe_w),
    .scl_tick_i(scl_tick_w), .stretch_det_i(stretch_det_w),
    .start_req_i(start_req_w), .stop_req_i(stop_req_w), .ack_en_i(ack_en_w),
    .tx_byte_i(dr_tx_w), .tx_valid_i(dr_wr_pulse_w),
    .scl_bus_i(scl_bus_o), .sda_bus_i(sda_bus_o),
    .scl_oe_o(mst_scl_oe_w), .sda_oe_o(mst_sda_oe_w),
    .rx_byte_o(rx_byte_w), .evt_sb_o(evt_sb_w), .evt_addr_o(evt_addr_w),
    .evt_btf_o(evt_btf_w), .evt_rxne_o(evt_rxne_w), .evt_txe_o(evt_txe_w),
    .err_af_o(err_af_w), .err_arlo_o(err_arlo_w), .err_berr_o(err_berr_w),
    .msl_o(msl_w), .busy_o(busy_w), .tra_o(tra_w)
  );

  i2c_slave_model u_slave (
    .pclk_i(pclk_i), .presetn_i(presetn_i),
    .scl_bus_i(scl_bus_o), .sda_bus_i(sda_bus_o),
    .own_addr_i(oar_addr_w),
    .scl_oe_o(slv_scl_oe_w), .sda_oe_o(slv_sda_oe_w)
  );
endmodule`,
  },

  i2c_regs: {
    id: 'i2c_regs',
    fileName: 'i2c_regs.sv',
    title: 'i2c_regs.sv (Register Bank)',
    code: `// STM32-style I2C Register Bank (CR1, CR2, OAR1, DR, SR1, SR2, CCR)
module i2c_regs (
  input  logic        pclk_i, presetn_i,
  input  logic        psel_i, penable_i, pwrite_i,
  input  logic [7:0]  paddr_i,
  input  logic [31:0] pwdata_i,
  output logic [31:0] prdata_o,
  output logic        pe_o, fs_o, duty_o,
  output logic [11:0] ccr_o,
  output logic [6:0]  oar_addr_o,
  output logic        start_req_o, stop_req_o, ack_en_o,
  output logic [7:0]  dr_tx_o,
  output logic        dr_wr_pulse_o,
  input  logic [7:0]  rx_byte_i,
  input  logic        evt_sb_i, evt_addr_i, evt_btf_i, evt_rxne_i, evt_txe_i,
  input  logic        err_af_i, err_arlo_i, err_berr_i,
  input  logic        msl_i, busy_i, tra_i,
  output logic        irq_o
);
  localparam logic [7:0] ADDR_CR1  = 8'h00;
  localparam logic [7:0] ADDR_CR2  = 8'h04;
  localparam logic [7:0] ADDR_OAR1 = 8'h08;
  localparam logic [7:0] ADDR_DR   = 8'h10;
  localparam logic [7:0] ADDR_SR1  = 8'h14;
  localparam logic [7:0] ADDR_SR2  = 8'h18;
  localparam logic [7:0] ADDR_CCR  = 8'h1C;

  logic [15:0] cr1_q, cr2_q, oar1_q, ccr_q;
  logic [7:0]  dr_q;
  logic        sb_q, addr_q, btf_q, rxne_q, txe_q, berr_q, arlo_q, af_q;
  logic        sr1_read_q;

  wire apb_wr = psel_i & penable_i & pwrite_i;
  wire apb_rd = psel_i & penable_i & ~pwrite_i;

  always_ff @(posedge pclk_i or negedge presetn_i) begin
    if (!presetn_i) begin
      cr1_q <= '0; cr2_q <= '0; oar1_q <= '0; ccr_q <= '0; dr_q <= '0;
      sb_q <= 1'b0; addr_q <= 1'b0; btf_q <= 1'b0;
      rxne_q <= 1'b0; txe_q <= 1'b0;
      berr_q <= 1'b0; arlo_q <= 1'b0; af_q <= 1'b0;
      dr_wr_pulse_o <= 1'b0; sr1_read_q <= 1'b0;
    end else begin
      dr_wr_pulse_o <= 1'b0;
      if (apb_wr) begin
        case (paddr_i)
          ADDR_CR1:  cr1_q  <= pwdata_i[15:0];
          ADDR_CR2:  cr2_q  <= pwdata_i[15:0];
          ADDR_OAR1: oar1_q <= pwdata_i[15:0];
          ADDR_CCR:  ccr_q  <= pwdata_i[15:0];
          ADDR_DR: begin
            dr_q <= pwdata_i[7:0]; dr_wr_pulse_o <= 1'b1;
            if (sr1_read_q) sb_q <= 1'b0; // EV5 clear: read SR1 then write DR
            txe_q <= 1'b0; btf_q <= 1'b0;
          end
          ADDR_SR1: begin
            berr_q <= berr_q & pwdata_i[8];
            arlo_q <= arlo_q & pwdata_i[9];
            af_q   <= af_q   & pwdata_i[10];
          end
          default: ;
        endcase
      end
      // Clear sequence tracking (EV5 / EV6 / EV7)
      if (apb_rd && paddr_i == ADDR_SR1) sr1_read_q <= 1'b1;
      if (apb_rd && paddr_i == ADDR_SR2 && sr1_read_q) begin
        addr_q <= 1'b0; sr1_read_q <= 1'b0; // EV6 clear
      end
      if (apb_rd && paddr_i == ADDR_DR) rxne_q <= 1'b0;
      // Hardware events & errors from Master FSM
      if (evt_sb_i)   begin sb_q <= 1'b1; cr1_q[8] <= 1'b0; end
      if (evt_addr_i) addr_q <= 1'b1;
      if (evt_btf_i)  btf_q  <= 1'b1;
      if (evt_txe_i)  txe_q  <= 1'b1;
      if (evt_rxne_i) begin dr_q <= rx_byte_i; rxne_q <= 1'b1; end
      if (err_berr_i) berr_q <= 1'b1;
      if (err_arlo_i) arlo_q <= 1'b1;
      if (err_af_i)   af_q   <= 1'b1;
    end
  end

  assign {pe_o, start_req_o, stop_req_o, ack_en_o} = {cr1_q[0], cr1_q[8], cr1_q[9], cr1_q[10]};
  assign {fs_o, duty_o, ccr_o} = {ccr_q[15], ccr_q[14], ccr_q[11:0]};
  assign oar_addr_o = oar1_q[7:1];
  assign dr_tx_o    = dr_q;
  wire evt_irq = cr2_q[9] & (sb_q | addr_q | btf_q | (cr2_q[10] & rxne_q));
  wire err_irq = cr2_q[8] & (berr_q | arlo_q | af_q);
  assign irq_o = evt_irq | err_irq;

  always_comb begin
    case (paddr_i)
      ADDR_CR1:  prdata_o = {16'd0, cr1_q};
      ADDR_CR2:  prdata_o = {16'd0, cr2_q};
      ADDR_OAR1: prdata_o = {16'd0, oar1_q};
      ADDR_DR:   prdata_o = {24'd0, dr_q};
      ADDR_SR1:  prdata_o = {21'd0, af_q, arlo_q, berr_q, txe_q, rxne_q, 3'd0, btf_q, addr_q, sb_q};
      ADDR_SR2:  prdata_o = {29'd0, tra_i, busy_i, msl_i};
      ADDR_CCR:  prdata_o = {16'd0, ccr_q};
      default:   prdata_o = 32'd0;
    endcase
  end
endmodule`,
  },

  i2c_scl_gen: {
    id: 'i2c_scl_gen',
    fileName: 'i2c_scl_gen.sv',
    title: 'i2c_scl_gen.sv (Sm/Fm CCR + Stretch)',
    code: `// I2C Clock Generator: Sm (100 kHz) / Fm (400 kHz) + Clock-Stretch Hold
module i2c_scl_gen (
  input  logic        pclk_i,
  input  logic        presetn_i,
  input  logic        enable_i,
  input  logic        fs_i,           // 0=Sm (100 kHz), 1=Fm (400 kHz)
  input  logic        duty_i,         // Fm duty: 0=2:1, 1=16:9
  input  logic [11:0] ccr_i,          // CCR[11:0] divider
  input  logic        scl_oe_i,       // 1=Master is pulling SCL LOW
  input  logic        scl_bus_i,      // Actual open-drain SCL wire
  output logic        scl_tick_o,     // 4 ticks per SCL bit period
  output logic        stretch_det_o   // 1 when Slave holds SCL LOW
);
  logic [11:0] cnt_q;
  logic [11:0] phase_limit_w;

  // Release expected (scl_oe_i=0) while bus stays LOW => Slave clock stretching!
  assign stretch_det_o = enable_i & ~scl_oe_i & ~scl_bus_i;

  always_comb begin
    if (!fs_i)       phase_limit_w = ccr_i >> 1;      // Sm: T_scl = 2*CCR
    else if (!duty_i) phase_limit_w = ccr_i;          // Fm 2:1
    else             phase_limit_w = ccr_i << 2;      // Fm 16:9
  end

  always_ff @(posedge pclk_i or negedge presetn_i) begin
    if (!presetn_i || !enable_i) begin
      cnt_q      <= 12'd0;
      scl_tick_o <= 1'b0;
    end else if (stretch_det_o) begin
      // Freeze divider while Slave stretches SCL low
      scl_tick_o <= 1'b0;
    end else if (cnt_q + 12'd1 >= phase_limit_w) begin
      cnt_q      <= 12'd0;
      scl_tick_o <= 1'b1;
    end else begin
      cnt_q      <= cnt_q + 12'd1;
      scl_tick_o <= 1'b0;
    end
  end
endmodule`,
  },

  i2c_master_fsm: {
    id: 'i2c_master_fsm',
    fileName: 'i2c_master_fsm.sv',
    title: 'i2c_master_fsm.sv (Open-Drain FSM)',
    code: `// Open-Drain I2C Master FSM: START, ADDR+R/W, ACK, DATA, STRETCH, STOP, ARLO
module i2c_master_fsm (
  input  logic       pclk_i, presetn_i, pe_i,
  input  logic       scl_tick_i, stretch_det_i,
  input  logic       start_req_i, stop_req_i, ack_en_i,
  input  logic [7:0] tx_byte_i,
  input  logic       tx_valid_i,
  input  logic       scl_bus_i, sda_bus_i,
  output logic       scl_oe_o, sda_oe_o,
  output logic [7:0] rx_byte_o,
  output logic       evt_sb_o, evt_addr_o, evt_btf_o, evt_rxne_o, evt_txe_o,
  output logic       err_af_o, err_arlo_o, err_berr_o,
  output logic       msl_o, busy_o, tra_o
);
  typedef enum logic [2:0] {
    ST_IDLE, ST_START, ST_ADDR, ST_ACK, ST_STRETCH, ST_DATA, ST_STOP, ST_ARLO
  } i2c_state_e;

  i2c_state_e state_q;
  logic [1:0] phase_q;     // 0,1: SCL=0 setup | 2,3: SCL=1 sample/hold
  logic [2:0] bit_idx_q;   // MSB-first: 7 -> 0
  logic [7:0] sh_q;
  logic       in_data_q;

  always_ff @(posedge pclk_i or negedge presetn_i) begin
    if (!presetn_i || !pe_i) begin
      state_q <= ST_IDLE; phase_q <= '0; bit_idx_q <= 3'd7;
      sh_q <= '0; in_data_q <= 1'b0;
      scl_oe_o <= 1'b0; sda_oe_o <= 1'b0;
      msl_o <= 1'b0; busy_o <= 1'b0; tra_o <= 1'b0;
    end else if (stretch_det_i && state_q != ST_IDLE) begin
      state_q <= ST_STRETCH; // Pause FSM while Slave holds SCL LOW
    end else if (scl_tick_i) begin
      {evt_sb_o, evt_addr_o, evt_btf_o, evt_rxne_o, evt_txe_o} <= '0;
      {err_af_o, err_arlo_o, err_berr_o} <= '0;
      case (state_q)
        ST_IDLE: begin
          scl_oe_o <= 1'b0; sda_oe_o <= 1'b0;
          if (start_req_i) begin busy_o <= 1'b1; msl_o <= 1'b1; state_q <= ST_START; end
        end
        ST_START: begin
          // Pull SDA LOW while SCL remains HIGH (START condition)
          scl_oe_o <= 1'b0; sda_oe_o <= 1'b1;
          evt_sb_o <= 1'b1; bit_idx_q <= 3'd7;
          if (tx_valid_i) begin sh_q <= tx_byte_i; tra_o <= ~tx_byte_i[0]; state_q <= ST_ADDR; end
        end
        ST_ADDR: begin
          scl_oe_o <= (phase_q < 2'd2);
          sda_oe_o <= ~sh_q[bit_idx_q]; // Open-drain: 1 releases High-Z
          if (phase_q == 2'd2 && !sda_oe_o && !sda_bus_i) begin
            err_arlo_o <= 1'b1; msl_o <= 1'b0; state_q <= ST_ARLO;
          end else if (phase_q == 2'd3) begin
            if (bit_idx_q == 3'd0) begin in_data_q <= 1'b0; state_q <= ST_ACK; end
            else bit_idx_q <= bit_idx_q - 3'd1;
          end
          phase_q <= phase_q + 2'd1;
        end
        ST_ACK: begin
          scl_oe_o <= (phase_q < 2'd2);
          sda_oe_o <= (in_data_q && !tra_o && ack_en_i); // Master ACK/NACK on RX
          if (phase_q == 2'd2 && (tra_o || !in_data_q) && sda_bus_i) begin
            err_af_o <= 1'b1; state_q <= ST_STOP; // NACK detected
          end else if (phase_q == 2'd3) begin
            if (!in_data_q) begin evt_addr_o <= 1'b1; evt_txe_o <= tra_o; state_q <= ST_DATA; end
            else            begin evt_btf_o  <= 1'b1; state_q <= ST_STOP; end
            bit_idx_q <= 3'd7;
          end
          phase_q <= phase_q + 2'd1;
        end
        ST_STRETCH: begin
          if (!stretch_det_i) state_q <= ST_DATA; // Slave released SCL
        end
        ST_DATA: begin
          scl_oe_o <= (phase_q < 2'd2);
          sda_oe_o <= tra_o ? ~sh_q[bit_idx_q] : 1'b0;
          if (phase_q == 2'd2 && !tra_o) sh_q[bit_idx_q] <= sda_bus_i;
          if (phase_q == 2'd3) begin
            if (bit_idx_q == 3'd0) begin
              in_data_q <= 1'b1;
              if (!tra_o) begin rx_byte_o <= sh_q; evt_rxne_o <= 1'b1; end
              state_q <= ST_ACK;
            end else bit_idx_q <= bit_idx_q - 3'd1;
          end
          phase_q <= phase_q + 2'd1;
        end
        ST_STOP: begin
          // Release SDA HIGH while SCL is HIGH (STOP condition)
          scl_oe_o <= 1'b0; sda_oe_o <= 1'b0;
          busy_o <= 1'b0; msl_o <= 1'b0; state_q <= ST_IDLE;
        end
        ST_ARLO: begin
          // Release bus completely and back off
          scl_oe_o <= 1'b0; sda_oe_o <= 1'b0;
          msl_o <= 1'b0; state_q <= ST_IDLE;
        end
        default: state_q <= ST_IDLE;
      endcase
    end
  end
endmodule`,
  },

  i2c_slave_model: {
    id: 'i2c_slave_model',
    fileName: 'i2c_slave_model.sv',
    title: 'i2c_slave_model.sv (Open-Drain Slave)',
    code: `// Behavioral Open-Drain I2C Slave (0x50 EEPROM / 0x68 MPU/RTC)
module i2c_slave_model (
  input  logic       pclk_i, presetn_i,
  input  logic       scl_bus_i, sda_bus_i,
  input  logic [6:0] own_addr_i,
  output logic       scl_oe_o,   // 1 = hold SCL LOW (clock stretch)
  output logic       sda_oe_o    // 1 = pull SDA LOW (ACK or data bit 0)
);
  logic [6:0] rx_addr_q;
  logic       rw_q;
  logic [7:0] tx_data_q, rx_data_q;
  logic       addr_match_q;
  logic       force_nack_q;
  logic       stretch_req_q;
  logic [2:0] bit_cnt_q;
  logic       in_ack_q;

  assign addr_match_q = (rx_addr_q == own_addr_i);

  always_ff @(posedge pclk_i or negedge presetn_i) begin
    if (!presetn_i) begin
      scl_oe_o <= 1'b0; sda_oe_o <= 1'b0;
      rx_addr_q <= '0; rx_data_q <= '0; tx_data_q <= 8'hA5;
      bit_cnt_q <= 3'd7; in_ack_q <= 1'b0;
    end else if (in_ack_q) begin
      // ACK slot: pull SDA LOW on match unless NACK fault injected
      sda_oe_o <= addr_match_q & ~force_nack_q;
      scl_oe_o <= stretch_req_q; // Optional clock stretch plateau
    end else if (rw_q && addr_match_q) begin
      // Master Read: Slave drives data bit MSB-first
      sda_oe_o <= ~tx_data_q[bit_cnt_q];
      scl_oe_o <= 1'b0;
    end else begin
      sda_oe_o <= 1'b0;
      scl_oe_o <= 1'b0;
    end
  end
endmodule`,
  },
};

export const C_DRIVER_CODE = `// STM32 / CMSIS-style I2C Register Map (I2C1 on APB1)
typedef struct {
  volatile uint32_t CR1;   /* 0x00 Control Reg 1   (PE, START, STOP, ACK, SWRST) */
  volatile uint32_t CR2;   /* 0x04 Control Reg 2   (FREQ[5:0], ITERREN, ITEVTEN, ITBUFEN) */
  volatile uint32_t OAR1;  /* 0x08 Own Address 1   (ADD[7:1], ADDMODE) */
  uint32_t RESERVED0;      /* 0x0C Reserved (OAR2 = 0x0C on real MCU) */
  volatile uint32_t DR;    /* 0x10 Data Register   (8-bit TX/RX shift buffer) */
  volatile uint32_t SR1;   /* 0x14 Status Reg 1    (SB, ADDR, BTF, RXNE, TXE, BERR, ARLO, AF) */
  volatile uint32_t SR2;   /* 0x18 Status Reg 2    (MSL, BUSY, TRA) */
  volatile uint32_t CCR;   /* 0x1C Clock Control   (CCR[11:0], DUTY, F_S) */
} I2C_TypeDef;

#define I2C1_BASE  0x40005400UL
#define I2C1       ((I2C_TypeDef *)I2C1_BASE)

int i2c1_master_xfer(uint8_t addr7, uint8_t data, int is_read) {
  /* 1. Reset state: open-drain pull-ups hold SCL=1, SDA=1 */
  /* 2. Configure APB1 clock (FREQ = 16 MHz) & IRQ enables in CR2 */
  I2C1->CR2  = cr2_value;
  I2C1->CCR  = ccr_value;    /* Sm (100 kHz) or Fm (400 kHz) */
  I2C1->OAR1 = oar1_value;   /* Own 7-bit address */
  I2C1->CR1 |= I2C_CR1_PE;   /* Enable I2C peripheral */

  /* 3. Generate START condition (SDA 1->0 while SCL=1) */
  I2C1->CR1 |= I2C_CR1_START;
  while (!(I2C1->SR1 & I2C_SR1_SB)) { }  /* EV5: SB=1, MSL=1, BUSY=1 */

  /* 4. Send 7-bit slave address + R/W bit (MSB-first) */
  I2C1->DR = (addr7 << 1) | (is_read ? 1 : 0);

  /* 5. Check ACK / ARLO on 9th clock; clear ADDR by reading SR1 -> SR2 */
  if (I2C1->SR1 & I2C_SR1_ARLO) return -2; /* Lost arbitration -> MSL=0 */
  if (I2C1->SR1 & I2C_SR1_AF)   { I2C1->CR1 |= I2C_CR1_STOP; return -1; }
  while (!(I2C1->SR1 & I2C_SR1_ADDR)) { }  /* Wait for ADDR */
  (void)I2C1->SR1; (void)I2C1->SR2;        /* EV6: clear ADDR, check TRA */

  /* 6. Optional: Slave may hold SCL LOW (clock stretching) before data */
  if (!is_read) {
    I2C1->DR = data;                       /* Write: shift D7..D0 MSB-first */
    while (!(I2C1->SR1 & I2C_SR1_BTF)) { } /* Wait Slave ACK */
  } else {
    I2C1->CR1 &= ~I2C_CR1_ACK;             /* Single-byte read: send NACK */
    while (!(I2C1->SR1 & I2C_SR1_RXNE)) { }
    uint8_t rx = (uint8_t)I2C1->DR;        /* Read clears RXNE */
    (void)rx;
  }

  /* 7. Generate STOP condition (SDA 0->1 while SCL=1) -> BUSY=0 */
  I2C1->CR1 |= I2C_CR1_STOP;
  return 0;
}`;
