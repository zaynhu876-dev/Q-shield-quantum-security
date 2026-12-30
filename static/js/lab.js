const modes = [...document.querySelectorAll('[data-mode]')];
const controls = byId('lab-controls');
const output = byId('lab-output');
const presets = [[0, 0], [180, 0], [90, 0], [90, 180], [90, 90], [90, 270]];
const state = { theta: 0, phi: 0 };
const rad = Math.PI / 180;
let sphere, network, active, bellArt;
const pair = {};
let revision = 0;

function clearResult() {
    revision++;
    output.replaceChildren();
    controls.disabled = false;
}

function setState(theta, phi, gate) {
    clearResult();
    Object.assign(state, { theta, phi });
    for (const id of ['theta','phi']) {
        const angle = Math.round(state[id] / rad);
        byId(id).value = angle;
        byId(id + '-value').value = angle + '°';
        updateRange(byId(id), angle + ' degrees');
    }
    document.querySelectorAll('[data-preset]').forEach((button, i) => {
        const [t, p] = presets[i];
        button.setAttribute('aria-pressed', byId('theta').value == t && byId('phi').value == p);
    });
    const x = Math.sin(theta) * Math.cos(phi);
    const y = Math.sin(theta) * Math.sin(phi);
    const z = Math.cos(theta);
    sphere.basis = active === 'measure' ? byId('measure-basis').value : null;
    sphere.updateState({theta, phi, x, y, z, purity: 1}, gate);
    if (active === 'measure') updateBasis();
    else predict('predicted', 'Z', z);
}

// Project the prepared vector onto the selected measurement axis.
function predict(id, basis, component) {
    const labels = { Z: ['0', '1'], X: ['+', '−'], Y: ['+i', '−i'] }[basis];
    const p0 = (1 + component) * 50;
    byId(id + '-zero').textContent = '|' + labels[0] + '⟩ ' + p0.toFixed(1) + '%';
    byId(id + '-one').textContent = '|' + labels[1] + '⟩ ' + (100 - p0).toFixed(1) + '%';
    byId(id).style.setProperty('--p0', p0 + '%');
}

function updateBasis() {
    const basis = byId('measure-basis').value;
    byId('basis-title').textContent = 'Expected outcomes in ' + basis;
    predict('basis', basis, sphere.currentState[basis.toLowerCase()]);
    if (sphere.basis !== basis) {
        sphere.basis = basis;
        sphere.resize();
    }
}

function updateBell() {
    const choice = byId('bell-choice');
    const opposite = choice.value.startsWith('psi');
    const minus = choice.value.endsWith('minus');
    const bits = opposite ? ['01', '10'] : ['00', '11'];
    byId('bell-formula').textContent = choice.selectedOptions[0].textContent + ' = (|' +
        bits.join(minus ? '⟩ − |' : '⟩ + |') + '⟩) / √2';
    byId('correlation').textContent = 'Expected pairs in Z · ' + bits.join(' or ');
    byId('circuit-Z').style.display = minus ? '' : 'none';
    byId('circuit-X').style.display = opposite ? '' : 'none';
    byId('bell-circuit').setAttribute('aria-label', 'Hadamard on A, controlled X from A to B' +
        (minus ? ', Z on A' : '') + (opposite ? ', X on B' : ''));
    Object.assign(pair, { opposite, minus });
    bellArt ??= createOrbit(byId('bell-field'), { figure: 1, pair });
    bellArt.draw();
}

function updateNoise() {
    const value = Number(byId('lab-noise').value);
    byId('noise-value').value = value.toFixed(1) + '%';
    updateRange(byId('lab-noise'), value + '%');
    network.setNoiseLevel(value / 100);
    network.setStage(2);
}

function switchMode(name) {
    clearResult();
    active = name;
    for (const button of modes) {
        const on = button.dataset.mode === name;
        button.setAttribute('aria-pressed', on);
        byId(button.getAttribute('aria-controls')).hidden = !on;
    }
    const channel = ['teleport', 'noise'].includes(name);
    byId('bloch-scene').hidden = channel || name === 'bell';
    byId('channel').hidden = !channel;
    byId('bell-visual').hidden = name !== 'bell';
    if (name === 'bell') updateBell();
    else if (channel) {
        network ??= initScene('network');
        network.resize();
        if (name === 'noise') updateNoise();
        else {
            network.setNoiseLevel(0);
            network.setStage(1);
        }
    } else {
        sphere ??= initScene('bloch');
        setState(state.theta, state.phi);
    }
}

