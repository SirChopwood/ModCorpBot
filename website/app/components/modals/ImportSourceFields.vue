<script setup lang="ts">
/** Fields for choosing what to import: a Google Sheet link, a CSV file, or pasted CSV. Read it with `importSource`. */
const { draft } = defineProps<{ draft: ImportDraft }>();

async function onCsvFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) draft.csv = await file.text();
  // The text box now holds the file; emptying this lets the same file be picked again after a fix.
  input.value = '';
}
</script>

<template>
  <label class="field">
    Google Sheet link
    <input v-model="draft.sheet" type="url">
    <small>Shared as "Anyone with the link can view"</small>
  </label>

  <div class="field">
    <label class="field">Or CSV: choose a file or paste it <textarea v-model="draft.csv" rows="6" /></label>
    <input type="file" accept=".csv,text/csv" aria-label="CSV file" class="max-w-full" @change="onCsvFile">
  </div>
</template>
