import { useState } from 'react';
import { ArrowRight, Code2, Eye, Lock } from 'lucide-react';
import { tr, type Locale } from '../../platform/i18n';
import {
  ADC1_BASE_HEX,
  ADC_REGISTERS,
  toBin,
  toHex16,
  toHex32,
  type AdcRegisterId,
} from './registers';
import type { AdcSnapshot, RegisterAccessKind } from './simulator';

interface AdcRegisterPanelProps {
  snapshot: AdcSnapshot;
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
    className: 'bg-[#E5DFD4] text-stone-700 border-[#C9BFAE]',
  },
  reset: {
    labelVi: 'RESET',
    labelEn: 'RESET',
    className: 'bg-[#E5DFD4] text-stone-800 border-[#BDB2A2]',
  },
  cpu_write: {
    labelVi: 'CPU GHI (APB2)',
    labelEn: 'CPU APB2 WRITE',
    className: 'bg-blue-100/80 text-blue-800 border-blue-300',
  },
  cpu_read: {
    labelVi: 'CPU ĐỌC (APB2)',
    labelEn: 'CPU APB2 READ',
    className: 'bg-amber-100/85 text-amber-900 border-amber-400',
  },
  hw_sar: {
    labelVi: 'HW SAR CẬP NHẬT',
    labelEn: 'HW SAR UPDATE',
    className: 'bg-[#FDEBD6] text-orange-800 border-orange-300',
  },
  hw_awd: {
    labelVi: 'HW AWD CẢNH BÁO',
    labelEn: 'HW AWD ALERT',
    className: 'bg-rose-100/85 text-rose-800 border-rose-400',
  },
};

