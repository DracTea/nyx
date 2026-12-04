// The contract: the one script a page runs before it paints. The server puts it inline in
// <head>, so it is plain JavaScript with no import. It listens on the document for the events
// a view can name and gives each to the runtime; until the runtime has loaded it keeps them,
// in order, so a tap in the page's first moments is answered when the code arrives.
//
// The attribute is Wiz's: jsaction="click:cart.open", several parted by ";", and an action
// with no event named is a click's (jsaction="cart.open"). Ours beside it: ".prevent" and a
// key after the event ("submit.prevent:submit", "keydown.escape:close"), since what must not
// happen has to be stopped here, before the code that would stop it has arrived.
(() => {
  if (window.__rt) return;
  const rt = (window.__rt = { queue: [], run: null });
  const KEYS = { escape: "Escape", enter: "Enter", space: " " };

  function heard(event) {
    // the nearest element that names this event is the one that handles it
    let el = event.target;
    if (!(el instanceof Element)) el = el && el.parentElement;
    for (; el instanceof Element; el = el.parentElement) {
      const spec = el.getAttribute("jsaction");
      if (!spec) continue;
      for (const piece of spec.split(";")) {
        const one = piece.trim();
        if (!one) continue;
        const cut = one.indexOf(":");
        const [type, ...mods] = (cut < 0 ? "click" : one.slice(0, cut).trim()).split(".");
        if (type !== event.type) continue;
        const key = mods.find((mod) => KEYS[mod]);
        if (key && event.key !== KEYS[key]) continue;
        // done here and now: by the time the runtime replays a click, the link has been followed
        if (mods.includes("prevent")) event.preventDefault();
        const action = one.slice(cut + 1).trim();
        if (rt.run) rt.run(action, event, el);
        else rt.queue.push([action, event, el]);
        return;
      }
    }
  }

  for (const type of ["click", "submit", "input", "change", "keydown"])
    document.addEventListener(type, heard, true);
})();
