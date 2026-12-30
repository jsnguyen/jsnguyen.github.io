import {createInterface} from 'node:readline';
import {legalHeights, minimumTint, observingTime, subcPresets, timingTerms} from '../efficiency.js';

const count = (description, value = 1) => ({type: 'integer', minimum: 1, default: value, description});
const detector = {
    model: {type: 'string', enum: ['updated', 'original'], default: 'updated', description: 'Updated Archon or original pre-upgrade timing.'},
    x: {...count('Width in pixels. Omit y for a subc preset.', 1024), multipleOf: 32, maximum: 1024},
    y: {type: 'integer', minimum: 8, maximum: 1024, multipleOf: 8, description: 'Explicit height in pixels for a custom subarray.'},
    pairs: {type: 'integer', enum: [1, 2, 3, 4, 8, 16, 32, 64, 128], default: 1, description: 'Read pairs per coadd. 1 for CDS.'}
};
const hwp = {
    angles: count('HWP angles per cycle', 4),
    frames_per_angle: count('Frames at each angle'),
    cycles: count('Cycles per dither'),
    step_s: {type: 'number', minimum: 0, default: 12.6, description: 'Seconds per HWP step, including the first.'}
};
const sequence = {
    ...detector,
    tint_s: {type: 'number', exclusiveMinimum: 0, description: 'Integration time per coadd in seconds.'},
    coadds: count('Coadds per frame', 10),
    dithers: count('Dither positions'),
    move_speed: {type: 'string', enum: ['typical', 'fast'], default: 'typical', description: 'Updated model only. Original always uses 6 s.'},
    repeats: {type: 'integer', minimum: 1, description: 'Imaging frames per position (default 1). Omit for polarimetry.'},
    polarimetry: {type: 'object', properties: hwp, additionalProperties: false, description: 'Supply {} for default polarimetry or omit for imaging.'}
};

function tool(name, description, properties, required = []) {
    return {name, description, inputSchema: {type: 'object', properties, required, additionalProperties: false},
        annotations: {readOnlyHint: true, openWorldHint: false}};
}

const tools = [
    tool('nirc2_minimum_tint', 'Get minimum ITIME and resolved detector dimensions for the NIRC2 200 kHz calculator.', detector),
    tool('nirc2_efficiency', 'Estimate NIRC2 observing efficiency (%) and timing in seconds, including detector, AO and optional HWP overhead. Excludes acquisition and extra LGS overhead.', sequence, ['tint_s'])
];

function validate(schema, args) {
    if (!args || typeof args !== 'object' || Array.isArray(args)) throw Error('Expected an object.');
    const values = {};
    for (const key of Object.keys(args)) {
        if (!Object.hasOwn(schema.properties, key)) throw Error('Unknown input: ' + key);
    }
    for (const [key, field] of Object.entries(schema.properties)) {
        const value = args[key] === undefined ? field.default : args[key];
        if (value === undefined && !schema.required?.includes(key)) continue;
        if (field.type === 'object') {
            values[key] = validate(field, value);
            continue;
        }
        if (field.enum && !field.enum.includes(value)) throw Error(key + ' must be one of ' + field.enum.join(', '));
        if (field.type === 'integer' && !Number.isSafeInteger(value)) throw Error(key + ' must be an integer.');
        if (field.type === 'number' && !Number.isFinite(value)) throw Error(key + ' must be a finite number.');
        if (value < field.minimum || value > field.maximum || value <= field.exclusiveMinimum || (field.multipleOf && value % field.multipleOf !== 0)) {
            throw Error('Invalid ' + key + '. Check the range and step in the tool schema.');
        }
        values[key] = value;
    }
    return values;
}

function calculate(tool, args) {
    const input = validate(tool.inputSchema, args);
    const {model, pairs, x, y = subcPresets[x]} = input;
    const heights = legalHeights(x);
    if (!heights.includes(y)) throw Error('Specify a legal y for x=' + x + ': ' + heights.join(', '));
    const settings = {model, pairs, x, y};
    const minimum_tint_s = minimumTint(settings);
    const result = {...settings, minimum_tint_s};
    if (tool.name === 'nirc2_minimum_tint') return result;

    const {tint_s, coadds, dithers, move_speed, polarimetry} = input;
    if (tint_s < minimum_tint_s) throw Error('Below minimum tint_s of ' + minimum_tint_s + ' s.');
    Object.assign(settings, {tint: tint_s, coadds, dithers, moveSpeed: move_speed, repeats: input.repeats ?? 1});
    if (polarimetry) {
        if (Object.hasOwn(args, 'repeats')) throw Error('Omit repeats when using polarimetry.');
        const {angles, frames_per_angle, cycles, step_s} = polarimetry;
        settings.repeats = angles * cycles * frames_per_angle;
        settings.hwpMoves = dithers * cycles * angles;
        settings.hwpSeconds = step_s;
    }
    const frames = dithers * settings.repeats;
    const terms = timingTerms(settings);
    const time = observingTime(settings);
    if (!Number.isSafeInteger(frames * coadds) || !Number.isSafeInteger(terms.moves) || !Object.values(time).every(Number.isFinite)) {
        throw Error('Sequence too large.');
    }
    return {...result, tint_s, coadds, dithers, polarimetry, frames_per_dither: settings.repeats, frames,
        ao_moves: terms.moves, ao_move_s: terms.moveSeconds, hwp_steps: settings.hwpMoves ?? 0,
        coadd_s: time.coaddSeconds, frame_s: time.frameSeconds, integration_s: time.integration,
        elapsed_s: time.elapsed, detector_overhead_s: time.nirc2Overhead, ao_overhead_s: time.aoOverhead,
        hwp_overhead_s: time.hwpOverhead, efficiency_percent: time.efficiency};
}

const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
function dispatch(method, params) {
    if (method === 'initialize') {
        const version = params?.protocolVersion;
        return {result: {protocolVersion: versions.includes(version) ? version : versions[0],
            capabilities: {tools: {}}, serverInfo: {name: 'nirc2_efficiency', version: '1.0.0'}}};
    }
    if (method === 'ping') return {result: {}};
    if (method === 'tools/list') return {result: {tools}};
    if (method !== 'tools/call') return {error: {code: -32601, message: 'Method not found'}};
    const selected = tools.find(item => item.name === params?.name);
    if (!selected) return {error: {code: -32602, message: 'Unknown tool'}};
    try {
        const data = calculate(selected, params.arguments === undefined ? {} : params.arguments);
        return {result: {structuredContent: data, content: [{type: 'text', text: JSON.stringify(data)}]}};
    } catch (error) {
        return {result: {isError: true, content: [{type: 'text', text: error.message}]}};
    }
}

for await (const line of createInterface({input: process.stdin})) {
    let request;
    try {
        request = JSON.parse(line);
    } catch {
        console.log(JSON.stringify({jsonrpc: '2.0', id: null, error: {code: -32700, message: 'Parse error'}}));
        continue;
    }
    if (request?.jsonrpc !== '2.0' || typeof request.method !== 'string') {
        console.log(JSON.stringify({jsonrpc: '2.0', id: null, error: {code: -32600, message: 'Invalid request'}}));
    } else if (request.id !== undefined) {
        console.log(JSON.stringify({jsonrpc: '2.0', id: request.id, ...dispatch(request.method, request.params)}));
    }
}
