import { describe, expect, it } from 'vitest';
import { C_DRIVER_CODE, I2C_HDL_MODULES } from '../hdl';
import {
  computeCcr,
  I2C_CCR_FS,
  I2C_SR1_ADDR,
  I2C_SR1_AF,
  I2C_SR1_ARLO,
  I2C_SR1_BTF,
  I2C_SR1_RXNE,
  I2C_SR1_SB,
  I2C_SR2_BUSY,
  I2C_SR2_MSL,
  I2C_SR2_TRA,
} from '../registers';
import { DEFAULT_I2C_CONFIG, simulateI2c } from '../simulator';

describe('I2C CCR calculation (Sm / Fm)', () => {
  it('computes Sm (100 kHz) CCR = 80 (0x0050) at 16 MHz PCLK', () => {
    const res = computeCcr(16_000_000, 'sm');
    expect(res.fastMode).toBe(false);
    expect(res.divider).toBe(80);
    expect(res.ccrReg).toBe(0x0050);
    expect(res.actualHz).toBeCloseTo(100_000, 0);
  });

  it('computes Fm (400 kHz, DUTY=0) CCR with F_S=1 at 16 MHz PCLK', () => {
    const res = computeCcr(16_000_000, 'fm', 0);
    expect(res.fastMode).toBe(true);
    expect(res.ccrReg & I2C_CCR_FS).toBe(I2C_CCR_FS);
    expect(res.divider).toBe(13);
    expect(Math.abs(res.errorPct)).toBeLessThan(3);
  });
});

describe('I2C simulator — normal write & read', () => {
  it('executes normal write with valid START/STOP (SDA transition while SCL=1), MSB-first addr+W, and ACK', () => {
    const sim = simulateI2c({
      ...DEFAULT_I2C_CONFIG,
      direction: 'write',
      slaveAddr: 0x50,
      dataByte: 0xa5,
      scenario: 'normal',
    });
    const { snapshots } = sim;

    // START: SDA falls 1 -> 0 while SCL == 1
    const startIdx = snapshots.findIndex((s) => s.bus.isStartCondition);
    expect(startIdx).toBeGreaterThan(0);
    expect(snapshots[startIdx - 1].bus.scl).toBe(1);
    expect(snapshots[startIdx - 1].bus.sda).toBe(1);
    expect(snapshots[startIdx].bus.scl).toBe(1);
    expect(snapshots[startIdx].bus.sda).toBe(0);
    expect(snapshots[startIdx].regs.SR1 & I2C_SR1_SB).toBe(I2C_SR1_SB);
    expect(snapshots[startIdx].regs.SR2 & (I2C_SR2_MSL | I2C_SR2_BUSY)).toBe(I2C_SR2_MSL | I2C_SR2_BUSY);

    // 7-bit addr 0x50 + W(0) = 0xA0 -> 1,0,1,0,0,0,0,0 MSB-first
    const expectedAddrBits = [1, 0, 1, 0, 0, 0, 0, 0];
    const phaseIds = ['a6', 'a5', 'a4', 'a3', 'a2', 'a1', 'a0', 'rw'];
    phaseIds.forEach((pid, idx) => {
      const sample = snapshots.find((s) => s.phaseId === pid && s.bus.isSampleTick);
      expect(sample).toBeDefined();
      expect(sample!.bus.scl).toBe(1);
      expect(sample!.bus.sda).toBe(expectedAddrBits[idx]);
    });

    // Address ACK sets ADDR=1 and TRA=1
    const addrAckSample = snapshots.find((s) => s.phaseId === 'addr_ack' && s.bus.isSampleTick);
    expect(addrAckSample!.bus.sda).toBe(0);
    expect(addrAckSample!.regs.SR1 & I2C_SR1_ADDR).toBe(I2C_SR1_ADDR);
    expect(addrAckSample!.regs.SR2 & I2C_SR2_TRA).toBe(I2C_SR2_TRA);

    // Data byte 0xA5 = 1,0,1,0,0,1,0,1 MSB-first + Slave ACK -> BTF=1
    const expectedData = [1, 0, 1, 0, 0, 1, 0, 1];
    for (let i = 0; i < 8; i++) {
      const sample = snapshots.find((s) => s.phaseId === `d${7 - i}` && s.bus.isSampleTick);
      expect(sample!.bus.sda).toBe(expectedData[i]);
    }
    const dataAck = snapshots.find((s) => s.phaseId === 'data_ack' && s.bus.isSampleTick);
    expect(dataAck!.bus.sda).toBe(0);
    expect(dataAck!.regs.SR1 & I2C_SR1_BTF).toBe(I2C_SR1_BTF);

    // STOP: SDA rises 0 -> 1 while SCL == 1, clears BUSY=0
    const stopIdx = snapshots.findIndex((s) => s.bus.isStopCondition);
    expect(stopIdx).toBeGreaterThan(0);
    expect(snapshots[stopIdx - 1].bus.scl).toBe(1);
    expect(snapshots[stopIdx - 1].bus.sda).toBe(0);
    expect(snapshots[stopIdx].bus.scl).toBe(1);
    expect(snapshots[stopIdx].bus.sda).toBe(1);
    expect(snapshots[stopIdx].regs.SR2 & I2C_SR2_BUSY).toBe(0);
  });

  it('executes normal single-byte read with R/W=1, TRA=0, RXNE=1, Master NACK before STOP', () => {
    const sim = simulateI2c({
      ...DEFAULT_I2C_CONFIG,
      direction: 'read',
      slaveAddr: 0x68,
      dataByte: 0x3c,
      scenario: 'normal',
    });
    const { snapshots } = sim;

    // 0x68 << 1 | 1 = 0xD1
    expect(sim.addrByte).toBe(0xd1);
    const rwSample = snapshots.find((s) => s.phaseId === 'rw' && s.bus.isSampleTick);
    expect(rwSample!.bus.sda).toBe(1);

    const addrAckSample = snapshots.find((s) => s.phaseId === 'addr_ack' && s.bus.isSampleTick);
    expect(addrAckSample!.regs.SR1 & I2C_SR1_ADDR).toBe(I2C_SR1_ADDR);
    expect(addrAckSample!.regs.SR2 & I2C_SR2_TRA).toBe(0);

    // Data ACK slot is Master NACK (SDA=1) and RXNE=1
    const dataNack = snapshots.find((s) => s.phaseId === 'data_ack' && s.bus.isSampleTick);
    expect(dataNack!.bus.sda).toBe(1);
    expect(dataNack!.regs.SR1 & I2C_SR1_RXNE).toBe(I2C_SR1_RXNE);
    expect(dataNack!.regs.DR).toBe(0x3c);

    // CPU reads DR clearing RXNE
    const last = snapshots[snapshots.length - 1];
    expect(last.regs.SR1 & I2C_SR1_RXNE).toBe(0);
  });
});

