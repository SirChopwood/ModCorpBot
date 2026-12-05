<script setup lang="ts">
definePageMeta({ middleware: 'auth' });

const guildId = useRoute().params.guild as string;
const type = ref('');

const { data, error, refresh } = await useFetch(`/api/admin/guilds/${guildId}/content`, { query: { type } });
const { message, busy, run } = useAction(refresh);

const current = computed(() => data.value?.eventTypes.find((t) => t.name === type.value));

// Pick the first event type once the list has loaded.
watchEffect(() => {
  const first = data.value?.eventTypes[0];
  if (!type.value && first) type.value = first.name;
});

const draft = reactive<Record<string, string>>({});
const reward = ref(10);
const credit = ref('');
const csv = ref('');
const sheet = ref('');

/** The header row an import needs for the current type. */
const importHeader = computed(() => {
  const labels = current.value?.fields.map((f) => f.label) ?? [];
  return ['Author', 'Reward Points', ...labels].join(',');
});

const hasListField = computed(() => current.value?.fields.some((f) => f.type === 'list') ?? false);

function show(value: unknown) {
  return Array.isArray(value) ? value.join(' | ') : String(value ?? '');
}

function lastUsed(at: string | Date | null) {
  return at ? new Date(at).toLocaleString() : 'Never';
}

const add = () => run(async () => {
  await $fetch(`/api/admin/guilds/${guildId}/content`, {
    method: 'POST',
    body: { type: type.value, data: { ...draft }, reward: reward.value, credit: credit.value },
  });

  for (const key of Object.keys(draft)) draft[key] = '';
  credit.value = '';
}, 'Added.');

const remove = (id: number) => run(
  () => $fetch(`/api/admin/content/${id}`, { method: 'DELETE' }),
  'Deleted.',
);

/** Starts an event with this entry now, through the bot (it picks it up within a few seconds). */
const runNow = (id: number) => run(
  () => $fetch(`/api/admin/guilds/${guildId}/actions`, { method: 'POST', body: { type: 'teams.event', payload: { contentId: id } } }),
  'Sent to the bot. The event starts in Discord within a few seconds.',
);

type ImportResult = { added: number; skipped: number; errors: string[] };

const importRows = (source: { csv: string } | { sheet: string }) => run(
  () => $fetch<ImportResult>(`/api/admin/guilds/${guildId}/content/import`, {
    method: 'POST',
    body: { type: type.value, reward: reward.value, ...source },
  }),
  (r) => {
    const summary = `Added ${r.added}. Skipped ${r.skipped}.`;
    return r.errors.length ? `${summary} ${r.errors.join(' ')}` : summary;
  },
);

async function onCsvFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (file) csv.value = await file.text();
}
</script>

<template>
  <section>
    <p><NuxtLink :to="`/admin/${guildId}/teams`">← Teams</NuxtLink></p>
    <h1>Event content</h1>

    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>
    <p v-if="message" role="status">{{ message }}</p>

    <template v-if="data">
      <p v-if="!data.eventTypes.length">
        The bot has not reported any event types yet. Start it with the teams module turned on.
      </p>

      <label for="type">Event type</label>
      <select id="type" v-model="type">
        <option v-for="t in data.eventTypes" :key="t.name" :value="t.name">{{ t.label }}</option>
      </select>

      <template v-if="current">
        <p>{{ current.description }}</p>

        <label for="reward">Points for new content</label>
        <input id="reward" v-model.number="reward" type="number" min="0">

        <!-- ───── Add one ───── -->
        <h2>Add one</h2>
        <form @submit.prevent="add">
          <div v-for="f in current.fields" :key="f.key">
            <label :for="`f-${f.key}`">
              {{ f.label }}<template v-if="f.type === 'list'"> (separate with |)</template>
            </label>

            <template v-if="f.type === 'image'">
              <input :id="`f-${f.key}`" v-model="draft[f.key]" type="text" placeholder="https://… or upload below" :required="f.required">
              <ImageUpload :guild-id="guildId" :label="`Upload ${f.label.toLowerCase()}`" @uploaded="draft[f.key] = $event" />
            </template>
            <textarea v-else-if="f.type === 'textarea'" :id="`f-${f.key}`" v-model="draft[f.key]" :required="f.required" />
            <input v-else :id="`f-${f.key}`" v-model="draft[f.key]" :required="f.required">

            <small v-if="f.help">{{ f.help }}</small>
          </div>

          <label for="credit">Author</label>
          <input id="credit" v-model="credit" maxlength="80">
          <small>Shown in small text on the event message.</small>

          <button type="submit" :disabled="busy">Add</button>
        </form>

        <!-- ───── Import ───── -->
        <h2>Import</h2>
        <p>
          First row names the columns: <code>{{ importHeader }}</code>.
          Author and Reward Points are optional; empty cells use the points above.
          <template v-if="hasListField">Use | between list values.</template>
        </p>

        <form @submit.prevent="importRows({ sheet })">
          <label for="sheet">Google Sheet link (shared as "Anyone with the link can view")</label>
          <input id="sheet" v-model="sheet" type="url" required>
          <button type="submit" :disabled="busy">Import sheet</button>
        </form>

        <form @submit.prevent="importRows({ csv })">
          <label for="csv-file">CSV file</label>
          <input id="csv-file" type="file" accept=".csv,text/csv" @change="onCsvFile">

          <label for="csv">or paste CSV</label>
          <textarea id="csv" v-model="csv" rows="6" />

          <button type="submit" :disabled="busy || !csv">Import CSV</button>
        </form>

        <!-- ───── Existing content ───── -->
        <h2>{{ data.content.length }} items</h2>
        <p>
          <strong>Used</strong> counts finished events.
          <strong>Success</strong> is the share of answers that were right.
        </p>

        <table>
          <thead>
            <tr>
              <th>Author</th>
              <th v-for="f in current.fields" :key="f.key">{{ f.label }}</th>
              <th>Points</th>
              <th>Used</th>
              <th>Success</th>
              <th>Last used</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in data.content" :key="c.id">
              <td>{{ c.credit ?? '' }}</td>
              <td v-for="f in current.fields" :key="f.key">{{ show(c.data[f.key]) }}</td>
              <td>{{ c.reward }}</td>
              <td>{{ c.uses }}</td>
              <td :title="`${c.answered} answers`">{{ c.successRate === null ? '–' : `${c.successRate}%` }}</td>
              <td>{{ lastUsed(c.lastUsedAt) }}</td>
              <td>
                <button type="button" :disabled="busy" @click="runNow(c.id)">Run now</button>
                <button type="button" :disabled="busy" @click="remove(c.id)">Delete</button>
              </td>
            </tr>
          </tbody>
        </table>
      </template>
    </template>
  </section>
</template>
