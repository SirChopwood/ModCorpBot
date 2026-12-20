<script setup lang="ts">
/** Popup that adds many entries to an event type from a Google Sheet or CSV. */
import type { EventTypeInfo } from '~~/server/utils/admin-teams';
import FormModal from '~/components/modals/templates/FormModal.vue';
import ImportSourceFields from '~/components/modals/ImportSourceFields.vue';
import InfoModal from '~/components/modals/templates/InfoModal.vue';

const props = defineProps<{
  guildId: string;
  type: EventTypeInfo;
  /** Points for rows that don't give their own, until changed in the popup. */
  reward: number;
}>();

const emit = defineEmits<{ saved: [summary: string] }>();

type ImportResult = { added: number; skipped: number; errors: string[] };

const values = computed(() => ({ sheet: '', csv: '', reward: props.reward }));
const columns = computed(() => ['Author', 'Reward Points', ...props.type.fields.map((f) => f.label)]);
const hasListField = computed(() => props.type.fields.some((f) => f.type === 'list'));

let summary = '';

async function save(draft: typeof values.value) {
  const result = await $fetch<ImportResult>(`/api/admin/guilds/${props.guildId}/content/import`, {
    method: 'POST',
    body: { type: props.type.name, reward: draft.reward, ...importSource(draft) },
  });

  summary = [`Added ${result.added}. Skipped ${result.skipped}.`, ...result.errors].join(' ');

  // Nothing was added, so keep the popup open to fix the rows.
  if (!result.added) throw new Error(summary);
}
</script>

<template>
  <FormModal
    v-slot="{ draft }"
    button="Import"
    button-class="btn-utility"
    button-icon="material-symbols:upload"
    :title="`Import: ${type.label}`"
    submit-label="Import"
    :values="values"
    :save="save"
    @saved="emit('saved', summary)"
  >
    <p>
      The first row names the columns. Author and Reward Points are optional.
      <template v-if="hasListField">Use | between list values.</template>
    </p>

    <InfoModal button="Column headers" :title="`Column headers: ${type.label}`">
      <ul>
        <li v-for="column in columns" :key="column">{{ column }}</li>
      </ul>
    </InfoModal>

    <label class="field">
      Reward
      <input v-model.number="draft.reward" type="number" min="0" required>
      <small>Points for rows that don't give their own.</small>
    </label>

    <ImportSourceFields :draft="draft" />
  </FormModal>
</template>
