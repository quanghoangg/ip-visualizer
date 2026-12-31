import { useEffect, useMemo, useState } from 'react';
import { Code2, Cpu, FileCode2, ListOrdered } from 'lucide-react';
import { tr, type Locale } from '../../platform/i18n';
import { TimelineControls } from '../../platform/components/TimelineControls';
import { UartCodePanel, type CodeTabId } from './UartCodePanel';
import { UartConfigBar } from './UartConfigBar';
import { UartRegisterPanel } from './UartRegisterPanel';
import { UartRtlDiagram } from './UartRtlDiagram';
import { UartWaveform } from './UartWaveform';
import type { UartHdlModuleId } from './ports';
import { DEFAULT_UART_CONFIG, simulateUart, type UartSimConfig } from './simulator';

interface UartVisualizerProps {
  locale: Locale;
}

type RightTabId = 'registers' | 'code' | 'events';

export function UartVisualizer({ locale }: UartVisualizerProps) {
  const [config, setConfig] = useState<UartSimConfig>(DEFAULT_UART_CONFIG);
  const sim = useMemo(() => simulateUart(config), [config]);

  const [tick, setTick] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(0.5);

  const [rightTab, setRightTab] = useState<RightTabId>('registers');
  const [codeTab, setCodeTab] = useState<CodeTabId>('sv');
  const [activeSvModule, setActiveSvModule] = useState<UartHdlModuleId>('uart_regs');
  const [autoFollowSv, setAutoFollowSv] = useState(true);

  const maxTick = Math.max(0, sim.snapshots.length - 1);
  const safeTick = Math.min(tick, maxTick);
  const snapshot = sim.snapshots[safeTick];

  const handleConfigChange = (next: UartSimConfig) => {
    setIsPlaying(false);
    setConfig(next);
    setTick(0);
  };

  // Playback timer (base 240ms/tick -> 0.5x = ~480ms/tick)
  useEffect(() => {
    if (!isPlaying) return;
    const intervalMs = Math.max(35, Math.round(240 / speed));
    const id = window.setInterval(() => {
      setTick((prev) => {
        if (prev >= maxTick) {
          setIsPlaying(false);
          return maxTick;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [isPlaying, speed, maxTick]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => {
          if (!p && tick >= maxTick) {
            setTick(0);
          }
          return !p;
        });
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        setIsPlaying(false);
        const step = e.shiftKey ? 16 : 1;
        setTick((prev) => Math.min(maxTick, prev + step));
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        setIsPlaying(false);
        const step = e.shiftKey ? 16 : 1;
        setTick((prev) => Math.max(0, prev - step));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [maxTick, tick]);

  const handleTogglePlay = () => {
    if (!isPlaying && safeTick >= maxTick) {
      setTick(0);
    }
    setIsPlaying((p) => !p);
  };

  const handleJumpToHdl = (modId: UartHdlModuleId) => {
    setRightTab('code');
    setCodeTab('sv');
    setAutoFollowSv(false);
    setActiveSvModule(modId);
  };

  return (
    <div className="space-y-3">
      {/* Compact single-row config bar */}
      <UartConfigBar
        config={config}
        effectiveParity={sim.effectiveParity}
        brrInfo={sim.brrInfo}
        locale={locale}
        onChange={handleConfigChange}
      />

      {/* Sticky timeline scrubber */}
      <TimelineControls
        tick={safeTick}
        totalTicks={sim.snapshots.length}
        isPlaying={isPlaying}
        speed={speed}
        phases={sim.phases}
        events={sim.events}
        headline={tr(snapshot.headline, locale)}
        detail={tr(snapshot.detail, locale)}
        bitTimeLabel={`t = ${snapshot.bitTime.toFixed(2)} bit`}
        locale={locale}
        onChangeTick={(next) => {
          setIsPlaying(false);
          setTick(Math.max(0, Math.min(maxTick, next)));
        }}
        onTogglePlay={handleTogglePlay}
        onReset={() => {
          setIsPlaying(false);
          setTick(0);
        }}
        onChangeSpeed={setSpeed}
        onStepBit={(delta) => {
          setIsPlaying(false);
          setTick((prev) => Math.max(0, Math.min(maxTick, prev + delta * 16)));
        }}
      />

      {/* 2-Column Split Workbench:
          Left (~58%): Large RTL Diagram + Logic Waveform
          Right (~42%): Unified Tabbed Card [Registers | Code | Events] */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-start">
        <div className="xl:col-span-7 space-y-3.5">
          <UartRtlDiagram
            snapshot={snapshot}
            dataBits={config.dataBits}
            locale={locale}
            onJumpToHdl={handleJumpToHdl}
          />
          <UartWaveform
            snapshots={sim.snapshots}
            phases={sim.phases}
            tick={safeTick}
            locale={locale}
            onSeek={(next) => {
              setIsPlaying(false);
              setTick(next);
            }}
          />
        </div>

        <aside className="xl:col-span-5 xl:sticky xl:top-[198px] rounded-xl border border-stone-200 bg-white shadow-xs overflow-hidden">
          {/* Unified right-panel tab bar */}
          <div className="flex items-center border-b border-stone-200 bg-stone-50/80 px-2 pt-2 gap-1">
            <button
              type="button"
              onClick={() => setRightTab('registers')}
              className={`inline-flex items-center gap-1.5 rounded-t-lg px-3 py-2 text-xs font-semibold border-t border-x transition -mb-px ${
                rightTab === 'registers'
                  ? 'bg-white border-stone-200 text-orange-700 shadow-[0_-1px_0_#ea580c_inset]'
                  : 'border-transparent text-stone-500 hover:text-stone-900'
              }`}
            >
              <Cpu className="h-3.5 w-3.5" />
              {locale === 'vi' ? 'Thanh ghi & Struct' : 'Registers & Struct'}
            </button>

            <button
              type="button"
              onClick={() => setRightTab('code')}
              className={`inline-flex items-center gap-1.5 rounded-t-lg px-3 py-2 text-xs font-semibold border-t border-x transition -mb-px ${
                rightTab === 'code'
                  ? 'bg-white border-stone-200 text-orange-700 shadow-[0_-1px_0_#ea580c_inset]'
                  : 'border-transparent text-stone-500 hover:text-stone-900'
              }`}
            >
              {codeTab === 'c' ? (
                <Code2 className="h-3.5 w-3.5" />
              ) : (
                <FileCode2 className="h-3.5 w-3.5" />
              )}
              {locale === 'vi' ? 'Code (.sv / C)' : 'Code (.sv / C)'}
            </button>

            <button
              type="button"
              onClick={() => setRightTab('events')}
              className={`inline-flex items-center gap-1.5 rounded-t-lg px-3 py-2 text-xs font-semibold border-t border-x transition -mb-px ${
                rightTab === 'events'
                  ? 'bg-white border-stone-200 text-orange-700 shadow-[0_-1px_0_#ea580c_inset]'
                  : 'border-transparent text-stone-500 hover:text-stone-900'
              }`}
            >
              <ListOrdered className="h-3.5 w-3.5" />
              {locale === 'vi'
                ? `Nhật ký (${sim.events.length})`
                : `Events (${sim.events.length})`}
            </button>
          </div>

          {rightTab === 'registers' && (
            <UartRegisterPanel snapshot={snapshot} locale={locale} embedded />
          )}

          {rightTab === 'code' && (
            <UartCodePanel
              snapshot={snapshot}
              events={sim.events}
              locale={locale}
              activeTab={codeTab === 'events' ? 'sv' : codeTab}
              activeSvModule={activeSvModule}
              autoFollowSv={autoFollowSv}
              embedded
              onChangeTab={setCodeTab}
              onChangeSvModule={setActiveSvModule}
              onToggleAutoFollowSv={() => setAutoFollowSv((v) => !v)}
              onSeek={(next) => {
                setIsPlaying(false);
                setTick(next);
              }}
            />
          )}

          {rightTab === 'events' && (
            <UartCodePanel
              snapshot={snapshot}
              events={sim.events}
              locale={locale}
              activeTab="events"
              activeSvModule={activeSvModule}
              autoFollowSv={autoFollowSv}
              embedded
              eventsOnly
              onChangeTab={setCodeTab}
              onChangeSvModule={setActiveSvModule}
              onToggleAutoFollowSv={() => setAutoFollowSv((v) => !v)}
              onSeek={(next) => {
                setIsPlaying(false);
                setTick(next);
              }}
            />
          )}
        </aside>
      </div>
    </div>
  );
}
