// Keep modified clicks and reduced-motion navigation native.
document.querySelector("footer .year").addEventListener("click", event => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (!Element.prototype.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const link = event.currentTarget;
    if (link.querySelector("svg")) {
        event.preventDefault();
        return;
    }

    link.insertAdjacentHTML("beforeend", `
        <svg aria-hidden="true" width="1" height="1" fill="var(--accent)">
            <g transform="scale(0)" stroke-width="1.6" stroke="var(--ink)">
                <ellipse rx="23" ry="5.5" fill="none"/>
                <circle r="13" stroke="var(--paper)"/>
                <path d="M-23 0a23 5.5 0 0 0 46 0" fill="none"/>
            </g>
        </svg>`);
    const sky = link.querySelector("svg");
    const planet = sky.querySelector("g");
    const stars = [[-19, -12], [4, -37], [34, -55], [69, -50], [91, -26], [31, 17], [-9, 22]];
    for (const [i, [x, y]] of stars.entries()) {
        const star = document.createElementNS(sky.namespaceURI, "path");
        star.setAttribute("d", "M0-6Q1-1 6 0Q1 1 0 6Q-1 1-6 0Q-1-1 0-6Z");
        sky.append(star);
        star.animate([
            { transform: "scale(0)" },
            { transform: `translate(${x * 0.8}px, ${y * 0.8}px) scale(${i % 2 ? 0.65 : 1})`, offset: 0.4 },
            { transform: `translate(${x}px, ${y}px) scale(0)` }
        ], { duration: 460, delay: i * 22, fill: "both" });
    }

    const orbit = planet.animate([
        { transform: "translate(0, 0) rotate(-55deg) scale(0)" },
        { transform: "translate(39px, -30px) rotate(-24deg) scale(1.08)", offset: 0.4 },
        { transform: "translate(62px, -31px) rotate(-16deg) scale(1)", offset: 0.68 },
        { transform: "translate(122px, -8px) rotate(12deg) scale(0)" }
    ], { duration: 660, easing: "ease-in-out", fill: "both" });

    event.preventDefault();
    orbit.onfinish = () => {
        sky.remove();
        location.assign(link.href);
    };
});
