export const modelNames = {ecmwf_ifs025: 'ECMWF', gfs_global: 'GFS'};
// Pressure levels in hPa with their standard altitudes in km.
export const levels = [[1000, 0.1], [925, 0.8], [850, 1.5], [700, 3.0], [600, 4.2], [500, 5.6], [400, 7.2], [300, 9.2], [250, 10.4], [200, 11.8], [150, 13.6], [100, 16.2]];
const lowCloudTop = 3000;

export async function loadForecast(site) {
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    const hourly = ['cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'is_day', ...levels.map(([pressure]) => `cloud_cover_${pressure}hPa`)];
    url.search = new URLSearchParams({latitude: site.latitude, longitude: site.longitude, hourly, models: Object.keys(modelNames), forecast_hours: 72, timezone: 'auto', timeformat: 'unixtime'});
    if (Number.isFinite(site.elevation)) url.searchParams.set('elevation', site.elevation);
    const response = await fetch(url);
    if (!response.ok) throw new Error('Could not load the forecast.');
    const data = await response.json();
    const aboveLowCloud = data.elevation > lowCloudTop;

    const models = {};
    for (const model of Object.keys(modelNames)) {
        const values = name => data.hourly[name + '_' + model];
        models[model] = data.hourly.time.map((time, index) => {
            const low = values('cloud_cover_low')[index];
            const mid = values('cloud_cover_mid')[index];
            const high = values('cloud_cover_high')[index];
            return {
                time: time * 1000,
                night: values('is_day')[index] === 0,
                cirrus: high,
                blocking: aboveLowCloud || low === null || mid === null ? mid : Math.max(low, mid),
                below: aboveLowCloud ? low : null,
                levels: levels.map(([pressure]) => values(`cloud_cover_${pressure}hPa`)[index])
            };
        });
    }
    return {models, zone: data.timezone, elevation: data.elevation, aboveLowCloud};
}

// The current night if it is dark now, otherwise the next one.
export function nextNight(hours) {
    const start = hours.findIndex(hour => hour.night);
    if (start < 0) return [];
    const end = hours.findIndex((hour, index) => index > start && !hour.night);
    return hours.slice(start, end < 0 ? undefined : end);
}

export function worstHour(hours, band) {
    return hours.filter(hour => hour[band] !== null).reduce((worst, hour) => !worst || hour[band] > worst[band] ? hour : worst, null);
}
