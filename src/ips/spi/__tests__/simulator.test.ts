import { describe, expect, it } from 'vitest';
import { C_DRIVER_CODE, SPI_HDL_MODULES } from '../hdl';
import {
  prescalerDiv,
  SPI_CR1_MSTR,
  SPI_CR1_SPE,
  SPI_SR_BSY,
  SPI_SR_MODF,
  SPI_SR_OVR,
  SPI_SR_RESET,
  SPI_SR_RXNE,
  SPI_SR_TXE,
} from '../registers';
import { DEFAULT_SPI_CONFIG, simulateSpi } from '../simulator';

describe('SPI Mode 0–3 (CPOL idle & CPHA sampling edges)', () => {
  const cases: Array<{
    mode: number;
    cpol: 0 | 1;
    cpha: 0 | 1;
    expectedIdle: 0 | 1;
    expectedSampleSck: 0 | 1;
    expectedArrow: 'rise' | 'fall';
  }> = [
    { mode: 0, cpol: 0, cpha: 0, expectedIdle: 0, expectedSampleSck: 1, expectedArrow: 'rise' },
    { mode: 1, cpol: 0, cpha: 1, expectedIdle: 0, expectedSampleSck: 0, expectedArrow: 'fall' },
    { mode: 2, cpol: 1, cpha: 0, expectedIdle: 1, expectedSampleSck: 0, expectedArrow: 'fall' },
    { mode: 3, cpol: 1, cpha: 1, expectedIdle: 1, expectedSampleSck: 1, expectedArrow: 'rise' },
  ];

  for (const tc of cases) {
    it(`Mode ${tc.mode} (CPOL=${tc.cpol}, CPHA=${tc.cpha}) drives exact idle level and sampling edge`, () => {
      const sim = simulateSpi({ ...DEFAULT_SPI_CONFIG, cpol: tc.cpol, cpha: tc.cpha });
      expect(sim.mode).toBe(tc.mode);
      expect(sim.snapshots[0].pins.sck).toBe(tc.expectedIdle);

      const sampleSnaps = sim.snapshots.filter((s) => s.clkGen.isSamplingEdge);
      expect(sampleSnaps.length).toBe(8);
      for (const s of sampleSnaps) {
        expect(s.pins.sck).toBe(tc.expectedSampleSck);
        expect(s.pins.sampleArrow).toBe(tc.expectedArrow);
      }

      const last = sim.snapshots[sim.snapshots.length - 1];
      expect(last.pins.sck).toBe(tc.expectedIdle);
      expect(last.pins.nssN).toBe(1);
      expect(last.regs.RX_BUF).toBe(DEFAULT_SPI_CONFIG.rxData);
      expect(last.slave.rxShift).toBe(DEFAULT_SPI_CONFIG.txData);
    });
  }
});

describe('SPI prescaler, data width, bit order & flags', () => {
  it('maps BR[2:0] to PCLK/2..PCLK/256', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(prescalerDiv)).toEqual([
      2, 4, 8, 16, 32, 64, 128, 256,
    ]);
  });

  it('tracks reset, TXE, BSY, RXNE, and IRQ transitions across default 8-bit MSB transfer', () => {
    const sim = simulateSpi(DEFAULT_SPI_CONFIG);
    const { snapshots } = sim;

    expect(snapshots[0].regs.SR).toBe(SPI_SR_RESET);
    expect(snapshots[0].regs.SR & SPI_SR_TXE).toBe(SPI_SR_TXE);
    expect(snapshots[0].regs.SR & SPI_SR_BSY).toBe(0);

    const wrSnap = snapshots.find((s) => s.phaseId === 'cpu_wr_dr' && s.regs.TX_BUF === 0xa5);
    expect(wrSnap).toBeDefined();
    expect(wrSnap!.regs.SR & SPI_SR_TXE).toBe(0);
    expect(wrSnap!.regs.SR & SPI_SR_BSY).toBe(SPI_SR_BSY);

    const loadSnap = snapshots.find((s) => s.phaseId === 'load_shift' && (s.regs.SR & SPI_SR_TXE) !== 0);
    expect(loadSnap).toBeDefined();
    expect(loadSnap!.regs.SR & SPI_SR_BSY).toBe(SPI_SR_BSY);

    const nssLow = snapshots.find((s) => s.phaseId === 'nss_setup');
    expect(nssLow?.pins.nssN).toBe(0);

    const rxLatch = snapshots.find((s) => s.phaseId === 'rx_latch' && (s.regs.SR & SPI_SR_RXNE) !== 0);
    expect(rxLatch).toBeDefined();
    expect(rxLatch!.regs.RX_BUF).toBe(0x3c);
    expect(rxLatch!.irq).toBe(1);

    const last = snapshots[snapshots.length - 1];
    expect(last.regs.SR & SPI_SR_RXNE).toBe(0);
    expect(last.regs.SR & SPI_SR_BSY).toBe(0);
    expect(last.irq).toBe(0);
  });

  it('supports 16-bit full-duplex transfer accurately', () => {
    const sim = simulateSpi({
      ...DEFAULT_SPI_CONFIG,
      dataBits: 16,
      txData: 0xa55a,
      rxData: 0x3cc3,
      cpol: 1,
      cpha: 1,
    });
    const sampleSnaps = sim.snapshots.filter((s) => s.clkGen.isSamplingEdge);
    expect(sampleSnaps.length).toBe(16);

    const last = sim.snapshots[sim.snapshots.length - 1];
    expect(last.regs.RX_BUF).toBe(0x3cc3);
    expect(last.slave.rxShift).toBe(0xa55a);
  });

  it('transmits MSB-first vs LSB-first bit ordering faithfully', () => {
    // 0x81 = 0b1000_0001 -> MSB first sends 1,0,0,0,0,0,0,1; use 0xA2 = 0b1010_0010 (asymmetric)
    const msbSim = simulateSpi({ ...DEFAULT_SPI_CONFIG, txData: 0xa2, rxData: 0x53, bitOrder: 'msb' });
    const lsbSim = simulateSpi({ ...DEFAULT_SPI_CONFIG, txData: 0xa2, rxData: 0x53, bitOrder: 'lsb' });

    const msbSamples = msbSim.snapshots.filter((s) => s.clkGen.isSamplingEdge).map((s) => s.pins.mosi);
    const lsbSamples = lsbSim.snapshots.filter((s) => s.clkGen.isSamplingEdge).map((s) => s.pins.mosi);

    expect(msbSamples).toEqual([1, 0, 1, 0, 0, 0, 1, 0]);
    expect(lsbSamples).toEqual([0, 1, 0, 0, 0, 1, 0, 1]);

    expect(msbSim.snapshots[msbSim.snapshots.length - 1].regs.RX_BUF).toBe(0x53);
    expect(lsbSim.snapshots[lsbSim.snapshots.length - 1].regs.RX_BUF).toBe(0x53);
  });
});

