// Civil, nautical and astronomical dusk and dawn countdowns in the sun banner. Remove this file, twilight.css and their references to drop them.
const stages = [['Civil', -6], ['Nautical', -12], ['Astronomical', -18]];
const line = document.createElement('span');
line.className = 'twilight-times';
let cached = {key: '', expires: 0, events: []};

function searchEvents(place, now) {
    const observer = new Astronomy.Observer(place.latitude, place.longitude, 0);
    const events = [];
    for (const [stage, altitude] of stages) {
        for (const [name, direction] of [['dusk', -1], ['dawn', +1]]) {
            const time = Astronomy.SearchAltitude('Sun', observer, direction, now, 1, altitude);
            if (time) events.push({stage, name, date: new Date(Math.floor(time.date / 1000) * 1000)});
        }
    }
    events.sort((a, b) => a.date - b.date);
    // Keep the coming dusks, or the coming dawns once the last dusk has passed.
    const change = events.findIndex(event => event.name !== events[0].name);
    return change < 0 ? events : events.slice(0, change);
}

// The search only repeats when an event passes or the site moves.
function nextTwilights(place, now) {
    const key = place.latitude + ',' + place.longitude;
    if (cached.key !== key || now >= cached.expires) {
        const events = searchEvents(place, now);
        cached = {key, expires: events.length ? events[0].date : new Date(now.getTime() + 3600000), events};
    }
    return cached.events;
}

export function showTwilight(banner, place, now, duration) {
    const events = nextTwilights(place, now);
    if (!events.length) return;
    line.replaceChildren(...events.flatMap((event, index) => {
        const item = document.createElement('span');
        item.textContent = event.stage + ' ' + event.name + ' in ' + duration((event.date - now) / 1000);
        return index ? [' · ', item] : [item];
    }));
    banner.append(line);
}
