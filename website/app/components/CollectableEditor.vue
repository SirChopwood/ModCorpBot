<script setup lang="ts">
/** List, add, edit and delete achievements or items. */
const props = defineProps<{ kind: 'achievements' | 'items'; guildId: string }>();

type Collectable = {
  id: number;
  name: string;
  description: string;
  icon: string | null;
  iconUrl: string | null;
  rarity?: string;
};

const url = `/api/admin/${props.kind}`;
const query = { guild: props.guildId };

const { data, error, refresh } = await useFetch<Collectable[]>(url, { query });
const { message, busy, run } = useAction(refresh);

const rarities = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
const draft = reactive({ name: '', description: '', icon: '', rarity: 'common' });

/** A unique input id per kind, field and row, e.g. `itemsn12`. */
const fieldId = (field: string, id: number) => `${props.kind}${field}${id}`;

/** Input ids for the add form, e.g. `items-name`. */
const newId = (field: string) => `${props.kind}-${field}`;

/** The emoji box stays empty when an uploaded image is the icon. */
const emojiValue = (c: Collectable) => (c.iconUrl ? '' : c.icon ?? '');

const add = () => run(async () => {
  await $fetch(url, { method: 'POST', query, body: draft });
  Object.assign(draft, { name: '', description: '', icon: '' });
}, 'Added.');

const save = (id: number, body: Record<string, unknown>) => run(
  () => $fetch(`${url}/${id}`, { method: 'PATCH', query, body }),
  'Saved.',
);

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
  <div>
    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>
    <p v-if="message" role="status">{{ message }}</p>

    <!-- ───── Existing ───── -->
    <ul>
      <li v-for="c in data" :key="c.id">
        <img v-if="c.iconUrl" :src="c.iconUrl" alt="" width="32" height="32"><span v-else>{{ c.icon }}</span>
        <strong>{{ c.name }}</strong> <em v-if="c.rarity">{{ c.rarity }}</em> {{ c.description }} <small>#{{ c.id }}</small>

        <details>
          <summary>Edit</summary>

          <form @submit.prevent="save(c.id, formValues($event))">
            <label :for="fieldId('n', c.id)">Name</label> <input :id="fieldId('n', c.id)" name="name" :value="c.name" required>
            <label :for="fieldId('d', c.id)">Description</label> <input :id="fieldId('d', c.id)" name="description" :value="c.description">
            <label :for="fieldId('i', c.id)">Emoji</label> <input :id="fieldId('i', c.id)" name="icon" :value="emojiValue(c)">

            <template v-if="kind === 'items'">
              <label :for="fieldId('r', c.id)">Rarity</label>
              <select :id="fieldId('r', c.id)" name="rarity" :value="c.rarity">
                <option v-for="r in rarities" :key="r">{{ r }}</option>
              </select>
            </template>

            <button type="submit" :disabled="busy">Save</button>
          </form>

          <ImageUpload :guild-id="guildId" label="Icon image" :url="c.iconUrl" @uploaded="save(c.id, { icon: $event })" />
          <button type="button" @click="remove(c.id, c.name)">Delete</button>
        </details>
      </li>
    </ul>

    <!-- ───── Add ───── -->
    <form @submit.prevent="add">
      <label :for="newId('name')">Name</label> <input :id="newId('name')" v-model="draft.name" required>
      <label :for="newId('desc')">Description</label> <input :id="newId('desc')" v-model="draft.description">
      <label :for="newId('icon')">Emoji</label> <input :id="newId('icon')" v-model="draft.icon">

      <template v-if="kind === 'items'">
        <label :for="newId('rarity')">Rarity</label>
        <select :id="newId('rarity')" v-model="draft.rarity">
          <option v-for="r in rarities" :key="r">{{ r }}</option>
        </select>
      </template>

      <button type="submit" :disabled="busy">Add</button>
    </form>
  </div>
</template>
