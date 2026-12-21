<script setup lang="ts">
const id = useRoute().params.id as string;
const { loggedIn, user } = useUserSession();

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

const date = (at: string | number | Date) => new Date(at).toLocaleDateString();

const teamFor = (tid: number) => teams.value.find((t) => t.id === tid);
const teamName = (tid: number) => teamFor(tid)?.name ?? '';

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

if (data.value) {
  useSeoMeta({
    title: `${data.value.competition.name} - ModCorp Overview`,
    ogTitle: `${data.value.competition.name} - ModCorp Overview`,
    description: `${ data.value.teams.length } Teams fighting for victory | Started: ${ date(data.value.competition.startsAt) }`,
    ogDescription: `${ data.value.teams.length } Teams fighting for victory | Started: ${ date(data.value.competition.startsAt) }`,
  })

  defineOgImage('CompetitionGraph', {
    competitionId: data.value.competition.id,
    title: data.value.competition.name,
  });
} else {
  useSeoMeta({
    title: `Competition - ModCorp`,
    ogTitle: `Competition - ModCorp`,
    description: `Our records on this competition are incomplete...`,
    ogDescription: `Our records on this competition are incomplete...`,
  })
}
</script>

<template>
  <h1 v-if="data">{{ data.competition.name }}</h1>
  <section class="page-centered main-grid gap-x-12 justify-between">
    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>

    <template v-if="data">
      <div class="flex flex-col w-full items-center md:col-span-full">
        <h2>Points over time</h2>
        <PointsGraph v-if="graph" :teams="teams" :graph="graph" class="w-full max-h-[800px] bg-neutral-900 text-white py-2 pl-4"/>
      </div>

      <div class="flex flex-col md:col-1 md:row-2">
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
            <td class="flex gap-2">
              <img v-if="t.imageSmall" :src="t.imageSmall" alt="" width="24" height="24" class="inline">
              <span v-else :style="{ color: ensureContrast(hexColour(t.colour)) }">■</span>
              <span :style="{ color: ensureContrast(hexColour(t.colour)) }">{{ t.name }}</span>
            </td>
            <td>{{ t.points }}</td>
          </tr>
          </tbody>
        </table>
      </div>

      <div class="flex flex-col md:col-2 md:row-2 md:row-span-3">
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
            <td class="flex gap-2">
              <img v-if="teamFor(p.teamId)?.imageSmall" :src="teamFor(p.teamId)!.imageSmall!" alt="" width="24" height="24" class="inline">
              <span v-else :style="{ color: ensureContrast(hexColour(teamFor(p.teamId)?.colour ?? 0)) }">■</span>
              <span :style="{ color: ensureContrast(hexColour(teamFor(p.teamId)?.colour ?? 0)) }">{{ teamName(p.teamId) }}</span>
            </td>
            <td>
              <NuxtLink :to="`/profile/${p.userId}`" class="flex gap-2 items-center">
                <img v-if="p.avatar" :src="p.avatar" :alt="p.displayName" class="w-6 aspect-square">
                {{ p.displayName }}
              </NuxtLink>
            </td>
            <td>{{ p.points }}</td>
          </tr>
          </tbody>
        </table>
      </div>

      <UserPointsGraph
          v-if="loggedIn && user"
          :competition-id="data.competition.id"
          :user-id="user.id"
          :name="user.displayName"
          title="Your points vs team average"
          class="md:col-1 md:row-3"
      />

      <div class="flex flex-col md:col-1 md:row-4">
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

<style>
.main-grid {
  display: grid;
  grid-template-columns: 100%;
  grid-template-rows: repeat(4, auto);

  @media (width >= 48rem) {
    grid-template-columns: 35fr 65fr;
  }
}
</style>