describe('SPI fault injection (OVR & MODF)', () => {
  it('sets SR.OVR=1, irq_o=1, and preserves unread RX_BUF on overrun', () => {
    const sim = simulateSpi({ ...DEFAULT_SPI_CONFIG, txData: 0xa5, rxData: 0x3c, fault: 'ovr' });
    const last = sim.snapshots[sim.snapshots.length - 1];
    expect(last.regs.SR & SPI_SR_OVR).toBe(SPI_SR_OVR);
    expect(last.regs.SR & SPI_SR_RXNE).toBe(SPI_SR_RXNE);
    expect(last.regs.RX_BUF).toBe(0x3c);
    expect(last.irq).toBe(1);
  });

  it('sets SR.MODF=1, clears CR1.MSTR & CR1.SPE, and asserts irq_o=1 on mode fault', () => {
    const sim = simulateSpi({ ...DEFAULT_SPI_CONFIG, fault: 'modf' });
    const last = sim.snapshots[sim.snapshots.length - 1];
    expect(last.regs.SR & SPI_SR_MODF).toBe(SPI_SR_MODF);
    expect(last.regs.CR1 & SPI_CR1_MSTR).toBe(0);
    expect(last.regs.CR1 & SPI_CR1_SPE).toBe(0);
    expect(last.regs.SR & SPI_SR_BSY).toBe(0);
    expect(last.irq).toBe(1);
  });
});

describe('Source highlight line bounds', () => {
  it('keeps every snapshot hdlFocus.range and cDriverRange strictly within hdl.ts bounds', () => {
    const configs = [
      DEFAULT_SPI_CONFIG,
      { ...DEFAULT_SPI_CONFIG, cpol: 1 as const, cpha: 1 as const, dataBits: 16 as const, txData: 0xa55a, rxData: 0x3cc3 },
      { ...DEFAULT_SPI_CONFIG, fault: 'ovr' as const },
      { ...DEFAULT_SPI_CONFIG, fault: 'modf' as const },
    ];
    const cLineCount = C_DRIVER_CODE.split('\n').length;

    for (const cfg of configs) {
      const sim = simulateSpi(cfg);
      for (const snap of sim.snapshots) {
        expect(snap.cDriverRange.start).toBeGreaterThanOrEqual(1);
        expect(snap.cDriverRange.end).toBeLessThanOrEqual(cLineCount);
        expect(snap.cDriverRange.start).toBeLessThanOrEqual(snap.cDriverRange.end);

        const svMod = SPI_HDL_MODULES[snap.hdlFocus.moduleId];
        expect(svMod).toBeDefined();
        const svLineCount = svMod.code.split('\n').length;
        expect(snap.hdlFocus.range.start).toBeGreaterThanOrEqual(1);
        expect(snap.hdlFocus.range.end).toBeLessThanOrEqual(svLineCount);
        expect(snap.hdlFocus.range.start).toBeLessThanOrEqual(snap.hdlFocus.range.end);
      }
    }
  });
});