export function AdcRegisterPanel({
  snapshot,
  locale,
  embedded = false,
}: AdcRegisterPanelProps) {
  const [autoFollow, setAutoFollow] = useState(true);
  const [manualRegId, setManualRegId] = useState<AdcRegisterId>('SR');

  const inspectedId: AdcRegisterId = autoFollow ? snapshot.activeRegister : manualRegId;
  const regDef = ADC_REGISTERS.find((r) => r.id === inspectedId) ?? ADC_REGISTERS[0];

  const getRegVal = (id: AdcRegisterId, src: AdcSnapshot['regs']) => src[id];
  const currentVal = getRegVal(inspectedId, snapshot.regs);
  const prevVal = getRegVal(inspectedId, snapshot.prevRegs);
  const accessMeta = ACCESS_META[snapshot.registerAccess];

  const bitWidth = Math.min(16, regDef.activeBitsWidth);
  const displayBits =
    regDef.activeBitsWidth === 32
      ? Array.from({ length: 16 }, (_, idx) => 31 - idx).concat(
          Array.from({ length: 16 }, (_, idx) => 15 - idx)
        )
      : Array.from({ length: bitWidth }, (_, idx) => bitWidth - 1 - idx);

  const findFieldForBit = (bit: number) =>
    regDef.fields.find((f) => bit >= f.lsb && bit <= f.msb);

  const wrapperClass = embedded
    ? 'flex flex-col bg-[#F3EFE8]'
    : 'rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs flex flex-col overflow-hidden';

  return (
    <div className={wrapperClass}>
      <div className="flex items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2.5 bg-[#EBE5DC]">
        <div className="flex items-center gap-2">
          {!embedded && <Code2 className="h-4 w-4 text-orange-700" />}
          <span className="text-xs font-mono text-stone-700">
            typedef struct {'{'} <span className="text-stone-500">// STM32 / CMSIS</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span className={`rounded border px-2 py-0.5 text-[10.5px] font-bold ${accessMeta.className}`}>
            {locale === 'vi' ? accessMeta.labelVi : accessMeta.labelEn}
          </span>
          <button
            type="button"
            onClick={() => setAutoFollow((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-mono font-semibold transition ${
              autoFollow
                ? 'border-orange-400 bg-[#FDEBD6] text-orange-800'
                : 'border-[#C9BFAE] bg-[#F3EFE8] text-stone-600 hover:text-stone-900'
            }`}
          >
            {autoFollow ? <Eye className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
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

      {/* Register struct list */}
      <div className="p-3.5 border-b border-[#D2C8B8] space-y-1.5">
        <div className="space-y-1.5 font-mono text-[13px]">
          {ADC_REGISTERS.map((reg) => {
            const id = reg.id as AdcRegisterId;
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
                className={`w-full text-left rounded-lg px-3 py-2 border transition flex items-center justify-between gap-2 ${
                  isSimActive
                    ? 'border-orange-500 bg-[#FDEBD6] shadow-xs'
                    : isInspected
                      ? 'border-stone-500 bg-[#E5DFD4]'
                      : 'border-[#D2C8B8] bg-[#EBE5DC] hover:border-orange-400 hover:bg-[#FDEBD6]/40'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                      isSimActive
                        ? 'bg-orange-600 active-pulse'
                        : changed
                          ? 'bg-emerald-600'
                          : 'bg-stone-400/70'
                    }`}
                  />
                  <span className="text-stone-500 hidden sm:inline">volatile uint32_t</span>
                  <span className={`font-bold ${isSimActive ? 'text-orange-900' : 'text-stone-900'}`}>
                    {reg.cFieldName};
                  </span>
                  <span className="text-[11px] text-stone-600">+{reg.offsetHex}</span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {changed && (
                    <span className="rounded bg-emerald-100 border border-emerald-400 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                      Δ
                    </span>
                  )}
                  <span
                    className={`tabular-nums font-bold ${
                      changed
                        ? 'text-emerald-800'
                        : isSimActive
                          ? 'text-orange-800'
                          : 'text-stone-800'
                    }`}
                  >
                    {toHex32(val)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="text-xs font-mono text-stone-600 flex flex-wrap items-center justify-between gap-1 pt-1">
          <span>{'}'} ADC_TypeDef;</span>
          <span className="text-orange-800 font-bold">
            #define ADC1 ((ADC_TypeDef *){ADC1_BASE_HEX})
          </span>
        </div>
      </div>

      {/* Detailed Bitfield Inspector */}
      <div className="p-3.5 space-y-3 flex-1 flex flex-col">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-base font-bold text-stone-900">
                ADC1-&gt;{regDef.name}
              </span>
              <span className="text-xs font-mono text-stone-600">
                (offset {regDef.offsetHex})
              </span>
            </div>
            <p className="text-[13px] text-stone-700 mt-0.5 leading-snug">
              {tr(regDef.summary, locale)}
            </p>
          </div>
          <div className="text-right font-mono shrink-0">
            <div className="text-sm font-bold text-orange-800">{toHex32(currentVal)}</div>
            {currentVal !== prevVal && (
              <div className="text-xs font-bold text-amber-800 flex items-center justify-end gap-0.5">
                {toHex16(prevVal)} <ArrowRight className="h-3 w-3" /> {toHex16(currentVal)}
              </div>
            )}
          </div>
        </div>

        {/* Bit grid */}
        <div className="grid grid-cols-8 gap-1">
          {displayBits.map((b) => {
            const bitVal = (currentVal >>> b) & 1;
            const prevBit = (prevVal >>> b) & 1;
            const changed = bitVal !== prevBit;
            const field = findFieldForBit(b);
            const isErrSet = Boolean(field?.isError && bitVal === 1);

            let cellStyle = 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-600';
            if (isErrSet) {
              cellStyle = 'border-rose-500 bg-rose-200/80 text-rose-900 ring-1 ring-rose-500';
            } else if (changed && bitVal === 1) {
              cellStyle = 'border-emerald-600 bg-emerald-200/80 text-emerald-950 ring-1 ring-emerald-500';
            } else if (changed && bitVal === 0) {
              cellStyle = 'border-amber-500 bg-amber-200/80 text-amber-950 ring-1 ring-amber-500';
            } else if (bitVal === 1) {
              cellStyle = 'border-orange-400 bg-[#FDEBD6] text-orange-900';
            }

            return (
              <div
                key={b}
                className={`rounded-md border p-1 text-center transition ${cellStyle}`}
                title={field ? `[${b}] ${field.name}: ${tr(field.summary, locale)}` : `[${b}] Reserved`}
              >
                <div className="text-[9.5px] font-mono opacity-75">{b}</div>
                <div className="text-xs font-mono font-bold leading-tight">{bitVal}</div>
                <div className="text-[9px] font-mono font-semibold truncate opacity-90">
                  {field ? (field.name.length > 5 ? field.name.slice(0, 5) : field.name) : '—'}
                </div>
              </div>
            );
          })}
        </div>

        {/* Field list */}
        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
          {regDef.fields.map((f) => {
            const width = f.msb - f.lsb + 1;
            const mask = (1 << width) - 1;
            const fVal = (currentVal >>> f.lsb) & mask;
            const isActiveErr = Boolean(f.isError && fVal !== 0);
            return (
              <div
                key={f.name}
                className={`rounded-md border px-3 py-2 text-xs flex items-start justify-between gap-2 ${
                  isActiveErr
                    ? 'border-rose-400 bg-rose-100/80 text-rose-900'
                    : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-800'
                }`}
              >
                <div className="min-w-0">
                  <span className="font-mono font-bold text-stone-950">{f.name}</span>
                  <span className="font-mono text-stone-600 ml-1.5">
                    [{f.msb === f.lsb ? f.lsb : `${f.msb}:${f.lsb}`}] {f.access}
                  </span>
                  <p className="text-stone-700 leading-snug mt-0.5">{tr(f.summary, locale)}</p>
                </div>
                <span className="font-mono font-bold shrink-0 text-orange-800">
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
