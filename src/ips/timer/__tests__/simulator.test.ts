import { describe, expect, it } from 'vitest';
import { C_DRIVER_CODE, TIMER_HDL_MODULES } from '../hdl';
import { TIM_SR_CC1IF, TIM_SR_CC1OF, TIM_SR_UIF } from '../registers';
import {
  calcTimerMetrics,
  DEFAULT_TIMER_CONFIG,
  simulateTimer,
  type TimerSimConfig,
} from '../simulator';

describe('Timer counter modes', () => {
  it('counts Up 0 -> ARR -> 0 and raises UEV / SR.UIF / irq_o on wrap', () => {
    const sim = simulateTimer({
      ...DEFAULT_TIMER_CONFIG,
      countMode: 'up',
      psc: 0,
      arr: 5,
      ccr1: 2,
    });
    const runCnts = sim.snapshots
      .filter((s) => s.phaseId === 'run' && s.prescaler.ckCnt === 1)
      .map((s) => s.counter.cnt);

    // Starting from 0 when CEN=1, first ck_cnt gives 1..5, then wrap to 0 with UEV
    expect(runCnts.slice(0, 7)).toEqual([1, 2, 3, 4, 5, 0, 1]);

    const uevSnap = sim.snapshots.find((s) => s.counter.uev === 1);
    expect(uevSnap).toBeDefined();
    expect(uevSnap!.counter.cnt).toBe(0);
    expect(uevSnap!.regs.SR & TIM_SR_UIF).toBe(TIM_SR_UIF);
    expect(uevSnap!.irq).toBe(1);
  });

  it('counts Down ARR -> 0 -> ARR and raises UEV on underflow', () => {
    const sim = simulateTimer({
      ...DEFAULT_TIMER_CONFIG,
      countMode: 'down',
      psc: 0,
      arr: 5,
      ccr1: 2,
    });
    const runCnts = sim.snapshots
      .filter((s) => s.phaseId === 'run' && s.prescaler.ckCnt === 1)
      .map((s) => s.counter.cnt);

    expect(runCnts.slice(0, 7)).toEqual([4, 3, 2, 1, 0, 5, 4]);

    const uevSnap = sim.snapshots.find((s) => s.counter.uev === 1);
    expect(uevSnap).toBeDefined();
    expect(uevSnap!.counter.cnt).toBe(5);
    expect(uevSnap!.regs.SR & TIM_SR_UIF).toBe(TIM_SR_UIF);
  });

  it('counts Center-aligned symmetrically (CMS=11) with UEV at both peak and trough', () => {
    const sim = simulateTimer({
      ...DEFAULT_TIMER_CONFIG,
      countMode: 'center',
      psc: 0,
      arr: 4,
      ccr1: 2,
    });
    const runCnts = sim.snapshots
      .filter((s) => s.phaseId === 'run' && s.prescaler.ckCnt === 1)
      .map((s) => s.counter.cnt);

    expect(runCnts.slice(0, 10)).toEqual([1, 2, 3, 4, 3, 2, 1, 0, 1, 2]);

    const uevSnaps = sim.snapshots.filter((s) => s.counter.uev === 1);
    expect(uevSnaps.length).toBeGreaterThanOrEqual(2);
    // Peak turnaround (4->3) and trough turnaround (0->1)
    expect(uevSnaps[0].counter.cnt).toBe(3);
    expect(uevSnaps[0].counter.dir).toBe('down');
    expect(uevSnaps[1].counter.cnt).toBe(1);
    expect(uevSnaps[1].counter.dir).toBe('up');
  });
});

describe('Timer prescaler division', () => {
  it('emits ck_cnt exactly once every (PSC + 1) ticks', () => {
    for (const psc of [0, 1, 2, 3] as const) {
      const sim = simulateTimer({ ...DEFAULT_TIMER_CONFIG, psc, arr: 6, ccr1: 3 });
      const runSnaps = sim.snapshots.filter((s) => s.phaseId === 'run');
      const pulses = runSnaps.filter((s) => s.prescaler.ckCnt === 1);
      expect(pulses.length).toBe(Math.floor(runSnaps.length / (psc + 1)));
      for (let i = 1; i < pulses.length; i++) {
        expect(pulses[i].tick - pulses[i - 1].tick).toBe(psc + 1);
      }
    }
  });
});

describe('PWM Mode 1 vs PWM Mode 2', () => {
  it('inverts ch1_pwm_o accurately and matches calculated duty cycle', () => {
    const base: TimerSimConfig = {
      ...DEFAULT_TIMER_CONFIG,
      countMode: 'up',
      psc: 0,
      arr: 7,
      ccr1: 3,
    };
    const pwm1 = simulateTimer({ ...base, func: 'pwm1' });
    const pwm2 = simulateTimer({ ...base, func: 'pwm2' });

    const m1 = calcTimerMetrics({ ...base, func: 'pwm1' });
    const m2 = calcTimerMetrics({ ...base, func: 'pwm2' });
    expect(m1.dutyPct).toBeCloseTo(37.5, 1);
    expect(m2.dutyPct).toBeCloseTo(62.5, 1);

    const run1 = pwm1.snapshots.filter((s) => s.phaseId === 'run');
    const run2 = pwm2.snapshots.filter((s) => s.phaseId === 'run');
    expect(run1.length).toBe(run2.length);

    for (let i = 0; i < run1.length; i++) {
      expect(run1[i].cc1.ch1Pwm).toBe(run1[i].counter.cnt < 3 ? 1 : 0);
      expect(run2[i].cc1.ch1Pwm).toBe(run1[i].cc1.ch1Pwm ^ 1);
    }
  });
});

