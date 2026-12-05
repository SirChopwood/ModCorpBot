/**
 * Keeps team standings and the points graph current from 'scores' messages.
 * The graph's last bucket is updated in place, and a new bucket is added once its time has come.
 * resync reloads everything after a reconnect, since messages sent while offline are lost.
 */
interface ScoreTeam {
  id: number;
  name: string;
  colour: number;
  points: number;
  imageSmall?: string | null;
  imageLarge?: string | null;
}

interface Graph {
  bucketMinutes: number;
  buckets: number[];
  series: { teamId: number; points: number[] }[];
}

export function useLiveScores(
  topic: () => string | null | undefined,
  teams: Ref<ScoreTeam[]>,
  graph?: Ref<Graph | null | undefined>,
  resync?: () => Promise<unknown>,
) {
  let lastAt = 0;

  return useLive(topic, (msg) => {
    if (msg.type !== 'scores') return;

    // A delayed message older than one already applied would roll scores (and the graph) back.
    const at = msg.at as number;
    if (at < lastAt) return;
    lastAt = at;

    // Standings: highest first, keeping fields (like images) the message leaves out.
    const incoming = msg.teams as ScoreTeam[];
    const previous = (id: number) => teams.value.find((o) => o.id === id);

    teams.value = [...incoming]
      .sort((a, b) => b.points - a.points)
      .map((t) => ({ ...previous(t.id), ...t }));

    const g = graph?.value;
    if (!g) return;

    // Start a new bucket once its time has come, carrying each line's last value forward.
    const size = g.bucketMinutes * 60_000;
    const bucket = Math.floor(at / size) * size;

    if (g.buckets[g.buckets.length - 1] !== bucket) {
      g.buckets.push(bucket);
      for (const s of g.series) s.points.push(s.points[s.points.length - 1] ?? 0);
    }

    // Update the last bucket in place.
    for (const t of incoming) {
      let s = g.series.find((x) => x.teamId === t.id);

      if (!s) {
        s = { teamId: t.id, points: g.buckets.map(() => 0) };
        g.series.push(s);
      }

      s.points[s.points.length - 1] = t.points;
    }
  }, resync);
}
