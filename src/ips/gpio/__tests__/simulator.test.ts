import { describe, expect, it } from 'vitest';
import { C_DRIVER_CODE, GPIO_HDL_MODULES } from '../hdl';
import { applyBsrr, GPIO_BSRR_BR_SHIFT, GPIO_MODE_OUTPUT, setModerPin } from '../registers';
import { DEFAULT_GPIO_CONFIG, resolvePadStage, simulateGpio } from '../simulator';

describe('GPIO MOSFET & Pull Resistor stage', () => {
  it('drives Push-Pull P-MOS/N-MOS accurately', () => {
    const hi = resolvePadStage('pp', 'none', 1, null);
    expect(hi).toEqual({ pmosOn: 1, nmosOn: 0, padLevel: 'HIGH', schmittIn: 1 });

    const lo = resolvePadStage('pp', 'none', 0, null);
    expect(lo).toEqual({ pmosOn: 0, nmosOn: 1, padLevel: 'LOW', schmittIn: 0 });
  });

  it('drives Open-Drain LOW on ODR=0 and Hi-Z / weak pulls on ODR=1', () => {
    const lo = resolvePadStage('od', 'up', 0, null);
    expect(lo).toEqual({ pmosOn: 0, nmosOn: 1, padLevel: 'LOW', schmittIn: 0 });

    const hiz = resolvePadStage('od', 'none', 1, null);
    expect(hiz).toEqual({ pmosOn: 0, nmosOn: 0, padLevel: 'Hi-Z', schmittIn: 0 });

    const pu = resolvePadStage('od', 'up', 1, null);
    expect(pu).toEqual({ pmosOn: 0, nmosOn: 0, padLevel: 'HIGH', schmittIn: 1 });

    const pd = resolvePadStage('od', 'down', 1, null);
    expect(pd).toEqual({ pmosOn: 0, nmosOn: 0, padLevel: 'LOW', schmittIn: 0 });
  });
});

describe('GPIO BSRR atomic semantics', () => {
  it('sets and resets target pins without disturbing unrelated bits', () => {
    const init = 0b0010_0100;
    const afterSet = applyBsrr(init, 1 << 5);
    expect(afterSet).toBe(0b0010_0100);
    const afterSet0 = applyBsrr(init, 1 << 0);
    expect(afterSet0).toBe(0b0010_0101);
    const afterReset2 = applyBsrr(afterSet0, 1 << (2 + GPIO_BSRR_BR_SHIFT));
    expect(afterReset2).toBe(0b0010_0001);
  });

  it('gives BS priority over BR when both target the same pin', () => {
    const mask = (1 << 5) | (1 << (5 + GPIO_BSRR_BR_SHIFT));
    expect(applyBsrr(0x00, mask)).toBe(1 << 5);
    expect(applyBsrr(1 << 5, mask)).toBe(1 << 5);
  });
});

