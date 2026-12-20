<script setup lang="ts">
/** Popup for when a competition's automatic events run. */
import FormModal from '~/components/modals/templates/FormModal.vue';

const props = defineProps<{
  competition: {
    id: number;
    eventInterval: number;
    eventJitter: number;
    quietStart: number | null;
    quietEnd: number | null;
  };
}>();

const emit = defineEmits<{ saved: [] }>();

const values = computed(() => ({
  interval: props.competition.eventInterval,
  jitter: props.competition.eventJitter,
  quietStart: toTime(props.competition.quietStart),
  quietEnd: toTime(props.competition.quietEnd),
}));

const save = (draft: typeof values.value) => $fetch<unknown>(`/api/admin/competitions/${props.competition.id}`, {
  method: 'PATCH',
  body: {
    eventInterval: Number(draft.interval),
    eventJitter: Number(draft.jitter),
    quietStart: fromTime(draft.quietStart),
    quietEnd: fromTime(draft.quietEnd),
  },
});
</script>

<template>
  <FormModal
    v-slot="{ draft }"
    button="Edit schedule"
    button-icon="material-symbols:schedule"
    title="Automatic event schedule"
    :values="values"
    :save="save"
    @saved="emit('saved')"
  >
    <label class="field">Every (minutes) <input v-model="draft.interval" type="number" min="1" required></label>
    <label class="field">Plus up to (minutes, random) <input v-model="draft.jitter" type="number" min="0" required></label>

    <fieldset>
      <legend>Quiet hours (UTC)</legend>
      <p><small>No automatic events start between these times. Leave both empty to allow events at any time.</small></p>
      <div class="grid grid-cols-2 gap-2">
        <label class="field">From <input v-model="draft.quietStart" type="time"></label>
        <label class="field">Until <input v-model="draft.quietEnd" type="time"></label>
      </div>
    </fieldset>
  </FormModal>
</template>
