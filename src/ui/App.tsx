import { useState, type ReactNode } from 'react';
import { WheelNav } from 'rad-navi';
import { useBookApi } from './bookContext.ts';
import { unsavedText } from '../logic/index.ts';
import { BackupPage } from './BackupPage.tsx';
import { FormPage } from './FormPage.tsx';
import { MonthPage } from './MonthPage.tsx';
import { SettingsPage } from './SettingsPage.tsx';
import { createLastPageStore } from '../io/lastPage.ts';
import { JUMP_NODE, PAGES, TEAM_NODE, TREE, WHEEL_TEXTS, isPageNode } from './navigation.ts';
import { StampPage } from './StampPage.tsx';
import { Z, styles } from './styles.ts';
import { useTeam } from './teamContext.ts';
import { UebersichtPage } from './UebersichtPage.tsx';
import { VerbundPage } from './VerbundPage.tsx';

/** The page of each page id; a page id without an entry shows the wheel's placeholder. */
const VIEWS: Record<string, () => ReactNode> = {
  stempeln: () => <StampPage />,
  tag: () => <FormPage />,
  monat: () => <MonthPage />,
  einstellungen: () => <SettingsPage />,
  sicherung: () => <BackupPage />,
  verbund: () => <VerbundPage />,
  uebersicht: () => <UebersichtPage />,
};

const lastPage = createLastPageStore(() => localStorage, isPageNode);

export function App() {
  const { pendingJoin } = useTeam();
  // an address with an invitation (`#join=…`) opens the group page
  const [start] = useState(() => (pendingJoin ? TEAM_NODE : lastPage.read()));
  const { error, dismissError, unsaved } = useBookApi();
  return (
    <>
      {unsaved && (
        <div
          role="alert"
          style={{
            ...styles.error,
            position: 'fixed',
            bottom: 8,
            left: 8,
            right: 8,
            zIndex: Z.banner,
            font: 'inherit',
            background: '#b00020',
            color: '#fff',
          }}
        >
          {unsavedText(unsaved)}
        </div>
      )}
      {error && (
        <div
          role="alert"
          style={{
            ...styles.error,
            position: 'fixed',
            top: 8,
            left: 8,
            right: 8,
            zIndex: Z.banner,
            font: 'inherit',
            background: 'Canvas',
            color: 'CanvasText',
          }}
        >
          {error}{' '}
          <button type="button" style={styles.button} onClick={dismissError}>
            Gelesen
          </button>
        </div>
      )}
      <WheelNav
        tree={TREE}
        pages={PAGES}
        pageFor={(page) => VIEWS[page]?.()}
        startNode={start}
        onOpenChange={lastPage.write}
        jumpTarget={() => JUMP_NODE}
        texts={WHEEL_TEXTS}
      />
    </>
  );
}
