<script setup lang="ts">
/** Popup for adding an entry to an event type, or editing `row` when given. */
import type { EventTypeInfo } from '~~/server/utils/admin-teams';
import FormModal from '~/components/modals/templates/FormModal.vue';

const props = defineProps<{
  guildId: string;
  type: EventTypeInfo;
  row?: { id: number; data: Record<string, unknown>; reward: number; credit: string | null };
  /** Points a new entry starts with. */
  reward?: number;
}>();

/** `points` is the reward it was saved with. */
const emit = defineEmits<{ saved: [points: number] }>();

const values = computed(() => ({
  reward: props.row?.reward ?? props.reward ?? 1,
  credit: props.row?.credit ?? '',
  data: Object.fromEntries(props.type.fields.map((f) => [f.key, contentText(props.row?.data[f.key])])) as Record<string, string>,
}));

let savedReward = 0;

async function save(draft: typeof values.value) {
  if (props.row) {
    await $fetch(`/api/admin/content/${props.row.id}`, { method: 'PATCH', body: draft });
  } else {
    await $fetch(`/api/admin/guilds/${props.guildId}/content`, { method: 'POST', body: { type: props.type.name, ...draft } });
  }

  savedReward = draft.reward;
}
</script>

<template>
  <FormModal
    v-slot="{ draft }"
    :button="row ? 'Edit' : 'Add one'"
    :button-class="row ? 'btn' : 'btn-positive'"
    :button-icon="row ? 'material-symbols:edit' : 'material-symbols:add'"
    :title="`${row ? 'Edit' : 'Add'}: ${type.label}`"
    :submit-label="row ? 'Save' : 'Add'"
    :values="values"
    :save="save"
    @saved="emit('saved', savedReward)"
  >
    <label class="field">
      Reward
      <input v-model.number="draft.reward" type="number" min="0" required>
      <small>Number of points to award completing this event.</small>
    </label>

    <template v-for="f in type.fields" :key="f.key">
      <label class="field">
        <span>{{ f.label }}<template v-if="f.type === 'list'"> (separate with |)</template></span>
        <textarea v-if="f.type === 'textarea'" v-model="draft.data[f.key]" :required="f.required" rows="3" />
        <input
          v-else
          v-model="draft.data[f.key]"
          :required="f.required"
          :placeholder="f.type === 'image' ? 'https://… or upload below' : undefined"
        >
        <small v-if="f.help">{{ f.help }}</small>
      </label>

      <ImageUpload
        v-if="f.type === 'image'"
        :guild-id="guildId" :label="`Upload ${f.label.toLowerCase()}`" :url="imageSrc(draft.data[f.key])" removable
        @uploaded="draft.data[f.key] = $event" @removed="draft.data[f.key] = ''"
      />
    </template>

    <label class="field">
      Author
      <input v-model="draft.credit" maxlength="80">
      <small>Shown in small text on the event message.</small>
    </label>
  </FormModal>
</template>
