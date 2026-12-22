// Sets the calculator from NIRC2 FITS headers. Only the headers are read, never the pixels, so whole sequences load quickly.
// One frame sets the detector; a sequence also sets dithers, repeats and HWP cycles, and is timed from DATE-BEG and DATE-END.
// Remove this file, fits-import.css and their hooks in app.js and index.html to drop the import.
import {formatDuration} from './efficiency.js';

const $ = selector => document.querySelector(selector);
const cardLength = 80;
const maxHeaderBytes = 2880 * 100;
const readsPresets = [...document.querySelectorAll('input[name="reads"]')].map(input => Number(input.value));

function parseValue(field) {
    const text = field.trimStart();
    if (text.startsWith("'")) return (/^'((?:[^']|'')*)'/.exec(text)?.[1] ?? '').replace(/''/g, "'").trimEnd();
    const raw = text.split('/')[0].trim();
    if (raw === 'T' || raw === 'F') return raw === 'T';
    const number = Number(raw.replace(/d/i, 'e'));
    return raw && Number.isFinite(number) ? number : raw;
}

// Reads 80-character cards from the start of the file until END. Gzipped files are inflated as they stream.
async function readHeader(file) {
    let stream = file.stream();
    if (/\.gz$/i.test(file.name)) stream = stream.pipeThrough(new DecompressionStream('gzip'));
    const reader = stream.getReader();
    const decoder = new TextDecoder('latin1');
    const header = {};
    let text = '';
    let read = 0;
    try {
        while (read < maxHeaderBytes) {
            const {value, done} = await reader.read();
            if (done) break;
            read += value.length;
            text += decoder.decode(value, {stream: true});
            if (read === text.length && text.length >= cardLength && !text.startsWith('SIMPLE')) break;
            let start = 0;
            for (; start + cardLength <= text.length; start += cardLength) {
                const card = text.slice(start, start + cardLength);
                const key = card.slice(0, 8).trimEnd();
                if (key === 'END') return header;
                if (card.slice(8, 10) === '= ' && !(key in header)) header[key] = parseValue(card.slice(10));
            }
            text = text.slice(start);
        }
    } finally {
        reader.cancel().catch(() => {});
    }
    throw new Error(`${file.name} is not a FITS file.`);
}

function count(number, noun) {
    return `${number} ${noun}${number === 1 ? '' : 's'}`;
}

function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor((sorted.length - 1) / 2)];
}

function setValue(selector, value) {
    $(selector).value = String(value);
}

function check(name, value) {
    const input = $(`input[name="${name}"][value="${value}"]`);
    if (input) input.checked = true;
}

// MULTISAM counts pairs, so MCDS 2 is distinct from CDS.
function readsSetting(header, notes) {
    if (header.SAMPMODE === 2) return 1;
    if (header.SAMPMODE !== 3 || !Number.isInteger(header.MULTISAM) || header.MULTISAM < 1) {
        notes.push('Could not determine the CDS or MCDS read pairs. Check the read setting.');
        return null;
    }
    if (readsPresets.includes(header.MULTISAM)) return header.MULTISAM;
    const nearest = readsPresets.reduce((best, reads) => Math.abs(Math.log(reads / header.MULTISAM)) < Math.abs(Math.log(best / header.MULTISAM)) ? reads : best);
    notes.push(`MCDS with ${header.MULTISAM} read pairs has no preset. Using ${nearest} pairs.`);
    return nearest;
}

function hwpAngle(header) {
    return typeof header.PCUPR === 'number' ? ((Math.round(header.PCUPR * 10) / 10) % 180 + 180) % 180 : null;
}

// Archon headers report RAOFF and DECOFF in arcseconds.
function ditherKey(header) {
    return [header.RAOFF, header.DECOFF].map(offset => Math.round((Number(offset) || 0) * 10)).join(',');
}

function sequence(headers, polarimetry) {
    const dithers = new Set(headers.map(ditherKey)).size;
    if (!polarimetry) return {dithers, repeats: Math.max(1, Math.round(headers.length / dithers))};
    const angles = headers.map(hwpAngle);
    const runs = [];
    angles.forEach((angle, i) => {
        if (i && angle === angles[i - 1] && ditherKey(headers[i]) === ditherKey(headers[i - 1])) runs[runs.length - 1]++;
        else runs.push(1);
    });
    const angleCount = new Set(angles).size;
    const frames = median(runs);
    return {dithers, angles: angleCount, frames, cycles: Math.max(1, Math.round(headers.length / (dithers * angleCount * frames)))};
}

