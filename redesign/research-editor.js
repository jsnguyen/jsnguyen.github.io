const source = document.getElementById("source");
const loading = document.getElementById("loading");
const list = document.getElementById("projects");
const form = document.querySelector("form");
const file = document.getElementById("file");
const preview = document.getElementById("preview");
const restore = document.getElementById("restore");
const reset = document.getElementById("reset");
const output = document.getElementById("prompt");
const copy = document.getElementById("copy");
const status_line = document.getElementById("status");
const attachments = document.getElementById("attachments");
const fields = {label: "Short title", title: "Heading", text: "Research text", caption: "Caption", alt: "Alt text"};
const drafts = [];
let current;
let last_copy = "";

function changes(draft, attachment) {
    const {original, values, replacement} = draft;
    const edits = [];
    for (const [key, label] of Object.entries(fields)) {
        const value = values[key].trim();
        if (original[key] === value) continue;
        const quoted = value.split("\n").map(line => "> " + line).join("\n");
        edits.push(value ? label + "\n" + quoted : "Clear the " + label.toLowerCase() + ".");
    }
    if (replacement) {
        edits.push("Use attachment " + attachment + " (" + JSON.stringify(replacement.name) + ") for the photograph and generate its matching thumbnail.");
        if (values.alt.trim() === original.alt) edits.push("Update the alt text to describe the new photograph.");
    }
    if (!edits.length) return "";
    if (!original.image) edits.unshift("Fill the placeholder when the project is complete. Ask me for any missing content.");
    return ["## " + original.label + " (#" + original.id + ")", ...edits].join("\n\n");
}

function update_prompt() {
    const images = drafts.filter(draft => draft.replacement);
    const sections = drafts.map(draft => changes(draft, images.indexOf(draft) + 1));
    const edits = sections.filter(Boolean);
    const instructions = "Update only the Research section of jayke.io in index.html and its related image assets. " +
        "Use the quoted wording exactly, removing the first > and space from each quoted line. Preserve paragraph breaks. " +
        "Keep all other fields, the project order and the layout unchanged. " +
        "Check the desktop and mobile layouts. Do not publish.";
    output.value = edits.length ? [instructions, ...edits].join("\n\n") : "";
    output.placeholder = "Your changes will appear here.";
    copy.disabled = !output.value;
    reset.disabled = !sections[drafts.indexOf(current)];
    let message = edits.length === 1 ? "1 project changed." : edits.length + " projects changed.";
    if (!edits.length) message = "Choose a project and edit any field.";
    attachments.hidden = !images.length;
    const files = images.map((draft, i) => (i + 1) + ". " + draft.original.label + " • " + draft.replacement.name);
    attachments.textContent = "Attach in chat in this order\n" + files.join("\n");
    if (drafts.some(draft => draft.pending)) {
        copy.disabled = true;
        output.value = "";
        message = "Loading image…";
    }
    if (message !== status_line.textContent) status_line.textContent = message;
}

function display_image(img, draft) {
    const url = draft.replacement?.url || draft.original.image;
    img.hidden = !url;
    if (url) img.src = new URL(url, source.src).href;
    else img.removeAttribute("src");
}

function select_project(draft) {
    current = draft;
    for (const item of drafts) item.button.setAttribute("aria-pressed", item === draft);
    for (const key of Object.keys(fields)) form.elements[key].value = draft.values[key];
    display_image(preview, draft);
    preview.alt = draft.values.alt;
    document.getElementById("filename").textContent = draft.replacement?.name || "";
    restore.hidden = !draft.replacement;
    update_prompt();
}

function replace_image(draft, replacement) {
    draft.pending = null;
    if (draft.replacement) URL.revokeObjectURL(draft.replacement.url);
    draft.replacement = replacement;
    display_image(draft.button.querySelector("img"), draft);
    if (current === draft) select_project(draft);
    else update_prompt();
}

form.addEventListener("submit", event => event.preventDefault());
form.addEventListener("input", event => {
    const {name, value} = event.target;
    if (!Object.hasOwn(fields, name)) return;
    current.values[name] = value;
    if (name === "label") current.button.querySelector("span").textContent = value.trim() || current.original.label;
    if (name === "alt") preview.alt = value;
    update_prompt();
});
document.getElementById("choose").addEventListener("click", () => file.click());
file.addEventListener("change", async () => {
    const image = file.files[0];
    if (!image) return;
    file.value = "";
    const draft = current;
    const test = new Image();
    test.src = URL.createObjectURL(image);
    draft.pending = test;
    update_prompt();
    try {
        await test.decode();
    } catch {
        URL.revokeObjectURL(test.src);
        if (draft.pending !== test) return;
        draft.pending = null;
        update_prompt();
        status_line.textContent = "This image could not be opened. Choose a different file.";
        return;
    }
    // A newer selection or a reset takes precedence over a slow decode.
    if (draft.pending !== test) return URL.revokeObjectURL(test.src);
    replace_image(draft, {name: image.name, url: test.src});
});
restore.addEventListener("click", () => {
    replace_image(current, null);
    document.getElementById("choose").focus();
});
reset.addEventListener("click", () => {
    if (!confirm("Discard edits to this project?")) return;
    current.values = {...current.original};
    current.button.querySelector("span").textContent = current.original.label;
    replace_image(current, null);
    form.elements.label.focus();
});
copy.addEventListener("click", async () => {
    const text = output.value;
    try {
        await navigator.clipboard.writeText(text);
        last_copy = text;
        if (output.value === text) status_line.textContent = "Prompt copied.";
    } catch {
        output.closest("details").open = true;
        output.focus();
        output.select();
        status_line.textContent = "Copy the selected prompt with ⌘C or Ctrl+C.";
    }
});
window.addEventListener("beforeunload", event => {
    if (drafts.some(draft => draft.pending) || (output.value && output.value !== last_copy)) {
        event.preventDefault();
        event.returnValue = true;
    }
});

// The only message is the homepage's initial text and image paths. Drafts stay in this tab.
window.addEventListener("message", event => {
    if (event.source !== source.contentWindow || event.data?.type !== "research") return;
    if (event.origin !== location.origin && !(location.protocol === "file:" && event.origin === "null")) return;
    for (const original of event.data.projects) {
        const button = document.createElement("button");
        const thumb = document.createElement("img");
        const name = document.createElement("span");
        const draft = {original, button, values: {...original}};
        thumb.alt = "";
        display_image(thumb, draft);
        name.textContent = original.label;
        button.append(thumb, name);
        button.addEventListener("click", () => select_project(draft));
        list.append(button);
        drafts.push(draft);
    }
    select_project(drafts[0]);
    loading.remove();
    source.remove();
    document.querySelector("main").hidden = false;
});
source.src = "../index.html?research=editor";
setTimeout(() => {
    if (!drafts.length) loading.textContent = "Couldn’t load the projects. Open this editor alongside the original website files.";
}, 5000);
