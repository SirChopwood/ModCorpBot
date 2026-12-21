<script setup lang="ts">
import { ensureContrast, hexColour } from '~/utils/colourContrast';

const props = defineProps<{ competitionId: number; title: string }>();

const WIDTH = 1200;
const HEIGHT = 630;
const PLOT = { left: 60, top: 150, width: 1080, height: 420 };
const BACKGROUND = '#121212';

const data = await $fetch(`/api/public/competitions/${props.competitionId}`).catch(() => null);

const teams = computed(() => data?.teams ?? []);
const graph = computed(() => data?.graph ?? { buckets: [], series: [] });

function colourFor(teamId: number) {
  const team = teams.value.find((t) => t.id === teamId);
  return ensureContrast(hexColour(team?.colour ?? 0x888888), BACKGROUND);
}

const maxPoints = computed(() => {
  const all = graph.value.series.flatMap((s) => s.points);
  return Math.max(1, ...all);
});

const lines = computed(() => {
  const { buckets, series } = graph.value;
  const first = buckets[0] ?? 0;
  const span = Math.max(1, (buckets.at(-1) ?? 0) - first);

  return series.map((s) => {
    const points = s.points.map((y, i) => {
      const px = ((buckets[i] ?? first) - first) / span * PLOT.width;
      const py = PLOT.height - (y / maxPoints.value) * PLOT.height;
      return `${px.toFixed(1)},${py.toFixed(1)}`;
    });

    return { teamId: s.teamId, colour: colourFor(s.teamId), points: points.join(' ') };
  });
});

const legend = computed(() => teams.value.slice(0, 5).map((t) => ({
  name: t.name,
  points: t.points,
  colour: colourFor(t.id),
})));
</script>

<template>
  <div
    class="flex flex-col w-full h-full"
    :style="{ width: `${WIDTH}px`, height: `${HEIGHT}px`, background: BACKGROUND, color: '#ffffff', padding: '40px 60px' }"
  >
    <div class="flex flex-row justify-between items-center" style="height: 70px;">
      <div class="flex" style="font-size: 48px; font-weight: 700; color: #ffbb00;">{{ title }}</div>
      <div class="flex" style="font-size: 24px; color: #a3a3a3;">ModCorp</div>
    </div>

    <div class="flex flex-row" style="gap: 32px; height: 40px; font-size: 24px;">
      <div v-for="team in legend" :key="team.name" class="flex flex-row items-center" style="gap: 10px;">
        <div class="flex" :style="{ width: '18px', height: '18px', background: team.colour, borderRadius: '4px' }" />
        <div class="flex">{{ team.name }}: {{ team.points }}</div>
      </div>
    </div>

    <svg
      v-if="graph.buckets.length >= 2"
      :width="PLOT.width"
      :height="PLOT.height"
      :viewBox="`0 0 ${PLOT.width} ${PLOT.height}`"
      style="margin-top: 20px;"
    >
      <line x1="0" :y1="PLOT.height" :x2="PLOT.width" :y2="PLOT.height" stroke="#404040" stroke-width="2" />
      <polyline
        v-for="line in lines"
        :key="line.teamId"
        :points="line.points"
        fill="none"
        :stroke="line.colour"
        stroke-width="5"
        stroke-linejoin="round"
        stroke-linecap="round"
      />
    </svg>
    <div v-else class="flex items-center justify-center" style="flex-grow: 1; font-size: 32px; color: #a3a3a3;">
      Not enough data for a graph yet
    </div>
  </div>
</template>
