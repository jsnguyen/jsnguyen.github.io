export const size = 192;
const pixels = size * size;
export const minutes = 60;
const center = (size - 1) / 2;
export const scale = 9.942;


function gaussian(distance, width) {
    return Math.exp(-0.5 * (distance / width) ** 2);
}

export const planets = [
    { x: -23.5, y: 18.5, flux: 2.5 },
    { x: 42.5, y: -28.5, flux: 1.65 },
    { x: 35.5, y: 65.5, flux: 1.1 }
];

function brightness(target, x, y, sigma) {
    if (target === 'planet') {
        let value = 0;
        for (const planet of planets) {
            const r = Math.hypot(x - planet.x, y - planet.y);
            value += planet.flux * (gaussian(r, sigma) + 0.025 * gaussian(r, 5 * sigma));
        }
        return value;
    }

    const major = 0.8 * x - 0.6 * y;
    const minor = 0.6 * x + 0.8 * y;
    if (target === 'debris') {
        const radius = Math.hypot(major, minor / 0.34);
        const scattering = 1 / (1.16 + 0.8 * minor / Math.max(1, radius * 0.34)) ** 1.5;
        const width = Math.hypot(4.2, sigma, 5 * minor / Math.max(1, radius * 0.34));
        return 1.35 * gaussian(radius - 66, width) * scattering * 4.5 / width;
    }

    const radius = Math.hypot(major, minor / 0.76);
    const angle = Math.atan2(minor / 0.76, major);
    const arms = gaussian(Math.sin(angle + radius / 19), Math.hypot(0.21, sigma / 19));
    const width = Math.hypot(3.7, sigma);
    const ring = 1.3 * gaussian(radius - 37, width) * 4 / width;
    const spiral = gaussian(radius - 56, 15) * (0.4 + 1.1 * arms);
    return (ring + spiral) * (1 - 0.35 * Math.sin(angle));
}

// Tabulate the sky at 3x sampling for subpixel rotations in the ADI reference.
function scene(target, optics) {
    const sigma = optics.fwhm / scale / 2.355;
    const response = optics.response * (target === 'planet' ? (1.633 / optics.wavelength) ** 2 : 1);
    const side = 831;
    const origin = (side - 1) / 2;
    const data = new Float32Array(side * side);
    for (let i = 0; i < data.length; i++) {
        data[i] = response * brightness(target, (i % side - origin) / 3, (Math.floor(i / side) - origin) / 3, sigma);
    }
    return (x, y) => {
        const u = x * 3 + origin;
        const v = y * 3 + origin;
        const i = Math.floor(u) + side * Math.floor(v);
        const dx = u - Math.floor(u);
        const dy = v - Math.floor(v);
        const top = data[i] + dx * (data[i + 1] - data[i]);
        const bottom = data[i + side] + dx * (data[i + side + 1] - data[i + side]);
        return top + dy * (bottom - top);
    };
}

// The reference after derotation is the sky averaged over all pairs of
// parallactic angles. Integrate the empirical lag distribution by quantiles.
function rotationSamples(path) {
    const lags = [];
    return path.map(({ angle }, i) => {
        for (let j = 0; j < i; j++) lags.push(Math.abs(angle - path[j].angle));
        lags.sort((a, b) => a - b);
        const count = Math.min(lags.length, 48);
        const samples = new Float64Array(2 * count);
        for (let j = 0; j < count; j++) {
            const lag = lags[Math.floor((j + 0.5) * lags.length / count)];
            samples[2 * j] = Math.cos(lag);
            samples[2 * j + 1] = Math.sin(lag);
        }
        return samples;
    });
}

export function simulate(target, mode, setting, optics, path) {
    const adi = mode === 'adi';
    const frames = Array.from({ length: minutes }, () => new Float32Array(pixels));
    if (!adi && !setting) return frames;
    const sample = scene(target, optics);
    const rotations = adi ? rotationSamples(path) : [];
    for (let i = 0; i < pixels; i++) {
        const x = i % size - center;
        const y = Math.floor(i / size) - center;
        const radius = Math.hypot(x, y);
        if (radius * scale < 150) continue;
        const source = sample(x, y);
        if (!adi) {
            // Approximate Rayleigh polarization at the projected scattering angle.
            const ratio = target === 'debris' ? 0.34 : 0.76;
            const minor = (0.6 * x + 0.8 * y) / ratio;
            const cosineSquared = (1 - ratio ** 2) * minor ** 2 / ((0.8 * x - 0.6 * y) ** 2 + minor ** 2);
            const phase = target === 'planet' ? 1 : (1 - cosineSquared) / (1 + cosineSquared);
            for (const frame of frames) frame[i] = source * phase * setting / 100;
            continue;
        }
        for (let minute = 1; minute < minutes; minute++) {
            const pairs = rotations[minute];
            let sum = 0;
            for (let j = 0; j < pairs.length; j += 2) {
                const c = pairs[j];
                const s = pairs[j + 1];
                sum += sample(x * c - y * s, y * c + x * s);
                sum += sample(x * c + y * s, y * c - x * s);
            }
            frames[minute][i] = (source - sum / pairs.length) * minute / (minute + 1);
        }
    }
    return frames;
}

export function signals(target, frames, scatter) {
    if (target === 'planet') {
        return planets.map(planet => {
            const pixel = (planet.y + center) * size + planet.x + center;
            const radius = Math.round(Math.hypot(planet.x, planet.y));
            return frames.map((frame, i) => frame[pixel] / scatter[i][radius]);
        });
    }
    const radii = new Uint8Array(pixels);
    for (let i = 0; i < pixels; i++) radii[i] = Math.round(Math.hypot(i % size - center, Math.floor(i / size) - center));
    return [frames.map((frame, minute) => {
        let peak = 0;
        for (let i = 0; i < pixels; i++) {
            if (frame[i] > 0) peak = Math.max(peak, frame[i] / scatter[minute][radii[i]]);
        }
        return peak;
    })];
}