describe('GPIO simulator scenarios', () => {
  it('models 2-FF input synchronizer latency to IDR', () => {
    const sim = simulateGpio({
      ...DEFAULT_GPIO_CONFIG,
      mode: 'input',
      pull: 'none',
      scenario: 'normal',
    });
    const highSnaps = sim.snapshots.filter((s) => s.phaseId === 'ext_high');
    expect(highSnaps.length).toBeGreaterThanOrEqual(2);
    // Edge 1: pad=HIGH, FF1=1, FF2=0, IDR pin=0
    expect(highSnaps[0].pad.padLevel).toBe('HIGH');
    expect(highSnaps[0].sync.ff1).toBe(1);
    expect(highSnaps[0].sync.ff2).toBe(0);
    expect(highSnaps[0].sync.idrPin).toBe(0);
    // Edge 2: FF2=1, IDR pin=1
    expect(highSnaps[1].sync.ff2).toBe(1);
    expect(highSnaps[1].sync.idrPin).toBe(1);
  });

  it('demonstrates lost update in isr_race with ODR RMW vs preserved pins with BSRR', () => {
    const rmwSim = simulateGpio({
      ...DEFAULT_GPIO_CONFIG,
      pin: 5,
      writeStyle: 'rmw',
      scenario: 'isr_race',
    });
    const rmwEnd = rmwSim.snapshots[rmwSim.snapshots.length - 1];
    expect(rmwEnd.race.lostUpdate).toBe(true);
    expect((rmwEnd.regs.ODR >>> 5) & 1).toBe(1);
    expect((rmwEnd.regs.ODR >>> rmwSim.isrPin) & 1).toBe(0);

    const bsrrSim = simulateGpio({
      ...DEFAULT_GPIO_CONFIG,
      pin: 5,
      writeStyle: 'bsrr',
      scenario: 'isr_race',
    });
    const bsrrEnd = bsrrSim.snapshots[bsrrSim.snapshots.length - 1];
    expect(bsrrEnd.race.bothPreserved).toBe(true);
    expect((bsrrEnd.regs.ODR >>> 5) & 1).toBe(1);
    expect((bsrrEnd.regs.ODR >>> bsrrSim.isrPin) & 1).toBe(1);
  });

  it('blocks MODER writes after 4-step LCKR key sequence', () => {
    const sim = simulateGpio({
      ...DEFAULT_GPIO_CONFIG,
      pin: 5,
      scenario: 'lock',
    });
    const expectedModer = setModerPin(0, 5, GPIO_MODE_OUTPUT);
    const blocked = sim.snapshots.find((s) => s.phaseId === 'moder_blocked');
    expect(blocked).toBeDefined();
    expect(blocked!.lock.locked).toBe(true);
    expect(blocked!.lock.writeRejected).toBe(true);
    expect(blocked!.regs.MODER).toBe(expectedModer);
  });

  it('runs BS>BR priority conflict phase in normal BSRR mode', () => {
    const sim = simulateGpio({
      ...DEFAULT_GPIO_CONFIG,
      pin: 5,
      mode: 'pp',
      writeStyle: 'bsrr',
      scenario: 'normal',
    });
    const prioSnap = sim.snapshots.find((s) => s.bsrr.priorityConflict !== 0);
    expect(prioSnap).toBeDefined();
    expect((prioSnap!.regs.ODR >>> 5) & 1).toBe(1);
  });
});

describe('Source highlight line bounds', () => {
  const configs = [
    DEFAULT_GPIO_CONFIG,
    { ...DEFAULT_GPIO_CONFIG, mode: 'od' as const, pull: 'up' as const },
    { ...DEFAULT_GPIO_CONFIG, mode: 'input' as const },
    { ...DEFAULT_GPIO_CONFIG, scenario: 'isr_race' as const, writeStyle: 'rmw' as const },
    { ...DEFAULT_GPIO_CONFIG, scenario: 'isr_race' as const, writeStyle: 'bsrr' as const },
    { ...DEFAULT_GPIO_CONFIG, scenario: 'lock' as const },
  ];

  it('keeps every snapshot hdlFocus.range and cDriverRange strictly inside source bounds', () => {
    const cLineCount = C_DRIVER_CODE.split('\n').length;

    for (const cfg of configs) {
      const sim = simulateGpio(cfg);
      for (const snap of sim.snapshots) {
        expect(snap.cDriverRange.start).toBeGreaterThanOrEqual(1);
        expect(snap.cDriverRange.end).toBeLessThanOrEqual(cLineCount);
        expect(snap.cDriverRange.start).toBeLessThanOrEqual(snap.cDriverRange.end);

        const svMod = GPIO_HDL_MODULES[snap.hdlFocus.moduleId];
        expect(svMod).toBeDefined();
        const svLineCount = svMod.code.split('\n').length;
        expect(snap.hdlFocus.range.start).toBeGreaterThanOrEqual(1);
        expect(snap.hdlFocus.range.end).toBeLessThanOrEqual(svLineCount);
        expect(snap.hdlFocus.range.start).toBeLessThanOrEqual(snap.hdlFocus.range.end);
      }
    }
  });
});
