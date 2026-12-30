const network = initScene('network');
const sphere = initScene('bloch');
const stages = [
    ['State preparation', 'Alice encodes a signature as a single qubit.'],
    ['Bell pair', 'Alice and Bob share a pair of entangled qubits.'],
    ['Bell measurement', 'Alice measures her two qubits and obtains two classical bits.'],
    ['Classical channel', 'Alice sends both measurement bits to Bob.'],
    ['Correction', 'Bob uses the bits to select a correction for his qubit.'],
    ['Measurement', 'Bob measures the reconstructed state in the selected basis.'],
    ['Verification', 'The simulator compares the measured bit with the expected bit. Charlie illustrates a second verifier.'],
    ['Error analysis', 'The quantum bit error rate is the fraction of shots with an unexpected bit.'],
    ['Decision', 'The simulator uses the selected scenario, error statistics and replay checks to return a verdict.']
];

const buttons = document.querySelector('.stage-buttons');
let activeStage = 0;
byId('stage-back').onclick = () => selectStage(activeStage - 1);
byId('stage-next').onclick = () => selectStage(activeStage + 1);

function selectStage(index) {
    if (index < 0 || index >= stages.length) return;
    activeStage = index;
    byId('stage-back').disabled = index === 0;
    byId('stage-next').disabled = index === stages.length - 1;
    network.setStage(index + 1);
    byId('step-count').textContent = 'Step ' + (index + 1) + ' of ' + stages.length;
    const title = document.createElement('strong');
    title.textContent = stages[index][0] + '. ';
    byId('step-copy').replaceChildren(title, stages[index][1]);
    [...buttons.children].forEach((btn, i) => btn.setAttribute('aria-pressed', i === index));
}
stages.forEach(([title], i) => {
    const button = document.createElement('button');
    button.className = 'btn small';
    button.title = title;
    button.setAttribute('aria-label', (i + 1) + '. ' + title);
    button.textContent = i + 1;
    button.onclick = () => selectStage(i);
    buttons.append(button);
});
selectStage(0);

document.querySelectorAll('[data-gate]').forEach(button => {
    button.onclick = () => sphere.applyPauli(button.dataset.gate);
});

async function loadDashboard() {
    const data = await api('dashboard');
    document.querySelectorAll('.metrics dd').forEach(dd => {
        dd.textContent = data[dd.id];
    });
    byId('reset-state').onclick = () => sphere.updateState(data.bloch_state);
    sphere.updateState(data.bloch_state);
    const run = data.latest_experiment;
    if (!run) {
        byId('average_qber_percentage').textContent = '—';
        byId('empty-run').hidden = false;
        byId('recent').textContent = 'Your shared run history will appear here.';
        return;
    }
    network.triggerExperiment(run);
    selectStage(stages.length - 1);
    byId('latest').hidden = byId('latest-status').hidden = false;
    byId('latest-title').textContent = '#' + run.id + ' · ' + run.attack_type;
    byId('latest-time').textContent = run.timestamp + ' UTC · ' + run.shots.toLocaleString() + ' shots';
    byId('latest-qber').textContent = run.qber_percentage;
    byId('latest-expected').textContent = run.expected_error_percentage;
    byId('latest-qber-bar').value = run.qber;
    byId('latest-expected-bar').value = run.expected_error;
    byId('latest-z').textContent = run.statistical_deviation.toFixed(2);
    byId('latest-verdict').textContent = run.verification_result;
    byId('latest-reason').textContent = run.reason;
    byId('latest-link').href = '/history?run=' + run.id;
    setStatus(byId('latest-status'), run.threat_status);
    byId('vector-info').textContent = 'The starting vector illustrates run #' + run.id +
        '. Applying gates here leaves the saved result unchanged.';

    byId('recent').replaceChildren();
    for (const item of data.recent_experiments.slice(0, 3)) {
        const link = document.createElement('a');
        link.className = 'row between';
        link.href = '/history?run=' + item.id;
        const status = document.createElement('span');
        setStatus(status, item.threat_status);
        link.append('#' + item.id + ' ' + item.attack_type, status);
        byId('recent').append(link);
    }
}
loadDashboard().catch(error => {
    byId('dashboard-error').textContent = error.message;
    byId('recent').textContent = 'History unavailable.';
});
