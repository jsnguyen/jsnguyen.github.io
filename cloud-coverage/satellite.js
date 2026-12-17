const gibsMaps = 'https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi';
const gibsTimes = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/wmts.cgi';
const eumetsatMaps = 'https://view.eumetsat.int/geoserver/wms';

const satellites = [
    {name: 'GOES-West', longitude: -137.2, infrared: 'GOES-West_ABI_Band13_Clean_Infrared', color: 'GOES-West_ABI_GeoColor'},
    {name: 'GOES-East', longitude: -75.2, infrared: 'GOES-East_ABI_Band13_Clean_Infrared', color: 'GOES-East_ABI_GeoColor'},
    {name: 'Himawari', longitude: 140.7, infrared: 'Himawari_AHI_Band13_Clean_Infrared'},
    {name: 'Meteosat', longitude: 0, infrared: 'mtg_fd:ir105_hrfi', color: 'mtg_fd:rgb_geocolour', eumetsat: true},
    {name: 'Meteosat Indian Ocean', longitude: 45.5, infrared: 'msg_iodc:ir108', eumetsat: true}
];

const frameCount = 7;
const probeCount = 12;
const minute = 60000;
const frameSpacing = 30 * minute;
const aspect = 5 / 3;
const imageWidth = 1000;
const earthRadius = 6378137;
const worldEdge = Math.PI * earthRadius;
const radians = Math.PI / 180;
const widestView = 75;

function angleFrom(satellite, site) {
    return Math.acos(Math.cos(site.latitude * radians) * Math.cos((site.longitude - satellite.longitude) * radians)) / radians;
}

function pickSatellite(site, image) {
    return satellites.filter(satellite => satellite[image]).sort((a, b) => angleFrom(a, site) - angleFrom(b, site))[0];
}

// Keeps the map inside the Web Mercator world, so near the dateline the site sits off center.
function mapBounds(site, widthKm) {
    const width = widthKm * 1000 / Math.cos(site.latitude * radians);
    const height = width / aspect;
    const x = site.longitude * radians * earthRadius;
    const y = Math.log(Math.tan(Math.PI / 4 + site.latitude * radians / 2)) * earthRadius;
    const clamp = (value, size) => Math.max(-worldEdge + size / 2, Math.min(worldEdge - size / 2, value));
    const west = clamp(x, width) - width / 2;
    const south = clamp(y, height) - height / 2;
    return {west, south, width, height, markerX: (x - west) / width, markerY: 1 - (y - south) / height};
}

function mapUrl(base, layer, format, bounds, time) {
    const url = new URL(base);
    url.search = new URLSearchParams({SERVICE: 'WMS', REQUEST: 'GetMap', VERSION: '1.3.0', STYLES: '', LAYERS: layer, FORMAT: format, TRANSPARENT: format === 'image/png', CRS: 'EPSG:3857', WIDTH: imageWidth, HEIGHT: imageWidth / aspect, BBOX: [bounds.west, bounds.south, bounds.west + bounds.width, bounds.south + bounds.height].map(Math.round).join(',')});
    if (time) url.searchParams.set('TIME', isoTime(time));
    return url.href;
}

function isoTime(time) {
    return new Date(time).toISOString().replace('.000', '');
}

async function gibsTimesFor(layer) {
    const url = new URL(gibsTimes);
    const now = Math.floor(Date.now() / minute) * minute;
    const level = layer.includes('GeoColor') ? 7 : 6;
    url.search = new URLSearchParams({SERVICE: 'WMTS', REQUEST: 'DescribeDomains', VERSION: '1.0.0', LAYER: layer, TILEMATRIXSET: 'GoogleMapsCompatible_Level' + level});
    // GIBS rejects a percent-encoded time range.
    const response = await fetch(url.href + '&TIME=' + isoTime(now - 360 * minute) + '/' + isoTime(now));
    if (!response.ok) throw new Error('Could not load the image times.');
    const times = [];
    for (const [, start, end] of (await response.text()).matchAll(/([\d-]+T[\d:]+Z)\/([\d-]+T[\d:]+Z)\/PT10M/g)) {
        for (let time = Date.parse(start); time <= Date.parse(end); time += 10 * minute) times.push(time);
    }
    if (!times.length) throw new Error('No recent images.');
    return times;
}

// EUMETSAT serves the nearest available image and publishes within about half an hour.
function eumetsatTimes() {
    const latest = Math.floor(Date.now() / frameSpacing - 1) * frameSpacing;
    return Array.from({length: frameCount}, (_, index) => latest - (frameCount - 1 - index) * frameSpacing);
}

// GIBS lists some times before their images exist and serves those as solid black.
function isBlank(image) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0, 32, 32);
    return context.getImageData(0, 0, 32, 32).data.every((value, index) => index % 4 === 3 || value < 4);
}

