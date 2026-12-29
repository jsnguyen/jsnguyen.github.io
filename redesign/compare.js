const menu = document.querySelector("select");
const viewports = document.querySelectorAll(".window");
const select_colors = make_picker(document.querySelector(".picker"), change_colors);
const logo = new URLSearchParams(location.search).get("logo");
let colors = read_colors();

function page_url() {
    const params = new URLSearchParams(colors);
    if (Object.hasOwn(marks, logo)) params.set("logo", logo);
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
    frame.contentWindow.postMessage({type: "colors", ...colors}, origin);
}

function change_colors(next) {
    colors = next;
    update_links();
    for (const frame of document.querySelectorAll("iframe")) send_colors(frame);
}

function show_section() {
    const url = page_url();
    for (const frame of document.querySelectorAll("iframe")) frame.src = url;
    update_links();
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
select_colors(colors);
show_section();
