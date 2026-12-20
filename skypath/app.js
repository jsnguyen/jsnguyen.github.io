import { airmass, horizontal, nightFor, localSidereal, telescopes } from './sky.js?v=1';
import { optimize, simulate, trackTarget } from './schedule.js?v=3';
import { colors, createMap, darkHours } from './map.js?v=23';
import { loadCatalog } from './catalog.js?v=8';

const get = id => document.getElementById(id);
const storageKey = 'skypath.targets';
const draw = createMap(get('sky'), showPointer);

// Sexagesimal with three parts: 02h22m15s for RA and +24°28'03" for Dec.
function formatAngle(value, hours) {
    const sign = value < 0 ? '-' : hours ? '' : '+';
    const seconds = Math.round(Math.abs(value) * 3600);
    const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(part => String(part).padStart(2, '0'));
    return hours ? `${parts[0]}h${parts[1]}m${parts[2]}s` : `${sign}${parts[0]}°${parts[1]}'${parts[2]}"`;
}

// The last point under the pointer stays shown, with its altitude and azimuth following the time slider.
let pointer = null;
function showPointer(point) {
    if (point) pointer = {ra: point.ra, dec: point.dec};
    renderPointer();
}

// Each field has a fixed width and right aligned value, so signs and extra digits never shift the line.
function renderPointer() {
    let values = ['--h--m--s', "---°--'--\"", '--.-°', '---.-°', '--'];
    if (pointer && night) {
        const position = horizontal(localSidereal(night.start + Number(time.value) * 60) - pointer.ra, pointer.dec);
        values = [formatAngle(pointer.ra / 15, true), formatAngle(pointer.dec), position.alt.toFixed(1) + '°', position.az.toFixed(1) + '°', position.alt > 0 ? airmass(position.alt).toFixed(2) : '--'];
    }
    const fields = [['RA', 9], ['Dec', 10], ['Alt', 6], ['Az', 6], ['Airmass', 5]];
    get('cursor').replaceChildren(...fields.map(([label, width], i) => {
        const field = document.createElement('span');
        field.className = 'field';
        const name = document.createElement('span');
        name.className = 'label';
        name.textContent = label;
        const value = document.createElement('span');
        value.className = 'value';
        value.style.width = width + 'ch';
        value.textContent = values[i];
        field.append(name, value);
        return field;
    }));
}

// Times in other zones, with the browser's own zone first. Picking one shows it beside HST and LST.
const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const zones = [[browserZone], ...['UTC', 'Pacific/Honolulu', 'America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York', 'America/Santiago', 'Europe/London', 'Europe/Berlin', 'Asia/Tokyo', 'Australia/Sydney'].filter(zone => zone !== browserZone).map(zone => [zone])];
const zoneKey = 'skypath.zone';
get('zone').replaceChildren(...zones.map(([zone]) => new Option(zone, zone)));
try {
    // A saved zone not in the list leaves the browser's own zone selected.
    if (zones.some(([zone]) => zone === localStorage.getItem(zoneKey))) get('zone').value = localStorage.getItem(zoneKey);
} catch {
    // Storage can be disabled.
}
const ampmKey = 'skypath.ampm';
try {
    get('ampm').checked = localStorage.getItem(ampmKey) === '1';
} catch {
    // Storage can be disabled.
}
get('ampm').addEventListener('change', () => {
    try {
        localStorage.setItem(ampmKey, get('ampm').checked ? '1' : '0');
    } catch {
        // Storage can be disabled.
    }
    render();
});
get('zone').addEventListener('change', () => {
    try {
        localStorage.setItem(zoneKey, get('zone').value);
    } catch {
        // Storage can be disabled.
    }
});

function zoneTime(unixSeconds, zone) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short'}).formatToParts(unixSeconds * 1000).map(({type, value}) => [type, value]));
    return `${twelveHour(parts.hour + ':' + parts.minute)} ${parts.timeZoneName}`;
}

function renderZones(unixSeconds) {
    [...get('zone').options].forEach((option, i) => {
        const [zone] = zones[i];
        option.text = zoneTime(unixSeconds, zone);
    });
}
const time = get('time');
const examples = `# Name           RA (J2000)    Dec (J2000)   min=minutes
kappa And        23 40 24.51  +44 20 02.2  2000
HR 8799          23 07 28.72  +21 08 03.3  2000 min=90
AB Aur           04 55 45.85  +30 33 04.3  2000
51 Eri           04 37 36.13  -02 28 24.8  2000
HD 33632         05 13 17.45  +37 20 14.3  2000
GJ 504           13 16 46.52  +09 25 26.9  2000`;

// Keck starlist lines: a name, RA (hh mm ss.ss), Dec (dd mm ss.s), then an equinox and keywords. https://www2.keck.hawaii.edu/observing/starlist.html
const sexagesimal = String.raw`\d{1,2}[\s:]+\d{1,2}[\s:]+\d{1,2}(?:\.\d*)?`;
const linePattern = new RegExp(String.raw`^(.+?)\s+(${sexagesimal})\s+([+\-−]?${sexagesimal})(.*)$`);
let night, full, tracks, heat, heatKey, result, listed, catalog, ordered = true, timer, playing = false;

