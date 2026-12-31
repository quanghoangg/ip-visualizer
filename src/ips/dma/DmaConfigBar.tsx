import { AlertTriangle, Repeat, SlidersHorizontal, Zap } from 'lucide-react';
import type { Locale } from '../../platform/i18n';
import type { DmaBeats, DmaDirection, DmaFault, DmaSimConfig, DmaWidthBits } from './simulator';

interface DmaConfigBarProps {
  config: DmaSimConfig;
  stepBytes: number;
  totalBytes: number;
  locale: Locale;
  onChange: (next: DmaSimConfig) => void;
}

const DIR_OPTIONS: Array<{ id: DmaDirection; label: string; hintVi: string; hintEn: string }> = [
  { id: 'm2p', label: 'M2P', hintVi: 'SRAM → Ngoại vi', hintEn: 'SRAM → Periph' },
  { id: 'p2m', label: 'P2M', hintVi: 'Ngoại vi → SRAM', hintEn: 'Periph → SRAM' },
  { id: 'm2m', label: 'M2M', hintVi: 'SRAM → SRAM (tự chạy)', hintEn: 'SRAM → SRAM (auto)' },
];

const BEAT_OPTIONS: DmaBeats[] = [4, 8];
const WIDTH_OPTIONS: DmaWidthBits[] = [8, 16, 32];

const FAULT_OPTIONS: Array<{ id: DmaFault; labelVi: string; labelEn: string }> = [
  { id: 'none', labelVi: 'Chuẩn', labelEn: 'Normal' },
  { id: 'te', labelVi: 'Lỗi Bus (TEIF1)', labelEn: 'Bus Err (TE)' },
];

export function DmaConfigBar({
  config,
  stepBytes,
  totalBytes,
  locale,
  onChange,
}: DmaConfigBarProps) {
  return (
    <section className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] px-3.5 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5 text-[13px] font-bold text-orange-800 pr-2.5 border-r border-[#D2C8B8]">
          <SlidersHorizontal className="h-4 w-4" />
          <span>{locale === 'vi' ? 'Cấu hình' : 'Config'}</span>
        </div>

        {/* Direction */}
        <div className="flex items-center gap-1">
          {DIR_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange({ ...config, direction: opt.id })}
              className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                config.direction === opt.id
                  ? 'border-orange-500 bg-[#FDEBD6] text-orange-800 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400 hover:text-stone-950'
              }`}
              title={locale === 'vi' ? opt.hintVi : opt.hintEn}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <span className="hidden lg:inline h-4 w-px bg-[#D2C8B8]" />

        {/* Beat count */}
        <div className="flex items-center gap-1">
          <span className="text-xs font-semibold text-stone-600">
            {locale === 'vi' ? 'Beat:' : 'Beats:'}
          </span>
          {BEAT_OPTIONS.map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => onChange({ ...config, beats: b })}
              className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                config.beats === b
                  ? 'border-orange-500 bg-[#FDEBD6] text-orange-800 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400 hover:text-stone-950'
              }`}
            >
              {b}
            </button>
          ))}
        </div>

        {/* Width */}
        <div className="flex items-center gap-1">
          {WIDTH_OPTIONS.map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => onChange({ ...config, widthBits: w })}
              className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                config.widthBits === w
                  ? 'border-orange-500 bg-[#FDEBD6] text-orange-800 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400 hover:text-stone-950'
              }`}
            >
              {w}b
            </button>
          ))}
        </div>

        <span className="hidden lg:inline h-4 w-px bg-[#D2C8B8]" />

        {/* MINC / PINC / CIRC toggles */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChange({ ...config, minc: !config.minc })}
            className={`rounded px-2 py-0.5 text-xs font-mono font-semibold border transition ${
              config.minc
                ? 'border-emerald-600 bg-emerald-100 text-emerald-800'
                : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-500 hover:text-stone-800'
            }`}
            title="CCR1.MINC"
          >
            MINC={config.minc ? 1 : 0}
          </button>
          <button
            type="button"
            onClick={() => onChange({ ...config, pinc: !config.pinc })}
            className={`rounded px-2 py-0.5 text-xs font-mono font-semibold border transition ${
              config.pinc
                ? 'border-emerald-600 bg-emerald-100 text-emerald-800'
                : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-500 hover:text-stone-800'
            }`}
            title="CCR1.PINC"
          >
            PINC={config.pinc ? 1 : 0}
          </button>
          <button
            type="button"
            onClick={() => onChange({ ...config, circular: !config.circular })}
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-mono font-semibold border transition ${
              config.circular
                ? 'border-cyan-600 bg-cyan-100 text-cyan-900'
                : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-500 hover:text-stone-800'
            }`}
            title="CCR1.CIRC"
          >
            <Repeat className="h-3.5 w-3.5" />
            CIRC
          </button>
        </div>

        {/* Computed byte size & stride badge */}
        <span className="inline-flex items-center gap-1 rounded-md border border-blue-300 bg-blue-100/75 px-2 py-0.5 text-xs font-mono font-semibold text-blue-800">
          <Zap className="h-3.5 w-3.5" />
          {totalBytes} B (+{stepBytes} B)
        </span>
      </div>

      {/* Right: Fault injection */}
      <div className="flex flex-wrap items-center gap-1.5">
        <AlertTriangle
          className={`h-4 w-4 ${config.fault !== 'none' ? 'text-rose-700' : 'text-stone-500'}`}
        />
        {FAULT_OPTIONS.map((f) => {
          const active = config.fault === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => onChange({ ...config, fault: f.id })}
              className={`rounded px-2 py-0.5 text-xs font-semibold border transition ${
                active
                  ? f.id === 'none'
                    ? 'border-emerald-600 bg-emerald-100 text-emerald-800'
                    : 'border-rose-500 bg-rose-100 text-rose-800'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:text-stone-950'
              }`}
            >
              {locale === 'vi' ? f.labelVi : f.labelEn}
            </button>
          );
        })}
      </div>
    </section>
  );
}
