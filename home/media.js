// The media room: one picture in six media, stacked, each showing in a band of its own. A band,
// or its name under it, opens that medium across the whole picture; pressed again, it closes.
export function createMedia(room) {
  const picture = room.querySelector("#sextych");
  const names = [...room.querySelectorAll(".mediums button")];
  const layers = names.map((name) => document.getElementById(name.getAttribute("aria-controls")));

  function show(layer) {
    layers.forEach((other, i) => {
      const on = other === layer && !other.classList.contains("whole");
      other.classList.toggle("whole", on);
      names[i].setAttribute("aria-pressed", String(on));
    });
  }
  names.forEach((name, i) => name.addEventListener("click", () => show(layers[i])));
  // A press on the picture lands on the band under it, or on the medium that covers it.
  picture.addEventListener("click", (event) => { if (layers.includes(event.target)) show(event.target); });
}

// The stage: its film starts only when asked, since it has sound, then carries the browser's own
// controls, and stops once its room is left.
export function createStage(room) {
  const film = room.querySelector("video"), play = room.querySelector(".curtain");
  play.addEventListener("click", () => {
    film.controls = true;
    play.hidden = true;
    film.focus();
    film.play().catch(() => {
      film.controls = false;
      play.hidden = false;
    });
  });
  film.addEventListener("ended", () => {
    film.controls = false;
    play.hidden = false;
    // Back to the poster.
    film.load();
  });
  new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) film.pause(); }).observe(film);
}
