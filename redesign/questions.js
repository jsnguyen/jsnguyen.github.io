// Preview six topics without adding sample projects to the homepage.
function prepare_questions(strip, layout) {
    strip.dataset.layout = "exposure";
    strip.dataset.variant = layout;
    const samples = document.getElementById("follow-ups").content.cloneNode(true);
    for (const slot of strip.querySelectorAll("[data-placeholder]")) slot.remove();
    for (const sample of samples.querySelectorAll("article")) {
        if (strip.childElementCount >= 6) break;
        const source = document.getElementById(sample.dataset.source);
        if (!source) continue;
        sample.append(source.querySelector("figure").cloneNode(true));
        strip.append(sample);
    }
}

function setup_chapters(strip, projects, select) {
    const menu = document.createElement("select");
    menu.setAttribute("aria-label", "Research project");
    for (const project of projects) {
        const title = project.querySelector("h3");
        menu.add(new Option(title.dataset.label || title.textContent, project.id));
    }
    menu.addEventListener("change", () => select(menu.selectedIndex, !menu.matches(":focus-visible")));
    const controls = image_controls(menu, (delta, reveal) => {
        select((menu.selectedIndex + delta + projects.length) % projects.length, reveal);
    });
    controls.classList.add("project-list");
    strip.append(controls);
    return index => menu.selectedIndex = index;
}

function setup_questions(strip, projects, select) {
    strip.style.setProperty("--questions", projects.length);
    const entries = projects.map((project, i) => {
        const title = project.querySelector("h3");
        const answer = document.createElement("div");
        answer.id = project.id + "-answer";
        answer.append(...project.querySelectorAll("p"));
        title.after(answer);
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = title.textContent;
        button.setAttribute("aria-controls", answer.id);
        button.addEventListener("click", () => {
            if (answer.hidden) select(i, true);
        });
        title.replaceChildren(button);
        return {button, answer, figure: project.querySelector("figure")};
    });

    return index => {
        entries.forEach(({button, answer, figure}, i) => {
            button.setAttribute("aria-expanded", i === index);
            button.setAttribute("aria-disabled", i === index);
            answer.hidden = i !== index;
            figure.hidden = i !== index;
        });
    };
}
