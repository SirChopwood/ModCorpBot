<script setup lang="ts">
/** A user's points over time beside their team's average per member, drawn with PointsGraph. */
const props = withDefaults(defineProps<{
  competitionId: number;
  userId: string;
  name: string;
  title: string;
  /** The heading tag, so the title fits the page's outline. */
  heading?: 'h2' | 'h3' | 'h4';
  height?: number;
}>(), { heading: 'h2', height: 180 });

const USER_SERIES = 1;
const AVERAGE_SERIES = 2;
const AVERAGE_COLOUR = 0xa3a3a3;

const { data } = await useFetch(() => `/api/public/competitions/${props.competitionId}/users/${props.userId}/graph`);

const teams = computed(() => data.value ? [
  { id: USER_SERIES, name: props.name, colour: data.value.team.colour },
  { id: AVERAGE_SERIES, name: `${data.value.team.name} average`, colour: AVERAGE_COLOUR },
] : []);

const graph = computed(() => data.value ? {
  buckets: data.value.buckets,
  series: [
    { teamId: USER_SERIES, points: data.value.user },
    { teamId: AVERAGE_SERIES, points: data.value.teamAverage },
  ],
} : null);
</script>

<template>
  <div v-if="graph" class="flex flex-col">
    <component :is="heading">{{ title }}</component>
    <PointsGraph :teams="teams" :graph="graph" :height="height" :font-size="11" class="w-full bg-neutral-900 text-white py-2 pl-4" />
  </div>
</template>
