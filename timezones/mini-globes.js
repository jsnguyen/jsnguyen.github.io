// Static shaded globes on the city tiles, lit by the current sun. Remove this file, mini-globes.css, land.json and their references to drop them.
import {findCity} from './cities.js';

const deg = Math.PI / 180;
// Land is rasterized at 8 pixels per degree so small islands show; lights stay at 2.
const mask = {width: 2880, height: 1440, data: null, lights: null};
const lights_size = {width: 720, height: 360};
// The globe fills this share of the canvas, leaving room for the axis.
const radius = 0.8;
const places = new Map();
let loading;

async function loadLand() {
    const response = await fetch(new URL('./land.json?v=2', import.meta.url));
    const rings = await response.json();
    const canvas = new OffscreenCanvas(mask.width, mask.height);
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    for (const ring of rings) {
        context.beginPath();
        for (const [lon, lat] of ring) context.lineTo((lon + 180) * 8, (90 - lat) * 8);
        context.fill();
    }
    mask.data = context.getImageData(0, 0, mask.width, mask.height).data;
}

// City positions stand in for nighttime lights.
async function loadLights() {
    const response = await fetch(new URL('./cities.json?v=2', import.meta.url));
    const {cities} = await response.json();
    const lights = new Float32Array(lights_size.width * lights_size.height);
    for (const [, , latitude, longitude] of cities) {
        lights[gridIndex(lights_size, 2, unit(latitude, longitude))] += 0.35;
    }
    mask.lights = lights.map(value => Math.min(1, value));
}

function placeOf(tile) {
    const id = tile.key + '|' + tile.zone;
    if (!places.has(id)) {
        places.set(id, null);
        findCity(tile.city ?? {name: tile.title, zone: tile.zone}).then(city => places.set(id, city), () => {});
    }
    return places.get(id);
}

function unit(latitude, longitude) {
    const [cp, sp, cl, sl] = [Math.cos(latitude * deg), Math.sin(latitude * deg), Math.cos(longitude * deg), Math.sin(longitude * deg)];
    return [cp * cl, cp * sl, sp];
}

function subsolar(date) {
    const sky = Astronomy.EquatorFromVector(Astronomy.GeoVector('Sun', date, true));
    return unit(sky.dec, (sky.ra - Astronomy.SiderealTime(date)) * 15);
}

function gridIndex(grid, per_degree, [x, y, z]) {
    const column = Math.min(grid.width - 1, Math.floor((Math.atan2(y, x) / deg + 180) * per_degree));
    const row = Math.min(grid.height - 1, Math.floor((90 - Math.asin(Math.min(1, Math.max(-1, z))) / deg) * per_degree));
    return row * grid.width + column;
}

function draw(canvas, place, sun, view = place) {
    const size = canvas.width;
    const scale = radius * (view.zoom ?? 1);
    const context = canvas.getContext('2d');
    const image = context.createImageData(size, size);
    const center = unit(view.latitude, view.longitude);
    const lon = view.longitude * deg, lat = view.latitude * deg;
    const east = [-Math.sin(lon), Math.cos(lon), 0];
    const north = [-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat)];
    for (let row = 0; row < size; row++) {
        for (let column = 0; column < size; column++) {
            const u = ((column + 0.5) / size * 2 - 1) / scale, v = (1 - (row + 0.5) / size * 2) / scale;
            const r = Math.hypot(u, v);
            if (r >= 1) continue;
            const w = Math.sqrt(1 - r * r);
            const p = [0, 1, 2].map(i => u * east[i] + v * north[i] + w * center[i]);
            const day = smoothstep(-0.1, 0.1, p[0] * sun[0] + p[1] * sun[1] + p[2] * sun[2]);
            const shade = (0.55 + 0.45 * w) * (0.12 + 0.88 * day);
            const land = mask.data[gridIndex(mask, 8, p) * 4] > 127;
            const color = land ? [118, 160, 104] : [52, 98, 160];
            const glow = land && mask.lights ? mask.lights[gridIndex(lights_size, 2, p)] * (1 - day) * (0.4 + 0.6 * w) : 0;
            const index = (row * size + column) * 4;
            for (let i = 0; i < 3; i++) image.data[index + i] = color[i] * shade + [255, 205, 120][i] * glow;
            image.data[index + 3] = 255 * Math.min(1, (1 - r) * scale * size / 2);
        }
    }
    context.putImageData(image, 0, 0);
    drawAxis(context, size, view.latitude, scale);
    context.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    context.lineWidth = size / 120;
    context.beginPath();
    context.arc(size / 2, size / 2, scale * size / 2, 0, 2 * Math.PI);
    context.stroke();
    const spot = unit(place.latitude, place.longitude);
    const dot = [east, north, center].map(axis => axis[0] * spot[0] + axis[1] * spot[1] + axis[2] * spot[2]);
    if (dot[2] < 0) return;
    const globe = scale * size / 2;
    context.fillStyle = '#ff6b6b';
    context.strokeStyle = '#fff';
    context.lineWidth = size / (size > 400 ? 300 : 70);
    context.beginPath();
    context.arc(size / 2 + dot[0] * globe, size / 2 - dot[1] * globe, size / (size > 400 ? 90 : 22), 0, 2 * Math.PI);
    context.fill();
    context.stroke();
}

// The pole sits straight above the center at height cos(latitude), on the near side when its hemisphere faces the viewer.
function drawAxis(context, size, latitude, scale) {
    const half = size / 2, globe = scale * half;
    if (globe > half) return;
    const pole = Math.cos(latitude * deg) * globe;
    context.strokeStyle = 'rgba(230, 235, 245, 0.85)';
    context.lineWidth = size / 80;
    context.lineCap = 'round';
    for (const side of [1, -1]) {
        const start = side * latitude >= 0 ? pole : globe;
        context.beginPath();
        context.moveTo(half, half - side * start);
        context.lineTo(half, half - side * (half - size / 40));
        context.stroke();
    }
}

