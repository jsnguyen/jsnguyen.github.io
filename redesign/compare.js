const menu = document.querySelector("select");
const material = document.getElementById("material");
const viewports = document.querySelectorAll(".window");
const select_colors = make_picker(document.querySelector(".picker"), change_colors);
const params = new URLSearchParams(location.search);
const logo = params.get("logo");
let colors = read_colors();
const layouts = ["exposure", "carousel", "chapters", "questions", "index", "reader", "shelf"];
const initial_layout = params.get("research");
if (layouts.includes(initial_layout)) menu.value = initial_layout;
const initial_material = params.get("material");
if (Array.from(material.options).some(option => option.value === initial_material)) material.value = initial_material;

function page_url() {
    const params = new URLSearchParams(colors);
    if (Object.hasOwn(marks, logo)) params.set("logo", logo);
    if (menu.value === "shelf") params.set("material", material.value);
    if (layouts.includes(menu.value)) {
        params.set("research", menu.value);
        return "../index.html?" + params + "#projects";
    }
    const hash = menu.value === "home" ? "" : "#" + menu.value;
    return "../index.html?" + params + hash;
}

function update_links() {
    document.getElementById("open").href = page_url();
    for (const link of document.querySelectorAll("figcaption a")) {
        link.href = "logos.html?" + new URLSearchParams(colors);
    }
}

// Update the current page in place, preserving scroll position and gallery selection.
function send_colors(frame) {
    const origin = location.protocol === "file:" ? "*" : location.origin;
    frame.contentWindow.postMessage({type: "colors", ...colors, material: material.value}, origin);
}

function change_colors(next) {
    colors = next;
    update_links();
    for (const frame of document.querySelectorAll("iframe")) send_colors(frame);
}

function save_section() {
    material.hidden = menu.value !== "shelf";
    const address = new URL(location.href);
    if (material.hidden) address.searchParams.delete("material");
    else address.searchParams.set("material", material.value);
    if (layouts.includes(menu.value)) address.searchParams.set("research", menu.value);
    else address.searchParams.delete("research");
    history.replaceState(null, "", address);
    update_links();
}

function show_section() {
    save_section();
    const url = page_url();
    for (const frame of document.querySelectorAll("iframe")) frame.src = url;
}

// The frames keep their actual viewport widths as the comparison sheet scales.
const observer = new ResizeObserver(entries => {
    for (const entry of entries) {
        const frame = entry.target.querySelector("iframe");
        frame.style.transform = "scale(" + entry.contentRect.width / frame.width + ")";
    }
});

for (const viewport of viewports) observer.observe(viewport);
window.addEventListener("message", event => {
    const {type, value} = event.data || {};
    if (type !== "mode" && type !== "palette") return;
    if (event.origin !== location.origin && !(location.protocol === "file:" && event.origin === "null")) return;
    const frames = document.querySelectorAll("iframe");
    if (!Array.from(frames).some(frame => frame.contentWindow === event.source)) return;
    const options = document.querySelector(".picker").elements[type];
    for (const option of options) {
        if (option.value === value) option.click();
    }
});
for (const frame of document.querySelectorAll("iframe")) {
    frame.addEventListener("load", () => send_colors(frame));
}
menu.addEventListener("change", show_section);
material.addEventListener("change", () => {
    save_section();
    for (const frame of document.querySelectorAll("iframe")) send_colors(frame);
});
select_colors(colors);
show_section();
