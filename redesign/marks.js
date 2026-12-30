// One drawing per mark, shared by the header, comparison sheet and SVG downloads.
function primary_mirror() {
    const segments = [];
    for (let column = -3; column <= 3; column++) {
        const count = 7 - Math.abs(column);
        for (let row = 0; row < count; row++) {
            const x = 20 + column * 3.9;
            const y = 16 + (row - (count - 1) / 2) * 4.5;
            if (x === 20 && y === 16) continue;
            segments.push(`<path transform="translate(${x.toFixed(1)} ${y})" d="M-2.25 0l1.125-1.95h2.25L2.25 0 1.125 1.95h-2.25Z"/>`);
        }
    }
    return segments.join("");
}

const marks = {
    transit: {
        name: "Transit",
        drawing: `<circle cx="24.5" cy="4.3" r="3.9"/>
            <path d="M21 10h7v9c0 8.3-4.5 12.5-12 12.5a15 15 0 0 1-7.5-1.9l2.4-5.5c1.5.9 3.1 1.4 5 1.4 3.4 0 5.1-2.2 5.1-6.3Z"/>
            <path fill="none" stroke="currentColor" stroke-width="1.6" d="M18.7 12.1C8.4 16.4.4 22.3 2 25.3c2.7 5.1 39.3-11 36-17.2-1-1.9-5.3-1.1-9.2-.1"/>`
    },
    twins: {
        name: "Twin domes",
        drawing: `<path d="M1 26h38v2.5H1zM3 24v-6h17v6zM3 16a8.5 8.5 0 0 1 8.5-8.5C9 9.4 8 12.5 8 16zm8 0c0-3.7 1.1-6.4 3.1-8.1A8.5 8.5 0 0 1 20 16Zm11 8v-8h15v8zm0-10a7.5 7.5 0 0 1 7.5-7.5C27 8.4 26.3 11 26.3 14zm7.2 0c0-3.4.9-5.6 2.7-7.1A7.5 7.5 0 0 1 37 14Z"/>
            <circle cx="19" cy="4.3" r="1.65"/>`
    },
    segments: {
        name: "36 segments",
        drawing: primary_mirror()
    },
    companion: {
        name: "Companion",
        drawing: `<path fill="none" stroke="currentColor" stroke-width="2.2" d="M23 3a14 14 0 1 0 9 9M22 7a10 10 0 1 0 6 6M21 11a6 6 0 1 0 3 3"/>
            <circle cx="30" cy="5" r="3.6"/>`
    },
    initials: {
        name: "jSN (current)",
        viewBox: "0 0 60 32",
        // The three flat tops share y = 9. Only the dot rises above them.
        drawing: `<circle cx="12" cy="3.6" r="3.5"/>
            <path d="M8.6 9h6.8v10.4C15.4 27 10.2 31.5 2 31.5V25c4.3 0 6.6-2 6.6-6.1Z"/>
            <path d="M36 9H23.8C20 9 18 11.2 18 14.4c0 3 1.9 4.6 5.2 5l6.6.6c.7.1 1 .3 1 .8s-.4.8-1.1.8H18.3V26h12.6c3.9 0 6-2.1 6-5.5 0-3-1.8-4.6-5.3-5l-6.5-.6c-.7-.1-1-.3-1-.8s.4-.8 1.1-.8H36Z"/>
            <path d="M39.5 9h6l8 8.4V9h6v17h-6l-8-8.4V26h-6Z"/>`
    },
    pyramid: {
        name: "Pyramid",
        drawing: `<path d="M1 24 17 2l9 12-3.8 1.2L17 8 5.5 24Zm6 2 10-14v10Zm11-1 21-10v3L18 27Zm0 4 21-7v3l-21 6Z"/>`
    },
    fringes: {
        name: "Fringes",
        drawing: `<g fill="none" stroke="currentColor" stroke-width="1.75" transform="rotate(-26 20 16)">
            <ellipse cx="20" cy="16" rx="19.5" ry="4.5"/>
            <ellipse cx="20" cy="16" rx="19.5" ry="8.5"/>
            <ellipse cx="20" cy="16" rx="19.5" ry="12"/>
            <path d="M.5 16h39"/>
        </g>`
    },
    pupils: {
        name: "Four pupils",
        drawing: [0, 90, 180, 270].map(angle => `
            <path transform="rotate(${angle} 20 16)" fill-rule="evenodd"
                d="M5 8a7 7 0 1 1 14 0 7 7 0 1 1-14 0m5.5 1.25a2.75 2.75 0 1 0 5.5 0 2.75 2.75 0 1 0-5.5 0"/>`).join("")
    },
    orb: {
        name: "Orb",
        drawing: `<g transform="rotate(-22 20 16)">
            <path d="M7.2 7.1A15.6 15.6 0 0 1 32 6C22 11 16 1.7 7.2 7.1Z
                M5.1 11.4C15.5 3 22.1 14.7 33.6 8.3a15.6 15.6 0 0 1 1.7 4.2C23.8 20.4 15.8 7 4.4 16a15.6 15.6 0 0 1 .7-4.6Z
                M4.7 19.5C15.3 9 24.7 23.5 35.6 15.7a15.6 15.6 0 0 1-.9 5.5C22.6 27.6 16.7 14.2 6.4 23.6a15.6 15.6 0 0 1-1.7-4.1Z
                M8.2 26.2C15.7 18.3 22.8 29.4 32.9 24.8a15.6 15.6 0 0 1-24.7 1.4Z"/>
        </g>`
    },
    pixel: {
        name: "Pixel j",
        drawing: `<path d="M21 0h4v3h3v4h-3v3h-4V7h-3V3h3Zm-7 13h12v13h-3v3h-3v3H8v-3H5v-6h6v3h9v-8h-6Z
            M31 10h3v3h-3ZM8 6h3v3H8Z"/>`
    },
    daybreak: {
        name: "Daybreak",
        drawing: `<path d="M6 16a14 14 0 0 1 28 0L24 9l-6 4-4-2ZM1 22l13-8 4 2 6-4 15 10Zm4 2h30v2H5Zm6 4h18v2H11Z"/>`
    },
    rays: {
        name: "Rays",
        drawing: '<path fill="none" stroke="currentColor" stroke-width="2" d="M0 5L40 27M0 11L40 21M0 16H40M0 21L40 11M0 27L40 5"/>'
    }
};

function mark_svg(key, color = "currentColor") {
    const mark = marks[key];
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${mark.viewBox || "0 0 40 32"}" color="${color}" fill="currentColor" aria-hidden="true">${mark.drawing}</svg>`;
}

// One gradient in the shared viewBox sweeps across all three letters together.
function add_logo_shine(svg) {
    svg.insertAdjacentHTML("afterbegin", `
        <defs>
            <linearGradient id="logo-shine" gradientUnits="userSpaceOnUse" x1="-13" y1="12" x2="13" y2="20">
                <stop stop-color="currentColor"/>
                <stop offset="0.5" stop-color="color-mix(in srgb, currentColor, white var(--shine))"/>
                <stop offset="1" stop-color="currentColor"/>
                <animateTransform attributeName="gradientTransform" type="translate" dur="6s" repeatCount="indefinite"
                    values="-24 0; 84 0; 84 0" keyTimes="0; 0.33; 1"/>
            </linearGradient>
        </defs>`);
}
