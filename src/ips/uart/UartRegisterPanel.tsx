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
  embedded?: boolean;
}

const ACCESS_META: Record<
  RegisterAccessKind,
  { labelVi: string; labelEn: string; className: string }
> = {
  none: {
    labelVi: 'GIỮ TRẠNG THÁI',
    labelEn: 'HOLD',
    className: 'bg-stone-100 text-stone-600 border-stone-200',
  },
  reset: {
    labelVi: 'RESET',
    labelEn: 'RESET',
    className: 'bg-stone-200/80 text-stone-800 border-stone-300',
  },
  cpu_write: {
    labelVi: 'CPU GHI (APB)',
    labelEn: 'CPU APB WRITE',
    className: 'bg-blue-50 text-blue-700 border-blue-300',
  },
  cpu_read: {
    labelVi: 'CPU ĐỌC (APB)',
    labelEn: 'CPU APB READ',
    className: 'bg-amber-50 text-amber-800 border-amber-300',
  },
  hw_tx: {
    labelVi: 'HW TX CẬP NHẬT',
    labelEn: 'HW TX UPDATE',
    className: 'bg-orange-50 text-orange-700 border-orange-300',
  },
  hw_rx: {
    labelVi: 'HW RX CẬP NHẬT',
    labelEn: 'HW RX UPDATE',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-300',
  },
};

