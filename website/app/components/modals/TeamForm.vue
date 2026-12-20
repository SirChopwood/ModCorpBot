<script setup lang="ts">
/** Popup for adding a team to a competition, or editing `team` when given. */
import FormModal from '~/components/modals/templates/FormModal.vue';

const props = defineProps<{
  guildId: string;
  competitionId: number;
  team?: {
    id: number;
    name: string;
    colour: number;
    roleId: string | null;
    channelId: string | null;
    imageLarge: string | null;
    imageSmall: string | null;
  };
}>();
const emit = defineEmits<{ saved: [] }>();

type TeamDraft = {
  name: string;
  colour: string;
  roleId: string;
  channelId: string;
  /** A new upload's key, or null to remove the image. Missing while unchanged: `team` has full URLs, which can't be saved. */
  imageLarge?: string | null;
  imageSmall?: string | null;
};

const values = computed<TeamDraft>(() => ({
  name: props.team?.name ?? '',
  colour: hexColour(props.team?.colour ?? 0x5865f2),
  roleId: props.team?.roleId ?? '',
  channelId: props.team?.channelId ?? '',
}));

/** The image to show: the one just uploaded or removed, otherwise the team's current one. */
function preview(draft: TeamDraft, field: 'imageLarge' | 'imageSmall') {
  return draft[field] === undefined ? props.team?.[field] : imageSrc(draft[field]);
}

const save = (body: TeamDraft) => $fetch<unknown>(
  props.team ? `/api/admin/teams/${props.team.id}` : `/api/admin/competitions/${props.competitionId}/teams`,
  { method: props.team ? 'PATCH' : 'POST', body },
);
</script>

<template>
  <FormModal
    v-slot="{ draft }"
    :button="team ? 'Edit' : 'Add team'"
    :button-class="team ? 'btn' : 'btn-positive'"
    :button-icon="team ? 'material-symbols:edit' : 'material-symbols:add'"
    :title="team ? `Edit ${team.name}` : 'Add a team'"
    :submit-label="team ? 'Save' : 'Add'"
    :values="values"
    :save="save"
    @saved="emit('saved')"
  >
    <label class="field">Name <input v-model="draft.name" required maxlength="50"></label>
    <label class="field">Colour <input v-model="draft.colour" type="color"></label>
    <label class="field">Role ID <input v-model="draft.roleId" inputmode="numeric"></label>
    <label class="field">Team channel ID (events run here) <input v-model="draft.channelId" inputmode="numeric"></label>

    <ImageUpload
      :guild-id="guildId" label="Large image (overlays, web)" :url="preview(draft, 'imageLarge')" removable
      @uploaded="draft.imageLarge = $event" @removed="draft.imageLarge = null"
    />
    <ImageUpload
      :guild-id="guildId" label="Small image (Discord)" :url="preview(draft, 'imageSmall')" removable
      @uploaded="draft.imageSmall = $event" @removed="draft.imageSmall = null"
    />
  </FormModal>
</template>
