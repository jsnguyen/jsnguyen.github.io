import { size, scale, planets, signals } from './model.js';
import { annularNoise } from './residuals.js';
import { instrument, track } from './instrument.js';
import { duration, loadObservation, observations, showStack } from './real.js?v=4';

const get = id => document.getElementById(id);
const context = get('image').getContext('2d');
const image = context.createImageData(size, size);
const ao = get('ao');
const markers = get('markers');
const lineColors = ['#ffb477', '#83dfda', '#d1baff', '#ff99ca'];
const time = get('time');
const flux = get('flux');
const setting = get('setting');
const play = get('play');
const target = get('target');
const mode = get('mode');
const band = get('band');
const reads = get('reads');
const star = get('star');
let real = false;
let observation;
let path;
let detector;
let stretch;
let worker;
let model;
let noise;
let noiseKey;
let curves;
let timer;

// Fixed brightness stretch, from deep purple through orange to white.
const colors = [[6, 5, 18], [29, 19, 58], [62, 37, 102], [113, 52, 123], [180, 72, 109], [234, 111, 83], [253, 171, 93], [255, 224, 151], [255, 252, 228]];
const palette = Array.from({ length: 256 }, (_, index) => {
    const position = index / 255 * (colors.length - 1);
    const low = Math.floor(position);
    const high = Math.ceil(position);
    return colors[low].map((value, channel) => value + (colors[high][channel] - value) * (position - low));
});

