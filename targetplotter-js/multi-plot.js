// Targets on the plot: a color per target, a line style per visibility, a legend and a target table.
// Used for one target as well, so the plot looks the same however many targets it shows.
import {panels, panelValue, skyColors} from './plot.js';

export const targetColors = ['#1f6fb4', '#e07020', '#7b4fc4', '#159a8c', '#c8407f', '#8c6a2f', '#4a5a6a', '#a08a00'];
// Indexed by visibility: not visible, vignetted, visible.
const lineStyles = [{width: 1.5, dash: [], alpha: 0.35}, {width: 2, dash: [5, 4], alpha: 1}, {width: 2.25, dash: [], alpha: 1}];
const radians = Math.PI / 180;

// Plane-parallel airmass, sec(z).
export function airmass(alt) {
    return alt > 0 ? 1 / Math.sin(alt * radians) : null;
}

function add(parent, tag, className, text = '') {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    parent.append(element);
    return element;
}

// Canvas swatches are exported with the figure by saveFigure in plot.js.
function lineSwatch(parent, color, style) {
    const canvas = add(parent, 'canvas', 'plot-line-swatch');
    const scale = Math.max(1, window.devicePixelRatio);
    canvas.width = 18 * scale;
    canvas.height = 8 * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    ctx.strokeStyle = color;
    ctx.globalAlpha = style.alpha;
    ctx.lineWidth = style.width;
    ctx.setLineDash(style.dash);
    ctx.beginPath();
    ctx.moveTo(1, 4);
    ctx.lineTo(17, 4);
    ctx.stroke();
}

// Line style and sky keys, also shown on the plot without a target.
export function addStyleKeys(keys, isKeck) {
    for (const [label, visibility] of [['Visible', 2], ['Vignetted', 1], ['Not visible', 0]]) {
        if (visibility === 1 && !isKeck) continue;
        const key = add(keys, 'span', 'plot-key');
        lineSwatch(key, '#4a4f57', lineStyles[visibility]);
        add(key, 'span', 'plot-text', label);
    }
    for (const [label, color] of [['Twilight', skyColors[0]], ['Night', skyColors[1]]]) {
        const key = add(keys, 'span', 'plot-key');
        add(key, 'i', 'plot-swatch').style.backgroundColor = color;
        add(key, 'span', 'plot-text', label);
    }
}

function drawRuns(plot, samples, field, dim) {
    const {ctx} = plot;
    const pixel = ctx.canvas.width / plot.width;
    let style = null;
    let connected = false;
    for (let i = 1; i < samples.length; i++) {
        const prev = samples[i - 1];
        const next = samples[i];
        const a = panelValue(prev, field);
        const b = panelValue(next, field);
        if (a == null || b == null || (field === 'az' && Math.abs(b - a) > 180)) {
            connected = false;
            continue;
        }
        if (prev.visibility !== style) {
            if (style !== null) ctx.stroke();
            style = prev.visibility;
            const line = lineStyles[style];
            ctx.beginPath();
            ctx.lineWidth = line.width * pixel;
            ctx.setLineDash(line.dash.map(length => length * pixel));
            ctx.globalAlpha = line.alpha * dim;
            connected = false;
        }
        if (!connected) ctx.moveTo(plot.valToPos(prev.time, 'x', true), plot.valToPos(a, 'y', true));
        ctx.lineTo(plot.valToPos(next.time, 'x', true), plot.valToPos(b, 'y', true));
        connected = true;
    }
    if (style !== null) ctx.stroke();
}

export function createMultiPlot(targets, isKeck) {
    let plots = [];
    let highlighted = null;
    let section = null;
    const dots = [];
    const rows = [];
    const cells = [];

    function highlight(index) {
        highlighted = index;
        plots.forEach(plot => plot.redraw(false, false));
        rows.forEach((row, k) => row.classList.toggle('is-dimmed', index !== null && k !== index));
    }

    function showNights() {
        targets.forEach((target, k) => {
            const maxAlt = Math.max(...target.night.samples.map(sample => sample.alt));
            cells[k].maxAlt.textContent = maxAlt.toFixed(1) + '°';
            cells[k].visible.textContent = target.night.visibleHours.toFixed(1) + ' h';
        });
    }

    function hoverable(element, index) {
        element.addEventListener('pointerenter', () => highlight(index));
        element.addEventListener('pointerleave', () => highlight(null));
    }

    return {
        values(field) {
            return targets.flatMap(target => target.night.samples.map(row => panelValue(row, field)));
        },
        draw(plot, field) {
            const {ctx, bbox} = plot;
            ctx.save();
            ctx.beginPath();
            ctx.rect(bbox.left, bbox.top, bbox.width, bbox.height);
            ctx.clip();
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            // The current target is drawn last, on top.
            for (let k = targets.length - 1; k >= 0; k--) {
                ctx.strokeStyle = targetColors[k];
                drawRuns(plot, targets[k].night.samples, field, highlighted === null || highlighted === k ? 1 : 0.2);
            }
            ctx.restore();
        },
        addKeys(keys) {
            targets.forEach((target, k) => {
                const key = add(keys, 'span', 'plot-key plot-target-key');
                lineSwatch(key, targetColors[k], lineStyles[2]);
                add(key, 'span', 'plot-text', target.name);
                hoverable(key, k);
            });
            add(keys, 'span', 'plot-key-break');
            addStyleKeys(keys, isKeck);
        },
        attach(panelPlots, cursors, readout) {
            plots = panelPlots;
            for (const cursor of cursors) {
                cursor.querySelector('.plot-dot').style.backgroundColor = targetColors[0];
                dots.push(targets.slice(1).map((target, k) => {
                    const dot = add(cursor, 'i', 'plot-dot');
                    dot.style.backgroundColor = targetColors[k + 1];
                    return dot;
                }));
            }
            section = document.createElement('div');
            section.className = 'plot-targets';
            readout.after(section);
            const table = add(section, 'table', 'plot-targets-table');
            const head = add(add(table, 'thead', ''), 'tr', '');
            for (const label of ['Target', 'Alt', 'Airmass', 'Max alt', 'Visible']) add(head, 'th', '', label);
            const body = add(table, 'tbody', '');
            targets.forEach((target, k) => {
                const row = add(body, 'tr', '');
                const name = add(add(row, 'td', ''), 'div', 'plot-target-name');
                add(name, 'i', '').style.backgroundColor = targetColors[k];
                add(name, 'span', '', target.name).title = target.name;
                cells.push({alt: add(row, 'td', '', '—'), airmass: add(row, 'td', '', '—'), maxAlt: add(row, 'td', ''), visible: add(row, 'td', '')});
                rows.push(row);
                hoverable(row, k);
            });
            showNights();
        },
        setNights(nights) {
            targets.forEach((target, k) => target.night = nights[k]);
            showNights();
        },
        show(row) {
            targets.forEach((target, k) => {
                const sample = row && (k === 0 ? row : target.night.sampleAt(row.time));
                const value = sample && airmass(sample.alt);
                cells[k].alt.textContent = sample ? sample.alt.toFixed(1) + '°' : '—';
                cells[k].airmass.textContent = value ? value.toFixed(2) : '—';
                if (k === 0) return;
                plots.forEach((plot, i) => {
                    const dot = dots[i][k - 1];
                    const y = sample && panelValue(sample, panels[i][0]);
                    dot.hidden = y == null || y < plot.scales.y.min || y > plot.scales.y.max;
                    if (!dot.hidden) dot.style.top = plot.valToPos(y, 'y') + 'px';
                });
            });
        },
        destroy() {
            section?.remove();
        }
    };
}
