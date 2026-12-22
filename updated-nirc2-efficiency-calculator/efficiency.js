import {archonMinimum, archonReadSeconds} from './archon.js';

// Y that "subc N" picks for each X, from the observer's manual Table 5.7.
export const subcPresets = {1024: 1024, 768: 776, 512: 512, 256: 264, 128: 152, 64: 56};

// Time to read the subarray once at the 200 kHz sample rate, from the original calculator.
function originalReadSeconds(x, y) {
    const sampleRateKHz = 200;
    const rows = y + 8;
    const pauses = 5000 / sampleRateKHz - 8;
    const nanoseconds = 240 * (1324 - rows) + 25 * rows * (pauses * (8 + x / 4) + 864 + 1.25 * x);
    return 1.06001 * nanoseconds / 1e9;
}

const models = {
    // Keck NIRC2 SNR and Efficiency Calculator, from before the November 2023 Archon upgrade.
    // https://www2.keck.hawaii.edu/inst/nirc2/nirc2_snr_eff.html
    // Neither model includes the old extra 15 s per LGS dither.
    // It counts one fewer move for 5 and 9 dithers without saying why.
    original: {
        readsPerCoadd: pairs => Math.max(2, pairs),
        readSeconds: (x, y) => Math.max(originalReadSeconds(x, y), 0.0025),
        transferSeconds: () => 0,
        deadSeconds: (x, y) => 3.05 + 4.65e-6 * x * y,
        moveSeconds: () => 6,
        aoMoves: dithers => dithers === 1 ? 0 : dithers === 5 || dithers === 9 ? dithers : dithers + 1
    },
    // One read time per pair. Transfer and dead time together estimate the remaining
    // start-to-start overhead. Dither counts follow the manual's planning convention.
    updated: {
        readsPerCoadd: pairs => pairs,
        readSeconds: archonReadSeconds,
        transferSeconds: (x, y) => 56e-9 * x * y,
        deadSeconds: (x, y) => 4.1 + 0.28e-6 * x * y,
        moveSeconds: speed => speed === 'fast' ? 9 : 25,
        aoMoves: dithers => dithers === 1 ? 0 : dithers + 1
    }
};

// Legal subarrays have X a multiple of 32, Y a multiple of 8, and X × (Y + 8) a multiple of 4096.
export function legalHeights(x) {
    if (x % 32 || x < 32 || x > 1024) return [];
    return Array.from({length: 128}, (_, i) => 8 * (i + 1)).filter(y => x * (y + 8) % 4096 === 0);
}

// Older settings used reads = 2 for CDS and the pair count for MCDS.
export function minimumTint({model, x, y, reads, pairs = reads > 2 ? reads : 1}) {
    if (model === 'original') return Math.max(originalReadSeconds(x, y) * pairs, 0.0025);
    return archonMinimum(x, y, pairs);
}

export function timingTerms({model, reads, pairs = reads > 2 ? reads : 1, dithers, x, y, moveSpeed}) {
    const m = models[model];
    const terms = {
        readsPerCoadd: m.readsPerCoadd(pairs), readSeconds: m.readSeconds(x, y), transferSeconds: m.transferSeconds(x, y),
        deadSeconds: m.deadSeconds(x, y), moves: m.aoMoves(dithers), moveSeconds: m.moveSeconds(moveSpeed)
    };
    terms.coaddOverhead = terms.readsPerCoadd * (terms.readSeconds + terms.transferSeconds);
    return terms;
}

// Extra time for half-wave plate moves in polarimetry mode, set by polarimetry.js.
function hwpOverhead({hwpMoves = 0, hwpSeconds = 0}) {
    return hwpMoves * hwpSeconds;
}

// Efficiency as a fast function of tint and coadds, for drawing maps.
export function efficiencyMap(settings) {
    const terms = timingTerms(settings);
    const frames = settings.dithers * settings.repeats;
    const aoOverhead = terms.moves * terms.moveSeconds + hwpOverhead(settings);
    return (tint, coadds) => 100 * frames * coadds * tint / (aoOverhead + frames * (coadds * (tint + terms.coaddOverhead) + terms.deadSeconds));
}

export function observingTime(settings) {
    const {tint, coadds, dithers, repeats} = settings;
    const terms = timingTerms(settings);
    const coaddSeconds = tint + terms.coaddOverhead;
    const frameSeconds = coadds * coaddSeconds + terms.deadSeconds;
    const aoOverhead = terms.moves * terms.moveSeconds;
    const integration = dithers * repeats * coadds * tint;
    const hwp = hwpOverhead(settings);
    const elapsed = aoOverhead + hwp + dithers * repeats * frameSeconds;
    return {coaddSeconds, frameSeconds, integration, elapsed, aoOverhead, hwpOverhead: hwp, nirc2Overhead: elapsed - aoOverhead - hwp - integration, efficiency: 100 * integration / elapsed};
}

export function formatSeconds(seconds) {
    return Number(seconds.toPrecision(3)) + ' s';
}

export function formatDuration(seconds) {
    if (seconds < 100) return seconds.toFixed(1) + ' s';
    if (seconds < 6000) return (seconds / 60).toFixed(1) + ' min';
    return (seconds / 3600).toFixed(2) + ' h';
}
