"""Build the July 2010 movie from KOA NIRC2 n0001–n0072 in the supplied directory."""
import csv
import json
import sys
from pathlib import Path

import numpy as np
from astropy.io import fits
from PIL import Image
from scipy import ndimage
from scipy.optimize import least_squares


def register(raw, sky, number):
    image = raw - sky * (np.median(raw) / np.median(sky))
    image = image[180:640, 273:733]
    image -= np.median(image, axis=0)
    image -= np.median(image, axis=1)[:, None]
    local = ndimage.median_filter(image, 3)
    image = np.where(abs(image - local) > 3000, local, image)

    # Fit the attenuated core under corona400. The centroid drifts during each nod.
    core = image[216:245, 216:245]
    v, u = np.mgrid[-14:15, -14:15]

    def residual(params):
        dx, dy, amplitude, background = params
        model = background + amplitude * np.exp(-((u - dx) ** 2 + (v - dy) ** 2) / 22)
        return (model - core).ravel()

    guess = (number - 6) * 0.14 if number < 33 else (41 - number) * 0.19
    dx, dy, amplitude, _ = least_squares(residual, [0, guess, 15000, 2000], loss='soft_l1', f_scale=1000).x
    assert amplitude > 7000 and np.hypot(dx, dy) < 9
    y, x = np.mgrid[-200:201, -200:201]
    return ndimage.map_coordinates(image, [y + 230 + dy, x + 230 + dx], order=3)


def north_angle(header):
    # HA is in degrees in this sequence. Approximate midpoint of 50 CDS coadds.
    ha = np.deg2rad(header['HA'])
    dec = np.deg2rad(header['DEC'])

    def parallactic(h):
        return np.arctan2(np.sin(h), np.tan(np.deg2rad(19.826)) * np.cos(dec) - np.sin(dec) * np.cos(h))

    drift = parallactic(ha + np.deg2rad(17 / 240)) - parallactic(ha)
    return header['PARANTEL'] + header['ROTPOSN'] - header['INSTANGL'] - 0.252 + np.rad2deg(drift)


def stack(cube, angles, components, noise_region):
    matrix = cube.reshape(len(cube), -1)
    matrix = matrix - matrix.mean(axis=0)
    basis = np.linalg.eigh(matrix @ matrix.T)[1][:, -components:]
    residuals = (matrix - basis @ (basis.T @ matrix)).reshape(cube.shape)
    weights = 1 / residuals[:, noise_region].var(axis=1)
    aligned = [ndimage.rotate(frame, -angle, reshape=False, order=1) for frame, angle in zip(residuals, angles)]
    return np.average(aligned, axis=0, weights=weights)


def build(path):
    folder = Path(__file__).parent
    sky = np.median([fits.getdata(path / f'n{i:04}.fits') for i in (70, 71, 72)], axis=0)
    # 33–37 lack a usable on-mask core during the transit interruption.
    numbers = [*range(1, 33), *range(38, 70)]
    headers, frames = [], []
    for number in numbers:
        raw, header = fits.getdata(path / f'n{number:04}.fits', header=True)
        assert header['TARGNAME'] == 'HR8799' and header['FILTER'].startswith('Lp')
        assert header['ITIME'] * header['COADDS'] == 25 and header['KOAID'].startswith('N2.20100721.')
        frames.append(register(raw, sky, number))
        headers.append(header)

    angles = np.rad2deg(np.unwrap(np.deg2rad([north_angle(h) for h in headers])))
    utc = np.array([int(h['KOAID'][12:-5]) for h in headers])
    with (folder / 'frames.csv').open('w') as stream:
        writer = csv.writer(stream, lineterminator='\n')
        writer.writerow(['koaid', 'frame', 'nominal_seconds', 'north_angle_deg'])
        for h, number, angle in zip(headers, numbers, angles):
            writer.writerow([h['KOAID'], number, 25, round(angle, 5)])

    cube = np.array(frames, dtype='f')
    filtered = ndimage.gaussian_filter(cube, (0, 2, 2)) - ndimage.gaussian_filter(cube, (0, 9, 9))
    y, x = np.mgrid[-200:201, -200:201]
    radius = np.hypot(x, y)
    filtered[:, radius < 23] = 0
    # whereistheplanet, 2010-07-21 13:35 UT, east left and north up, 9.952 mas/pixel.
    positions = {'b': [-154, 78], 'c': [62, 73], 'd': [26, -58], 'e': [33, -17]}
    sprite = Image.new('L', (401 * 5, 401 * 12))
    steps = []
    for j, n in enumerate(range(5, len(cube) + 1)):
        components = max(1, round(n / 11))
        image = stack(filtered[:n], angles[:n], components, (radius > 40) & (radius < 160))
        values = []
        for px, py in positions.values():
            annulus = (abs(radius - np.hypot(px, py)) < 5) & (np.hypot(x - px, y - py) > 14)
            local = image[annulus]
            values.append(round(float((image[200 + py, 200 + px] - np.median(local)) / local.std()), 2))
        display = np.clip(60 + 73 * np.arcsinh(image / 36), 0, 255)
        display[(radius < 23) | (radius > 196)] = 0
        sprite.paste(Image.fromarray(display[::-1].astype('uint8')), ((j % 5) * 401, (j // 5) * 401))
        rate = (angles[n - 1] - angles[n - 3]) * 60 / (utc[n - 1] - utc[n - 3])
        steps.append(dict(count=n, seconds=n * 25, rotation=round(angles[n - 1] - angles[0], 2),
                          rate=round(rate, 2), components=components, values=values))
    sprite.save(folder / 'stacks.webp', quality=95)
    (folder / 'sequence.json').write_text(json.dumps(dict(positions=positions, steps=steps), indent=2) + '\n')


if __name__ == '__main__':
    build(Path(sys.argv[1]))
