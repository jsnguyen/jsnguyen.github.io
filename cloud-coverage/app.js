import {setupCitySearch} from '../timezones/city-search.js';
import {findCity} from '../timezones/cities.js';
import {sites, loadSite, saveSite} from './sites.js';
import {createSatelliteMap} from './satellite.js';
import {loadForecast, modelNames, nextNight, worstHour} from './forecast.js';
import {createForecastChart} from './forecast-chart.js';

const refreshInterval = 10 * 60000;
const clearBelow = 10;
const heavyAbove = 50;

const preset = document.querySelector('#site-preset');
const coordinates = document.querySelector('.coordinates');
const cityForm = document.querySelector('.city-form');
const verdict = document.querySelector('.verdict');
const stats = document.querySelector('.stats');
const forecastSection = document.querySelector('#forecast');
const chart = createForecastChart(forecastSection.querySelector('.chart'), forecastSection.querySelector('.readout'));
const satelliteMap = createSatelliteMap(document.querySelector('#satellite'), ({latitude, longitude}) => {
    setSite({name: coordinateName(latitude, longitude), latitude: Number(latitude.toFixed(4)), longitude: Number(longitude.toFixed(4)), elevation: null});
});

let site = loadSite();
let forecast;
let version = 0;

const selectedModel = () => forecastSection.querySelector('[name="model"]:checked').value;
const percent = value => value === null ? 'No data' : Math.round(value) + '%';

function coordinateName(latitude, longitude) {
    return Math.abs(latitude).toFixed(2) + '° ' + (latitude < 0 ? 'S' : 'N') + ', ' + Math.abs(longitude).toFixed(2) + '° ' + (longitude < 0 ? 'W' : 'E');
}

function describe(label, peak) {
    if (peak === null) return 'No ' + label + ' data';
    if (peak < clearBelow) return 'Little or no ' + label;
    return (peak < heavyAbove ? 'Some ' : 'Heavy ') + label + ', up to ' + percent(peak);
}

function addStat(title, band, night) {
    const model = selectedModel();
    const other = Object.keys(modelNames).find(name => name !== model);
    const tile = document.createElement('div');
    tile.className = 'stat';
    const heading = document.createElement('h3');
    heading.textContent = title + ' now';
    const value = document.createElement('strong');
    value.textContent = percent(forecast.models[model][0][band]);
    const detail = document.createElement('p');
    const peak = worstHour(night, band);
    const otherPeak = worstHour(nextNight(forecast.models[other]), band);
    if (peak) {
        const time = new Date(peak.time).toLocaleTimeString('en', {timeZone: forecast.zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
        detail.textContent = 'Night peak ' + percent(peak[band]) + (peak[band] ? ' at ' + time : '') + (otherPeak ? ' (' + modelNames[other] + ' ' + percent(otherPeak[band]) + ')' : '');
    } else detail.textContent = night.length ? 'No night data' : 'No darkness in the next 72 hours';
    tile.append(heading, value, detail);
    stats.append(tile);
}

function showForecast() {
    if (!forecast) return;
    const model = selectedModel();
    const night = nextNight(forecast.models[model]);
    const period = night.length ? night : forecast.models[model];
    const when = !night.length ? 'Next 72 hours' : night[0] === forecast.models[model][0] ? 'Rest of tonight' : 'Next night';
    const peak = band => worstHour(period, band)?.[band] ?? null;
    verdict.textContent = when + ' (' + modelNames[model] + '): ' + describe('cirrus', peak('cirrus')) + '. ' + describe('blocking cloud', peak('blocking')) + '.';
    stats.replaceChildren();
    addStat('Cirrus', 'cirrus', night);
    addStat('Blocking cloud', 'blocking', night);
    if (forecast.aboveLowCloud) addStat('Cloud below the site', 'below', night);
    chart.draw(forecast, model);
}

async function updateForecast() {
    const request = ++version;
    try {
        const loaded = await loadForecast(site);
        if (request !== version) return;
        forecast = loaded;
    } catch {
        if (request !== version) return;
        verdict.textContent = 'The forecast could not ' + (forecast ? 'update, so this may be out of date.' : 'load. Try again later.');
        return;
    }
    coordinates.elements.elevation.placeholder = Math.round(forecast.elevation);
    satelliteMap.setZone(forecast.zone);
    showForecast();
}

function setSite(next) {
    site = next;
    saveSite(site);
    document.querySelector('#site-name').textContent = site.name;
    preset.value = sites.some(item => item.name === site.name) ? site.name : '';
    for (const name of ['latitude', 'longitude', 'elevation']) coordinates.elements[name].value = site[name] ?? '';
    coordinates.elements.elevation.placeholder = 'terrain';
    forecast = null;
    stats.replaceChildren();
    chart.clear();
    verdict.textContent = 'Loading the forecast.';
    satelliteMap.setSite(site);
    updateForecast();
}

preset.append(new Option('Custom', ''), ...sites.map(item => new Option(item.name)));
preset.options[0].disabled = true;
preset.addEventListener('change', () => setSite(sites.find(item => item.name === preset.value)));
coordinates.addEventListener('submit', event => {
    event.preventDefault();
    const {latitude, longitude, elevation} = coordinates.elements;
    setSite({name: coordinateName(latitude.valueAsNumber, longitude.valueAsNumber), latitude: latitude.valueAsNumber, longitude: longitude.valueAsNumber, elevation: elevation.value === '' ? null : elevation.valueAsNumber});
});
setupCitySearch(cityForm, city => {
    const status = cityForm.querySelector('[role="status"]');
    findCity(city).then(found => {
        status.textContent = found ? '' : 'No coordinates for ' + city.name + '.';
        if (found) setSite({name: found.name, latitude: found.latitude, longitude: found.longitude, elevation: null});
    });
    return true;
});
forecastSection.addEventListener('change', showForecast);
setInterval(() => {
    if (document.hidden) return;
    updateForecast();
    satelliteMap.refresh();
}, refreshInterval);

setSite(site);
