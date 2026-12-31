import { useState } from 'react';
import { ArrowRight, Code2, Cpu, Eye, Lock, Radio } from 'lucide-react';
import { tr, type Locale } from '../../platform/i18n';
import {
  formatAscii,
  toBin,
  toHex32,
  toHex8,
  UART1_BASE_HEX,
  UART_REGISTERS,
  type UartRegisterId,
} from './registers';
import type { RegisterAccessKind, UartSnapshot } from './simulator';

interface UartRegisterPanelProps {
  snapshot: UartSnapshot;
  locale: Locale;
}

const ACCESS_META: Record<
  RegisterAccessKind,
  { labelVi: string; labelEn: string; className: string }
> = {
  none: {
    labelVi: 'GIỮ TRẠNG THÁI',
    labelEn: 'HOLD',
    className: 'bg-slate-800 text-slate-400 border-slate-700',
  },
  reset: {
    labelVi: 'RESET',
    labelEn: 'RESET',
    className: 'bg-slate-700/60 text-slate-200 border-slate-500/50',
  },
  cpu_write: {
    labelVi: 'CPU GHI (APB)',
    labelEn: 'CPU APB WRITE',
    className: 'bg-blue-500/20 text-blue-200 border-blue-400/50',
  },
  cpu_read: {
    labelVi: 'CPU ĐỌC (APB)',
    labelEn: 'CPU APB READ',
    className: 'bg-amber-500/20 text-amber-200 border-amber-400/50',
  },
  hw_tx: {
    labelVi: 'HW TX CẬP NHẬT',
    labelEn: 'HW TX UPDATE',
    className: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50',
  },
  hw_rx: {
    labelVi: 'HW RX CẬP NHẬT',
    labelEn: 'HW RX UPDATE',
    className: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50',
  },
};

