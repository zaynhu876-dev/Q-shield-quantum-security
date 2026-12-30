function setStatus(node, status) {
    node.className = 'status ' + (status === 'SECURE' ? 'secure' : status === 'SUSPICIOUS' ? 'warning' : 'danger');
    node.textContent = status;
}

function renderReport(run) {
    byId('run-name').textContent = '#' + run.id + ' · ' + run.attack_type;
    setStatus(byId('run-status'), run.threat_status);
    byId('run-info').textContent = [run.timestamp + ' UTC', run.shots.toLocaleString() + ' shots',
        run.measurement_basis + ' basis', run.execution_backend].join(' · ');
    byId('run-reason').textContent = run.reason;
    byId('run-qber').textContent = run.qber_percentage;
    byId('run-expected').textContent = run.expected_error_percentage;
    byId('run-z').textContent = run.statistical_deviation.toFixed(2);
    byId('run-verdict').textContent = run.verification_result;
    for (const bit of [0, 1]) {
        const count = run.measurement_counts[bit] ?? 0;
        const meter = byId('bar-' + bit);
        meter.max = run.shots;
        meter.value = count;
        byId('count-' + bit).textContent = count.toLocaleString() + ' (' + (100 * count / run.shots).toFixed(1) + '%)';
    }
    const audit = byId('audit');
    audit.parentElement.open = false;
    audit.replaceChildren();
    function add(label, value) {
        const term = document.createElement('dt');
        const detail = document.createElement('dd');
        term.textContent = label;
        detail.textContent = value;
        audit.append(term, detail);
    }
    add('Noise parameter', run.noise_percentage);
    add('Model QBER cutoff', '11%');
    if (run.quantum_state?.x != null) {
        const { x, y, z } = run.quantum_state;
        add('Illustrative Bloch vector', [x, y, z].join(', '));
    }
    for (const nonce of run.nonces) add('Run token · ' + (nonce.is_consumed ? 'consumed' : 'unused'), nonce.token);
    for (const event of run.security_events) add(event.severity + ' · ' + event.event_type, event.description);
    byId('report').hidden = false;
}
