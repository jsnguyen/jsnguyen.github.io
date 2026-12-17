export const sites = [
    {name: 'Mauna Kea', latitude: 19.8207, longitude: -155.4681, elevation: 4205},
    {name: 'Haleakalā', latitude: 20.7083, longitude: -156.2571, elevation: 3050},
    {name: 'Palomar', latitude: 33.3563, longitude: -116.865, elevation: 1712},
    {name: 'Lick', latitude: 37.3414, longitude: -121.6429, elevation: 1283},
    {name: 'Kitt Peak', latitude: 31.9583, longitude: -111.5967, elevation: 2096},
    {name: 'Cerro Paranal', latitude: -24.6272, longitude: -70.4042, elevation: 2635},
    {name: 'Las Campanas', latitude: -29.0146, longitude: -70.6926, elevation: 2380},
    {name: 'Cerro Pachón', latitude: -30.2407, longitude: -70.7366, elevation: 2722},
    {name: 'La Palma', latitude: 28.7606, longitude: -17.8816, elevation: 2396},
    {name: 'Siding Spring', latitude: -31.2733, longitude: 149.0644, elevation: 1165}
];

const cookieName = 'cloud_coverage_site';

export function loadSite() {
    try {
        const entry = document.cookie.split('; ').find(part => part.startsWith(cookieName + '='));
        const site = JSON.parse(decodeURIComponent(entry.slice(cookieName.length + 1)));
        if (typeof site.name === 'string' && Number.isFinite(site.latitude) && Number.isFinite(site.longitude)) return site;
    } catch { /* A missing or malformed cookie falls back to the default. */ }
    return sites[0];
}

export function saveSite(site) {
    document.cookie = cookieName + '=' + encodeURIComponent(JSON.stringify(site)) + '; max-age=31536000; path=/; SameSite=Lax';
}
