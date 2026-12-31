import { Activity, Clock, Gauge, SlidersHorizontal } from 'lucide-react';
import type { Locale } from '../../platform/i18n';
import type {
  TimerCountMode,
  TimerFunc,
  TimerPrescaler,
  TimerScenario,
  TimerSimConfig,
} from './simulator';

interface TimerConfigBarProps {
  config: TimerSimConfig;
  divFactor: number;
  periodCounts: number;
  periodPscTicks: number;
  dutyPct: number;
  locale: Locale;
  onChange: (next: TimerSimConfig) => void;
}

const FUNC_OPTIONS: Array<{ id: TimerFunc; labelVi: string; labelEn: string }> = [
  { id: 'pwm1', labelVi: 'PWM1', labelEn: 'PWM1' },
  { id: 'pwm2', labelVi: 'PWM2', labelEn: 'PWM2' },
  { id: 'input_capture', labelVi: 'Input Cap', labelEn: 'Input Cap' },
];

const MODE_OPTIONS: Array<{ id: TimerCountMode; labelVi: string; labelEn: string }> = [
  { id: 'up', labelVi: 'Up', labelEn: 'Up' },
  { id: 'down', labelVi: 'Down', labelEn: 'Down' },
  { id: 'center', labelVi: 'Center', labelEn: 'Center' },
];

const PSC_OPTIONS: TimerPrescaler[] = [0, 1, 2, 3];

