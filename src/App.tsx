import React, { useState } from 'react';
import { AppStateProvider, useAppState } from './context/AppStateContext';
import { ActiveRoute, TopNav } from './components/TopNav';
import { ForegroundNotificationBar } from './components/ForegroundNotificationBar';
import { HomeScreen } from './screens/HomeScreen';
import { HistoryScreen } from './screens/HistoryScreen';
import { SettingsScreen } from './screens/SettingsScreen';

const SyncoShell: React.FC = () => {
  const [route, setRoute] = useState<ActiveRoute>('home');
  const { toastMessage, foreground } = useAppState();

  return (
    <div className="min-h-screen flex flex-col bg-[var(--synco-bg)] text-[var(--synco-text)]">
      <TopNav route={route} onNavigate={setRoute} />

      {route === 'home' && <HomeScreen onOpenSettings={() => setRoute('settings')} />}
      {route === 'history' && <HistoryScreen onGoHome={() => setRoute('home')} />}
      {route === 'settings' && <SettingsScreen />}

      <ForegroundNotificationBar />

      {toastMessage && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl border border-[var(--synco-border)] bg-[var(--synco-surface)] text-[13px] font-medium shadow-xl max-w-[90vw] truncate transition-all ${
            foreground.isRunning ? 'bottom-24' : 'bottom-5'
          }`}
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <AppStateProvider>
      <SyncoShell />
    </AppStateProvider>
  );
}
