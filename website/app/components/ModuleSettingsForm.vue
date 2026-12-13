<script setup lang="ts">
/**
 * A settings form built from a module's config.example.json defaults.
 * true/false → checkbox, numbers → number box, text → text box, lists and objects → JSON box.
 */
const props = defineProps<{
  defaults: Record<string, unknown>;
  settings: Record<string, unknown>;
  disabled?: boolean;
}>();

const emit = defineEmits<{ save: [settings: Record<string, unknown>] }>();

type Kind = 'boolean' | 'number' | 'string' | 'json';

function kindOf(v: unknown): Kind {
  if (typeof v === 'boolean') return 'boolean';
  if (typeof v === 'number') return 'number';
  if (typeof v === 'string') return 'string';
  return 'json';
}

const fields = computed(() => Object.keys(props.defaults).map((key) => ({
  key,
  kind: kindOf(props.defaults[key]),
})));

const draft = reactive<Record<string, unknown>>({});
const error = ref('');

// Fill the form from saved settings, falling back to the defaults.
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
    } else if (kind === 'number') {
      out[key] = Number(draft[key]);
    } else {
      out[key] = draft[key];
    }
  }

  emit('save', out);
}

function formatLabel(key: string) {
  return key.split(/(?=[A-Z])/).join(' ');
}

const inputId = (key: string) => `setting-${key}`;
</script>

<template>
  <form v-if="fields.length" @submit.prevent="submit">
    <div v-for="f in fields" :key="f.key">
      <label :for="inputId(f.key)" class="capitalize">{{ formatLabel(f.key) }}</label>

      <input
        v-if="f.kind === 'boolean'"
        :id="inputId(f.key)"
        v-model="draft[f.key]"
        type="checkbox"
        :disabled="disabled"
      >
      <input
        v-else-if="f.kind === 'number'"
        :id="inputId(f.key)"
        v-model.number="draft[f.key]"
        type="number"
        :disabled="disabled"
      >
      <input
        v-else-if="f.kind === 'string'"
        :id="inputId(f.key)"
        v-model="draft[f.key]"
        type="text"
        :disabled="disabled"
      >
      <textarea
        v-else
        :id="inputId(f.key)"
        v-model="draft[f.key] as string"
        rows="4"
        :disabled="disabled"
      />
    </div>

    <p v-if="error" role="alert">{{ error }}</p>
    <button type="submit" :disabled="disabled" class="btn">Save Settings</button>
  </form>

  <p v-else>This module has no settings.</p>
</template>
