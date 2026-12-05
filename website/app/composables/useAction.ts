/** Runs an admin action, shows its result or error message, then refreshes the page data. */
export function useAction(refresh?: () => Promise<unknown>) {
  const message = ref('');
  const busy = ref(false);

  async function run<T>(action: () => Promise<T>, done?: string | ((result: T) => string)) {
    message.value = '';
    busy.value = true;

    try {
      const result = await action();

      if (done) message.value = typeof done === 'function' ? done(result) : done;

      await refresh?.();
      return result;
    } catch (e) {
      const err = e as { data?: { message?: string }; message: string };
      message.value = err.data?.message ?? err.message;
    } finally {
      busy.value = false;
    }
  }

  return { message, busy, run };
}
