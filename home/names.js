// The six media, in the order the page takes them, and what the page calls them.
export const MEDIA = ["stone", "paint", "thread", "sequin", "paper", "light"];
export const NAMES = { stone: "Stone", paint: "Paint", thread: "Thread", sequin: "Sequins", paper: "Paper", light: "Light" };

// Fills a row of words with the media, as radio buttons the arrow keys move between, and calls
// choose(index) when one is picked. show(index) marks one without calling it.
export function mediaSwitch(row, choose) {
  const buttons = MEDIA.map((medium) => {
    const button = document.createElement("button");
    Object.assign(button, { type: "button", textContent: NAMES[medium] });
    button.dataset.medium = medium;
    button.setAttribute("role", "radio");
    return button;
  });
  row.replaceChildren(...buttons);
  return radios(buttons, choose);
}

export function radios(buttons, choose) {
  const show = (index) => buttons.forEach((b, i) => {
    b.setAttribute("aria-checked", String(i === index));
    b.tabIndex = i === index ? 0 : -1;
  });
  buttons.forEach((button, i) => {
    button.addEventListener("click", () => { show(i); choose(i); });
    button.addEventListener("keydown", (event) => {
      const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (!by) return;
      event.preventDefault();
      const next = (i + by + buttons.length) % buttons.length;
      buttons[next].focus();
      show(next);
      choose(next);
    });
  });
  show(Math.max(0, buttons.findIndex((b) => b.getAttribute("aria-checked") === "true")));
  return show;
}
