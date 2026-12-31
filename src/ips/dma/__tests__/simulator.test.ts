import { describe, expect, it } from 'vitest';
import { C_DRIVER_CODE, DMA_HDL_MODULES } from '../hdl';
import {
  DMA_CCR_DIR,
  DMA_CCR_EN,
  DMA_CCR_MEM2MEM,
  DMA_DEFAULT_CMAR_SRAM,
  DMA_DEFAULT_CPAR_M2M_SRC,
  DMA_DEFAULT_CPAR_PERIPH,
  DMA_ISR_GIF1,
  DMA_ISR_HTIF1,
  DMA_ISR_TCIF1,
  DMA_ISR_TEIF1,
} from '../registers';
import { DEFAULT_DMA_CONFIG, simulateDma } from '../simulator';

describe('DMA simulator — M2P, P2M, M2M transfers', () => {
  it('runs default M2P 4×32-bit transfer with CPU IDLE, HTIF1 at N/2, TCIF1 at 0, and IFCR clear', () => {
    const sim = simulateDma(DEFAULT_DMA_CONFIG);
    const { snapshots } = sim;

    expect(sim.stepBytes).toBe(4);
    expect(sim.totalBytes).toBe(16);

    // Reset state
    expect(snapshots[0].regs.CCR1).toBe(0);
    expect(snapshots[0].regs.CNDTR1).toBe(0);
    expect(snapshots[0].regs.ISR).toBe(0);
    expect(snapshots[0].cpuIdle).toBe(false);

    // During beat transfers, CPU is IDLE and DIR=1 (M2P: src=CMAR1, dst=CPAR1)
    const b0Read = snapshots.find((s) => s.phaseId === 'b0' && s.ahbState === 'ST_RD_ADDR');
    expect(b0Read).toBeDefined();
    expect(b0Read!.cpuIdle).toBe(true);
    expect(b0Read!.regs.CCR1 & DMA_CCR_DIR).toBe(DMA_CCR_DIR);
    expect(b0Read!.srcAddr).toBe(DMA_DEFAULT_CMAR_SRAM);
    expect(b0Read!.dstAddr).toBe(DMA_DEFAULT_CPAR_PERIPH);

    // FIFO occupancy rises to 1 on push
    const b0Push = snapshots.find((s) => s.phaseId === 'b0' && s.fifoLevel === 1);
    expect(b0Push).toBeDefined();
    expect(b0Push!.fifoItems[0].beat).toBe(1);

    // Half-transfer flag asserts at CNDTR1 == beats / 2 (2)
    const htSnap = snapshots.find((s) => s.regs.CNDTR1 === 2 && (s.regs.ISR & DMA_ISR_HTIF1) !== 0);
    expect(htSnap).toBeDefined();
    expect(htSnap!.regs.ISR & DMA_ISR_GIF1).toBe(DMA_ISR_GIF1);
    expect(htSnap!.irq).toBe(1);

    // Transfer-complete flag asserts at CNDTR1 == 0
    const tcSnap = snapshots.find((s) => s.regs.CNDTR1 === 0 && (s.regs.ISR & DMA_ISR_TCIF1) !== 0);
    expect(tcSnap).toBeDefined();
    expect(tcSnap!.regs.ISR & DMA_ISR_GIF1).toBe(DMA_ISR_GIF1);
    expect(tcSnap!.irq).toBe(1);

    // Final snapshot cleared via IFCR
    const last = snapshots[snapshots.length - 1];
    expect(last.regs.ISR).toBe(0);
    expect(last.irq).toBe(0);
    expect(last.regs.CMAR1).toBe(DMA_DEFAULT_CMAR_SRAM + 4 * 4);
    expect(last.regs.CPAR1).toBe(DMA_DEFAULT_CPAR_PERIPH);
  });

  it('handles P2M direction (DIR=0: src=CPAR1, dst=CMAR1) with 8-beat countdown', () => {
    const sim = simulateDma({
      ...DEFAULT_DMA_CONFIG,
      direction: 'p2m',
      beats: 8,
      widthBits: 8,
      minc: true,
      pinc: false,
    });
    expect(sim.totalBytes).toBe(8);

    const b0Read = sim.snapshots.find((s) => s.phaseId === 'b0' && s.ahbState === 'ST_RD_ADDR');
    expect(b0Read).toBeDefined();
    expect(b0Read!.regs.CCR1 & DMA_CCR_DIR).toBe(0);
    expect(b0Read!.srcAddr).toBe(DMA_DEFAULT_CPAR_PERIPH);
    expect(b0Read!.dstAddr).toBe(DMA_DEFAULT_CMAR_SRAM);

    const htSnap = sim.snapshots.find((s) => s.regs.CNDTR1 === 4 && (s.regs.ISR & DMA_ISR_HTIF1) !== 0);
    expect(htSnap).toBeDefined();

    const last = sim.snapshots[sim.snapshots.length - 1];
    expect(last.regs.CNDTR1).toBe(0);
    expect(last.regs.CMAR1).toBe(DMA_DEFAULT_CMAR_SRAM + 8 * 1);
    expect(last.regs.CPAR1).toBe(DMA_DEFAULT_CPAR_PERIPH);
  });

  it('handles M2M mode (MEM2MEM=1, no dreq_i, both pointers increment)', () => {
    const sim = simulateDma({
      ...DEFAULT_DMA_CONFIG,
      direction: 'm2m',
      beats: 4,
      widthBits: 16,
      minc: true,
      pinc: true,
    });
    expect(sim.stepBytes).toBe(2);
    expect(sim.totalBytes).toBe(8);

    const b0Start = sim.snapshots.find((s) => s.phaseId === 'b0' && s.dreq === 1);
    expect(b0Start).toBeDefined();
    expect(b0Start!.regs.CCR1 & DMA_CCR_MEM2MEM).toBe(DMA_CCR_MEM2MEM);
    expect(b0Start!.activeWires).not.toContain('dreq_line');
    expect(b0Start!.srcAddr).toBe(DMA_DEFAULT_CPAR_M2M_SRC);
    expect(b0Start!.dstAddr).toBe(DMA_DEFAULT_CMAR_SRAM);

    const last = sim.snapshots[sim.snapshots.length - 1];
    expect(last.regs.CPAR1).toBe(DMA_DEFAULT_CPAR_M2M_SRC + 4 * 2);
    expect(last.regs.CMAR1).toBe(DMA_DEFAULT_CMAR_SRAM + 4 * 2);
  });

  it('respects MINC=0 and PINC=0 (pointers remain fixed)', () => {
    const sim = simulateDma({
      ...DEFAULT_DMA_CONFIG,
      widthBits: 32,
      minc: false,
      pinc: false,
    });
    const last = sim.snapshots[sim.snapshots.length - 1];
    expect(last.regs.CMAR1).toBe(DMA_DEFAULT_CMAR_SRAM);
    expect(last.regs.CPAR1).toBe(DMA_DEFAULT_CPAR_PERIPH);
  });
});

