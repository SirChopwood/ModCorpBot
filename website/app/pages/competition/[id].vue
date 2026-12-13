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
  <section>
    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>

    <template v-if="data">
      <h1>{{ data.competition.name }}</h1>
      <p>
        {{ active ? 'In progress' : 'Ended' }}<template v-if="active"> · {{ connected ? 'Live' : 'Connecting…' }}</template>
      </p>

      <h2>Standings</h2>
      <table>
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

      <h2>Points over time</h2>
      <PointsGraph v-if="graph" :teams="teams" :graph="graph" class="max-w-[800px]"/>

      <h2>Top players</h2>
      <table>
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

      <h2>Quick stats</h2>
      <ul>
        <li>Lead changes: {{ data.stats.leadChanges }}</li>
        <li v-for="s in data.stats.lastHour" :key="s.teamId">
          {{ teamName(s.teamId) }}: {{ s.points }} points in the last hour
        </li>
      </ul>
    </template>
  </section>
</template>
