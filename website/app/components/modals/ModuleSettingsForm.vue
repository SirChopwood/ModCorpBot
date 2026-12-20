<script setup lang="ts">
/**
 * Popup with a module's settings, built from its config.example.json defaults.
 * true/false → checkbox, numbers → number box, text → text box, lists and objects → JSON box.
 */
import FormModal from '~/components/modals/templates/FormModal.vue';

const props = defineProps<{
  name: string;
  defaults: Record<string, unknown>;
  settings: Record<string, unknown>;
  save: (settings: Record<string, unknown>) => Promise<unknown>;
  locked?: boolean;
}>();

const emit = defineEmits<{ saved: [] }>();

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

/** The saved settings, falling back to the defaults. Lists and objects are edited as JSON text. */
const values = computed(() => {
  const out: Record<string, unknown> = {};

  for (const { key, kind } of fields.value) {
    const value = props.settings[key] ?? props.defaults[key];
    out[key] = kind === 'json' ? JSON.stringify(value, null, 2) : value;
  }

  return out;
});

async function submit(draft: Record<string, unknown>) {
  const out: Record<string, unknown> = {};

  for (const { key, kind } of fields.value) {
    if (kind === 'json') {
      try {
        out[key] = JSON.parse(String(draft[key]));
      } catch {
        throw new Error(`${key} is not valid JSON`);
      }
    } else if (kind === 'number') {
      out[key] = Number(draft[key]);
    } else {
      out[key] = draft[key];
    }
  }

  await props.save(out);
}

function formatLabel(key: string) {
  return key.split(/(?=[A-Z])/).join(' ');
}
</script>

<template>
  <FormModal
    v-if="fields.length"
    v-slot="{ draft }"
    button="Settings"
    button-icon="material-symbols:settings"
    :title="`${name} settings`"
    :values="values"
    :save="submit"
    :locked="locked"
    @saved="emit('saved')"
  >
    <template v-for="f in fields" :key="f.key">
      <label v-if="f.kind === 'boolean'">
        <input v-model="draft[f.key]" type="checkbox">
        <span class="capitalize">{{ formatLabel(f.key) }}</span>
      </label>

      <label v-else class="field">
        <span class="capitalize">{{ formatLabel(f.key) }}</span>
        <input v-if="f.kind === 'number'" v-model.number="draft[f.key]" type="number" step="any">
        <input v-else-if="f.kind === 'string'" v-model="draft[f.key]" type="text">
        <textarea v-else v-model="draft[f.key] as string" rows="4" />
      </label>
    </template>
  </FormModal>

  <p v-else>This module has no settings.</p>
</template>
