import type { DmaHdlModuleId } from './ports';

export interface HdlModuleSource {
  id: DmaHdlModuleId;
  fileName: string;
  title: string;
  code: string;
}

export interface LineRange {
  start: number; // 1-indexed inclusive
  end: number;   // 1-indexed inclusive
}

/**
 * Finds the 1-indexed line range spanning from a start marker to an end marker.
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

export const DMA_HDL_MODULES: Record<DmaHdlModuleId, HdlModuleSource> = {
  dma_top: {
    id: 'dma_top',
    fileName: 'dma_top.sv',
    title: 'dma_top.sv (Top Integration)',
    code: `// Top-level Single-Channel AHB-Lite DMA Controller (STM32-style)
module dma_top (
  input  logic        hclk_i,
  input  logic        hresetn_i,
  // CPU Register Configuration Interface
  input  logic        cfg_sel_i,
  input  logic        cfg_write_i,
  input  logic [7:0]  cfg_addr_i,
  input  logic [31:0] cfg_wdata_i,
  output logic [31:0] cfg_rdata_o,
  // Peripheral DMA Request & Interrupt
  input  logic        dreq_i,
  output logic        irq_o,
  // AHB-Lite Master Interface
  output logic [31:0] haddr_o,
  output logic [1:0]  htrans_o,
  output logic        hwrite_o,
  output logic [2:0]  hsize_o,
  output logic [31:0] hwdata_o,
  input  logic [31:0] hrdata_i,
  input  logic        hready_i,
  input  logic        hresp_i
);
  logic [31:0] ccr_w, cpar_w, cmar_w;
  logic [15:0] cndtr_w;
  logic        gnt_w, bus_busy_w, beat_done_w, bus_err_w;
  logic        fifo_push_w, fifo_pop_w, fifo_full_w, fifo_empty_w;
  logic [31:0] fifo_rdata_w;
  logic [2:0]  fifo_level_w;

  dma_regs u_regs (
    .hclk_i(hclk_i), .hresetn_i(hresetn_i),
    .cfg_sel_i(cfg_sel_i), .cfg_write_i(cfg_write_i),
    .cfg_addr_i(cfg_addr_i), .cfg_wdata_i(cfg_wdata_i), .cfg_rdata_o(cfg_rdata_o),
    .beat_done_i(beat_done_w), .bus_err_i(bus_err_w),
    .ccr_o(ccr_w), .cndtr_o(cndtr_w), .cpar_o(cpar_w), .cmar_o(cmar_w),
    .irq_o(irq_o)
  );

  dma_arbiter u_arb (
    .hclk_i(hclk_i), .hresetn_i(hresetn_i),
    .ch1_en_i(ccr_w[0]), .mem2mem_i(ccr_w[14]), .pl_i(ccr_w[13:12]),
    .dreq_i(dreq_i), .cndtr_nz_i(|cndtr_w), .bus_busy_i(bus_busy_w),
    .gnt_ch1_o(gnt_w)
  );

  dma_fifo u_fifo (
    .hclk_i(hclk_i), .hresetn_i(hresetn_i), .flush_i(bus_err_w),
    .push_i(fifo_push_w), .wdata_i(hrdata_i),
    .pop_i(fifo_pop_w), .rdata_o(fifo_rdata_w),
    .full_o(fifo_full_w), .empty_o(fifo_empty_w), .level_o(fifo_level_w)
  );

  dma_ahb_master u_ahb (
    .hclk_i(hclk_i), .hresetn_i(hresetn_i),
    .gnt_i(gnt_w), .dir_i(ccr_w[4]), .psize_i(ccr_w[9:8]), .msize_i(ccr_w[11:10]),
    .cpar_i(cpar_w), .cmar_i(cmar_w),
    .fifo_push_o(fifo_push_w), .fifo_pop_o(fifo_pop_w), .fifo_rdata_i(fifo_rdata_w),
    .bus_busy_o(bus_busy_w), .beat_done_o(beat_done_w), .bus_err_o(bus_err_w),
    .haddr_o(haddr_o), .htrans_o(htrans_o), .hwrite_o(hwrite_o), .hsize_o(hsize_o),
    .hwdata_o(hwdata_o), .hready_i(hready_i), .hresp_i(hresp_i)
  );
endmodule`,
  },

  dma_regs: {
    id: 'dma_regs',
    fileName: 'dma_regs.sv',
    title: 'dma_regs.sv (Channel 1 Register Bank)',
    code: `// STM32-style DMA1 Channel 1 Register Bank (ISR, IFCR, CCR1, CNDTR1, CPAR1, CMAR1)
module dma_regs (
  input  logic        hclk_i, hresetn_i,
  input  logic        cfg_sel_i, cfg_write_i,
  input  logic [7:0]  cfg_addr_i,
  input  logic [31:0] cfg_wdata_i,
  output logic [31:0] cfg_rdata_o,
  input  logic        beat_done_i, bus_err_i,
  output logic [31:0] ccr_o, cpar_o, cmar_o,
  output logic [15:0] cndtr_o,
  output logic        irq_o
);
  localparam logic [7:0] ADDR_ISR    = 8'h00;
  localparam logic [7:0] ADDR_IFCR   = 8'h04;
  localparam logic [7:0] ADDR_CCR1   = 8'h08;
  localparam logic [7:0] ADDR_CNDTR1 = 8'h0C;
  localparam logic [7:0] ADDR_CPAR1  = 8'h10;
  localparam logic [7:0] ADDR_CMAR1  = 8'h14;

  logic [31:0] ccr_q, cpar_q, cmar_q, cpar_base_q, cmar_base_q;
  logic [15:0] cndtr_q, cndtr_reload_q;
  logic        tcif_q, htif_q, teif_q;

  wire [2:0] p_step_w = 3'd1 << ccr_q[9:8];   // 1, 2, or 4 bytes
  wire [2:0] m_step_w = 3'd1 << ccr_q[11:10]; // 1, 2, or 4 bytes
  wire       gif_w    = tcif_q | htif_q | teif_q;

  always_ff @(posedge hclk_i or negedge hresetn_i) begin
    if (!hresetn_i) begin
      ccr_q <= '0; cndtr_q <= '0; cndtr_reload_q <= '0;
      cpar_q <= '0; cmar_q <= '0; cpar_base_q <= '0; cmar_base_q <= '0;
      tcif_q <= 1'b0; htif_q <= 1'b0; teif_q <= 1'b0;
    end else begin
      // CPU register writes
      if (cfg_sel_i && cfg_write_i) begin
        case (cfg_addr_i)
          ADDR_IFCR: begin
            if (cfg_wdata_i[0]) begin tcif_q <= 1'b0; htif_q <= 1'b0; teif_q <= 1'b0; end
            if (cfg_wdata_i[1]) tcif_q <= 1'b0;
            if (cfg_wdata_i[2]) htif_q <= 1'b0;
            if (cfg_wdata_i[3]) teif_q <= 1'b0;
          end
          ADDR_CCR1:   ccr_q <= cfg_wdata_i;
          ADDR_CNDTR1: begin cndtr_q <= cfg_wdata_i[15:0]; cndtr_reload_q <= cfg_wdata_i[15:0]; end
          ADDR_CPAR1:  begin cpar_q  <= cfg_wdata_i; cpar_base_q <= cfg_wdata_i; end
          ADDR_CMAR1:  begin cmar_q  <= cfg_wdata_i; cmar_base_q <= cfg_wdata_i; end
          default: ;
        endcase
      end
      // AHB bus error (HRESP=ERR): abort channel immediately
      if (bus_err_i) begin
        teif_q   <= 1'b1;
        ccr_q[0] <= 1'b0; // Clear EN to halt DMA
      end else if (beat_done_i && cndtr_q != 16'd0) begin
        cndtr_q <= cndtr_q - 16'd1;
        if (ccr_q[6]) cpar_q <= cpar_q + p_step_w; // PINC
        if (ccr_q[7]) cmar_q <= cmar_q + m_step_w; // MINC
        if ((cndtr_q - 16'd1) == (cndtr_reload_q >> 1)) htif_q <= 1'b1; // Half Transfer
        if (cndtr_q == 16'd1) begin
          tcif_q <= 1'b1; // Transfer Complete
          if (ccr_q[5]) begin // CIRC reload
            cndtr_q <= cndtr_reload_q;
            cpar_q  <= cpar_base_q;
            cmar_q  <= cmar_base_q;
          end
        end
      end
    end
  end

  assign ccr_o   = ccr_q;
  assign cndtr_o = cndtr_q;
  assign cpar_o  = cpar_q;
  assign cmar_o  = cmar_q;
  assign irq_o   = (ccr_q[1] & tcif_q) | (ccr_q[2] & htif_q) | (ccr_q[3] & teif_q);

  always_comb begin
    case (cfg_addr_i)
      ADDR_ISR:    cfg_rdata_o = {28'd0, teif_q, htif_q, tcif_q, gif_w};
      ADDR_CCR1:   cfg_rdata_o = ccr_q;
      ADDR_CNDTR1: cfg_rdata_o = {16'd0, cndtr_q};
      ADDR_CPAR1:  cfg_rdata_o = cpar_q;
      ADDR_CMAR1:  cfg_rdata_o = cmar_q;
      default:     cfg_rdata_o = 32'd0;
    endcase
  end
endmodule`,
  },

  dma_arbiter: {
    id: 'dma_arbiter',
    fileName: 'dma_arbiter.sv',
    title: 'dma_arbiter.sv (Channel Arbiter)',
    code: `// DMA Request & Priority Arbiter (supports MEM2MEM self-trigger)
module dma_arbiter (
  input  logic       hclk_i, hresetn_i,
  input  logic       ch1_en_i, mem2mem_i,
  input  logic [1:0] pl_i,       // Channel priority [1:0]
  input  logic       dreq_i,     // Peripheral request strobe
  input  logic       cndtr_nz_i, // Remaining beats > 0
  input  logic       bus_busy_i,
  output logic       gnt_ch1_o
);
  logic req_pending_d, req_pending_q;

  // Auto-request in MEM2MEM mode, otherwise wait for peripheral dreq_i
  assign req_pending_d = ch1_en_i && cndtr_nz_i && (mem2mem_i || dreq_i);

  always_ff @(posedge hclk_i or negedge hresetn_i) begin
    if (!hresetn_i) begin
      req_pending_q <= 1'b0;
      gnt_ch1_o     <= 1'b0;
    end else begin
      req_pending_q <= req_pending_d;
      if (req_pending_q && !bus_busy_i) begin
        gnt_ch1_o <= 1'b1; // Grant AHB bus to Channel 1 (priority pl_i)
      end else begin
        gnt_ch1_o <= 1'b0;
      end
    end
  end
endmodule`,
  },

  dma_fifo: {
    id: 'dma_fifo',
    fileName: 'dma_fifo.sv',
    title: 'dma_fifo.sv (4-Entry Ring Buffer)',
    code: `// 4-Entry 32-bit Synchronous Ring FIFO (decouples AHB Read & Write)
module dma_fifo (
  input  logic        hclk_i, hresetn_i, flush_i,
  input  logic        push_i,
  input  logic [31:0] wdata_i,
  input  logic        pop_i,
  output logic [31:0] rdata_o,
  output logic        full_o, empty_o,
  output logic [2:0]  level_o
);
  logic [31:0] mem_q [0:3];
  logic [1:0]  wr_ptr_q, rd_ptr_q;
  logic [2:0]  count_q;

  assign rdata_o = mem_q[rd_ptr_q];
  assign full_o  = (count_q == 3'd4);
  assign empty_o = (count_q == 3'd0);
  assign level_o = count_q;

  always_ff @(posedge hclk_i or negedge hresetn_i) begin
    if (!hresetn_i || flush_i) begin
      wr_ptr_q <= 2'd0;
      rd_ptr_q <= 2'd0;
      count_q  <= 3'd0;
    end else begin
      case ({push_i && !full_o, pop_i && !empty_o})
        2'b10: begin
          mem_q[wr_ptr_q] <= wdata_i;       // Push AHB READ beat
          wr_ptr_q        <= wr_ptr_q + 2'd1;
          count_q         <= count_q + 3'd1;
        end
        2'b01: begin
          rd_ptr_q <= rd_ptr_q + 2'd1;      // Pop to AHB WRITE bus
          count_q  <= count_q - 3'd1;
        end
        2'b11: begin
          mem_q[wr_ptr_q] <= wdata_i;
          wr_ptr_q        <= wr_ptr_q + 2'd1;
          rd_ptr_q        <= rd_ptr_q + 2'd1;
        end
        default: ;
      endcase
    end
  end
endmodule`,
  },

  dma_ahb_master: {
    id: 'dma_ahb_master',
    fileName: 'dma_ahb_master.sv',
    title: 'dma_ahb_master.sv (AHB-Lite Master FSM)',
    code: `// AHB-Lite Bus Master FSM: READ -> FIFO Push -> WRITE -> Beat Done
module dma_ahb_master (
  input  logic        hclk_i, hresetn_i,
  input  logic        gnt_i, dir_i,
  input  logic [1:0]  psize_i, msize_i,
  input  logic [31:0] cpar_i, cmar_i,
  output logic        fifo_push_o, fifo_pop_o,
  input  logic [31:0] fifo_rdata_i,
  output logic        bus_busy_o, beat_done_o, bus_err_o,
  output logic [31:0] haddr_o,
  output logic [1:0]  htrans_o,
  output logic        hwrite_o,
  output logic [2:0]  hsize_o,
  output logic [31:0] hwdata_o,
  input  logic        hready_i, hresp_i
);
  localparam logic [1:0] HTRANS_IDLE   = 2'b00;
  localparam logic [1:0] HTRANS_NONSEQ = 2'b10;

  typedef enum logic [2:0] {
    ST_IDLE, ST_RD_ADDR, ST_RD_DATA, ST_WR_ADDR, ST_WR_DATA, ST_ERR
  } ahb_state_e;

  ahb_state_e state_q, state_d;
  wire [31:0] src_addr_w = dir_i ? cmar_i : cpar_i;
  wire [31:0] dst_addr_w = dir_i ? cpar_i : cmar_i;

  always_ff @(posedge hclk_i or negedge hresetn_i) begin
    if (!hresetn_i) state_q <= ST_IDLE;
    else            state_q <= state_d;
  end

  always_comb begin
    state_d     = state_q;
    htrans_o    = HTRANS_IDLE;
    hwrite_o    = 1'b0;
    haddr_o     = 32'd0;
    hsize_o     = {1'b0, dir_i ? msize_i : psize_i};
    hwdata_o    = fifo_rdata_i;
    fifo_push_o = 1'b0;
    fifo_pop_o  = 1'b0;
    beat_done_o = 1'b0;
    bus_err_o   = 1'b0;
    bus_busy_o  = (state_q != ST_IDLE);

    case (state_q)
      ST_IDLE: if (gnt_i) state_d = ST_RD_ADDR;
      ST_RD_ADDR: begin
        htrans_o = HTRANS_NONSEQ;
        hwrite_o = 1'b0;
        haddr_o  = src_addr_w;
        if (hready_i) state_d = ST_RD_DATA;
      end
      ST_RD_DATA: begin
        if (hresp_i)       state_d = ST_ERR;
        else if (hready_i) begin fifo_push_o = 1'b1; state_d = ST_WR_ADDR; end
      end
      ST_WR_ADDR: begin
        htrans_o = HTRANS_NONSEQ;
        hwrite_o = 1'b1;
        haddr_o  = dst_addr_w;
        hsize_o  = {1'b0, dir_i ? psize_i : msize_i};
        if (hready_i) state_d = ST_WR_DATA;
      end
      ST_WR_DATA: begin
        hwrite_o = 1'b1;
        if (hresp_i)       state_d = ST_ERR;
        else if (hready_i) begin fifo_pop_o = 1'b1; beat_done_o = 1'b1; state_d = ST_IDLE; end
      end
      ST_ERR: begin
        bus_err_o = 1'b1; // Abort transfer & set ISR.TEIF1
        state_d   = ST_IDLE;
      end
      default: state_d = ST_IDLE;
    endcase
  end
endmodule`,
  },
};

export const C_DRIVER_CODE = `// STM32 / CMSIS-style DMA Register Map (AHB Bus Master)
typedef struct {
  volatile uint32_t ISR;     /* 0x00 Interrupt Status   (GIF1/TCIF1/HTIF1/TEIF1) */
  volatile uint32_t IFCR;    /* 0x04 Interrupt Clear    (CGIF1/CTCIF1/CHTIF1/CTEIF1) */
  volatile uint32_t CCR1;    /* 0x08 Channel 1 Config   (EN, IE, DIR, CIRC, INC, SIZE) */
  volatile uint32_t CNDTR1;  /* 0x0C Remaining Beats    (4 or 8 beats) */
  volatile uint32_t CPAR1;   /* 0x10 Peripheral Addr    (default UART1->DR) */
  volatile uint32_t CMAR1;   /* 0x14 Memory Addr        (default SRAM buffer) */
} DMA_TypeDef;

