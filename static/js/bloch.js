// Orthographic projection keeps rotations and the state vector consistent
// even on devices without WebGL. Camera motion never changes the qubit.
class BlochSphere3D {
    constructor(id) {
        this.viewport = byId(id);
        this.camera = {};
        this.resetView();
        this.currentState = { x: 0, y: 0, z: 1, theta: 0, phi: 0, purity: 1 };
        const canvas = document.createElement('canvas');
        canvas.setAttribute('aria-hidden', 'true');
        this.viewport.append(canvas);
        this.art = createOrbit(canvas, {
            camera: this.camera,
            overlay: (ctx, light) => this.drawVector(ctx, light)
        });
        this.bindControls();
        new ResizeObserver(() => this.resize()).observe(this.viewport);
        document.fonts.ready.then(() => this.resize());
    }

    resetView() {
        Object.assign(this.camera, { yaw: .7, pitch: .43, scale: 1 });
        this.art?.draw();
    }

    resize() {
        this.art.draw();
    }

    bindControls() {
        const view = this.viewport;
        const camera = this.camera;
        const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
        const move = (x, y, zoom = 0) => {
            camera.yaw += x;
            camera.pitch = clamp(camera.pitch + y, -1.32, 1.32);
            camera.scale = clamp(camera.scale + zoom, .65, 1.13);
            this.art.draw();
        };
        view.onkeydown = event => {
            const x = {ArrowLeft: -1, ArrowRight: 1}[event.key] || 0;
            const y = {ArrowUp: 1, ArrowDown: -1}[event.key] || 0;
            const zoom = {'+': 1, '=': 1, '-': -1}[event.key] || 0;
            if ((!x && !y && !zoom) || event.ctrlKey || event.metaKey || event.altKey) return;
            event.preventDefault();
            move(x * .16, y * .16, zoom * .07);
        };
        let last;
        view.onpointerdown = event => {
            if (!event.isPrimary || event.button !== 0) return;
            view.setPointerCapture(event.pointerId);
            last = event;
        };
        view.onpointermove = event => {
            if (!last || !view.hasPointerCapture(event.pointerId)) return;
            move((event.clientX - last.clientX) * .009, (last.clientY - event.clientY) * .009);
            last = event;
        };
        view.onlostpointercapture = () => { last = null; };
        view.ondblclick = () => this.resetView();
    }

    // A gate rotates the Bloch vector by π. Interpolate the display only,
    // so repeated operations always use the completed state.
    displayedState() {
        if (!this.turn) return this.currentState;
        const t = (performance.now() - this.turn.start) / 520;
        if (t >= 1 || reducedMotion.matches) {
            this.turn = null;
            return this.currentState;
        }
        const { x, y, z, axis: [a, b, c] } = this.turn;
        const angle = Math.PI * t * t * (3 - 2 * t);
        const cos = Math.cos(angle), sin = Math.sin(angle);
        const parallel = (a * x + b * y + c * z) * (1 - cos);
        return {
            x: x * cos + (b * z - c * y) * sin + a * parallel,
            y: y * cos + (c * x - a * z) * sin + b * parallel,
            z: z * cos + (a * y - b * x) * sin + c * parallel
        };
    }

