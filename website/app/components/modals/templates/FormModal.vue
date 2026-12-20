<script setup lang="ts" generic="T extends Record<string, unknown>">
/**
 * A button that opens a form in a popup.
 *
 * `values` is copied into `draft` each time it opens, and the slot's fields bind to that copy.
 * `save` gets the draft: the popup closes when it succeeds, and stays open with the error when it throws.
 * `locked` shows the fields without letting them be changed or saved.
 */
import ThemeButton from '~/components/generic/ThemeButton.vue';

const props = withDefaults(defineProps<{
  button: string;
  title: string;
  values: T;
  save: (draft: T) => Promise<unknown>;
  submitLabel?: string;
  buttonClass?: string;
  buttonIcon?: string;
  locked?: boolean;
}>(), { submitLabel: 'Save', buttonClass: 'btn' });

const emit = defineEmits<{ opened: []; saved: [] }>();

const dialog = useTemplateRef<HTMLDialogElement>('dialog');
const titleId = useId();
const open = ref(false);
const draft = ref() as Ref<T>;
const { message, busy, run } = useAction();

/** Images still uploading (counted by ImageUpload). Saving waits for them, or they would be left out. */
const uploads = ref(0);
provide(formUploads, uploads);

/** The values it opened with, to tell whether anything was changed. */
let original = '';

async function show() {
  original = JSON.stringify(props.values);
  draft.value = JSON.parse(original);
  message.value = '';
  open.value = true;
  emit('opened');
  await nextTick();
  dialog.value?.showModal();
}

function close() {
  dialog.value?.close();
  open.value = false;
}

/** Closed by the browser. Its event can arrive late, so it is ignored if the popup has been opened again since. */
function onClose() {
  if (!dialog.value?.open) open.value = false;
}

/** Closes without saving, asking first if anything was changed. */
function cancel() {
  if (busy.value) return;

  const changed = JSON.stringify(draft.value) !== original;
  if (!changed || confirm('Discard your changes?')) close();
}

function submit() {
  if (props.locked || busy.value || uploads.value) return;

  return run(async () => {
    await props.save(draft.value);
    close();
    emit('saved');
  });
}
</script>

<template>
  <ThemeButton :class="buttonClass" :left-icon="buttonIcon" @click="show">{{ button }}</ThemeButton>
  <!--
    Teleported so the popup is never inside another popup's form: a submit or Escape there would reach both.
    Popups opened from inside one stack on top of it.
  -->
  <Teleport to="body">
    <dialog
      v-if="open"
      ref="dialog"
      :aria-labelledby="titleId"
      class="modal"
      @keydown.esc.prevent="cancel"
      @cancel.self.prevent="cancel"
      @close="onClose"
    >
      <h1 :id="titleId" class="!rounded-none">{{ title }}</h1>

      <form @submit.prevent="submit">
        <fieldset :disabled="locked" class="flex flex-col gap-4 min-w-0 px-4">
          <slot :draft="draft" :busy="busy" />
        </fieldset>

        <p v-if="message" role="alert" class="mt-4 text-red-400">{{ message }}</p>

        <div class="flex justify-end gap-2 mt-4 stripes p-2 px-4">
          <ThemeButton class="btn-mono" left-icon="material-symbols:close" :disabled="busy" @click="cancel">
            {{ locked ? 'Close' : 'Cancel' }}
          </ThemeButton>
          <ThemeButton v-if="!locked" type="submit" class="btn-positive" left-icon="material-symbols:check" :disabled="busy || uploads > 0">
            {{ submitLabel }}
          </ThemeButton>
        </div>
      </form>
    </dialog>
  </Teleport>
</template>
