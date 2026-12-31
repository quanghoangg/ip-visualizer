import { AlertTriangle, SlidersHorizontal } from 'lucide-react';
import type { Locale } from '../../platform/i18n';
import { prescalerDiv, spiModeOf, toHexData } from './registers';
import type { SpiBitOrder, SpiDataBits, SpiFault, SpiSimConfig } from './simulator';

interface SpiConfigBarProps {
  config: SpiSimConfig;
  locale: Locale;
  onChange: (next: SpiSimConfig) => void;
}

const MODES: Array<{ mode: 0 | 1 | 2 | 3; cpol: 0 | 1; cpha: 0 | 1 }> = [
  { mode: 0, cpol: 0, cpha: 0 },
  { mode: 1, cpol: 0, cpha: 1 },
  { mode: 2, cpol: 1, cpha: 0 },
  { mode: 3, cpol: 1, cpha: 1 },
];

const BR_OPTIONS = [0, 1, 2, 3, 4, 5, 6, 7];

const FAULT_OPTIONS: Array<{ id: SpiFault; labelVi: string; labelEn: string }> = [
  { id: 'none', labelVi: 'Chuẩn', labelEn: 'Normal' },
  { id: 'ovr', labelVi: 'Tràn (OVR)', labelEn: 'OVR' },
  { id: 'modf', labelVi: 'MODF', labelEn: 'MODF' },
];

export function SpiConfigBar({ config, locale, onChange }: SpiConfigBarProps) {
  const activeMode = spiModeOf(config.cpol, config.cpha);

  const handleHexChange = (field: 'txData' | 'rxData', raw: string) => {
    const cleaned = raw.trim().replace(/^0x/i, '');
    if (!cleaned) return;
    const parsed = parseInt(cleaned, 16);
    if (Number.isNaN(parsed)) return;
    const mask = config.dataBits === 16 ? 0xffff : 0xff;
    onChange({ ...config, [field]: parsed & mask });
  };

  const handleDataBits = (nextBits: SpiDataBits) => {
    if (nextBits === config.dataBits) return;
    if (nextBits === 16) {
      onChange({
        ...config,
        dataBits: 16,
        txData: (config.txData & 0xff) === 0xa5 ? 0xa55a : config.txData & 0xffff,
        rxData: (config.rxData & 0xff) === 0x3c ? 0x3cc3 : config.rxData & 0xffff,
      });
    } else {
      onChange({
        ...config,
        dataBits: 8,
        txData: config.txData & 0xff,
        rxData: config.rxData & 0xff,
      });
    }
  };

  const handleBitOrder = (bitOrder: SpiBitOrder) => {
    onChange({ ...config, bitOrder });
  };

  return (
    <section className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] px-3.5 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5 text-[13px] font-bold text-orange-800 pr-2.5 border-r border-[#D2C8B8]">
          <SlidersHorizontal className="h-4 w-4" />
          <span>{locale === 'vi' ? 'Cấu hình' : 'Config'}</span>
        </div>

        {/* SPI Mode 0..3 */}
        <div className="flex items-center gap-1">
          {MODES.map((m) => (
            <button
              key={m.mode}
              type="button"
              onClick={() => onChange({ ...config, cpol: m.cpol, cpha: m.cpha })}
              className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                activeMode === m.mode
                  ? 'border-orange-500 bg-[#FDEBD6] text-orange-800 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400 hover:text-stone-950'
              }`}
              title={`CPOL=${m.cpol}, CPHA=${m.cpha}`}
            >
              M{m.mode}
            </button>
          ))}
        </div>

        <span className="hidden lg:inline h-4 w-px bg-[#D2C8B8]" />

        {/* Prescaler BR */}
        <select
          value={config.br}
          onChange={(e) => onChange({ ...config, br: Number(e.target.value) })}
          className="rounded-md border border-[#C6BBA8] bg-[#EBE5DC] px-2 py-1 text-xs font-mono font-semibold text-stone-800 focus:border-orange-500 focus:outline-none"
          title="CR1.BR[2:0]"
        >
          {BR_OPTIONS.map((br) => (
            <option key={br} value={br}>
              PCLK/{prescalerDiv(br)}
            </option>
          ))}
        </select>

        {/* Data width 8/16 */}
        <div className="flex items-center gap-1">
          {([8, 16] as SpiDataBits[]).map((bits) => (
            <button
              key={bits}
              type="button"
              onClick={() => handleDataBits(bits)}
              className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                config.dataBits === bits
                  ? 'border-orange-500 bg-[#FDEBD6] text-orange-800 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400'
              }`}
            >
              {bits}b
            </button>
          ))}
        </div>

        {/* Bit order MSB/LSB */}
        <div className="flex items-center gap-1">
          {(['msb', 'lsb'] as SpiBitOrder[]).map((order) => (
            <button
              key={order}
              type="button"
              onClick={() => handleBitOrder(order)}
              className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                config.bitOrder === order
                  ? 'border-blue-500 bg-blue-100/80 text-blue-800 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400'
              }`}
            >
              {order.toUpperCase()}
            </button>
          ))}
        </div>

        <span className="hidden xl:inline h-4 w-px bg-[#D2C8B8]" />

        {/* TX / Slave MISO inputs */}
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold text-stone-600">TX:</span>
          <input
            type="text"
            defaultValue={toHexData(config.txData, config.dataBits)}
            key={`tx-${config.dataBits}-${config.txData}`}
            onBlur={(e) => handleHexChange('txData', e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleHexChange('txData', e.currentTarget.value);
            }}
            className="w-[74px] rounded-md border border-[#C6BBA8] bg-[#EBE5DC] px-2 py-1 text-xs font-mono font-bold text-orange-800 focus:border-orange-500 focus:outline-none"
          />
          <span className="text-xs font-semibold text-stone-600">MISO:</span>
          <input
            type="text"
            defaultValue={toHexData(config.rxData, config.dataBits)}
            key={`rx-${config.dataBits}-${config.rxData}`}
            onBlur={(e) => handleHexChange('rxData', e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleHexChange('rxData', e.currentTarget.value);
            }}
            className="w-[74px] rounded-md border border-[#C6BBA8] bg-[#EBE5DC] px-2 py-1 text-xs font-mono font-bold text-emerald-800 focus:border-emerald-500 focus:outline-none"
          />
        </div>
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
