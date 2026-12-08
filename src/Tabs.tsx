import type { ReactNode } from 'react';
import { strings } from '../shared/strings';

export type TabId = 'cart' | 'add';

interface TabsProps {
  readonly activeTab: TabId;
  readonly onSelectTab: (tab: TabId) => void;
  readonly onOpenSettings: () => void;
  readonly children?: ReactNode;
}

const tabs: readonly { readonly id: TabId; readonly label: string }[] = [
  { id: 'cart', label: strings.cartTab },
  { id: 'add', label: strings.addTab },
];

export function Tabs({ activeTab, onSelectTab, onOpenSettings, children }: TabsProps) {
  const activeLabel = tabs.find((tab) => tab.id === activeTab)?.label ?? strings.cartTab;

  return (
    <div className="flex h-dvh flex-col bg-[#f7f1e3] text-[#1c2a5e] dark:bg-[#101733] dark:text-[#f7f1e3]">
      <header className="shrink-0 bg-[#1c2a5e] px-4 pb-4 pt-4 text-[#f7f1e3]">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold opacity-80">{strings.appName}</span>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={strings.settings}
            className="rounded-full px-3 py-2 text-2xl leading-none active:bg-white/10"
          >
            ⚙
          </button>
        </div>
        <h1 className="mt-1 text-3xl font-black">{activeLabel}</h1>
        <div
          aria-hidden="true"
          className="mt-3 h-2 rounded-full bg-[repeating-linear-gradient(135deg,#b3261e_0_8px,#e8a317_8px_16px)]"
        />
      </header>
      {/* The pages own the tab body; the label is only a placeholder until then. */}
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {children ?? (
          <div className="flex flex-1 items-center justify-center p-6 text-2xl font-bold">
            {activeLabel}
          </div>
        )}
      </main>
      <nav
        aria-label={strings.appName}
        className="grid shrink-0 grid-cols-2 border-t-2 border-[#1c2a5e]/20 bg-[#f7f1e3] dark:border-[#f7f1e3]/20 dark:bg-[#16204a]"
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-current={tab.id === activeTab ? 'page' : undefined}
            onClick={() => onSelectTab(tab.id)}
            className={
              tab.id === activeTab
                ? 'border-t-4 border-[#b3261e] px-4 py-4 text-lg font-black'
                : 'border-t-4 border-transparent px-4 py-4 text-lg font-semibold opacity-70'
            }
          >
            {tab.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
