// Empirical 200 kHz Archon timing from KOA ITIME and DATE-BEG/DATE-END, 2023-11-26 to 2026-12-21 UT.
// Fit the row time in microseconds, including the eight extra rows in the readout.
function readMicroseconds(x, y) {
    return (34 + x / 8) * (y + 8);
}

export function archonReadSeconds(x, y) {
    return readMicroseconds(x, y) / 1e6;
}

// The shortest requested ITIMEs are quantized per pair. The fitted 2.06 ms margin is
// part of the minimum setting only. Adding it to every read would overcount the cadence.
export function archonMinimum(x, y, pairs) {
    const milliseconds = Math.ceil((readMicroseconds(x, y) + 2060) / 1000);
    return pairs * milliseconds / 1000;
}
