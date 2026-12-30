// The shell is illustrative. The lab draws the actual state and axes on top.
function createOrbit(canvas, { figure = 0, camera, overlay, pair } = {}) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return { draw() {} };
    const { PI, sin, cos } = Math;
    const tau = 2 * PI;
    let index = figure, time = 0, previous = 0, frame;
    let visible = false;
    let light = false;
    const scale = Math.min(1.7, Math.max(1.25, window.devicePixelRatio || 1));
    canvas.width = 820 * scale;
    canvas.height = 660 * scale;
    ctx.scale(scale, scale);
    ctx.translate(410, 330);

    // Keep the dust in stable positions as the field evolves.
    const dust = Array.from({length: 1700}, (_, i) => {
        const t = i * 2.39996;
        const d = 380 * Math.sqrt(i / 1700);
        return [cos(t) * d, sin(t) * d, .5 + Math.sin(i * 1.57) * .37];
    });

    function haze(x, y, r, color) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, color);
        g.addColorStop(1, color.slice(0, 7) + '00');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }

    function bead(x, y, r, shade) {
        haze(x, y, r * 7, shade + '6a');
        haze(x, y, r * 2.5, shade);
        ctx.fillStyle = light ? '#213ba4' : '#faffff';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, tau);
        ctx.fill();
    }

    function orbit(a, b, rotation, phase, dotted = false) {
        ctx.save();
        ctx.rotate(rotation);
        ctx.beginPath();
        ctx.ellipse(0, 0, a, b, 0, 0, tau);
        ctx.strokeStyle = light ? '#4960aa65' : '#b5c9ff6e';
        ctx.lineWidth = .85;
        if (dotted) ctx.setLineDash([2, 5]);
        ctx.stroke();
        bead(a * cos(phase), b * sin(phase), dotted ? 2.7 : 4, '#9896ff');
        ctx.restore();
    }

    function spectrum() {
        const color = ctx.createLinearGradient(-130, -205, 170, 195);
        const shades = light
            ? ['#213ac2','#1445b8','#4331c1','#6a1dc7','#243cb1']
            : ['#9af4ff','#578eff','#9481ff','#be83ff','#61c9ff'];
        shades.forEach((shade, i) => color.addColorStop(i / 4, shade));
        return color;
    }

    // A bundle of closed curves on a rotating sphere. The small radial
    // differences between neighboring curves give the bright folds depth.
    function shell(cx, cy, r, phase, count) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-.39 + (camera ? camera.pitch - .43 : 0));
        const color = spectrum();
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        const tilt = .58 + .15 * sin(phase);
        const st = sin(tilt), ct = cos(tilt);
        const samples = 264;
        for (let i = 0; i < count; i++) {
            const u = i * tau / count;
            const twist = .34 * sin(phase * .72 + 3 * u);
            ctx.beginPath();
            for (let j = 0; j <= samples; j++) {
                const t = j * tau / samples;
                const a = t + u;
                const lat = sin(2 * t + u + .48 * sin(3 * a + phase)) * 1.34;
                const lng = (camera ? camera.yaw - .7 : 0) + a + .65 * sin(t - u + phase) + twist;
                const radius = r * (.956 + .04 * cos(3 * a - u + phase));
                const x = radius * cos(lat) * cos(lng);
                const y = radius * sin(lat);
                const z = radius * cos(lat) * sin(lng);
                ctx.lineTo(x, y * ct + st * z);
            }
            ctx.lineWidth = i % 9 ? .88 : 1.7;
            ctx.globalAlpha = (.24 + .14 * cos(u * 4)) * (light ? .62 : 1) * (camera ? .78 : 1);
            ctx.stroke();
        }
        ctx.restore();
    }

    function interference() {
        const gradient = spectrum();
        ctx.strokeStyle = gradient;
        ctx.lineWidth = 1.1;
        for (let i = 0; i <= 135; i++) {
            const offset = (i - 67.5) / 67.5;
            ctx.beginPath();
            for (let x = -350; x < 351; x += 2) {
                const spread = cos(x * PI / 700) ** 1.4;
                const y = 210 * spread * sin(x / 59 + time + offset * 3.2) * cos(x / 135 - offset * 1.4);
                ctx.lineTo(x, y + offset * 16);
            }
            ctx.globalAlpha = .15 + .18 * cos(offset * PI / 2);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
    }

    function draw() {
        light = document.documentElement.dataset.theme === 'light';
        ctx.clearRect(-410, -330, 820, 660);
        ctx.save();
        ctx.fillStyle = light ? '#4656b6' : '#afc6ff';
        for (const [x, y, s] of dust) {
            ctx.globalAlpha = s * (.47 + .28 * sin(time * 2 + x)) * (1 - Math.max(0, Math.abs(y)-240)/90);
            ctx.fillRect(x, y, s * 1.8, s * 1.8);
        }
        ctx.globalAlpha = 1;
        haze(-54, -50, 320, light ? '#758cff36' : '#174aff45');
        haze(80, 64, 265, light ? '#916eff2c' : '#763dff54');
        ctx.globalCompositeOperation = light ? 'source-over' : 'lighter';
        if (index === 0) {
            if (camera) ctx.scale(camera.scale, camera.scale);
            orbit(358, 114, -.43, time * .86 + .42);
            orbit(324, 148, -.72, time * .58 + 3.05, true);
            shell(0, 0, 239, time, 132);
            if (!camera) bead(0, 0, 5, '#75cbff');
        } else if (index === 1) {
            orbit(352, 184, -.35, time + .8, true);
            shell(-133, 49, 155, time, 78);
            shell(133, -49, 155, (pair?.opposite ? time : -time) + (pair?.minus ? 0 : PI), 78);
            for (const side of [-1, 1]) bead(side * 133, -side * 49, 4, '#c7a8ff');
        } else {
            orbit(278, 276, -.4, time * .45, true);
            interference();
            for (const x of [-350,350]) bead(x, 0, 4, '#90bfff');
        }
        ctx.restore();
        if (overlay) overlay(ctx, light);
    }

    function tick(now) {
        if (now - previous >= 40) {
            time += Math.min(80, now - previous) * .00033;
            previous = now;
            draw();
        }
        frame = requestAnimationFrame(tick);
    }
    function update() {
        cancelAnimationFrame(frame);
        if (!reducedMotion.matches && visible && !document.hidden) frame = requestAnimationFrame(tick);
        if (visible) draw();
    }
    reducedMotion.addEventListener('change', update);
    new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }).observe(canvas);
    document.addEventListener('visibilitychange', update);
    draw();
    return {
        draw,
        select(value) {
            index = value;
            time = 0;
            draw();
        }
    };
}

if (byId('qubit')) {
    const art = createOrbit(byId('qubit'));
    const names = ['Superposition', 'Entanglement', 'Interference'];
    let index = 0;
    function change(direction) {
        index = (index + direction + names.length) % names.length;
        byId('fig-number').textContent = 'Fig. 0' + (index + 1);
        byId('fig-title').textContent = names[index];
        art.select(index);
    }
    byId('next-fig').onclick = () => change(1);
    byId('prev-fig').onclick = () => change(-1);
}
