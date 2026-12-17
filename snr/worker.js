import { simulate } from './model.js';
import { residuals } from './residuals.js';

self.onmessage = ({ data }) => {
    const { target, mode, setting, optics, path, refresh } = data;
    const model = simulate(target, mode, setting, optics, path);
    const noise = refresh ? residuals(mode, path, optics) : null;
    const buffers = model.map(frame => frame.buffer);
    if (noise) for (const frame of noise) buffers.push(frame.ao.buffer, frame.sky.buffer);
    self.postMessage({ model, noise }, buffers);
};
