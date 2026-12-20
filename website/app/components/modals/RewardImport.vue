<script setup lang="ts">
/** Popup that gives achievements and items to many people from a Google Sheet or CSV. */
import FormModal from '~/components/modals/templates/FormModal.vue';
import ImportSourceFields from '~/components/modals/ImportSourceFields.vue';
import InfoModal from '~/components/modals/templates/InfoModal.vue';

const props = defineProps<{ guildId: string }>();

type Named = { id: number; name: string };
type ImportResult = {
  imported: boolean;
  people: number;
  newPeople: number;
  achievements: number;
  alreadyHad: number;
  items: number;
  errors: string[];
  warnings: string[];
};

const query = { guild: props.guildId };
const { data: achievements, refresh: refreshAchievements } = await useFetch<Named[]>('/api/admin/achievements', { query });
const { data: items, refresh: refreshItems } = await useFetch<Named[]>('/api/admin/items', { query });

/** `fallback` is the reward for rows that name none, as `kind:id`. */
const blank = { fallback: '', date: '', sheet: '', csv: '' };
const errors = ref<string[]>([]);
const message = ref('');

/** Rewards can be added further up the page, so reload them each time the popup opens. */
function onOpened() {
  errors.value = [];
  message.value = '';
  refreshAchievements();
  refreshItems();
}

function describe(r: ImportResult) {
  return [
    `${r.people} people (${r.newPeople} new)`,
    `${r.achievements} achievements (${r.alreadyHad} already owned, skipped)`,
    `${r.items} items`,
  ].join(', ');
}

/** Lists any problems and throws, so the popup stays open to fix them. */
function stopOnErrors(result: ImportResult) {
  if (!result.errors.length) return;

  errors.value = result.errors;
  throw new Error('Nothing was imported. Fix these rows and try again.');
}

/** Checks the rows first, then imports them once the totals are confirmed. */
async function importRows(draft: typeof blank) {
  errors.value = [];

  const source = importSource(draft);
  const [kind, id] = draft.fallback.split(':');
  const send = (dryRun: boolean) => $fetch<ImportResult>('/api/admin/profiles/import', {
    method: 'POST',
    query,
    body: { ...source, dryRun, date: draft.date, fallback: id ? { kind, id: Number(id) } : null },
  });

  const check = await send(true);
  stopOnErrors(check);

  const question = [
    `Import ${describe(check)}?`,
    ...check.warnings,
    ...(check.items ? ['Items add to what people already have, so importing the same rows twice doubles them.'] : []),
  ];
  if (!confirm(question.join('\n\n'))) throw new Error('Nothing was imported.');

  const result = await send(false);
  stopOnErrors(result);
  message.value = `Imported ${describe(result)}.`;
}
</script>

<template>
  <div>
    <p v-if="message" role="status">{{ message }}</p>

    <FormModal
      v-slot="{ draft }"
      button="Import from a sheet or CSV"
      button-class="btn-utility"
      button-icon="material-symbols:upload"
      title="Import achievements and items"
      submit-label="Check and import"
      :values="blank"
      :save="importRows"
      @opened="onOpened"
    >
      <p>The first row names the columns. A plain list of Discord IDs works too: choose the reward for everyone below.</p>

      <InfoModal button="Column headers" title="Column headers">
        <p>The first row names the columns:</p>
        <ul>
          <li>Discord ID (format this column as plain text, or the spreadsheet will round the IDs)</li>
          <li>Achievement: its name or #number. Use | between several.</li>
          <li>Item: its name or #number. Use | between several.</li>
          <li>Quantity: how many of each item (optional, default 1)</li>
          <li>Name: used for people the bot has not met yet (optional)</li>
          <li>Date: when the achievement was earned, as YYYY-MM-DD (optional)</li>
        </ul>
      </InfoModal>

      <label class="field">
        Reward for everyone
        <select v-model="draft.fallback">
          <option value="">None</option>
          <optgroup label="Achievements">
            <option v-for="a in achievements" :key="a.id" :value="`achievements:${a.id}`">{{ a.name }}</option>
          </optgroup>
          <optgroup label="Items">
            <option v-for="i in items" :key="i.id" :value="`items:${i.id}`">{{ i.name }}</option>
          </optgroup>
        </select>
        <small>Given to rows that name no achievement or item.</small>
      </label>

      <label class="field">
        Earned on
        <input v-model="draft.date" type="date">
        <small>For achievements without a date. Empty means today.</small>
      </label>

      <ImportSourceFields :draft="draft" />

      <ul v-if="errors.length" role="alert" class="text-red-400">
        <li v-for="e in errors" :key="e">{{ e }}</li>
      </ul>
    </FormModal>
  </div>
</template>
