<script setup lang="ts">
/**
 * A button that opens information in a popup, with only a Close button. Escape closes it too.
 * It can be opened from inside another popup, and stacks on top of it.
 */
import ThemeButton from '~/components/generic/ThemeButton.vue';

withDefaults(defineProps<{
  button: string;
  title: string;
  buttonClass?: string;
}>(), { buttonClass: 'btn-utility' });

const dialog = useTemplateRef<HTMLDialogElement>('dialog');
const titleId = useId();
const open = ref(false);

async function show() {
  open.value = true;
  await nextTick();
  dialog.value?.showModal();
}

/** Closed by the browser. Its event can arrive late, so it is ignored if the popup has been opened again since. */
function onClose() {
  if (!dialog.value?.open) open.value = false;
}
</script>

<template>
  <ThemeButton :class="buttonClass" left-icon="material-symbols:info" @click="show">{{ button }}</ThemeButton>

  <!-- Teleported for the same reason as FormModal: so it never sits inside another popup's form. -->
  <Teleport to="body">
    <dialog v-if="open" ref="dialog" :aria-labelledby="titleId" class="modal" @close="onClose">
      <h1 :id="titleId" class="!rounded-none">{{ title }}</h1>

      <div class="px-4">
        <slot />
      </div>

      <div class="flex justify-end mt-4 stripes p-2 px-4">
        <ThemeButton class="btn-mono" left-icon="material-symbols:close" autofocus @click="dialog?.close()">Close</ThemeButton>
      </div>
    </dialog>
  </Teleport>
</template>
