<script setup lang="ts">
/** Uploads an image to the server's R2 bucket and emits its key. `removable` adds a button to take the image off. */
import ThemeButton from '~/components/generic/ThemeButton.vue';
const props = defineProps<{ guildId: string; label: string; url?: string | null; disabled?: boolean; removable?: boolean }>();
const emit = defineEmits<{ uploaded: [key: string]; removed: [] }>();

const id = useId();
const error = ref('');
const busy = ref(false);
const uploads = inject(formUploads, ref(0));

const accept = 'image/png,image/jpeg,image/gif,image/webp';

async function onFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  error.value = '';
  busy.value = true;
  uploads.value++;

  try {
    const form = new FormData();
    form.append('file', file);

    const res = await $fetch<{ key: string }>(`/api/admin/guilds/${props.guildId}/uploads`, {
      method: 'POST',
      body: form,
    });

    emit('uploaded', res.key);
  } catch (err) {
    const x = err as { data?: { message?: string }; message: string };
    error.value = x.data?.message ?? x.message;
  } finally {
    busy.value = false;
    uploads.value--;
    input.value = '';
  }
}
</script>

<template>
  <div>
    <label :for="id">{{ label }}</label>
    <img v-if="url" :src="url" :alt="label" width="64" height="64">
    <input :id="id" type="file" :accept="accept" :disabled="disabled || busy" class="max-w-full" @change="onFile">
    <ThemeButton v-if="removable && url" class="btn-negative" left-icon="material-symbols:delete" :disabled="disabled || busy" @click="emit('removed')">Remove image</ThemeButton>

    <span v-if="busy">Uploading…</span>
    <span v-if="error" role="alert">{{ error }}</span>
  </div>
</template>