function smoothstep(low, high, value) {
    const t = Math.min(1, Math.max(0, (value - low) / (high - low)));
    return t * t * (3 - 2 * t);
}

export function showGlobes(tiles, now) {
    if (!mask.data) {
        loading ??= loadLand().then(() => loadLights()).then(() => tiles.forEach(tile => tile.element.querySelector('.mini-globe canvas')?.removeAttribute('data-minute')), () => {});
        return;
    }
    const minute = Math.floor(now / 60000);
    const sun = subsolar(now);
    for (const tile of tiles) {
        if (tile.zone === 'UTC' || tile.zone === 'LST') continue;
        const place = placeOf(tile);
        if (!place) continue;
        let canvas = tile.element.querySelector('.mini-globe canvas');
        if (!canvas) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'mini-globe';
            button.setAttribute('aria-label', 'Show ' + tile.title + ' on a larger globe');
            canvas = document.createElement('canvas');
            canvas.width = canvas.height = 240;
            button.append(canvas);
            button.addEventListener('click', () => openGlobe(button, tile.title, placeOf(tile)));
            tile.element.querySelector('header').prepend(button);
        }
        if (canvas.dataset.minute === String(minute)) continue;
        canvas.dataset.minute = minute;
        draw(canvas, place, sun);
    }
}

function coordinate(value, positive, negative) {
    return Math.abs(value).toFixed(2) + '° ' + (value < 0 ? negative : positive);
}

const easing = {duration: 450, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)'};

// Grows the clicked globe into a large detailed view, and shrinks it back on close.
function openGlobe(source, title, place) {
    if (!place || !mask.data) return;
    const overlay = document.createElement('div');
    overlay.className = 'globe-zoom';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', title + ' globe');
    const figure = document.createElement('figure');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 900;
    draw(canvas, place, subsolar(new Date()));
    const caption = document.createElement('figcaption');
    const name = document.createElement('strong');
    name.textContent = title;
    const details = document.createElement('span');
    details.textContent = [place.region, coordinate(place.latitude, 'N', 'S') + ', ' + coordinate(place.longitude, 'E', 'W')].filter(Boolean).join(' · ');
    caption.append(name, details);
    figure.append(canvas, caption);
    overlay.append(figure);
    document.body.append(overlay);

    const from = source.getBoundingClientRect();
    const to = canvas.getBoundingClientRect();
    const shrunk = `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${from.width / to.width})`;
    canvas.animate([{transform: shrunk}, {transform: 'none'}], easing);
    caption.animate([{opacity: 0, translate: '0 12px'}, {opacity: 0, offset: 0.4}, {opacity: 1, translate: '0 0'}], easing);
    overlay.animate([{opacity: 0}, {opacity: 1}], easing);

    let closing = false;
    function close() {
        if (closing) return;
        closing = true;
        document.removeEventListener('keydown', onKey);
        const options = {...easing, duration: 350, fill: 'forwards'};
        caption.animate([{opacity: 1}, {opacity: 0}], {...options, duration: 150});
        overlay.animate([{opacity: 1}, {opacity: 0}], options);
        canvas.animate([{transform: 'none'}, {transform: shrunk}], options).finished.then(() => {
            overlay.remove();
            source.focus();
        });
    }
    function onKey(event) {
        if (event.key === 'Escape') close();
    }
    overlay.addEventListener('click', close);
    canvas.addEventListener('click', event => event.stopPropagation());
    spin(canvas, place);
    document.addEventListener('keydown', onKey);
}

// Dragging the large globe turns it and the wheel or a pinch zooms, drawing at half resolution while moving.
function spin(canvas, place) {
    const view = {latitude: place.latitude, longitude: place.longitude, zoom: 1};
    const pointers = new Map();
    let pinch;
    const sun = subsolar(new Date());
    let frame, settle;
    function render(size) {
        canvas.width = canvas.height = size;
        draw(canvas, place, sun, view);
    }
    function preview() {
        frame ??= requestAnimationFrame(() => {
            frame = null;
            render(450);
        });
        clearTimeout(settle);
        settle = setTimeout(() => pointers.size || render(900), 200);
    }
    function zoomBy(factor) {
        view.zoom = Math.max(1, Math.min(12, view.zoom * factor));
        preview();
    }
    function spread() {
        const [a, b] = [...pointers.values()];
        return Math.hypot(a[0] - b[0], a[1] - b[1]);
    }
    canvas.addEventListener('pointerdown', event => {
        pointers.set(event.pointerId, [event.clientX, event.clientY]);
        canvas.setPointerCapture(event.pointerId);
        pinch = pointers.size === 2 ? spread() : null;
    });
    canvas.addEventListener('pointermove', event => {
        const last = pointers.get(event.pointerId);
        if (!last) return;
        pointers.set(event.pointerId, [event.clientX, event.clientY]);
        if (pinch) {
            const now = spread();
            zoomBy(now / pinch);
            pinch = now;
            return;
        }
        const rate = 180 / (radius * view.zoom * canvas.getBoundingClientRect().width);
        view.longitude -= (event.clientX - last[0]) * rate;
        view.latitude = Math.max(-90, Math.min(90, view.latitude + (event.clientY - last[1]) * rate));
        preview();
    });
    for (const type of ['pointerup', 'pointercancel']) {
        canvas.addEventListener(type, event => {
            pointers.delete(event.pointerId);
            pinch = null;
            preview();
        });
    }
    canvas.addEventListener('wheel', event => {
        event.preventDefault();
        zoomBy(Math.exp(-event.deltaY / 300));
    }, {passive: false});
}
