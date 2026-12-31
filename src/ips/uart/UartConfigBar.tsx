import { AlertTriangle, Bell, SlidersHorizontal, Zap } from 'lucide-react';
import type { Locale } from '../../platform/i18n';
import { formatAscii, toHex16, toHex8, type BrrResult } from './registers';
import type { UartBaud, UartFault, UartParity, UartSimConfig } from './simulator';

interface UartConfigBarProps {
  config: UartSimConfig;
  effectiveParity: UartParity;
  brrInfo: BrrResult;
  locale: Locale;
  onChange: (next: UartSimConfig) => void;
}

const BYTE_PRESETS = [
  { label: "'A'", value: 0x41 },
  { label: "'U'", value: 0x55 },
  { label: '0xA5', value: 0xa5 },
  { label: '0x3C', value: 0x3c },
];

const FRAME_PRESETS: Array<{ label: string; dataBits: 7 | 8; parity: UartParity; stopBits: 1 | 2 }> = [
  { label: '8N1', dataBits: 8, parity: 'none', stopBits: 1 },
  { label: '8E1', dataBits: 8, parity: 'even', stopBits: 1 },
  { label: '8O1', dataBits: 8, parity: 'odd', stopBits: 1 },
  { label: '7E2', dataBits: 7, parity: 'even', stopBits: 2 },
];

const BAUD_OPTIONS: UartBaud[] = [9600, 19200, 38400, 57600, 115200];

const FAULT_OPTIONS: Array<{ id: UartFault; labelVi: string; labelEn: string }> = [
  { id: 'none', labelVi: 'Chuẩn', labelEn: 'Normal' },
  { id: 'parity_noise', labelVi: 'Nhiễu (PE)', labelEn: 'Noise (PE)' },
  { id: 'baud_mismatch', labelVi: 'Lệch (FE)', labelEn: 'Drift (FE)' },
  { id: 'overrun', labelVi: 'Tràn (ORE)', labelEn: 'ORE' },
];

export function UartConfigBar({
  config,
  effectiveParity,
  brrInfo,
  locale,
  onChange,
}: UartConfigBarProps) {
  const handleHexInput = (raw: string) => {
    const cleaned = raw.trim().replace(/^0x/i, '');
    if (cleaned.length === 0) return;
    if (cleaned.length === 1 && !/[0-9a-fA-F]/.test(cleaned)) {
      onChange({ ...config, txByte: cleaned.charCodeAt(0) & 0xff });
      return;
    }
    const parsed = parseInt(cleaned, 16);
    if (!Number.isNaN(parsed)) {
      onChange({ ...config, txByte: parsed & 0xff });
    }
  };

  return (
    <section className="rounded-xl border border-stone-200 bg-white px-3 py-2 shadow-xs flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-orange-700 pr-2 border-r border-stone-200">
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>{locale === 'vi' ? 'Cấu hình' : 'Config'}</span>
        </div>

        {/* TX Byte */}
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[11px] font-medium text-stone-500">TX:</span>
          <input
            type="text"
            defaultValue={toHex8(config.txByte)}
            key={config.txByte}
            onBlur={(e) => handleHexInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleHexInput(e.currentTarget.value);
            }}
            className="w-14 rounded-md border border-stone-300 bg-[#FAF8F5] px-1.5 py-0.5 text-xs font-mono font-semibold text-orange-700 focus:border-orange-500 focus:outline-none"
            title={locale === 'vi' ? 'Nhập mã hex (vd: 0x41) rồi nhấn Enter' : 'Enter hex byte (e.g., 0x41) and press Enter'}
          />
          <span className="text-[10px] font-mono text-stone-500 hidden sm:inline mr-0.5">
            {formatAscii(config.txByte)}
          </span>
          {BYTE_PRESETS.map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => onChange({ ...config, txByte: p.value })}
              className={`rounded px-1.5 py-0.5 text-[10px] font-mono border transition ${
                config.txByte === p.value
                  ? 'border-orange-500 bg-orange-50 text-orange-700 font-semibold'
                  : 'border-stone-200 bg-stone-50 text-stone-600 hover:border-stone-300 hover:text-stone-900'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <span className="hidden lg:inline h-4 w-px bg-stone-200" />

        {/* Frame format */}
        <div className="flex items-center gap-1">
          {FRAME_PRESETS.map((fp) => {
            const active =
              config.dataBits === fp.dataBits &&
              config.parity === fp.parity &&
              config.stopBits === fp.stopBits;
            return (
              <button
                key={fp.label}
                type="button"
                onClick={() =>
                  onChange({
                    ...config,
                    dataBits: fp.dataBits,
                    parity: fp.parity,
                    stopBits: fp.stopBits,
                  })
                }
                className={`rounded px-1.5 py-0.5 text-[10.5px] font-mono border transition ${
                  active
                    ? 'border-orange-500 bg-orange-50 text-orange-700 font-semibold'
                    : 'border-stone-200 bg-stone-50 text-stone-600 hover:border-stone-300 hover:text-stone-900'
                }`}
              >
                {fp.label}
              </button>
            );
          })}
        </div>

        <span className="hidden lg:inline h-4 w-px bg-stone-200" />

        {/* Baudrate + BRR readout */}
        <div className="flex items-center gap-1.5">
          <select
            value={config.baudRate}
            onChange={(e) => onChange({ ...config, baudRate: Number(e.target.value) as UartBaud })}
            className="rounded-md border border-stone-300 bg-[#FAF8F5] px-1.5 py-0.5 text-xs font-mono text-stone-800 focus:border-orange-500 focus:outline-none"
          >
            {BAUD_OPTIONS.map((b) => (
              <option key={b} value={b}>
                {b} bps
              </option>
            ))}
          </select>
          <span className="hidden 2xl:inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-blue-700">
            <Zap className="h-3 w-3" />
            BRR={toHex16(brrInfo.brr)}
          </span>
        </div>
      </div>

      {/* Right: Fault injection & IRQ toggle */}
      <div className="flex flex-wrap items-center gap-1.5">
        <AlertTriangle
          className={`h-3.5 w-3.5 ${config.fault !== 'none' ? 'text-rose-600' : 'text-stone-400'}`}
        />
        {FAULT_OPTIONS.map((f) => {
          const active = config.fault === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => onChange({ ...config, fault: f.id })}
              className={`rounded px-1.5 py-0.5 text-[10.5px] font-medium border transition ${
                active
                  ? f.id === 'none'
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-700 font-semibold'
                    : 'border-rose-500 bg-rose-50 text-rose-700 font-semibold'
                  : 'border-stone-200 bg-stone-50 text-stone-600 hover:text-stone-900'
              }`}
            >
              {locale === 'vi' ? f.labelVi : f.labelEn}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => onChange({ ...config, rxneInterruptEnable: !config.rxneInterruptEnable })}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-mono font-medium transition ${
            config.rxneInterruptEnable
              ? 'border-amber-400 bg-amber-50 text-amber-800'
              : 'border-stone-200 bg-stone-50 text-stone-400 hover:text-stone-700'
          }`}
          title="CR1.RXNEIE"
        >
          <Bell className="h-3 w-3" />
          IE={config.rxneInterruptEnable ? '1' : '0'}
        </button>

        {config.fault === 'parity_noise' && config.parity === 'none' && effectiveParity === 'even' && (
          <span className="text-[10px] font-mono font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded px-1.5 py-0.5">
            {locale === 'vi' ? 'Auto Even' : 'Auto Even'}
          </span>
        )}
      </div>
    </section>
  );
}
