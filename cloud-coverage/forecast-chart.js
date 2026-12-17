import {levels} from './forecast.js';

const svgNamespace = 'http://www.w3.org/2000/svg';
const left = 72;
const right = 752;
const rowHeight = 16;
const plotTop = 112;
const plotBottom = 348;
const topAltitude = 17;

const altitudeY = altitude => plotBottom - altitude / topAltitude * (plotBottom - plotTop);

function add(parent, tag, attributes, text) {
    const element = document.createElementNS(svgNamespace, tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    if (text) element.textContent = text;
    parent.append(element);
    return element;
}

export function createForecastChart(svg, readout) {
    let hours = [];
    let forecast;
    let cursor;
    let selected = 0;

    const percent = value => value === null ? 'no data' : Math.round(value) + '%';
    const hourX = index => left + index * (right - left) / hours.length;
    const format = (time, options) => new Date(time).toLocaleString('en', {timeZone: forecast.zone, hourCycle: 'h23', ...options});

    function select(index) {
        if (!hours.length) return;
        selected = Math.max(0, Math.min(hours.length - 1, index));
        const hour = hours[selected];
        cursor.setAttribute('x', hourX(selected));
        const below = hour.below === null ? '' : ' · Below the site ' + percent(hour.below);
        readout.textContent = format(hour.time, {weekday: 'short', hour: '2-digit', minute: '2-digit'}) + ' · Cirrus ' + percent(hour.cirrus) + ' · Blocking ' + percent(hour.blocking) + below;
    }

    function draw(nextForecast, model) {
        forecast = nextForecast;
        hours = forecast.models[model];
        svg.replaceChildren();
        const cellWidth = (right - left) / hours.length;
        const cell = (index, top, height, value) => {
            if (value) add(svg, 'rect', {class: 'cloud', x: hourX(index), y: top, width: cellWidth, height, opacity: value / 100});
        };

        const rows = [['Cirrus', 'cirrus'], ['Blocking', 'blocking']];
        if (forecast.aboveLowCloud) rows.push(['Below site', 'below']);
        add(svg, 'text', {x: left - 8, y: 26, 'text-anchor': 'end'}, 'Night');
        rows.forEach(([label, band], row) => {
            const top = 38 + row * (rowHeight + 4);
            add(svg, 'text', {x: left - 8, y: top + rowHeight / 2, 'text-anchor': 'end'}, label);
            add(svg, 'rect', {class: 'well', x: left, y: top, width: right - left, height: rowHeight});
            hours.forEach((hour, index) => cell(index, top, rowHeight, hour[band]));
        });

        add(svg, 'rect', {class: 'well', x: left, y: plotTop, width: right - left, height: plotBottom - plotTop});
        levels.forEach(([, altitude], level) => {
            const bottom = level ? (levels[level - 1][1] + altitude) / 2 : 0;
            const top = level < levels.length - 1 ? (altitude + levels[level + 1][1]) / 2 : topAltitude;
            hours.forEach((hour, index) => cell(index, altitudeY(top), altitudeY(bottom) - altitudeY(top), hour.levels[level]));
        });
        for (const altitude of [0, 4, 8, 12, 16]) add(svg, 'text', {x: left - 8, y: altitudeY(altitude), 'text-anchor': 'end'}, altitude + ' km');

        hours.forEach((hour, index) => {
            if (hour.night) add(svg, 'rect', {class: 'night', x: hourX(index), y: 23, width: cellWidth, height: 6});
            const clock = Number(format(hour.time, {hour: '2-digit'}));
            if (clock === 0) {
                add(svg, 'line', {class: 'midnight', x1: hourX(index), x2: hourX(index), y1: 20, y2: plotBottom});
                if (index < hours.length - 8) add(svg, 'text', {class: 'day', x: hourX(index) + 4, y: 10}, format(hour.time, {weekday: 'short', month: 'short', day: 'numeric'}));
            }
            if (clock % 6 === 0) add(svg, 'text', {x: hourX(index), y: plotBottom + 13, 'text-anchor': 'middle'}, String(clock).padStart(2, '0'));
        });

        const siteY = altitudeY(forecast.elevation / 1000);
        add(svg, 'line', {class: 'site-line', x1: left, x2: right, y1: siteY, y2: siteY});
        add(svg, 'text', {class: 'site-label', x: right - 4, y: siteY - 8, 'text-anchor': 'end'}, 'Site, ' + Math.round(forecast.elevation) + ' m');
        cursor = add(svg, 'rect', {class: 'cursor', y: 20, width: cellWidth, height: plotBottom - 20});
        select(selected);
    }

    svg.addEventListener('pointermove', event => {
        const box = svg.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width * 760;
        select(Math.floor((x - left) / (right - left) * hours.length));
    });
    svg.addEventListener('keydown', event => {
        const step = {ArrowLeft: -1, ArrowRight: 1}[event.key];
        if (!step) return;
        event.preventDefault();
        select(selected + step);
    });
    return {
        draw,
        clear() { hours = []; svg.replaceChildren(); readout.textContent = ''; }
    };
}
