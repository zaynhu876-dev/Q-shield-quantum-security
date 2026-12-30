// The signal diagram is available everywhere. Only allocate the 3D network
// when requested, and keep it in sync with the same simulation state.
function createNetwork(panel) {
    const signal = new SignalPath();
    const toggle = byId('view-toggle');
    const viewport = byId('network');
    let globe;
    toggle.setAttribute('aria-label', '3D network view');
    toggle.hidden = !QuantumNetwork3D.isAvailable();
    toggle.onclick = () => {
        const open = viewport.hidden;
        viewport.hidden = !open;
        if (open && !globe) {
            try {
                globe = new QuantumNetwork3D('network', { autoRotate: signal.motion });
            } catch {
                viewport.replaceChildren();
                viewport.hidden = toggle.hidden = true;
                globe = null;
                showToast('3D rendering unavailable. Showing the signal diagram.');
                panel.querySelector('.expand').focus();
                return;
            }
            bindCamera(viewport, globe);
            globe.motion = signal.motion;
            if (signal.state.result) globe.triggerExperiment(signal.state.result);
            else globe.setScenario(signal.state.scenario);
            globe.setNoiseLevel(signal.state.noiseLevel);
            globe.setStage(signal.state.stage);
        }
        signal.panel.hidden = open;
        panel.classList.toggle('globe', open);
        toggle.setAttribute('aria-pressed', open);
        globe.isFullscreen = document.fullscreenElement === panel;
        if (open) globe.resize();
        else signal.resize();
    };
    function setMotion(enabled) {
        signal.motion = enabled;
        signal.refresh();
        if (globe) globe.motion = globe.autoRotate = enabled;
    }
    setMotion(!reducedMotion.matches);
    reducedMotion.addEventListener('change', () => setMotion(!reducedMotion.matches));
    return {
        state: signal.state,
        setScenario(value) { signal.setScenario(value); globe?.setScenario(value); },
        setStage(stage) { signal.setStage(stage); globe?.setStage(stage); },
        setNoiseLevel(value) { signal.setNoiseLevel(value); globe?.setNoiseLevel(value); },
        triggerExperiment(run) { signal.triggerExperiment(run); globe?.triggerExperiment(run); },
        resetView() { globe?.resetView(); },
        resize() {
            if (globe) globe.isFullscreen = document.fullscreenElement === panel;
            if (viewport.hidden) signal.resize();
            else globe.resize();
        }
    };
}

function initScene(kind) {
    const panel = byId(kind + '-scene');
    const instance = kind === 'network' ? createNetwork(panel) : new BlochSphere3D(kind);
    const reset = panel.querySelector('.reset');
    reset.onclick = () => instance.resetView();
    const expand = panel.querySelector('.expand');
    expand.hidden = !document.fullscreenEnabled;
    expand.onclick = async () => {
        try {
            if (document.fullscreenElement) await document.exitFullscreen();
            else await panel.requestFullscreen();
        } catch { showToast('Fullscreen is unavailable in this browser.'); }
    };
    panel.onfullscreenchange = () => instance.resize();
    return instance;
}

function bindCamera(canvas, instance) {
    canvas.onkeydown = event => {
        const x = {ArrowLeft: -1, ArrowRight: 1}[event.key] || 0;
        const y = {ArrowUp: 1, ArrowDown: -1}[event.key] || 0;
        const zoom = {'+': -1, '=': -1, '-': 1}[event.key] || 0;
        if ((!x && !y && !zoom) || event.ctrlKey || event.metaKey || event.altKey) return;
        event.preventDefault();
        const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
        instance.autoRotate = false;
        const angle = instance.cameraAngle;
        angle.theta += x * .16;
        angle.phi = clamp(angle.phi + y * .16, -1.1, 1.1);
        angle.radius = clamp(angle.radius + zoom, 8, 40);
        instance.updateCameraPosition();
    };
}
