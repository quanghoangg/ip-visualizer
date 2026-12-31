# IP Visualizer — Silicon, Register & RTL Explorer

Interactive, bilingual (**VI / EN**) hardware IP visualizer running 100% client-side in the browser and automatically tested, built, and deployed via **GitHub Actions + GitHub Pages**.

- **Live Demo:** https://quanghoangg.github.io/ip-visualizer/
- **Repository:** https://github.com/quanghoangg/ip-visualizer

## Features (UART IP — Ready)

1. **STM32 / CMSIS-style C Register Struct (`UART_TypeDef`):**
   - Complete register map at base `0x40011000UL`: `SR` (`+0x00`), `DR` (`+0x04`, dual physical `TDR`/`RDR`), `BRR` (`+0x08`, Q12.4 fractional divider), `CR1` (`+0x0C`), `CR2` (`+0x10`).
   - Live bit-by-bit inspection highlighting every bit change (`0 → 1`, `1 → 0`) and error flags (`ORE`, `FE`, `PE`) directly synced with the timeline slider.
2. **Interactive Internal RTL Block Diagram (`uart_top.sv`):**
   - Animated signal flow across `CPU/APB Master` → `uart_regs` ↔ `baud_gen` (16×) → `uart_tx` (Shift Register + FSM) → Serial Loopback → `2-FF Sync` → `uart_rx` (16× Mid-Bit Oversampler + RX Shift Register) → `irq_o`.
   - Click any block to inspect its full **input/output port specs** and jump straight to its SystemVerilog source file.
3. **Timeline Scrubber & Synchronized Waveform:**
   - Scrub freely tick-by-tick (`1/16 bit`) or step `±1 bit`, click milestone chips, or drag directly on the logic analyzer waveform (`tx_o`, `rx_i`, `rx_sync_q[1]`, `SR.TXE`, `SR.TC`, `SR.RXNE`, `irq_o`).
4. **SystemVerilog (`.sv`), C Driver & Event Trace:**
   - 5 SystemVerilog modules (`uart_top.sv`, `uart_regs.sv`, `baud_gen.sv`, `uart_tx.sv`, `uart_rx.sv`) plus bare-metal C code, auto-highlighting the exact lines executing at the current tick.
5. **Configurable Frames & Fault Injection:**
   - Test arbitrary bytes, frames (`8N1`, `8E1`, `8O1`, `7E2`), baudrates (`9600`–`115200` with live `BRR` calculation), and fault scenarios (**Parity Noise → `PE`**, **Baud Drift → `FE`**, **Overrun → `ORE`**).

## Local Development

```bash
npm install
npm run dev        # Start local Vite dev server
npm run typecheck  # TypeScript check
npm run test       # Run Vitest simulation tests
npm run build      # Build static site into dist/
```

## Multi-IP Roadmap & Adding a New Peripheral

The app separates shared platform chrome (`src/platform/`) from IP modules (`src/ips/`). To add `SPI`, `I2C`, `Timer/PWM`, or `DMA`, create `src/ips/<id>/`:

```text
src/ips/<id>/
  ├── registers.ts       # C struct & bitfield metadata
  ├── ports.ts           # Internal block & port specs
  ├── hdl.ts             # SystemVerilog (.sv) + C driver code
  ├── simulator.ts       # Deterministic tick-accurate engine
  └── <Id>Visualizer.tsx # UI composing shared TimelineControls
```

Then register the new module in `src/ips/registry.ts` and render it in `src/App.tsx`.
