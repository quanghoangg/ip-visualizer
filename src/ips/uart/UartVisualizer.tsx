import { useEffect, useMemo, useRef, useState } from 'react';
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

export function UartVisualizer({ locale }: UartVisualizerProps) {
  const [config, setConfig] = useState<UartSimConfig>(DEFAULT_UART_CONFIG);
  const sim = useMemo(() => simulateUart(config), [config]);

  const [tick, setTick] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  const [codeTab, setCodeTab] = useState<CodeTabId>('sv');
  const [activeSvModule, setActiveSvModule] = useState<UartHdlModuleId>('uart_regs');
  const [autoFollowSv, setAutoFollowSv] = useState(true);
  const codeSectionRef = useRef<HTMLDivElement | null>(null);

  const maxTick = Math.max(0, sim.snapshots.length - 1);
  const safeTick = Math.min(tick, maxTick);
  const snapshot = sim.snapshots[safeTick];

  // Stop & rewind when config changes
  const handleConfigChange = (next: UartSimConfig) => {
    setIsPlaying(false);
    setConfig(next);
    setTick(0);
  };

  // Playback timer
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
    setCodeTab('sv');
    setAutoFollowSv(false);
    setActiveSvModule(modId);
    codeSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  return (
    <div className="space-y-4">
      <UartConfigBar
        config={config}
        effectiveParity={sim.effectiveParity}
        brrInfo={sim.brrInfo}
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

      {/* Main 2-column engineering workbench: C Struct & Registers + Live RTL Diagram */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-5">
          <UartRegisterPanel snapshot={snapshot} locale={locale} />
        </div>
        <div className="xl:col-span-7">
          <UartRtlDiagram
            snapshot={snapshot}
            dataBits={config.dataBits}
            locale={locale}
            onJumpToHdl={handleJumpToHdl}
          />
        </div>
      </div>

      {/* Synchronized Waveform */}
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

      {/* Code & Event Trace */}
      <div ref={codeSectionRef}>
        <UartCodePanel
          snapshot={snapshot}
          events={sim.events}
          locale={locale}
          activeTab={codeTab}
          activeSvModule={activeSvModule}
          autoFollowSv={autoFollowSv}
          onChangeTab={setCodeTab}
          onChangeSvModule={setActiveSvModule}
          onToggleAutoFollowSv={() => setAutoFollowSv((v) => !v)}
          onSeek={(next) => {
            setIsPlaying(false);
            setTick(next);
          }}
        />
      </div>
    </div>
  );
}
