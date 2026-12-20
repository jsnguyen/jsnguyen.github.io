// Orders targets through the night. Each block follows the last after a slew and acquisition.
// The cost in minutes adds slew, waiting and lost time, and optionally the field rotation each block gives up and its excess airmass.
import { accessible, airmass, horizontal, localSidereal, parallacticAngle, precess } from './sky.js?v=1';

const lostPenalty = 10;

function wrap(degrees) {
    return ((degrees + 540) % 360) - 180;
}

// Positions at each minute of the night, with running sums of rotation for fast block lookups.
export function trackTarget(target, night, telescope) {
    const minutes = Math.ceil((night.end - night.start) / 60) + 1;
    const {ra, dec} = precess(target.ra, target.dec, (night.start + night.end) / 2);
    const alt = new Float64Array(minutes);
    const az = new Float64Array(minutes);
    const angle = new Float64Array(minutes);
    const ok = new Uint8Array(minutes);
    for (let k = 0; k < minutes; k++) {
        const hourAngle = localSidereal(night.start + k * 60) - ra;
        const position = horizontal(hourAngle, dec);
        alt[k] = position.alt;
        az[k] = position.az;
        angle[k] = parallacticAngle(hourAngle, dec);
        ok[k] = accessible(position.alt, position.az, telescope) ? 1 : 0;
    }
    // rotation[k] sums the rotation of every observable minute before minute k.
    const rotation = new Float64Array(minutes + 1);
    const okCount = new Int32Array(minutes + 1);
    for (let k = 0; k < minutes; k++) {
        const step = ok[k] && ok[k + 1] ? Math.abs(wrap(angle[k + 1] - angle[k])) : 0;
        rotation[k + 1] = rotation[k] + step;
        okCount[k + 1] = okCount[k] + ok[k];
    }
    const track = {...target, ra, dec, minutes, alt, az, angle, ok, rotation, okCount};
    track.bestRotation = bestRotation(track, target.duration);
    // Lowest airmass within the limits tonight.
    track.bestAirmass = Infinity;
    for (let k = 0; k < minutes; k++) if (ok[k]) track.bestAirmass = Math.min(track.bestAirmass, airmass(alt[k]));
    return track;
}

// Most rotation a fully observable block of this length could collect tonight.
function bestRotation(track, duration) {
    let best = 0;
    for (let s = 0; s + duration <= track.minutes; s++) {
        if (track.okCount[s + duration] - track.okCount[s] === duration) best = Math.max(best, track.rotation[s + duration] - track.rotation[s]);
    }
    return best;
}

function positionAt(track, minute) {
    const k = Math.min(Math.max(Math.round(minute), 0), track.minutes - 1);
    return {alt: track.alt[k], az: track.az[k]};
}

// Keck Telescope and Facility Instrument Guide (2002): azimuth accelerates at 0.05 deg/s^2 and elevation at 0.03 deg/s^2.
// https://www2.keck.hawaii.edu/observing/kecktelgde/ktelinstupdate.pdf
const azAcceleration = 0.05;
const altAcceleration = 0.03;

// Seconds to move a distance in degrees, accelerating to the top rate and back, or peaking early on a short move.
function axisSeconds(distance, rate, acceleration) {
    if (distance >= rate * rate / acceleration) return distance / rate + rate / acceleration;
    return 2 * Math.sqrt(distance / acceleration);
}

// The axes move together, so the slew takes as long as the slower one.
export function slewMinutes(from, to, options) {
    const azDistance = Math.abs(wrap(to.az - from.az));
    const altDistance = Math.abs(to.alt - from.alt);
    return Math.max(axisSeconds(azDistance, options.azRate, azAcceleration), axisSeconds(altDistance, options.altRate, altAcceleration)) / 60;
}

// Great circle angle in degrees between two RA and Dec positions.
export function separation(first, second) {
    const radians = Math.PI / 180;
    const cosine = Math.sin(first.dec * radians) * Math.sin(second.dec * radians) + Math.cos(first.dec * radians) * Math.cos(second.dec * radians) * Math.cos((first.ra - second.ra) * radians);
    return Math.acos(Math.min(1, Math.max(-1, cosine))) / radians;
}

