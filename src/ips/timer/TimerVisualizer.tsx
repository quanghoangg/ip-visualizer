import { useEffect, useMemo, useRef, useState } from 'react';
import { Code2, Cpu, FileCode2, ListOrdered } from 'lucide-react';
import { tr, type Locale } from '../../platform/i18n';
import type { LayoutMode } from '../../platform/types';
import { TimelineControls } from '../../platform/components/TimelineControls';
import { TimerCodePanel, type CodeTabId } from './TimerCodePanel';
import { TimerConfigBar } from './TimerConfigBar';
import { TimerRegisterPanel } from './TimerRegisterPanel';
import { TimerRtlDiagram } from './TimerRtlDiagram';
import { TimerWaveform } from './TimerWaveform';
import type { TimerHdlModuleId } from './ports';
import { DEFAULT_TIMER_CONFIG, simulateTimer, type TimerSimConfig } from './simulator';

interface TimerVisualizerProps {
  locale: Locale;
  layoutMode: LayoutMode;
}

type RightTabId = 'registers' | 'code' | 'events';

export function TimerVisualizer({ locale, layoutMode }: TimerVisualizerProps) {
  const [config, setConfig] = useState<TimerSimConfig>(DEFAULT_TIMER_CONFIG);
  const sim = useMemo(() => simulateTimer(config), [config]);

  const [tick, setTick] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(0.5);

  const [rightTab, setRightTab] = useState<RightTabId>('registers');
  const [codeTab, setCodeTab] = useState<CodeTabId>('sv');
  const [activeSvModule, setActiveSvModule] = useState<TimerHdlModuleId>('tim_counter');
  const [autoFollowSv, setAutoFollowSv] = useState(true);
  const tabbedPanelRef = useRef<HTMLElement | null>(null);

  const maxTick = Math.max(0, sim.snapshots.length - 1);
  const safeTick = Math.min(tick, maxTick);
  const snapshot = sim.snapshots[safeTick];
  const stepJump = Math.max(1, config.psc + 1);

  const handleConfigChange = (next: TimerSimConfig) => {
    setIsPlaying(false);
    setConfig(next);
    setTick(0);
  };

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
        const step = e.shiftKey ? stepJump : 1;
        setTick((prev) => Math.min(maxTick, prev + step));
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        setIsPlaying(false);
        const step = e.shiftKey ? stepJump : 1;
        setTick((prev) => Math.max(0, prev - step));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [maxTick, tick, stepJump]);

  const handleTogglePlay = () => {
    if (!isPlaying && safeTick >= maxTick) {
      setTick(0);
    }
    setIsPlaying((p) => !p);
  };

  const handleJumpToHdl = (modId: TimerHdlModuleId) => {
    setRightTab('code');
    setCodeTab('sv');
    setAutoFollowSv(false);
    setActiveSvModule(modId);
    if (layoutMode === 'single') {
      tabbedPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const isSplit = layoutMode === 'split';

  return (
    <div className="space-y-3.5">
      <TimerConfigBar
        config={config}
        divFactor={sim.divFactor}
        periodCounts={sim.periodCounts}
        periodPscTicks={sim.periodPscTicks}
        dutyPct={sim.dutyPct}
        locale={locale}
        onChange={handleConfigChange}
      />

      <TimelineControls
        tick={safeTick}
        totalTicks={sim.snapshots.length}
        isPlaying={isPlaying}
        speed={speed}
        phases={sim.phases}
        events={sim.events}
        headline={tr(snapshot.headline, locale)}
        detail={tr(snapshot.detail, locale)}
        bitTimeLabel={snapshot.stepLabel}
        stepLabel="1c"
        stepTooltip={{
          minus: `-1 ck_cnt (-${stepJump} ticks)`,
          plus: `+1 ck_cnt (+${stepJump} ticks)`,
        }}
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
          setTick((prev) => Math.max(0, Math.min(maxTick, prev + delta * stepJump)));
        }}
      />

      <div
        className={
          isSplit
            ? 'grid grid-cols-1 lg:grid-cols-2 gap-4 items-start'
            : 'space-y-4'
        }
      >
        <div className="min-w-0 space-y-4">
          <TimerRtlDiagram
            snapshot={snapshot}
            func={config.func}
            locale={locale}
            onJumpToHdl={handleJumpToHdl}
          />
          <TimerWaveform
            snapshots={sim.snapshots}
            phases={sim.phases}
            func={config.func}
            arr={config.arr}
            ccr1={snapshot.regs.CCR1}
            tick={safeTick}
            locale={locale}
            onSeek={(next) => {
              setIsPlaying(false);
              setTick(next);
            }}
          />
        </div>

        <aside
          ref={tabbedPanelRef}
          className={`min-w-0 rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs overflow-hidden ${
            isSplit ? 'lg:sticky lg:top-[220px]' : ''
          }`}
        >
          <div className="flex items-center border-b border-[#D2C8B8] bg-[#E5DFD4]/85 px-2.5 pt-2 gap-1">
            <button
              type="button"
              onClick={() => setRightTab('registers')}
              className={`inline-flex items-center gap-1.5 rounded-t-lg px-3 py-2 text-[13px] font-bold border-t border-x transition -mb-px ${
                rightTab === 'registers'
                  ? 'bg-[#F3EFE8] border-[#D2C8B8] text-orange-800 shadow-[0_-2px_0_#ea580c_inset]'
                  : 'border-transparent text-stone-600 hover:text-stone-950'
              }`}
            >
              <Cpu className="h-4 w-4" />
              {locale === 'vi' ? 'Thanh ghi & Struct' : 'Registers & Struct'}
            </button>

            <button
              type="button"
              onClick={() => setRightTab('code')}
              className={`inline-flex items-center gap-1.5 rounded-t-lg px-3 py-2 text-[13px] font-bold border-t border-x transition -mb-px ${
                rightTab === 'code'
                  ? 'bg-[#F3EFE8] border-[#D2C8B8] text-orange-800 shadow-[0_-2px_0_#ea580c_inset]'
                  : 'border-transparent text-stone-600 hover:text-stone-950'
              }`}
            >
              {codeTab === 'c' ? (
                <Code2 className="h-4 w-4" />
              ) : (
                <FileCode2 className="h-4 w-4" />
              )}
              {locale === 'vi' ? 'Code (.sv / C)' : 'Code (.sv / C)'}
            </button>

            <button
              type="button"
              onClick={() => setRightTab('events')}
              className={`inline-flex items-center gap-1.5 rounded-t-lg px-3 py-2 text-[13px] font-bold border-t border-x transition -mb-px ${
                rightTab === 'events'
                  ? 'bg-[#F3EFE8] border-[#D2C8B8] text-orange-800 shadow-[0_-2px_0_#ea580c_inset]'
                  : 'border-transparent text-stone-600 hover:text-stone-950'
              }`}
            >
              <ListOrdered className="h-4 w-4" />
              {locale === 'vi'
                ? `Nhật ký (${sim.events.length})`
                : `Events (${sim.events.length})`}
            </button>
          </div>

          {rightTab === 'registers' && (
            <TimerRegisterPanel snapshot={snapshot} locale={locale} embedded />
          )}

          {rightTab === 'code' && (
            <TimerCodePanel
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
            <TimerCodePanel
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
