import { describe, expect, it } from 'vitest';
import { C_DRIVER_CODE, FLASH_HDL_MODULES } from '../hdl';
import {
  FLASH_CR_LOCK,
  FLASH_CR_RESET,
  FLASH_OPTCR_RESET,
  FLASH_SR_BSY,
  FLASH_SR_EOP,
  FLASH_SR_PGPERR,
  FLASH_SR_WRPERR,
} from '../registers';
import { DEFAULT_FLASH_CONFIG, simulateFlash, type FlashWaitStates } from '../simulator';

describe('Flash Ctrl — AHB Wait States', () => {
  it.each<FlashWaitStates>([0, 1, 2, 3])(
    'holds HREADY=0 for exactly %i stall cycle(s) during AHB read',
    (ws) => {
      const sim = simulateFlash({
        ...DEFAULT_FLASH_CONFIG,
        operation: 'read',
        waitStates: ws,
        sector: 2,
      });

      const readTicks = sim.snapshots.filter((s) => s.phaseId === 'ahb_read');
      const stallTicks = readTicks.filter((s) => s.ahb.hready === 0);
      const doneTick = readTicks.find((s) => s.ahb.hready === 1);

      expect(stallTicks).toHaveLength(ws);
      expect(doneTick).toBeDefined();
      expect(doneTick!.ahb.hrdata).toBe(0x12003400);
    },
  );
});

describe('Flash Ctrl — 2-Step Unlock FSM', () => {
  it('keeps CR.LOCK=1 after reset and clears it after KEY1→KEY2', () => {
    const sim = simulateFlash(DEFAULT_FLASH_CONFIG);
    expect(sim.snapshots[0].regs.CR).toBe(FLASH_CR_RESET);
    expect(sim.snapshots[0].regs.OPTCR).toBe(FLASH_OPTCR_RESET);
    expect(sim.snapshots[0].unlock.state).toBe('LOCKED');

    const key1Snap = sim.snapshots.find((s) => s.unlock.state === 'KEY1_OK');
    expect(key1Snap).toBeDefined();
    expect((key1Snap!.regs.CR & FLASH_CR_LOCK) >>> 0).toBe(FLASH_CR_LOCK >>> 0);
    // KEYR is Write-Only — reads return 0
    expect(key1Snap!.regs.KEYR).toBe(0);

    const unlockedSnap = sim.snapshots.find((s) => s.unlock.state === 'UNLOCKED');
    expect(unlockedSnap).toBeDefined();
    expect(unlockedSnap!.regs.CR & FLASH_CR_LOCK).toBe(0);
  });

  it('enters HARD_LOCK and preserves CR.LOCK=1 on wrong KEY2', () => {
    const sim = simulateFlash({ ...DEFAULT_FLASH_CONFIG, scenario: 'bad_key' });
    const hardLockSnap = sim.snapshots.find((s) => s.unlock.state === 'HARD_LOCK');
    expect(hardLockSnap).toBeDefined();
    expect((hardLockSnap!.regs.CR & FLASH_CR_LOCK) >>> 0).toBe(FLASH_CR_LOCK >>> 0);

    const last = sim.snapshots[sim.snapshots.length - 1];
    expect(last.unlock.state).toBe('HARD_LOCK');
    expect((last.regs.CR & FLASH_CR_LOCK) >>> 0).toBe(FLASH_CR_LOCK >>> 0);
    // No sector modified
    expect(last.sectors[2]).toBe(0x12003400);
  });
});

