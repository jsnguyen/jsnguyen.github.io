function setup_project_list(strip, projects, select) {
    const list = document.createElement("div");
    list.className = "project-list";
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", "Research projects");

    // Build the list once. The selected project keeps its place and keyboard focus.
    const buttons = [];
    for (const project of strip.querySelectorAll("article")) {
        const heading = project.querySelector("h3");
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = heading.dataset.label || heading.textContent;
        list.append(button);
        if (project.hasAttribute("data-placeholder")) {
            button.disabled = true;
            continue;
        }

        const index = projects.indexOf(project);
        buttons.push(button);
        const thumb = project.querySelector("img").cloneNode();
        thumb.alt = "";
        button.prepend(thumb);
        button.setAttribute("aria-controls", project.id);
        button.addEventListener("click", event => select(index, event.detail > 0));
    }
    const rotate = strip.dataset.variant === "carousel" ? setup_carousel(list) : null;
    strip.append(list);
    return index => {
        buttons.forEach((button, i) => button.setAttribute("aria-pressed", i === index));
        rotate?.(index);
    };
}

// Keep the still as the thumbnail and fallback. Only the selected project loads its clip.
function setup_project_video(image, enlarge) {
    const video = document.createElement("video");
    if (!video.canPlayType("video/webm; codecs=vp9")) return;
    video.muted = true;
    video.playsInline = true;
    video.loop = true;
    video.preload = "none";
    video.poster = image.src;
    video.setAttribute("aria-label", image.alt);
    enlarge.setAttribute("aria-label", "Enlarge video: " + image.alt);

    // Put playback beside the caption so it never covers the timestamps.
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.textContent = "Play";
    toggle.addEventListener("click", () => {
        if (video.paused) video.play().catch(() => {});
        else video.pause();
    });
    video.addEventListener("play", () => toggle.textContent = "Pause");
    video.addEventListener("pause", () => toggle.textContent = "Play");
    video.addEventListener("error", () => {
        toggle.remove();
        if (video.closest("dialog")) video.replaceWith(image.cloneNode());
        else video.remove();
        enlarge.setAttribute("aria-label", "Enlarge image: " + image.alt);
    });
    image.closest("figure").querySelector("figcaption").append(toggle);
    image.before(video);
}

function setup_exposure(strip, projects, show, linked) {
    const variant = strip.dataset.variant;
    const questions = variant === "questions";

    let selected;
    function select(index, reveal = false) {
        const current = projects[index];
        if (selected) strip.classList.add("switching");
        if (!questions) projects.forEach(project => project.inert = project !== current);
        update(index);
        const image = current.querySelector("img");
        load_full_image(image);
        if (selected !== current) {
            selected?.querySelector("video")?.pause();
            const video = current.querySelector("video");
            if (video && !video.src) video.src = image.dataset.video;
            if (video && !matchMedia("(prefers-reduced-motion: reduce)").matches) video.play().catch(() => {});
            selected = current;
        }

        // Expanding a new answer can move its heading above the viewport.
        if (reveal) {
            const target = questions ? current.querySelector("h3") : strip;
            if (target.getBoundingClientRect().top < 0) target.scrollIntoView();
        } else if (strip.querySelector(".project-list")?.contains(document.activeElement)) {
            document.activeElement.scrollIntoView({block: "nearest"});
        }
    }

    for (const [index, project] of projects.entries()) {
        const image = project.querySelector("img");
        const enlarge = document.createElement("button");
        enlarge.type = "button";
        enlarge.setAttribute("aria-haspopup", "dialog");
        enlarge.setAttribute("aria-label", "Enlarge image: " + image.alt);
        enlarge.addEventListener("click", () => show(index));
        image.before(enlarge);
        enlarge.append(image);
        if (image.dataset.video) setup_project_video(image, enlarge);
    }

    let update;
    if (questions) update = setup_questions(strip, projects, select);
    else if (variant === "chapters") update = setup_chapters(strip, projects, select);
    else update = setup_project_list(strip, projects, select);

    select(Math.max(0, linked));
    window.addEventListener("hashchange", () => {
        const index = projects.findIndex(project => "#" + project.id === location.hash);
        if (index >= 0) select(index);
    });
    return select;
}
