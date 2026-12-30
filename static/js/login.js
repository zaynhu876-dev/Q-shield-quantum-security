const dialog = byId('sign-in');
const form = byId('login-form');
const password = byId('password');

function updateSection() {
    if (location.hash === '#sign-in') {
        dialog.showModal();
        return;
    }
    dialog.close();
    nav.querySelectorAll('a').forEach(link => {
        if (link.hash === (location.hash || '#overview')) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
    });
}
dialog.onclose = () => {
    if (location.hash === '#sign-in') history.replaceState(null, '', location.pathname);
};
window.addEventListener('hashchange', updateSection);
updateSection();

byId('reveal').onclick = event => {
    const show = password.type === 'password';
    password.type = show ? 'text' : 'password';
    event.currentTarget.setAttribute('aria-pressed', String(show));
};

async function signIn(button, credentials, destination) {
    const error = byId(dialog.open ? 'login-alert' : 'demo-alert');
    const original = button.innerHTML;
    error.textContent = '';
    button.disabled = true;
    button.textContent = 'Signing in…';
    try {
        const next = destination || new URLSearchParams(location.search).get('next');
        const result = await api(credentials ? 'login' : 'demo', { ...credentials, next });
        const target = new URL(result.redirect, location.origin);
        if (button.dataset.scenario) target.searchParams.set('scenario', button.dataset.scenario);
        location.replace(target);
    } catch (err) {
        error.textContent = err.message;
        button.disabled = false;
        button.innerHTML = original;
        if (!dialog.open) error.scrollIntoView({ block: 'center' });
    }
}

form.onsubmit = event => {
    event.preventDefault();
    signIn(event.submitter, Object.fromEntries(new FormData(form)));
};
document.querySelectorAll('[data-demo]').forEach(button => {
    button.onclick = () => signIn(button, null, button.dataset.demo);
});
