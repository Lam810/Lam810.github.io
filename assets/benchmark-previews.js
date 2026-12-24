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
    toggle.dataset.playing = String(playing);
    toggle.title = playing ? "Pause previews" : "Play previews";
    toggle.setAttribute("aria-label", toggle.title);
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
