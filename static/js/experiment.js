const network = initScene('network');
const form = byId('experiment-form');
const settings = byId('settings');
const fields = form.elements;
const progress = byId('progress');
const link = byId('record-link');

function updateSettings() {
    const selected = fields.attack_type.selectedOptions[0];
    byId('scenario-info').textContent = selected.dataset.description;
    byId('hardware-note').hidden = fields.execution_backend.selectedIndex !== 1;
    byId('level').value = Number(fields.noise_level.value).toFixed(1) + '%';
    updateRange(fields.noise_level, byId('level').value);
    if (network.state.scenario !== selected.value) network.setScenario(selected.value);
    network.setNoiseLevel(fields.noise_level.value / 100);
    network.setStage(1);
    byId('run-error').textContent = '';
    if (!byId('report').hidden) {
        progress.textContent = 'Settings changed. Run again for an updated result.';
        byId('report').hidden = link.hidden = true;
    }
}
const requested = new URLSearchParams(location.search).get('scenario');
if ([...fields.attack_type.options].some(option => option.value === requested)) {
    fields.attack_type.value = requested;
}
form.oninput = updateSettings;
form.onreset = () => requestAnimationFrame(updateSettings);
updateSettings();

form.onsubmit = async event => {
    event.preventDefault();
    if (settings.disabled) return;
    const inputs = Object.fromEntries(new FormData(form));
    inputs.noise_level /= 100;
    inputs.shots = Number(inputs.shots);
    const button = byId('run-exp-btn');
    const label = button.innerHTML;
    button.textContent = 'Running…';
    settings.disabled = true;
    byId('report').hidden = link.hidden = true;
    byId('run-error').textContent = '';
    progress.textContent = 'Waiting for measurements from ' + inputs.execution_backend + '…';
    network.setStage(2);
    try {
        const result = await api('experiments/run', inputs);
        const run = result.experiment;
        network.triggerExperiment(run);
        renderReport({ ...run, nonces: result.nonces, security_events: result.security_events });
        progress.textContent = 'Saved to history · ' + run.threat_status;
        link.href = '/history?run=' + run.id;
        link.hidden = false;
        byId('results').focus({ preventScroll: true });
        byId('results').scrollIntoView({ block: 'nearest' });
    } catch (error) {
        byId('run-error').textContent = error.message;
        progress.textContent = 'No result available for this request.';
        network.setStage(1);
    } finally {
        settings.disabled = false;
        button.innerHTML = label;
    }
};
