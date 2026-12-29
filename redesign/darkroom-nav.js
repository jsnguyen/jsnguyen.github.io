// Line drawings on the same 24 unit grid. Keep the text as each link's name.
function add_dock_icons(links) {
    const paths = {
        // Mauna Kea with the twin Keck domes on the summit ridge.
        home: "M1 17.5 6 12.5h5l4-3h3l5 7 M4 14.5v-4a2 2 0 0 1 4 0v2 M10 12.5v-3a2 2 0 0 1 4 0v.75 M8 18.5c4-1 6-5 12.5-5.5",
        projects: "M7 8.5 18 3l3.5 7-11 5.5z M17.5 2 22 11 M7.75 10l-5 2.5 2 4 5-2.5 M12.5 14.5 8 21 M12.5 14.5 17 21",
        publications: "M5 2.5h9l5 5v14H5z M14 2.5v5h5 M8.5 12h7 M8.5 16h5",
        community: "M12 7.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0 M2 20a6.5 6.5 0 0 1 13 0 M15 4a3.5 3.5 0 0 1 0 7 M16 13.5a6.5 6.5 0 0 1 6 6.5"
    };
    const svg = "http://www.w3.org/2000/svg";
    for (const link of links) {
        const page = link.pathname.split("/").pop().replace(/\.html$/, "");
        const name = link === links[0] ? "home" : link.hash.slice(1) || page;
        if (!paths[name]) continue;
        const icon = document.createElementNS(svg, "svg");
        const path = document.createElementNS(svg, "path");
        icon.setAttribute("viewBox", "0 0 24 24");
        icon.setAttribute("aria-hidden", "true");
        path.setAttribute("d", paths[name]);
        icon.append(path);
        link.prepend(icon);
    }
}

// Reuse the page links so the fixed bar and regular navigation stay in sync.
function setup_darkroom_nav() {
    const nav = document.querySelector(".mast nav");
    const home = document.createElement("a");
    home.textContent = "Home";
    home.href = "#top";
    nav.prepend(home);

    const links = Array.from(nav.querySelectorAll("a"));
    const papers = links.find(link => link.hash === "#publications");
    if (papers) {
        const title = document.createElement("span");
        title.className = "full-label";
        title.textContent = papers.textContent;
        const short = document.createElement("span");
        short.className = "short-label";
        short.textContent = "Papers";
        papers.replaceChildren(title, short);
    }
    add_dock_icons(links);
    nav.classList.add("dock");
    document.documentElement.classList.add("has-dock");

    // Measure the actual link centers, including after the font or label changes.
    const marker = document.createElement("span");
    marker.className = "dock-marker";
    marker.setAttribute("aria-hidden", "true");
    function position_marker(animate = false) {
        const active = nav.querySelector("[aria-current]");
        const center = active.offsetLeft + active.offsetWidth / 2;
        marker.classList.toggle("moving", animate);
        marker.style.transform = "translateX(" + center + "px)";
    }

    track_section(links, position_marker);
    nav.append(marker);
    const observer = new ResizeObserver(() => position_marker());
    for (const link of links) observer.observe(link);

    enable_swipes(nav, links);
}

