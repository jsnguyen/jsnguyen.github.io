// Synthetic post-subtraction residuals. Keep the same realization for comparisons.
import { size, scale, minutes } from './model.js';

const side = 320;
const pixels = size * size;
const center = (size - 1) / 2;
const halo = new Float32Array(pixels);
const rings = new Uint8Array(pixels);
const cos2 = new Float32Array(pixels);
const sin2 = new Float32Array(pixels);

for (let i = 0; i < pixels; i++) {
    const x = i % size - center;
    const y = Math.floor(i / size) - center;
    const r = Math.hypot(x, y);
    rings[i] = Math.round(r);
    cos2[i] = (x * x - y * y) / (r * r);
    sin2[i] = 2 * x * y / (r * r);
    if (r * scale > 150) halo[i] = 2 / (1 + (r / 33) ** 3) + 0.12 * Math.exp(-0.5 * ((r - 68) / 8) ** 2);
}

// Smooth two independent Gaussian components before forming intensity. This gives
// asymmetric speckle peaks with a correlation width of roughly lambda/D.
function field(random, width) {
    const white = new Float32Array(side * side);
    const horizontal = new Float32Array(white.length);
    const smooth = new Float32Array(white.length);
    for (let i = 0; i < white.length; i += 2) {
        const amplitude = Math.sqrt(-2 * Math.log(1 - random()));
        const angle = 2 * Math.PI * random();
        white[i] = amplitude * Math.cos(angle);
        white[i + 1] = amplitude * Math.sin(angle);
    }
    const radius = Math.ceil(2.8 * width);
    const kernel = Array.from({ length: 2 * radius + 1 }, (_, k) => Math.exp(-0.5 * ((k - radius) / width) ** 2));
    const variance = kernel.reduce((sum, weight) => sum + weight * weight, 0);
    for (let i = radius; i < white.length - radius; i++) {
        for (let k = 0; k < kernel.length; k++) horizontal[i] += white[i + k - radius] * kernel[k];
    }
    for (let i = side * 4; i < white.length - side * 4; i++) {
        let value = 0;
        for (let k = 0; k < kernel.length; k++) value += horizontal[i + (k - radius) * side] * kernel[k];
        smooth[i] = value / variance;
    }
    return smooth;
}

function sample(data, x, y) {
    const u = Math.floor(x);
    const v = Math.floor(y);
    const i = u + side * v;
    const a = data[i] + (x - u) * (data[i + 1] - data[i]);
    const b = data[i + side] + (x - u) * (data[i + side + 1] - data[i + side]);
    return a + (y - v) * (b - a);
}

export function residuals(mode, path, optics) {
    let seed = 8317;
    function random() {
        seed = (1664525 * seed + 1013904223) >>> 0;
        return seed / 4294967296;
    }

    const adi = mode === 'adi';
    const width = optics.fwhm / scale / 2.355;
    const fixed = field(random, width);
    const drift = field(random, width);
    const memory = Math.exp(-1 / 12);
    const innovation = Math.sqrt(1 - memory * memory);
    const speckles = new Float32Array(pixels);
    const background = new Float32Array(pixels);
    const intensity = new Float32Array(side * side);

    return Array.from({ length: minutes }, (_, minute) => {
        const fast = field(random, width);
        const changing = field(random, width);
        for (let i = 0; i < intensity.length; i++) {
            drift[i] = memory * drift[i] + innovation * changing[i];
            const real = 0.65 * fixed[i] + 0.76 * drift[i];
            intensity[i] = (real * real + fast[i] * fast[i]) / 2 - 1;
        }

        const angle = adi ? path[minute].angle : 0;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const origin = (side - 1) / 2;
        const ao = new Float32Array(pixels);
        const sky = new Float32Array(pixels);
        for (let i = 0; i < pixels; i++) {
            const x = i % size - center;
            const y = Math.floor(i / size) - center;
            const u = x * c - y * s;
            const v = y * c + x * s;

            // Approximate chromatic radial smearing across the filter.
            let power = 0;
            for (let k = -3; k <= 3; k++) {
                const factor = 1 + k * optics.width / (7 * optics.wavelength);
                power += sample(intensity, origin + u * factor, origin + v * factor) / 7;
            }
            const h = halo[i] * optics.response;
            // Small Q and U leakage projected onto Qphi in field-tracking PDI.
            const leakage = 0.09 * cos2[i] - 0.06 * sin2[i];
            const residual = adi ? 2.4 * power + 0.24 : 0.45 * power * cos2[i] + leakage;
            const white = changing[(y + origin) * side + x + origin];
            const shot = Math.sqrt(h) * white * (adi ? 0.6 : 0.24);
            speckles[i] += h * residual + shot;
            background[i] += sample(fast, origin - y, origin + x) * (adi ? 0.44 : 0.18);
            ao[i] = speckles[i] / (minute + 1);
            sky[i] = background[i] / (minute + 1);
        }
        return { ao, sky };
    });
}

// Estimate scatter in five-pixel annuli of the source-free reduced stack.
export function annularNoise(frame, strength, detector) {
    const sum = new Float64Array(size);
    const squares = new Float64Array(size);
    const count = new Uint32Array(size);
    for (let i = 0; i < pixels; i++) {
        const r = rings[i];
        if (!halo[i]) continue;
        const value = detector * frame.sky[i] + strength * frame.ao[i];
        sum[r] += value;
        squares[r] += value * value;
        count[r]++;
    }
    return sum.map((_, radius) => {
        let total = 0;
        let power = 0;
        let n = 0;
        for (let r = Math.max(0, radius - 2); r <= Math.min(size - 1, radius + 2); r++) {
            total += sum[r];
            power += squares[r];
            n += count[r];
        }
        return n ? Math.sqrt(Math.max(0, power / n - (total / n) ** 2)) : 0;
    });
}
