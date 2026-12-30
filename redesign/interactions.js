function image_button(label, path, activate) {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", label);
    button.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`;
    button.addEventListener("click", activate);
    return button;
}

function image_controls(content, step) {
    const controls = document.createElement("div");
    controls.className = "image-controls";
    const previous = image_button("Previous project", "M21 12H3m7-7-7 7 7 7", event => step(-1, event.detail > 0));
    const next = image_button("Next project", "M3 12h18m-7-7 7 7-7 7", event => step(1, event.detail > 0));
    controls.append(previous, content, next);
    controls.addEventListener("keydown", event => {
        if (event.target.matches("select")) return;
        if (event.key === "ArrowLeft") previous.click();
        if (event.key === "ArrowRight") next.click();
    });
    return controls;
}

// Leave the preview in place until the original is ready, including on a failed request.
function load_full_image(image) {
    if (!image.dataset.full) return;
    const full = image.cloneNode();
    full.src = image.dataset.full;
    full.removeAttribute("data-full");
    full.decode().then(() => image.replaceWith(full)).catch(() => {});
}

function setup_contact_sheet() {
    const strip = document.querySelector(".studies");
    const layout = new URLSearchParams(location.search).get("research");
    if (["exposure", "index", "reader", "shelf"].includes(layout)) strip.dataset.layout = layout;
    if (["carousel", "chapters", "questions"].includes(layout)) prepare_questions(strip, layout);
    const projects = Array.from(strip.querySelectorAll("article:not([data-placeholder])"));
    const linked = projects.findIndex(project => "#" + project.id === location.hash);
    const dialog = document.createElement("dialog");
    dialog.className = "enlargement";
    dialog.setAttribute("aria-labelledby", "enlarged-title");
    const close = image_button("Close", "M5 5l14 14M19 5 5 19", () => dismiss());
    const count = document.createElement("span");
    const caption = document.createElement("div");
    caption.setAttribute("aria-live", "polite");
    const frame = document.createElement("div");
    let current = 0;
    let select;

    // Move the same player into the dialog so zooming keeps the frame and play state.
    function move_video(video, target, controls) {
        const playing = !video.paused;
        video.controls = controls;
        target.prepend(video);
        if (playing) video.play().catch(() => {});
    }

    function restore_video() {
        const video = frame.querySelector("video");
        if (video) move_video(video, projects[current].querySelector("figure > button"), false);
    }
    dialog.addEventListener("close", restore_video);

    function render(i) {
        restore_video();
        current = (i + projects.length) % projects.length;
        select?.(current);
        const project = projects[current];
        const title = document.createElement("h3");
        title.id = "enlarged-title";
        title.textContent = project.querySelector("h3").textContent;
        const video = project.querySelector("video");
        if (video) {
            frame.replaceChildren();
            move_video(video, frame, true);
        } else {
            const image = project.querySelector("img").cloneNode();
            // The dialog uses the full source regardless of the gallery column width.
            image.removeAttribute("srcset");
            frame.replaceChildren(image);
            load_full_image(image);
        }
        const paragraphs = Array.from(project.querySelectorAll("p"), p => p.cloneNode(true));
        caption.replaceChildren(title, ...paragraphs);
        count.textContent = String(current + 1).padStart(2, "0") + " / " + String(projects.length).padStart(2, "0");
        if (!dialog.open) dialog.showModal();
        dialog.scrollTop = 0;
    }

    const controls = image_controls(count, delta => show(current + delta));
    controls.append(close);
    dialog.append(controls, frame, caption);
    document.body.append(dialog);
    const book = strip.dataset.layout === "shelf" ? setup_book(dialog, projects, frame, caption, render) : null;
    const show = i => book ? book.open((i + projects.length) % projects.length) : render(i);
    const dismiss = () => book ? book.close() : dialog.close();
    dialog.addEventListener("click", event => {
        if (event.target !== dialog) return;
        const box = dialog.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dismiss();
    });
    if (strip.dataset.layout === "exposure") {
        select = setup_exposure(strip, projects, show, linked);
        dialog.addEventListener("close", () => {
            projects[current].querySelector(".media-frame button").focus({preventScroll: true});
        });
        return;
    }

    for (const [i, project] of projects.entries()) {
        const heading = project.querySelector("h3");
        const button = document.createElement("button");
        button.type = "button";
        button.setAttribute("aria-haspopup", "dialog");
        button.textContent = heading.dataset.label || heading.textContent;
        button.addEventListener("click", () => show(i));
        heading.replaceChildren(button);
    }
    if (linked >= 0) show(linked);

    // Touch screens scroll natively. Also support mouse drags in the phone preview.
    let start;
    strip.addEventListener("pointerdown", event => {
        if (event.pointerType === "mouse" && event.button === 0) start = event.clientX;
    });
    strip.addEventListener("pointercancel", () => { start = null; });
    strip.addEventListener("pointerup", event => {
        if (start == null) return;
        const distance = start - event.clientX;
        start = null;
        if (Math.abs(distance) < 35 || strip.scrollWidth <= strip.clientWidth) return;
        strip.scrollBy({left: Math.sign(distance) * projects[0].offsetWidth});
        const cancel = event => event.stopPropagation();
        strip.addEventListener("click", cancel, {capture: true, once: true});
        setTimeout(() => strip.removeEventListener("click", cancel, true), 0);
    });
}

// Let the local editor read the original articles even when opened from file://.
if (window !== parent && new URLSearchParams(location.search).get("research") === "editor") {
    const projects = Array.from(document.querySelectorAll(".studies article"), article => {
        const heading = article.querySelector("h3");
        const image = article.querySelector("img");
        return {
            id: article.id,
            label: heading.dataset.label || heading.textContent,
            title: image ? heading.textContent : "",
            text: Array.from(article.querySelectorAll("p"), p => p.textContent.trim().replace(/\s+/g, " ")).join("\n\n"),
            image: image ? image.dataset.full || image.getAttribute("src") : "",
            caption: article.querySelector("figcaption")?.textContent || "",
            alt: image?.alt || ""
        };
    });
    parent.postMessage({type: "research", projects}, location.protocol === "file:" ? "*" : location.origin);
} else {
    setup_contact_sheet();
}
