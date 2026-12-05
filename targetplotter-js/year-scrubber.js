// Slider below the plot that moves the observing date through the year ahead, starting today.
// Remove this file, year-scrubber.css and their hooks in app.js and index.html to drop it.
const day = 86400000;
const span = 365;
// Month labels closer than this to the end would overflow the slider.
const lastLabel = span - 16;
const dateFormat = new Intl.DateTimeFormat('en-US', {timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'});
const monthFormat = new Intl.DateTimeFormat('en-US', {timeZone: 'UTC', month: 'short'});

function add(parent, tag, className, text = '') {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    parent.append(element);
    return element;
}

// Years below 1000 are partly typed years in the date field.
function parseDate(value) {
    return /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) ? Date.parse(value + 'T00:00:00Z') : NaN;
}

function today() {
    return parseDate(new Date().toISOString().slice(0, 10));
}

export function createYearScrubber(after, dateInput, onChange) {
    const control = document.createElement('div');
    control.className = 'year-scrubber';
    const heading = add(control, 'div', 'year-scrubber-heading');
    const label = add(heading, 'label', '', 'Date');
    label.htmlFor = 'year_scrubber';
    const value = add(heading, 'output', 'year-scrubber-value');
    value.htmlFor = 'year_scrubber';
    const slider = add(control, 'input', '');
    slider.type = 'range';
    slider.id = 'year_scrubber';
    slider.min = 0;
    slider.max = span - 1;
    slider.step = 1;
    const months = add(control, 'div', 'year-scrubber-months');
    months.setAttribute('aria-hidden', 'true');
    after.after(control);

    let start = today();
    let frame = null;

    function drawMonths() {
        months.replaceChildren();
        const first = new Date(start);
        for (let k = 1; k <= 12; k++) {
            const month = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + k, 1);
            const offset = (month - start) / day;
            if (offset > lastLabel) break;
            const date = new Date(month);
            const tick = add(months, 'span', '', date.getUTCMonth() ? monthFormat.format(date) : String(date.getUTCFullYear()));
            tick.style.setProperty('--position', offset / (span - 1));
        }
    }

    function show() {
        value.textContent = dateFormat.format(new Date(start + slider.valueAsNumber * day));
        slider.setAttribute('aria-valuetext', value.textContent);
    }

    // Follow dates typed into the date field, returning to the year from today or starting a new year at the typed date.
    function sync() {
        const date = parseDate(dateInput.value);
        if (!Number.isFinite(date)) {
            value.textContent = '—';
            slider.removeAttribute('aria-valuetext');
            return;
        }
        if (date < start || date >= start + span * day) {
            start = date >= today() && date < today() + span * day ? today() : date;
            drawMonths();
        }
        slider.value = (date - start) / day;
        show();
    }

    slider.addEventListener('input', () => {
        dateInput.value = new Date(start + slider.valueAsNumber * day).toISOString().slice(0, 10);
        show();
        // Replot at most once per frame while dragging.
        if (frame === null) frame = requestAnimationFrame(() => {
            frame = null;
            onChange();
        });
    });
    dateInput.addEventListener('input', sync);

    drawMonths();
    sync();
}
