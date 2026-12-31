import { describe, expect, it } from 'vitest';
import { C_DRIVER_CODE, UART_HDL_MODULES } from '../hdl';
import {
  computeBrr,
  UART_SR_FE,
  UART_SR_ORE,
  UART_SR_PE,
  UART_SR_RESET,
  UART_SR_RXNE,
  UART_SR_TC,
  UART_SR_TXE,
} from '../registers';
import { DEFAULT_UART_CONFIG, simulateUart } from '../simulator';

describe('UART BRR math (STM32 Q12.4)', () => {
  it('computes BRR = 0x008B for 16 MHz @ 115200 bps', () => {
    const res = computeBrr(16_000_000, 115200);
    expect(res.mantissa).toBe(8);
    expect(res.fraction).toBe(11);
    expect(res.brr).toBe(0x008b);
    expect(Math.abs(res.errorPct)).toBeLessThan(0.5);
  });

  it('computes BRR = 0x0683 for 16 MHz @ 9600 bps', () => {
    const res = computeBrr(16_000_000, 9600);
    expect(res.mantissa).toBe(104);
    expect(res.fraction).toBe(3);
    expect(res.brr).toBe(0x0683);
    expect(Math.abs(res.errorPct)).toBeLessThan(0.1);
  });
});

describe('UART simulator — normal frames', () => {
  it("models default 8N1 transfer of 'A' (0x41) LSB-first with exact flag transitions", () => {
    const sim = simulateUart(DEFAULT_UART_CONFIG);
    const { snapshots } = sim;

    // Reset state: SR = 0x000000C0 (TXE=1, TC=1)
    expect(snapshots[0].regs.SR).toBe(UART_SR_RESET);
    expect(snapshots[0].line.txLevel).toBe(1);

    // CPU write DR clears TXE and TC
    const wrDrSnap = snapshots.find((s) => s.phaseId === 'cpu_wr_dr' && s.regs.TDR === 0x41);
    expect(wrDrSnap).toBeDefined();
    expect(wrDrSnap!.regs.SR & UART_SR_TXE).toBe(0);
    expect(wrDrSnap!.regs.SR & UART_SR_TC).toBe(0);

    // Shift load restores TXE=1 while TC remains 0
    const loadSnap = snapshots.find((s) => s.phaseId === 'tdr_shift' && (s.regs.SR & UART_SR_TXE) !== 0);
    expect(loadSnap).toBeDefined();
    expect(loadSnap!.regs.SR & UART_SR_TC).toBe(0);

    // Check START bit LOW and LSB-first bits of 0x41 = 0b0100_0001 -> [1,0,0,0,0,0,1,0]
    const startSnap = snapshots.find((s) => s.phaseId === 'start');
    expect(startSnap?.line.txLevel).toBe(0);

    const expectedBits = [1, 0, 0, 0, 0, 0, 1, 0];
    expectedBits.forEach((bit, idx) => {
      const dSnap = snapshots.find((s) => s.phaseId === `d${idx}`);
      expect(dSnap?.line.txLevel).toBe(bit);
    });

    // RX latch sets RDR=0x41 and RXNE=1 with no errors
    const rxValidSnap = snapshots.find((s) => s.rx.rxValid === 1);
    expect(rxValidSnap).toBeDefined();
    expect(rxValidSnap!.regs.RDR).toBe(0x41);
    expect(rxValidSnap!.regs.SR & UART_SR_RXNE).toBe(UART_SR_RXNE);
    expect(rxValidSnap!.regs.SR & (UART_SR_FE | UART_SR_PE | UART_SR_ORE)).toBe(0);
    expect(rxValidSnap!.irq).toBe(1);

    // TC asserts at end of Stop bit
    const tcSnap = snapshots.find((s) => s.phaseId === 'stop' && (s.regs.SR & UART_SR_TC) !== 0);
    expect(tcSnap).toBeDefined();

    // CPU read clears RXNE and IRQ
    const last = snapshots[snapshots.length - 1];
    expect(last.regs.SR & UART_SR_RXNE).toBe(0);
    expect(last.irq).toBe(0);
  });

  it('handles 8E1 and 8O1 parity cleanly with zero errors', () => {
    // 0x41 has two 1-bits (even count): even parity = 0, odd parity = 1
    const evenSim = simulateUart({ ...DEFAULT_UART_CONFIG, parity: 'even' });
    expect(evenSim.expectedParityBit).toBe(0);
    const evenEnd = evenSim.snapshots[evenSim.snapshots.length - 1];
    expect(evenEnd.regs.SR & UART_SR_PE).toBe(0);
    expect(evenEnd.regs.RDR).toBe(0x41);

    const oddSim = simulateUart({ ...DEFAULT_UART_CONFIG, parity: 'odd' });
    expect(oddSim.expectedParityBit).toBe(1);
    const oddEnd = oddSim.snapshots[oddSim.snapshots.length - 1];
    expect(oddEnd.regs.SR & UART_SR_PE).toBe(0);
    expect(oddEnd.regs.RDR).toBe(0x41);
  });

  it('handles 7E2 frame format accurately', () => {
    const sim = simulateUart({
      ...DEFAULT_UART_CONFIG,
      txByte: 0x55,
      dataBits: 7,
      parity: 'even',
      stopBits: 2,
    });
    const stopPhase = sim.phases.find((p) => p.id === 'stop');
    expect(stopPhase).toBeDefined();
    expect(stopPhase!.endTick - stopPhase!.startTick + 1).toBe(32);

    const endSnap = sim.snapshots[sim.snapshots.length - 1];
    expect(endSnap.regs.RDR).toBe(0x55);
    expect(endSnap.regs.SR & (UART_SR_PE | UART_SR_FE | UART_SR_ORE)).toBe(0);
  });
});

