<script setup lang="ts">
/** Raid classes: what players pick from when a raid starts, with a modifier per characteristic. */
import { CHECK_CHARACTERISTICS } from '~~/server/database/raid-types';

definePageMeta({ middleware: 'auth' });

const guildId = useRoute().params.guild as string;

const { data: classes, error, refresh } = await useFetch(`/api/admin/guilds/${guildId}/raid-classes`);
const { message, busy, run } = useAction(refresh);

type ClassRow = NonNullable<typeof classes.value>[number];

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

// ───── Drafts ─────

/*
 * The forms edit copies, not the fetched rows: those are replaced on every refresh (and are not
 * deeply reactive), so typing into them would not update the headings, and saving one class
 * would throw away unsaved edits on the others.
 */
const drafts = ref<ClassRow[]>([]);

/** The class just saved, whose draft is replaced by the server's copy even though it differs. */
let justSaved: number | null = null;

/** Whether a draft still matches a row from the server, ignoring the derived image URL. */
function sameClass(draft: ClassRow, row: ClassRow) {
  const withoutImageUrl = (key: string, value: unknown) => (key === 'imageUrl' ? undefined : value);
  return JSON.stringify(draft, withoutImageUrl) === JSON.stringify(row, withoutImageUrl);
}

/** After a refresh, take the server's copy of every class, except ones with unsaved edits. */
watch(classes, (fresh, previous) => {
  const before = new Map((previous ?? []).map((c) => [c.id, c]));
  const current = new Map(drafts.value.map((d) => [d.id, d]));

  drafts.value = (fresh ?? []).map((row) => {
    const draft = current.get(row.id);
    const old = before.get(row.id);

    // Unsaved edits: the draft no longer matches what the server had before this refresh.
    if (draft && old && row.id !== justSaved && !sameClass(draft, old)) return draft;

    return structuredClone(toRaw(row));
  });

  justSaved = null;
}, { immediate: true });

// ───── Editing ─────

function setColour(c: ClassRow, e: Event) {
  const value = (e.target as HTMLInputElement).value;
  c.colour = parseInt(value.slice(1), 16);
}

/** What the image box shows: a pasted link as typed, an uploaded file as its URL. */
function previewUrl(c: ClassRow) {
  if (!c.image) return null;

  const isLink = /^https?:\/\//.test(c.image);
  return isLink ? c.image : c.imageUrl;
}

/** Saves one class. Unsaved edits on the other classes are kept. */
const save = (c: ClassRow) => run(async () => {
  justSaved = c.id;

  try {
    return await $fetch(`/api/admin/raid-classes/${c.id}`, {
      method: 'PATCH',
      body: {
        name: c.name,
        description: c.description,
        colour: c.colour,
        icon: c.icon,
        image: c.image,
        modifiers: c.modifiers,
        sort: c.sort,
      },
    });
  } catch (e) {
    // No refresh follows a failed save, so the draft must not be replaced by the next one.
    justSaved = null;
    throw e;
  }
}, `${c.name} saved.`);

/** An upload saves straight away, so the image shows in the preview and in Discord. */
function saveImage(c: ClassRow, key: string) {
  c.image = key;
  return save(c);
}

// ───── Adding and removing ─────

const add = () => run(
  () => $fetch(`/api/admin/guilds/${guildId}/raid-classes`, {
    method: 'POST',
    body: { name: 'New class', modifiers: {}, sort: drafts.value.length },
  }),
  'Class added.',
);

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
</script>

<template>
  <section>
    <p><NuxtLink :to="`/admin/${guildId}/raids`">← Raids</NuxtLink></p>
    <h1>Raid classes</h1>

    <p>
      A skill check rolls a d20, adds the class's modifier for the option's characteristic and its Universal modifier,
      and passes if the total reaches the difficulty. Changes apply to raids started afterwards.
    </p>

    <p v-if="error" role="alert">{{ error.statusMessage || error.message }}</p>
    <p v-if="message" role="status">{{ message }}</p>

    <form v-for="c in drafts" :key="c.id" class="class" @submit.prevent="save(c)">
      <h2>
        <img v-if="previewUrl(c)" :src="previewUrl(c)!" alt="" width="48" height="48">
        <template v-else>{{ c.icon }}</template>
        {{ c.name }}
      </h2>

      <label :for="`name-${c.id}`">Name</label>
      <input :id="`name-${c.id}`" v-model="c.name" required maxlength="40">

      <label :for="`desc-${c.id}`">Description</label>
      <textarea :id="`desc-${c.id}`" v-model="c.description" rows="2" maxlength="300" />

      <label :for="`image-${c.id}`">Image link</label>
      <input :id="`image-${c.id}`" v-model="c.image" type="text" maxlength="500" placeholder="https://… or upload below">
      <ImageUpload :guild-id="guildId" :label="`Upload an image for ${c.name}`" @uploaded="saveImage(c, $event)" />

      <label :for="`icon-${c.id}`">Emoji (used where an image can't be shown, or when there is no image)</label>
      <input :id="`icon-${c.id}`" v-model="c.icon" maxlength="64">

      <label :for="`colour-${c.id}`">Colour</label>
      <input :id="`colour-${c.id}`" type="color" :value="hex(c.colour)" @input="setColour(c, $event)">

      <fieldset>
        <legend>Modifiers</legend>

        <span v-for="s in CHECK_CHARACTERISTICS" :key="s">
          <label :for="`${s}-${c.id}`">{{ s }}</label>
          <input :id="`${s}-${c.id}`" v-model.number="c.modifiers[s]" type="number" min="-10" max="10">
        </span>
      </fieldset>

      <label :for="`sort-${c.id}`">Order</label>
      <input :id="`sort-${c.id}`" v-model.number="c.sort" type="number" min="0">

      <button type="submit" :disabled="busy">Save {{ c.name }}</button>
      <button type="button" :disabled="busy" @click="remove(c)">Remove {{ c.name }}</button>
    </form>

    <button type="button" :disabled="busy" @click="add">Add class</button>
    <button type="button" :disabled="busy" @click="restoreDefaults">Restore default classes</button>
  </section>
</template>
