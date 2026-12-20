<script setup lang="ts">
/** List, add, edit and delete achievements or items. */
import ThemeButton from '~/components/generic/ThemeButton.vue';
import CollectableForm from '~/components/modals/CollectableForm.vue';

const props = defineProps<{ kind: 'achievements' | 'items'; guildId: string }>();

const url = `/api/admin/${props.kind}`;
const query = { guild: props.guildId };

const { data, error, refresh } = await useFetch<Collectable[]>(url, { query });
const { message, busy, run, saved } = useAction(refresh);

function remove(id: number, name: string) {
  const sure = confirm(`Delete ${name}? Everyone who has it loses it.`);
  if (!sure) return;

  run(
    () => $fetch(`${url}/${id}`, { method: 'DELETE', query }),
    'Deleted.',
  );
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>
    <p v-if="message" role="status">{{ message }}</p>

    <div v-if="data?.length" class="overflow-x-auto">
      <table class="w-full !table-auto">
        <thead>
          <tr>
            <th class="text-start">Icon</th>
            <th class="text-start">Name</th>
            <th v-if="kind === 'items'" class="text-start">Rarity</th>
            <th class="text-start">Description</th>
            <th class="text-end">Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in data" :key="c.id">
            <td><img v-if="c.iconUrl" :src="c.iconUrl" alt="" width="32" height="32"><span v-else>{{ c.icon }}</span></td>
            <td><strong>{{ c.name }}</strong> <small>#{{ c.id }}</small></td>
            <td v-if="kind === 'items'">{{ c.rarity }}</td>
            <td>{{ c.description }}</td>
            <td>
              <div class="flex justify-end gap-2">
                <CollectableForm :kind="kind" :guild-id="guildId" :row="c" @saved="saved('Saved.')" />
                <ThemeButton class="btn-negative" left-icon="material-symbols:delete" :disabled="busy" @click="remove(c.id, c.name)">Delete</ThemeButton>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else-if="data">None yet.</p>

    <CollectableForm :kind="kind" :guild-id="guildId" @saved="saved('Added.')" />
  </div>
</template>
