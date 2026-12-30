// Goździewski & Migaszewski (2020), ApJL 902 L40, Table 1, best fit at 1998.829.
// https://gozdziewski.prac.umk.pl/lib/exe/fetch.php?media=main%3Aapjl_902_l40.pdf#page=3
// Coplanar, astrocentric elements. The viewer controls the plane's sky orientation.
function createHR8799() {
    const elements = [
        // mass (Jupiter), a (au), eccentricity, argument of pericenter and mean anomaly (degrees)
        [7.34688506, 16.21068245, .14421803, 111.05649395, -23.88996589], // e
        [8.97059370, 26.59727940, .11377309,  28.35795849,  60.75229572], // d
        [7.78986828, 41.27484337, .05273512,  92.75709369, 144.93313134], // c
        [5.85290522, 71.42244964, .01587597,  41.35621703, -47.73005711], // b
    ];
    const G = 39.47692641; // au³ / (solar mass · Julian year²)
    const star = { mu: G * 1.52, x: 0, y: 0, vx: 0, vy: 0 };
    const radians = Math.PI / 180;
    const planets = elements.map(([mass, a, e, omega, anomaly]) => {
        const mu = G * mass / 1047.3486;
        const M = anomaly * radians;
        let E = M;
        for (let i = 0; i < 5; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
        const speed = Math.sqrt((star.mu + mu) / a) / (1 - e * Math.cos(E));
        const b = Math.sqrt(1 - e * e);
        const x = a * (Math.cos(E) - e), y = a * b * Math.sin(E);
        const vx = -speed * Math.sin(E), vy = speed * b * Math.cos(E);
        const c = Math.cos(omega * radians), s = Math.sin(omega * radians);
        return { mu, x: c*x - s*y, y: s*x + c*y, vx: c*vx - s*vy, vy: s*vx + c*vy };
    });
    const bodies = [star, ...planets];
    // Remove bulk velocity to keep the system near the origin.
    const total = bodies.reduce((sum, body) => sum + body.mu, 0);
    for (const key of ["vx", "vy"]) {
        const drift = bodies.reduce((sum, body) => sum + body.mu * body[key], 0) / total;
        for (const body of bodies) body[key] -= drift;
    }

    function accelerate() {
        for (const body of bodies) body.ax = body.ay = 0;
        for (let i = 0; i < bodies.length; i++) {
            const a = bodies[i];
            for (let j = i + 1; j < bodies.length; j++) {
                const b = bodies[j];
                const dx = b.x - a.x, dy = b.y - a.y;
                const r2 = dx * dx + dy * dy;
                const factor = 1 / (r2 * Math.sqrt(r2));
                a.ax += b.mu * dx * factor;
                a.ay += b.mu * dy * factor;
                b.ax -= a.mu * dx * factor;
                b.ay -= a.mu * dy * factor;
            }
        }
    }

    // Fixed-step velocity Verlet, independent of display refresh rate.
    const step = .01;
    let steps = 0;
    accelerate();
    return function advance(years) {
        while (steps < Math.floor(years / step)) {
            for (const body of bodies) {
                body.vx += .5 * step * body.ax;
                body.vy += .5 * step * body.ay;
                body.x += step * body.vx;
                body.y += step * body.vy;
            }
            accelerate();
            for (const body of bodies) {
                body.vx += .5 * step * body.ax;
                body.vy += .5 * step * body.ay;
            }
            steps++;
        }

        // Instantaneous conic: |r| + eccentricity vector · r = semilatus rectum.
        return planets.map(body => {
            const x = body.x - star.x, y = body.y - star.y;
            const vx = body.vx - star.vx, vy = body.vy - star.vy;
            const r = Math.hypot(x, y);
            const h = x * vy - y * vx;
            const factor = h / (star.mu + body.mu);
            return { x, y, ex: vy * factor - x / r, ey: -vx * factor - y / r, p: h * factor };
        });
    };
}