export function simulate(order, tracks, options) {
    let t = 0;
    let previous = null;
    const blocks = [];
    let slewTotal = 0, idleTotal = 0, lostTotal = 0, rotationCost = 0, airmassCost = 0;
    for (const index of order) {
        const track = tracks[index];
        const slewStart = t;
        const from = previous;
        const distance = blocks.length ? separation(tracks[blocks[blocks.length - 1].index], track) : 0;
        const slew = from ? slewMinutes(from, positionAt(track, t), options) : 0;
        t += slew + options.overhead;
        // Wait for a target that has not yet risen above the limits.
        let wait = 0;
        const next = Math.ceil(t);
        if (next < track.minutes && !track.ok[next]) {
            let k = next;
            while (k < track.minutes && !track.ok[k]) k++;
            if (k < track.minutes) {
                wait = k - t;
                t = k;
            }
        }
        const first = Math.round(t);
        let lost = 0;
        let rotation = 0;
        let minAirmass = Infinity, maxAirmass = 0, sumAirmass = 0;
        for (let k = first; k < first + track.duration; k++) {
            if (k >= track.minutes || !track.ok[k]) {
                lost++;
                continue;
            }
            rotation += track.rotation[k + 1] - track.rotation[k];
            const x = airmass(track.alt[k]);
            minAirmass = Math.min(minAirmass, x);
            maxAirmass = Math.max(maxAirmass, x);
            sumAirmass += x;
            airmassCost += x - track.bestAirmass;
        }
        const fraction = track.bestRotation > 1 ? Math.min(1, rotation / track.bestRotation) : 1;
        rotationCost += (1 - fraction) * track.duration;
        blocks.push({index, distance, slewStart, from, to: positionAt(track, slewStart + slew), slew, wait, start: t, end: t + track.duration, lost, rotation, fraction, minAirmass, maxAirmass, meanAirmass: sumAirmass / (track.duration - lost)});
        slewTotal += slew;
        idleTotal += wait;
        lostTotal += lost;
        t += track.duration;
        previous = positionAt(track, t);
    }
    const cost = slewTotal + idleTotal + lostPenalty * lostTotal + options.rotationWeight * rotationCost + options.airmassWeight * airmassCost;
    return {order, blocks, cost, slewTotal, idleTotal, lostTotal, end: t};
}

function* permutations(items) {
    if (items.length <= 1) {
        yield items;
        return;
    }
    for (let i = 0; i < items.length; i++) {
        const rest = [...items.slice(0, i), ...items.slice(i + 1)];
        for (const tail of permutations(rest)) yield [items[i], ...tail];
    }
}

// Exhaustive search for up to eight targets, otherwise simulated annealing from the transit order.
export function optimize(tracks, options) {
    const indices = tracks.map((_, i) => i);
    let best = null;
    if (tracks.length <= 8) {
        for (const order of permutations(indices)) {
            const result = simulate(order, tracks, options);
            if (!best || result.cost < best.cost) best = result;
        }
        return best;
    }
    const transit = track => track.alt.indexOf(Math.max(...track.alt));
    const start = [...indices].sort((a, b) => transit(tracks[a]) - transit(tracks[b]));
    best = simulate(start, tracks, options);
    for (let restart = 0; restart < 3; restart++) {
        let current = simulate(restart === 0 ? start : [...start].sort(() => Math.random() - 0.5), tracks, options);
        const steps = 20000;
        for (let step = 0; step < steps; step++) {
            const temperature = 30 * Math.pow(0.1 / 30, step / steps);
            const order = [...current.order];
            const i = Math.floor(Math.random() * order.length);
            const j = Math.floor(Math.random() * order.length);
            const move = Math.random();
            if (move < 0.4) [order[i], order[j]] = [order[j], order[i]];
            else if (move < 0.7) order.splice(j, 0, order.splice(i, 1)[0]);
            else {
                const [a, b] = [Math.min(i, j), Math.max(i, j)];
                order.splice(a, b - a + 1, ...order.slice(a, b + 1).reverse());
            }
            const candidate = simulate(order, tracks, options);
            if (candidate.cost < current.cost || Math.random() < Math.exp((current.cost - candidate.cost) / temperature)) current = candidate;
            if (current.cost < best.cost) best = current;
        }
    }
    return best;
}
