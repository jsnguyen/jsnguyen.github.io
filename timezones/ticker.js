// Dot matrix ticker with messages scrolling across a lamp board. Remove this file, ticker.css, ticker-messages.js and their references to drop it.
import {messages} from './ticker-messages.js';

const speed = 20;
const rows = 11;
const topRow = 2;
const gap = ' '.repeat(3) + '*' + ' '.repeat(3);
const lamps = {off: 'rgba(255, 176, 64, 0.1)', on: '#ffb347', core: '#ffe2a8', glow: 'rgba(255, 150, 30, 0.4)'};
// 5 by 7 dot letters, one hex byte per column with the top row in the lowest bit.
const letters = {
    A: '7e1111117e', B: '7f49494936', C: '3e41414122', D: '7f4141221c', E: '7f49494941', F: '7f09090901', G: '3e4149497a', H: '7f0808087f', I: '00417f4100',
    J: '2040413f01', K: '7f08142241', L: '7f40404040', M: '7f020c027f', N: '7f0408107f', O: '3e4141413e', P: '7f09090906', Q: '3e4151215e', R: '7f09192946',
    S: '4649494931', T: '01017f0101', U: '3f4040403f', V: '1f2040201f', W: '3f4038403f', X: '6314081463', Y: '0708700807', Z: '6151494543', ' ': '0000000000',
    0: '3e5149453e', 1: '00427f4000', 2: '4261514946', 3: '2141454b31', 4: '1814127f10', 5: '2745454539', 6: '3c4a494930', 7: '0171090503', 8: '3649494936', 9: '064949291e',
    '.': '0060600000', ',': '0050300000', "'": '0005030000', '-': '0808080808', ':': '0036360000', '/': '2010080402', '%': '2313086462', '!': '00005f0000',
    '?': '0201510906', '+': '08083e0808', '(': '001c224100', ')': '0041221c00', '&': '3649552250', '=': '1414141414', '*': '14083e0814'
};

const holder = document.querySelector('.ticker');
const canvas = document.createElement('canvas');
const context = canvas.getContext('2d');
let width = 0;
let pitch = 0;
let columns = 0;
let ratio = 1;
let board = null;
let lamp = null;
let queue = [];
let tape = [];
let steps = 0;
let visible = false;
let frame = null;
let last = 0;

function shuffled(list) {
    const deck = [...list];
    for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
}

// One number per column of lamps, with a blank column after each letter.
function toColumns(text) {
    return [...text.toUpperCase()].flatMap(letter => [...(letters[letter] ?? letters[' ']).match(/../g).map(byte => parseInt(byte, 16)), 0]);
}

function dot(brush, x, y, radius, color) {
    brush.fillStyle = color;
    brush.beginPath();
    brush.arc(x, y, radius, 0, 2 * Math.PI);
    brush.fill();
}

function layer(w, h) {
    const sheet = document.createElement('canvas');
    sheet.width = Math.round(w * ratio);
    sheet.height = Math.round(h * ratio);
    const brush = sheet.getContext('2d');
    brush.scale(ratio, ratio);
    return {sheet, brush};
}

function fit() {
    const newWidth = holder.clientWidth;
    const newRatio = Math.min(devicePixelRatio || 1, 2);
    if (!newWidth || newWidth === width && newRatio === ratio) return;
    width = newWidth;
    ratio = newRatio;
    pitch = width < 560 ? 4 : 5;
    columns = Math.ceil(width / pitch);
    const height = rows * pitch;
    holder.style.height = height + 'px';
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);

    const unlit = layer(width, height);
    for (let x = 0; x < columns; x++) for (let y = 0; y < rows; y++) dot(unlit.brush, (x + 0.5) * pitch, (y + 0.5) * pitch, pitch * 0.36, lamps.off);
    board = unlit.sheet;
    const lit = layer(2 * pitch, 2 * pitch);
    const halo = lit.brush.createRadialGradient(pitch, pitch, 0, pitch, pitch, pitch);
    halo.addColorStop(0, lamps.glow);
    halo.addColorStop(1, 'rgba(255, 150, 30, 0)');
    lit.brush.fillStyle = halo;
    lit.brush.fillRect(0, 0, 2 * pitch, 2 * pitch);
    dot(lit.brush, pitch, pitch, pitch * 0.4, lamps.on);
    dot(lit.brush, pitch, pitch, pitch * 0.2, lamps.core);
    lamp = lit.sheet;
    // Start with a dark board so the first message rolls in from the right.
    if (!tape.length) tape = Array(columns).fill(0);
    draw();
}

function advance() {
    tape.shift();
    while (tape.length < columns) {
        if (!queue.length) queue = shuffled(messages);
        tape.push(...toColumns(queue.pop() + gap));
    }
}

function draw() {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(board, 0, 0);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    for (let x = 0; x < columns; x++) {
        for (let y = 0; y < 7; y++) if (tape[x] >> y & 1) context.drawImage(lamp, (x - 0.5) * pitch, (y + topRow - 0.5) * pitch, 2 * pitch, 2 * pitch);
    }
}

// The text moves one whole lamp at a time, like a real board.
function tick(now) {
    steps += Math.min(0.25, (now - last) / 1000) * speed;
    last = now;
    if (steps >= 1) {
        for (; steps >= 1; steps--) advance();
        draw();
    }
    frame = visible ? requestAnimationFrame(tick) : null;
}

if (matchMedia('(prefers-reduced-motion: reduce)').matches) holder.hidden = true;
else {
    holder.append(canvas);
    new ResizeObserver(fit).observe(holder);
    new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible && !frame) {
            last = performance.now();
            frame = requestAnimationFrame(tick);
        }
    }).observe(holder);
}
