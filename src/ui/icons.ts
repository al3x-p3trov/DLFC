/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

/**
 * Menu icons: small inline SVG line drawings (our own, no borrowed artwork) used on the menu cards
 * and career tiles. Icons take their colour from the text colour around them.
 */

const PATHS: Record<string, string> = {
  play: "<circle cx='12' cy='12' r='9'/><path d='m12 8 3.5 2.5-1.3 4.2H9.8l-1.3-4.2z'/><path d='M12 3v5M20.5 9.5 15.5 10.5M17.5 19l-3.3-4.3M6.5 19l3.3-4.3M3.5 9.5l5 1'/>",
  career: "<path d='M8 4h8v5a4 4 0 0 1-8 0z'/><path d='M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8M10 17h4'/>",
  settings: "<circle cx='12' cy='12' r='3'/><path d='M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1'/>",
  about: "<circle cx='12' cy='12' r='9'/><path d='M12 11v6M12 7.5v.5'/>",
  cup: "<path d='M7 4h10v6a5 5 0 0 1-10 0z'/><path d='M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3M12 15v3M8 21h8M9.5 18h5'/>",
  penalty: "<path d='M3 19V7h18v12'/><path d='M3 7l3-3h12l3 3M8 7v12M16 7v12'/><circle cx='12' cy='16' r='1.6'/>",
  practice: "<path d='M12 3 7 19h10z'/><path d='M9 13h6M4 21h16'/>",
  tutorial: "<path d='M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z'/><path d='M4 21V5M9 8h6M9 12h4'/>",
  squads: "<circle cx='9' cy='8' r='3'/><circle cx='17' cy='9' r='2.4'/><path d='M3 20a6 6 0 0 1 12 0M15 14.5a5 5 0 0 1 6 5'/>",
  teams: "<path d='M4 7h10M18 7h2M4 17h2M10 17h10'/><circle cx='16' cy='7' r='2'/><circle cx='8' cy='17' r='2'/>",
  records: "<path d='M4 20V10M10 20V4M16 20v-7M22 20H2'/>",
  club: "<path d='M12 2 20 5v7c0 5-4 8-8 10-4-2-8-5-8-10V5z'/><path d='M9 11l2 2 4-4'/>",
  market: "<path d='M4 8h13l-3-3M20 16H7l3 3'/>",
  competitions: "<path d='M4 4h16v6H4zM4 14h16v6H4z'/><path d='M8 7h4M8 17h4'/>",
  manager: "<rect x='5' y='4' width='14' height='17' rx='2'/><path d='M9 4V3h6v1M9 10h6M9 14h6M9 18h3'/>",
  finances: "<circle cx='12' cy='12' r='9'/><path d='M14.5 9a3 3 0 0 0-5 1.5c0 3.5 5 1.5 5 5a3 3 0 0 1-5 1.5M12 6v1.5M12 16.5V18'/>",
  academy: "<path d='M12 21v-9'/><path d='M12 12C12 7 8 5 4 5c0 5 3 7 8 7ZM12 14c0-4 3-6 8-6 0 5-3 7-8 7Z'/>",
  stadium: "<ellipse cx='12' cy='12' rx='9.5' ry='6'/><ellipse cx='12' cy='12' rx='5' ry='2.6'/><path d='M2.5 12v3.5c0 2 4 4 9.5 4s9.500-2 9.500-4V12'/>",
  staff: "<circle cx='12' cy='7' r='3.2'/><path d='M5 21a7 7 0 0 1 14 0M12 14v3'/>",
  inbox: "<rect x='3' y='5' width='18' height='14' rx='2'/><path d='m3 7 9 7 9-7'/>",
  team: "<circle cx='6' cy='7' r='2'/><circle cx='18' cy='7' r='2'/><circle cx='12' cy='13' r='2'/><circle cx='6' cy='19' r='2'/><circle cx='18' cy='19' r='2'/>",
  squad: "<path d='M7 4 3 7l2 3 2-1v11h10V9l2 1 2-3-4-3-2 2h-6z'/>",
  tactics: "<path d='M5 19 19 5M14 5h5v5'/><circle cx='6' cy='6' r='2'/><circle cx='6' cy='18' r='1.5'/><path d='M8 6h4'/>",
  setpieces: "<circle cx='12' cy='9' r='5'/><path d='M5 21l5-5M19 21l-5-5'/><path d='M12 7v4'/>",
  transfers: "<path d='M3 8h14l-4-4M21 16H7l4 4'/>",
  sell: "<path d='M12 3v14M7 12l5 5 5-5M5 21h14'/>",
  contracts: "<path d='M6 3h9l4 4v14H6z'/><path d='M14 3v5h5M9 13h7M9 17h5'/>",
  freeagents: "<circle cx='12' cy='8' r='3.5'/><path d='M5 21a7 7 0 0 1 14 0M18 3v4M16 5h4'/>",
  table: "<path d='M3 5h18v14H3zM3 10h18M9 5v14'/>",
  fixtures: "<rect x='3' y='5' width='18' height='16' rx='2'/><path d='M3 10h18M8 3v4M16 3v4'/>",
  national: "<circle cx='12' cy='12' r='9'/><path d='M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18'/>",
  jobs: "<rect x='3' y='7' width='18' height='13' rx='2'/><path d='M9 7V4h6v3M3 13h18'/>",
  backup: "<path d='M12 3v12M7 10l5 5 5-5M4 20h16'/>",
  leave: "<path d='M10 4H5v16h5M14 8l4 4-4 4M18 12H9'/>",
  scouting: "<circle cx='11' cy='11' r='6.5'/><path d='m16 16 5 5'/>",
  howto: "<circle cx='12' cy='12' r='9'/><path d='M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.4-1 .9-1 1.700M12 17v.5'/>",
};

