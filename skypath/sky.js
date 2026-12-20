// Low precision positional astronomy for Keck. Accurate to about an arcminute, enough for planning.
export const keck = {latitude: 19.8286, longitude: -155.4742};
const radians = Math.PI / 180;
const sinLat = Math.sin(keck.latitude * radians);
const cosLat = Math.cos(keck.latitude * radians);

// https://www2.keck.hawaii.edu/inst/common/TelLimits.html
// The Nasmyth deck blocks low elevations over part of the azimuth range. Elsewhere the shutter limit is 18 degrees.
export const telescopes = {
    k1: {name: 'Keck I', deck: [5.3, 146.2], deckAlt: 33.3, lowAlt: 18, highAlt: 88.9},
    k2: {name: 'Keck II', deck: [185.3, 332.8], deckAlt: 36.8, lowAlt: 18, highAlt: 89.5}
};

export function accessible(alt, az, telescope) {
    if (alt >= telescope.highAlt) return false;
    const onDeck = az >= telescope.deck[0] && az < telescope.deck[1];
    return alt >= (onDeck ? telescope.deckAlt : telescope.lowAlt);
}

function julianDate(unixSeconds) {
    return unixSeconds / 86400 + 2440587.5;
}

// Local sidereal time in degrees.
export function localSidereal(unixSeconds) {
    const days = julianDate(unixSeconds) - 2451545;
    return ((280.46061837 + 360.98564736629 * days + keck.longitude) % 360 + 360) % 360;
}

// Approximate precession from J2000 to the observing date. Input and output in degrees.
export function precess(ra, dec, unixSeconds) {
    const years = (julianDate(unixSeconds) - 2451545) / 365.25;
    const a = ra * radians;
    const d = dec * radians;
    const deltaRa = (3.075 + 1.336 * Math.sin(a) * Math.tan(d)) * 15 * years / 3600;
    const deltaDec = 20.04 * Math.cos(a) * years / 3600;
    return {ra: (ra + deltaRa + 360) % 360, dec: dec + deltaDec};
}

export function sunPosition(unixSeconds) {
    const n = julianDate(unixSeconds) - 2451545;
    const mean = (280.46 + 0.9856474 * n) * radians;
    const anomaly = (357.528 + 0.9856003 * n) * radians;
    const longitude = mean + (1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * radians;
    const obliquity = (23.439 - 0.0000004 * n) * radians;
    const ra = Math.atan2(Math.cos(obliquity) * Math.sin(longitude), Math.cos(longitude)) / radians;
    const dec = Math.asin(Math.sin(obliquity) * Math.sin(longitude)) / radians;
    return {ra: (ra + 360) % 360, dec};
}

// Altitude and azimuth (north through east) in degrees from hour angle and declination.
export function horizontal(hourAngle, dec) {
    const h = hourAngle * radians;
    const d = dec * radians;
    const alt = Math.asin(sinLat * Math.sin(d) + cosLat * Math.cos(d) * Math.cos(h)) / radians;
    const az = Math.atan2(-Math.sin(h) * Math.cos(d), Math.sin(d) * cosLat - Math.cos(d) * sinLat * Math.cos(h)) / radians;
    return {alt, az: (az + 360) % 360};
}

export function equatorial(alt, az) {
    const a = alt * radians;
    const z = az * radians;
    const dec = Math.asin(sinLat * Math.sin(a) + cosLat * Math.cos(a) * Math.cos(z)) / radians;
    const hourAngle = Math.atan2(-Math.sin(z) * Math.cos(a), Math.sin(a) * cosLat - Math.cos(a) * sinLat * Math.cos(z)) / radians;
    return {hourAngle, dec};
}

export function parallacticAngle(hourAngle, dec) {
    const h = hourAngle * radians;
    const d = dec * radians;
    return Math.atan2(Math.sin(h), Math.tan(keck.latitude * radians) * Math.cos(d) - Math.sin(d) * Math.cos(h)) / radians;
}

export function airmass(alt) {
    return 1 / Math.sin(Math.max(alt, 1) * radians);
}

// Night between the end and start of 12 degree twilight, for the evening of a Hawaii date.
export function nightFor(dateISO) {
    const noon = Date.parse(dateISO + 'T22:00:00Z') / 1000;
    const sunAlt = time => {
        const sun = sunPosition(time);
        return horizontal(localSidereal(time) - sun.ra, sun.dec).alt;
    };
    let start = null;
    let end = null;
    let previous = sunAlt(noon);
    for (let time = noon + 60; time <= noon + 86400; time += 60) {
        const alt = sunAlt(time);
        if (start === null && previous >= -12 && alt < -12) start = time;
        if (start !== null && previous < -12 && alt >= -12) {
            end = time;
            break;
        }
        previous = alt;
    }
    return {start, end};
}
