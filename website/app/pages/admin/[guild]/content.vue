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
const reward = ref(1);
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
        <h2>Add one</h2>
        <form @submit.prevent="add" class="bg-neutral-900 p-2 flex flex-col gap-4 w-fit border border-neutral-700">
          <div class="flex items-center gap-2">
            <div class="flex flex-col w-full max-w-64">
              <label for="reward" class="block w-full max-w-64">Reward</label>
              <small>Number of points to award completing this event.</small>
            </div>
            <input id="reward" v-model.number="reward" type="number" min="0">
          </div>

          <div v-for="f in current.fields" :key="f.key" class="flex items-center gap-2">
            <div class="flex flex-col w-full max-w-64">
              <label :for="`f-${f.key}`" class="block w-full max-w-64">
                {{ f.label }}<template v-if="f.type === 'list'"> (separate with |)</template>
              </label>
              <small v-if="f.help">{{ f.help }}</small>
            </div>

            <div v-if="f.type === 'image'" class="flex flex-row">
              <input :id="`f-${f.key}`" v-model="draft[f.key]" type="text" placeholder="https://… or upload below" :required="f.required" class="w-full">
              <ImageUpload :guild-id="guildId" :label="`Upload ${f.label.toLowerCase()}`" @uploaded="draft[f.key] = $event" />
            </div>

            <textarea v-else-if="f.type === 'textarea'" :id="`f-${f.key}`" v-model="draft[f.key]" :required="f.required" class="w-full"/>

            <input v-else :id="`f-${f.key}`" v-model="draft[f.key]" :required="f.required" class="w-full">
            </div>

          <div class="flex items-center gap-2">
            <div class="flex flex-col w-full max-w-64">
              <label for="credit">Author</label>
              <small>Shown in small text on the event message.</small>
            </div>
            <input id="credit" v-model="credit" maxlength="80" class="w-full">
          </div>

          <button type="submit" :disabled="busy" class="btn">Add</button>
        </form>

        <h2>Import</h2>
        <details>
          <summary>Show Column Headers</summary>
          <div>
            First row names the columns:
            <ul>
              <li v-for="col of importHeader.split(',')">
                {{col}}
              </li>
            </ul>
          </div>
        </details>

        Author and Reward Points are optional; empty cells use the points above.
        <template v-if="hasListField">Use | between list values.</template>
        <div class="bg-neutral-900 p-2 flex flex-col gap-4 w-fit border border-neutral-700">
          <form @submit.prevent="importRows({ sheet })" class="flex gap-4">
            <div class="flex flex-col w-full max-w-64">
              <label for="sheet" class="flex flex-col w-full max-w-64 h-fit">
                Google Sheet link
              </label>
              <small>Shared as "Anyone with the link can view"</small>
            </div>
            <input id="sheet" v-model="sheet" type="url" required>
            <button type="submit" :disabled="busy" class="btn">Import sheet</button>
          </form>

          <form @submit.prevent="importRows({ csv })" class="flex gap-4" >
            <label for="csv-file" class="flex flex-col w-full max-w-64 h-fit">CSV file</label>
            <input id="csv-file" type="file" accept=".csv,text/csv" @change="onCsvFile">
            <button type="submit" :disabled="busy || !csv" class="btn">Import CSV</button>
          </form>

          <form @submit.prevent="importRows({ csv })" class="flex gap-4 items-center">
            <label for="csv" class="flex flex-col w-full max-w-64 h-fit">Paste CSV</label>
            <textarea id="csv" v-model="csv" rows="6" />
            <button type="submit" :disabled="busy || !csv" class="btn">Import CSV</button>
          </form>
        </div>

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
              <th class="text-end">Actions</th>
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
              <td class="flex gap-4">
                <button type="button" :disabled="busy" @click="runNow(c.id)" class="btn-positive">Run now</button>
                <button type="button" :disabled="busy" @click="remove(c.id)" class="btn-negative">Delete</button>
              </td>
            </tr>
          </tbody>
        </table>
      </template>
    </template>
  </section>
</template>
