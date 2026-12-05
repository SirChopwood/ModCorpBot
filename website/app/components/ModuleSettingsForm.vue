<script setup lang="ts">
/**
 * A settings form built from a module's config.example.json defaults.
 * true/false → checkbox, numbers → number box, text → text box, lists and objects → JSON box.
 */
const props = defineProps<{ defaults: Record<string, unknown>; settings: Record<string, unknown>; disabled?: boolean }>();
const emit = defineEmits<{ save: [settings: Record<string, unknown>] }>();

type Kind = 'boolean' | 'number' | 'string' | 'json';
const kindOf = (v: unknown): Kind => (typeof v === 'boolean' ? 'boolean' : typeof v === 'number' ? 'number' : typeof v === 'string' ? 'string' : 'json');

const fields = computed(() => Object.keys(props.defaults).map((key) => ({ key, kind: kindOf(props.defaults[key]) })));
const draft = reactive<Record<string, unknown>>({});
const error = ref('');

watchEffect(() => {
  for (const { key, kind } of fields.value) {
    const value = props.settings[key] ?? props.defaults[key];
    draft[key] = kind === 'json' ? JSON.stringify(value, null, 2) : value;
  }
});

function submit() {
  error.value = '';
  const out: Record<string, unknown> = {};
  for (const { key, kind } of fields.value) {
    if (kind === 'json') {
      try {
        out[key] = JSON.parse(String(draft[key]));
      } catch {
        error.value = `${key} is not valid JSON`;
        return;
      }
    } else if (kind === 'number') out[key] = Number(draft[key]);
    else out[key] = draft[key];
  }
  emit('save', out);
}
</script>

<template>
  <form v-if="fields.length" @submit.prevent="submit">
    <div v-for="f in fields" :key="f.key">
      <label :for="`setting-${f.key}`">{{ f.key }}</label>
      <input v-if="f.kind === 'boolean'" :id="`setting-${f.key}`" v-model="draft[f.key]" type="checkbox" :disabled="disabled">
      <input v-else-if="f.kind === 'number'" :id="`setting-${f.key}`" v-model.number="draft[f.key]" type="number" :disabled="disabled">
      <input v-else-if="f.kind === 'string'" :id="`setting-${f.key}`" v-model="draft[f.key]" type="text" :disabled="disabled">
      <textarea v-else :id="`setting-${f.key}`" v-model="draft[f.key] as string" rows="4" :disabled="disabled" />
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <button type="submit" :disabled="disabled">Save settings</button>
  </form>
  <p v-else>This module has no settings.</p>
</template>
