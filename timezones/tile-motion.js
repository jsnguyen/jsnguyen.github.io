// Glides clock tiles to their new places when they are reordered or dropped. Remove this file, its import in tile-order.js and the lift in tile-order.css to snap tiles instead.
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const options = {id: 'tile-glide', duration: 280, easing: 'cubic-bezier(0.2, 0, 0, 1)'};

function center(tile) {
    const rect = tile.getBoundingClientRect();
    return [rect.left + rect.width / 2, rect.top + rect.height / 2];
}

export function glide(tiles, change, lifted) {
    if (reduced.matches) return change();
    const before = new Map(tiles.map(tile => [tile, center(tile)]));
    for (const tile of tiles) for (const animation of tile.getAnimations()) if (animation.id === options.id) animation.cancel();
    change();
    for (const [tile, [x, y]] of before) {
        const [nextX, nextY] = center(tile);
        const shift = `translate(${x - nextX}px, ${y - nextY}px)`;
        if (tile === lifted) tile.animate([{transform: shift + ' scale(1.03)', opacity: 0.85}, {transform: 'none', opacity: 1}], options);
        else if (x !== nextX || y !== nextY) tile.animate([{transform: shift}, {transform: 'none'}], options);
    }
}
