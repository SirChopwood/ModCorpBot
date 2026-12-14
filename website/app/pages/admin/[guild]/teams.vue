<script setup lang="ts">
definePageMeta({ middleware: 'auth' });

const guildId = useRoute().params.guild as string;

const { data, error, refresh } = await useFetch(`/api/admin/guilds/${guildId}/teams`);
const { data: actions, refresh: refreshActions } = await useFetch(`/api/admin/guilds/${guildId}/actions`);

const { message, busy, run } = useAction(async () => {
  await refresh();
  await refreshActions();
});

const comp = computed(() => data.value?.competition);
const newName = ref('');
const newTeam = reactive({ name: '', colour: '#5865f2' });
const eventType = ref('');

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const checked = (e: Event) => (e.target as HTMLInputElement).checked;

const create = () => run(
  () => $fetch(`/api/admin/guilds/${guildId}/competition`, { method: 'POST', body: { name: newName.value } }),
  'Competition started.',
);

const patch = (body: Record<string, unknown>, done = 'Saved.') => run(
  () => $fetch(`/api/admin/competitions/${comp.value!.id}`, { method: 'PATCH', body }),
  done,
);

/** Minutes after midnight as "04:00", for a time input. Empty when not set. */
function toTime(minutes: number | null) {
  if (minutes === null) return '';
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** "04:00" from a time input as minutes after midnight, or null when empty. */
function fromTime(value: string) {
  if (!value) return null;
  const [h = 0, m = 0] = value.split(':').map(Number);
  return h * 60 + m;
}

function saveSchedule(e: Event) {
  const form = e.target as HTMLFormElement;
  patch({
    eventInterval: Number(form.interval.value),
    eventJitter: Number(form.jitter.value),
    quietStart: fromTime(form.quietStart.value),
    quietEnd: fromTime(form.quietEnd.value),
  });
}

function end() {
  const sure = confirm('End this competition? Scores are kept, but no more points can be earned.');
  if (sure) patch({ end: true }, 'Competition ended.');
}

const addTeam = () => run(async () => {
  await $fetch(`/api/admin/competitions/${comp.value!.id}/teams`, { method: 'POST', body: newTeam });
  newTeam.name = '';
}, 'Team added.');

const saveTeam = (id: number, body: Record<string, unknown>) => run(
  () => $fetch(`/api/admin/teams/${id}`, { method: 'PATCH', body }),
  'Team saved.',
);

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

      <form @submit.prevent="saveSchedule">
        <label for="interval">Every (minutes)</label>
        <input id="interval" name="interval" type="number" min="1" :value="comp.eventInterval">
        <label for="jitter">Plus up to (minutes, random)</label>
        <input id="jitter" name="jitter" type="number" min="0" :value="comp.eventJitter">

        <fieldset>
          <legend>Quiet hours (UTC)</legend>
          <p><small>No automatic events start between these times. Leave both empty to allow events at any time.</small></p>
          <label for="quietStart">From</label>
          <input id="quietStart" name="quietStart" type="time" :value="toTime(comp.quietStart)">
          <label for="quietEnd">Until</label>
          <input id="quietEnd" name="quietEnd" type="time" :value="toTime(comp.quietEnd)">
        </fieldset>

        <button type="submit" :disabled="busy">Save schedule</button>
      </form>

      <h3>In Discord</h3>
      <button type="button" :disabled="busy" @click="queue('teams.board')">Post signup board</button>
      <button type="button" :disabled="busy" @click="queue('teams.leaderboard')">Post leaderboard</button>

      <label for="event-type">Event</label>
      <select id="event-type" v-model="eventType">
        <option value="">Random type</option>
        <option v-for="t in data.eventTypes" :key="t.name" :value="t.name">{{ t.label }}</option>
      </select>
      <button type="button" :disabled="busy" @click="startEvent">Start event now</button>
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
            <td><span :style="{ color: hex(t.colour) }">■</span> {{ t.name }}</td>
            <td>{{ t.points }}</td>
            <td>{{ t.members }}</td>
            <td>
              <details class="ml-auto w-fit">
                <summary class="btn list-none ml-auto">Edit</summary>
                <form @submit.prevent="saveTeam(t.id, formValues($event))" class="flex flex-col">
                  <div>
                    <label :for="`n${t.id}`">Name</label>
                    <input :id="`n${t.id}`" name="name" :value="t.name">
                  </div>
                  <div>
                    <label :for="`c${t.id}`">Colour</label>
                    <input :id="`c${t.id}`" name="colour" type="color" :value="hex(t.colour)">
                  </div>
                  <div>
                    <label :for="`r${t.id}`">Role ID</label>
                    <input :id="`r${t.id}`" name="roleId" :value="t.roleId ?? ''" inputmode="numeric">
                  </div>
                  <div>
                    <label :for="`ch${t.id}`">Team channel ID (events run here)</label>
                    <input :id="`ch${t.id}`" name="channelId" :value="t.channelId ?? ''" inputmode="numeric">
                  </div>
                  <ImageUpload
                      :guild-id="guildId" label="Large image (overlays, web)" :url="t.imageLarge"
                      @uploaded="saveTeam(t.id, { imageLarge: $event })"
                  />
                  <ImageUpload
                      :guild-id="guildId" label="Small image (Discord)" :url="t.imageSmall"
                      @uploaded="saveTeam(t.id, { imageSmall: $event })"
                  />
                  <button type="submit" :disabled="busy" class="btn">Save</button>
                </form>
                <button v-if="!t.members && !t.points" type="button" @click="removeTeam(t.id)" class="btn-negative">Remove team</button>
              </details>
            </td>
          </tr>
        </tbody>
      </table>
      <form @submit.prevent="addTeam">
        <label for="team-name">New team</label>
        <input id="team-name" v-model="newTeam.name" required maxlength="50">
        <label for="team-colour">Colour</label>
        <input id="team-colour" v-model="newTeam.colour" type="color">
        <button type="submit" :disabled="busy">Add team</button>
      </form>

      <h3>Top players</h3>
      <ol><li v-for="p in data.players" :key="`${p.userId}-${p.teamId}`">{{ p.displayName }}: {{ p.points }}</li></ol>

      <h3>End</h3>
      <button type="button" :disabled="busy" @click="end">End competition</button>
    </template>
  </section>
</template>
