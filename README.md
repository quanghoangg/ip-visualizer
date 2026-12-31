# IP Visualizer — Silicon, Register & RTL Explorer

Interactive, bilingual (**VI / EN**) hardware IP visualizer running 100% client-side in the browser and automatically tested, built, and deployed via **GitHub Actions + GitHub Pages**.

- **Live Demo:** https://quanghoangg.github.io/ip-visualizer/
- **Repository:** https://github.com/quanghoangg/ip-visualizer

## Live Hardware IPs (9 Ready)

Every IP module provides an STM32/CMSIS-style C register struct & bitfield inspector, animated internal RTL block diagram (with Spotlight, moving wire tokens, live register-delta callouts, and collapsible Port Inspector), click-to-seek WaveDrom-style waveform, 5 SystemVerilog (`.sv`) modules + bare-metal C driver with tick-synced line highlights, event log, and **Single / Split** layout modes.

| IP | Base Address | Bus | Key Features & Faults |
| --- | --- | --- | --- |
| **UART** | `0x40011000UL` | APB | `SR`/`DR` (`TDR`/`RDR`)/`BRR` (Q12.4 fractional 16× baud)/`CR1`/`CR2`, `8N1`/`8E1`/`8O1`/`7E2`, 2-FF sync & mid-bit oversampler, `PE` / `FE` / `ORE` faults |
| **SPI** | `0x40013000UL` | APB | `CR1`/`CR2`/`SR`/`DR`, Mode 0–3 (`CPOL`/`CPHA`), prescaler `BR` (`/2..256`), 8/16-bit `MSB`/`LSB` full-duplex `MOSI`/`MISO`, `NSS`, `OVR` & `MODF` faults |
| **I2C** | `0x40005400UL` | APB | `CR1`/`CR2`/`OAR1`/`DR`/`SR1`/`SR2`/`CCR`, open-drain `SDA`/`SCL` with pull-ups, `START`/`STOP`, 7-bit addr + `R/W`, Sm (`100k`) / Fm (`400k`), `NACK` (`AF`), `ARLO` & clock stretching |
| **Timer/PWM** | `0x40000000UL` | APB | `CR1`/`DIER`/`SR`/`CCMR1`/`CCER`/`CNT`/`PSC`/`ARR`/`CCR1`, `PSC` divider (`ck_cnt`), Up/Down/Center (`CMS=11`), PWM Mode 1/2, Input Capture & Overcapture (`CC1OF`) |
| **DMA** | `0x40020000UL` | AHB | `ISR`/`IFCR`/`CCR1`/`CNDTR1`/`CPAR1`/`CMAR1`, CPU-offloaded `M2P`/`P2M`/`M2M`, 4-entry FIFO, 8/16/32-bit `MINC`/`PINC`, `HTIF1`/`TCIF1`, Circular reload & AHB error abort (`TEIF1`) |
| **ADC** | `0x40012400UL` | APB2 | `SR`/`CR1`/`CR2`/`SMPR`/`HTR`/`DR`, S&H capacitor charging, 8/10/12-bit SAR binary search (`Vdac` vs `Vin`), right/left `DR` alignment, `EOC`/`IRQ`, `AWD` threshold & `OVR` overrun |
| **WDT** | `0x40002C00UL` | APB1 | `CR`/`CFR`/`SR` (`WWDG`), prescaler `WDGTB` (`÷1`/`÷2`/`÷4`), 7-bit downcounter `T[6:0]`, safe feed window `[0x40..W]`, free-window mode (`W=0x7F`), early wakeup `EWIF` (`0x40`) & early-feed/timeout reset (`0x3F`) |
| **GPIO** | `0x40020000UL` | AHB1 | `MODER`/`OTYPER`/`PUPDR`/`IDR`/`ODR`/`BSRR`/`LCKR` (`PA0–PA7`), P-MOS/N-MOS + Pull-Up/Pull-Down (Push-Pull/Open-Drain/`Hi-Z`), Schmitt + 2-FF sync, atomic `BSRR` vs ISR `RMW` race & 4-step `LCKR` lock |
| **Flash Ctrl** | `0x40023C00UL` | AHB/APB | `ACR`/`KEYR`/`SR`/`CR`/`OPTCR`, 0–3 wait-state `HREADY` stalls, 2-step `KEY1`/`KEY2` unlock (`HARD_LOCK`), HV charge-pump sector erase (`0xFFFFFFFF`), `1→0` programming, `EOP`/`BSY`, `WRPERR` & `PGPERR` faults |