export function UartRegisterPanel({ snapshot, locale }: UartRegisterPanelProps) {
  const [autoFollow, setAutoFollow] = useState(true);
  const [manualRegId, setManualRegId] = useState<UartRegisterId>('SR');

  const inspectedId: UartRegisterId = autoFollow ? snapshot.activeRegister : manualRegId;
  const regDef = UART_REGISTERS.find((r) => r.id === inspectedId) ?? UART_REGISTERS[0];

  const getRegVal = (id: UartRegisterId, src: UartSnapshot['regs']) => src[id];
  const currentVal = getRegVal(inspectedId, snapshot.regs);
  const prevVal = getRegVal(inspectedId, snapshot.prevRegs);
  const accessMeta = ACCESS_META[snapshot.registerAccess];

  const bitWidth = regDef.activeBitsWidth === 9 ? 8 : regDef.activeBitsWidth;
  const bits = Array.from({ length: bitWidth }, (_, idx) => bitWidth - 1 - idx);

  const findFieldForBit = (bit: number) =>
    regDef.fields.find((f) => bit >= f.lsb && bit <= f.msb);

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/80 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-3.5 py-2.5 bg-slate-950/50">
        <div className="flex items-center gap-2">
          <Code2 className="h-4 w-4 text-cyan-400" />
          <h2 className="text-xs sm:text-sm font-semibold text-white">
            {locale === 'vi'
              ? 'C Struct Thanh Ghi & Soi Bit'
              : 'C Register Struct & Bit Inspector'}
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setAutoFollow((v) => !v)}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-mono transition ${
            autoFollow
              ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
              : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
          }`}
        >
          {autoFollow ? <Eye className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
          {autoFollow
            ? locale === 'vi'
              ? 'Tự bám'
              : 'Auto'
            : locale === 'vi'
              ? 'Khóa'
              : 'Pinned'}
        </button>
      </div>

      {/* Section A: Full C typedef struct */}
      <div className="p-3 border-b border-slate-800/80 space-y-2">
        <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
          <span>
            typedef struct {'{'} <span className="text-slate-500">// STM32 / CMSIS</span>
          </span>
          <span
            className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${accessMeta.className}`}
          >
            {locale === 'vi' ? accessMeta.labelVi : accessMeta.labelEn}
          </span>
        </div>

        <div className="space-y-1 font-mono text-[11px]">
          {UART_REGISTERS.map((reg) => {
            const id = reg.id as UartRegisterId;
            const val = getRegVal(id, snapshot.regs);
            const pVal = getRegVal(id, snapshot.prevRegs);
            const isSimActive = snapshot.activeRegister === id;
            const isInspected = inspectedId === id;
            const changed = val !== pVal;

            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setAutoFollow(false);
                  setManualRegId(id);
                }}
                className={`w-full text-left rounded-lg px-2.5 py-1.5 border transition flex items-center justify-between gap-2 ${
                  isSimActive
                    ? 'border-cyan-400/70 bg-cyan-500/12 shadow-[0_0_12px_rgba(34,211,238,0.14)]'
                    : isInspected
                      ? 'border-slate-500 bg-slate-800/80'
                      : 'border-slate-800/80 bg-slate-950/60 hover:border-slate-700 hover:bg-slate-900'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                      isSimActive ? 'bg-cyan-400 active-pulse' : changed ? 'bg-emerald-400' : 'bg-slate-700'
                    }`}
                  />
                  <span className="text-slate-500 hidden sm:inline">volatile uint32_t</span>
                  <span className={`font-semibold ${isSimActive ? 'text-cyan-200' : 'text-slate-100'}`}>
                    {reg.cFieldName};
                  </span>
                  <span className="text-[10px] text-slate-500">+{reg.offsetHex}</span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {changed && (
                    <span className="rounded bg-emerald-500/20 border border-emerald-500/40 px-1 py-0.5 text-[9px] text-emerald-300">
                      Δ
                    </span>
                  )}
                  <span
                    className={`tabular-nums font-semibold ${
                      changed
                        ? 'text-emerald-300'
                        : isSimActive
                          ? 'text-cyan-200'
                          : 'text-slate-300'
                    }`}
                  >
                    {toHex32(val)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="text-[11px] font-mono text-slate-400 flex flex-wrap items-center justify-between gap-1">
          <span>{'}'} UART_TypeDef;</span>
          <span className="text-cyan-400/90">#define UART1 ((UART_TypeDef *){UART1_BASE_HEX})</span>
        </div>
      </div>

      {/* Section B: Detailed Bitfield Inspector */}
      <div className="p-3 space-y-3 flex-1 flex flex-col">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-bold text-white">
                UART1-&gt;{regDef.name}
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                (offset {regDef.offsetHex})
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
              {tr(regDef.summary, locale)}
            </p>
          </div>
          <div className="text-right font-mono shrink-0">
            <div className="text-xs font-semibold text-cyan-300">{toHex32(currentVal)}</div>
            {currentVal !== prevVal && (
              <div className="text-[10px] text-amber-300 flex items-center justify-end gap-0.5">
                {toHex8(prevVal)} <ArrowRight className="h-2.5 w-2.5" /> {toHex8(currentVal)}
              </div>
            )}
          </div>
        </div>

        {/* Dual TDR/RDR breakdown when inspecting DR */}
        {inspectedId === 'DR' && (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/8 p-2">
              <div className="flex items-center justify-between text-[10px] font-mono text-cyan-300 mb-1">
                <span className="flex items-center gap-1">
                  <Cpu className="h-3 w-3" /> TDR (Write)
                </span>
                <span>{formatAscii(snapshot.regs.TDR)}</span>
              </div>
              <div className="font-mono text-xs font-bold text-white">
                {toHex8(snapshot.regs.TDR)}{' '}
                <span className="text-[10px] font-normal text-slate-400">
                  0b{toBin(snapshot.regs.TDR, 8)}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/8 p-2">
              <div className="flex items-center justify-between text-[10px] font-mono text-emerald-300 mb-1">
                <span className="flex items-center gap-1">
                  <Radio className="h-3 w-3" /> RDR (Read)
                </span>
                <span>{formatAscii(snapshot.regs.RDR)}</span>
              </div>
              <div className="font-mono text-xs font-bold text-white">
                {toHex8(snapshot.regs.RDR)}{' '}
                <span className="text-[10px] font-normal text-slate-400">
                  0b{toBin(snapshot.regs.RDR, 8)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Bit-by-bit grid */}
        <div
          className={`grid gap-1 ${
            bitWidth > 8 ? 'grid-cols-8' : 'grid-cols-8'
          }`}
        >
          {bits.map((b) => {
            const bitVal = (currentVal >>> b) & 1;
            const prevBit = (prevVal >>> b) & 1;
            const changed = bitVal !== prevBit;
            const field = findFieldForBit(b);
            const isErrSet = Boolean(field?.isError && bitVal === 1);

            let cellStyle = 'border-slate-800 bg-slate-950/70 text-slate-400';
            if (isErrSet) {
              cellStyle = 'border-rose-500 bg-rose-500/25 text-rose-200 ring-1 ring-rose-500/60';
            } else if (changed && bitVal === 1) {
              cellStyle = 'border-emerald-400 bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/50';
            } else if (changed && bitVal === 0) {
              cellStyle = 'border-amber-400 bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/50';
            } else if (bitVal === 1) {
              cellStyle = 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200';
            }

            return (
              <div
                key={b}
                className={`rounded-md border p-1 text-center transition ${cellStyle}`}
                title={
                  field
                    ? `[${b}] ${field.name}: ${tr(field.summary, locale)}`
                    : `[${b}] Reserved`
                }
              >
                <div className="text-[8px] font-mono opacity-65">{b}</div>
                <div className="text-xs font-mono font-bold leading-tight">{bitVal}</div>
                <div className="text-[8px] font-mono truncate opacity-85">
                  {field
                    ? field.name.length > 5
                      ? field.name.replace('DIV_', '')
                      : field.name
                    : '—'}
                </div>
              </div>
            );
          })}
        </div>

        {/* Field legend list */}
        <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
          {regDef.fields.map((f) => {
            const width = f.msb - f.lsb + 1;
            const mask = (1 << width) - 1;
            const fVal = (currentVal >>> f.lsb) & mask;
            const isActiveErr = Boolean(f.isError && fVal !== 0);
            return (
              <div
                key={f.name}
                className={`rounded border px-2 py-1 text-[10px] flex items-start justify-between gap-2 ${
                  isActiveErr
                    ? 'border-rose-500/50 bg-rose-500/10 text-rose-200'
                    : 'border-slate-800/80 bg-slate-950/50 text-slate-300'
                }`}
              >
                <div className="min-w-0">
                  <span className="font-mono font-semibold text-white">
                    {f.name}
                  </span>
                  <span className="font-mono text-slate-500 ml-1">
                    [{f.msb === f.lsb ? f.lsb : `${f.msb}:${f.lsb}`}] {f.access}
                  </span>
                  <p className="text-slate-400 leading-tight mt-0.5">{tr(f.summary, locale)}</p>
                </div>
                <span className="font-mono font-bold shrink-0 text-cyan-300">
                  {width === 1 ? fVal : `0b${toBin(fVal, Math.min(width, 8))}`}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
