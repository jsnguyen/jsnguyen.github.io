// Sky layers from d3-celestial (BSD 3-Clause, data/LICENSE): constellation figures and names, the figure stars from the magnitude 6 catalog,
// IAU constellation boundaries and the Milky Way. GeoJSON longitudes are RA in degrees from -180 to 180, and latitudes are Dec, J2000.
const files = ['constellations.lines.json', 'constellations.json', 'stars.6.json', 'constellations.bounds.json', 'mw.json'];
export const milkyWayWidth = 720;

function wrap(degrees) {
    return ((degrees + 540) % 360) - 180;
}

// Adds points at least every degree so edges curve correctly once projected.
function densify(points) {
    const result = [];
    for (let i = 0; i < points.length; i++) {
        const [ra, dec] = points[i];
        if (i > 0) {
            const [previousRa, previousDec] = points[i - 1];
            const deltaRa = wrap(ra - previousRa);
            const steps = Math.ceil(Math.max(Math.abs(deltaRa), Math.abs(dec - previousDec)));
            for (let s = 1; s < steps; s++) result.push([previousRa + deltaRa * s / steps, previousDec + (dec - previousDec) * s / steps]);
        }
        result.push([ra, dec]);
    }
    return result;
}

function polygons(geometry) {
    return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
}

// Milky Way brightness on an RA and Dec grid at half degree spacing, from the nested contour levels.
function rasterMilkyWay(features) {
    const canvas = document.createElement('canvas');
    canvas.width = milkyWayWidth;
    canvas.height = milkyWayWidth / 2;
    const context = canvas.getContext('2d');
    const scale = milkyWayWidth / 360;
    context.fillStyle = 'rgba(255, 255, 255, 0.2)';
    for (const feature of features) {
        for (const polygon of polygons(feature.geometry)) {
            // All RA copies go in one path, so rings that circle the sky tile into continuous edges.
            context.beginPath();
            for (const shift of [-360, 0, 360, 720]) {
                for (const ring of polygon) {
                    // Unwrap RA along the ring so a contour crossing 0h stays in one piece.
                    let ra = ring[0][0];
                    const points = ring.map(([lon, dec], i) => {
                        if (i > 0) ra += wrap(lon - ring[i - 1][0]);
                        return [ra, dec];
                    });
                    // Return to the first point, which ends a full turn away on rings that circle the sky.
                    ra += wrap(ring[0][0] - ring[ring.length - 1][0]);
                    points.push([ra, ring[0][1]]);
                    // The outer contours circle the whole sky in RA. Close those over the north pole, so with even-odd filling
                    // the band between two such edges is filled instead of a strip along the closing line.
                    if (Math.abs(ra - ring[0][0]) > 180) points.push([ra, 90], [ring[0][0], 90]);
                    points.forEach(([pointRa, dec], i) => {
                        const point = [(pointRa + shift) * scale, (90 - dec) * scale];
                        if (i === 0) context.moveTo(...point);
                        else context.lineTo(...point);
                    });
                    context.closePath();
                }
            }
            context.fill('evenodd');
        }
    }
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const brightness = new Uint8Array(canvas.width * canvas.height);
    for (let i = 0; i < brightness.length; i++) brightness[i] = pixels[4 * i + 3];
    return brightness;
}

export async function loadCatalog() {
    const [lines, names, stars, bounds, milkyWay] = await Promise.all(files.map(file => fetch('data/' + file).then(response => response.json())));
    const toRa = ([lon, dec]) => [(lon + 360) % 360, dec];
    // Keep only the stars that make up the constellation figures.
    const key = ([lon, dec]) => lon.toFixed(2) + ',' + dec.toFixed(2);
    const vertices = new Set(lines.features.flatMap(feature => feature.geometry.coordinates.flat().map(key)));
    return {
        figures: lines.features.flatMap(feature => feature.geometry.coordinates.map(line => densify(line.map(toRa)))),
        labels: names.features.map(feature => [feature.properties.name, ...toRa(feature.geometry.coordinates)]),
        stars: stars.features.filter(feature => vertices.has(key(feature.geometry.coordinates))).map(feature => [...toRa(feature.geometry.coordinates), feature.properties.mag]),
        boundaries: bounds.features.flatMap(feature => polygons(feature.geometry).flatMap(polygon => polygon.map(ring => densify(ring.map(toRa))))),
        milkyWay: rasterMilkyWay(milkyWay.features)
    };
}