describe('Input Capture & Overcapture', () => {
  it('latches CNT into CCR1, raises CC1IF/irq_o, and clears CC1IF on CPU read', () => {
    const sim = simulateTimer({
      ...DEFAULT_TIMER_CONFIG,
      func: 'input_capture',
      scenario: 'normal',
      psc: 0,
      arr: 8,
    });
    const capSnaps = sim.snapshots.filter((s) => s.cc1.icRise === 1);
    expect(capSnaps.length).toBe(2);

    const first = capSnaps[0];
    expect(first.regs.CCR1).toBe(first.counter.cnt);
    expect(first.regs.SR & TIM_SR_CC1IF).toBe(TIM_SR_CC1IF);
    expect(first.regs.SR & TIM_SR_CC1OF).toBe(0);
    expect(first.irq).toBe(1);

    // CPU reads CCR1 after capture -> clears CC1IF
    const rdSnap = sim.snapshots.find(
      (s) => s.registerAccess === 'cpu_read' && s.activeRegister === 'CCR1',
    );
    expect(rdSnap).toBeDefined();
    expect(rdSnap!.regs.SR & TIM_SR_CC1IF).toBe(0);

    // No overcapture in normal mode
    const last = sim.snapshots[sim.snapshots.length - 1];
    expect(last.regs.SR & TIM_SR_CC1OF).toBe(0);
  });

  it('sets SR.CC1OF when a second rising edge arrives while CC1IF is still set', () => {
    const sim = simulateTimer({
      ...DEFAULT_TIMER_CONFIG,
      func: 'input_capture',
      scenario: 'overcapture',
      psc: 0,
      arr: 8,
    });
    const capSnaps = sim.snapshots.filter((s) => s.cc1.icRise === 1);
    expect(capSnaps.length).toBe(2);

    const second = capSnaps[1];
    expect(second.regs.SR & TIM_SR_CC1IF).toBe(TIM_SR_CC1IF);
    expect(second.regs.SR & TIM_SR_CC1OF).toBe(TIM_SR_CC1OF);
    expect(second.regs.CCR1).toBe(second.counter.cnt);
    expect(second.irq).toBe(1);

    // Reading CCR1 later clears CC1IF while leaving CC1OF latched
    const rdSnap = sim.snapshots.find(
      (s) => s.registerAccess === 'cpu_read' && s.activeRegister === 'CCR1',
    );
    expect(rdSnap).toBeDefined();
    expect(rdSnap!.regs.SR & TIM_SR_CC1IF).toBe(0);
    expect(rdSnap!.regs.SR & TIM_SR_CC1OF).toBe(TIM_SR_CC1OF);
  });
});

describe('Source highlight line bounds', () => {
  it('keeps every snapshot hdlFocus and cDriverRange strictly within source lengths across all modes', () => {
    const configs: TimerSimConfig[] = [
      DEFAULT_TIMER_CONFIG,
      { ...DEFAULT_TIMER_CONFIG, func: 'pwm2', countMode: 'down', psc: 2 },
      { ...DEFAULT_TIMER_CONFIG, func: 'pwm1', countMode: 'center', psc: 0, arr: 6, ccr1: 2 },
      { ...DEFAULT_TIMER_CONFIG, func: 'input_capture', scenario: 'normal' },
      { ...DEFAULT_TIMER_CONFIG, func: 'input_capture', scenario: 'overcapture' },
    ];
    const cLineCount = C_DRIVER_CODE.split('\n').length;

    for (const cfg of configs) {
      const sim = simulateTimer(cfg);
      for (const snap of sim.snapshots) {
        expect(snap.cDriverRange.start).toBeGreaterThanOrEqual(1);
        expect(snap.cDriverRange.end).toBeLessThanOrEqual(cLineCount);
        expect(snap.cDriverRange.start).toBeLessThanOrEqual(snap.cDriverRange.end);

        const svMod = TIMER_HDL_MODULES[snap.hdlFocus.moduleId];
        expect(svMod).toBeDefined();
        const svLineCount = svMod.code.split('\n').length;
        expect(snap.hdlFocus.range.start).toBeGreaterThanOrEqual(1);
        expect(snap.hdlFocus.range.end).toBeLessThanOrEqual(svLineCount);
        expect(snap.hdlFocus.range.start).toBeLessThanOrEqual(snap.hdlFocus.range.end);
      }
    }
  });
});
