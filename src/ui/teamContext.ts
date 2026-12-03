import { createContext, useContext } from 'react';
import type { Overview, Team } from '../logic/index.ts';
import type { TeamKeyStore } from '../io/team.ts';

export interface TeamApi {
  /** The group of this device; null = none yet. */
  team: Team | null;
  /** The stored group or overview could not be read: shown, nothing is written. */
  unreadable: boolean;
  /** Times read in on a Sozius device. */
  overview: Overview;
  keyStore: TeamKeyStore;
  /** An invitation text that came with the address (`#join=…`), until it is used or dismissed. */
  pendingJoin: string | null;
  dismissJoin(): void;
  /** Stores the group; false (with the error shown) when the vault refused. */
  saveTeam(team: Team | null): boolean;
  saveOverview(overview: Overview): boolean;
}

export const TeamContext = createContext<TeamApi | undefined>(undefined);

export function useTeam(): TeamApi {
  const api = useContext(TeamContext);
  if (!api) throw new Error('useTeam outside of TeamProvider');
  return api;
}
