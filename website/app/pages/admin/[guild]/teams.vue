<script setup lang="ts">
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
</script>

<template>
  <section>
    <teleport v-if="data && comp" to="#nav-sub" defer>
      <NuxtLink :to="`/competition/${comp.id}`">Public page</NuxtLink>
      <NuxtLink :to="`/admin/${guildId}/content`" v-if="data.canContent">Event content</NuxtLink>
      <NuxtLink :to="`/admin/${guildId}/overlays`">Overlay links</NuxtLink>
    </teleport>

    <h1>Teams</h1>
    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>
    <p v-if="message" role="status">{{ message }}</p>

    <template v-if="data && !comp">
      <h2>Start a competition</h2>
      <form @submit.prevent="create">
        <label for="comp-name">Name</label>
        <input id="comp-name" v-model="newName" required maxlength="80">
        <button type="submit" :disabled="busy">Start</button>
      </form>
    </template>

    <template v-if="data && comp">
      <h2>{{ comp.name }}</h2>

      <h3>Settings</h3>
      <label>
        <input type="checkbox" :checked="comp.signupsOpen" @change="patch({ signupsOpen: checked($event) })">
        Signups open
      </label>
      <label>
        <input type="checkbox" :checked="comp.autoEvents" @change="patch({ autoEvents: checked($event) })">
        Run events automatically
      </label>

      <p>
        Automatic events: every {{ comp.eventInterval }} minutes, plus up to {{ comp.eventJitter }} at random.
        <template v-if="comp.quietStart !== null && comp.quietEnd !== null">
          None start between {{ toTime(comp.quietStart) }} and {{ toTime(comp.quietEnd) }} UTC.
        </template>
      </p>
      <ScheduleForm :competition="comp" @saved="saved('Schedule saved.')" />

      <h3>In Discord</h3>
      <button type="button" :disabled="busy" @click="queue('teams.board')" class="btn">Post signup board</button>
      <button type="button" :disabled="busy" @click="queue('teams.leaderboard')" class="btn">Post leaderboard</button>

      <label for="event-type">Event</label>
      <select id="event-type" v-model="eventType">
        <option value="">Random type</option>
        <option v-for="t in data.eventTypes" :key="t.name" :value="t.name">{{ t.label }}</option>
      </select>
      <button type="button" :disabled="busy" @click="startEvent" class="btn">Start event now</button>
      <details v-if="actions?.length">
        <summary>Recent requests</summary>
        <ul>
          <li v-for="a in actions" :key="a.id">{{ a.type }}: {{ a.status }}<template v-if="a.result"> ({{ a.result }})</template></li>
        </ul>
      </details>

      <h3>Teams</h3>
      <table class="w-full table-fixed border-neutral-900">
        <thead class="stripes text-primary">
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
                <button v-if="!t.members && !t.points" type="button" :disabled="busy" @click="removeTeam(t.id)" class="btn-negative">Remove</button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <TeamForm :guild-id="guildId" :competition-id="comp.id" @saved="saved('Team added.')" />

      <h3>Top players</h3>
      <ol><li v-for="p in data.players" :key="`${p.userId}-${p.teamId}`">{{ p.displayName }}: {{ p.points }}</li></ol>

      <h3>End</h3>
      <button type="button" :disabled="busy" @click="end" class="btn-negative">End competition</button>
    </template>
  </section>
</template>