/** Menu title (or id) to icon id, so tiles can look their icon up by the title they already show. */
const BY_TITLE: Record<string, string> = {
  Play: 'play',
  Career: 'career',
  Settings: 'settings',
  About: 'about',
  'XI Nations Cup': 'cup',
  'Penalty shootout': 'penalty',
  Practice: 'practice',
  Tutorial: 'tutorial',
  Squads: 'squads',
  'Teams & options': 'teams',
  Records: 'records',
  Statistics: 'records',
  'Player development': 'practice',
  'My club': 'club',
  'My profile': 'manager',
  Calendar: 'fixtures',
  'Fixtures and results': 'fixtures',
  'Line-up': 'team',
  Search: 'transfers',
  Shortlist: 'scouting',
  Loans: 'market',
  'Manager jobs': 'jobs',
  Reputation: 'records',
  'Leave the career': 'leave',
  'Team stats': 'records',
  'League leaders': 'records',
  'Compare players': 'records',
  'Your players': 'records',
  'How to play': 'howto',
  Club: 'club',
  Market: 'market',
  Competitions: 'competitions',
  Manager: 'manager',
  Finances: 'finances',
  Academy: 'academy',
  Stadium: 'stadium',
  Staff: 'staff',
  Training: 'practice',
  Board: 'club',
  Inbox: 'inbox',
  'Team management': 'team',
  Squad: 'squad',
  Tactics: 'tactics',
  'Set pieces': 'setpieces',
  Transfers: 'transfers',
  Scouting: 'scouting',
  Sell: 'sell',
  Contracts: 'contracts',
  'Free agents': 'freeagents',
  'League table': 'table',
  Fixtures: 'fixtures',
  Jobs: 'jobs',
  'Backup and restore': 'backup',
  'Leave career': 'leave',
};

/** An icon by id (for example `club`) or by the title of the tile it decorates; unknown names give an empty string. */
export function icon(name: string, size = 28): string {
  const key = PATHS[name] ? name : BY_TITLE[name];
  const d = key ? PATHS[key] : '';
  return d
    ? `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
    : '';
}
