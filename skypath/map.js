// Rectangular RA and Dec chart with RA increasing to the left. The sky stays fixed for the night and the
// telescope limits, horizon and meridian move with time. RA is centered on the sidereal time at the middle of the night.
import { accessible, airmass, equatorial, horizontal, keck, localSidereal } from './sky.js?v=1';
import { milkyWayWidth } from './catalog.js?v=8';

export const colors = ['#ffb477', '#83dfda', '#d1baff', '#ff99ca', '#a9dc8e', '#f5d76e', '#86b4ff', '#ff8a7a'];
const radians = Math.PI / 180;
const decMax = 90, decMin = -60;
const cell = 0.2;
const maskColumns = 360 / cell, maskRows = (decMax - decMin) / cell;
const masks = new Map();
let baseCanvas, baseKey;

// Bright stars, J2000 RA and Dec in degrees.
const landmarks = [
    ['Sirius', 101.287, -16.716], ['Arcturus', 213.915, 19.182], ['Vega', 279.235, 38.784], ['Capella', 79.172, 45.998],
    ['Rigel', 78.634, -8.202], ['Procyon', 114.825, 5.225], ['Betelgeuse', 88.793, 7.407], ['Altair', 297.696, 8.868],
    ['Aldebaran', 68.98, 16.509], ['Antares', 247.352, -26.432], ['Spica', 201.298, -11.161], ['Pollux', 116.329, 28.026],
    ['Fomalhaut', 344.413, -29.622], ['Deneb', 310.358, 45.28], ['Regulus', 152.093, 11.967], ['Polaris', 37.955, 89.264],
    ['Canopus', 95.988, -52.696]
];

function wrap(degrees) {
    return ((degrees + 540) % 360) - 180;
}

function eclipticPoint(longitude) {
    const l = longitude * radians;
    const e = 23.44 * radians;
    return [Math.atan2(Math.sin(l) * Math.cos(e), Math.cos(l)) / radians, Math.asin(Math.sin(e) * Math.sin(l)) / radians];
}

const ecliptic = Array.from({length: 361}, (_, i) => eclipticPoint(i));
const equator = Array.from({length: 361}, (_, i) => [i, 0]);

// Visibility on a 0.2 degree hour angle and Dec grid: 0 inside the telescope limits, 1 vignetted below the shutter limit,
// 2 blocked by the Nasmyth deck or the zenith limit and 3 below the horizon. It depends only on hour angle, so one grid serves every sidereal time.
export const shades = [null, [96, 38, 60, 200], [58, 66, 110, 205], [46, 44, 52, 245]];
function limitMask(telescope) {
    if (!masks.has(telescope)) {
        // One extra column on each side repeats the far edge, so smoothing blends across the seam where copies meet.
        const width = maskColumns + 2;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = maskRows;
        const image = canvas.getContext('2d').createImageData(width, maskRows);
        for (let y = 0; y < maskRows; y++) {
            const dec = decMax - (y + 0.5) * cell;
            for (let x = 0; x < width; x++) {
                const position = horizontal(-180 + (x - 0.5) * cell, dec);
                const onDeck = position.az >= telescope.deck[0] && position.az < telescope.deck[1];
                let value = 0;
                if (position.alt < 0) value = 3;
                else if (!accessible(position.alt, position.az, telescope)) value = position.alt < telescope.lowAlt && !onDeck ? 1 : 2;
                if (value) image.data.set(shades[value], 4 * (y * width + x));
            }
        }
        canvas.getContext('2d').putImageData(image, 0, 0);
        masks.set(telescope, {canvas});
    }
    return masks.get(telescope);
}