describe('I2C simulator — fault & stretch scenarios', () => {
  it('sets SR1.AF=1 and irq_o=1 on NACK and sends STOP to release bus', () => {
    const sim = simulateI2c({ ...DEFAULT_I2C_CONFIG, scenario: 'nack' });
    const nackSnap = sim.snapshots.find((s) => s.bus.isNackSample);
    expect(nackSnap).toBeDefined();
    expect(nackSnap!.bus.sda).toBe(1);
    expect(nackSnap!.regs.SR1 & I2C_SR1_AF).toBe(I2C_SR1_AF);
    expect(nackSnap!.irq).toBe(1);

    const stopSnap = sim.snapshots.find((s) => s.bus.isStopCondition);
    expect(stopSnap).toBeDefined();
    expect(stopSnap!.regs.SR2 & I2C_SR2_BUSY).toBe(0);
  });

  it('sets SR1.ARLO=1, clears SR2.MSL=0, asserts irq_o=1, and backs off on arbitration loss', () => {
    const sim = simulateI2c({ ...DEFAULT_I2C_CONFIG, scenario: 'arlo' });
    const arloSnap = sim.snapshots.find((s) => s.bus.isArloHit);
    expect(arloSnap).toBeDefined();
    expect(arloSnap!.master.sdaOe).toBe(0); // master released high
    expect(arloSnap!.bus.sda).toBe(0);      // other master drove low
    expect(arloSnap!.regs.SR1 & I2C_SR1_ARLO).toBe(I2C_SR1_ARLO);
    expect(arloSnap!.regs.SR2 & I2C_SR2_MSL).toBe(0);
    expect(arloSnap!.irq).toBe(1);
  });

  it('holds SCL LOW during clock stretching plateau before completing normally', () => {
    const sim = simulateI2c({ ...DEFAULT_I2C_CONFIG, scenario: 'stretch' });
    const stretchSnaps = sim.snapshots.filter((s) => s.bus.isStretch);
    expect(stretchSnaps.length).toBeGreaterThanOrEqual(8);
    expect(stretchSnaps.every((s) => s.bus.scl === 0 && s.master.sclOe === 0 && s.slave.sclOe === 1)).toBe(true);

    const endSnap = sim.snapshots[sim.snapshots.length - 1];
    expect(endSnap.regs.SR2 & I2C_SR2_BUSY).toBe(0);
    expect(endSnap.regs.SR1 & I2C_SR1_BTF).toBe(0);
  });
});

describe('Source highlight line bounds', () => {
  it('keeps every snapshot hdlFocus and cDriverRange strictly within source lengths across all scenarios', () => {
    const cLineCount = C_DRIVER_CODE.split('\n').length;
    const cases = [
      { ...DEFAULT_I2C_CONFIG, direction: 'write' as const, scenario: 'normal' as const },
      { ...DEFAULT_I2C_CONFIG, direction: 'read' as const, scenario: 'normal' as const },
      { ...DEFAULT_I2C_CONFIG, direction: 'write' as const, scenario: 'nack' as const },
      { ...DEFAULT_I2C_CONFIG, direction: 'write' as const, scenario: 'arlo' as const },
      { ...DEFAULT_I2C_CONFIG, direction: 'write' as const, scenario: 'stretch' as const },
    ];

    for (const cfg of cases) {
      const sim = simulateI2c(cfg);
      for (const snap of sim.snapshots) {
        expect(snap.cDriverRange.start).toBeGreaterThanOrEqual(1);
        expect(snap.cDriverRange.end).toBeLessThanOrEqual(cLineCount);
        expect(snap.cDriverRange.start).toBeLessThanOrEqual(snap.cDriverRange.end);

        const svMod = I2C_HDL_MODULES[snap.hdlFocus.moduleId];
        expect(svMod).toBeDefined();
        const svLineCount = svMod.code.split('\n').length;
        expect(snap.hdlFocus.range.start).toBeGreaterThanOrEqual(1);
        expect(snap.hdlFocus.range.end).toBeLessThanOrEqual(svLineCount);
        expect(snap.hdlFocus.range.start).toBeLessThanOrEqual(snap.hdlFocus.range.end);
      }
    }
  });
});
