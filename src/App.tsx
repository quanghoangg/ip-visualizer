import { useState } from 'react';
import { PlatformShell } from './platform/components/PlatformShell';
import type { Locale } from './platform/i18n';
import type { LayoutMode } from './platform/types';
import { IP_REGISTRY } from './ips/registry';
import { UartVisualizer } from './ips/uart/UartVisualizer';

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
      {activeModuleId === 'uart' && <UartVisualizer locale={locale} layoutMode={layoutMode} />}
    </PlatformShell>
  );
}

export default App;
