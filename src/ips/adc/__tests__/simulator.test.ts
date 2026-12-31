import { describe, expect, it } from 'vitest';
import { ADC_HDL_MODULES, C_DRIVER_CODE } from '../hdl';
import {
  ADC_HTR_DEFAULT,
  ADC_SR_AWD,
  ADC_SR_EOC,
  ADC_SR_OVR,
  ADC_SR_STRT,
  ADC_VREF,
  formatAlignedDr,
  quantizeVin,
  type AdcResolution,
} from '../registers';
import { DEFAULT_ADC_CONFIG, simulateAdc } from '../simulator';

describe('ADC quantization math', () => {
  it('computes exact quantized codes for 8/10/12-bit across preset Vin values', () => {
    const cases: Array<{ vin: number; res: AdcResolution; expected: number }> = [
      { vin: 0.0, res: 12, expected: 0 },
      { vin: 1.65, res: 12, expected: 2048 },
      { vin: 1.65, res: 10, expected: 512 },
      { vin: 1.65, res: 8, expected: 128 },
      { vin: 0.85, res: 12, expected: Math.floor((0.85 / ADC_VREF) * 4096) },
      { vin: 2.15, res: 10, expected: Math.floor((2.15 / ADC_VREF) * 1024) },
      { vin: 2.95, res: 8, expected: Math.floor((2.95 / ADC_VREF) * 256) },
    ];
    for (const c of cases) {
      expect(quantizeVin(c.vin, c.res)).toBe(c.expected);
    }
  });

  it('aligns DR right and left correctly for 8/10/12-bit', () => {
    expect(formatAlignedDr(0xabc, 12, 'right')).toBe(0x0abc);
    expect(formatAlignedDr(0xabc, 12, 'left')).toBe(0xabc0);
    expect(formatAlignedDr(0x255, 10, 'right')).toBe(0x0255);
    expect(formatAlignedDr(0x255, 10, 'left')).toBe(0x9540);
    expect(formatAlignedDr(0x9c, 8, 'right')).toBe(0x009c);
    expect(formatAlignedDr(0x9c, 8, 'left')).toBe(0x9c00);
  });
});

describe('ADC simulator — SAR convergence & timing', () => {
  it('runs exact S&H duration, MSB->LSB SAR trials, EOC latch, IRQ, and CPU DR clear', () => {
    const sim = simulateAdc({ ...DEFAULT_ADC_CONFIG, vin: 2.15, resolution: 12, sampleCycles: 5, align: 'right' });
    const shPhase = sim.phases.find((p) => p.id === 'sample');
    expect(shPhase).toBeDefined();
    expect(shPhase!.endTick - shPhase!.startTick + 1).toBe(5);

    const sarSnaps = sim.snapshots.filter((s) => s.phaseId === 'sar');
    expect(sarSnaps).toHaveLength(12);
    expect(sarSnaps.map((s) => s.sar.bitIdx)).toEqual([11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
    expect(sarSnaps[sarSnaps.length - 1].sar.currentCode).toBe(quantizeVin(2.15, 12));

    const startSnap = sim.snapshots.find((s) => (s.regs.SR & ADC_SR_STRT) !== 0);
    expect(startSnap).toBeDefined();

    const eocSnap = sim.snapshots.find((s) => s.phaseId === 'eoc' && (s.regs.SR & ADC_SR_EOC) !== 0);
    expect(eocSnap).toBeDefined();
    expect(eocSnap!.regs.DR).toBe(quantizeVin(2.15, 12));
    expect(eocSnap!.irq).toBe(1);

    const rdSnap = sim.snapshots.find((s) => s.phaseId === 'cpu_rd');
    expect(rdSnap).toBeDefined();
    expect(rdSnap!.regs.SR & ADC_SR_EOC).toBe(0);
    expect(rdSnap!.irq).toBe(0);
  });

  it('stores left-aligned code into DR when align=left', () => {
    const sim = simulateAdc({ ...DEFAULT_ADC_CONFIG, vin: 1.65, resolution: 12, align: 'left' });
    expect(sim.expectedCode).toBe(2048); // 0x0800
    expect(sim.expectedDr).toBe(0x8000);
    const eocSnap = sim.snapshots.find((s) => s.phaseId === 'eoc');
    expect(eocSnap!.regs.DR).toBe(0x8000);
  });
});

describe('ADC simulator — AWD & OVR scenarios', () => {
  it('triggers SR.AWD=1 and irq_o=1 when scenario=awd (even if input vin was below HTR)', () => {
    const sim = simulateAdc({ ...DEFAULT_ADC_CONFIG, vin: 1.65, scenario: 'awd' });
    expect(sim.awdRaisedVin).toBe(true);
    expect(sim.effectiveVin).toBeGreaterThanOrEqual(2.95);
    expect(sim.expectedCode12).toBeGreaterThan(ADC_HTR_DEFAULT);

    const awdSnap = sim.snapshots.find((s) => (s.regs.SR & ADC_SR_AWD) !== 0);
    expect(awdSnap).toBeDefined();
    expect(awdSnap!.irq).toBe(1);
    expect(awdSnap!.awdTrip).toBe(1);
  });

  it('triggers SR.OVR=1 and preserves unread DR on overrun scenario', () => {
    const sim = simulateAdc({ ...DEFAULT_ADC_CONFIG, vin: 2.15, resolution: 8, scenario: 'ovr' });
    const firstDr = formatAlignedDr(quantizeVin(2.15, 8), 8, 'right');
    const ovrSnap = sim.snapshots.find((s) => (s.regs.SR & ADC_SR_OVR) !== 0);
    expect(ovrSnap).toBeDefined();
    expect(ovrSnap!.regs.DR).toBe(firstDr);
    expect(ovrSnap!.regs.SR & ADC_SR_EOC).toBe(ADC_SR_EOC);
    expect(ovrSnap!.irq).toBe(1);
  });
});

describe('Source highlight line bounds', () => {
  it('keeps every snapshot hdlFocus.range and cDriverRange within actual source bounds across all scenarios', () => {
    const cLineCount = C_DRIVER_CODE.split('\n').length;
    const scenarios = ['normal', 'awd', 'ovr'] as const;

    for (const scenario of scenarios) {
      const sim = simulateAdc({ ...DEFAULT_ADC_CONFIG, scenario, resolution: 10 });
      for (const snap of sim.snapshots) {
        expect(snap.cDriverRange.start).toBeGreaterThanOrEqual(1);
        expect(snap.cDriverRange.end).toBeLessThanOrEqual(cLineCount);
        expect(snap.cDriverRange.start).toBeLessThanOrEqual(snap.cDriverRange.end);

        const svMod = ADC_HDL_MODULES[snap.hdlFocus.moduleId];
        expect(svMod).toBeDefined();
        const svLineCount = svMod.code.split('\n').length;
        expect(snap.hdlFocus.range.start).toBeGreaterThanOrEqual(1);
        expect(snap.hdlFocus.range.end).toBeLessThanOrEqual(svLineCount);
        expect(snap.hdlFocus.range.start).toBeLessThanOrEqual(snap.hdlFocus.range.end);
      }
    }
  });
});
