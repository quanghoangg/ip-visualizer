import { useState } from 'react';
import { ArrowRight, Code2, Eye, KeyRound, Lock } from 'lucide-react';
import { tr, type Locale } from '../../platform/i18n';
import {
  FLASH_KEY1,
  FLASH_KEY2,
  FLASH_R_BASE_HEX,
  FLASH_REGISTERS,
  toBin,
  toHex32,
  type FlashRegisterId,
} from './registers';
import type { FlashSnapshot, RegisterAccessKind } from './simulator';

interface FlashRegisterPanelProps {
  snapshot: FlashSnapshot;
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
    labelVi: 'CPU GHI (AHB)',
    labelEn: 'CPU AHB WRITE',
    className: 'bg-blue-100/80 text-blue-800 border-blue-300',
  },
  cpu_read: {
    labelVi: 'CPU ĐỌC (AHB)',
    labelEn: 'CPU AHB READ',
    className: 'bg-amber-100/85 text-amber-900 border-amber-400',
  },
  hw_prog: {
    labelVi: 'HW FSM CẬP NHẬT',
    labelEn: 'HW FSM UPDATE',
    className: 'bg-[#FDEBD6] text-orange-800 border-orange-300',
  },
  hw_err: {
    labelVi: 'LỖI PHẦN CỨNG',
    labelEn: 'HW FAULT',
    className: 'bg-rose-100/85 text-rose-800 border-rose-400',
  },
};

export function FlashRegisterPanel({
  snapshot,
  locale,
  embedded = false,
}: FlashRegisterPanelProps) {
  const [autoFollow, setAutoFollow] = useState(true);
  const [manualRegId, setManualRegId] = useState<FlashRegisterId>('CR');

  const inspectedId: FlashRegisterId = autoFollow ? snapshot.activeRegister : manualRegId;
  const regDef = FLASH_REGISTERS.find((r) => r.id === inspectedId) ?? FLASH_REGISTERS[0];

  const getRegVal = (id: FlashRegisterId, src: FlashSnapshot['regs']) => src[id];
  const currentVal = getRegVal(inspectedId, snapshot.regs);
  const prevVal = getRegVal(inspectedId, snapshot.prevRegs);
  const accessMeta = ACCESS_META[snapshot.registerAccess];

  // Collect representative individual bits to display cleanly in an 8-column grid
  const bitIndices = (() => {
    if (inspectedId === 'ACR') return [9, 8, 2, 1, 0];
    if (inspectedId === 'SR') return [16, 6, 5, 4, 1, 0];
    if (inspectedId === 'CR') return [31, 25, 24, 16, 6, 5, 4, 3, 1, 0];
    if (inspectedId === 'OPTCR') return [19, 18, 17, 16];
    return [31, 28, 24, 20, 16, 12, 8, 0];
  })();

  const findFieldForBit = (bit: number) =>
    regDef.fields.find((f) => bit >= f.lsb && bit <= f.msb);

  const wrapperClass = embedded
    ? 'flex flex-col bg-[#F3EFE8]'
    : 'rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs flex flex-col overflow-hidden';

  return (
    <div className={wrapperClass}>
      {/* Sub-header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2.5 bg-[#EBE5DC]">
        <div className="flex items-center gap-2">
          {!embedded && <Code2 className="h-4 w-4 text-orange-700" />}
          <span className="text-xs font-mono text-stone-700">
            typedef struct {'{'} <span className="text-stone-500">// STM32 / CMSIS</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className={`rounded border px-2 py-0.5 text-[10.5px] font-bold ${accessMeta.className}`}
          >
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

      {/* Section A: Full C typedef struct */}
      <div className="p-3.5 border-b border-[#D2C8B8] space-y-1.5">
        <div className="space-y-1.5 font-mono text-[13px]">
          {FLASH_REGISTERS.map((reg) => {
            const id = reg.id as FlashRegisterId;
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
                  {id === 'KEYR' && (
                    <span className="rounded bg-amber-100 border border-amber-300 px-1 py-0 text-[9.5px] font-bold text-amber-800">
                      WO
                    </span>
                  )}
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
          <span>{'}'} FLASH_TypeDef;</span>
          <span className="text-orange-800 font-bold">
            #define FLASH ((FLASH_TypeDef *){FLASH_R_BASE_HEX})
          </span>
        </div>
      </div>

      {/* Section B: Detailed Bitfield Inspector */}
      <div className="p-3.5 space-y-3 flex-1 flex flex-col">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-base font-bold text-stone-900">
                FLASH-&gt;{regDef.name}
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
              <div className="text-[11px] font-bold text-amber-800 flex items-center justify-end gap-0.5">
                {toHex32(prevVal)} <ArrowRight className="h-3 w-3" /> {toHex32(currentVal)}
              </div>
            )}
          </div>
        </div>

        {/* KEYR Unlock Key helper box */}
        {inspectedId === 'KEYR' && (
          <div className="rounded-lg border border-amber-300 bg-amber-100/60 p-2.5 space-y-1">
            <div className="flex items-center justify-between text-xs font-mono font-bold text-amber-900">
              <span className="flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5" />
                {locale === 'vi' ? 'Chuỗi khóa mở CR.LOCK (WO)' : '2-Key Unlock Sequence (WO)'}
              </span>
              <span>FSM: {snapshot.unlock.state}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 font-mono text-xs">
              <div className="rounded border border-amber-300 bg-[#F3EFE8] px-2 py-1">
                <span className="text-stone-500">KEY1: </span>
                <span className="font-bold text-stone-900">{toHex32(FLASH_KEY1)}</span>
              </div>
              <div className="rounded border border-amber-300 bg-[#F3EFE8] px-2 py-1">
                <span className="text-stone-500">KEY2: </span>
                <span className="font-bold text-stone-900">{toHex32(FLASH_KEY2)}</span>
              </div>
            </div>
            <div className="text-[11px] font-mono text-stone-700">
              {locale === 'vi' ? 'Lần ghi cuối: ' : 'Last written: '}
              <span className="font-bold text-orange-800">{toHex32(snapshot.unlock.lastKey)}</span>
              {' · '}
              {locale === 'vi' ? 'Đọc lại luôn = 0x00000000' : 'Readback always = 0x00000000'}
            </div>
          </div>
        )}

        {/* Active Bit Cells */}
        <div className="flex flex-wrap gap-1.5">
          {bitIndices.map((b) => {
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
                className={`min-w-[56px] flex-1 rounded-md border p-1 text-center transition ${cellStyle}`}
                title={
                  field
                    ? `[${b}] ${field.name}: ${tr(field.summary, locale)}`
                    : `[${b}] Reserved`
                }
              >
                <div className="text-[10px] font-mono opacity-75">{b}</div>
                <div className="text-sm font-mono font-bold leading-tight">{bitVal}</div>
                <div className="text-[9.5px] font-mono font-semibold truncate opacity-90">
                  {field ? field.name : '—'}
                </div>
              </div>
            );
          })}
        </div>

        {/* Field legend list */}
        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
          {regDef.fields.map((f) => {
            const width = f.msb - f.lsb + 1;
            const mask = width >= 32 ? 0xffffffff : (1 << width) - 1;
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
                  {width === 1
                    ? fVal
                    : width > 8
                      ? toHex32(fVal)
                      : `0b${toBin(fVal, width)}`}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
