const sheet = document.querySelector("main");
const toggle = document.querySelector(".mode-toggle");

for (const [key, mark] of Object.entries(marks)) {
    const symbol = mark_svg(key);
    const letter = String.fromCharCode(65 + sheet.childElementCount);
    sheet.insertAdjacentHTML("beforeend", `
        <article data-mark="${key}">
            <a class="sample" href="index.html">
                <span class="symbol">${symbol}</span>
                <span class="brand">${symbol}jayke.io</span>
                <span class="caption"><b>${letter}</b> ${symbol} ${mark.name}</span>
            </a>
            <a class="download" aria-label="Download ${mark.name} SVG">SVG</a>
        </article>`);
}

function show_marks(mode) {
    document.documentElement.dataset.mode = mode;
    update_mode_toggle(toggle, mode);
    const color = getComputedStyle(document.querySelector(".symbol svg")).color;
    for (const item of sheet.children) {
        const key = item.dataset.mark;
        item.querySelector(".sample").href = `index.html?logo=${key}&palette=cobalt&mode=${mode}`;
        const download = item.querySelector(".download");
        download.href = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(mark_svg(key, color));
        download.download = `jayke-${key}-${mode}.svg`;
    }
}

toggle.addEventListener("click", () => {
    save_colors({palette: "cobalt", mode: toggle.value});
    show_marks(toggle.value);
});
show_marks(read_colors().mode);