// Hour angle intervals in degrees, from -180 to 180, where a declination stays inside the limits. Crossings found on a
// quarter degree scan are refined by bisection, so the edges are exact rather than stepped. The 0.5 degree zenith blind spot
// is left out: it costs at most about four minutes and would otherwise notch every contour at the latitude of Keck.
function visibleIntervals(dec, telescope) {
    const ok = hourAngle => {
        const position = horizontal(hourAngle, dec);
        return position.alt >= telescope.highAlt || accessible(position.alt, position.az, telescope);
    };
    const crossing = (low, high) => {
        const lowOk = ok(low);
        for (let i = 0; i < 30; i++) {
            const middle = (low + high) / 2;
            if (ok(middle) === lowOk) low = middle;
            else high = middle;
        }
        return (low + high) / 2;
    };
    const intervals = [];
    const step = 0.25;
    let start = ok(-180) ? -180 : null;
    let previous = start !== null;
    for (let hourAngle = -180 + step; hourAngle <= 180 + 1e-9; hourAngle += step) {
        const now = ok(hourAngle);
        if (now !== previous) {
            const edge = crossing(hourAngle - step, hourAngle);
            if (now) start = edge;
            else intervals.push([start, edge]);
            previous = now;
        }
    }
    if (previous) intervals.push([start, 180]);
    return intervals;
}

// Hours each RA and Dec cell stays inside the telescope limits during the chosen window, with RA columns.
// During the window a fixed RA sweeps a span of hour angle at the sidereal rate, so its hours are the overlap of that span
// with the visible intervals.
export function darkHours(night, telescope) {
    const siderealDegreesPerHour = 15.0411;
    const span = (night.end - night.start) / 3600 * siderealDegreesPerHour;
    const start = localSidereal(night.start);
    const grid = new Float32Array(maskColumns * maskRows);
    for (let y = 0; y < maskRows; y++) {
        const intervals = visibleIntervals(decMax - (y + 0.5) * cell, telescope);
        const overlap = (a, b) => intervals.reduce((sum, [first, last]) => sum + Math.max(0, Math.min(b, last) - Math.max(a, first)), 0);
        for (let c = 0; c < maskColumns; c++) {
            const first = wrap(start - (c + 0.5) * cell);
            const last = first + span;
            // A span running past 180 degrees continues from -180.
            const degrees = overlap(first, Math.min(last, 180)) + (last > 180 ? overlap(-180, last - 360) : 0);
            grid[y * maskColumns + c] = degrees / siderealDegreesPerHour;
        }
    }
    return grid;
}

// Contour lines of the dark hour grid at each whole hour, as RA and Dec segments, from marching squares on the 0.2 degree grid.
const contourCache = new WeakMap();

function darkHourContours(heat) {
    if (contourCache.has(heat)) return contourCache.get(heat);
    const stride = 1;
    const columns = maskColumns / stride, rows = Math.floor(maskRows / stride);
    const value = (x, y) => heat[y * stride * maskColumns + (x % columns) * stride];
    const position = (x, y) => [(x * stride + 0.5) * cell, decMax - (y * stride + 0.5) * cell];
    let most = 0;
    for (const hours of heat) most = Math.max(most, hours);
    const levels = [];
    for (let hour = 1; hour <= Math.floor(most); hour++) {
        const level = hour;
        const segments = [];
        // Interpolates the crossing on the edge between two grid points.
        const edge = (x1, y1, x2, y2) => {
            const v1 = value(x1, y1), v2 = value(x2, y2);
            const t = (level - v1) / (v2 - v1);
            const [ra1, dec1] = position(x1, y1), [ra2, dec2] = position(x2, y2);
            return [ra1 + (ra2 - ra1) * t, dec1 + (dec2 - dec1) * t];
        };
        for (let y = 0; y < rows - 1; y++) {
            for (let x = 0; x < columns; x++) {
                const corners = [value(x, y), value(x + 1, y), value(x + 1, y + 1), value(x, y + 1)].map(v => v > level ? 1 : 0);
                const index = corners[0] * 8 + corners[1] * 4 + corners[2] * 2 + corners[3];
                if (index === 0 || index === 15) continue;
                const top = () => edge(x, y, x + 1, y);
                const right = () => edge(x + 1, y, x + 1, y + 1);
                const bottom = () => edge(x, y + 1, x + 1, y + 1);
                const left = () => edge(x, y, x, y + 1);
                const pairs = {1: [left, bottom], 2: [bottom, right], 3: [left, right], 4: [top, right], 5: [top, left, bottom, right], 6: [top, bottom], 7: [top, left],
                    8: [top, left], 9: [top, bottom], 10: [top, right, left, bottom], 11: [top, right], 12: [left, right], 13: [bottom, right], 14: [left, bottom]}[index];
                for (let i = 0; i < pairs.length; i += 2) segments.push([pairs[i](), pairs[i + 1]()]);
            }
        }
        levels.push({hour, segments});
    }
    contourCache.set(heat, levels);
    return levels;
}

