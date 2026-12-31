import type { UartHdlModuleId } from './ports';

export interface HdlModuleSource {
  id: UartHdlModuleId;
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

export const UART_HDL_MODULES: Record<UartHdlModuleId, HdlModuleSource> = {
  uart_top: {
    id: 'uart_top',
    fileName: 'uart_top.sv',
    title: 'uart_top.sv (Top Integration)',
    code: `// Top-level UART IP with APB Slave interface (STM32-style registers)
module uart_top (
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
  // External Serial & Interrupt Pins
  output logic        tx_o,
  input  logic        rx_i,
  output logic        irq_o
);
  logic [15:0] brr_w;
  logic        ue_w, te_w, re_w, m_w, pce_w, ps_w;
  logic [1:0]  stop_w;
  logic        tick_16x_w;
  logic [7:0]  tx_data_w, rx_data_w;
  logic        tx_start_w, tx_busy_w, tx_done_w;
  logic        rx_valid_w, rx_fe_w, rx_pe_w;

  assign pready_o = 1'b1; // Zero-wait-state APB slave

  uart_regs u_regs (
    .pclk_i(pclk_i), .presetn_i(presetn_i),
    .psel_i(psel_i), .penable_i(penable_i), .pwrite_i(pwrite_i),
    .paddr_i(paddr_i), .pwdata_i(pwdata_i), .prdata_o(prdata_o),
    .brr_o(brr_w), .ue_o(ue_w), .te_o(te_w), .re_o(re_w),
    .m_o(m_w), .pce_o(pce_w), .ps_o(ps_w), .stop_o(stop_w),
    .tx_data_o(tx_data_w), .tx_start_o(tx_start_w),
    .tx_busy_i(tx_busy_w), .tx_done_i(tx_done_w),
    .rx_data_i(rx_data_w), .rx_valid_i(rx_valid_w),
    .rx_fe_i(rx_fe_w), .rx_pe_i(rx_pe_w),
    .irq_o(irq_o)
  );

  baud_gen u_baud (
    .pclk_i(pclk_i), .presetn_i(presetn_i),
    .enable_i(ue_w), .brr_i(brr_w),
    .baud_tick_16x_o(tick_16x_w)
  );

  uart_tx u_tx (
    .pclk_i(pclk_i), .presetn_i(presetn_i),
    .enable_i(ue_w & te_w), .tick_16x_i(tick_16x_w),
    .pce_i(pce_w), .ps_i(ps_w), .stop_i(stop_w), .m_i(m_w),
    .tx_data_i(tx_data_w), .tx_start_i(tx_start_w),
    .tx_busy_o(tx_busy_w), .tx_done_o(tx_done_w), .tx_o(tx_o)
  );

  uart_rx u_rx (
    .pclk_i(pclk_i), .presetn_i(presetn_i),
    .enable_i(ue_w & re_w), .tick_16x_i(tick_16x_w),
    .pce_i(pce_w), .ps_i(ps_w), .stop_i(stop_w), .m_i(m_w),
    .rx_i(rx_i), .rx_data_o(rx_data_w),
    .rx_valid_o(rx_valid_w), .rx_fe_o(rx_fe_w), .rx_pe_o(rx_pe_w)
  );
endmodule`,
  },

  uart_regs: {
    id: 'uart_regs',
    fileName: 'uart_regs.sv',
    title: 'uart_regs.sv (Register Bank)',
    code: `// STM32-style Register Bank (SR, DR=TDR/RDR, BRR, CR1, CR2)
module uart_regs (
  input  logic        pclk_i, presetn_i,
  input  logic        psel_i, penable_i, pwrite_i,
  input  logic [7:0]  paddr_i,
  input  logic [31:0] pwdata_i,
  output logic [31:0] prdata_o,
  output logic [15:0] brr_o,
  output logic        ue_o, te_o, re_o, m_o, pce_o, ps_o,
  output logic [1:0]  stop_o,
  output logic [7:0]  tx_data_o,
  output logic        tx_start_o,
  input  logic        tx_busy_i, tx_done_i,
  input  logic [7:0]  rx_data_i,
  input  logic        rx_valid_i, rx_fe_i, rx_pe_i,
  output logic        irq_o
);
  localparam logic [7:0] ADDR_SR  = 8'h00;
  localparam logic [7:0] ADDR_DR  = 8'h04;
  localparam logic [7:0] ADDR_BRR = 8'h08;
  localparam logic [7:0] ADDR_CR1 = 8'h0C;
  localparam logic [7:0] ADDR_CR2 = 8'h10;

  logic [31:0] cr1_q, cr2_q;
  logic [15:0] brr_q;
  logic [7:0]  tdr_q, rdr_q;
  logic        txe_q, tc_q, rxne_q, ore_q, fe_q, pe_q;

  wire apb_wr = psel_i & penable_i & pwrite_i;
  wire apb_rd = psel_i & penable_i & ~pwrite_i;

  // Dual physical registers share DR offset 0x04
  always_ff @(posedge pclk_i or negedge presetn_i) begin
    if (!presetn_i) begin
      cr1_q <= '0; cr2_q <= '0; brr_q <= '0;
      tdr_q <= '0; rdr_q <= '0;
      txe_q <= 1'b1; tc_q <= 1'b1;
      rxne_q <= 1'b0; ore_q <= 1'b0; fe_q <= 1'b0; pe_q <= 1'b0;
      tx_start_o <= 1'b0;
    end else begin
      tx_start_o <= 1'b0;
      // APB Writes (CPU -> UART)
      if (apb_wr) begin
        case (paddr_i)
          ADDR_DR:  begin tdr_q <= pwdata_i[7:0]; txe_q <= 1'b0; tc_q <= 1'b0; tx_start_o <= 1'b1; end
          ADDR_BRR: brr_q <= pwdata_i[15:0];
          ADDR_CR1: cr1_q <= pwdata_i;
          ADDR_CR2: cr2_q <= pwdata_i;
          default: ;
        endcase
      end
      // TX Hardware Handshake (TDR -> TX Shift Reg -> Wire)
      if (tx_start_o && !tx_busy_i) txe_q <= 1'b1;
      if (tx_done_i)                tc_q  <= 1'b1;
      // RX Hardware Latch (RX Shift Reg -> RDR)
      if (rx_valid_i) begin
        if (rxne_q) ore_q <= 1'b1; // Overrun: CPU missed prior byte!
        else        rdr_q <= rx_data_i;
        rxne_q <= 1'b1;
        fe_q   <= fe_q | rx_fe_i;
        pe_q   <= pe_q | rx_pe_i;
      end
      // CPU Reads DR -> clears RXNE flag
      if (apb_rd && paddr_i == ADDR_DR) rxne_q <= 1'b0;
    end
  end

  assign brr_o     = brr_q;
  assign tx_data_o = tdr_q;
  assign irq_o     = (cr1_q[5] & (rxne_q | ore_q)) | (cr1_q[7] & txe_q);
  assign {ue_o, m_o, pce_o, ps_o} = {cr1_q[13], cr1_q[12], cr1_q[10], cr1_q[9]};
  assign {te_o, re_o, stop_o}     = {cr1_q[3], cr1_q[2], cr2_q[13:12]};
  always_comb begin
    case (paddr_i)
      ADDR_SR:  prdata_o = {24'd0, txe_q, tc_q, rxne_q, 1'b0, ore_q, 1'b0, fe_q, pe_q};
      ADDR_DR:  prdata_o = {24'd0, rdr_q};
      ADDR_BRR: prdata_o = {16'd0, brr_q};
      ADDR_CR1: prdata_o = cr1_q;
      ADDR_CR2: prdata_o = cr2_q;
      default:  prdata_o = 32'd0;
    endcase
  end
endmodule`,
  },

  baud_gen: {
    id: 'baud_gen',
    fileName: 'baud_gen.sv',
    title: 'baud_gen.sv (16× Baud Generator)',
    code: `// Fractional 16x Oversampling Baud Rate Generator (Q12.4 BRR)
module baud_gen (
  input  logic        pclk_i,
  input  logic        presetn_i,
  input  logic        enable_i,
  input  logic [15:0] brr_i,           // [15:4] Mantissa, [3:0] Fraction
  output logic        baud_tick_16x_o  // 16 ticks per single UART bit
);
  logic [11:0] mantissa_w;
  logic [3:0]  frac_w;
  logic [11:0] div_cnt_q;
  logic [3:0]  frac_acc_q;
  logic        carry_w;

  assign mantissa_w = brr_i[15:4];
  assign frac_w     = brr_i[3:0];

  // Accumulate fractional remainder (1/16 step per tick)
  assign {carry_w, frac_acc_q} = {1'b0, frac_acc_q} + {1'b0, frac_w};

  always_ff @(posedge pclk_i or negedge presetn_i) begin
    if (!presetn_i || !enable_i) begin
      div_cnt_q       <= 12'd0;
      baud_tick_16x_o <= 1'b0;
    end else if (div_cnt_q + 12'd1 >= mantissa_w + carry_w) begin
      div_cnt_q       <= 12'd0;
      baud_tick_16x_o <= 1'b1; // Emit 16x sample tick
    end else begin
      div_cnt_q       <= div_cnt_q + 12'd1;
      baud_tick_16x_o <= 1'b0;
    end
  end
endmodule`,
  },

  uart_tx: {
    id: 'uart_tx',
    fileName: 'uart_tx.sv',
    title: 'uart_tx.sv (TX FSM & Shift Reg)',
    code: `// UART Transmitter FSM (LSB First, 16x bit duration)
module uart_tx (
  input  logic       pclk_i, presetn_i, enable_i,
  input  logic       tick_16x_i,
  input  logic       pce_i, ps_i, m_i,
  input  logic [1:0] stop_i,
  input  logic [7:0] tx_data_i,
  input  logic       tx_start_i,
  output logic       tx_busy_o, tx_done_o, tx_o
);
  typedef enum logic [2:0] {
    ST_IDLE, ST_START, ST_DATA, ST_PARITY, ST_STOP
  } tx_state_e;

  tx_state_e  state_q;
  logic [7:0] tx_shift_q;
  logic [3:0] os_cnt_q;
  logic [2:0] bit_idx_q;
  logic       parity_bit_q;

  assign tx_busy_o = (state_q != ST_IDLE);

  always_ff @(posedge pclk_i or negedge presetn_i) begin
    if (!presetn_i || !enable_i) begin
      state_q <= ST_IDLE; tx_shift_q <= '0;
      os_cnt_q <= '0; bit_idx_q <= '0;
      tx_o <= 1'b1; tx_done_o <= 1'b0;
    end else begin
      tx_done_o <= 1'b0;
      case (state_q)
        ST_IDLE: begin
          tx_o <= 1'b1;
          if (tx_start_i) begin
            tx_shift_q   <= tx_data_i;
            parity_bit_q <= (^tx_data_i) ^ ps_i;
            os_cnt_q     <= 4'd0;
            state_q      <= ST_START;
          end
        end
        ST_START: begin
          tx_o <= 1'b0; // Drive Start bit LOW for 16 ticks
          if (tick_16x_i) begin
            if (os_cnt_q == 4'd15) begin os_cnt_q <= '0; bit_idx_q <= '0; state_q <= ST_DATA; end
            else os_cnt_q <= os_cnt_q + 4'd1;
          end
        end
        ST_DATA: begin
          tx_o <= tx_shift_q[0]; // Shift LSB first
          if (tick_16x_i) begin
            if (os_cnt_q == 4'd15) begin
              os_cnt_q   <= '0;
              tx_shift_q <= {1'b0, tx_shift_q[7:1]};
              if (bit_idx_q == (m_i ? 3'd6 : 3'd7)) state_q <= pce_i ? ST_PARITY : ST_STOP;
              else bit_idx_q <= bit_idx_q + 3'd1;
            end else os_cnt_q <= os_cnt_q + 4'd1;
          end
        end
        ST_PARITY: begin
          tx_o <= parity_bit_q; // Even (ps=0) / Odd (ps=1)
          if (tick_16x_i) begin
            if (os_cnt_q == 4'd15) begin os_cnt_q <= '0; state_q <= ST_STOP; end
            else os_cnt_q <= os_cnt_q + 4'd1;
          end
        end
        ST_STOP: begin
          tx_o <= 1'b1; // Drive Stop bit HIGH
          if (tick_16x_i) begin
            if (os_cnt_q == 4'd15) begin
              os_cnt_q <= '0; tx_done_o <= 1'b1; state_q <= ST_IDLE;
            end else os_cnt_q <= os_cnt_q + 4'd1;
          end
        end
        default: state_q <= ST_IDLE;
      endcase
    end
  end
endmodule`,
  },

  uart_rx: {
    id: 'uart_rx',
    fileName: 'uart_rx.sv',
    title: 'uart_rx.sv (2-FF Sync & 16× Oversampler)',
    code: `// UART Receiver: 2-FF Synchronizer + Falling-Edge + 16x Mid-Bit Sampler
module uart_rx (
  input  logic       pclk_i, presetn_i, enable_i,
  input  logic       tick_16x_i,
  input  logic       pce_i, ps_i, m_i,
  input  logic [1:0] stop_i,
  input  logic       rx_i,
  output logic [7:0] rx_data_o,
  output logic       rx_valid_o, rx_fe_o, rx_pe_o
);
  typedef enum logic [2:0] {
    ST_IDLE, ST_START, ST_DATA, ST_PARITY, ST_STOP
  } rx_state_e;

  // Stage 1: 2-FF CDC Synchronizer + Falling-Edge Detector
  logic [1:0] rx_sync_q;
  logic       rx_prev_q;
  wire        rx_s = rx_sync_q[1];
  wire        rx_fall_edge = rx_prev_q & ~rx_s;

  always_ff @(posedge pclk_i or negedge presetn_i) begin
    if (!presetn_i) begin rx_sync_q <= 2'b11; rx_prev_q <= 1'b1; end
    else begin
      rx_sync_q <= {rx_sync_q[0], rx_i};
      rx_prev_q <= rx_s;
    end
  end

  // Stage 2: 16x Oversampling FSM (mid-bit sample at os_cnt_q == 7)
  rx_state_e  state_q;
  logic [7:0] rx_shift_q;
  logic [3:0] os_cnt_q;
  logic [2:0] bit_idx_q;
  logic       pe_lat_q;

  always_ff @(posedge pclk_i or negedge presetn_i) begin
    if (!presetn_i || !enable_i) begin
      state_q <= ST_IDLE; rx_shift_q <= '0; os_cnt_q <= '0;
      rx_valid_o <= 1'b0; rx_fe_o <= 1'b0; rx_pe_o <= 1'b0;
    end else begin
      rx_valid_o <= 1'b0;
      case (state_q)
        ST_IDLE: begin
          if (rx_fall_edge) begin os_cnt_q <= '0; pe_lat_q <= 1'b0; state_q <= ST_START; end
        end
        ST_START: if (tick_16x_i) begin
          if (os_cnt_q == 4'd7) begin // Verify Start bit at center
            if (!rx_s) begin os_cnt_q <= '0; bit_idx_q <= '0; state_q <= ST_DATA; end
            else state_q <= ST_IDLE; // Glitch rejected
          end else os_cnt_q <= os_cnt_q + 4'd1;
        end
        ST_DATA: if (tick_16x_i) begin
          if (os_cnt_q == 4'd15) begin
            os_cnt_q   <= '0;
            rx_shift_q <= {rx_s, rx_shift_q[7:1]}; // Sample LSB first
            if (bit_idx_q == (m_i ? 3'd6 : 3'd7)) state_q <= pce_i ? ST_PARITY : ST_STOP;
            else bit_idx_q <= bit_idx_q + 3'd1;
          end else os_cnt_q <= os_cnt_q + 4'd1;
        end
        ST_PARITY: if (tick_16x_i) begin
          if (os_cnt_q == 4'd15) begin
            os_cnt_q <= '0;
            pe_lat_q <= (rx_s != ((^rx_shift_q) ^ ps_i)); // Check Parity
            state_q  <= ST_STOP;
          end else os_cnt_q <= os_cnt_q + 4'd1;
        end
        ST_STOP: if (tick_16x_i) begin
          if (os_cnt_q == 4'd15) begin
            rx_data_o  <= rx_shift_q;
            rx_fe_o    <= ~rx_s;      // Framing Error if Stop bit != 1
            rx_pe_o    <= pe_lat_q;
            rx_valid_o <= 1'b1;       // Latch RDR & assert SR.RXNE
            state_q    <= ST_IDLE;
          end else os_cnt_q <= os_cnt_q + 4'd1;
        end
        default: state_q <= ST_IDLE;
      endcase
    end
  end
endmodule`,
  },
};

export const C_DRIVER_CODE = `// STM32 / CMSIS-style UART Register Map
typedef struct {
  volatile uint32_t SR;   /* 0x00 Status Register  (reset 0x000000C0) */
  volatile uint32_t DR;   /* 0x04 Data Register    (Write TDR / Read RDR) */
  volatile uint32_t BRR;  /* 0x08 Baud Rate Reg    (Mantissa[15:4] Frac[3:0]) */
  volatile uint32_t CR1;  /* 0x0C Control Reg 1    (UE, M, PCE, PS, IE, TE, RE) */
  volatile uint32_t CR2;  /* 0x10 Control Reg 2    (STOP[13:12]) */
} UART_TypeDef;

#define UART1_BASE  0x40011000UL
#define UART1       ((UART_TypeDef *)UART1_BASE)

void uart1_init_and_loopback(uint8_t byte_to_send) {
  /* 1. Reset state: SR = 0x000000C0 (TXE=1, TC=1) */
  /* 2. Configure 16x fractional baud rate divider */
  UART1->BRR = brr_value;

  /* 3. Configure Stop bits in CR2 */
  UART1->CR2 = cr2_value;

  /* 4. Enable UART (UE), Transmitter (TE), Receiver (RE) & IRQ */
  UART1->CR1 = cr1_value;

  /* 5. Wait until TDR empty, then write byte to DR (TDR) */
  while (!(UART1->SR & UART_SR_TXE)) { }
  UART1->DR = byte_to_send;  /* Hardware clears TXE & TC, triggers tx_start */

  /* 6. Hardware shifts Start -> Data -> [Parity] -> Stop out on TX */
  /* 7. RX 2-FF sync + 16x oversampler shifts bits into RX Shift Reg */
  /* 8. On Stop sample: RDR <- rx_shift, SR.RXNE = 1, irq_o = 1 (if RXNEIE) */

  /* 9. CPU / ISR reads received byte from DR (RDR), clearing RXNE */
  while (!(UART1->SR & UART_SR_RXNE)) { }
  uint8_t received = (uint8_t)(UART1->DR & 0xFF);
}`;
