import type { InjectionKey, Ref } from 'vue';

/** Lets a popup form know how many images inside it are still uploading. */
export const formUploads: InjectionKey<Ref<number>> = Symbol('form uploads');

/** Where to load a saved image from: a web link as it is, or an uploaded file by its key. Null for anything else. */
export function imageSrc(value?: string | null) {
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;

  return value.startsWith('g/') ? `/uploads/${value}` : null;
}
