const palette_names = ["cobalt", "pine", "plum", "sand", "orange"];
const palette_icon = `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2.5C6 2.5 2 7 2 12c0 5.5 4.3 9.5 9.5 9.5 1.8 0 2.7-1.6 1.8-3.2C12 16 13 14.5 15 14.5h2c3 0 5-2 5-4.5 0-4-4.5-7.5-10-7.5Z"/>
    <circle cx="6.4" cy="12.2" r="1"/>
    <circle cx="9.4" cy="7.4" r="1"/>
    <circle cx="15" cy="7.5" r="1"/>
</svg>`;
const mode_icons = {
    light: `<svg aria-hidden="true" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="4"/>
        <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19"/>
    </svg>`,
    dark: `<svg aria-hidden="true" viewBox="0 0 24 24">
        <path d="M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z"/>
    </svg>`
};

function update_mode_toggle(button, mode) {
    const next = mode === "dark" ? "light" : "dark";
    button.value = next;
    button.title = "Switch to " + next + " mode";
    button.setAttribute("aria-label", button.title);
    button.innerHTML = mode_icons[next] + "<span>" + (next === "light" ? "Light" : "Dark") + "</span>";
}

function read_colors(params = new URLSearchParams(location.search)) {
    const requested = params.get("palette");
    const palette = requested === "original" ? "orange" : requested;
    const mode = params.get("mode");
    return {
        palette: palette_names.includes(palette) ? palette : "cobalt",
        mode: ["light", "dark"].includes(mode) ? mode : "dark"
    };
}

// Keep the selection in this preview's URL, including when opened from disk.
function save_colors(colors) {
    const url = new URL(location.href);
    url.searchParams.set("palette", colors.palette);
    url.searchParams.set("mode", colors.mode);
    history.replaceState(null, "", url);
}

function palette_swatches() {
    const swatches = palette_names.map(name => {
        const title = name[0].toUpperCase() + name.slice(1);
        return `<label data-palette="${name}" title="${title}">
            <input type="radio" name="palette" value="${name}" aria-label="${title}">
            <span>${title}</span>
        </label>`;
    });
    return `<div class="swatches" role="group" aria-label="Palette">${swatches.join("")}</div>`;
}

function make_picker(form, on_change) {
    form.innerHTML = `
        ${palette_swatches()}
        <div class="modes" role="group" aria-label="Brightness">
            <label title="Light">
                <input type="radio" name="mode" value="light" aria-label="Light">
                ${mode_icons.light}
                <span>Light</span>
            </label>
            <label title="Dark">
                <input type="radio" name="mode" value="dark" aria-label="Dark">
                ${mode_icons.dark}
                <span>Dark</span>
            </label>
        </div>`;
    form.addEventListener("change", () => {
        const colors = Object.fromEntries(new FormData(form));
        form.dataset.mode = colors.mode;
        save_colors(colors);
        on_change(colors);
    });

    return function select_colors(colors) {
        form.dataset.mode = colors.mode;
        form.elements.palette.value = colors.palette;
        form.elements.mode.value = colors.mode;
    };
}
