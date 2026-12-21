<script setup lang="ts">
import ThemeButton from '~/components/generic/ThemeButton.vue';
import ScheduleForm from '~/components/modals/ScheduleForm.vue';
import TeamForm from '~/components/modals/TeamForm.vue';

definePageMeta({ middleware: 'auth' });

const guildId = useRoute().params.guild as string;

const { data, error, refresh } = await useFetch(`/api/admin/guilds/${guildId}/teams`);
const { data: actions, refresh: refreshActions } = await useFetch(`/api/admin/guilds/${guildId}/actions`);

const { message, busy, run, saved } = useAction(async () => {
  await refresh();
  await refreshActions();
});

const comp = computed(() => data.value?.competition);
const newName = ref('');
const eventType = ref('');

const checked = (e: Event) => (e.target as HTMLInputElement).checked;

const create = () => run(
  () => $fetch(`/api/admin/guilds/${guildId}/competition`, { method: 'POST', body: { name: newName.value } }),
  'Competition started.',
);

const patch = (body: Record<string, unknown>, done = 'Saved.') => run(
  () => $fetch(`/api/admin/competitions/${comp.value!.id}`, { method: 'PATCH', body }),
  done,
);

function end() {
  const sure = confirm('End this competition? Scores are kept, but no more points can be earned.');
  if (sure) patch({ end: true }, 'Competition ended.');
}

const removeTeam = (id: number) => run(
  () => $fetch(`/api/admin/teams/${id}`, { method: 'DELETE' }),
  'Team removed.',
);

const queue = (type: string, payload: Record<string, unknown> = {}) => run(
  () => $fetch(`/api/admin/guilds/${guildId}/actions`, { method: 'POST', body: { type, payload } }),
  'Sent to the bot. It will act within a few seconds.',
);

const startEvent = () => queue('teams.event', eventType.value ? { type: eventType.value } : {});

useSeoMeta({
  title: 'Teams - ModCorp',
  ogTitle: 'Teams - ModCorp',
});
</script>

<template>
  <section>
    <teleport v-if="data && comp" to="#nav-sub" defer>
      <NuxtLink :to="`/competition/${comp.id}`">Public page</NuxtLink>
      <NuxtLink :to="`/admin/${guildId}/content`" v-if="data.canContent">Event content</NuxtLink>
      <NuxtLink :to="`/admin/${guildId}/overlays`">Overlay links</NuxtLink>
    </teleport>

    <h1>Teams</h1>
    <div class="page-centered">
      <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>
      <p v-if="message" role="status">{{ message }}</p>

      <template v-if="data && !comp">
        <h2>Start a competition</h2>
        <form class="flex flex-wrap items-end gap-2" @submit.prevent="create">
          <label class="field">Name <input v-model="newName" required maxlength="80"></label>
          <ThemeButton type="submit" class="btn-positive" left-icon="material-symbols:play-arrow" :disabled="busy">Start</ThemeButton>
        </form>
      </template>

      <template v-if="data && comp">
        <h2>{{ comp.name }}</h2>

        <h3>Settings</h3>
        <div class="flex flex-col gap-1 my-2">
        <label>
          <input type="checkbox" :checked="comp.signupsOpen" @change="patch({ signupsOpen: checked($event) })">
          Signups open
        </label>
        <label>
          <input type="checkbox" :checked="comp.autoEvents" @change="patch({ autoEvents: checked($event) })">
          Run events automatically
        </label>
        </div>

        <p>
          Automatic events: every {{ comp.eventInterval }} minutes, plus up to {{ comp.eventJitter }} at random.
          <template v-if="comp.quietStart !== null && comp.quietEnd !== null">
            None start between {{ toTime(comp.quietStart) }} and {{ toTime(comp.quietEnd) }} UTC.
          </template>
        </p>
        <ScheduleForm :competition="comp" @saved="saved('Schedule saved.')" />

        <h3>In Discord</h3>
        <div class="flex flex-wrap items-center gap-2 my-2">
          <ThemeButton class="btn-utility" left-icon="material-symbols:how-to-reg" :disabled="busy" @click="queue('teams.board')">Post signup board</ThemeButton>
          <ThemeButton class="btn-utility" left-icon="material-symbols:leaderboard" :disabled="busy" @click="queue('teams.leaderboard')">Post leaderboard</ThemeButton>
        </div>

        <div class="flex flex-wrap items-center gap-2 my-2">
          <label for="event-type">Event</label>
          <select id="event-type" v-model="eventType">
            <option value="">Random type</option>
            <option v-for="t in data.eventTypes" :key="t.name" :value="t.name">{{ t.label }}</option>
          </select>
          <ThemeButton class="btn-positive" left-icon="material-symbols:play-arrow" :disabled="busy" @click="startEvent">Start event now</ThemeButton>
        </div>
        <details v-if="actions?.length" class="my-2">
          <summary>Recent requests</summary>
          <ul>
            <li v-for="a in actions" :key="a.id">{{ a.type }}: {{ a.status }}<template v-if="a.result"> ({{ a.result }})</template></li>
          </ul>
        </details>

        <h3>Teams</h3>
        <div class="overflow-x-auto my-2">
        <table class="w-full">
          <thead>
            <tr>
              <th class="w-1/12 min-w-fit">Team</th>
              <th class="w-1/12 min-w-fit">Points</th>
              <th class="w-1/12 min-w-fit">Members</th>
              <th class="w-full min-w-fit text-end">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="t in data.teams" :key="t.id">
              <td><span :style="{ color: hexColour(t.colour) }">■</span> {{ t.name }}</td>
              <td>{{ t.points }}</td>
              <td>{{ t.members }}</td>
              <td>
                <div class="flex justify-end gap-2">
                  <TeamForm :guild-id="guildId" :competition-id="comp.id" :team="t" @saved="saved('Team saved.')" />
                  <ThemeButton v-if="!t.members && !t.points" class="btn-negative" left-icon="material-symbols:delete" :disabled="busy" @click="removeTeam(t.id)">Remove</ThemeButton>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
        </div>
        <TeamForm :guild-id="guildId" :competition-id="comp.id" @saved="saved('Team added.')" />

        <h3>Top players</h3>
        <ol><li v-for="p in data.players" :key="`${p.userId}-${p.teamId}`">{{ p.displayName }}: {{ p.points }}</li></ol>

        <h3>End</h3>
        <ThemeButton class="btn-negative" left-icon="material-symbols:flag" :disabled="busy" @click="end">End competition</ThemeButton>
      </template>
    </div>
  </section>
</template>
