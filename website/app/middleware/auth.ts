// Add `definePageMeta({ middleware: 'auth' })` to a page that needs a signed-in user.
export default defineNuxtRouteMiddleware(() => {
  const { loggedIn } = useUserSession();

  if (!loggedIn.value) return navigateTo('/');
});
