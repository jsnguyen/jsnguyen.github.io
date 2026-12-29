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
    const previous = image_button("Previous project", "M21 12H3m7-7-7 7 7 7", () => step(-1));
    const next = image_button("Next project", "M3 12h18m-7-7 7 7-7 7", () => step(1));
    controls.append(previous, content, next);
    controls.addEventListener("keydown", event => {
        if (event.key === "ArrowLeft") previous.click();
        if (event.key === "ArrowRight") next.click();
    });
    return controls;
}

function setup_contact_sheet() {
    const strip = document.querySelector(".studies");
    const projects = Array.from(strip.querySelectorAll("article"));
    const dialog = document.createElement("dialog");
    dialog.className = "enlargement";
    dialog.setAttribute("aria-labelledby", "enlarged-title");
    const close = image_button("Close", "M5 5l14 14M19 5 5 19", () => dialog.close());
    const count = document.createElement("span");
    const caption = document.createElement("div");
    caption.setAttribute("aria-live", "polite");
    const frame = document.createElement("div");
    let current = 0;

    function show(i) {
        current = (i + projects.length) % projects.length;
        const project = projects[current];
        const title = document.createElement("h3");
        title.id = "enlarged-title";
        title.textContent = project.querySelector("h3").textContent;
        frame.replaceChildren(project.querySelector("img").cloneNode());
        caption.replaceChildren(title, project.querySelector("p").cloneNode(true));
        count.textContent = String(current + 1).padStart(2, "0") + " / " + String(projects.length).padStart(2, "0");
        if (!dialog.open) dialog.showModal();
        dialog.scrollTop = 0;
    }

    const controls = image_controls(count, delta => show(current + delta));
    controls.append(close);
    dialog.append(controls, frame, caption);
    document.body.append(dialog);
    dialog.addEventListener("click", event => {
        if (event.target !== dialog) return;
        const box = dialog.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    });
    for (const [i, project] of projects.entries()) {
        const heading = project.querySelector("h3");
        const button = document.createElement("button");
        button.type = "button";
        button.setAttribute("aria-haspopup", "dialog");
        button.textContent = heading.textContent;
        button.addEventListener("click", () => show(i));
        heading.replaceChildren(button);
    }
    const linked = projects.findIndex(project => "#" + project.id === location.hash);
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

setup_contact_sheet();