// Wall time from the first DATE-BEG to the last DATE-END, for comparing with the model.
function measured(headers) {
    const begin = Date.parse(headers[0]['DATE-BEG']);
    const end = Date.parse(headers.at(-1)['DATE-END']);
    if (!(end > begin)) return '';
    const integration = headers.reduce((total, header) => total + header.ITIME * header.COADDS, 0);
    return ` The frames took ${formatDuration((end - begin) / 1000)} from start to finish, ${(100 * integration / ((end - begin) / 1000)).toFixed(1)}% efficient.`;
}

function apply(headers) {
    const first = headers[0];
    const notes = [];
    if (!String(first.INSTRUME ?? '').toUpperCase().includes('NIRC2')) notes.push(`INSTRUME is ${first.INSTRUME || 'missing'}, not NIRC2.`);
    const setup = ['ITIME', 'COADDS', 'SAMPMODE', 'MULTISAM', 'NAXIS1', 'NAXIS2', 'FWONAME', 'FILTER'];
    if (headers.some(header => setup.some(key => header[key] !== first[key]))) notes.push('The frames do not all share one setup, so the first frame sets the detector.');

    if (first.SAMPRATE && first.SAMPRATE !== 200) notes.push('The timing model assumes 200 kHz sampling.');
    if (first.ITIME > 0) setValue('#tint_input', first.ITIME);
    if (Number.isInteger(first.COADDS)) setValue('#coadds_input', first.COADDS);
    const reads = readsSetting(first, notes);
    if (reads) check('reads', reads);
    if (Number.isInteger(first.NAXIS1) && Number.isInteger(first.NAXIS2)) {
        setValue('#subc_x_input', first.NAXIS1);
        setValue('#subc_y_input', first.NAXIS2);
    }
    // The PCU reports a rotation angle even with the Wollaston out of the beam.
    const polarimetry = /wollaston/i.test(first.FWONAME) || /wollaston/i.test(first.FILTER);
    check('mode', polarimetry ? 'polarimetry' : 'imaging');

    const sampling = {2: 'CDS', 3: `MCDS ${first.MULTISAM}`}[first.SAMPMODE] ?? `SAMPMODE ${first.SAMPMODE}`;
    const parts = [`${first.NAXIS1} × ${first.NAXIS2}`, sampling, `${first.ITIME} s × ${count(first.COADDS, 'coadd')}`];
    if (polarimetry && headers.some(header => hwpAngle(header) === null)) {
        notes.push('Missing HWP angles. Check the cycle and dither settings.');
    } else if (headers.length > 1) {
        const found = sequence(headers, polarimetry);
        setValue('#dithers_input', found.dithers);
        if (polarimetry) {
            setValue('#hwp_angles_input', found.angles);
            setValue('#hwp_frames_input', found.frames);
            setValue('#hwp_cycles_input', found.cycles);
            if (found.angles * found.frames * found.cycles * found.dithers !== headers.length) notes.push('Incomplete or uneven sequence. Check the estimated HWP counts.');
            parts.push(`${count(found.angles, 'HWP angle')}, ${count(found.frames, 'frame')} per angle, ${count(found.cycles, 'cycle')}`);
        } else {
            setValue('#repeats_input', found.repeats);
            parts.push(count(found.repeats, 'repeat'));
        }
        parts.push(count(found.dithers, 'dither position'));
    } else {
        notes.push('Import a whole sequence to set dithers, repeats and HWP cycles too.');
    }
    $('#fits_status').textContent = `${count(headers.length, 'frame')}${polarimetry ? ' in polarimetry' : ''}: ${parts.join(', ')}.${headers.length > 1 ? measured(headers) : ''} ${notes.join(' ')}`.trim();
    $('#subc_x_input').dispatchEvent(new Event('input', {bubbles: true}));
}

async function importFiles(files) {
    if (!files.length) return;
    const status = $('#fits_status');
    status.textContent = `Reading ${count(files.length, 'header')}…`;
    const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true}));
    const results = await Promise.allSettled(sorted.map(readHeader));
    const headers = results.filter(result => result.status === 'fulfilled').map(result => result.value);
    const failed = results.length - headers.length;
    if (!headers.length) {
        status.textContent = results[0].reason.message;
        return;
    }
    if (headers.every(header => typeof header['DATE-BEG'] === 'string')) headers.sort((a, b) => a['DATE-BEG'].localeCompare(b['DATE-BEG']));
    apply(headers);
    if (failed) status.textContent += ` Skipped ${count(failed, 'file')} that could not be read.`;
}

export function createFitsImport() {
    const input = $('#fits_input');
    $('#fits_button').addEventListener('click', () => input.click());
    input.addEventListener('change', () => {
        importFiles(input.files);
        input.value = '';
    });
    document.addEventListener('dragover', event => event.preventDefault());
    document.addEventListener('drop', event => {
        event.preventDefault();
        importFiles(event.dataTransfer.files);
    });
}
