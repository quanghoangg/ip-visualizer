import { useState } from 'react';
import { PlatformShell } from './platform/components/PlatformShell';
import type { Locale } from './platform/i18n';
import { IP_REGISTRY } from './ips/registry';
import { UartVisualizer } from './ips/uart/UartVisualizer';

export function App() {
  const [activeModuleId, setActiveModuleId] = useState('uart');
  const [locale, setLocale] = useState<Locale>('vi');

  return (
    <PlatformShell
      modules={IP_REGISTRY}
      activeModuleId={activeModuleId}
      onSelectModule={setActiveModuleId}
      locale={locale}
      onToggleLocale={setLocale}
    >
      {activeModuleId === 'uart' && <UartVisualizer locale={locale} />}
    </PlatformShell>
  );
}

export default App;
