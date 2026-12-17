const cache = new Map();

export const observations = {
    lp: { title: 'HR 8799 · L′', folder: 'hr8799/lp', scale: 9.952 },
    ms: { title: 'HR 8799 · Ms', folder: 'hr8799', scale: 9.942 },
    hd191089: { title: 'HD 191089 · H', folder: 'pdi/hd191089', scale: 12.25, pdi: true },
    v1094sco: { title: 'V1094 Sco · Ks', folder: 'pdi/v1094sco', scale: 12.25, pdi: true },
    hd169142: { title: 'HD 169142 · Ks', folder: 'pdi/hd169142', scale: 12.25, pdi: true },
    hr4796: { title: 'HR 4796 A · J', folder: 'pdi/hr4796', scale: 12.25, pdi: true }
};

export async function loadObservation(series) {
    if (cache.has(series)) return cache.get(series);
    const { folder } = observations[series];
    const sprite = new Image();
    sprite.src = folder + '/stacks.webp';
    const response = await fetch(folder + '/sequence.json');
    if (!response.ok) throw new Error('Sequence unavailable');
    const data = await response.json();
    await sprite.decode();
    const observation = { ...observations[series], side: 401, ...data, sprite };
    observation.labels = observation.pdi ? ['Mean Qφ / Uφ scatter'] : Object.keys(data.positions);
    cache.set(series, observation);
    return observation;
}

export function duration(seconds) {
    const remainder = seconds % 60;
    return Math.floor(seconds / 60) + ' min' + (remainder ? ' ' + remainder + ' s' : '');
}

export function showStack(observation, index, palette, colors) {
    const context = document.getElementById('observed').getContext('2d', { willReadFrequently: true });
    const step = observation.steps[index];
    const { side, pdi, steps } = observation;
    const channel = document.getElementById('stokes').value;
    const tile = pdi && channel === 'Uφ' ? index + steps.length : index;
    if (pdi) document.getElementById('product').textContent = observation.title + ' · ' + channel;
    context.drawImage(observation.sprite, tile % 5 * side, Math.floor(tile / 5) * side, side, side, 0, 0, 401, 401);
    const image = context.getImageData(0, 0, 401, 401);
    for (let i = 0; i < image.data.length; i += 4) image.data.set(palette[image.data[i]], i);
    context.putImageData(image, 0, 0);
    if (!pdi && document.getElementById('predicted').checked) {
        Object.entries(observation.positions).forEach(([name, [x, y]], i) => {
            context.beginPath();
            context.arc(200.5 + x, 200.5 - y, 11, 0, 2 * Math.PI);
            context.lineWidth = 1.5;
            context.strokeStyle = colors[i];
            context.stroke();
            context.fillStyle = colors[i];
            context.font = 'bold 14px system-ui';
            context.fillText(name, 211 + x, 190 - y);
        });
    }
    document.getElementById('elapsed').textContent = duration(step.seconds);
    const progress = step.count + ' / ' + steps.at(-1).count;
    document.getElementById('progress').textContent = pdi
        ? progress + ' cycles · ' + step.count * 4 + ' science files'
        : progress + ' frames · ' + step.components + ' PCA component' + (step.components === 1 ? '' : 's');
    document.getElementById('hint').textContent = `${step.rotation.toFixed(1)}° rotation · ${step.rate.toFixed(2)}°/min`;
}
