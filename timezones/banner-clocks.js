// Moves the sun times and the UTC and LST tiles onto the night strip. Remove this file, banner-clocks.css and their references to put them back in the grid.
const grid = document.querySelector('#clocks');
const strip = document.querySelector('night-strip');
const holder = document.createElement('div');
holder.className = 'banner-clocks';
if (strip && !strip.hidden) strip.append(holder);
else grid.before(holder);
holder.append(document.querySelector('.sun-banner'));

function moveTiles() {
    for (const key of ['utc', 'lst']) {
        const tile = grid.querySelector(`[data-clock-key="${key}"]`);
        if (!tile) continue;
        holder.querySelector(`[data-clock-key="${key}"]`)?.remove();
        tile.removeAttribute('tabindex');
        tile.removeAttribute('title');
        holder.append(tile);
    }
}

new MutationObserver(moveTiles).observe(grid, {childList: true});
moveTiles();
