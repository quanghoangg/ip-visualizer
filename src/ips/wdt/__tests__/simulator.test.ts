import { describe, expect, it } from 'vitest';
import { C_DRIVER_CODE, WDT_HDL_MODULES } from '../hdl';
import { WWDG_CFR_RESET, WWDG_CR_RESET, WWDG_SR_EWIF, WWDG_SR_RESET } from '../registers';
import { DEFAULT_WDT_CONFIG, simulateWdt } from '../simulator';

describe('WDT prescaler division', () => {
  it('divides pclk_wdt into ck_wdt pulses by 1, 2, and 4', () => {
    for (const div of [1, 2, 4] as const) {
      const sim = simulateWdt({ ...DEFAULT_WDT_CONFIG, prescaler: div, scenario: 'normal_feed' });
      const activeSnaps = sim.snapshots.filter((s) => s.phaseId === 'countdown');
      const ckTicks = activeSnaps.filter((s) => s.prescaler.ckWdt === 1).map((s) => s.tick);

      expect(ckTicks.length).toBeGreaterThanOrEqual(2);
      for (let i = 1; i < ckTicks.length; i++) {
        expect(ckTicks[i] - ckTicks[i - 1]).toBe(div);
      }
    }
  });
});

describe('WDT window watchdog scenarios', () => {
  it('starts from exact STM32 WWDG reset values', () => {
    const sim = simulateWdt(DEFAULT_WDT_CONFIG);
    const rst = sim.snapshots[0];
    expect(rst.regs.CR).toBe(WWDG_CR_RESET);
    expect(rst.regs.CFR).toBe(WWDG_CFR_RESET);
    expect(rst.regs.SR).toBe(WWDG_SR_RESET);
    expect(rst.counter.wdga).toBe(0);
    expect(rst.windowChk.rstOut).toBe(0);
  });

  it('safe refresh inside [0x40..W] reloads CR.T with no reset', () => {
    const sim = simulateWdt({
      ...DEFAULT_WDT_CONFIG,
      mode: 'window',
      initialT: 0x4e,
      windowW: 0x49,
      scenario: 'normal_feed',
    });

    const feedSnap = sim.snapshots.find((s) => s.marker === 'FEED_OK');
    expect(feedSnap).toBeDefined();
    expect(feedSnap!.counter.reloaded).toBe(true);
    expect(feedSnap!.counter.tVal).toBe(0x4e);
    expect(feedSnap!.windowChk.rstOut).toBe(0);
    expect(sim.snapshots.some((s) => s.windowChk.rstOut === 1)).toBe(false);
  });

  it('early refresh while T > W in window mode triggers immediate wdt_rst_o = 1', () => {
    const sim = simulateWdt({
      ...DEFAULT_WDT_CONFIG,
      mode: 'window',
      initialT: 0x4e,
      windowW: 0x49,
      scenario: 'early_feed',
    });

    const errSnap = sim.snapshots.find((s) => s.marker === 'FEED_EARLY');
    expect(errSnap).toBeDefined();
    expect(errSnap!.counter.tVal).toBeGreaterThan(0x49);
    expect(errSnap!.windowChk.earlyFault).toBe(1);
    expect(errSnap!.windowChk.rstOut).toBe(1);
    expect(sim.snapshots[sim.snapshots.length - 1].windowChk.rstOut).toBe(1);
  });

  it('free-window mode (W=0x7F) allows early refresh without reset', () => {
    const sim = simulateWdt({
      ...DEFAULT_WDT_CONFIG,
      mode: 'free',
      initialT: 0x4e,
      windowW: 0x49, // ignored in free mode
      scenario: 'early_feed',
    });

    expect(sim.effectiveWindowW).toBe(0x7f);
    const feedSnap = sim.snapshots.find((s) => s.marker === 'FEED_OK');
    expect(feedSnap).toBeDefined();
    expect(feedSnap!.counter.reloaded).toBe(true);
    expect(sim.snapshots.some((s) => s.windowChk.rstOut === 1)).toBe(false);
  });

  it('timeout sets SR.EWIF=1 (+ irq_o when EWI=1) at 0x40 then wdt_rst_o=1 at 0x3F', () => {
    const sim = simulateWdt({
      ...DEFAULT_WDT_CONFIG,
      initialT: 0x4a,
      scenario: 'timeout',
      ewiEnable: true,
    });

    const ewiSnap = sim.snapshots.find((s) => s.marker === 'EWI');
    expect(ewiSnap).toBeDefined();
    expect(ewiSnap!.counter.tVal).toBe(0x40);
    expect(ewiSnap!.regs.SR & WWDG_SR_EWIF).toBe(WWDG_SR_EWIF);
    expect(ewiSnap!.windowChk.irqOut).toBe(1);
    expect(ewiSnap!.windowChk.rstOut).toBe(0);

    const rstSnap = sim.snapshots.find((s) => s.marker === 'TIMEOUT_RST');
    expect(rstSnap).toBeDefined();
    expect(rstSnap!.tick).toBeGreaterThan(ewiSnap!.tick);
    expect(rstSnap!.counter.tVal).toBe(0x3f);
    expect(rstSnap!.windowChk.timeoutFault).toBe(1);
    expect(rstSnap!.windowChk.rstOut).toBe(1);
  });

  it('masks irq_o when EWI=0 while still asserting SR.EWIF and resetting at 0x3F', () => {
    const sim = simulateWdt({
      ...DEFAULT_WDT_CONFIG,
      initialT: 0x4a,
      scenario: 'timeout',
      ewiEnable: false,
    });

    const ewiSnap = sim.snapshots.find((s) => s.marker === 'EWI');
    expect(ewiSnap).toBeDefined();
    expect(ewiSnap!.windowChk.ewif).toBe(1);
    expect(ewiSnap!.windowChk.irqOut).toBe(0);
    expect(sim.snapshots.some((s) => s.windowChk.irqOut === 1)).toBe(false);
    expect(sim.snapshots.some((s) => s.windowChk.rstOut === 1)).toBe(true);
  });
});

describe('WDT source highlight line bounds', () => {
  it('keeps every snapshot hdlFocus.range and cDriverRange strictly within source lengths across all modes/scenarios', () => {
    const cLineCount = C_DRIVER_CODE.split('\n').length;
    const modes = ['window', 'free'] as const;
    const scenarios = ['normal_feed', 'early_feed', 'timeout'] as const;

    for (const mode of modes) {
      for (const scenario of scenarios) {
        const sim = simulateWdt({ ...DEFAULT_WDT_CONFIG, mode, scenario });
        for (const snap of sim.snapshots) {
          expect(snap.cDriverRange.start).toBeGreaterThanOrEqual(1);
          expect(snap.cDriverRange.end).toBeLessThanOrEqual(cLineCount);
          expect(snap.cDriverRange.start).toBeLessThanOrEqual(snap.cDriverRange.end);

          const svMod = WDT_HDL_MODULES[snap.hdlFocus.moduleId];
          expect(svMod).toBeDefined();
          const svLineCount = svMod.code.split('\n').length;
          expect(snap.hdlFocus.range.start).toBeGreaterThanOrEqual(1);
          expect(snap.hdlFocus.range.end).toBeLessThanOrEqual(svLineCount);
          expect(snap.hdlFocus.range.start).toBeLessThanOrEqual(snap.hdlFocus.range.end);
        }
      }
    }
  });
});
