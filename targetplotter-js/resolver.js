// Use MAST's cached SIMBAD lookups first. Sesame's SNV order tries SIMBAD,
// then NED and VizieR. Use distinct mirrors since CDS can redirect to Harvard.
const providers = [
    {url: 'https://mastresolver.stsci.edu/Santa-war/query?outputFormat=json&resolver=Simbad&resolver=SimbadCFA&name=', read: readMast, timeout: 2500},
    {url: 'https://vizier.idia.ac.za/viz-bin/nph-sesame/~SNV?', read: readSesame, timeout: 6000},
    {url: 'https://vizier.cfa.harvard.edu/viz-bin/nph-sesame/~SNV?', read: readSesame, timeout: 4000}
];

// Both services return degrees. The plotter takes RA in hours.
function coordinates(ra, dec) {
    if (!Number.isFinite(ra) || !Number.isFinite(dec) || ra < 0 || ra >= 360 || Math.abs(dec) > 90) return null;
    return {ra: ra / 15, dec};
}

async function readMast(response) {
    const {resolvedCoordinate} = await response.json();
    if (resolvedCoordinate?.length !== 1) return null;
    const {ra, decl} = resolvedCoordinate[0];
    return coordinates(ra, decl);
}

async function readSesame(response) {
    const body = await response.text();
    const match = /^%J[ \t]+(\S+)[ \t]+(\S+)/m.exec(body);
    return match && coordinates(Number(match[1]), Number(match[2]));
}

export async function fetchCoordinates(name, signal) {
    const query = encodeURIComponent(name);
    for (const {url, read, timeout} of providers) {
        try {
            const attempt = AbortSignal.any([signal, AbortSignal.timeout(timeout)]);
            const response = await fetch(url + query, {signal: attempt});
            if (!response.ok) continue;
            const result = await read(response);
            if (result) return result;
        } catch (error) {
            // A new target cancels the whole lookup. A timeout skips only this provider.
            if (signal.aborted) throw error;
        }
    }
    throw new Error('Could not resolve target.');
}