function render() {
    const minute = Number(time.value);
    const index = minute - 1;
    if (real) {
        if (!observation) return;
        showStack(observation, index, palette, lineColors);
        drawGraph(index, 1);
        return;
    }
    if (!model || worker) return;
    const strength = Number(ao.value);
    const brightness = 10 ** Number(flux.value);
    const clean = get('clean').checked;
    const adi = mode.value === 'adi';
    for (let i = 0; i < size * size; i++) {
        const residual = detector * noise[index].sky[i] + strength * noise[index].ao[i];
        const intensity = model[index][i] * brightness + (clean ? 0 : residual);
        const value = Math.asinh(intensity / stretch) * 2.15;
        const color = palette[Math.min(255, Math.max(0, Math.round((value + 3) * 255 / 11)))];
        image.data.set(color, i * 4);
        image.data[i * 4 + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    context.beginPath();
    context.arc(size / 2, size / 2, 150 / scale, 0, Math.PI * 2);
    context.fillStyle = '#060512';
    context.fill();
    if (markers.checked && target.value === 'planet') {
        planets.forEach((planet, i) => {
            context.beginPath();
            context.arc(size / 2 + planet.x, size / 2 + planet.y, 7, 0, Math.PI * 2);
            context.strokeStyle = lineColors[i];
            context.lineWidth = 0.8;
            context.stroke();
        });
    }

    get('elapsed').textContent = minute + ' min';
    get('fluxValue').textContent = brightness.toLocaleString('en-US', { maximumSignificantDigits: 3 }) + '×';
    flux.setAttribute('aria-valuetext', get('fluxValue').textContent);
    get('aoValue').textContent = strength.toFixed(1) + '×';
    drawGraph(index, brightness);
    get('hint').textContent = adi
        ? path[index].rotation.toFixed(1) + '° rotation · ' + path[index].rate.toFixed(2) + '°/min'
        : 'Only polarized light survives ideal PDI. An unpolarized planet disappears.';
}

function drawGraph(index, brightness) {
    const multiple = target.value === 'planet';
    const steps = observation?.steps;
    const lines = real ? observation.labels.map((_, i) => steps.map(step => step.values[i])) : curves;
    const peak = Math.max(...lines.flat()) * brightness;
    const maximum = peak > 0 && peak < 1 ? Number(peak.toPrecision(3)) : Math.max(1, Math.ceil(peak));
    const minimum = real ? Math.floor(Math.min(0, ...lines.flat())) : 0;
    const fraction = i => real ? (steps[i].seconds - steps[0].seconds) / (steps.at(-1).seconds - steps[0].seconds) : i / 59;
    const x = i => 4 + 412 * fraction(i);
    const y = value => 84 - (value * brightness - minimum) * 80 / (maximum - minimum);
    get('limit').textContent = minimum + ' to ' + maximum;
    get('baseline').setAttribute('d', 'M4 ' + y(0) + 'H416');
    get('graphTitle').textContent = real ? (observation.pdi ? 'Polarized contrast' : 'Residual / local RMS') : multiple ? 'Planet S/N' : 'Peak pixel S/N';
    get('curves').innerHTML = lines.map((curve, i) => {
        const points = curve.map((value, j) => x(j) + ',' + y(value)).join(' ');
        return `<polyline points="${points}" fill="none" stroke="${lineColors[i]}" stroke-width="2"/>
                <circle cx="${x(index)}" cy="${y(curve[index])}" r="4" fill="${lineColors[i]}"/>`;
    }).join('');
    get('legend').innerHTML = lines.map((curve, i) => {
        const planet = planets[i];
        const label = real ? observation.labels[i] : multiple ? (Math.hypot(planet.x, planet.y) * scale / 1000).toFixed(2) + '″' : 'S/N';
        const value = curve[index] * brightness;
        const display = maximum < 1 ? Number(value.toPrecision(2)) : value.toFixed(1);
        return `<span style="color:${lineColors[i]}">${label} · ${display}</span>`;
    }).join('');
}

function updateNoise() {
    const optics = instrument(band.value, Number(reads.value));
    detector = Math.sqrt(optics.variance / instrument('H', 16).variance);
    stretch = 0.32 * Math.max(1, Math.sqrt(optics.background / 25));
    get('specs').textContent = [
        optics.wavelength + ' µm · ' + optics.fwhm.toFixed(1) + ' mas FWHM',
        optics.response.toFixed(3) + '× H count rate · ' + optics.exposure + ' s/coadd',
        'Sky ' + Math.round(optics.background).toLocaleString() + ' e⁻/s/pixel',
        'Read noise ' + optics.readNoise.toFixed(1) + ' e⁻ RMS/pixel/coadd'
    ].join('\n');
    if (worker || !noise) return;
    const scatter = noise.map(frame => annularNoise(frame, Number(ao.value), detector));
    curves = signals(target.value, model, scatter);
    render();
}

function ready() {
    const pending = real ? !observation : Boolean(worker);
    time.disabled = play.disabled = pending;
    get('status').textContent = pending ? (real ? 'Loading observation…' : 'Simulating…') : '';
    document.querySelector('.plot').style.visibility = real && pending ? 'hidden' : 'visible';
    if (real && pending) get('progress').textContent = '';
}

function updateModel() {
    pause();
    worker?.terminate();
    const adi = mode.value === 'adi';
    const key = [mode.value, band.value, star.value, adi ? setting.value : 0].join('/');
    path = track(Number(star.value), Number(setting.value));
    const optics = instrument(band.value, Number(reads.value));
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    ready();
    updateNoise();
    worker.onmessage = ({ data }) => {
        model = data.model;
        if (data.noise) noise = data.noise;
        noiseKey = key;
        worker.terminate();
        worker = null;
        ready();
        updateNoise();
    };
    worker.onerror = () => {
        if (!real) get('status').textContent = 'Simulation failed. Reload to retry.';
    };
    worker.postMessage({ target: target.value, mode: mode.value, setting: Number(setting.value), optics, path, refresh: key !== noiseKey });
}

function showSetting() {
    get('value').textContent = setting.value + (mode.value === 'adi' ? ' h' : '%');
}

function changeBand() {
    const thermal = band.value === 'Lp' || band.value === 'Ms';
    if (!thermal && Number(flux.value) > 1) flux.value = 0;
    flux.max = thermal ? 4 : 1;
    const limit = band.value === 'Ms' ? 2 : band.value === 'Lp' ? 4 : 64;
    for (const option of reads.options) option.disabled = Number(option.value) > limit;
    if (Number(reads.value) > limit) reads.value = limit;
    updateModel();
}

function configure() {
    const adi = mode.value === 'adi';
    get('markerControl').hidden = target.value !== 'planet';
    get('geometry').hidden = !adi;
    band.querySelector('[value="Ms"]').disabled = !adi;
    if (!adi && band.value === 'Ms') band.value = 'H';
    get('product').textContent = adi ? 'ADI · Total intensity' : 'PDI · Qφ';
    get('parameter').textContent = adi ? 'Starting hour angle' : target.value === 'planet' ? 'Polarized fraction' : 'Peak polarized fraction';
    const previous = setting.value;
    const keepStart = adi && setting.min === '-3';
    setting.min = adi ? -3 : 0;
    setting.max = adi ? 2 : 100;
    setting.step = adi ? 0.25 : 1;
    setting.value = adi ? (keepStart ? previous : -0.5) : target.value === 'planet' ? 1 : 30;
    showSetting();
    changeBand();
}

const dataset = get('dataset');
const positions = { simulation: 1 };
let series = 'simulation';
async function switchTab(observed) {
    pause();
    if (!real || observation) positions[series] = time.value;
    series = observed ? dataset.value : 'simulation';
    const selected = series;
    for (const element of document.querySelectorAll('[data-series]')) element.hidden = element.dataset.series !== series;
    real = observed;
    get('real').setAttribute('aria-pressed', real);
    get('simulation').setAttribute('aria-pressed', !real);
    for (const id of ['image', 'controls', 'simNotes']) get(id).hidden = real;
    for (const id of ['observed', 'observations', 'realNotes']) get(id).hidden = !real;
    const pdi = Boolean(observations[series]?.pdi);
    for (const element of document.querySelectorAll('[data-pdi], #pdiView')) element.hidden = !pdi;
    for (const element of document.querySelectorAll('[data-adi]')) element.hidden = pdi;
    get('instrument').textContent = pdi ? 'VLT / SPHERE IRDIS' : 'Keck II / NIRC2';
    get('product').textContent = real ? observations[series].title : mode.value === 'adi' ? 'ADI · Total intensity' : 'PDI · Qφ';
    get('scale').textContent = real ? '0.5″' : '0.2″';
    get('scale').style.width = '10.48%';
    if (real) {
        observation = null;
        ready();
        get('hint').textContent = '';
        get('elapsed').textContent = '';
        try {
            const data = await loadObservation(selected);
            if (series !== selected) return;
            observation = data;
            get('scale').style.width = 50000 / (data.scale * data.side) + '%';
        } catch {
            if (series === selected) get('status').textContent = 'Could not load observations. Select Real data to retry.';
            return;
        }
    }
    get('first').textContent = real ? duration(observation.steps[0].seconds) : '1 min';
    get('last').textContent = real ? duration(observation.steps.at(-1).seconds) : '60 min';
    time.max = real ? observation.steps.length : 60;
    time.value = positions[series] ?? 1;
    time.setAttribute('aria-label', real ? 'Observation step' : 'Integration time in minutes');
    pause();
    ready();
    render();
}

function pause() {
    clearInterval(timer);
    timer = null;
    play.textContent = time.value === time.max ? 'Replay' : 'Play';
}

function start() {
    if (time.value === time.max) time.value = 1;
    render();
    play.textContent = 'Pause';
    const delay = real ? Math.max(200, 9000 / observation.steps.length) : 200;
    timer = setInterval(() => {
        time.stepUp();
        render();
        if (time.value === time.max) pause();
    }, delay / get('speed').value);
}

play.onclick = () => timer ? pause() : start();
get('speed').onchange = () => {
    if (timer) {
        pause();
        start();
    }
};
time.oninput = () => {
    pause();
    render();
};
get('simulation').onclick = () => switchTab(false);
get('real').onclick = () => switchTab(true);
dataset.onchange = () => {
    get('stokes').value = 'Qφ';
    switchTab(true);
};
get('stokes').onchange = render;
get('predicted').onchange = render;
band.onchange = changeBand;
reads.onchange = updateNoise;
star.onchange = updateModel;
mode.onchange = configure;
target.onchange = configure;
setting.oninput = showSetting;
setting.onchange = updateModel;
flux.oninput = render;
ao.oninput = updateNoise;
markers.onchange = render;
get('clean').onchange = render;
configure();
