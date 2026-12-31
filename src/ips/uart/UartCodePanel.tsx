import { useState } from 'react';
import { Code2, Cpu, Eye, FileCode2, ListOrdered, Lock } from 'lucide-react';
import { tr, type Locale } from '../../platform/i18n';
import type { SimEvent } from '../../platform/types';
import { C_DRIVER_CODE, UART_HDL_MODULES } from './hdl';
import type { UartHdlModuleId } from './ports';
import type { UartSnapshot } from './simulator';

export type CodeTabId = 'sv' | 'c' | 'events';

interface UartCodePanelProps {
  snapshot: UartSnapshot;
  events: SimEvent[];
  locale: Locale;
  activeTab: CodeTabId;
  activeSvModule: UartHdlModuleId;
  autoFollowSv: boolean;
  embedded?: boolean;
  eventsOnly?: boolean;
  onChangeTab: (tab: CodeTabId) => void;
  onChangeSvModule: (mod: UartHdlModuleId) => void;
  onToggleAutoFollowSv: () => void;
  onSeek: (tick: number) => void;
}

const SV_ORDER: UartHdlModuleId[] = [
  'uart_top',
  'uart_regs',
  'baud_gen',
  'uart_tx',
  'uart_rx',
];

export function UartCodePanel({
  snapshot,
  events,
  locale,
  activeTab,
  activeSvModule,
  autoFollowSv,
  embedded = false,
  eventsOnly = false,
  onChangeTab,
  onChangeSvModule,
  onToggleAutoFollowSv,
  onSeek,
}: UartCodePanelProps) {
  const [autoFollowC, setAutoFollowC] = useState(true);

  const effectiveTab: CodeTabId = eventsOnly ? 'events' : activeTab;
  const displayedSvId = autoFollowSv ? snapshot.hdlFocus.moduleId : activeSvModule;
  const svModule = UART_HDL_MODULES[displayedSvId];
  const svLines = svModule.code.split('\n');
  const svHighlight =
    snapshot.hdlFocus.moduleId === displayedSvId ? snapshot.hdlFocus.range : null;

  const cLines = C_DRIVER_CODE.split('\n');
  const cHighlight = autoFollowC ? snapshot.cDriverRange : null;

  const wrapperClass = embedded
    ? 'flex flex-col'
    : 'rounded-xl border border-stone-200 bg-white shadow-xs overflow-hidden';

  return (
    <section className={wrapperClass}>
      {/* Sub-header toolbar */}
      {!eventsOnly && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-3 py-2 bg-[#FAF8F5]">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onChangeTab('sv')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium border transition ${
                effectiveTab === 'sv'
                  ? 'border-orange-400 bg-orange-50 text-orange-800 font-semibold'
                  : 'border-transparent text-stone-600 hover:text-stone-900 hover:bg-stone-100'
              }`}
            >
              <FileCode2 className="h-3.5 w-3.5" />
              SystemVerilog (.sv)
            </button>

            <button
              type="button"
              onClick={() => onChangeTab('c')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium border transition ${
                effectiveTab === 'c'
                  ? 'border-blue-400 bg-blue-50 text-blue-800 font-semibold'
                  : 'border-transparent text-stone-600 hover:text-stone-900 hover:bg-stone-100'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              {locale === 'vi' ? 'C Driver' : 'C Driver'}
            </button>

            {!embedded && (
              <button
                type="button"
                onClick={() => onChangeTab('events')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium border transition ${
                  effectiveTab === 'events'
                    ? 'border-emerald-400 bg-emerald-50 text-emerald-800 font-semibold'
                    : 'border-transparent text-stone-600 hover:text-stone-900 hover:bg-stone-100'
                }`}
              >
                <ListOrdered className="h-3.5 w-3.5" />
                {locale === 'vi'
                  ? `Nhật ký (${events.length})`
                  : `Events (${events.length})`}
              </button>
            )}
          </div>

          {effectiveTab === 'sv' && (
            <button
              type="button"
              onClick={onToggleAutoFollowSv}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-mono font-medium transition ${
                autoFollowSv
                  ? 'border-orange-300 bg-orange-50 text-orange-700'
                  : 'border-stone-200 bg-white text-stone-500 hover:text-stone-800'
              }`}
            >
              {autoFollowSv ? <Eye className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
              {autoFollowSv
                ? locale === 'vi'
                  ? 'Tự bám'
                  : 'Auto'
                : locale === 'vi'
                  ? 'Giữ file'
                  : 'Pinned'}
            </button>
          )}

          {effectiveTab === 'c' && (
            <button
              type="button"
              onClick={() => setAutoFollowC((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-mono font-medium transition ${
                autoFollowC
                  ? 'border-blue-300 bg-blue-50 text-blue-700'
                  : 'border-stone-200 bg-white text-stone-500 hover:text-stone-800'
              }`}
            >
              {autoFollowC ? <Eye className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
              {autoFollowC
                ? locale === 'vi'
                  ? 'Tự highlight'
                  : 'Auto'
                : locale === 'vi'
                  ? 'Tĩnh'
                  : 'Static'}
            </button>
          )}
        </div>
      )}

      {/* SV Sub-tabs */}
      {effectiveTab === 'sv' && (
        <div className="flex items-center gap-1 px-3 py-1.5 border-b border-stone-200 bg-white overflow-x-auto">
          {SV_ORDER.map((modId) => {
            const mod = UART_HDL_MODULES[modId];
            const isActive = displayedSvId === modId;
            const isSimHere = snapshot.hdlFocus.moduleId === modId;
            return (
              <button
                key={modId}
                type="button"
                onClick={() => {
                  if (autoFollowSv) onToggleAutoFollowSv();
                  onChangeSvModule(modId);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10.5px] font-mono whitespace-nowrap transition ${
                  isActive
                    ? 'border-orange-400 bg-orange-50 text-orange-800 font-semibold'
                    : 'border-stone-200 bg-stone-50 text-stone-600 hover:text-stone-900'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isSimHere ? 'bg-orange-500 active-pulse' : 'bg-stone-300'
                  }`}
                />
                {mod.fileName}
              </button>
            );
          })}
        </div>
      )}

      {/* Body: warm light datasheet paper surface */}
      <div
        className={`${
          embedded ? 'max-h-[590px]' : 'max-h-[380px]'
        } overflow-auto bg-[#FAF8F5] font-mono text-[11.5px] leading-[1.6]`}
      >
        {effectiveTab === 'sv' && (
          <table className="w-full border-collapse">
            <tbody>
              {svLines.map((line, i) => {
                const lineNum = i + 1;
                const isHl =
                  svHighlight && lineNum >= svHighlight.start && lineNum <= svHighlight.end;
                return (
                  <tr
                    key={lineNum}
                    className={
                      isHl
                        ? 'bg-orange-100/85 border-l-[3px] border-l-orange-600'
                        : 'hover:bg-stone-100/80 border-l-[3px] border-l-transparent'
                    }
                  >
                    <td className="select-none text-right px-2.5 py-0 text-stone-400 w-9 align-top">
                      {lineNum}
                    </td>
                    <td
                      className={`pr-3 whitespace-pre ${
                        isHl ? 'text-stone-950 font-semibold' : 'text-stone-800'
                      }`}
                    >
                      {line || ' '}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {effectiveTab === 'c' && (
          <table className="w-full border-collapse">
            <tbody>
              {cLines.map((line, i) => {
                const lineNum = i + 1;
                const isHl =
                  cHighlight && lineNum >= cHighlight.start && lineNum <= cHighlight.end;
                return (
                  <tr
                    key={lineNum}
                    className={
                      isHl
                        ? 'bg-blue-100/80 border-l-[3px] border-l-blue-600'
                        : 'hover:bg-stone-100/80 border-l-[3px] border-l-transparent'
                    }
                  >
                    <td className="select-none text-right px-2.5 py-0 text-stone-400 w-9 align-top">
                      {lineNum}
                    </td>
                    <td
                      className={`pr-3 whitespace-pre ${
                        isHl ? 'text-stone-950 font-semibold' : 'text-stone-800'
                      }`}
                    >
                      {line || ' '}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {effectiveTab === 'events' && (
          <div className="divide-y divide-stone-200 font-sans bg-white">
            {events.map((ev) => {
              const isCurrent = Math.abs(snapshot.tick - ev.tick) <= 2;
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => onSeek(ev.tick)}
                  className={`w-full text-left px-3.5 py-2.5 flex items-start justify-between gap-2.5 transition ${
                    isCurrent ? 'bg-orange-50 border-l-[3px] border-l-orange-600' : 'hover:bg-stone-50 border-l-[3px] border-l-transparent'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="font-mono text-[10.5px] font-semibold rounded border border-orange-200 bg-orange-50 px-1.5 py-0.5 text-orange-700 shrink-0">
                      T={ev.tick}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-stone-900">
                          {tr(ev.shortLabel, locale)}
                        </span>
                        {ev.register && (
                          <span className="font-mono text-[10px] rounded bg-stone-100 border border-stone-200 px-1.5 py-0.5 text-stone-700 flex items-center gap-1">
                            <Cpu className="h-2.5 w-2.5" />
                            {ev.register}
                          </span>
                        )}
                        {ev.delta && (
                          <span className="font-mono text-[10px] font-semibold text-emerald-700">
                            {ev.delta}
                          </span>
                        )}
                      </div>
                      <p className="text-[11.5px] text-stone-600 mt-0.5 leading-snug">
                        {tr(ev.description, locale)}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
