import { Lock, ShieldAlert, SlidersHorizontal, Zap } from 'lucide-react';
import type { Locale } from '../../platform/i18n';
import type {
  GpioMode,
  GpioPull,
  GpioScenario,
  GpioSimConfig,
  GpioWriteStyle,
} from './simulator';

interface GpioConfigBarProps {
  config: GpioSimConfig;
  locale: Locale;
  onChange: (next: GpioSimConfig) => void;
}

const PIN_OPTIONS = [0, 1, 2, 3, 4, 5, 6, 7];

const MODE_OPTIONS: Array<{ id: GpioMode; labelVi: string; labelEn: string }> = [
  { id: 'pp', labelVi: 'Push-Pull', labelEn: 'Push-Pull' },
  { id: 'od', labelVi: 'Open-Drain', labelEn: 'Open-Drain' },
  { id: 'input', labelVi: 'Input', labelEn: 'Input' },
];

const PULL_OPTIONS: Array<{ id: GpioPull; label: string }> = [
  { id: 'none', label: 'No Pull' },
  { id: 'up', label: 'Pull-Up' },
  { id: 'down', label: 'Pull-Down' },
];

const WRITE_OPTIONS: Array<{ id: GpioWriteStyle; label: string }> = [
  { id: 'bsrr', label: 'BSRR (Atomic)' },
  { id: 'rmw', label: 'ODR (RMW)' },
];

const SCENARIO_OPTIONS: Array<{ id: GpioScenario; labelVi: string; labelEn: string }> = [
  { id: 'normal', labelVi: 'Chuẩn', labelEn: 'Normal' },
  { id: 'isr_race', labelVi: 'ISR Race', labelEn: 'ISR Race' },
  { id: 'lock', labelVi: 'LCKR Lock', labelEn: 'LCKR Lock' },
];

export function GpioConfigBar({ config, locale, onChange }: GpioConfigBarProps) {
  return (
    <section className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] px-3.5 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5 text-[13px] font-bold text-orange-800 pr-2.5 border-r border-[#D2C8B8]">
          <SlidersHorizontal className="h-4 w-4" />
          <span>{locale === 'vi' ? 'Cấu hình' : 'Config'}</span>
        </div>

        {/* Pin selector */}
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold text-stone-600">Pin:</span>
          <select
            value={config.pin}
            onChange={(e) => onChange({ ...config, pin: Number(e.target.value) })}
            className="rounded-md border border-[#C6BBA8] bg-[#EBE5DC] px-2 py-1 text-xs font-mono font-bold text-orange-800 focus:border-orange-500 focus:outline-none"
          >
            {PIN_OPTIONS.map((p) => (
              <option key={p} value={p}>
                PA{p}
              </option>
            ))}
          </select>
        </div>

        <span className="hidden lg:inline h-4 w-px bg-[#D2C8B8]" />

        {/* Mode selector */}
        <div className="flex items-center gap-1">
          {MODE_OPTIONS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onChange({ ...config, mode: m.id })}
              className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                config.mode === m.id
                  ? 'border-orange-500 bg-[#FDEBD6] text-orange-800 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400 hover:text-stone-950'
              }`}
            >
              {locale === 'vi' ? m.labelVi : m.labelEn}
            </button>
          ))}
        </div>

        <span className="hidden lg:inline h-4 w-px bg-[#D2C8B8]" />

        {/* Pull resistor selector */}
        <div className="flex items-center gap-1">
          {PULL_OPTIONS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onChange({ ...config, pull: p.id })}
              className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                config.pull === p.id
                  ? 'border-blue-500 bg-blue-100/80 text-blue-900 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400 hover:text-stone-950'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Right: Write Style & Scenario */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Zap
          className={`h-4 w-4 ${config.writeStyle === 'bsrr' ? 'text-emerald-700' : 'text-amber-700'}`}
        />
        {WRITE_OPTIONS.map((w) => (
          <button
            key={w.id}
            type="button"
            onClick={() => onChange({ ...config, writeStyle: w.id })}
            className={`rounded px-2 py-0.5 text-xs font-mono font-semibold border transition ${
              config.writeStyle === w.id
                ? w.id === 'bsrr'
                  ? 'border-emerald-600 bg-emerald-100 text-emerald-800'
                  : 'border-amber-500 bg-amber-100 text-amber-900'
                : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:text-stone-950'
            }`}
          >
            {w.label}
          </button>
        ))}

        <span className="hidden sm:inline h-4 w-px bg-[#D2C8B8] mx-0.5" />

        {config.scenario === 'isr_race' && <ShieldAlert className="h-4 w-4 text-rose-700" />}
        {config.scenario === 'lock' && <Lock className="h-4 w-4 text-violet-700" />}
        {SCENARIO_OPTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onChange({ ...config, scenario: s.id })}
            className={`rounded px-2 py-0.5 text-xs font-semibold border transition ${
              config.scenario === s.id
                ? s.id === 'normal'
                  ? 'border-orange-500 bg-[#FDEBD6] text-orange-800'
                  : s.id === 'isr_race'
                    ? 'border-rose-500 bg-rose-100 text-rose-800'
                    : 'border-violet-500 bg-violet-100 text-violet-900'
                : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:text-stone-950'
            }`}
          >
            {locale === 'vi' ? s.labelVi : s.labelEn}
          </button>
        ))}
      </div>
    </section>
  );
}