function line(text, tag = 'p') {
    const node = document.createElement(tag);
    node.textContent = text;
    output.append(node);
    return node;
}

function showCounts(counts, labels) {
    const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
    line('Measured outcomes · ' + total.toLocaleString() + ' shots', 'strong');
    for (const label of labels) {
        const n = counts[label] || 0;
        const row = line(label, 'div');
        row.className = 'row counts';
        const meter = document.createElement('meter');
        meter.setAttribute('aria-label', 'Outcome ' + label);
        meter.max = total;
        meter.value = n;
        row.append(meter, n + ' (' + (100 * n / total).toFixed(1) + '%)');
    }
}

const activities = {
    state: {
        body: () => state,
        display(data) { showCounts(data.empirical_counts, ['0','1']); }
    },
    pauli: {
        body: operator => ({ ...state, operator }),
        display(data) {
            const {theta, phi} = data.transformed_state;
            setState(theta, phi, data.operator);
            line(data.matrix_name, 'strong');
            line(data.matrix_ascii, 'pre');
            line(data.description);
        }
    },
    bell: {
        body: () => ({ bell_type: byId('bell-choice').value }),
        display(data) { showCounts(data.counts, ['00','01','10','11']); }
    },
    teleport: {
        body: () => ({ ...state, state_choice: byId('teleport-choice').value }),
        display(data) {
            network.setStage(6);
            const {c0, c1} = data.sample_classical_bits;
            line(data.input_state.label, 'strong');
            line('Sample · c₀ = ' + c0 + ', c₁ = ' + c1 + ' · ' + data.pauli_applied + ' · Bob measured ' + data.bob_measured_bit);
            line(data.agreement_percentage ? 'Agreement in ' + data.measurement_basis + ' basis · ' + data.agreement_percentage :
                'A single Z measurement basis cannot establish fidelity for an arbitrary state.');
            showCounts(data.measurement_counts, ['0','1']);
        }
    },
    measure: {
        body: () => ({ ...state, basis: byId('measure-basis').value }),
        display(data) { showCounts(data.counts, ['0','1']); }
    },
    noise: {
        url: 'experiments/run',
        body: () => ({ attack_type: 'Legitimate Communication', noise_level: byId('lab-noise').value / 100 }),
        display({experiment}) {
            network.triggerExperiment(experiment);
            line(experiment.qber_percentage + ' QBER · ' + experiment.threat_status, 'strong');
            showCounts(experiment.measurement_counts, ['0','1']);
            line('View run #' + experiment.id + ' in history', 'a').href = '/history?run=' + experiment.id;
        }
    }
};

async function runActivity(operator) {
    const activity = activities[active];
    const current = ++revision;
    controls.disabled = true;
    output.textContent = 'Running…';
    try {
        const result = await api(activity.url || 'lab/' + active, activity.body(operator));
        if (current !== revision) return;
        controls.disabled = false;
        output.replaceChildren();
        activity.display(result);
    } catch (error) {
        if (current !== revision) return;
        controls.disabled = false;
        output.textContent = error.message;
    }
}

modes.forEach(button => {
    button.onclick = () => {
        history.replaceState(null, '', '#' + button.dataset.mode);
        switchMode(button.dataset.mode);
    };
});
document.querySelectorAll('[data-preset]').forEach((button, i) => {
    button.onclick = () => setState(...presets[i].map(angle => angle * rad));
});
byId('gate-reset').onclick = () => setState(0, 0);
controls.querySelectorAll('[data-run],[data-op]').forEach(button => {
    button.onclick = () => runActivity(button.dataset.op);
});
controls.oninput = () => {
    if (active === 'state') return setState(byId('theta').value * rad, byId('phi').value * rad);
    clearResult();
    if (active === 'bell') updateBell();
    if (active === 'measure') updateBasis();
    if (active === 'noise') updateNoise();
    if (active === 'teleport') network.setStage(1);
};
const initialMode = location.hash.slice(1);
switchMode(modes.some(item => item.dataset.mode === initialMode) ? initialMode : 'state');
