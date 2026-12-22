// A plane towing kind messages by day, and satellites spelling them out at night. Remove this file, flyby.css and their references to drop them.
const dayMessages = ['Clear skies ahead', 'You are stellar', 'Hope your day shines', 'You\u2019ve got this', 'Have a lovely day', 'Rest up, observer', 'Good photons await', 'Glad you are here'];
const nightMessages = ['GOOD SEEING', 'CLEAR SKIES', 'HAPPY OBSERVING', 'LOW WIND', 'HIGH STREHL', 'ROUND PSFS', 'NO CLOUDS', 'YOU GOT THIS', 'STEADY STARS'];
const pause = 6;
const planeSpeed = 42;
const sign = {height: 24, rope: 26, tail: 10};
const swarm = {stream: 4, travel: 3.5, hold: 12, pitch: 3.4};
// 5 by 7 dot letters, one hex byte per column with the top row in the lowest bit.
const letters = {
    A: '7e1111117e', B: '7f49494936', C: '3e41414122', D: '7f4141221c', E: '7f49494941', F: '7f09090901', G: '3e4149497a', H: '7f0808087f', I: '00417f4100',
    J: '2040413f01', K: '7f08142241', L: '7f40404040', M: '7f020c027f', N: '7f0408107f', O: '3e4141413e', P: '7f09090906', Q: '3e4151215e', R: '7f09192946',
    S: '4649494931', T: '01017f0101', U: '3f4040403f', V: '1f2040201f', W: '3f4038403f', X: '6314081463', Y: '0708700807', Z: '6151494543', ' ': '0000000000'
};

const strip = document.querySelector('night-strip');
const canvas = document.createElement('canvas');
canvas.className = 'flyby';
const context = canvas.getContext('2d');
const glow = makeGlow();
const next = {day: Math.floor(Math.random() * dayMessages.length), night: Math.floor(Math.random() * nightMessages.length)};
let width = 0;
let height = 0;
let ratio = 1;
let flight = null;
let wait = 1;
let visible = false;
let frame = null;
let last = 0;

function isNight() {
    const [latitude, longitude] = (strip.getAttribute('site') || '19.8286,-155.4742').split(',').map(Number);
    const observer = new Astronomy.Observer(latitude, longitude, 0);
    const now = new Date();
    const sun = Astronomy.Equator('Sun', now, observer, true, true);
    return Astronomy.Horizon(now, observer, sun.ra, sun.dec, 'normal').altitude < -6;
}

// Open sky left of the clocks, or below them when the strip is narrow.
function lane() {
    const box = strip.getBoundingClientRect();
    const clocks = strip.querySelector('.banner-clocks')?.getBoundingClientRect();
    if (!clocks) return {left: 0, right: width, y: height * 0.3};
    const right = clocks.left - box.left;
    if (right > 230) return {left: 0, right, y: height * 0.3};
    return {left: 0, right: width, y: (clocks.bottom - box.top + height) / 2};
}

function makeGlow() {
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = 32;
    const brush = sprite.getContext('2d');
    const light = brush.createRadialGradient(16, 16, 0, 16, 16, 16);
    light.addColorStop(0, '#fff');
    light.addColorStop(0.3, 'rgba(225, 238, 255, 0.95)');
    light.addColorStop(0.5, 'rgba(150, 190, 255, 0.3)');
    light.addColorStop(1, 'rgba(150, 190, 255, 0)');
    brush.fillStyle = light;
    brush.fillRect(0, 0, 32, 32);
    return sprite;
}

function makeSign(message) {
    const cloth = document.createElement('canvas');
    const brush = cloth.getContext('2d');
    const font = '400 15px "Stack Sans Headline", system-ui, sans-serif';
    brush.font = font;
    const length = Math.ceil(brush.measureText(message).width) + 26 + sign.tail;
    cloth.width = length * ratio;
    cloth.height = sign.height * ratio;
    brush.scale(ratio, ratio);
    brush.beginPath();
    brush.moveTo(0, 0);
    brush.lineTo(length, 0);
    brush.lineTo(length, sign.height);
    brush.lineTo(0, sign.height);
    brush.lineTo(sign.tail, sign.height / 2);
    brush.closePath();
    brush.fillStyle = '#fff6e4';
    brush.fill();
    brush.font = font;
    brush.fillStyle = '#a8323a';
    brush.textBaseline = 'middle';
    brush.fillText(message, sign.tail + 13, sign.height / 2 + 1);
    return {cloth, length};
}

