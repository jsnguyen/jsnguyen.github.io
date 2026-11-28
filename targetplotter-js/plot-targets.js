// Checkboxes on the History and Starlist rows that add targets to the plot beside the current one.
// Remove this file, plot-targets.css and their hooks in app.js to plot one target at a time.
const storageKey = 'targetplotter-js.plotTargets';
const limit = 7;

function validTarget(target) {
    return target && [target.name, target.ra, target.dec].every(value => typeof value === 'string' && value.trim());
}

export function createPlotTargets(lists, onChange) {
    let storage;
    try {
        storage = window.localStorage;
    } catch {
        // Storage can be disabled; keep the selection for this page session.
    }
    let selected = readStored();
    let main = '';

    function readStored() {
        try {
            const stored = JSON.parse(storage?.getItem(storageKey) ?? '[]');
            return Array.isArray(stored) ? stored.filter(validTarget) : [];
        } catch {
            return [];
        }
    }

    function save() {
        try {
            storage?.setItem(storageKey, JSON.stringify(selected));
        } catch {
            // A full or disabled storage keeps the selection for this page session.
        }
    }

    function rows() {
        return lists.flatMap(list => Array.from(list.children)).filter(row => row.dataset.name);
    }

    function others() {
        return selected.filter(target => target.name !== main);
    }

    function toggle(row, checked) {
        const {name, ra, dec} = row.dataset;
        selected = selected.filter(target => target.name !== name);
        if (checked) selected.push({name, ra, dec});
        save();
        sync();
        onChange();
    }

    // Returns whether targets missing from both lists were dropped from the selection.
    function sync() {
        const present = new Set(rows().map(row => row.dataset.name));
        const kept = selected.filter(target => present.has(target.name));
        const changed = kept.length !== selected.length;
        if (changed) {
            selected = kept;
            save();
        }
        const full = others().length >= limit;
        for (const row of rows()) {
            let box = row.querySelector('.plot-target-toggle');
            if (!box) {
                box = document.createElement('input');
                box.type = 'checkbox';
                box.className = 'plot-target-toggle';
                box.setAttribute('aria-label', `Plot ${row.dataset.name}`);
                box.addEventListener('change', () => toggle(row, box.checked));
                row.append(box);
            }
            const isMain = row.dataset.name === main;
            box.checked = isMain || selected.some(target => target.name === row.dataset.name);
            box.disabled = isMain || (full && !box.checked);
            box.title = isMain ? 'Current target' : box.disabled ? `Plot up to ${limit + 1} targets at once` : 'Plot with the current target';
        }
        return changed;
    }

    for (const list of lists) new MutationObserver(() => { if (sync()) onChange(); }).observe(list, {childList: true});
    sync();

    return {
        others() {
            return others().map(target => ({...target}));
        },
        setMain(name) {
            main = name;
            sync();
        }
    };
}
