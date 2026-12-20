<script setup lang="ts">
/** Popup for adding a raid class, or editing `row` when given. */
import { CHECK_CHARACTERISTICS, type Modifiers } from '~~/server/database/raid-types';
import FormModal from '~/components/modals/templates/FormModal.vue';

const props = defineProps<{
  guildId: string;
  /** Where a new class goes in the list. */
  nextSort: number;
  row?: {
    id: number;
    name: string;
    description: string;
    colour: number;
    icon: string;
    image: string | null;
    modifiers: Modifiers;
    sort: number;
  };
}>();
const emit = defineEmits<{ saved: [] }>();

const noModifiers = Object.fromEntries(CHECK_CHARACTERISTICS.map((c) => [c, 0])) as Modifiers;

const values = computed(() => ({
  name: props.row?.name ?? '',
  description: props.row?.description ?? '',
  colour: hexColour(props.row?.colour ?? 0x5865f2),
  icon: props.row?.icon ?? '',
  image: props.row?.image ?? '',
  modifiers: { ...noModifiers, ...props.row?.modifiers },
  sort: props.row?.sort ?? props.nextSort,
}));

const save = (body: typeof values.value) => $fetch<unknown>(
  props.row ? `/api/admin/raid-classes/${props.row.id}` : `/api/admin/guilds/${props.guildId}/raid-classes`,
  { method: props.row ? 'PATCH' : 'POST', body },
);
</script>

<template>
  <FormModal
    v-slot="{ draft }"
    :button="row ? 'Edit' : 'Add class'"
    :button-class="row ? 'btn' : 'btn-positive'"
    :button-icon="row ? 'material-symbols:edit' : 'material-symbols:add'"
    :title="row ? `Edit ${row.name}` : 'Add a class'"
    :submit-label="row ? 'Save' : 'Add'"
    :values="values"
    :save="save"
    @saved="emit('saved')"
  >
    <label class="field">Name <input v-model="draft.name" required maxlength="40"></label>
    <label class="field">Description <textarea v-model="draft.description" rows="2" maxlength="300" /></label>

    <label class="field">Image link <input v-model="draft.image" maxlength="500" placeholder="https://… or upload below"></label>
    <ImageUpload
      :guild-id="guildId" label="Upload an image" :url="imageSrc(draft.image)" removable
      @uploaded="draft.image = $event" @removed="draft.image = ''"
    />

    <label class="field">
      Emoji
      <input v-model="draft.icon" maxlength="64">
      <small>Used where an image can't be shown, or when there is no image.</small>
    </label>

    <label class="field">Colour <input v-model="draft.colour" type="color"></label>

    <fieldset>
      <legend>Modifiers</legend>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <label v-for="s in CHECK_CHARACTERISTICS" :key="s" class="field capitalize">
          {{ s }} <input v-model.number="draft.modifiers[s]" type="number" min="-10" max="10">
        </label>
      </div>
    </fieldset>

    <label class="field">Order <input v-model.number="draft.sort" type="number" min="0"></label>
  </FormModal>
</template>
