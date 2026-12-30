function setup_book(dialog, projects, leaf, notes, render) {
    const compact = matchMedia("(max-width: 44rem)");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const controls = dialog.querySelector(".image-controls");
    const board = document.createElement("div");
    const hinge = document.createElement("div");
    board.className = "back-board";
    hinge.className = "hinge";
    dialog.classList.add("book");
    leaf.className = "leaf";
    notes.className = "notes";
    board.append(controls, notes);
    hinge.append(leaf);
    dialog.append(board, hinge);

    let selected = null;
    let moving = false;
    let closing = false;
    let opening = null;
    const size = new ResizeObserver(() => {
        if (selected) fit(selected);
    });

    function fit(project) {
        const box = project.getBoundingClientRect();
        dialog.style.setProperty("--ratio", box.width / box.height);
    }

    function arrange() {
        const image = dialog.querySelector(".leaf img, .notes img");
        if (!image) return;
        if (compact.matches) notes.prepend(image);
        else leaf.append(image);
    }
    compact.addEventListener("change", arrange);

    // Use the printed cover at its actual shelf size, then enlarge it uniformly.
    // The photograph on the reverse shares its hinge and cannot turn separately.
    async function travel(project, returning) {
        if (reduced.matches) return;
        const source = project.getBoundingClientRect();
        const page = board.getBoundingClientRect();
        const jacket = project.cloneNode(true);
        jacket.removeAttribute("id");
        jacket.className = "jacket";
        jacket.inert = true;
        jacket.style.width = source.width + "px";
        jacket.style.height = source.height + "px";
        jacket.style.transform = `scale(${page.width / source.width})`;
        hinge.append(jacket);

        // The transform origin is the middle of the spine, even on a single page.
        const x = source.left - page.left;
        const y = source.top - page.top + (source.height - page.height) / 2;
        const start = `translate(${x}px, ${y}px) scale(${source.width / page.width})`;
        const timing = {duration: returning ? 540 : 680, direction: returning ? "reverse" : "normal", fill: "both"};
        const lift = dialog.animate([
            {transform: start, easing: "cubic-bezier(.34, 0, .28, 1)"},
            {transform: "translate(0, 0) scale(1)", offset: 0.9},
            {transform: "none"}
        ], timing);
        const turn = hinge.animate([
            {transform: "rotateY(0deg)"},
            {transform: "rotateY(0deg)", offset: 0.28, easing: "cubic-bezier(.42, 0, .28, 1)"},
            {transform: "rotateY(-180deg)"}
        ], timing);
        if (!returning) opening = [lift, turn];
        try {
            await Promise.allSettled([lift.finished, turn.finished]);
        } finally {
            opening = null;
            lift.cancel();
            turn.cancel();
            jacket.remove();
        }
    }

    function put_down() {
        size.disconnect();
        selected.classList.remove("borrowed");
        selected = null;
    }

    async function change(index) {
        if (moving) return;
        moving = true;
        try {
            if (selected) {
                await travel(selected, true);
                put_down();
            }
            if (index == null || closing) {
                dialog.close();
                return;
            }
            selected = projects[index];
            if (dialog.open || location.hash === "#" + selected.id) {
                selected.scrollIntoView({block: "nearest", inline: "nearest", behavior: "instant"});
            }
            fit(selected);
            size.observe(selected);
            render(index);
            arrange();
            notes.scrollTop = 0;
            selected.classList.add("borrowed");
            await travel(selected, false);
            if (closing) {
                put_down();
                dialog.close();
            }
        } finally {
            moving = false;
            closing = false;
            dialog.classList.remove("closing");
        }
    }

    function close() {
        if (closing) return;
        closing = true;
        dialog.classList.add("closing");
        // Escape during pickup retraces just the part of the trip already made.
        if (opening) {
            for (const animation of opening) {
                if (animation.currentTime > 0) animation.reverse();
                else animation.cancel();
            }
        }
        change(null);
    }
    dialog.addEventListener("cancel", event => {
        event.preventDefault();
        close();
    });
    return {open: change, close};
}
