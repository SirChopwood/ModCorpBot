/** A submitted form's fields as a plain object. */
export function formValues(e: Event) {
  return Object.fromEntries(new FormData(e.target as HTMLFormElement)) as Record<string, string>;
}
