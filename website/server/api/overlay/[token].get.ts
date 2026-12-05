/** Data an overlay needs to draw itself, plus the live topic to subscribe to. No login: the token is the key. */
export default defineEventHandler(async (event) => {
  const db = useDB(event);
  const link = await overlayByToken(db, getRouterParam(event, 'token')!);
  const base = { type: link.type, options: link.options, label: link.label };

  if (!link.competitionId) {
    return { ...base, topic: null, competition: null, teams: [], graph: null, raid: null };
  }

  const competition = await getCompetition(db, link.competitionId);
  const standings = await teamStandings(event, db, competition.id);
  const graphMinutes = Number(link.options.minutes) || 15;

  // A raid overlay listens to raid updates instead of score updates, starting from the latest raid's state.
  const isRaid = link.type === 'raid';
  const raid = isRaid ? await latestRaid(db, competition.id) : null;
  let raidOverlay = raid?.status === 'running' ? raid.overlay : null;

  // No raid running: show the website's on-screen message, if there is one. Messages only go to
  // the active competition's overlays, so a link for an ended competition does not show them.
  const showsBanner = isRaid && !raidOverlay && competition.status === 'active';

  if (showsBanner) {
    const banner = await activeBanner(db, competition.guildId);
    if (banner) raidOverlay = bannerOverlay(banner);
  }

  return {
    ...base,
    topic: isRaid ? topics.raid(competition.id) : topics.competition(competition.id),
    competition: { id: competition.id, name: competition.name, status: competition.status },
    teams: standings.map(publicTeam),
    graph: link.type === 'graph' ? await pointsGraph(db, competition.id, graphMinutes) : null,
    raid: raidOverlay ?? null,
  };
});
