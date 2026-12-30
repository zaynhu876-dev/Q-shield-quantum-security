const byId = id => document.getElementById(id);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

async function api(path, body) {
    const options = body === undefined ? {} : {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    };
    let response;
    try {
        response = await fetch('/api/' + path, options);
    } catch {
        throw new Error('Could not reach Q-Shield. Check your connection and try again.');
    }
    const data = await response.json().catch(() => null);
    if (response.status === 401 && path !== 'login') {
        location.reload();
        throw new Error('Your session has expired. Sign in again.');
    }
    if (!response.ok || !data) throw new Error(data?.error || 'The request failed. Please try again.');
    return data;
}

let toastTimeout;
function showToast(message) {
    byId('toast').textContent = message;
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => byId('toast').textContent = '', 4200);
}

const theme = byId('theme');
function updateThemeLabel() {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    theme.title = 'Switch to ' + next + ' theme';
    theme.setAttribute('aria-label', theme.title);
}
updateThemeLabel();
theme.onclick = () => {
    const root = document.documentElement;
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('qshield_theme', root.dataset.theme); } catch {}
    updateThemeLabel();
};

const menu = byId('menu');
const nav = byId('nav');
function setMenu(open) {
    menu.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('open', open);
    if (open) nav.querySelector('a').focus();
}
menu.onclick = () => setMenu(!nav.classList.contains('open'));
document.addEventListener('click', event => {
    if (!menu.contains(event.target)) setMenu(false);
    if (event.target.closest('[data-close]')) event.target.closest('dialog').close();
    if (event.target.matches('dialog')) {
        const { left, right, top, bottom } = event.target.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
            event.target.close();
        }
    }
});
document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && nav.classList.contains('open')) {
        setMenu(false);
        menu.focus();
    }
});
document.addEventListener('focusin', event => {
    if (!event.target.closest('.navbar')) setMenu(false);
});
byId('logout')?.addEventListener('click', async () => {
    try { location.replace((await api('logout', {})).redirect); }
    catch (error) { showToast(error.message); }
});
window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
});

function updateRange(input, label) {
    input.style.setProperty('--position', (input.valueAsNumber - input.min) / (input.max - input.min) * 100 + '%');
    input.setAttribute('aria-valuetext', label);
}
