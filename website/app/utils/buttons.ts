export function openLink(url: string, newTab: boolean = false) {
    if (newTab) {
        window.open(url, '_blank');
    } else {
        navigateTo(url);
    }
}