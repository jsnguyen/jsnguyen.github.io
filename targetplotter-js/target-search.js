// Search box that filters the History and Starlist tabs by target name.
// Remove this file, target-search.css and its hook in app.js to drop the search.
export function createTargetSearch(lists) {
    const input = document.createElement('input');
    input.type = 'search';
    input.id = 'target_search';
    input.placeholder = 'Search targets';
    input.setAttribute('aria-label', 'Search targets');
    input.autocomplete = 'off';
    input.spellcheck = false;
    document.querySelector('.target-list-header').after(input);

    function filter(list) {
        const query = input.value.trim().toLowerCase();
        let shown = 0;
        for (const item of list.children) {
            item.hidden = !item.firstElementChild.textContent.toLowerCase().includes(query);
            if (!item.hidden) shown++;
        }
        list.toggleAttribute('data-no-matches', list.children.length > 0 && shown === 0);
    }

    for (const list of lists) new MutationObserver(() => filter(list)).observe(list, {childList: true});
    input.addEventListener('input', () => lists.forEach(filter));
}
