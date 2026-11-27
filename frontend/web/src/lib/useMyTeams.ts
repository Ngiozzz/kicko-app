import { useEffect, useState } from 'react';
import { teamsApi, Team } from './teamsApi';

// The player's teams, shared by the team switcher, the team tab badges and
// the team pages. One fetch, cached for the session; call refreshMyTeams()
// after anything that changes an answer or a membership so every badge
// updates together.

let cache: Team[] | null = null;
let inflight: Promise<void> | null = null;
const listeners = new Set<(t: Team[]) => void>();

export function refreshMyTeams(): Promise<void> {
  inflight = teamsApi
    .mine()
    .then(({ teams }) => {
      cache = teams;
      listeners.forEach((l) => l(teams));
    })
    .catch(() => {})
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function useMyTeams(): Team[] | null {
  const [teams, setTeams] = useState<Team[] | null>(cache);
  useEffect(() => {
    listeners.add(setTeams);
    if (!cache && !inflight) refreshMyTeams();
    return () => {
      listeners.delete(setTeams);
    };
  }, []);
  return teams;
}
