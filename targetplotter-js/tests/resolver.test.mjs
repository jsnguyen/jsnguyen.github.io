import assert from 'node:assert/strict';
import test from 'node:test';
import {fetchCoordinates} from '../resolver.js';

test('MAST receives a single encoded name and returns RA in degrees', async t => {
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({resolvedCoordinate: [{ra: 270, decl: -21.5}]}));
    const result = await fetchCoordinates('BD+30 397', new AbortController().signal);
    assert.deepEqual(result, {ra: 18, dec: -21.5});
    assert.equal(fetch.mock.callCount(), 1);
    const url = new URL(fetch.mock.calls[0].arguments[0]);
    assert.equal(url.hostname, 'mastresolver.stsci.edu');
    assert.equal(url.searchParams.get('name'), 'BD+30 397');
});

test('a stalled primary moves to another host and parses only the J2000 position', async t => {
    const hosts = [];
    t.mock.method(globalThis, 'fetch', async (url, {signal}) => {
        hosts.push(new URL(url).hostname);
        if (hosts.length === 1) return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
        return new Response('%J.E [3.51 2.81 90]\n%J 90.00 +0.25 = 06:00:00 +00:15:00');
    });
    const result = await fetchCoordinates('Test', new AbortController().signal);
    assert.deepEqual(result, {ra: 6, dec: 0.25});
    assert.deepEqual(hosts, ['mastresolver.stsci.edu', 'vizier.idia.ac.za']);
});

test('invalid results and HTTP errors fall through without inventing zero coordinates', async t => {
    const responses = [
        Response.json({resolvedCoordinate: [{ra: null, decl: 0}]}),
        new Response('Unavailable', {status: 503}),
        new Response('%J 0.0 -90.0')
    ];
    t.mock.method(globalThis, 'fetch', async () => responses.shift());
    assert.deepEqual(await fetchCoordinates('Test', new AbortController().signal), {ra: 0, dec: -90});
});

test('no match, an out-of-range position and a network failure leave the target unresolved', async t => {
    const responses = [Response.json({resolvedCoordinate: []}), new Response('%J 360 +91'), Response.error()];
    t.mock.method(globalThis, 'fetch', async () => responses.shift());
    await assert.rejects(fetchCoordinates('Test', new AbortController().signal), /Could not resolve/);
});

test('changing targets cancels the lookup without trying another provider', async t => {
    const controller = new AbortController();
    const fetch = t.mock.method(globalThis, 'fetch', async (url, {signal}) => {
        controller.abort();
        signal.throwIfAborted();
    });
    await assert.rejects(fetchCoordinates('Test', controller.signal), {name: 'AbortError'});
    assert.equal(fetch.mock.callCount(), 1);
});
