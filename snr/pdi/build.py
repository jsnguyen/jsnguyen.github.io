"""Offline SPHERE/IRDIS reduction. Usage: python build.py folder [target ...]. Use ESO SPHER.*.fits[.Z] files."""
import csv
import io
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from astropy.io import fits
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates, median_filter


def read(path):
    with path.open('rb') as stream:
        if stream.read(2) == b'\x1f\x9d':
            path = io.BytesIO(subprocess.check_output(['gzip', '-dc', path]))
    return fits.getdata(path, header=True)


def register(frame, header, centers, sky, x, y):
    # Beam centers measured from the four satellite spots in the OBJECT,CENTER exposure.
    offset = np.array([header['ESO INS1 DITH POSX'], header['ESO INS1 DITH POSY']])
    beams = []
    for cx, cy in centers + offset:
        i, j = round(cy), round(cx)
        roi = (slice(i - 145, i + 146), slice(j - 145, j + 146))
        image = frame[roi] - sky[roi]
        hot = sky[roi] > np.median(sky[roi]) + 200
        local = median_filter(image, 3)
        bad = hot | (abs(image - local) > np.maximum(150, abs(local) * 0.4))
        image = np.where(bad, local, image)
        image -= np.median(image[:20])
        # Correct the IRDIS vertical anamorphism before derotation.
        beams.append(map_coordinates(image, [y / 1.006 + 145 + cy - i, x + 145 + cx - j], order=3))
    left, right = beams
    parang = (header['ESO TEL PARANG START'] + header['ESO TEL PARANG END']) / 2
    return left - right, left + right, parang


def double_difference(first, second, x, y, reference):
    d1, i1, pa1 = first
    d2, i2, pa2 = second
    signal = (d1 - d2) / 2
    intensity = (i1 + i2) / 2
    signal -= intensity * signal[reference].sum() / intensity[reference].sum()
    # Pupil tracking, IRDIS pupil offset and approximate true north correction.
    angle = np.deg2rad((pa1 + pa2) / 2 + 135.99 - 1.75)
    u = x * np.cos(angle) + y * np.sin(angle)
    v = y * np.cos(angle) - x * np.sin(angle)
    return map_coordinates(signal, [v + 135, u + 135], order=3)


def build(raw, target, date, program, center_id, sky_id, centers, count, half, mask, annulus, gain, width, start=None):
    folder = Path(__file__).parent / target
    centers = np.array(centers)
    files = sorted(p for p in raw.glob(f'SPHER.{date}T*.fits*') if p.suffix in ('.fits', '.Z'))
    sky_path = next(p for p in files if sky_id in p.name)
    sky, sky_header = read(sky_path)
    sky = sky.mean(axis=0)
    y, x = np.mgrid[-135:136, -135:136]
    radius = np.hypot(x, y)
    reference = (radius > 12) & (radius < 55)
    region = (radius >= annulus[0]) & (radius < annulus[1])
    phase = -np.exp(-2j * np.arctan2(-x, y))
    side = 2 * half + 1
    sprite = Image.new('L', (side * 5, side * ((2 * count + 4) // 5)))
    cycle, steps, manifest = [], [], []
    total = np.zeros_like(phase)
    elapsed = 0
    for path in files:
        if start and path.name < f'SPHER.{date}T{start}':
            continue
        cube, header = read(path)
        if header['ESO DPR TYPE'] != 'OBJECT' or header['ESO OBS PROG ID'] != program:
            continue
        assert header['ESO INS4 COMB ROT'] == 'PUPIL'
        state = header['ESO INS4 DROT3 POSANG']
        assert state == [80.29, 170.29, 125.29, 215.29][len(cycle)]
        dit = header['ESO DET SEQ1 DIT']
        seconds = int(dit * len(cube))
        if cycle:
            assert seconds == manifest[-1][3]
        background = sky * (dit / sky_header['ESO DET SEQ1 DIT'])
        cycle.append(register(cube.mean(axis=0), header, centers, background, x, y))
        manifest.append([header['ARCFILE'], len(steps) + 1, state, seconds, cycle[-1][2], header['MJD-OBS']])
        if len(cycle) < 4:
            continue
        q = double_difference(cycle[0], cycle[1], x, y, reference)
        u = double_difference(cycle[2], cycle[3], x, y, reference)
        total += (q + 1j * u) * phase * seconds
        elapsed += 4 * seconds
        polar = gaussian_filter(total * 4 / elapsed, 1.25)
        ratio = polar.real[region].mean() / polar.imag[region].std()
        rate = (manifest[-1][4] - manifest[-3][4]) / ((manifest[-1][5] - manifest[-3][5]) * 1440)
        steps.append(dict(count=len(steps) + 1, seconds=elapsed, rotation=round(manifest[-1][4] - manifest[0][4], 2),
                          rate=round(rate, 2), values=[round(float(ratio), 2)]))
        for channel, image in enumerate([polar.real, polar.imag]):
            display = np.clip(58 + gain * np.arcsinh(image / width), 0, 255)
            display[(radius < mask) | (radius > 130)] = 0
            crop = slice(135 - half, 136 + half)
            tile = Image.fromarray(display[crop, crop][::-1].astype('uint8'))
            index = channel * count + len(steps) - 1
            sprite.paste(tile, (index % 5 * side, index // 5 * side))
        cycle.clear()

    assert len(steps) == count and not cycle
    folder.mkdir(exist_ok=True)
    sprite.save(folder / 'stacks.webp', quality=96)
    data = dict(side=side, steps=steps, center=f'SPHER.{date}T{center_id}', sky=sky_header['ARCFILE'])
    (folder / 'sequence.json').write_text(json.dumps(data, indent=2) + '\n')
    with (folder / 'frames.csv').open('w') as stream:
        writer = csv.writer(stream, lineterminator='\n')
        writer.writerow(['archive_file', 'cycle', 'drot3_posang_deg', 'seconds', 'parallactic_deg', 'mjd_start'])
        writer.writerows(manifest)


sequences = {
    'hr4796': dict(date='2021-04-08', program='0104.C-0436(B)', center_id='03:25:28.877', sky_id='04:41:37.685',
                   centers=[[477.603, 523.285], [1504.082, 513.575]], count=8, half=120, mask=14, annulus=(74, 91), gain=58, width=15),
    'hd169142': dict(date='2021-09-06', program='105.209E.001', center_id='02:37:41.233', sky_id='04:34:55.359',
                     centers=[[475.671, 532.783], [1502.731, 523.521]], count=32, half=80, mask=10, annulus=(34.01, 46), gain=36, width=3.5),
    'v1094sco': dict(date='2021-09-06', program='0103.C-0470(A)', start='00:57:14.480', center_id='02:05:14.496', sky_id='02:06:53.843',
                     centers=[[474.099, 525.450], [1500.444, 517.377]], count=28, half=68, mask=14, annulus=(18, 42), gain=60, width=4.5),
    'hd191089': dict(date='2021-07-21', program='105.20GP.001', center_id='07:46:08.323', sky_id='08:54:10.599',
                     centers=[[477.047, 520.737], [1503.686, 511.462]], count=24, half=95, mask=14, annulus=(38, 80), gain=60, width=4.5),
}


if __name__ == '__main__':
    for name in sys.argv[2:] or ('hr4796', 'hd169142'):
        build(Path(sys.argv[1]), name, **sequences[name])
