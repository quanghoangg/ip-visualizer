import { AlertTriangle, Cpu, Lock, SlidersHorizontal, Zap } from 'lucide-react';
import type { Locale } from '../../platform/i18n';
import { toHex32 } from './registers';
import type {
  FlashOperation,
  FlashProgramWord,
  FlashScenario,
  FlashSector,
  FlashSimConfig,
  FlashWaitStates,
} from './simulator';

interface FlashConfigBarProps {
  config: FlashSimConfig;
  effectiveSector: FlashSector;
  locale: Locale;
  onChange: (next: FlashSimConfig) => void;
}

const OP_OPTIONS: Array<{ id: FlashOperation; labelVi: string; labelEn: string }> = [
  { id: 'read', labelVi: 'Đọc', labelEn: 'Read' },
  { id: 'erase', labelVi: 'Xóa', labelEn: 'Erase' },
  { id: 'program', labelVi: 'Ghi', labelEn: 'Program' },
  { id: 'erase_program', labelVi: 'Xóa+Ghi', labelEn: 'Erase+Prog' },
];

const WS_OPTIONS: FlashWaitStates[] = [0, 1, 2, 3];
const SECTOR_OPTIONS: FlashSector[] = [0, 1, 2, 3];

const WORD_OPTIONS: Array<{ value: FlashProgramWord; label: string }> = [
  { value: 0xcafebabe, label: '0xCAFEBABE' },
  { value: 0xa5a55a5a, label: '0xA5A55A5A' },
  { value: 0x12345678, label: '0x12345678' },
];

const SCENARIO_OPTIONS: Array<{ id: FlashScenario; labelVi: string; labelEn: string }> = [
  { id: 'normal', labelVi: 'Chuẩn', labelEn: 'Normal' },
  { id: 'bad_key', labelVi: 'Sai KEY2', labelEn: 'Bad KEY2' },
  { id: 'wrperr', labelVi: 'WRPERR', labelEn: 'WRPERR' },
  { id: 'bit_error', labelVi: 'Lỗi 0→1', labelEn: 'PGPERR' },
];

export function FlashConfigBar({
  config,
  effectiveSector,
  locale,
  onChange,
}: FlashConfigBarProps) {
  return (
    <section className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] px-3.5 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5 text-[13px] font-bold text-orange-800 pr-2.5 border-r border-[#D2C8B8]">
          <SlidersHorizontal className="h-4 w-4" />
          <span>{locale === 'vi' ? 'Cấu hình' : 'Config'}</span>
        </div>

        {/* Operation */}
        <div className="flex items-center gap-1">
          {OP_OPTIONS.map((op) => {
            const active = config.operation === op.id;
            return (
              <button
                key={op.id}
                type="button"
                onClick={() => onChange({ ...config, operation: op.id })}
                className={`rounded px-2 py-0.5 text-xs font-semibold border transition ${
                  active
                    ? 'border-orange-500 bg-[#FDEBD6] text-orange-800 font-bold'
                    : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400 hover:text-stone-950'
                }`}
              >
                {locale === 'vi' ? op.labelVi : op.labelEn}
              </button>
            );
          })}
        </div>

        <span className="hidden lg:inline h-4 w-px bg-[#D2C8B8]" />

        {/* Wait States */}
        <div className="flex items-center gap-1">
          <span className="text-xs font-semibold text-stone-600 flex items-center gap-1 mr-0.5">
            <Zap className="h-3.5 w-3.5 text-blue-700" />
            WS:
          </span>
          {WS_OPTIONS.map((ws) => (
            <button
              key={ws}
              type="button"
              onClick={() => onChange({ ...config, waitStates: ws })}
              className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                config.waitStates === ws
                  ? 'border-blue-500 bg-blue-100/80 text-blue-900 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400 hover:text-stone-950'
              }`}
            >
              {ws}
            </button>
          ))}
        </div>

        <span className="hidden lg:inline h-4 w-px bg-[#D2C8B8]" />

        {/* Sector */}
        <div className="flex items-center gap-1">
          <span className="text-xs font-semibold text-stone-600 flex items-center gap-1 mr-0.5">
            <Cpu className="h-3.5 w-3.5 text-stone-600" />
            {locale === 'vi' ? 'Sector:' : 'Sec:'}
          </span>
          {SECTOR_OPTIONS.map((sec) => {
            const active = effectiveSector === sec;
            const isProt = sec === 0;
            return (
              <button
                key={sec}
                type="button"
                onClick={() => onChange({ ...config, sector: sec })}
                className={`inline-flex items-center gap-0.5 rounded px-2 py-0.5 text-xs font-mono border transition ${
                  active
                    ? isProt
                      ? 'border-rose-500 bg-rose-100 text-rose-800 font-bold'
                      : 'border-orange-500 bg-[#FDEBD6] text-orange-800 font-bold'
                    : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400 hover:text-stone-950'
                }`}
                title={
                  isProt
                    ? locale === 'vi'
                      ? 'Sector 0 (Bootloader) — bảo vệ ghi mặc định (nWRP[0]=0)'
                      : 'Sector 0 (Bootloader) — write-protected by default (nWRP[0]=0)'
                    : `Sector ${sec}`
                }
              >
                {isProt && <Lock className="h-3 w-3" />}S{sec}
              </button>
            );
          })}
        </div>

        <span className="hidden lg:inline h-4 w-px bg-[#D2C8B8]" />

        {/* Program Word */}
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold text-stone-600">Word:</span>
          <select
            value={config.programWord}
            onChange={(e) =>
              onChange({ ...config, programWord: Number(e.target.value) as FlashProgramWord })
            }
            aria-label={locale === 'vi' ? 'Dữ liệu word lập trình' : 'Program word'}
            className="rounded-md border border-[#C6BBA8] bg-[#EBE5DC] px-2 py-1 text-xs font-mono font-semibold text-orange-800 focus:border-orange-500 focus:outline-none"
          >
            {WORD_OPTIONS.map((w) => (
              <option key={w.value} value={w.value}>
                {w.label}
              </option>
            ))}
          </select>
          <span className="hidden 2xl:inline rounded-md border border-[#D2C8B8] bg-[#EBE5DC] px-2 py-0.5 text-[11px] font-mono text-stone-600">
            {toHex32(0x08000000 + effectiveSector * 0x4000)}
          </span>
        </div>
      </div>

      {/* Right: Fault / Scenario Injection */}
      <div className="flex flex-wrap items-center gap-1.5">
        <AlertTriangle
          className={`h-4 w-4 ${config.scenario !== 'normal' ? 'text-rose-700' : 'text-stone-500'}`}
        />
        {SCENARIO_OPTIONS.map((sc) => {
          const active = config.scenario === sc.id;
          return (
            <button
              key={sc.id}
              type="button"
              onClick={() => onChange({ ...config, scenario: sc.id })}
              className={`rounded px-2 py-0.5 text-xs font-semibold border transition ${
                active
                  ? sc.id === 'normal'
                    ? 'border-emerald-600 bg-emerald-100 text-emerald-800'
                    : 'border-rose-500 bg-rose-100 text-rose-800'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:text-stone-950'
              }`}
            >
              {locale === 'vi' ? sc.labelVi : sc.labelEn}
            </button>
          );
        })}
      </div>
    </section>
  );
}
