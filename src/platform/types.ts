import type { BiText } from './i18n';

export type LayoutMode = 'single' | 'split';
export type RegisterAccess = 'RO' | 'RW' | 'WO' | 'RC_W0' | 'RC_W1';

export interface RegisterFieldDef {
  name: string;
  lsb: number;
  msb: number;
  access: RegisterAccess;
  reset: number;
  summary: BiText;
  isError?: boolean;
}

export interface RegisterDef {
  id: string;
  name: string;
  cFieldName: string;
  cType: string;
  offsetHex: string;
  offsetBytes: number;
  resetValue: number;
  activeBitsWidth: number;
  summary: BiText;
  fields: RegisterFieldDef[];
}

export interface PortDef {
  name: string;
  direction: 'input' | 'output';
  width: number;
  widthLabel: string;
  group: 'apb' | 'ahb' | 'clk' | 'serial' | 'timer' | 'analog' | 'gpio' | 'flash' | 'irq' | 'internal';
  description: BiText;
}

export interface IpModuleMeta {
  id: string;
  name: BiText;
  shortName: string;
  category: BiText;
  bus: string;
  hdl: string;
  status: 'ready' | 'planned';
  summary: BiText;
}

export interface PhaseSpan {
  id: string;
  label: BiText;
  shortLabel: string;
  startTick: number;
  endTick: number;
  color: string;
}

export interface SimEvent {
  id: string;
  tick: number;
  category: 'cpu' | 'tx' | 'rx' | 'irq' | 'error';
  shortLabel: BiText;
  register?: string;
  delta?: string;
  description: BiText;
}
