function setup_carousel(list) {
    const buttons = Array.from(list.querySelectorAll("button"));
    const count = buttons.length;
    let position = 0;

    for (const [i, button] of buttons.entries()) {
        const label = document.createElement("span");
        label.append(button.lastChild);
        button.append(label);

        button.addEventListener("keydown", event => {
            const step = {ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1}[event.key];
            if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
            event.preventDefault();
            const next = buttons[(i + step + count) % count];
            next.focus({preventScroll: true});
            next.click();
        });
    }

    return function update(index) {
        // Keep whole turns so crossing the first project takes just one step.
        const delta = (index - position % count + count) % count;
        position += delta > count / 2 ? delta - count : delta;
        for (const [i, button] of buttons.entries()) {
            const distance = Math.abs(i - index);
            button.toggleAttribute("data-labeled", distance <= 1 || distance === count - 1);
            button.style.setProperty("--angle", (i - position) * 360 / count + "deg");
        }
    };
}
