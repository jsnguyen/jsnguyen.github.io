// Civil, nautical and astronomical dusk and dawn times for the sun banner. Remove this file and its use in sun-times.js to drop them.
const stages = [['Civil', -6], ['Nautical', -12], ['Astro', -18]];
let cached = {key: '', expires: 0, events: []};

function searchEvents(place, now) {
    const observer = new Astronomy.Observer(place.latitude, place.longitude, 0);
    const events = [];
    for (const [stage, altitude] of stages) {
        for (const [name, direction] of [['dusk', -1], ['dawn', +1]]) {
            const time = Astronomy.SearchAltitude('Sun', observer, direction, now, 1, altitude);
            if (time) events.push({name: stage + ' ' + name, direction, date: new Date(Math.floor(time.date / 1000) * 1000)});
        }
    }
    events.sort((a, b) => a.date - b.date);
    // Keep the coming dusks, or the coming dawns once the last dusk has passed.
    const change = events.findIndex(event => event.direction !== events[0].direction);
    return change < 0 ? events : events.slice(0, change);
}

// The search only repeats when an event passes or the site moves.
export function nextTwilights(place, now) {
    const key = place.latitude + ',' + place.longitude;
    if (cached.key !== key || now >= cached.expires) {
        const events = searchEvents(place, now);
        cached = {key, expires: events.length ? events[0].date : new Date(now.getTime() + 3600000), events};
    }
    return cached.events;
}