describe('DMA simulator — circular reload & TEIF1 bus error fault', () => {
  it('reloads CNDTR1 and base pointers in circular mode and executes Pass 2 Beat 1', () => {
    const sim = simulateDma({
      ...DEFAULT_DMA_CONFIG,
      circular: true,
      beats: 4,
      widthBits: 32,
      minc: true,
      pinc: false,
    });
    const reloadSnap = sim.snapshots.find(
      (s) => s.phaseId === 'circ_reload' && s.regs.CNDTR1 === 4,
    );
    expect(reloadSnap).toBeDefined();
    expect(reloadSnap!.regs.CMAR1).toBe(DMA_DEFAULT_CMAR_SRAM);
    expect(reloadSnap!.regs.CPAR1).toBe(DMA_DEFAULT_CPAR_PERIPH);
    expect(reloadSnap!.regs.ISR & DMA_ISR_TCIF1).toBe(DMA_ISR_TCIF1);

    const pass2Snap = sim.snapshots.find((s) => s.pass === 2 && s.beatIndex === 0 && s.regs.CNDTR1 === 3);
    expect(pass2Snap).toBeDefined();
    expect(pass2Snap!.regs.CMAR1).toBe(DMA_DEFAULT_CMAR_SRAM + 4);
  });

  it('aborts on HRESP=ERR (te fault), sets TEIF1+GIF1, clears CCR1.EN=0, raises irq_o', () => {
    const sim = simulateDma({
      ...DEFAULT_DMA_CONFIG,
      fault: 'te',
      beats: 4,
    });
    const errSnap = sim.snapshots.find((s) => s.hrespErr === 1);
    expect(errSnap).toBeDefined();
    expect(errSnap!.regs.ISR & DMA_ISR_TEIF1).toBe(DMA_ISR_TEIF1);
    expect(errSnap!.regs.ISR & DMA_ISR_GIF1).toBe(DMA_ISR_GIF1);
    expect(errSnap!.regs.CCR1 & DMA_CCR_EN).toBe(0);
    expect(errSnap!.irq).toBe(1);

    // Ensure transfer halted (never completed CNDTR1=0 or ran b2/b3)
    expect(sim.snapshots.some((s) => s.phaseId === 'b2')).toBe(false);
    expect(sim.snapshots[sim.snapshots.length - 1].regs.CNDTR1).toBeGreaterThan(0);
  });
});

describe('Source highlight line bounds', () => {
  it('keeps every snapshot hdlFocus and cDriverRange strictly within source lengths across modes', () => {
    const cLineCount = C_DRIVER_CODE.split('\n').length;
    const configs = [
      DEFAULT_DMA_CONFIG,
      { ...DEFAULT_DMA_CONFIG, direction: 'p2m' as const, circular: true, widthBits: 16 as const },
      { ...DEFAULT_DMA_CONFIG, direction: 'm2m' as const, fault: 'te' as const, widthBits: 8 as const },
    ];

    for (const cfg of configs) {
      const sim = simulateDma(cfg);
      for (const snap of sim.snapshots) {
        expect(snap.cDriverRange.start).toBeGreaterThanOrEqual(1);
        expect(snap.cDriverRange.end).toBeLessThanOrEqual(cLineCount);
        expect(snap.cDriverRange.start).toBeLessThanOrEqual(snap.cDriverRange.end);

        const svMod = DMA_HDL_MODULES[snap.hdlFocus.moduleId];
        expect(svMod).toBeDefined();
        const svLineCount = svMod.code.split('\n').length;
        expect(snap.hdlFocus.range.start).toBeGreaterThanOrEqual(1);
        expect(snap.hdlFocus.range.end).toBeLessThanOrEqual(svLineCount);
        expect(snap.hdlFocus.range.start).toBeLessThanOrEqual(snap.hdlFocus.range.end);
      }
    }
  });
});
