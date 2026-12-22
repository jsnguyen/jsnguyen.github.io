// Moves the UTC and LST tiles beside the sun times. Remove this file, banner-clocks.css and their references to put them back in the grid.
const grid = document.querySelector('#clocks');
const holder = document.createElement('div');
holder.className = 'banner-clocks';
document.querySelector('.sun-banner').after(holder);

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
