// Extra scenery and sky for the Keck strip. Remove this file and its hooks in night-strip.js to drop them.
import * as THREE from '../laser-closure-tracker/vendor/three.module.js';

const deg = Math.PI / 180;
const planets = [['Venus', '#fff6d8', 1.3], ['Jupiter', '#ffe9c4', 1.1], ['Mars', '#ff9b6b', 0.9], ['Saturn', '#f2dca0', 0.9]];
// J2000 equatorial to galactic rotation.
const galactic = [[-0.0548755604, -0.8734370902, -0.4838350155], [0.4941094279, -0.44482963, 0.7469822445], [-0.867666149, -0.1980763734, 0.4559837762]];

// Neighbor domes sit on the cinder cones, catwalks ring the Keck domes and clouds billow below the summit.
export function makeScenery(toon, ground, dome, scopes) {
    const group = new THREE.Group();
    const white = toon('#eef1f5');
    const silver = toon('#c3cad4');
    const dark = toon('#3a3f4c');
    const neighbors = [[-190, -260, 'dome', 13], [250, -210, 'dome', 10], [90, -450, 'drum', 16], [-380, 60, 'dome', 9], [420, 120, 'dome', 8]];
    for (const [x, z, kind, size] of neighbors) {
        const building = new THREE.Group();
        if (kind === 'drum') {
            const drum = new THREE.Mesh(new THREE.CylinderGeometry(size, size, size * 2.1, 32), silver);
            drum.position.y = size * 1.05;
            const top = new THREE.Mesh(new THREE.CylinderGeometry(size * 0.92, size, size * 0.4, 32), white);
            top.position.y = size * 2.3;
            building.add(drum, top);
        } else {
            const wall = new THREE.Mesh(new THREE.CylinderGeometry(size, size, size * 0.7, 32), silver);
            wall.position.y = size * 0.35;
            const cap = new THREE.Mesh(new THREE.SphereGeometry(size, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), white);
            cap.position.y = size * 0.7;
            const slit = new THREE.Mesh(new THREE.BoxGeometry(size * 0.28, size * 1.02, size * 0.2), dark);
            slit.position.set(0, size * 1.05, size * 0.55);
            slit.rotation.x = -0.6;
            building.add(wall, cap, slit);
        }
        building.position.set(x, ground(x, z) - 2, z);
        group.add(building);
    }
    for (const scope of scopes) {
        const catwalk = new THREE.Mesh(new THREE.TorusGeometry(dome.radius + 1.2, 0.35, 6, 48).rotateX(Math.PI / 2), silver);
        catwalk.position.y = dome.wall - 1.5;
        const rail = catwalk.clone();
        rail.position.y += 2;
        scope.group.add(catwalk, rail);
    }

    const puff = new THREE.SphereGeometry(1, 16, 10);
    const billows = new THREE.InstancedMesh(puff, new THREE.MeshLambertMaterial({color: '#eef2f8'}), 260);
    const place = new THREE.Object3D();
    for (let i = 0; i < billows.count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const distance = 700 + Math.random() * 2000;
        const size = 50 + Math.random() * 120;
        place.position.set(Math.cos(angle) * distance, -125 + Math.random() * 20, Math.sin(angle) * distance);
        place.scale.set(size * 1.8, size * 0.45, size);
        place.updateMatrix();
        billows.setMatrixAt(i, place.matrix);
    }
    group.add(billows);
    return group;
}

function textSprite(text, color, height) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const context = canvas.getContext('2d');
    context.font = '500 34px "Stack Sans Text", system-ui, sans-serif';
    context.fillStyle = color;
    context.shadowColor = 'rgba(0, 0, 0, 0.6)';
    context.shadowBlur = 6;
    context.fillText(text, 8, 44);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: texture, transparent: true, depthWrite: false}));
    sprite.scale.set(height * 4, height, 1);
    sprite.center.set(0, 0.5);
    return sprite;
}

function dotSprite(color, size) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d');
    const glow = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, '#fff');
    glow.addColorStop(0.25, color);
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, 64, 64);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: texture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending}));
    sprite.scale.setScalar(size);
    return sprite;
}

function makeMilkyWay(stars, distance) {
    const positions = [];
    const sizes = [];
    for (let i = 0; i < 9000; i++) {
        const l = (Math.random() < 0.5 ? THREE.MathUtils.randFloatSpread(360) : gaussian() * 50) * deg;
        const b = gaussian() * (3 + 5 * Math.random()) * deg;
        const g = [Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b)];
        const v = [0, 1, 2].map(k => galactic[0][k] * g[0] + galactic[1][k] * g[1] + galactic[2][k] * g[2]);
        positions.push(...v.map(c => c * distance));
        sizes.push(3 + Math.random() * 6);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
    const {uNight, uPixelRatio} = stars.material.uniforms;
    const band = new THREE.Points(geometry, new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {uNight, uPixelRatio},
        vertexShader: `
            attribute float aSize; uniform float uPixelRatio; uniform float uNight; varying float vAlpha;
            void main() {
                vec4 world = modelMatrix * vec4(position, 1.0);
                gl_Position = projectionMatrix * viewMatrix * world;
                gl_PointSize = aSize * uPixelRatio;
                vAlpha = 0.07 * uNight * smoothstep(0.0, 0.1, normalize(world.xyz).y);
            }`,
        fragmentShader: `
            varying float vAlpha;
            void main() {
                float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)) * vAlpha;
                gl_FragColor = vec4(vec3(0.8, 0.85, 1.0) * a, a);
            }`
    }));
    band.frustumCulled = false;
    band.renderOrder = -1;
    stars.add(band);
}

function gaussian() {
    return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
}

// Planets and a sunset marker, placed on the sky like the moon.
export function makeSkyDetail(stars, distance, {horizon, direction, squeeze}) {
    makeMilkyWay(stars, distance * 0.99);
    const group = new THREE.Group();
    const bodies = planets.map(([name, color, size]) => {
        const dot = new THREE.Group();
        const label = textSprite(name, 'rgba(235, 238, 250, 0.85)', distance * Math.tan(1.8 * deg));
        label.center.set(-0.12, 0.5);
        dot.add(dotSprite(color, distance * Math.tan(size * deg)), label);
        group.add(dot);
        return {name, dot};
    });
    const marker = new THREE.Group();
    marker.add(dotSprite('#ffb26b', distance * Math.tan(1.6 * deg)), textSprite('Sunset', 'rgba(255, 214, 170, 0.95)', distance * Math.tan(2 * deg)));
    marker.children[1].center.set(-0.1, 0.5);
    for (const sprite of marker.children) {
        sprite.material.depthTest = false;
        sprite.renderOrder = 2;
    }
    group.add(marker);

    function update(now, observer, sunsetAz, sunAlt) {
        for (const {name, dot} of bodies) {
            const sky = horizon(name, now, observer);
            dot.position.copy(direction(squeeze(sky.alt), sky.az)).multiplyScalar(distance);
            dot.visible = sky.alt > 0 && sunAlt < -4;
        }
        marker.position.copy(direction(5, sunsetAz)).multiplyScalar(distance);
        marker.visible = sunAlt > -1;
    }
    return {group, update};
}
