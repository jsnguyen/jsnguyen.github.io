"""Offline only. Run with the AIR 2023-08-01 LOCI-NOD hr8799_registered.fits path."""
import csv
import json
import sys
from pathlib import Path

import numpy as np
from astropy.io import fits
from PIL import Image
from scipy.ndimage import gaussian_filter, rotate


def stack(cube, angles, components, noise_region):
    # Fit each prefix separately so the ADI reference never sees a later exposure.
    matrix = cube.reshape(len(cube), -1)
    matrix = matrix - matrix.mean(axis=0)
    basis = np.linalg.eigh(matrix @ matrix.T)[1][:, -components:]
    residuals = (matrix - basis @ (basis.T @ matrix)).reshape(cube.shape)
    weights = 1 / residuals[:, noise_region].var(axis=1)
    aligned = [rotate(frame, -angle, reshape=False, order=1) for frame, angle in zip(residuals, angles)]
    return np.average(aligned, axis=0, weights=weights)


def build(path):
    folder = Path(__file__).parent
    with (folder / 'frames.csv').open() as stream:
        rows = list(csv.DictReader(stream))
    angles = np.array([float(row['north_angle_deg']) for row in rows])
    utc = np.array([float(row['koaid'][12:-5]) for row in rows])
    integration = np.cumsum([int(row['nominal_seconds']) for row in rows])
    frames = fits.getdata(path).astype('f')
    assert frames.shape == (237, 401, 401) and len(rows) == len(frames)
    y, x = np.mgrid[-200:201, -200:201]
    radius = np.hypot(x, y)
    filtered = gaussian_filter(frames, (0, 2.8, 2.8)) - gaussian_filter(frames, (0, 10, 10))
    filtered[:, radius < 24] = 0
    # whereistheplanet, 2023-08-01 12:45 UT, east left and north up, 9.942 mas/pixel.
    positions = {'b': [-164, 54], 'c': [29, 91], 'd': [61, -35], 'e': [23, 33]}
    sprite = Image.new('L', (401 * 5, 401 * 8))
    steps = []
    for j in range(40):
        n = min(6 * (j + 1), len(frames))
        components = max(1, round(n / 12))
        image = stack(filtered[:n], angles[:n], components, (radius > 55) & (radius < 170))
        values = []
        for px, py in positions.values():
            annulus = (abs(radius - np.hypot(px, py)) < 5) & (np.hypot(x - px, y - py) > 14)
            local = image[annulus]
            values.append(round(float((image[200 + py, 200 + px] - np.median(local)) / local.std()), 2))
        display = np.clip(75 + 90 * np.arcsinh(image / 0.25), 0, 255)
        display[(radius < 25) | (radius > 196)] = 0
        sprite.paste(Image.fromarray(display[::-1].astype('uint8')), ((j % 5) * 401, (j // 5) * 401))
        rate = (angles[n - 1] - angles[n - 3]) * 60 / (utc[n - 1] - utc[n - 3])
        steps.append(dict(count=n, seconds=int(integration[n - 1]), rotation=round(angles[n - 1] - angles[0], 2),
                          rate=round(rate, 2), components=components, values=values))
    sprite.save(folder / 'stacks.webp', quality=95)
    (folder / 'sequence.json').write_text(json.dumps(dict(positions=positions, steps=steps), indent=2) + '\n')


if __name__ == '__main__':
    build(sys.argv[1])
