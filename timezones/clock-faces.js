// Seven segment and nixie tube styles for the clock digits. Remove this file, clock-faces.css and their references to drop them.
const cookieName = 'timezones_clock_face';
const faces = {segment: {make: makeSegment, show: showSegment}, nixie: {make: makeNixie, show: showNixie}};
// Segments run a to g: top, right pair, bottom, left pair, middle.
const lit = {0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg'};
const shapes = {
    a: '10,4 16,-2 44,-2 50,4 44,10 16,10', d: '10,96 16,90 44,90 50,96 44,102 16,102', g: '10,50 16,44 44,44 50,50 44,56 16,56',
    f: '8,6 14,12 14,42 8,48 2,42 2,12', b: '52,6 58,12 58,42 52,48 46,42 46,12', e: '8,52 14,58 14,88 8,94 2,88 2,58', c: '52,52 58,58 58,88 52,94 46,88 46,58'
};
const page = document.documentElement;
const options = document.querySelector('.face-format');

function makeSegment(separator) {
    const cell = document.createElement('span');
    cell.className = separator ? 'segment-colon' : 'segment-digit';
    if (separator) cell.innerHTML = '<svg viewBox="0 -4 20 108"><circle cx="10" cy="30" r="6"/><circle cx="10" cy="70" r="6"/></svg>';
    else cell.innerHTML = '<svg viewBox="0 -4 60 108">' + Object.entries(shapes).map(([name, points]) => `<polygon data-segment="${name}" points="${points}"/>`).join('') + '</svg>';
    return cell;
}

function showSegment(cell, digit) {
    for (const segment of cell.querySelectorAll('polygon')) segment.classList.toggle('lit', lit[digit].includes(segment.dataset.segment));
}

function makeNixie(separator) {
    const cell = document.createElement('span');
    cell.className = separator ? 'nixie-colon' : 'nixie-tube';
    if (!separator) cell.append(document.createElement('b'));
    return cell;
}

function showNixie(cell, digit) {
    cell.firstChild.textContent = digit;
}

function render() {
    const face = faces[page.dataset.clockFace];
    for (const time of document.querySelectorAll('.clock-time')) {
        const text = time.textContent;
        const shape = page.dataset.clockFace + text.replace(/\d/g, '0');
        let display = time.parentElement.querySelector('.clock-face');
        if (!face) {
            display?.remove();
            continue;
        }
        if (display?.dataset.shape !== shape) {
            display?.remove();
            display = document.createElement('span');
            display.className = 'clock-face';
            display.dataset.shape = shape;
            display.setAttribute('aria-hidden', 'true');
            display.append(...Array.from(text, character => face.make(character === ':')));
            time.after(display);
        }
        [...text].forEach((character, index) => {
            const cell = display.children[index];
            if (character === ':' || cell.dataset.digit === character) return;
            cell.dataset.digit = character;
            face.show(cell, character);
        });
    }
}

function setFace(name) {
    if (faces[name]) page.dataset.clockFace = name;
    else delete page.dataset.clockFace;
    render();
}

const saved = document.cookie.split('; ').find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
options.querySelector(`[value="${faces[saved] ? saved : 'normal'}"]`).checked = true;
options.addEventListener('change', event => {
    document.cookie = cookieName + '=' + event.target.value + '; max-age=31536000; path=/; SameSite=Lax';
    setFace(event.target.value);
});
document.querySelector('.reset-defaults').addEventListener('click', () => {
    document.cookie = cookieName + '=; max-age=0; path=/; SameSite=Lax';
});
// The clocks rewrite their text every second, and the faces follow it.
new MutationObserver(changes => {
    if (page.dataset.clockFace && changes.some(({target}) => !target.closest?.('.clock-face'))) render();
}).observe(document.querySelector('main'), {childList: true, subtree: true});
setFace(saved);