export function TimerConfigBar({
  config,
  divFactor,
  periodCounts,
  periodPscTicks,
  dutyPct,
  locale,
  onChange,
}: TimerConfigBarProps) {
  const isIc = config.func === 'input_capture';
  const maxCcr = Math.max(1, config.arr - 1);

  return (
    <section className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] px-3.5 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5 text-[13px] font-bold text-orange-800 pr-2.5 border-r border-[#D2C8B8]">
          <SlidersHorizontal className="h-4 w-4" />
          <span>{locale === 'vi' ? 'Cấu hình' : 'Config'}</span>
        </div>

        {/* Function: PWM1 / PWM2 / Input Capture */}
        <div className="flex items-center gap-1">
          {FUNC_OPTIONS.map((opt) => {
            const active = config.func === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onChange({
                    ...config,
                    func: opt.id,
                    scenario: opt.id === 'input_capture' ? config.scenario : 'normal',
                  })
                }
                className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                  active
                    ? opt.id === 'input_capture'
                      ? 'border-emerald-600 bg-emerald-100 text-emerald-900 font-bold'
                      : 'border-orange-500 bg-[#FDEBD6] text-orange-800 font-bold'
                    : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400 hover:text-stone-950'
                }`}
              >
                {locale === 'vi' ? opt.labelVi : opt.labelEn}
              </button>
            );
          })}
        </div>

        <span className="hidden lg:inline h-4 w-px bg-[#D2C8B8]" />

        {/* Count Mode: Up / Down / Center */}
        <div className="flex items-center gap-1">
          <span className="text-xs font-semibold text-stone-600 mr-0.5">
            {locale === 'vi' ? 'Đếm:' : 'Mode:'}
          </span>
          {MODE_OPTIONS.map((opt) => {
            const active = config.countMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange({ ...config, countMode: opt.id })}
                className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                  active
                    ? 'border-orange-500 bg-[#FDEBD6] text-orange-800 font-bold'
                    : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400 hover:text-stone-950'
                }`}
              >
                {locale === 'vi' ? opt.labelVi : opt.labelEn}
              </button>
            );
          })}
        </div>

        <span className="hidden lg:inline h-4 w-px bg-[#D2C8B8]" />

        {/* PSC */}
        <div className="flex items-center gap-1">
          <span className="text-xs font-mono font-semibold text-stone-600">PSC:</span>
          {PSC_OPTIONS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onChange({ ...config, psc: p })}
              className={`rounded px-1.5 py-0.5 text-xs font-mono border transition ${
                config.psc === p
                  ? 'border-violet-500 bg-violet-100 text-violet-900 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400'
              }`}
              title={`÷${p + 1}`}
            >
              {p}
            </button>
          ))}
        </div>

        {/* ARR */}
        <label className="flex items-center gap-1.5 text-xs font-mono text-stone-700">
          <span className="font-semibold text-stone-600">ARR:</span>
          <input
            type="number"
            min={4}
            max={12}
            value={config.arr}
            onChange={(e) => {
              const nextArr = Math.max(4, Math.min(12, Number(e.target.value) || 7));
              onChange({
                ...config,
                arr: nextArr,
                ccr1: Math.max(1, Math.min(nextArr - 1, config.ccr1)),
              });
            }}
            className="w-12 rounded-md border border-[#C6BBA8] bg-[#EBE5DC] px-1.5 py-0.5 text-xs font-mono font-bold text-stone-900 focus:border-orange-500 focus:outline-none"
          />
        </label>

        {/* CCR1 (PWM threshold) */}
        {!isIc && (
          <label className="flex items-center gap-1.5 text-xs font-mono text-stone-700">
            <span className="font-semibold text-stone-600">CCR1:</span>
            <input
              type="number"
              min={1}
              max={maxCcr}
              value={config.ccr1}
              onChange={(e) => {
                const nextCcr = Math.max(1, Math.min(maxCcr, Number(e.target.value) || 1));
                onChange({ ...config, ccr1: nextCcr });
              }}
              className="w-12 rounded-md border border-[#C6BBA8] bg-[#EBE5DC] px-1.5 py-0.5 text-xs font-mono font-bold text-orange-800 focus:border-orange-500 focus:outline-none"
            />
          </label>
        )}

        {/* Input Capture Scenario */}
        {isIc && (
          <div className="flex items-center gap-1">
            {(['normal', 'overcapture'] as TimerScenario[]).map((sc) => {
              const active = config.scenario === sc;
              return (
                <button
                  key={sc}
                  type="button"
                  onClick={() => onChange({ ...config, scenario: sc })}
                  className={`rounded px-2 py-0.5 text-xs font-semibold border transition ${
                    active
                      ? sc === 'overcapture'
                        ? 'border-rose-500 bg-rose-100 text-rose-800'
                        : 'border-emerald-600 bg-emerald-100 text-emerald-800'
                      : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:text-stone-950'
                  }`}
                >
                  {sc === 'normal'
                    ? locale === 'vi'
                      ? 'Chuẩn'
                      : 'Normal'
                    : 'CC1OF'}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right: live calculated formulas */}
      <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
        <span
          className="inline-flex items-center gap-1 rounded-md border border-blue-300 bg-blue-100/75 px-2 py-0.5 font-semibold text-blue-800"
          title={
            config.countMode === 'center'
              ? '(PSC+1) × (2×ARR)'
              : '(PSC+1) × (ARR+1)'
          }
        >
          <Clock className="h-3.5 w-3.5" />
          T={divFactor}×{periodCounts}={periodPscTicks}
        </span>

        {!isIc ? (
          <span
            className="inline-flex items-center gap-1 rounded-md border border-orange-400 bg-[#FDEBD6] px-2 py-0.5 font-bold text-orange-800"
            title={
              locale === 'vi'
                ? 'STM32 RM0008: PWM1 HIGH khi CNT < CCR1; PWM2 ngược lại'
                : 'STM32 RM0008: PWM1 HIGH when CNT < CCR1; PWM2 inverted'
            }
          >
            <Gauge className="h-3.5 w-3.5" />
            Duty {dutyPct.toFixed(1)}%
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400 bg-emerald-100/75 px-2 py-0.5 font-bold text-emerald-800">
            <Activity className="h-3.5 w-3.5" />
            TI1 ↑ Latch
          </span>
        )}
      </div>
    </section>
  );
}
