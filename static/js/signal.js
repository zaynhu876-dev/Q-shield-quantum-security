// A schematic of the protocol, separate from the measured data in the report.
// The wave envelope illustrates the noise setting. Its position is not a sample.
class SignalPath {
    constructor() {
        this.panel = byId('signal');
        this.canvas = this.panel.querySelector('canvas');
        this.ctx = this.canvas.getContext('2d');
        this.state = { scenario: 'Legitimate Communication', noiseLevel: .02, stage: 1 };
        this.time = 0;
        this.motion = !reducedMotion.matches;
        this.tick = this.tick.bind(this);
        new ResizeObserver(() => this.resize()).observe(this.panel);
        new IntersectionObserver(([entry]) => {
            this.visible = entry.isIntersecting;
            this.refresh();
        }).observe(this.panel);
        this.resize();
    }

    resize() {
        const { clientWidth: w, clientHeight: h } = this.panel;
        if (!w || !h) return;
        this.w = w;
        this.h = h;
        const scale = Math.min(2, devicePixelRatio);
        this.canvas.width = w * scale;
        this.canvas.height = h * scale;
        this.ctx.setTransform(scale, 0, 0, scale, 0, 0);
        this.refresh();
    }

    refresh() {
        if (this.frame) cancelAnimationFrame(this.frame);
        this.previous = 0;
        this.draw();
        if (this.motion && this.visible) this.frame = requestAnimationFrame(this.tick);
    }

    tick(now) {
        if (now - this.previous >= 1000 / 30) {
            this.time += Math.min(.05, (now - this.previous) / 1000);
            this.previous = now;
            this.draw();
        }
        this.frame = requestAnimationFrame(this.tick);
    }

    setStage(stage) {
        this.state.stage = stage;
        this.panel.dataset.stage = stage;
        this.draw();
    }

    setNoiseLevel(value) {
        this.state.noiseLevel = value;
        this.draw();
    }

    setScenario(scenario) {
        this.state.result = null;
        this.state.scenario = scenario;
        const marker = byId('event-marker');
        const label = {
            'Intercept & Resend': 'Eve intercepts',
            'Channel Manipulation': 'Disturbance',
            'Impersonation': 'False identity',
            'Signature Forgery': 'Altered state',
            'Replay Attack': 'Replayed bits'
        }[scenario];
        marker.textContent = label || '';
        marker.hidden = !label;
        this.panel.setAttribute('aria-label', 'Alice signs a state, Bob receives it and Charlie illustrates a second verifier. Scenario: ' + scenario + '.');
        this.draw();
    }

    triggerExperiment(run) {
        this.setScenario(run.attack_type);
        this.state.result = run;
        this.setNoiseLevel(run.noise_level);
        this.setStage(9);
    }

    draw() {
        const {ctx, w, h, time} = this;
        if (!w || !h) return;
        const start = w * .16, span = w * .68, mid = h * .4;
        const {stage, scenario, noiseLevel} = this.state;
        const alert = scenario !== 'Legitimate Communication';
        const replay = scenario === 'Replay Attack';
        const waveHeight = Math.min(42, span * .093, h * .11);
        const violet = '#b2aaff', mint = '#67e4cb', pink = '#ff889f', gold = '#ffcf81';
        ctx.clearRect(0, 0, w, h);

        function point(x, y, color, r) {
            ctx.beginPath();
            ctx.arc(x, y, r, 0, 2 * Math.PI);
            ctx.fillStyle = color;
            ctx.fill();
        }
        function trace(from, to, y, color, amplitude, focus, dashed = false) {
            // The two endpoints share a horizontal tangent with the channel.
            const position = t => y + amplitude * (Math.sin(Math.PI * t / 2) ** 2);
            ctx.strokeStyle = color;
            ctx.globalAlpha = focus ? .95 : .54;
            ctx.lineWidth = focus ? 1.7 : 1.2;
            ctx.setLineDash(dashed ? [5, 5] : []);
            ctx.beginPath();
            for (let i = 0; i <= 100; i++) {
                const t = i / 100;
                ctx.lineTo(from + t * (to - from), position(t));
            }
            ctx.stroke();
            ctx.setLineDash([]);
            if (focus) {
                const t = (.31 + time * .22) % 1;
                point(from + t * (to - from), position(t), color, 3);
            }
        }
        const classical = stage === 4 || replay;
        const bitColor = replay ? pink : gold;
        trace(start, w / 2, mid, bitColor, -.26 * h, classical, true);
        trace(w / 2, w - start, .14 * h, bitColor, .26 * h, classical, true);
        trace(w - start, w / 2, mid, mint, .31 * h, stage >= 7);

        const channel = ctx.createLinearGradient(start, 0, w - start, 0);
        channel.addColorStop(0, violet);
        channel.addColorStop(.5, alert && !replay ? pink : '#94c4ff');
        channel.addColorStop(1, '#76d2ff');
        ctx.strokeStyle = channel;
        ctx.lineWidth = 1;
        const phase = time * 1.35;
        ctx.globalCompositeOperation = 'lighter';
        for (let n = 0; n < 28; n++) {
            const offset = n * .135;
            ctx.beginPath();
            for (let i = 0; i <= 150; i++) {
                const t = i / 150;
                const u = Math.PI * t;
                const wave = Math.sin(5 * u - phase + offset) * Math.cos(2 * u - offset * .52);
                const noise = noiseLevel * Math.sin(33 * u + offset * 4 + phase) * 1.6;
                ctx.lineTo(start + t * span, mid + waveHeight * Math.sin(u) * (wave + noise));
            }
            ctx.globalAlpha = (n % 7 === 0 ? .62 : .20) * (classical ? .46 : 1);
            ctx.stroke();
        }
        for (let i = 0; i < 110; i++) {
            const t = (time * .09 + i * .618) % 1;
            const envelope = Math.sin(Math.PI * t);
            const dy = Math.sin(i * 51.7 + phase) * Math.cos(i * .07) * envelope;
            ctx.globalAlpha = .3 + .6 * envelope;
            point(start + t * span, mid + waveHeight * 1.55 * dy, channel, i % 6 ? .7 : 1.4);
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
    }
}
