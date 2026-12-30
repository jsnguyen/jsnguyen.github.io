(() => {
    const map = document.querySelector(".system-map");
    const desktop = matchMedia("(min-width: 64rem) and (not (pointer: coarse))");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const canvas = map.querySelector("canvas");
    let render;
    let visible = false;
    let paused = reduced.matches;
    let frame;
    let previous;
    let elapsed = 0;
    let rotation = 0;
    let tilt;
    let drag;
    let moved = false;

    function setup() {
        const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: false });
        if (!gl) return;

        const program = gl.createProgram();
        function attach(type, source) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
            gl.deleteShader(shader);
        }

        // One triangle covers the canvas. Trace each pixel onto the orbital plane.
        attach(gl.VERTEX_SHADER, `#version 300 es
            void main() {
                vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
                gl_Position = vec4(p, 0., 1.);
            }`);
        attach(gl.FRAGMENT_SHADER, `#version 300 es
            precision highp float;
            uniform float time, tilt;
            uniform vec4 state[4]; // position and eccentricity vector in camera axes
            uniform vec4 parameter;
            uniform vec3 colors[4];
            uniform vec3 ink, accent;
            out vec4 color;

            void main() {
                vec2 p = (gl_FragCoord.xy - vec2(240., 144.)) / 240.;
                float approach = .5 - .5 * cos(time * .16);
                float z = 3.6 - 1.35 * approach;
                float s = sin(tilt), c = cos(tilt);

                // Fit and center the projected disk enclosing all four orbits, leaving room for planets.
                float k = z * z - c * c;
                float focal = min(.92 * sqrt(k), .53 * k / (z * s));
                p.y -= focal * s * c / k;
                float y = p.y * z / max(.001, focal * s - p.y * c);
                float x = p.x * (z + y * c) / focal;
                float r = length(vec2(x, y));
                float nearSide = clamp(.5 - .65 * y * c, 0., 1.);
                float width = mix(.9, 2., nearSide);
                float alpha = 0.;
                vec3 tint = accent;
                for (int i = 0; i < 4; i++) {
                    float curve = r + dot(state[i].zw, vec2(x,y)) - parameter[i];
                    float line = abs(curve) / max(fwidth(curve), .0001);
                    float orbit = (1. - smoothstep(.1, width, line)) * mix(.24, .76, nearSide);
                    if (orbit > alpha) tint = mix(accent, colors[i], .55);
                    alpha = max(alpha, orbit);
                }

                for (int i = 0; i < 4; i++) {
                    vec2 pos = state[i].xy;
                    float scale = focal / (z + pos.y * c);
                    vec2 center = scale * pos * vec2(1., s);
                    vec2 uv = (p - center) / (.033 * scale * z / focal);
                    float radius = length(uv);
                    float planet = 1. - smoothstep(.81, 1.12, radius);
                    vec3 normal = vec3(uv, sqrt(max(0., 1. - radius * radius)));
                    vec3 light = normalize(vec3(-pos.x, -pos.y * s, pos.y * c));
                    float shade = .32 + .68 * max(0., dot(normal, light));
                    tint = mix(tint, mix(colors[i] * .74, mix(colors[i], ink, .26), shade), planet);
                    alpha = max(alpha, planet);
                }

                float d = length(p) * z / focal;
                float star = 1. - smoothstep(.037, .052, d);
                float halo = .86 * exp(-d * 12.) + .16 * exp(-d * 4.);
                color = vec4(mix(tint, ink, star), max(alpha, max(star, halo)));
            }`);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
        gl.useProgram(program);
        const time = gl.getUniformLocation(program, "time");

        const advance = createHR8799();
        const yearsPerSecond = 2;
        const state = gl.getUniformLocation(program, "state[0]");
        const parameter = gl.getUniformLocation(program, "parameter");
        const colors = gl.getUniformLocation(program, "colors[0]");
        const pitch = gl.getUniformLocation(program, "tilt");

        // Illustrative colors for e, d, c and b, with darker variants on light paper.
        function updateColors() {
            const light = document.documentElement.dataset.mode === "light";
            gl.uniform3fv(colors, light
                ? [.83,.26,.16, .74,.44,.04, .02,.51,.56, .47,.32,.84]
                : [1,.45,.32, 1,.77,.33, .25,.88,.86, .74,.59,1]);
            for (const [name, element] of [["ink", document.body], ["accent", canvas]]) {
                const rgb = getComputedStyle(element).color.match(/\d+/g);
                gl.uniform3fv(gl.getUniformLocation(program, name), rgb.slice(0, 3).map(v => v / 255));
            }
        }
        updateColors();
        new MutationObserver(() => {
            updateColors();
            update();
        }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode", "data-palette"] });

        return seconds => {
            gl.uniform1f(time, seconds);
            const planets = advance(seconds * yearsPerSecond);
            const extent = Math.max(...planets.map(({p, ex, ey}) => p / (1 - Math.hypot(ex, ey))));
            const c = Math.cos(rotation), s = Math.sin(rotation);
            gl.uniform4fv(state, planets.flatMap(({x, y, ex, ey}) => [
                (c*x - s*y) / extent, (s*x + c*y) / extent,
                c*ex - s*ey, s*ex + c*ey,
            ]));
            gl.uniform4fv(parameter, planets.map(planet => planet.p / extent));
            gl.uniform1f(pitch, elevation());
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        };
    }

    function elevation() {
        return tilt ?? .48 + .12 * Math.cos(elapsed * .16);
    }

    function animate(now) {
        elapsed += Math.min(now - previous, 100) / 1000;
        previous = now;
        render(elapsed);
        frame = requestAnimationFrame(animate);
    }

    function update() {
        cancelAnimationFrame(frame);
        map.hidden = !desktop.matches;
        if (map.hidden) return;
        render ??= setup();
        if (!render) {
            map.hidden = true;
            return;
        }
        map.setAttribute("aria-label", (paused ? "Play" : "Pause") + " HR 8799 flythrough");
        render(elapsed);
        if (visible && !drag && !paused && !document.hidden) {
            previous = performance.now();
            frame = requestAnimationFrame(animate);
        }
    }

    function orient(angle, height) {
        rotation = angle;
        tilt = Math.max(.14, Math.min(Math.PI / 2, height));
        update();
    }

    map.addEventListener("pointerdown", event => {
        if (event.button !== 0 || drag) return;
        map.setPointerCapture(event.pointerId);
        moved = false;
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, rotation, tilt: elevation() };
        update();
    });
    map.addEventListener("pointermove", event => {
        if (event.pointerId !== drag?.id) return;
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        if (!moved && Math.hypot(dx, dy) < 4) return;
        moved = true;
        orient(drag.rotation + dx * Math.PI / map.clientWidth, drag.tilt - dy * 1.6 / map.clientHeight);
    });
    map.addEventListener("lostpointercapture", event => {
        if (event.pointerId !== drag?.id) return;
        drag = null;
        update();
    });
    map.addEventListener("keydown", event => {
        const arrows = { ArrowLeft: [-.15, 0], ArrowRight: [.15, 0], ArrowUp: [0, .08], ArrowDown: [0, -.08] };
        if (!Object.hasOwn(arrows, event.key)) return;
        event.preventDefault();
        const [dx, dy] = arrows[event.key];
        orient(rotation + dx, elevation() + dy);
    });
    map.addEventListener("click", event => {
        if (moved && event.detail) return;
        paused = !paused;
        update();
    });
    reduced.addEventListener("change", () => {
        paused = reduced.matches;
        update();
    });
    desktop.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        update();
    }).observe(map);
    update();
})();