#define DMA1_BASE  0x40020000UL
#define DMA1       ((DMA_TypeDef *)DMA1_BASE)

void dma1_ch1_start_transfer(uint32_t cpar, uint32_t cmar, uint16_t beats, uint32_t ccr) {
  /* 1. Reset state: CCR1 = 0, CNDTR1 = 0, ISR = 0 */
  /* 2. Program peripheral (or M2M source) address */
  DMA1->CPAR1 = cpar;

  /* 3. Program SRAM memory buffer address */
  DMA1->CMAR1 = cmar;

  /* 4. Load beat count (decrements after each AHB WRITE) */
  DMA1->CNDTR1 = beats;

  /* 5. Configure DIR/CIRC/PINC/MINC/PSIZE/MSIZE/MEM2MEM & set EN = 1 */
  DMA1->CCR1 = ccr | DMA_CCR_EN;

  /* 6. CPU enters IDLE (zero CPU bus overhead during beats!) */
  /*    Each beat: dreq -> arbiter -> AHB READ -> FIFO -> AHB WRITE */
  /*    Half transfer (CNDTR1 == N/2): ISR.HTIF1 = 1, irq_o = 1 */
  /*    Complete (CNDTR1 == 0): ISR.TCIF1 = 1 (CIRC reloads pointers) */
  /*    AHB HRESP=ERR: ISR.TEIF1 = 1, CCR1.EN = 0, irq_o = 1 (abort!) */
  __WFI();

  /* 7. ISR wakes up & clears Channel 1 flags via IFCR */
  DMA1->IFCR = DMA_IFCR_CTCIF1 | DMA_IFCR_CHTIF1 | DMA_IFCR_CGIF1;
}`;
