import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { Vault } from 'local-vault';
import {
  OVERVIEW_SLOT,
  TEAM_SLOT,
  emptyOverview,
  parseOverview,
  parseTeam,
  serializeOverview,
  serializeTeam,
  teamText,
  type Overview,
  type Team,
} from '../logic/index.ts';
import type { TeamKeyStore } from '../io/team.ts';
import { useBookApi } from './bookContext.ts';
import { TeamContext, type TeamApi } from './teamContext.ts';

const read = (vault: Vault, slot: string): string | null | undefined => {
  try {
    return vault.readSlot(slot);
  } catch {
    return undefined;
  }
};

/** The invitation part of the address the page was opened with (`#join=…`), taken out of the address. */
function takeJoinFromAddress(): string | null {
  try {
    const hash = window.location.hash;
    if (!hash.startsWith('#join=')) return null;
    history.replaceState(null, '', window.location.pathname + window.location.search);
    return hash;
  } catch {
    return null;
  }
}

/** Holds the group state and the Sozius' overview (vault slots `verbund` and `uebersicht`). */
export function TeamProvider({
  vault,
  keyStore,
  children,
}: {
  vault: Vault;
  keyStore: TeamKeyStore;
  children: ReactNode;
}) {
  const { showError } = useBookApi();
  const [initial] = useState(() => {
    const rawTeam = read(vault, TEAM_SLOT);
    const loaded = rawTeam === undefined ? ({ kind: 'unreadable' } as const) : parseTeam(rawTeam);
    const rawOverview = read(vault, OVERVIEW_SLOT);
    const overview = rawOverview === undefined ? undefined : parseOverview(rawOverview);
    return { loaded, overview };
  });
  const unreadable = initial.loaded.kind === 'unreadable' || initial.overview === undefined;
  const [team, setTeam] = useState<Team | null>(
    initial.loaded.kind === 'ok' ? initial.loaded.team : null,
  );
  const [overview, setOverview] = useState<Overview>(initial.overview ?? emptyOverview());
  const [pendingJoin, setPendingJoin] = useState<string | null>(takeJoinFromAddress);

  const saveTeam = useCallback(
    (next: Team | null): boolean => {
      if (unreadable) {
        showError(teamText('bad-team-data'));
        return false;
      }
      const refused =
        next === null
          ? vault.writeSlot(TEAM_SLOT, '')
          : vault.writeSlot(TEAM_SLOT, serializeTeam(next));
      if (refused !== undefined) {
        showError(refused);
        return false;
      }
      setTeam(next);
      return true;
    },
    [vault, unreadable, showError],
  );

  const saveOverview = useCallback(
    (next: Overview): boolean => {
      if (unreadable) {
        showError(teamText('bad-team-data'));
        return false;
      }
      const refused = vault.writeSlot(OVERVIEW_SLOT, serializeOverview(next));
      if (refused !== undefined) {
        showError(refused);
        return false;
      }
      setOverview(next);
      return true;
    },
    [vault, unreadable, showError],
  );

  const api = useMemo<TeamApi>(
    () => ({
      team,
      unreadable,
      overview,
      keyStore,
      pendingJoin,
      dismissJoin: () => setPendingJoin(null),
      saveTeam,
      saveOverview,
    }),
    [team, unreadable, overview, keyStore, pendingJoin, saveTeam, saveOverview],
  );
  return <TeamContext.Provider value={api}>{children}</TeamContext.Provider>;
}