export function UartRegisterPanel({
  snapshot,
  locale,
  embedded = false,
}: UartRegisterPanelProps) {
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

  const wrapperClass = embedded
    ? 'flex flex-col'
    : 'rounded-xl border border-stone-200 bg-white shadow-xs flex flex-col overflow-hidden';

  return (
    <div className={wrapperClass}>
      {/* Sub-header (only full title when standalone; compact toolbar when embedded) */}
      <div className="flex items-center justify-between gap-2 border-b border-stone-200 px-3 py-2 bg-[#FAF8F5]">
        <div className="flex items-center gap-2">
          {!embedded && <Code2 className="h-4 w-4 text-orange-600" />}
          <span className="text-[11px] font-mono text-stone-600">
            typedef struct {'{'} <span className="text-stone-400">// STM32 / CMSIS</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className={`rounded border px-1.5 py-0.5 text-[9.5px] font-semibold ${accessMeta.className}`}
          >
            {locale === 'vi' ? accessMeta.labelVi : accessMeta.labelEn}
          </span>
          <button
            type="button"
            onClick={() => setAutoFollow((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-mono font-medium transition ${
              autoFollow
                ? 'border-orange-300 bg-orange-50 text-orange-700'
                : 'border-stone-200 bg-white text-stone-500 hover:text-stone-800'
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
      </div>

      {/* Section A: Full C typedef struct */}
      <div className="p-3 border-b border-stone-200 space-y-1.5">
        <div className="space-y-1 font-mono text-[11.5px]">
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
                    ? 'border-orange-500 bg-orange-50/90 shadow-xs'
                    : isInspected
                      ? 'border-stone-400 bg-stone-100/80'
                      : 'border-stone-200 bg-[#FAF8F5] hover:border-orange-300 hover:bg-orange-50/30'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${
                      isSimActive
                        ? 'bg-orange-500 active-pulse'
                        : changed
                          ? 'bg-emerald-500'
                          : 'bg-stone-300'
                    }`}
                  />
                  <span className="text-stone-400 hidden sm:inline">volatile uint32_t</span>
                  <span className={`font-bold ${isSimActive ? 'text-orange-800' : 'text-stone-900'}`}>
                    {reg.cFieldName};
                  </span>
                  <span className="text-[10px] text-stone-500">+{reg.offsetHex}</span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {changed && (
                    <span className="rounded bg-emerald-100 border border-emerald-300 px-1 py-0.5 text-[9px] font-bold text-emerald-800">
                      Δ
                    </span>
                  )}
                  <span
                    className={`tabular-nums font-bold ${
                      changed
                        ? 'text-emerald-700'
                        : isSimActive
                          ? 'text-orange-700'
                          : 'text-stone-700'
                    }`}
                  >
                    {toHex32(val)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="text-[11px] font-mono text-stone-500 flex flex-wrap items-center justify-between gap-1 pt-0.5">
          <span>{'}'} UART_TypeDef;</span>
          <span className="text-orange-700 font-semibold">
            #define UART1 ((UART_TypeDef *){UART1_BASE_HEX})
          </span>
        </div>
      </div>

      {/* Section B: Detailed Bitfield Inspector */}
      <div className="p-3 space-y-2.5 flex-1 flex flex-col">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-bold text-stone-900">
                UART1-&gt;{regDef.name}
              </span>
              <span className="text-[11px] font-mono text-stone-500">
                (offset {regDef.offsetHex})
              </span>
            </div>
            <p className="text-[11px] text-stone-600 mt-0.5 leading-snug">
              {tr(regDef.summary, locale)}
            </p>
          </div>
          <div className="text-right font-mono shrink-0">
            <div className="text-xs font-bold text-orange-700">{toHex32(currentVal)}</div>
            {currentVal !== prevVal && (
              <div className="text-[10px] font-semibold text-amber-700 flex items-center justify-end gap-0.5">
                {toHex8(prevVal)} <ArrowRight className="h-2.5 w-2.5" /> {toHex8(currentVal)}
              </div>
            )}
          </div>
        </div>

        {/* Dual TDR/RDR breakdown when inspecting DR */}
        {inspectedId === 'DR' && (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-orange-200 bg-orange-50/70 p-2">
              <div className="flex items-center justify-between text-[10px] font-mono font-semibold text-orange-700 mb-0.5">
                <span className="flex items-center gap-1">
                  <Cpu className="h-3 w-3" /> TDR (Write)
                </span>
                <span>{formatAscii(snapshot.regs.TDR)}</span>
              </div>
              <div className="font-mono text-xs font-bold text-stone-900">
                {toHex8(snapshot.regs.TDR)}{' '}
                <span className="text-[10px] font-normal text-stone-600">
                  0b{toBin(snapshot.regs.TDR, 8)}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2">
              <div className="flex items-center justify-between text-[10px] font-mono font-semibold text-emerald-700 mb-0.5">
                <span className="flex items-center gap-1">
                  <Radio className="h-3 w-3" /> RDR (Read)
                </span>
                <span>{formatAscii(snapshot.regs.RDR)}</span>
              </div>
              <div className="font-mono text-xs font-bold text-stone-900">
                {toHex8(snapshot.regs.RDR)}{' '}
                <span className="text-[10px] font-normal text-stone-600">
                  0b{toBin(snapshot.regs.RDR, 8)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Bit-by-bit grid */}
        <div className="grid grid-cols-8 gap-1">
          {bits.map((b) => {
            const bitVal = (currentVal >>> b) & 1;
            const prevBit = (prevVal >>> b) & 1;
            const changed = bitVal !== prevBit;
            const field = findFieldForBit(b);
            const isErrSet = Boolean(field?.isError && bitVal === 1);

            let cellStyle = 'border-stone-200 bg-stone-50 text-stone-500';
            if (isErrSet) {
              cellStyle = 'border-rose-500 bg-rose-100 text-rose-800 ring-1 ring-rose-400';
            } else if (changed && bitVal === 1) {
              cellStyle = 'border-emerald-500 bg-emerald-100 text-emerald-900 ring-1 ring-emerald-400';
            } else if (changed && bitVal === 0) {
              cellStyle = 'border-amber-500 bg-amber-100 text-amber-900 ring-1 ring-amber-400';
            } else if (bitVal === 1) {
              cellStyle = 'border-orange-300 bg-orange-50 text-orange-800';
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
                <div className="text-[8.5px] font-mono opacity-70">{b}</div>
                <div className="text-xs font-mono font-bold leading-tight">{bitVal}</div>
                <div className="text-[8.5px] font-mono font-medium truncate opacity-90">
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
        <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
          {regDef.fields.map((f) => {
            const width = f.msb - f.lsb + 1;
            const mask = (1 << width) - 1;
            const fVal = (currentVal >>> f.lsb) & mask;
            const isActiveErr = Boolean(f.isError && fVal !== 0);
            return (
              <div
                key={f.name}
                className={`rounded-md border px-2.5 py-1.5 text-[10.5px] flex items-start justify-between gap-2 ${
                  isActiveErr
                    ? 'border-rose-300 bg-rose-50 text-rose-800'
                    : 'border-stone-200/80 bg-[#FAF8F5] text-stone-700'
                }`}
              >
                <div className="min-w-0">
                  <span className="font-mono font-bold text-stone-900">{f.name}</span>
                  <span className="font-mono text-stone-500 ml-1">
                    [{f.msb === f.lsb ? f.lsb : `${f.msb}:${f.lsb}`}] {f.access}
                  </span>
                  <p className="text-stone-600 leading-tight mt-0.5">{tr(f.summary, locale)}</p>
                </div>
                <span className="font-mono font-bold shrink-0 text-orange-700">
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
