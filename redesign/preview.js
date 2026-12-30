// Apply colors before first paint. The dock adds its own Home link during load.
const initial_colors = read_colors();
const preview_params = new URLSearchParams(location.search);
const logo = preview_params.get("logo");
Object.assign(document.documentElement.dataset, initial_colors);
set_shelf_material(preview_params.get("material"));

function set_shelf_material(material) {
    if (["walnut", "oak", "aluminum"].includes(material)) document.documentElement.dataset.material = material;
}

function apply_colors(colors) {
    Object.assign(document.documentElement.dataset, colors);
    // Carry the selected colors between the homepage and the directory only.
    const defaults = colors.palette === "cobalt" && colors.mode === "dark";
    for (const link of document.querySelectorAll("a.year, a.home-link")) {
        link.search = defaults ? "" : new URLSearchParams(colors);
    }
    const controls = document.querySelector(".appearance");
    if (controls) {
        controls.elements.palette.value = colors.palette;
        const button = controls.querySelector(".palette-button");
        const title = controls.querySelector(":checked").getAttribute("aria-label");
        button.querySelector("span").textContent = title;
        button.setAttribute("aria-label", "Choose palette, " + title);
        update_mode_toggle(controls.elements.mode, colors.mode);
    }
}

function add_appearance_controls() {
    const controls = document.createElement("form");
    controls.className = "appearance";
    controls.setAttribute("aria-label", "Colors");
    controls.innerHTML = `
        <button type="button" class="palette-button" popovertarget="palette-menu" title="Choose palette">
            ${palette_icon}<span></span>
        </button>
        <div id="palette-menu" popover>${palette_swatches()}</div>
        <button type="button" name="mode" class="mode-toggle"></button>`;
    const menu = controls.querySelector("#palette-menu");
    menu.addEventListener("toggle", () => {
        if (menu.matches(":popover-open")) menu.querySelector(":checked").focus({preventScroll: true});
    });
    // Arrow keys preview colors without closing the list.
    menu.addEventListener("click", event => {
        if (event.target.matches("input") && event.detail) menu.hidePopover();
    });
    menu.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            menu.hidePopover();
        }
    });
    function change(control) {
        if (window !== parent) {
            // Let the comparison update its controls and both frames together.
            const origin = location.protocol === "file:" ? "*" : location.origin;
            parent.postMessage({type: control.name, value: control.value}, origin);
            return;
        }
        const {palette, mode} = document.documentElement.dataset;
        const colors = {palette, mode, [control.name]: control.value};
        save_colors(colors);
        apply_colors(colors);
    }
    controls.addEventListener("change", event => change(event.target));
    controls.elements.mode.addEventListener("click", event => change(event.currentTarget));
    document.querySelector(".mast").append(controls);
}

document.addEventListener("DOMContentLoaded", () => {
    if (location.protocol === "file:") {
        for (const link of document.querySelectorAll("a.year, a.home-link, .app-grid a")) {
            if (link.pathname.endsWith("/")) link.pathname += "index.html";
        }
    }
    const selected = Object.hasOwn(marks, logo) ? logo : "initials";
    const brand = document.querySelector(".brand");
    brand.insertAdjacentHTML("afterbegin", mark_svg(selected));
    if (selected === "initials") add_logo_shine(brand.querySelector("svg"));
    add_appearance_controls();
    apply_colors(initial_colors);
    if (window === parent) {
        window.addEventListener("popstate", () => apply_colors(read_colors()));
        return;
    }

    window.addEventListener("message", event => {
        if (event.source !== parent || event.data?.type !== "colors") return;
        // Local files can report "file://" for location but "null" for a message.
        const local_file = location.protocol === "file:" && event.origin === "null";
        if (event.origin !== location.origin && !local_file) return;
        set_shelf_material(event.data.material);
        const colors = read_colors(new URLSearchParams(event.data));
        apply_colors(colors);
    });
});
