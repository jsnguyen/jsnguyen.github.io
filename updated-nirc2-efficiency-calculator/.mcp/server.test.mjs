import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {minimumTint, observingTime, subcPresets} from '../efficiency.js';

function run(requests) {
    const input = requests.map(request => JSON.stringify({jsonrpc: '2.0', ...request})).join('\n') + '\n';
    const output = execFileSync(process.execPath, [fileURLToPath(new URL('./server.mjs', import.meta.url))], {input, encoding: 'utf8'});
    return output.trim().split('\n').map(line => JSON.parse(line));
}

function call(args, name = 'nirc2_efficiency') {
    return {id: 1, method: 'tools/call', params: {name, arguments: args}};
}

test('initialize, notification, discovery and default imaging', () => {
    const [init, list, reply] = run([
        {id: 0, method: 'initialize', params: {protocolVersion: '2025-06-18'}},
        {method: 'notifications/initialized'}, {id: 2, method: 'tools/list'}, call({tint_s: 10})
    ]);
    assert.equal(init.result.protocolVersion, '2025-06-18');
    assert.deepEqual(list.result.tools.map(t => t.name), ['nirc2_minimum_tint', 'nirc2_efficiency']);
    const data = reply.result.structuredContent;
    assert.deepEqual(JSON.parse(reply.result.content[0].text), data);
    assert.equal(data.minimum_tint_s, 0.17);
    assert.equal(data.integration_s, 100);
    assert.equal(data.elapsed_s, 106.65264384);
});

test('both models match the calculator at minimum ITIME for every preset', () => {
    for (const model of ['updated', 'original']) {
        for (const [width, y] of Object.entries(subcPresets)) {
            const args = {model, x: Number(width), pairs: 4};
            const settings = {...args, y, coadds: 3, dithers: 5, repeats: 2, moveSpeed: 'fast'};
            settings.tint = minimumTint(settings);
            const [minimum, timing] = run([call(args, 'nirc2_minimum_tint'),
                call({...args, tint_s: settings.tint, coadds: 3, dithers: 5, repeats: 2, move_speed: 'fast'})]);
            assert.equal(minimum.result.structuredContent.minimum_tint_s, settings.tint);
            assert.equal(timing.result.structuredContent.efficiency_percent, observingTime(settings).efficiency);
        }
    }
});

test('custom subarray and HWP steps including the first angle', () => {
    const [reply] = run([call({x: 512, y: 256, tint_s: 2, dithers: 3, polarimetry: {cycles: 2, frames_per_angle: 3}})]);
    const data = reply.result.structuredContent;
    assert.equal(data.frames, 72);
    assert.equal(data.hwp_steps, 24);
    assert.equal(data.hwp_overhead_s, 24 * 12.6);
    assert.equal(data.ao_overhead_s, 100);
});

test('reject invalid settings without losing the session', () => {
    const invalid = [{tint_s: 0.169}, {pairs: 5}, {x: 256, y: 256}, {coadds: 0}, {repeats: 1, polarimetry: {}},
        {polarimetry: {cycles: -1}}, {polarimetry: null}, {tint: 1}, {tint_s: '2'}];
    const replies = run([...invalid.map(args => call({tint_s: 2, ...args})), {id: 2, method: 'ping'}]);
    assert.deepEqual(replies.pop().result, {});
    for (const reply of replies) assert.equal(reply.result.isError, true);
});
