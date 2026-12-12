(() => {
  const previews = [...document.querySelectorAll("#benchmark-previews img[data-animation]")];
  const toggle = document.querySelector(".benchmark-toggle");
  if (!previews.length || !toggle) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const posters = previews.map((preview) => preview.getAttribute("src"));
  let playing = !reducedMotion.matches;

  function render() {
    previews.forEach((preview, index) => {
      preview.src = playing ? preview.dataset.animation : posters[index];
    });
    toggle.textContent = playing ? "Pause GIFs" : "Play GIFs";
  }

  toggle.addEventListener("click", () => {
    playing = !playing;
    render();
  });
  reducedMotion.addEventListener("change", (event) => {
    playing = !event.matches;
    render();
  });

  render();
  toggle.hidden = false;
})();