## Shared Platform Experience

- **Bilingual UI (VI / EN):** Toggle seamlessly in the top header; standard hardware/RTL terms remain in English.
- **Single & Split Layouts:** Switch between stacked single-column view and side-by-side split view (`lg:grid-cols-2`) with a sticky 3-tab right panel (**Registers & Struct**, **Code (`.sv` / C)**, **Events**). Persisted in `localStorage`.
- **Synchronized Timeline Controls:** Play/pause (`Space`), step `±1 tick` (`←`/`→`), skip by IP-specific unit (`Shift+←`/`→` — bit, SCL clock, counter cycle, or DMA beat via optional `stepLabel` / `stepTooltip` props), playback speed (`0.1×`–`4×`), milestone chips, and click-to-seek waveforms.

## Local Development

```bash
npm install
npm run dev        # Start local Vite dev server
npm run typecheck  # TypeScript check
npm run test       # Run Vitest simulation tests
npm run build      # Build static site into dist/
```

## Multi-IP Architecture

The codebase cleanly separates shared platform UI/types (`src/platform/`) from self-contained IP modules (`src/ips/`). To keep initial bundle size fast as the catalog grows, **`UartVisualizer` loads eagerly** as the default landing module while the other 8 IP visualizers (`spi`, `i2c`, `timer`, `dma`, `adc`, `wdt`, `gpio`, `flash_ctrl`) are **code-split via `React.lazy()` and `<Suspense>`** into on-demand Vite chunks with a warm-paper loading fallback (`#F3EFE8` / `#D2C8B8`).

```text
src/
├── App.tsx                        # Active IP switcher, React.lazy code-splitting & layout state
├── platform/
│   ├── i18n.ts                    # Bilingual helper (tr) & shared labels
│   ├── types.ts                   # Shared RegisterDef, RegisterAccess, PortDef, IpModuleMeta, SimEvent
│   └── components/
│       ├── PlatformShell.tsx      # Sticky single-row header, 9-IP nav, VI/EN & Single/Split toggles
│       └── TimelineControls.tsx   # Scrubber, milestones, narration, optional stepLabel
└── ips/
    ├── registry.ts                # Metadata & ready status for all 9 IPs
    ├── uart/                      # Eagerly loaded default module (registers, ports, hdl, sim, UI, tests)
    ├── spi/                       # Lazy-loaded chunk
    ├── i2c/                       # Lazy-loaded chunk
    ├── timer/                     # Lazy-loaded chunk
    ├── dma/                       # Lazy-loaded chunk
    ├── adc/                       # Lazy-loaded chunk
    ├── wdt/                       # Lazy-loaded chunk
    ├── gpio/                      # Lazy-loaded chunk
    └── flash_ctrl/                # Lazy-loaded chunk
```

### Adding Another Peripheral

Create `src/ips/<id>/` following the standard module layout:

```text
src/ips/<id>/
├── registers.ts            # C struct & bitfield metadata
├── ports.ts                # Internal block & port specs
├── hdl.ts                  # SystemVerilog (.sv) modules + C driver + findLineRange
├── simulator.ts            # Deterministic tick-accurate engine
├── <Id>ConfigBar.tsx       # Compact configuration toolbar
├── <Id>RegisterPanel.tsx   # C struct + bitfield inspector
├── <Id>RtlDiagram.tsx      # Animated SVG RTL block diagram + Port Inspector
├── <Id>Waveform.tsx        # Click-to-seek WaveDrom-style SVG waveform
├── <Id>CodePanel.tsx       # .sv / C / Events viewer
├── <Id>Visualizer.tsx      # Exports <Id>Visualizer({ locale, layoutMode })
└── __tests__/
    └── simulator.test.ts   # Protocol & highlight line-bound unit tests
```

Then register the new module in `src/ips/registry.ts` and add a `React.lazy()` entry for it in `src/App.tsx`.