function drawPlane(x, y, time) {
    context.save();
    context.translate(x, y);
    context.rotate(0.04 * Math.sin(time * 1.1));
    context.fillStyle = '#b8323c';
    context.beginPath();
    context.moveTo(-23, -2);
    context.lineTo(-27, -13);
    context.lineTo(-20, -13);
    context.lineTo(-12, -3);
    context.fill();
    context.fillStyle = '#e2474f';
    context.beginPath();
    context.moveTo(-26, -3);
    context.quadraticCurveTo(-4, -8, 14, -7);
    context.quadraticCurveTo(21, -6, 21, 0);
    context.quadraticCurveTo(20, 7, 10, 7);
    context.quadraticCurveTo(-8, 7, -26, 0);
    context.fill();
    context.fillStyle = '#cfe9ff';
    context.beginPath();
    context.ellipse(3, -7, 7, 5, 0, Math.PI, 0);
    context.fill();
    context.fillStyle = '#fff6e4';
    context.beginPath();
    context.ellipse(1, 1, 12, 2.6, 0.08, 0, 2 * Math.PI);
    context.fill();
    context.fillStyle = '#2c2f3a';
    context.beginPath();
    context.arc(8, 10, 2.6, 0, 2 * Math.PI);
    context.fill();
    context.fillRect(21, -1.5, 3, 3);
    context.fillStyle = 'rgba(240, 244, 255, 0.75)';
    const blade = 3 + 8 * Math.abs(Math.sin(time * 23));
    context.fillRect(23.5, -blade, 1.8, 2 * blade);
    context.restore();
}

function planeFlight() {
    const {cloth, length} = makeSign(dayMessages[next.day++ % dayMessages.length]);
    const total = length + sign.rope + 60;
    return time => {
        const {y} = lane();
        const nose = -30 + time * planeSpeed;
        const planeY = y + 3 * Math.sin(time * 0.9);
        const hitch = nose - 26;
        const front = hitch - sign.rope;
        // The cloth ripples more toward its loose end.
        const ripple = back => y + 3 * Math.sin(time * 0.9 - 0.6) + (1 + 2.5 * back / length) * Math.sin(back * 0.045 - time * 4);
        context.strokeStyle = 'rgba(255, 255, 255, 0.8)';
        context.lineWidth = 1;
        context.beginPath();
        for (const corner of [-1, 1]) {
            context.moveTo(hitch, planeY - 2);
            context.lineTo(front, ripple(0) + corner * sign.height / 2);
        }
        context.stroke();
        for (let x = 0; x < length; x += 2) {
            const slice = Math.min(2, length - x);
            context.drawImage(cloth, x * ratio, 0, slice * ratio, cloth.height, front - length + x, ripple(length - x) - sign.height / 2, slice + 0.5, sign.height);
        }
        drawPlane(nose, planeY, time);
        return nose - total < width;
    };
}

function swarmFlight() {
    const message = nightMessages[next.night++ % nightMessages.length];
    const dots = [];
    [...message].forEach((letter, index) => {
        for (let column = 0; column < 5; column++) {
            const bits = parseInt(letters[letter].slice(column * 2, column * 2 + 2), 16);
            for (let row = 0; row < 7; row++) if (bits >> row & 1) dots.push({x: index * 6 + column, y: row - 3, phase: Math.random() * 2 * Math.PI});
        }
    });
    // The rightmost satellites lead the train in and out.
    dots.sort((a, b) => b.x - a.x);
    const columns = message.length * 6 - 1;
    const leave = swarm.stream + swarm.travel + swarm.hold;
    return time => {
        const {left, right, y} = lane();
        const pitch = Math.min(swarm.pitch, (right - left - 36) / columns);
        const start = (left + right - (columns - 1) * pitch) / 2 + 0.5 * (time - leave / 2);
        const size = pitch * 2.6;
        context.globalCompositeOperation = 'lighter';
        dots.forEach((dot, index) => {
            const delay = index / dots.length * swarm.stream;
            const arrive = Math.min(1, Math.max(0, (time - delay) / swarm.travel));
            const depart = Math.min(1, Math.max(0, (time - leave - delay) / swarm.travel));
            const into = 1 - (1 - arrive) ** 3;
            const away = depart ** 3;
            const homeX = start + dot.x * pitch;
            const homeY = y + dot.y * pitch;
            const x = -20 + (homeX + 20) * into + (width + 20 - homeX) * away;
            const dotY = y + 30 + (homeY - y - 30) * into + (y - 20 - homeY) * away;
            context.globalAlpha = 0.85 + 0.15 * Math.sin(time * 2 + dot.phase);
            context.drawImage(glow, x - size / 2, dotY - size / 2, size, size);
        });
        context.globalAlpha = 1;
        context.globalCompositeOperation = 'source-over';
        return time < leave + swarm.stream + swarm.travel;
    };
}

function tick(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    if (flight) {
        flight.time += dt;
        if (!flight.draw(flight.time)) {
            flight = null;
            wait = pause;
        }
    } else {
        wait -= dt;
        if (wait <= 0) flight = {time: 0, draw: isNight() ? swarmFlight() : planeFlight()};
    }
    frame = visible ? requestAnimationFrame(tick) : null;
}

function fit() {
    ({width, height} = canvas.getBoundingClientRect());
    ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
}

if (strip && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    strip.append(canvas);
    new ResizeObserver(fit).observe(canvas);
    new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible && !frame) {
            last = performance.now();
            frame = requestAnimationFrame(tick);
        }
    }).observe(strip);
}
