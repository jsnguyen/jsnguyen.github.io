// NIRC2 Observer's Manual, Table 2.1. Wavelength and width in microns,
// narrow camera, open pupil. The last column is the assumed coadd time.
const filters = {
    J: [1.248, 0.163, 25.35, 14.9, 15],
    H: [1.633, 0.296, 25.44, 13.6, 15],
    K: [2.196, 0.336, 24.63, 12.6, 15],
    Ks: [2.146, 0.311, 24.53, 12.2, 15],
    Kp: [2.124, 0.351, 24.74, 12.2, 15],
    Lp: [3.776, 0.700, 23.2, 2.91, 0.2],
    Ms: [4.670, 0.241, 21.2, -0.12, 0.1]
};

export function instrument(band, reads) {
    const [wavelength, width, zero, sky, exposure] = filters[band];
    const background = 4 * 0.009942 ** 2 * 10 ** (0.4 * (zero - sky));
    const readNoise = 38 * Math.sqrt(2 / reads);
    const variance = background + readNoise ** 2 / exposure;
    const response = 10 ** (0.4 * (zero - filters.H[2]));
    const fwhm = 1.03 * wavelength * 1e-6 / 10 * 206265000;
    return { wavelength, width, exposure, response, fwhm, readNoise, background, variance };
}

// Hour angle measured in sidereal hours, elapsed time in solar minutes.
// Unwrap relative to transit so the ±180° crossing does not create a jump.
export function track(declination, start) {
    const rad = Math.PI / 180;
    const lat = 19.826 * rad;
    const dec = declination * rad;
    function angle(minute) {
        const h = (start + minute * 1.00273791 / 60) * 15 * rad;
        const q = Math.atan2(Math.sin(h), Math.tan(lat) * Math.cos(dec) - Math.sin(dec) * Math.cos(h));
        return dec > lat && q < 0 ? q + 2 * Math.PI : q;
    }
    const origin = angle(0);
    return Array.from({ length: 60 }, (_, i) => ({
        angle: angle(i + 0.5) - origin,
        rotation: (angle(i + 1) - origin) / rad,
        rate: (angle(i + 1) - angle(i)) / rad
    }));
}