// onPointer receives the RA, Dec, altitude and azimuth under the pointer, or null when it leaves the map.
export function createMap(canvas, onPointer) {
    const context = canvas.getContext('2d');
    // The view is a center in RA and Dec and a zoom, where 1 shows all RA and the full Dec range.
    const view = {ra: 0, dec: (decMax + decMin) / 2, zoom: 1};
    let dpr, left, top, width, height, center, kx, ky, xc, yc, lastState, rasterCanvas, rasterKey, frame, rasterVersion = 0;

    function project(ra, dec) {
        return [xc - wrap(ra - view.ra) * kx, yc - (dec - view.dec) * ky];
    }

    function unproject(x, y) {
        return [view.ra + (xc - x) / kx, view.dec + (yc - y) / ky];
    }

    // Keeps the view inside the Dec range of the map.
    function clampView() {
        view.zoom = Math.min(Math.max(view.zoom, 1), 16);
        const half = (decMax - decMin) / 2 / view.zoom;
        view.dec = Math.min(Math.max(view.dec, decMin + half), decMax - half);
    }

    // Draws connected RA and Dec points, breaking where the path wraps across the far side of the view.
    function polyline(target, points) {
        target.beginPath();
        let previous = null;
        for (const point of points) {
            const [x, y] = project(...point);
            if (previous !== null && Math.abs(x - previous) < 180 * kx) target.lineTo(x, y);
            else target.moveTo(x, y);
            previous = x;
        }
        target.stroke();
    }

    // Draws an image spanning 360 degrees of RA whose left edge sits at the given RA, repeated to cover the view.
    function drawWrapped(target, image, edgeRa) {
        const x = xc - wrap(edgeRa - view.ra) * kx;
        const y = yc - (decMax - view.dec) * ky;
        // Images carry one wrapped column on each side, which are left out of the drawn area.
        for (const offset of [-360 * kx, 0]) target.drawImage(image, 1, 0, image.width - 2, image.height, x + offset, y, 360 * kx, (decMax - decMin) * ky);
    }

    // Faint Milky Way on the mask grid, with RA decreasing from 360 to 0 across and one wrapped column on each side.
    function buildRaster(state) {
        const columns = maskColumns + 2, rows = maskRows;
        rasterCanvas ??= document.createElement('canvas');
        rasterCanvas.width = columns;
        rasterCanvas.height = rows;
        const image = rasterCanvas.getContext('2d').createImageData(columns, rows);
        const milkyWay = state.layers.milkyWay ? state.catalog?.milkyWay : null;
        const scale = milkyWayWidth / 360;
        for (let y = 0; y < rows; y++) {
            const dec = decMax - (y + 0.5) * cell;
            for (let x = 0; x < columns; x++) {
                const ra = ((360 - (x - 0.5) * cell) % 360 + 360) % 360;
                const glow = milkyWay ? 0.16 * milkyWay[Math.floor((90 - dec) * scale) * milkyWayWidth + Math.floor(ra * scale) % milkyWayWidth] / 255 : 0;
                if (glow > 0) image.data.set([235, 232, 255, Math.round(255 * glow)], 4 * (y * columns + x));
            }
        }
        rasterCanvas.getContext('2d').putImageData(image, 0, 0);
        rasterVersion++;
    }

    // Grid spacing that keeps lines and labels apart at the current zoom.
    function gridSteps() {
        const raStep = [30, 15, 7.5, 3.75, 2.5].find((step, i, steps) => i === steps.length - 1 || steps[i + 1] * kx < 70 * dpr);
        const decStep = [30, 15, 10, 5, 2, 1].find((step, i, steps) => i === steps.length - 1 || steps[i + 1] * ky < 40 * dpr);
        return {raStep, decStep};
    }

    function formatRa(degrees) {
        const minutes = Math.round(degrees * 4) % 1440;
        return Math.floor(minutes / 60) + 'h' + (minutes % 60 ? String(minutes % 60).padStart(2, '0') + 'm' : '');
    }

    // Everything fixed in the sky, redrawn into an offscreen canvas when the view or layers change.
    function drawBase(state) {
        baseCanvas ??= document.createElement('canvas');
        baseCanvas.width = canvas.width;
        baseCanvas.height = canvas.height;
        const base = baseCanvas.getContext('2d');
        base.save();
        base.beginPath();
        base.roundRect(left, top, width, height, 10 * dpr);
        base.clip();
        base.fillStyle = '#000';
        base.fillRect(left, top, width, height);
        if (state.layers.milkyWay) drawWrapped(base, rasterCanvas, 360);
        const {raStep, decStep} = gridSteps();
        if (state.layers.grid) {
            base.lineWidth = dpr;
            base.strokeStyle = 'rgba(255, 255, 255, 0.1)';
            base.beginPath();
            for (let ra = 0; ra < 360; ra += raStep) {
                const [x] = project(ra, 0);
                base.moveTo(x, top);
                base.lineTo(x, top + height);
            }
            for (let dec = decMin; dec <= decMax; dec += decStep) {
                const [, y] = project(0, dec);
                base.moveTo(left, y);
                base.lineTo(left + width, y);
            }
            base.stroke();
        }
        base.lineWidth = dpr;
        base.setLineDash([2 * dpr, 4 * dpr]);
        base.strokeStyle = 'rgba(245, 215, 110, 0.45)';
        if (state.layers.ecliptic) polyline(base, ecliptic);
        base.strokeStyle = 'rgba(255, 255, 255, 0.3)';
        polyline(base, equator);
        base.setLineDash([]);

        const catalog = state.catalog;
        base.font = `${Math.round(10 * dpr)}px "Stack Sans Text", system-ui, sans-serif`;
        base.textBaseline = 'middle';
        if (catalog && state.layers.boundaries) {
            base.strokeStyle = 'rgba(209, 197, 255, 0.22)';
            base.setLineDash([3 * dpr, 3 * dpr]);
            for (const ring of catalog.boundaries) polyline(base, ring);
            base.setLineDash([]);
        }
        if (catalog && state.layers.figures) {
            base.strokeStyle = 'rgba(131, 223, 218, 0.35)';
            for (const line of catalog.figures) polyline(base, line);
            base.fillStyle = 'rgba(255, 250, 240, 0.9)';
            for (const [ra, dec, mag] of catalog.stars) {
                const [x, y] = project(ra, dec);
                base.beginPath();
                base.arc(x, y, Math.max(0.35, (6.4 - mag) * 0.38) * dpr, 0, 2 * Math.PI);
                base.fill();
            }
        }
        if (catalog && state.layers.labels) {
            base.textAlign = 'center';
            base.fillStyle = 'rgba(209, 197, 255, 0.45)';
            for (const [name, ra, dec] of catalog.labels) base.fillText(name.toUpperCase(), ...project(ra, dec));
            base.textAlign = 'left';
            base.fillStyle = 'rgba(255, 250, 235, 0.55)';
            for (const [name, ra, dec] of landmarks) {
                const [x, y] = project(ra, dec);
                base.fillText(name, x + 5 * dpr, y + 7 * dpr);
            }
        }
        if (state.showHeat) drawContours(base, darkHourContours(state.heat));
        base.restore();

        base.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        base.lineWidth = dpr;
        base.beginPath();
        base.roundRect(left, top, width, height, 10 * dpr);
        base.stroke();
        base.fillStyle = '#b0accc';
        base.font = `${Math.round(11 * dpr)}px "Stack Sans Text", system-ui, sans-serif`;
        base.textAlign = 'center';
        base.textBaseline = 'top';
        for (let ra = 0; ra < 360; ra += raStep) {
            const [x] = project(ra, 0);
            if (x > left + 10 * dpr && x < left + width - 10 * dpr) base.fillText(formatRa(ra), x, top + height + 5 * dpr);
        }
        base.textAlign = 'right';
        base.textBaseline = 'middle';
        for (let dec = decMin; dec <= decMax; dec += decStep) {
            const [, y] = project(0, dec);
            if (y >= top - dpr && y <= top + height + dpr) base.fillText(dec + '°', left - 5 * dpr, y);
        }
    }

    // Hourly lines of dark hours within the limits, labelled up to twice each and at least 60 degrees apart.
    function drawContours(target, levels) {
        target.strokeStyle = 'rgba(209, 197, 255, 0.7)';
        target.lineWidth = dpr;
        target.beginPath();
        for (const {segments} of levels) {
            for (const [first, second] of segments) {
                const [x1, y1] = project(...first);
                const [x2, y2] = project(...second);
                if (Math.abs(x2 - x1) > 180 * kx) continue;
                target.moveTo(x1, y1);
                target.lineTo(x2, y2);
            }
        }
        target.stroke();
        target.font = `${Math.round(10 * dpr)}px "Stack Sans Text", system-ui, sans-serif`;
        target.textAlign = 'center';
        target.textBaseline = 'middle';
        target.lineWidth = 3 * dpr;
        target.strokeStyle = '#000';
        target.fillStyle = 'rgba(209, 197, 255, 0.95)';
        for (const {hour, segments} of levels) {
            const placed = [];
            for (let i = 0; i < segments.length && placed.length < 2; i += 7) {
                const [ra, dec] = segments[i][0];
                // Lines crowd together near the pole, so labels stay below 80 degrees.
                if (dec > 80 || placed.some(([r, d]) => Math.hypot(wrap(ra - r) * Math.cos(dec * radians), dec - d) < 60)) continue;
                placed.push([ra, dec]);
                const [x, y] = project(ra, dec);
                target.strokeText(hour + 'h', x, y);
                target.fillText(hour + 'h', x, y);
            }
        }
    }

    // Altitude lines every 15 degrees and azimuth lines every 45 degrees at the current sidereal time.
    function drawHorizonGrid(lst) {
        context.strokeStyle = 'rgba(255, 180, 119, 0.4)';
        context.lineWidth = dpr;
        context.setLineDash([1.5 * dpr, 3 * dpr]);
        for (let alt = 15; alt < 90; alt += 15) polyline(context, Array.from({length: 181}, (_, i) => toSky({alt, az: i * 2}, lst)));
        for (let az = 0; az < 360; az += 45) polyline(context, Array.from({length: 90}, (_, i) => toSky({alt: i, az}, lst)));
        context.setLineDash([]);
        context.font = `${Math.round(10 * dpr)}px "Stack Sans Text", system-ui, sans-serif`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.lineWidth = 3 * dpr;
        context.strokeStyle = '#000';
        context.fillStyle = 'rgba(255, 180, 119, 0.9)';
        const labels = [['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315]].map(([text, az]) => [`${text} ${az}°`, toSky({alt: 6, az}, lst)]);
        // Altitude labels run up the southern meridian.
        for (let alt = 15; alt < 90; alt += 15) labels.push([alt + '°', toSky({alt, az: 180}, lst)]);
        for (const [text, point] of labels) {
            const [x, y] = project(...point);
            context.strokeText(text, x, y);
            context.fillText(text, x, y);
        }
    }

    // Below the horizon is darkest and outside the telescope limits is dimmed, at the current sidereal time.
    function drawLimits(state, lst) {
        // The mask is laid out in hour angle from -180 to 180, so sidereal time only slides it across the map.
        drawWrapped(context, limitMask(state.telescope).canvas, lst + 180);
        // Meridian and zenith.
        const [x, zenith] = project(lst, keck.latitude);
        context.strokeStyle = 'rgba(209, 197, 255, 0.5)';
        context.lineWidth = dpr;
        context.beginPath();
        context.moveTo(x, top);
        context.lineTo(x, top + height);
        context.stroke();
        context.beginPath();
        context.arc(x, zenith, 4 * dpr, 0, 2 * Math.PI);
        context.stroke();
    }

    function slewPoint(from, to, fraction) {
        return {alt: from.alt + (to.alt - from.alt) * fraction, az: from.az + wrap(to.az - from.az) * fraction};
    }

    function toSky(position, lst) {
        const {hourAngle, dec} = equatorial(position.alt, position.az);
        return [lst - hourAngle, dec];
    }

    function lstAt(state, minute) {
        return localSidereal(state.night.start + minute * 60);
    }

    function telescopeAt(state) {
        const m = state.minute;
        for (const block of state.result.blocks) {
            const track = state.tracks[block.index];
            const slewEnd = block.slewStart + block.slew;
            if (block.from && m >= block.slewStart && m < slewEnd) return toSky(slewPoint(block.from, block.to, (m - block.slewStart) / block.slew), lstAt(state, m));
            if (m >= block.slewStart && m < block.end) return [track.ra, track.dec];
        }
        return null;
    }

    function draw(state) {
        lastState = state;
        dpr = window.devicePixelRatio || 1;
        const w = Math.round(canvas.clientWidth * dpr);
        const h = Math.round(canvas.clientHeight * dpr);
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
        }
        left = 34 * dpr;
        top = 6 * dpr;
        width = w - left - 8 * dpr;
        height = h - top - 24 * dpr;
        xc = left + width / 2;
        yc = top + height / 2;
        kx = width / 360 * view.zoom;
        ky = height / (decMax - decMin) * view.zoom;
        // A new night recenters the view on the sidereal time at its middle.
        const nightCenter = localSidereal((state.full.start + state.full.end) / 2);
        if (nightCenter !== center) {
            center = nightCenter;
            Object.assign(view, {ra: center, dec: (decMax + decMin) / 2, zoom: 1});
            kx = width / 360;
            ky = height / (decMax - decMin);
        }
        const skyKey = [state.catalog ? 1 : 0, state.layers.milkyWay].join();
        if (skyKey !== rasterKey) {
            buildRaster(state);
            rasterKey = skyKey;
        }
        const key = [w, h, view.ra, view.dec, view.zoom, rasterVersion, JSON.stringify(state.layers), state.showHeat].join();
        if (key !== baseKey || state.heat !== baseCanvas.heat) {
            drawBase(state);
            baseKey = key;
            baseCanvas.heat = state.heat;
        }
        context.clearRect(0, 0, w, h);
        context.drawImage(baseCanvas, 0, 0);

        const lst = lstAt(state, state.minute);
        context.save();
        context.beginPath();
        context.roundRect(left, top, width, height, 10 * dpr);
        context.clip();
        drawLimits(state, lst);
        if (state.layers.horizon) drawHorizonGrid(lst);

        const font = Math.round(11 * dpr);
        context.font = `${font}px "Stack Sans Text", system-ui, sans-serif`;
        context.lineCap = 'round';
        context.lineJoin = 'round';
        // Slews follow the telescope, which drives azimuth and elevation together.
        context.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        context.lineWidth = 1.5 * dpr;
        context.setLineDash([4 * dpr, 4 * dpr]);
        const slews = state.result.blocks.filter(block => block.from).map(block => ({block, points: Array.from({length: 21}, (_, i) => toSky(slewPoint(block.from, block.to, i / 20), lstAt(state, block.slewStart + block.slew * i / 20)))}));
        for (const {points} of slews) polyline(context, points);
        context.setLineDash([]);

        // Separation and estimated slew time at the middle of each slew.
        context.font = `${Math.round(10 * dpr)}px "Stack Sans Text", system-ui, sans-serif`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.lineWidth = 3 * dpr;
        context.strokeStyle = 'rgba(0, 0, 0, 0.85)';
        context.fillStyle = 'rgba(255, 255, 255, 0.85)';
        for (const {block, points} of slews) {
            const [x, y] = project(...points[10]);
            const text = `${block.distance.toFixed(1)}° - ${(block.slew * 60).toFixed(0)} s`;
            context.strokeText(text, x, y - 9 * dpr);
            context.fillText(text, x, y - 9 * dpr);
        }

        context.font = `${font}px "Stack Sans Text", system-ui, sans-serif`;
        state.result.blocks.forEach((block, n) => {
            const track = state.tracks[block.index];
            const [x, y] = project(track.ra, track.dec);
            const active = state.minute >= block.start && state.minute < block.end;
            context.fillStyle = colors[block.index % colors.length];
            context.beginPath();
            context.arc(x, y, (active ? 5 : 3.5) * dpr, 0, 2 * Math.PI);
            context.fill();
            context.fillStyle = 'rgba(10, 8, 24, 0.85)';
            context.beginPath();
            context.arc(x - 12 * dpr, y, font * 0.75, 0, 2 * Math.PI);
            context.fill();
            context.textAlign = 'center';
            context.fillStyle = colors[block.index % colors.length];
            context.fillText(n + 1, x - 12 * dpr, y + dpr);
            context.textAlign = 'left';
            context.fillStyle = '#f3f0ff';
            context.fillText(track.name, x + 7 * dpr, y - 8 * dpr);
        });
        const pointing = telescopeAt(state);
        if (pointing) {
            const [x, y] = project(...pointing);
            context.strokeStyle = '#ffffff';
            context.lineWidth = 2 * dpr;
            context.beginPath();
            context.arc(x, y, 9 * dpr, 0, 2 * Math.PI);
            for (const [a, b] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
                context.moveTo(x + a * 6 * dpr, y + b * 6 * dpr);
                context.lineTo(x + a * 13 * dpr, y + b * 13 * dpr);
            }
            context.stroke();
        }
        context.restore();
    }

    function redraw() {
        if (frame || !lastState) return;
        frame = requestAnimationFrame(() => {
            frame = null;
            draw(lastState);
        });
    }

    // Drag to pan, scroll to zoom about the pointer and double click to reset.
    let drag = null;
    canvas.addEventListener('pointerdown', event => {
        drag = {x: event.clientX, y: event.clientY, ra: view.ra, dec: view.dec};
        canvas.setPointerCapture(event.pointerId);
        canvas.classList.add('dragging');
    });
    canvas.addEventListener('pointermove', event => {
        if (!drag) {
            if (!onPointer || !lastState) return;
            const bounds = canvas.getBoundingClientRect();
            const x = (event.clientX - bounds.left) * dpr;
            const y = (event.clientY - bounds.top) * dpr;
            const [ra, dec] = unproject(x, y);
            if (x < left || x > left + width || y < top || y > top + height) return onPointer(null);
            const position = horizontal(lstAt(lastState, lastState.minute) - ra, dec);
            onPointer({ra: (ra % 360 + 360) % 360, dec, alt: position.alt, az: position.az, airmass: position.alt > 0 ? airmass(position.alt) : null});
            return;
        }
        view.ra = drag.ra + (event.clientX - drag.x) * dpr / kx;
        view.dec = drag.dec + (event.clientY - drag.y) * dpr / ky;
        clampView();
        redraw();
    });
    canvas.addEventListener('pointerleave', () => onPointer?.(null));
    for (const type of ['pointerup', 'pointercancel']) {
        canvas.addEventListener(type, () => {
            drag = null;
            canvas.classList.remove('dragging');
        });
    }
    canvas.addEventListener('wheel', event => {
        event.preventDefault();
        const bounds = canvas.getBoundingClientRect();
        const x = (event.clientX - bounds.left) * dpr;
        const y = (event.clientY - bounds.top) * dpr;
        const [ra, dec] = unproject(x, y);
        view.zoom *= Math.exp(-event.deltaY * 0.0015);
        clampView();
        kx = width / 360 * view.zoom;
        ky = height / (decMax - decMin) * view.zoom;
        view.ra = ra - (xc - x) / kx;
        view.dec = dec - (yc - y) / ky;
        clampView();
        redraw();
    }, {passive: false});
    canvas.addEventListener('dblclick', () => {
        Object.assign(view, {ra: center, dec: (decMax + decMin) / 2, zoom: 1});
        redraw();
    });

    return draw;
}
