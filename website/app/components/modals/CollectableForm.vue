<script setup lang="ts">
/** Popup for adding an achievement or item, or editing `row` when given. */
import FormModal from '~/components/modals/templates/FormModal.vue';

const props = defineProps<{ kind: 'achievements' | 'items'; guildId: string; row?: Collectable }>();
const emit = defineEmits<{ saved: [] }>();

const rarities = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

const values = computed(() => ({
  name: props.row?.name ?? '',
  description: props.row?.description ?? '',
  /** An emoji or an uploaded image's key. */
  icon: props.row?.icon ?? '',
  ...(props.kind === 'items' && { rarity: props.row?.rarity ?? 'common' }),
}));

/** The emoji box stays empty while an uploaded image is the icon. */
const emojiValue = (icon: string) => (imageSrc(icon) ? '' : icon);

const save = (body: typeof values.value) => $fetch<unknown>(
  props.row ? `/api/admin/${props.kind}/${props.row.id}` : `/api/admin/${props.kind}`,
  { method: props.row ? 'PATCH' : 'POST', query: { guild: props.guildId }, body },
);
</script>

<template>
  <FormModal
    v-slot="{ draft }"
    :button="row ? 'Edit' : `Add ${kind === 'items' ? 'item' : 'achievement'}`"
    :button-class="row ? 'btn' : 'btn-positive'"
    :button-icon="row ? 'material-symbols:edit' : 'material-symbols:add'"
    :title="row ? `Edit ${row.name}` : `Add ${kind === 'items' ? 'an item' : 'an achievement'}`"
    :submit-label="row ? 'Save' : 'Add'"
    :values="values"
    :save="save"
    @saved="emit('saved')"
  >
    <label class="field">Name <input v-model="draft.name" required maxlength="80"></label>
    <label class="field">Description <input v-model="draft.description" maxlength="300"></label>

    <label v-if="kind === 'items'" class="field">
      Rarity
      <select v-model="draft.rarity">
        <option v-for="r in rarities" :key="r">{{ r }}</option>
      </select>
    </label>

    <label class="field">
      Emoji
      <input :value="emojiValue(draft.icon)" maxlength="200" @input="draft.icon = ($event.target as HTMLInputElement).value">
      <small v-if="imageSrc(draft.icon)">Typing an emoji replaces the image below.</small>
    </label>

    <ImageUpload
      :guild-id="guildId" label="Or an image" :url="imageSrc(draft.icon)" removable
      @uploaded="draft.icon = $event" @removed="draft.icon = ''"
    />
  </FormModal>
</template>
