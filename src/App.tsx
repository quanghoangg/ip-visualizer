import { Suspense, lazy, useState } from 'react';
import { PlatformShell } from './platform/components/PlatformShell';
import type { Locale } from './platform/i18n';
import type { LayoutMode } from './platform/types';
import { IP_REGISTRY } from './ips/registry';
import { UartVisualizer } from './ips/uart/UartVisualizer';

const SpiVisualizer = lazy(() =>
  import('./ips/spi/SpiVisualizer').then((m) => ({ default: m.SpiVisualizer })),
);
const I2cVisualizer = lazy(() =>
  import('./ips/i2c/I2cVisualizer').then((m) => ({ default: m.I2cVisualizer })),
);
const TimerVisualizer = lazy(() =>
  import('./ips/timer/TimerVisualizer').then((m) => ({ default: m.TimerVisualizer })),
);
const DmaVisualizer = lazy(() =>
  import('./ips/dma/DmaVisualizer').then((m) => ({ default: m.DmaVisualizer })),
);
const AdcVisualizer = lazy(() =>
  import('./ips/adc/AdcVisualizer').then((m) => ({ default: m.AdcVisualizer })),
);
const WdtVisualizer = lazy(() =>
  import('./ips/wdt/WdtVisualizer').then((m) => ({ default: m.WdtVisualizer })),
);
const GpioVisualizer = lazy(() =>
  import('./ips/gpio/GpioVisualizer').then((m) => ({ default: m.GpioVisualizer })),
);
const FlashVisualizer = lazy(() =>
  import('./ips/flash_ctrl/FlashVisualizer').then((m) => ({ default: m.FlashVisualizer })),
);

const LAYOUT_STORAGE_KEY = 'ip-visualizer:layout-v2';

function readInitialLayout(): LayoutMode {
  try {
    const saved = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (saved === 'single' || saved === 'split') return saved;
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  return 'single';
}

function IpLoadingFallback({ locale }: { locale: Locale }) {
  return (
    <div
      className="flex min-h-[280px] items-center justify-center rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] p-8 shadow-sm"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-3 text-sm font-medium text-stone-700">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#D2C8B8] border-t-orange-600" />
        <span>
          {locale === 'vi' ? 'Đang tải mô phỏng IP...' : 'Loading IP visualizer...'}
        </span>
      </div>
    </div>
  );
}

export function App() {
  const [activeModuleId, setActiveModuleId] = useState('uart');
  const [locale, setLocale] = useState<Locale>('vi');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(readInitialLayout);

  const handleChangeLayoutMode = (mode: LayoutMode) => {
    setLayoutMode(mode);
    try {
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, mode);
    } catch {
      // Ignore storage access errors
    }
  };

  return (
    <PlatformShell
      modules={IP_REGISTRY}
      activeModuleId={activeModuleId}
      onSelectModule={setActiveModuleId}
      locale={locale}
      onToggleLocale={setLocale}
      layoutMode={layoutMode}
      onChangeLayoutMode={handleChangeLayoutMode}
    >
      {activeModuleId === 'uart' ? (
        <UartVisualizer locale={locale} layoutMode={layoutMode} />
      ) : (
        <Suspense fallback={<IpLoadingFallback locale={locale} />}>
          {activeModuleId === 'spi' && <SpiVisualizer locale={locale} layoutMode={layoutMode} />}
          {activeModuleId === 'i2c' && <I2cVisualizer locale={locale} layoutMode={layoutMode} />}
          {activeModuleId === 'timer' && <TimerVisualizer locale={locale} layoutMode={layoutMode} />}
          {activeModuleId === 'dma' && <DmaVisualizer locale={locale} layoutMode={layoutMode} />}
          {activeModuleId === 'adc' && <AdcVisualizer locale={locale} layoutMode={layoutMode} />}
          {activeModuleId === 'wdt' && <WdtVisualizer locale={locale} layoutMode={layoutMode} />}
          {activeModuleId === 'gpio' && <GpioVisualizer locale={locale} layoutMode={layoutMode} />}
          {activeModuleId === 'flash_ctrl' && (
            <FlashVisualizer locale={locale} layoutMode={layoutMode} />
          )}
        </Suspense>
      )}
    </PlatformShell>
  );
}

export default App;
