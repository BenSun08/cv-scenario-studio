// Inlined after the original G1 definitions by build_prototype_v4.mjs.
// All art is genuine raster imagery. Closed and open rows are registered using
// measured source-pixel offsets; each open door has its own clipping region.
function allowedPassengerDirections(kind) {
  return kind === "wheelchair" || kind === "stroller"
    ? ["boarding", "alighting"] : ["alighting"];
}

function VehicleView({ view, doors }) {
  const art = V4_ART[view];
  const summary = doors.map((open, index) => "Door " + (index + 1) + " " + (open ? "OPEN" : "CLOSED")).join(", ");
  return g.jsxs("div", {
    className: "vehicle-art vehicle-art-" + view,
    role: "img", "aria-label": (view === "side" ? "Side view: " : "Top view: ") + summary,
    style: { aspectRatio: art.width + " / " + art.cellHeight },
    children: [
      g.jsx("img", { className: "vehicle-raster", src: art.src, alt: "", "aria-hidden": true, draggable: false }),
      ...art.doors.map(region => {
        const [left, top, right, bottom] = region.box;
        const open = doors[region.number - 1];
        return g.jsx("div", {
          className: "door-image-layer", "data-view": view, "data-door": region.number,
          "data-state": open ? "open" : "closed", hidden: !open, "aria-hidden": true,
          style: { clipPath: "inset(" + top + "% " + (100-right) + "% " + (100-bottom) + "% " + left + "%)" },
          children: g.jsx("img", {
            className: "vehicle-raster", src: art.src, alt: "", draggable: false,
            style: { top: -(art.openOffsetY / art.cellHeight * 100) + "%" }
          })
        }, region.number);
      }),
      ...art.doors.map(region => g.jsxs("span", {
        className: "vehicle-door-label " + (doors[region.number-1] ? "is-open" : "is-closed"),
        "data-view": view, "data-door-label": region.number,
        style: { left: region.labelX + "%", top: art.labelY + "%" },
        children: [g.jsx("b", {children: region.number + " 门"}),
          g.jsx("small", {children: doors[region.number-1] ? "OPEN" : "CLOSED"})]
      }, region.number))
    ]
  });
}