function track_section(links, position_marker) {
    const sections = [];
    for (const link of links) {
        if (!link.hash) continue;
        const target = document.getElementById(link.hash === "#top" ? "intro" : link.hash.slice(1));
        if (!target) continue;
        // Research links to its heading, but the images are part of the section too.
        const section = target.closest("section") || target;
        const heading = target.matches("h2") ? target : target.querySelector("h2");
        sections.push({link, target, section, heading});
    }

    let current;
    function select(active) {
        if (current === active) return;
        current?.link.removeAttribute("aria-current");
        current?.heading?.classList.remove("current-heading");
        active.link.setAttribute("aria-current", "location");
        active.heading?.classList.add("current-heading");
        current = active;
        position_marker(true);
    }

    function update() {
        const y = window.scrollY;
        const bottom = document.documentElement.scrollHeight - window.innerHeight;
        if (bottom <= 1) return select(sections.find(item => item.link.hash === location.hash) || sections[0]);
        if (y <= 1) return select(sections[0]);
        if (y >= bottom - 1) return select(sections.at(-1));

        const middle = y + window.innerHeight / 2;
        let nearest = sections[0];
        let distance = Infinity;
        for (const item of sections) {
            const delta = Math.max(0, Math.abs(item.center - middle) - item.extra);
            if (delta < distance) {
                nearest = item;
                distance = delta;
            }
        }
        select(nearest);
    }

    function measure() {
        const height = window.innerHeight;
        const bottom = document.documentElement.scrollHeight - height;
        const dockTop = links[0].parentElement.getBoundingClientRect().top;
        for (const item of sections) {
            const anchor = item.target.getBoundingClientRect();
            const box = item.section.getBoundingClientRect();
            item.center = window.scrollY + box.top + box.height / 2;
            // Keep long sections active while they fill the viewport.
            item.extra = Math.max(0, (box.height - height) / 2);
            if (item.link.hash === "#top") continue;

            // Keep middle links clear of the top and bottom on short pages.
            const anchorY = window.scrollY + anchor.top;
            const limit = item === sections.at(-1) ? bottom : bottom - 16;
            // Shift a centered section up if its last lines would sit behind the dock.
            const clearDock = window.scrollY + box.bottom - dockTop;
            const destination = Math.max(16, Math.min(Math.max(item.center - height / 2, clearDock), limit));
            item.target.style.scrollMarginTop = Math.max(16, anchorY - destination) + "px";
        }
        update();
    }

    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("hashchange", update);
    window.addEventListener("resize", measure);
    window.addEventListener("pageshow", measure);
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    for (const {section} of sections) observer.observe(section);
    measure();
}

function enable_swipes(nav, links) {
    const compact = matchMedia("(max-width: 51rem)");
    let start;
    let swiped = false;

    function horizontal(point, threshold) {
        const dx = Math.abs(point.clientX - start.x);
        const dy = Math.abs(point.clientY - start.y);
        return dx >= threshold && dx >= dy * 1.5;
    }

    document.addEventListener("pointerdown", event => {
        start = null;
        swiped = false;
        if (!event.isPrimary || event.button !== 0 || window.visualViewport?.scale > 1) return;
        const target = event.target;
        const on_bar = nav.contains(target);
        if (!compact.matches && event.pointerType !== "touch") return;
        if (target.closest(".studies")) return;
        if (!on_bar && !target.closest("main")) return;
        if (!on_bar && target.closest("a, button, input, select, textarea, [contenteditable]")) return;
        if (!on_bar && event.pointerType === "mouse") return;
        const video = target.closest("video");
        if (video && event.clientY > video.getBoundingClientRect().bottom - 64) return;
        start = { id: event.pointerId, x: event.clientX, y: event.clientY };
    });

    // Also allow dragging the bar in the phone preview with a mouse.
    document.addEventListener("dragstart", event => {
        if (start) event.preventDefault();
    });

    // A browser fling after a horizontal drag can swallow the next tap.
    document.addEventListener("touchmove", event => {
        if (!start || event.touches.length !== 1 || !event.cancelable) return;
        if (horizontal(event.touches[0], 10)) event.preventDefault();
    }, { passive: false });

    document.addEventListener("pointercancel", () => { start = null; });
    document.addEventListener("pointerup", event => {
        if (start?.id !== event.pointerId) return;
        const moved = horizontal(event, 40);
        const dx = event.clientX - start.x;
        start = null;
        if (!moved) return;

        swiped = true;
        const current = links.findIndex(link => link.hasAttribute("aria-current"));
        const next = current + (dx < 0 ? 1 : -1);
        links[next]?.click();
    });

    // A pointer release on a link can also produce a click after the swipe.
    document.addEventListener("click", event => {
        if (!swiped || event.detail === 0) return;
        event.preventDefault();
        event.stopPropagation();
        swiped = false;
    }, true);
}

setup_darkroom_nav();
