// Runs in <head> before first paint (a file, not inline: the CSP forbids inline scripts).
// Applies the saved theme, registers the service worker and keeps the install prompt for the "Install app" button.
try { const t = localStorage.getItem('semtrack:theme'); if (t) document.documentElement.dataset.theme = t; } catch {}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.installPrompt = e; dispatchEvent(new Event('installready')); });
