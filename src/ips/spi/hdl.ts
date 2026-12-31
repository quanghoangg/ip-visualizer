import type { SpiHdlModuleId } from './ports';

export interface HdlModuleSource {
  id: SpiHdlModuleId;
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

export const SPI_HDL_MODULES: Record<SpiHdlModuleId, HdlModuleSource> = {
  spi_top: {
    id: 'spi_top',
    fileName: 'spi_top.sv',
    title: 'spi_top.sv (Top Integration)',
    code: `// Top-level Full-Duplex SPI Master IP (STM32/CMSIS register map)
module spi_top (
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
  // SPI External Pins & IRQ
  output logic        sck_o,
  output logic        mosi_o,
  input  logic        miso_i,
  output logic        nss_n_o,
  input  logic        nss_n_i,
  output logic        irq_o
);
  logic        spe_w, mstr_w, cpol_w, cpha_w, lsbfirst_w, dff_w, ssoe_w;
  logic [2:0]  br_w;
  logic [15:0] tx_data_w, rx_data_w;
  logic        tx_load_w, rx_valid_w, bsy_w, modf_w;
  logic        sample_en_w, shift_en_w, sck_en_w;

  assign pready_o = 1'b1; // Zero-wait-state APB slave

  spi_regs u_regs (
    .pclk_i(pclk_i), .presetn_i(presetn_i),
    .psel_i(psel_i), .penable_i(penable_i), .pwrite_i(pwrite_i),
    .paddr_i(paddr_i), .pwdata_i(pwdata_i), .prdata_o(prdata_o),
    .spe_o(spe_w), .mstr_o(mstr_w), .cpol_o(cpol_w), .cpha_o(cpha_w),
    .br_o(br_w), .lsbfirst_o(lsbfirst_w), .dff_o(dff_w), .ssoe_o(ssoe_w),
    .tx_data_o(tx_data_w), .tx_load_o(tx_load_w),
    .rx_data_i(rx_data_w), .rx_valid_i(rx_valid_w),
    .bsy_i(bsy_w), .modf_i(modf_w), .irq_o(irq_o)
  );

  spi_clkgen u_clkgen (
    .pclk_i(pclk_i), .presetn_i(presetn_i),
    .enable_i(spe_w & mstr_w & sck_en_w),
    .br_i(br_w), .cpol_i(cpol_w), .cpha_i(cpha_w),
    .sck_o(sck_o), .sample_en_o(sample_en_w), .shift_en_o(shift_en_w)
  );

  spi_shift u_shift (
    .pclk_i(pclk_i), .presetn_i(presetn_i),
    .spe_i(spe_w), .mstr_i(mstr_w), .ssoe_i(ssoe_w),
    .cpha_i(cpha_w), .lsbfirst_i(lsbfirst_w), .dff_i(dff_w),
    .sample_en_i(sample_en_w), .shift_en_i(shift_en_w),
    .tx_data_i(tx_data_w), .tx_load_i(tx_load_w),
    .miso_i(miso_i), .nss_n_i(nss_n_i),
    .mosi_o(mosi_o), .nss_n_o(nss_n_o), .sck_en_o(sck_en_w),
    .rx_data_o(rx_data_w), .rx_valid_o(rx_valid_w),
    .bsy_o(bsy_w), .modf_o(modf_w)
  );
endmodule`,
  },

  spi_regs: {
    id: 'spi_regs',
    fileName: 'spi_regs.sv',
    title: 'spi_regs.sv (Register Bank)',
    code: `// STM32-style SPI Register Bank (CR1, CR2, SR, DR=TX_BUF/RX_BUF)
module spi_regs (
  input  logic        pclk_i, presetn_i,
  input  logic        psel_i, penable_i, pwrite_i,
  input  logic [7:0]  paddr_i,
  input  logic [31:0] pwdata_i,
  output logic [31:0] prdata_o,
  output logic        spe_o, mstr_o, cpol_o, cpha_o,
  output logic [2:0]  br_o,
  output logic        lsbfirst_o, dff_o, ssoe_o,
  output logic [15:0] tx_data_o,
  output logic        tx_load_o,
  input  logic [15:0] rx_data_i,
  input  logic        rx_valid_i, bsy_i, modf_i,
  output logic        irq_o
);
  localparam logic [7:0] ADDR_CR1 = 8'h00;
  localparam logic [7:0] ADDR_CR2 = 8'h04;
  localparam logic [7:0] ADDR_SR  = 8'h08;
  localparam logic [7:0] ADDR_DR  = 8'h0C;

  logic [31:0] cr1_q, cr2_q;
  logic [15:0] tx_buf_q, rx_buf_q;
  logic        txe_q, rxne_q, ovr_q, modf_q;

  wire apb_wr = psel_i & penable_i & pwrite_i;
  wire apb_rd = psel_i & penable_i & ~pwrite_i;

  always_ff @(posedge pclk_i or negedge presetn_i) begin
    if (!presetn_i) begin
      cr1_q <= '0; cr2_q <= '0;
      tx_buf_q <= '0; rx_buf_q <= '0;
      txe_q <= 1'b1; rxne_q <= 1'b0;
      ovr_q <= 1'b0; modf_q <= 1'b0;
      tx_load_o <= 1'b0;
    end else begin
      tx_load_o <= 1'b0;
      // APB Register Writes (CPU -> SPI)
      if (apb_wr) begin
        case (paddr_i)
          ADDR_CR1: cr1_q <= pwdata_i;
          ADDR_CR2: cr2_q <= pwdata_i;
          ADDR_DR:  begin tx_buf_q <= pwdata_i[15:0]; txe_q <= 1'b0; tx_load_o <= 1'b1; end
          default: ;
        endcase
      end
      // TX_BUF -> Shift Register loaded: TXE returns HIGH
      if (tx_load_o && !bsy_i) txe_q <= 1'b1;
      // RX Frame Complete: latch RX_BUF or flag Overrun
      if (rx_valid_i) begin
        if (rxne_q) ovr_q    <= 1'b1;       // Overrun: preserve unread RX_BUF!
        else        rx_buf_q <= rx_data_i;
        rxne_q <= 1'b1;
      end
      // CPU Reads DR -> clears RXNE flag
      if (apb_rd && paddr_i == ADDR_DR) rxne_q <= 1'b0;
      // Mode Fault: hardware clears MSTR[2] and SPE[6]
      if (modf_i) begin
        modf_q   <= 1'b1;
        cr1_q[2] <= 1'b0; // MSTR = 0
        cr1_q[6] <= 1'b0; // SPE  = 0
      end
    end
  end

  assign {cpha_o, cpol_o, mstr_o} = cr1_q[2:0];
  assign br_o       = cr1_q[5:3];
  assign {spe_o, lsbfirst_o, dff_o} = {cr1_q[6], cr1_q[7], cr1_q[11]};
  assign ssoe_o     = cr2_q[2];
  assign tx_data_o  = tx_buf_q;
  assign irq_o      = (cr2_q[6] & rxne_q) | (cr2_q[5] & (ovr_q | modf_q)) | (cr2_q[7] & txe_q);

  always_comb begin
    case (paddr_i)
      ADDR_CR1: prdata_o = cr1_q;
      ADDR_CR2: prdata_o = cr2_q;
      ADDR_SR:  prdata_o = {24'd0, bsy_i, ovr_q, modf_q, 3'd0, txe_q, rxne_q};
      ADDR_DR:  prdata_o = {16'd0, rx_buf_q};
      default:  prdata_o = 32'd0;
    endcase
  end
endmodule`,
  },

  spi_clkgen: {
    id: 'spi_clkgen',
    fileName: 'spi_clkgen.sv',
    title: 'spi_clkgen.sv (Prescaler & CPOL/CPHA)',
    code: `// SPI Clock Prescaler (/2..256) with CPOL idle & CPHA edge strobes
module spi_clkgen (
  input  logic       pclk_i, presetn_i,
  input  logic       enable_i,
  input  logic [2:0] br_i,         // PCLK / (2 << br_i)
  input  logic       cpol_i,       // 0: idle LOW, 1: idle HIGH
  input  logic       cpha_i,       // 0: leading sample, 1: trailing sample
  output logic       sck_o,
  output logic       sample_en_o,
  output logic       shift_en_o
);
  logic [7:0] div_cnt_q, half_period_w;
  logic       sck_q, sck_d;
  logic       is_leading_w, is_trailing_w;

  assign half_period_w = (8'd1 << br_i) - 8'd1;
  assign sck_o         = sck_q;
  assign is_leading_w  = (sck_q == cpol_i);
  assign is_trailing_w = (sck_q != cpol_i);

  always_ff @(posedge pclk_i or negedge presetn_i) begin
    if (!presetn_i || !enable_i) begin
      div_cnt_q   <= 8'd0;
      sck_q       <= cpol_i; // Park SCK at CPOL idle polarity
      sample_en_o <= 1'b0;
      shift_en_o  <= 1'b0;
    end else begin
      sample_en_o <= 1'b0;
      shift_en_o  <= 1'b0;
      if (div_cnt_q >= half_period_w) begin
        div_cnt_q <= 8'd0;
        sck_d      = ~sck_q;
        sck_q     <= sck_d;
        // CPHA=0: sample on leading, shift on trailing
        // CPHA=1: shift on leading, sample on trailing
        if (is_leading_w) begin
          sample_en_o <= ~cpha_i;
          shift_en_o  <=  cpha_i;
        end else if (is_trailing_w) begin
          sample_en_o <=  cpha_i;
          shift_en_o  <= ~cpha_i;
        end
      end else begin
        div_cnt_q <= div_cnt_q + 8'd1;
      end
    end
  end
endmodule`,
  },

  spi_shift: {
    id: 'spi_shift',
    fileName: 'spi_shift.sv',
    title: 'spi_shift.sv (Full-Duplex Shift Reg)',
    code: `// Full-Duplex SPI Shift Register (8/16-bit, MSB/LSB first, MODF monitor)
module spi_shift (
  input  logic        pclk_i, presetn_i,
  input  logic        spe_i, mstr_i, ssoe_i,
  input  logic        cpha_i, lsbfirst_i, dff_i,
  input  logic        sample_en_i, shift_en_i,
  input  logic [15:0] tx_data_i,
  input  logic        tx_load_i,
  input  logic        miso_i, nss_n_i,
  output logic        mosi_o, nss_n_o, sck_en_o,
  output logic [15:0] rx_data_o,
  output logic        rx_valid_o, bsy_o, modf_o
);
  typedef enum logic [1:0] { ST_IDLE, ST_SETUP, ST_SHIFT, ST_HOLD } spi_state_e;

  spi_state_e  state_q;
  logic [15:0] tx_shift_q, rx_shift_q;
  logic [4:0]  bit_cnt_q, frame_bits_w;

  assign frame_bits_w = dff_i ? 5'd16 : 5'd8;
  assign bsy_o        = (state_q != ST_IDLE);
  assign sck_en_o     = (state_q == ST_SHIFT);
  assign modf_o       = spe_i & mstr_i & ~ssoe_i & ~nss_n_i; // External NSS pulled LOW!

  // Present active TX bit onto MOSI according to LSBFIRST / DFF
  assign mosi_o = lsbfirst_i ? tx_shift_q[0] : (dff_i ? tx_shift_q[15] : tx_shift_q[7]);

  always_ff @(posedge pclk_i or negedge presetn_i) begin
    if (!presetn_i || !spe_i || modf_o) begin
      state_q <= ST_IDLE; tx_shift_q <= '0; rx_shift_q <= '0;
      bit_cnt_q <= '0; nss_n_o <= 1'b1; rx_valid_o <= 1'b0;
    end else begin
      rx_valid_o <= 1'b0;
      case (state_q)
        ST_IDLE: begin
          nss_n_o <= 1'b1;
          if (tx_load_i) begin
            tx_shift_q <= tx_data_i;
            rx_shift_q <= '0;
            bit_cnt_q  <= '0;
            state_q    <= ST_SETUP;
          end
        end
        ST_SETUP: begin
          nss_n_o <= 1'b0; // Assert active-low Slave Select
          state_q <= ST_SHIFT;
        end
        ST_SHIFT: begin
          if (sample_en_i) begin
            rx_shift_q <= lsbfirst_i ? {miso_i, rx_shift_q[15:1]}
                                     : {rx_shift_q[14:0], miso_i};
            bit_cnt_q  <= bit_cnt_q + 5'd1;
            if (bit_cnt_q + 5'd1 == frame_bits_w) state_q <= ST_HOLD;
          end
          if (shift_en_i) begin
            tx_shift_q <= lsbfirst_i ? {1'b0, tx_shift_q[15:1]}
                                     : {tx_shift_q[14:0], 1'b0};
          end
        end
        ST_HOLD: begin
          rx_data_o  <= rx_shift_q;
          rx_valid_o <= 1'b1; // Latch RX_BUF & set SR.RXNE
          nss_n_o    <= 1'b1; // Release Slave Select HIGH
          state_q    <= ST_IDLE;
        end
      endcase
    end
  end
endmodule`,
  },

  spi_slave_model: {
    id: 'spi_slave_model',
    fileName: 'spi_slave_model.sv',
    title: 'spi_slave_model.sv (External Slave)',
    code: `// Behavioral External SPI Slave Model (e.g. Flash / Sensor)
module spi_slave_model (
  input  logic        sck_i,
  input  logic        nss_n_i,
  input  logic        cpol_i, cpha_i, lsbfirst_i, dff_i,
  input  logic        mosi_i,
  input  logic [15:0] preload_i,
  output logic        miso_o,
  output logic [15:0] rx_word_o
);
  logic [15:0] tx_q, rx_q;
  wire         sck_sample = (cpol_i ^ cpha_i) ? ~sck_i : sck_i;

  // Drive MISO continuously from MSB or LSB end while selected
  assign miso_o    = nss_n_i ? 1'bz
                   : (lsbfirst_i ? tx_q[0] : (dff_i ? tx_q[15] : tx_q[7]));
  assign rx_word_o = rx_q;

  always_ff @(negedge nss_n_i) begin
    tx_q <= preload_i;
    rx_q <= '0;
  end

  // Sample MOSI on active clock edge (matches Master CPHA/CPOL)
  always_ff @(posedge sck_sample) begin
    if (!nss_n_i) begin
      rx_q <= lsbfirst_i ? {mosi_i, rx_q[15:1]} : {rx_q[14:0], mosi_i};
      tx_q <= lsbfirst_i ? {1'b0, tx_q[15:1]}   : {tx_q[14:0], 1'b0};
    end
  end
endmodule`,
  },
};

export const C_DRIVER_CODE = `// STM32 / CMSIS-style SPI Register Map
typedef struct {
  volatile uint32_t CR1;  /* 0x00 Control Reg 1   (DFF, SSM, SSI, LSB, SPE, BR, MSTR, CPOL, CPHA) */
  volatile uint32_t CR2;  /* 0x04 Control Reg 2   (TXEIE, RXNEIE, ERRIE, SSOE, DMAEN) */
  volatile uint32_t SR;   /* 0x08 Status Register (BSY, OVR, MODF, TXE, RXNE; reset 0x00000002) */
  volatile uint32_t DR;   /* 0x0C Data Register   (Write TX_BUF / Read RX_BUF, 8 or 16-bit) */
} SPI_TypeDef;

#define SPI1_BASE  0x40013000UL
#define SPI1       ((SPI_TypeDef *)SPI1_BASE)

uint16_t spi1_transfer(uint16_t tx_word) {
  /* 1. Reset state: SR = 0x00000002 (TXE=1, RXNE=0, BSY=0) */
  /* 2. Configure CR2: SSOE, RXNEIE, ERRIE */
  SPI1->CR2 = cr2_value;

  /* 3. Configure CR1: MSTR=1, SPE=1, CPOL, CPHA, BR, LSBFIRST, DFF */
  SPI1->CR1 = cr1_value;

  /* 4. Wait TXE=1, then write DR (TX_BUF); HW clears TXE & asserts BSY */
  while (!(SPI1->SR & SPI_SR_TXE)) { }
  SPI1->DR = tx_word;

  /* 5. TX_BUF loads into TX Shift Reg -> TXE returns to 1 */
  /* 6. Pull NSS LOW; shift MOSI/MISO full-duplex per CPOL & CPHA */
  /* 7. Fault check: MODF (NSS LOW w/ SSOE=0) clears MSTR=0 & SPE=0 */
  /* 8. Frame complete: RX_BUF <- rx_shift, SR.RXNE=1 (or OVR=1 if unread) */

  /* 9. Wait RXNE=1, then read DR (RX_BUF) to clear RXNE & IRQ */
  while (!(SPI1->SR & SPI_SR_RXNE)) { }
  uint16_t rx_word = (uint16_t)SPI1->DR;
  return rx_word;
}`;