function parseTargets(text, duration) {
    const targets = [];
    for (const line of text.split(/\r?\n/)) {
        const match = linePattern.exec(line.replace(/#.*/, '').trim());
        if (!match) continue;
        const [h, m, s] = match[2].split(/[\s:]+/).map(Number);
        const sign = /^[\-−]/.test(match[3]) ? -1 : 1;
        const [d, dm, ds] = match[3].replace(/^[+\-−]/, '').split(/[\s:]+/).map(Number);
        const minutes = /\bmin=(\d+)/.exec(match[4]);
        targets.push({name: match[1].trim(), ra: 15 * (h + m / 60 + s / 3600), dec: sign * (d + dm / 60 + ds / 3600), duration: minutes ? Number(minutes[1]) : duration});
    }
    return targets;
}

// Times of day in HST and other zones follow the AM/PM toggle. Sidereal time stays on a 24 hour clock.
function twelveHour(time) {
    if (!get('ampm').checked) return time;
    const hour = Number(time.slice(0, 2));
    return String(hour % 12 || 12).padStart(2, '0') + time.slice(2) + (hour < 12 ? ' AM' : ' PM');
}

function clock(unixSeconds) {
    return twelveHour(new Date((unixSeconds - 36000) * 1000).toISOString().slice(11, 16));
}

function hoursMinutes(degrees) {
    const minutes = Math.round(degrees * 4) % 1440;
    return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
}

function options() {
    const adi = get('adi').checked;
    get('weight').disabled = !adi;
    const airmass = get('airmass').checked;
    get('airmassWeight').disabled = !airmass;
    return {overhead: Number(get('overhead').value) || 0, azRate: Number(get('azRate').value) || 1, altRate: Number(get('altRate').value) || 1, rotationWeight: adi ? Number(get('weight').value) : 0, airmassWeight: airmass ? Number(get('airmassWeight').value) : 0};
}

function update() {
    try {
        localStorage.setItem(storageKey, get('targets').value);
    } catch {
        // Storage can be disabled.
    }
    const telescope = telescopes[get('telescope').value];
    full = nightFor(get('date').value);
    if (full.start === null || full.end === null) return;
    // Halves split the dark time at its midpoint.
    const middle = Math.round((full.start + full.end) / 120) * 60;
    night = {full: full, first: {start: full.start, end: middle}, second: {start: middle, end: full.end}}[get('part').value];
    const targets = parseTargets(get('targets').value, Number(get('duration').value) || 60);
    tracks = targets.map(target => trackTarget(target, night, telescope));
    const key = get('date').value + get('telescope').value + get('part').value;
    if (get('heat').checked && heatKey !== key) {
        heat = darkHours(night, telescope);
        heatKey = key;
    }
    const settings = options();
    listed = simulate(tracks.map((_, i) => i), tracks, settings);
    result = tracks.length ? optimize(tracks, settings) : listed;
    time.max = tracks[0]?.minutes - 1 || Math.ceil((night.end - night.start) / 60);
    time.value = Math.min(Number(time.value), Number(time.max));
    get('count').textContent = targets.length + ' target' + (targets.length === 1 ? '' : 's');
    render();
}

// Totals for the plan, one per line.
function summary(schedule) {
    const rows = [['Slewing', `${Math.round(schedule.slewTotal)} min`], ['Ends', `${clock(night.start + schedule.end * 60)} HST`]];
    return rows.flatMap(([term, value]) => {
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        dt.textContent = term;
        dd.textContent = value;
        return [dt, dd];
    });
}

// Where the telescope points at a minute of the schedule.
function pointing(minute) {
    const schedule = ordered ? result : listed;
    for (const block of schedule.blocks) {
        const track = tracks[block.index];
        if (minute < block.slewStart || minute >= block.end) continue;
        if (minute < block.slewStart + block.slew) return `Telescope slewing to ${track.name}`;
        const k = Math.min(Math.round(minute), track.minutes - 1);
        const state = minute < block.start ? 'acquiring' : 'on';
        return `Telescope ${state} ${track.name} - Alt ${track.alt[k].toFixed(1)}° Az ${track.az[k].toFixed(1)}° - Airmass ${(1 / Math.sin(Math.max(track.alt[k], 1) * Math.PI / 180)).toFixed(2)}`;
    }
    return 'Telescope idle';
}

function renderMap() {
    if (!tracks) return;
    const minute = Number(time.value);
    const now = night.start + minute * 60;
    get('clock').textContent = `${hoursMinutes(localSidereal(now))} LST  ${clock(now)} HST`;
    renderZones(now);
    renderPointer();
    get('pointing').textContent = pointing(minute);
    draw({night, full, tracks, result: ordered ? result : listed, minute, telescope: telescopes[get('telescope').value], heat, showHeat: get('heat').checked && heat, catalog, layers: {horizon: get('horizon').checked, figures: get('figures').checked, ecliptic: get('ecliptic').checked, labels: get('labels').checked, boundaries: get('boundaries').checked, grid: get('grid').checked, milkyWay: get('milkyWay').checked}});
}

function render() {
    if (!tracks) return;
    const schedule = ordered ? result : listed;
    renderMap();
    get('summary').replaceChildren(...summary(schedule));
    get('rows').replaceChildren(...schedule.blocks.map((block, n) => {
        const track = tracks[block.index];
        const row = document.createElement('tr');
        const airmass = Number.isFinite(block.minAirmass) ? `${block.minAirmass.toFixed(2)}–${block.maxAirmass.toFixed(2)}` : '—';
        const cells = [n + 1, track.name, `${clock(night.start + block.start * 60)}–${clock(night.start + block.end * 60)}`, block.from ? block.distance.toFixed(1) + '°' : '—', block.from ? block.slew.toFixed(1) : '—', `${block.rotation.toFixed(0)}°`, track.bestRotation > 1 ? Math.round(100 * block.fraction) + '%' : '—', airmass, Number.isFinite(block.meanAirmass) ? block.meanAirmass.toFixed(2) : '—'];
        cells.forEach((value, i) => {
            const cell = document.createElement('td');
            cell.textContent = value;
            if (i === 1) cell.style.color = colors[block.index % colors.length];
            row.append(cell);
        });
        row.addEventListener('click', () => {
            time.value = Math.round(block.start);
            renderMap();
        });
        return row;
    }));
}

function schedule() {
    clearTimeout(timer);
    timer = setTimeout(update, 250);
}

// The observing night for a time is the Hawaii date 12 hours earlier, so the night runs from one HST noon to the next.
function nightDate(unixSeconds) {
    return new Date((unixSeconds - 36000 - 43200) * 1000).toISOString().slice(0, 10);
}

get('date').value = nightDate(Date.now() / 1000);
// Moves to the current time, changing the night only when the date differs.
function goToNow() {
    const now = Date.now() / 1000;
    if (get('date').value !== nightDate(now)) {
        get('date').value = nightDate(now);
        update();
    }
    time.value = Math.min(Math.max((now - night.start) / 60, 0), Number(time.max));
    renderMap();
}

// Track time keeps the map at the current time, checking every ten seconds, until the slider or Play takes over.
let tracking = null;
function setTracking(value) {
    clearInterval(tracking);
    tracking = value ? setInterval(goToNow, 10000) : null;
    get('live').setAttribute('aria-pressed', value);
    if (value) goToNow();
}

get('now').addEventListener('click', goToNow);
get('live').addEventListener('click', () => {
    setPlaying(false);
    setTracking(!tracking);
});
try {
    get('targets').value = localStorage.getItem(storageKey) || examples;
} catch {
    get('targets').value = examples;
}
for (const id of ['targets', 'duration', 'overhead', 'azRate', 'altRate', 'weight', 'airmassWeight']) get(id).addEventListener('input', schedule);
for (const id of ['date', 'telescope', 'adi', 'airmass', 'heat', 'part']) get(id).addEventListener('change', update);
time.addEventListener('input', () => {
    setTracking(false);
    renderMap();
});
for (const id of ['horizon', 'figures', 'ecliptic', 'labels', 'boundaries', 'grid', 'milkyWay']) get(id).addEventListener('change', renderMap);

// Plays the chosen part of the night in about 20 seconds.
function step() {
    if (!playing) return;
    const max = Number(time.max);
    time.value = Math.min(max, Number(time.value) + max / 1200);
    renderMap();
    if (Number(time.value) >= max) setPlaying(false);
    else requestAnimationFrame(step);
}

function setPlaying(value) {
    playing = value;
    get('play').textContent = playing ? 'Pause' : 'Play';
    if (playing) requestAnimationFrame(step);
}

get('play').addEventListener('click', () => {
    setTracking(false);
    if (!playing && Number(time.value) >= Number(time.max)) time.value = 0;
    setPlaying(!playing);
});

// Starlist files can be dropped on the targets box or chosen with Import.
async function readFile(file) {
    if (!file) return;
    get('targets').value = await file.text();
    update();
}

const dropzone = get('dropzone');
dropzone.addEventListener('dragover', event => {
    event.preventDefault();
    dropzone.classList.add('dragging');
});
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragging'));
dropzone.addEventListener('drop', event => {
    event.preventDefault();
    dropzone.classList.remove('dragging');
    readFile(event.dataTransfer.files[0]);
});
get('import').addEventListener('click', () => get('file').click());
get('file').addEventListener('change', () => {
    readFile(get('file').files[0]);
    get('file').value = '';
});
get('settings').addEventListener('click', () => {
    const open = get('optimizer').hidden;
    get('optimizer').hidden = !open;
    get('settings').setAttribute('aria-expanded', open);
});
get('example').addEventListener('click', () => {
    get('targets').value = examples;
    update();
});
for (const button of [get('optimized'), get('listed')]) {
    button.addEventListener('click', () => {
        ordered = button.id === 'optimized';
        get('optimized').setAttribute('aria-pressed', ordered);
        get('listed').setAttribute('aria-pressed', !ordered);
        render();
    });
}
window.addEventListener('resize', renderMap);
update();
loadCatalog().then(loaded => {
    catalog = loaded;
    renderMap();
});