function loadFrame(url, time) {
    return new Promise(resolve => {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.addEventListener('load', () => resolve(isBlank(image) ? null : {time, image}));
        image.addEventListener('error', () => resolve(null));
        image.src = url;
    });
}

async function loadFrames(times, urlFor, showLatest) {
    let latest = null;
    let index = times.length;
    while (!latest && index > 0 && times.length - index < probeCount) latest = await loadFrame(urlFor(times[--index]), times[index]);
    if (!latest) throw new Error('No recent images.');
    showLatest([latest]);
    const earlier = times.slice(0, index).filter(time => {
        const age = latest.time - time;
        return age % frameSpacing === 0 && age < frameCount * frameSpacing;
    });
    const frames = await Promise.all(earlier.map(time => loadFrame(urlFor(time), time)));
    return [...frames.filter(Boolean), latest];
}

export function createSatelliteMap(section, moveSite) {
    const map = section.querySelector('.sky-map');
    const frames = section.querySelector('.frames');
    const coastlines = section.querySelector('.coastlines');
    const marker = section.querySelector('.site-marker');
    const slider = section.querySelector('input[type="range"]');
    const play = section.querySelector('.play');
    const label = section.querySelector('output');
    const note = section.querySelector('.map-note');
    let site;
    let bounds;
    let times = [];
    let zone;
    let timer;
    let version = 0;

    function showFrame() {
        const index = Number(slider.value);
        for (const [position, image] of [...frames.children].entries()) image.classList.toggle('shown', position === index);
        label.textContent = times.length ? new Date(times[index]).toLocaleString('en', {timeZone: zone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short'}) : '';
    }

    function stop() {
        clearInterval(timer);
        timer = null;
        play.textContent = 'Play';
    }

    async function load() {
        const request = ++version;
        stop();
        let image = section.querySelector('[name="image"]:checked').value;
        let satellite = pickSatellite(site, image);
        const missingColor = image === 'color' && angleFrom(satellite, site) > widestView;
        if (missingColor) {
            image = 'infrared';
            satellite = pickSatellite(site, image);
        }
        const layer = satellite[image];
        bounds = mapBounds(site, Number(section.querySelector('[name="width"]:checked').value));
        marker.style.left = bounds.markerX * 100 + '%';
        marker.style.top = bounds.markerY * 100 + '%';
        coastlines.src = mapUrl(gibsMaps, 'Coastlines_15m', 'image/png', bounds);
        frames.replaceChildren();
        times = [];
        showFrame();
        note.textContent = 'Loading images.';
        const source = (missingColor ? 'GeoColor does not cover this area. Showing ' : '') + satellite.name + (image === 'color' ? ' GeoColor.' : ' infrared.');
        const edge = angleFrom(satellite, site) > 65 ? ' The site is near the edge of its view, so cloud positions are distorted.' : '';
        const show = loaded => {
            if (request !== version) return;
            times = loaded.map(frame => frame.time);
            frames.replaceChildren(...loaded.map(({time, image: frame}) => {
                frame.alt = satellite.name + ' cloud image, ' + isoTime(time);
                frame.classList.toggle('stretch', image === 'infrared' && !satellite.eumetsat);
                return frame;
            }));
            note.textContent = source + edge;
            slider.max = times.length - 1;
            slider.value = slider.max;
            showFrame();
        };
        try {
            const available = satellite.eumetsat ? eumetsatTimes() : await gibsTimesFor(layer);
            const base = satellite.eumetsat ? eumetsatMaps : gibsMaps;
            const requested = bounds;
            show(await loadFrames(available, time => mapUrl(base, layer, 'image/jpeg', requested, time), show));
        } catch {
            if (request === version) note.textContent = 'Satellite images could not load. Try again later.';
        }
    }

    section.addEventListener('change', event => { if (event.target.type === 'radio') load(); });
    slider.addEventListener('input', () => { stop(); showFrame(); });
    play.addEventListener('click', () => {
        if (timer) return stop();
        play.textContent = 'Pause';
        timer = setInterval(() => {
            slider.value = (Number(slider.value) + 1) % Math.max(times.length, 1);
            showFrame();
        }, 600);
    });
    map.addEventListener('click', event => {
        const box = map.getBoundingClientRect();
        const x = bounds.west + (event.clientX - box.left) / box.width * bounds.width;
        const y = bounds.south + (1 - (event.clientY - box.top) / box.height) * bounds.height;
        const latitude = (2 * Math.atan(Math.exp(y / earthRadius)) - Math.PI / 2) / radians;
        moveSite({latitude, longitude: x / earthRadius / radians});
    });

    return {
        setSite(next) { site = next; return load(); },
        setZone(next) { zone = next; showFrame(); },
        refresh() { if (!timer && slider.value === slider.max) load(); }
    };
}