describe('UART simulator — fault injection', () => {
  it('sets SR.PE on parity_noise fault', () => {
    const sim = simulateUart({ ...DEFAULT_UART_CONFIG, fault: 'parity_noise' });
    expect(sim.effectiveParity).toBe('even');
    const last = sim.snapshots[sim.snapshots.length - 1];
    expect(last.regs.SR & UART_SR_PE).toBe(UART_SR_PE);
  });

  it('sets SR.FE on baud_mismatch fault', () => {
    const sim = simulateUart({ ...DEFAULT_UART_CONFIG, fault: 'baud_mismatch' });
    const last = sim.snapshots[sim.snapshots.length - 1];
    expect(last.regs.SR & UART_SR_FE).toBe(UART_SR_FE);
  });

  it('sets SR.ORE on overrun fault and preserves unread RDR byte', () => {
    const sim = simulateUart({ ...DEFAULT_UART_CONFIG, txByte: 0x41, fault: 'overrun' });
    const last = sim.snapshots[sim.snapshots.length - 1];
    expect(last.regs.SR & UART_SR_ORE).toBe(UART_SR_ORE);
    expect(last.regs.RDR).toBe(0x41);
  });
});

describe('Source highlight line bounds', () => {
  it('keeps every snapshot hdlFocus and cDriverRange strictly within source lengths', () => {
    const sim = simulateUart({ ...DEFAULT_UART_CONFIG, parity: 'even' });
    const cLineCount = C_DRIVER_CODE.split('\n').length;

    for (const snap of sim.snapshots) {
      expect(snap.cDriverRange.start).toBeGreaterThanOrEqual(1);
      expect(snap.cDriverRange.end).toBeLessThanOrEqual(cLineCount);
      expect(snap.cDriverRange.start).toBeLessThanOrEqual(snap.cDriverRange.end);

      const svMod = UART_HDL_MODULES[snap.hdlFocus.moduleId];
      expect(svMod).toBeDefined();
      const svLineCount = svMod.code.split('\n').length;
      expect(snap.hdlFocus.range.start).toBeGreaterThanOrEqual(1);
      expect(snap.hdlFocus.range.end).toBeLessThanOrEqual(svLineCount);
      expect(snap.hdlFocus.range.start).toBeLessThanOrEqual(snap.hdlFocus.range.end);
    }
  });
});
