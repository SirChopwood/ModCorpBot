<script setup lang="ts">
const id = useRoute().params.id as string;

const { data, error, refresh } = await useFetch(`/api/public/competitions/${id}`);

const teams = ref(data.value?.teams ?? []);
const graph = ref(data.value?.graph ?? null);

/** After a reconnect, reload everything to catch up on updates missed while offline. */
async function resync() {
  await refresh();
  teams.value = data.value?.teams ?? [];
  graph.value = data.value?.graph ?? null;
}

const { connected } = useLiveScores(() => data.value?.topic, teams, graph, resync);

useHead({ title: () => data.value?.competition.name ?? 'Competition' });

const active = computed(() => data.value?.competition.status === 'active');

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const teamName = (tid: number) => teams.value.find((t) => t.id === tid)?.name ?? '';

function ordinal_suffix_of(i: number) {
  let j = i % 10,
      k = i % 100;
  if (j === 1 && k !== 11) {
    return i + "st";
  }
  if (j === 2 && k !== 12) {
    return i + "nd";
  }
  if (j === 3 && k !== 13) {
    return i + "rd";
  }
  return i + "th";
}
</script>

<template>
  <h1 v-if="data">{{ data.competition.name }}</h1>
  <section class="grid grid-cols-1 sm:grid-cols-2 gap-x-12 justify-between max-w-[1000px] mx-auto">
    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>

    <template v-if="data">
      <div class="flex flex-col w-full items-center sm:col-span-full">
        <h2>Points over time</h2>
        <PointsGraph v-if="graph" :teams="teams" :graph="graph" class="max-w-full w-[1000px] max-h-[600px] bg-neutral-900 text-white py-2 pl-4"/>
      </div>

      <div class="flex flex-col sm:col-1 sm:row-2">
        <h2>Standings</h2>
        <table class="w-full">
          <thead>
          <tr>
            <th>Ranking</th>
            <th>Team</th>
            <th>Points</th>
          </tr>
          </thead>
          <tbody>
          <tr v-for="(t, i) in teams" :key="t.id">
            <td>{{ ordinal_suffix_of(i + 1) }}</td>
            <td>
              <img v-if="t.imageSmall" :src="t.imageSmall" alt="" width="24" height="24">
              <span v-else :style="{ color: hex(t.colour) }">■</span> {{ t.name }}
            </td>
            <td>{{ t.points }}</td>
          </tr>
          </tbody>
        </table>
      </div>

      <div class="flex flex-col sm:col-2 sm:row-2 sm:row-span-3">
        <h2>Top players</h2>
        <table class="w-full">
          <thead>
            <tr>
              <th>Ranking</th>
              <th>Team</th>
              <th>User</th>
              <th>Points</th>
            </tr>
          </thead>
          <tbody>
          <tr v-for="(p, i) in data.players" :key="`${p.userId}-${p.teamId}`">
            <td>{{ ordinal_suffix_of(i + 1) }}</td>
            <td>{{ teamName(p.teamId) }}</td>
            <td>
              <NuxtLink :to="`/profile/${p.userId}`">{{ p.displayName }}</NuxtLink>
            </td>
            <td>{{ p.points }}</td>
          </tr>
          </tbody>
        </table>
      </div>

      <div class="flex flex-col sm:col-1 sm:row-3">
        <h2>Quick stats</h2>
        <ul>
          <li>Lead changes: {{ data.stats.leadChanges }}</li>
          <li v-for="s in data.stats.lastHour" :key="s.teamId">
            {{ teamName(s.teamId) }}: {{ s.points }} points in the last hour
          </li>
        </ul>
      </div>
    </template>
  </section>
</template>
