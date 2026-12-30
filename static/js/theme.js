// Set the saved theme before first paint, even on a slow connection.
try {
    if (localStorage.getItem('qshield_theme') === 'dark') document.documentElement.dataset.theme = 'dark';
} catch {}
