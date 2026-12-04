// Polarimetry mode: half-wave plate cycles at each dither position, as run by NIRC2Pol-Ops' HWP_Rotation_Sequence.sh.
// Each dither runs C cycles through A angles with F frames per angle, so repeats become A × F × C, and every angle is one HWP move.
// Remove this file, polarimetry.css and their hooks in app.js and index.html to drop the mode.
const $ = selector => document.querySelector(selector);
const fields = {
    angles: [$('#hwp_angles_input'), 'Enter a whole number of HWP angles per cycle.'],
    frames: [$('#hwp_frames_input'), 'Enter a whole number of frames per HWP angle.'],
    cycles: [$('#hwp_cycles_input'), 'Enter a whole number of HWP cycles per dither.'],
    move: [$('#hwp_move_input'), 'Enter an HWP move time of 0 s or more.']
};

function count(number, noun) {
    return `${number} ${noun}${number === 1 ? '' : 's'}`;
}

// Sets repeats, hwpMoves and hwpSeconds on the settings and returns an error message or ''.
export function readPolarimetry(settings) {
    const on = $('input[name="mode"]:checked')?.value === 'polarimetry';
    $('#polarimetry_fields').hidden = !on;
    $('#repeats_input').disabled = on;
    $('#hwp_key').hidden = !on;
    if (!on) return '';
    let error = '';
    const values = {};
    for (const [key, [input, message]] of Object.entries(fields)) {
        const value = Number(input.value);
        const valid = input.value.trim() !== '' && (key === 'move' ? Number.isFinite(value) && value >= 0 : Number.isInteger(value) && value > 0);
        input.setAttribute('aria-invalid', String(!valid));
        error ||= valid ? '' : message;
        values[key] = value;
    }
    if (error) return error;
    settings.repeats = values.angles * values.frames * values.cycles;
    settings.hwpMoves = settings.dithers * values.cycles * values.angles;
    settings.hwpSeconds = values.move;
    $('#polarimetry_note').textContent = `${count(settings.repeats, 'frame')} per dither, ${count(settings.hwpMoves, 'HWP move')} in all.`;
    return '';
}