describe('Flash Ctrl — Erase & Program (NOR Physics)', () => {
  it('erases Sector 2 to 0xFFFFFFFF with HV pump, BSY, EOP, and IRQ', () => {
    const sim = simulateFlash({
      ...DEFAULT_FLASH_CONFIG,
      operation: 'erase',
      sector: 2,
    });

    const bsySnap = sim.snapshots.find((s) => (s.regs.SR & FLASH_SR_BSY) !== 0);
    expect(bsySnap).toBeDefined();
    expect(bsySnap!.prog.hvPumpEn).toBe(1);
    expect(bsySnap!.ahb.hready).toBe(0);

    const eopSnap = sim.snapshots.find(
      (s) => s.phaseId === 'erase_eop' && (s.regs.SR & FLASH_SR_EOP) !== 0,
    );
    expect(eopSnap).toBeDefined();
    expect(eopSnap!.sectors[2]).toBe(0xffffffff);
    expect(eopSnap!.irq).toBe(1);

    // RC_W1 clears EOP and IRQ
    const last = sim.snapshots[sim.snapshots.length - 1];
    expect(last.regs.SR & FLASH_SR_EOP).toBe(0);
    expect(last.irq).toBe(0);
  });

  it('programs 0xCAFEBABE via 1→0 transitions after erase and verifies over AHB', () => {
    const sim = simulateFlash({
      ...DEFAULT_FLASH_CONFIG,
      operation: 'erase_program',
      sector: 2,
      programWord: 0xcafebabe,
    });

    const erasedSnap = sim.snapshots.find((s) => s.phaseId === 'erase_eop');
    expect(erasedSnap?.sectors[2]).toBe(0xffffffff);

    const progEopSnap = sim.snapshots.find((s) => s.phaseId === 'prog_eop');
    expect(progEopSnap).toBeDefined();
    expect(progEopSnap!.sectors[2]).toBe(0xcafebabe);
    expect(progEopSnap!.regs.SR & FLASH_SR_EOP).toBe(FLASH_SR_EOP);
    expect(progEopSnap!.irq).toBe(1);

    const verifySnap = sim.snapshots.find(
      (s) => s.phaseId === 'ahb_read' && s.ahb.hready === 1,
    );
    expect(verifySnap?.ahb.hrdata).toBe(0xcafebabe);
  });
});

describe('Flash Ctrl — Fault Scenarios', () => {
  it('aborts with SR.WRPERR=1 and irq_o=1 when targeting protected Sector 0', () => {
    const sim = simulateFlash({
      ...DEFAULT_FLASH_CONFIG,
      operation: 'erase_program',
      sector: 0,
      scenario: 'wrperr',
    });

    const wrpSnap = sim.snapshots.find((s) => (s.regs.SR & FLASH_SR_WRPERR) !== 0);
    expect(wrpSnap).toBeDefined();
    expect(wrpSnap!.prog.hvPumpEn).toBe(0);
    expect(wrpSnap!.irq).toBe(1);
    expect(wrpSnap!.sectors[0]).toBe(0x08001234); // Unchanged
  });

  it('sets SR.PGPERR=1 and irq_o=1 when programming 0→1 onto non-erased word', () => {
    const sim = simulateFlash({
      ...DEFAULT_FLASH_CONFIG,
      operation: 'program',
      sector: 2,
      programWord: 0xcafebabe,
      scenario: 'bit_error',
    });

    const pgpSnap = sim.snapshots.find((s) => (s.regs.SR & FLASH_SR_PGPERR) !== 0);
    expect(pgpSnap).toBeDefined();
    expect(pgpSnap!.prog.hvPumpEn).toBe(0);
    expect(pgpSnap!.irq).toBe(1);
    expect(pgpSnap!.sectors[2]).toBe(0x12003400); // Unchanged
  });
});

describe('Source highlight line bounds', () => {
  it('keeps every snapshot hdlFocus.range and cDriverRange within actual source bounds', () => {
    const scenarios = [
      DEFAULT_FLASH_CONFIG,
      { ...DEFAULT_FLASH_CONFIG, operation: 'read' as const, waitStates: 3 as const },
      { ...DEFAULT_FLASH_CONFIG, scenario: 'bad_key' as const },
      { ...DEFAULT_FLASH_CONFIG, scenario: 'wrperr' as const },
      { ...DEFAULT_FLASH_CONFIG, operation: 'program' as const, scenario: 'bit_error' as const },
    ];
    const cLineCount = C_DRIVER_CODE.split('\n').length;

    for (const cfg of scenarios) {
      const sim = simulateFlash(cfg);
      for (const snap of sim.snapshots) {
        expect(snap.cDriverRange.start).toBeGreaterThanOrEqual(1);
        expect(snap.cDriverRange.end).toBeLessThanOrEqual(cLineCount);
        expect(snap.cDriverRange.start).toBeLessThanOrEqual(snap.cDriverRange.end);

        const svMod = FLASH_HDL_MODULES[snap.hdlFocus.moduleId];
        expect(svMod).toBeDefined();
        const svLineCount = svMod.code.split('\n').length;
        expect(snap.hdlFocus.range.start).toBeGreaterThanOrEqual(1);
        expect(snap.hdlFocus.range.end).toBeLessThanOrEqual(svLineCount);
        expect(snap.hdlFocus.range.start).toBeLessThanOrEqual(snap.hdlFocus.range.end);
      }
    }
  });
});
