<script setup lang="ts">
import ThemeButton from '~/components/generic/ThemeButton.vue';
import EventContentForm from '~/components/modals/EventContentForm.vue';
import EventContentImport from '~/components/modals/EventContentImport.vue';

definePageMeta({ middleware: 'auth' });

const guildId = useRoute().params.guild as string;
const type = ref('');

const { data, error, refresh } = await useFetch(`/api/admin/guilds/${guildId}/content`, { query: { type } });
const { message, busy, run, saved } = useAction(refresh);

const current = computed(() => data.value?.eventTypes.find((t) => t.name === type.value));

// Pick the first event type once the list has loaded.
watchEffect(() => {
  const first = data.value?.eventTypes[0];
  if (!type.value && first) type.value = first.name;
});

/** Points for the next entry. Kept from the last one added, as a batch often shares them. */
const reward = ref(1);

function lastUsed(at: string | Date | null) {
  return at ? new Date(at).toLocaleString() : 'Never';
}

function onAdded(points: number) {
  reward.value = points;
  saved('Added.');
}

const remove = (id: number) => run(
  () => $fetch(`/api/admin/content/${id}`, { method: 'DELETE' }),
  'Deleted.',
);

/** Starts an event with this entry now, through the bot (it picks it up within a few seconds). */
const runNow = (id: number) => run(
  () => $fetch(`/api/admin/guilds/${guildId}/actions`, { method: 'POST', body: { type: 'teams.event', payload: { contentId: id } } }),
  'Sent to the bot. The event starts in Discord within a few seconds.',
);

useSeoMeta({
  title: 'Event content - ModCorp',
  ogTitle: 'Event content - ModCorp',
});
</script>

<template>
  <section>
    <h1>Event content</h1>
    <div class="page-centered">

      <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>
      <p v-if="message" role="status">{{ message }}</p>

      <template v-if="data">
        <p v-if="!data.eventTypes.length">
          The bot has not reported any event types yet. Start it with the teams module turned on.
        </p>

        <div class="flex flex-wrap items-center gap-2">
          <label for="type">Event type</label>
          <select id="type" v-model="type">
            <option v-for="t in data.eventTypes" :key="t.name" :value="t.name">{{ t.label }}</option>
          </select>
        </div>

        <template v-if="current">
          <p>{{ current.description }}</p>

          <div class="flex gap-2">
            <EventContentForm :guild-id="guildId" :type="current" :reward="reward" @saved="onAdded" />

            <EventContentImport :guild-id="guildId" :type="current" :reward="reward" @saved="saved" />
          </div>

          <h2>{{ data.content.length }} items</h2>
          <p>
            <strong>Used</strong> counts finished events.
            <strong>Success</strong> is the share of answers that were right.
          </p>

          <div class="overflow-x-auto my-2">
          <table class="w-full">
            <thead>
              <tr>
                <th>Author</th>
                <th v-for="f in current.fields" :key="f.key">{{ f.label }}</th>
                <th>Points</th>
                <th>Used</th>
                <th>Success</th>
                <th>Last used</th>
                <th class="text-end">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in data.content" :key="c.id">
                <td>{{ c.credit ?? '' }}</td>
                <td v-for="f in current.fields" :key="f.key">{{ contentText(c.data[f.key]) }}</td>
                <td>{{ c.reward }}</td>
                <td>{{ c.uses }}</td>
                <td :title="`${c.answered} answers`">{{ c.successRate === null ? '–' : `${c.successRate}%` }}</td>
                <td>{{ lastUsed(c.lastUsedAt) }}</td>
                <td>
                  <div class="flex justify-end gap-2">
                    <ThemeButton class="btn-positive" left-icon="material-symbols:play-arrow" :disabled="busy" @click="runNow(c.id)">Run now</ThemeButton>
                    <EventContentForm :guild-id="guildId" :type="current" :row="c" @saved="saved('Saved.')" />
                    <ThemeButton class="btn-negative" left-icon="material-symbols:delete" :disabled="busy" @click="remove(c.id)">Delete</ThemeButton>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
          </div>
        </template>
      </template>
    </div>
  </section>
</template>