    drawVector(ctx, light) {
        const { sin, cos, PI } = Math;
        const { yaw, pitch, scale } = this.camera;
        const radius = 237 * scale;
        const cy = cos(yaw), sy = sin(yaw), cp = cos(pitch), sp = sin(pitch);
        const project = (x, y, z) => [
            radius * (cy * x + sy * y),
            radius * (sp * (sy * x - cy * y) - cp * z)
        ];
        const dark = light ? '#171950' : '#e4e7ff';
        const rim = light ? '#3944ae93' : '#c8d4ff95';
        const pale = light ? '#ffffff' : '#101326';
        const marker = light ? '#3228b3' : '#94ebff';
        ctx.save();
        ctx.lineCap = ctx.lineJoin = 'round';
        const line = (from, to, color, width, dash = []) => {
            ctx.beginPath();
            ctx.moveTo(...from);
            ctx.lineTo(...to);
            ctx.setLineDash(dash);
            ctx.strokeStyle = color;
            ctx.lineWidth = width;
            ctx.stroke();
            ctx.setLineDash([]);
        };
        const dot = (point, r, fill) => {
            ctx.beginPath();
            ctx.arc(...point, r, 0, 2 * PI);
            ctx.fillStyle = fill;
            ctx.fill();
        };
        // The rim and projected equator intersect all six basis directions.
        ctx.strokeStyle = rim;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, 2 * PI);
        ctx.stroke();
        for (const half of [0, 1]) {
            ctx.beginPath();
            ctx.setLineDash(half === Number(sp > 0) ? [4, 7] : []);
            ctx.ellipse(0, 0, radius, Math.abs(radius * sp), 0, PI * half, PI * (half + 1));
            ctx.stroke();
        }
        const axes = [
            ['X', project(1, 0, 0), '|+⟩', '|−⟩'],
            ['Y', project(0, 1, 0), '|+i⟩', '|−i⟩'],
            ['Z', project(0, 0, 1), '|0⟩', '|1⟩']
        ];
        for (const [name, [a, b]] of axes) {
            const active = name === this.basis;
            line([-a, -b], [a, b], active ? marker : dark + '94', active ? 3 : 1.6, [6, 7]);
            dot([a, b], 4.5, dark);
            dot([-a, -b], 4.5, dark);
        }
        const { x, y, z } = this.displayedState();
        const tip = project(x, y, z);
        const foot = project(x, y, 0);
        if (Math.abs(z) > .01 && Math.hypot(x, y) > .01) {
            line([0, 0], foot, dark, 1.8, [3, 6]);
            line(foot, tip, dark, 1.8, [3, 6]);
            dot(foot, 4, marker);
        }
        line([0, 0], tip, pale, 10);
        line([0, 0], tip, marker, 5);
        dot([0, 0], 8, pale);
        dot([0, 0], 5, dark);
        ctx.shadowColor = marker;
        ctx.shadowBlur = 22;
        dot(tip, 15, pale);
        ctx.shadowBlur = 0;
        dot(tip, 11, marker);
        dot(tip, 4, pale);

        // Keep labels outside the shell even when an axis points at the viewer.
        const small = Math.min(this.viewport.clientWidth, this.viewport.clientHeight * 820 / 660) < 480;
        ctx.font = '500 ' + (small ? 32 : 24) + 'px Plex, monospace';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';
        ctx.lineWidth = 8;
        ctx.strokeStyle = pale;
        const placed = [];
        for (const [name, [a, b], pos, neg] of axes.reverse()) {
            let angle = Math.atan2(b, a);
            while (placed.some(other => Math.abs(sin(other - angle)) < .44)) angle += .1;
            placed.push(angle);
            ctx.fillStyle = this.basis === name ? marker : dark;
            for (const sign of [1, -1]) {
                const label = sign === 1 ? pos : neg;
                const offset = sign * (radius + (small ? 39 : 33));
                const point = [offset * cos(angle), offset * sin(angle)];
                if (Math.abs(sin(angle - Math.atan2(b, a))) > .05) {
                    line([a * sign, b * sign], point, rim, 1.5, [2, 6]);
                    ctx.lineWidth = 8;
                    ctx.strokeStyle = pale;
                }
                ctx.strokeText(label, ...point);
                ctx.fillText(label, ...point);
            }
        }
        ctx.restore();
    }

    updateState(state, gate) {
        const axis = {
            X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1],
            H: [Math.SQRT1_2, 0, Math.SQRT1_2]
        }[gate];
        this.turn = axis && !reducedMotion.matches
            ? { ...this.currentState, axis, start: performance.now() } : null;
        Object.assign(this.currentState, state);
        const {theta, phi, x, y, z} = this.currentState;
        const coordinate = n => (Math.abs(n) < .005 ? 0 : n).toFixed(2);
        byId('coord-theta').textContent = theta.toFixed(4) + ' rad';
        byId('coord-phi').textContent = phi.toFixed(4) + ' rad';
        byId('coord-xyz').textContent = '(' + [x, y, z].map(coordinate).join(', ') + ')';
        this.art.draw();
    }

    applyPauli(operator) {
        const { x, y, z, purity } = this.currentState;
        const [a, b, c] = {
            X: [x, -y, -z], Y: [-x, y, -z], Z: [-x, -y, z], H: [z, -y, x]
        }[operator];
        const theta = Math.acos(Math.max(-1, Math.min(1, c / (Math.hypot(a, b, c) || 1))));
        const phi = a || b ? (Math.atan2(b, a) + 2 * Math.PI) % (2 * Math.PI) : 0;
        this.updateState({theta, phi, x: a, y: b, z: c, purity}, operator);
        showToast(operator === 'H' ? 'Applied Hadamard' : 'Applied Pauli ' + operator);
    }
}
