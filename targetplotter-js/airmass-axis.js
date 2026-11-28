// Right-hand axis with airmass ticks on the altitude panel and a matching blank axis on the others.
// Remove this file and its hook in plot.js to drop the airmass axis.
const radians = Math.PI / 180;
const ticks = [1, 1.2, 1.5, 2, 3];

// Altitude at a plane-parallel airmass, sec(z).
function altitude(airmass) {
    return Math.asin(1 / airmass) / radians;
}

export const airmassAxisSize = 46;

export function airmassAxis(field, axis) {
    const side = {...axis, side: 1, grid: {show: false}, size: 30, labelSize: 16};
    if (field !== 'alt') return {...side, label: ' ', ticks: {show: false}, splits: () => [], values: () => []};
    return {...side, label: 'Airmass', splits: () => ticks.map(altitude), values: () => ticks.map(value => value.toFixed(1))};
}
