<script setup lang="ts">
/** Raid classes: what players pick from when a raid starts, with a modifier per characteristic. */
import { CHECK_CHARACTERISTICS } from '~~/server/database/raid-types';
import ThemeButton from '~/components/generic/ThemeButton.vue';
import RaidClassForm from '~/components/modals/RaidClassForm.vue';

definePageMeta({ middleware: 'auth' });

const guildId = useRoute().params.guild as string;

const { data: classes, error, refresh } = await useFetch(`/api/admin/guilds/${guildId}/raid-classes`);
const { message, busy, run, saved } = useAction(refresh);

type ClassRow = NonNullable<typeof classes.value>[number];

/** The class's modifiers that do something, e.g. "strength +2, luck -1". */
function modifierText(c: ClassRow) {
  return CHECK_CHARACTERISTICS
    .filter((s) => c.modifiers[s])
    .map((s) => `${s} ${c.modifiers[s] > 0 ? '+' : ''}${c.modifiers[s]}`)
    .join(', ');
}

/** Where a new class goes: after the last one. */
const nextSort = computed(() => Math.max(-1, ...(classes.value ?? []).map((c) => c.sort)) + 1);

function remove(c: ClassRow) {
  // Asked before run(), so saying no does not show the success message.
  const sure = confirm(`Remove ${c.name}? Raids already running keep it.`);
  if (!sure) return;

  run(
    () => $fetch(`/api/admin/raid-classes/${c.id}`, { method: 'DELETE' }),
    'Class removed.',
  );
}

function restoreDefaults() {
  const sure = confirm('Replace every class with the seven default classes? Raids already running keep theirs.');
  if (!sure) return;

  run(
    () => $fetch(`/api/admin/guilds/${guildId}/raid-classes/defaults`, { method: 'POST' }),
    'Default classes restored.',
  );
}

useSeoMeta({
  title: 'Raid classes - ModCorp',
  ogTitle: 'Raid classes - ModCorp',
});
</script>

<template>
  <section>
    <teleport to="#nav-sub" defer>
      <NuxtLink :to="`/admin/${guildId}/raids`">Raids</NuxtLink>
    </teleport>
    <h1>Raid classes</h1>
    <div class="page-centered">

      <p>
        A skill check rolls a d20, adds the class's modifier for the option's characteristic and its Universal modifier,
        and passes if the total reaches the difficulty. Changes apply to raids started afterwards.
      </p>

      <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>
      <p v-if="message" role="status">{{ message }}</p>

      <div v-if="classes?.length" class="overflow-x-auto my-2">
        <table class="w-full !table-auto">
          <thead>
            <tr>
              <th class="text-start">Class</th>
              <th class="text-start">Description</th>
              <th class="text-start">Modifiers</th>
              <th class="text-end">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in classes" :key="c.id">
              <td>
                <span :style="{ color: hexColour(c.colour) }">■</span>
                <img v-if="imageSrc(c.image)" :src="imageSrc(c.image)!" alt="" width="32" height="32" class="inline mx-1">
                <template v-else>{{ c.icon }}</template>
                <strong>{{ c.name }}</strong>
              </td>
              <td>{{ c.description }}</td>
              <td>{{ modifierText(c) || 'None' }}</td>
              <td>
                <div class="flex justify-end gap-2">
                  <RaidClassForm :guild-id="guildId" :next-sort="nextSort" :row="c" @saved="saved('Class saved.')" />
                  <ThemeButton class="btn-negative" left-icon="material-symbols:delete" :disabled="busy" @click="remove(c)">Remove</ThemeButton>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="flex gap-2">
        <RaidClassForm :guild-id="guildId" :next-sort="nextSort" @saved="saved('Class added.')" />
        <ThemeButton class="btn-warning" left-icon="material-symbols:restart-alt" :disabled="busy" @click="restoreDefaults">Restore default classes</ThemeButton>
      </div>
    </div>
  </section>
</template>
