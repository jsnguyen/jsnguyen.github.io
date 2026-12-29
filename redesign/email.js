(() => {
    const link = document.createElement("a");
    link.href = "#";
    link.innerHTML = '<img src="icons/envelope.svg" alt="Email">';
    link.addEventListener("click", event => {
        event.preventDefault();
        window.location.href = "mailto:" + atob("anNuQHVjc2QuZWR1");
    });
    document.querySelector(".social-icons").append(link);
})();
