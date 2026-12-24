import places from "./places.mjs";
import { Matrix4, Vector3 } from "./three-math.mjs";
import topology from "./countries.mjs";
import { feature, geoArea, geoOrthographic, geoPath } from "./geography.mjs";

const rad = Math.PI / 180;
const point = (lat, lon) => new Vector3().setFromSphericalCoords(1, (90 - lat) * rad, lon * rad);
const countries = feature(topology, topology.objects.countries).features;
const areas = new Map(countries.map(shape => [shape.id, geoArea(shape)]));
const neutral = "#c9d5df";
function shade(views, peak) {
  const t = peak === 1 ? 1 : (views - 1) / (peak - 1);
  return `rgb(${Math.round(93-85*t)}, ${Math.round(197-138*t)}, ${Math.round(192-67*t)})`;
}

function flag(code) {
  const span = document.createElement("span");
  const [i] = places[code];
  span.className = "region-flag";
  span.setAttribute("aria-hidden", "true");
  span.style.backgroundPosition = `${-(i % 16) * 20}px ${-Math.floor(i / 16) * 15}px`;
  return span;
}

export function showRegions(section, coverage, rows) {
  const labels = [...section.querySelectorAll("[data-country]"), ...(coverage?.querySelectorAll("[data-country]") ?? [])];
  for (const el of labels) {
    if (places[el.dataset.country]) el.prepend(flag(el.dataset.country));
  }
  const pins = rows.filter(row => places[row.country]).sort((a,b) => b.pageviews - a.pageviews)
    .map(({country, pageviews}) => {
      const [, lat, lon] = places[country];
      const name = labels.find(el => el.dataset.country === country)?.textContent || country;
      return {country, pageviews, name, lat, lon, position:point(lat, lon)};
    });
  if (!pins.length || !section.isConnected) return;
  const peak = pins[0].pageviews;
  const byCode = new Map(pins.map(pin => [pin.country, pin]));
  for (const pin of pins) {
    pin.color = shade(pin.pageviews, peak);
    pin.small = (areas.get(pin.country) || 0) < 0.003;
  }
  const figure = document.createElement("figure");
  figure.className = "traffic-globe";
  const canvas = document.createElement("canvas");
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "Page views by country or region");
  canvas.width = canvas.height = 600;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const caption = document.createElement("figcaption");
  const legend = document.createElement("div");
  legend.className = "globe-legend";
  const scale = document.createElement("span");
  scale.style.background = `linear-gradient(to right, ${shade(1, peak)}, ${shade(peak, peak)})`;
  legend.append(peak === 1 ? "Page views:" : "Page views: 1", scale, peak.toLocaleString("en"));
  figure.append(canvas, caption, legend);
  section.append(figure);
  const radius = 138;
  const projection = geoOrthographic().scale(radius).translate([0,0]);
  const path = geoPath(projection, ctx);
  ctx.setTransform(2, 0, 0, 2, 300, 300);
  const ocean = ctx.createRadialGradient(-50, -65, 8, -24, -30, 180);
  ocean.addColorStop(0, "#f9fdff");
  ocean.addColorStop(0.78, "#eaf6fe");
  ocean.addColorStop(1, "#cee3f0");
  const turn = new Matrix4(), tilt = new Matrix4(), v = new Vector3();
  const grid = [];
  for (let x = -180; x < 180; x += 30) grid.push(Array.from({length:91}, (_,i) => point(i*2-90, x)));
  for (let y = -60; y <= 60; y += 30) grid.push(Array.from({length:181}, (_,i) => point(y, i*2-180)));
  let lat = pins[0].lat, lon = pins[0].lon, selected, animation, drag;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let inView = false, hovering = false, focusing = false, spin, holdUntil = 0;
  function project(pos) {
    v.copy(pos).applyMatrix4(tilt);
    return v.z > 0;
  }
  function circle(x, y, r, fill) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2*Math.PI);
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function draw() {
    tilt.makeRotationX(lat*rad).multiply(turn.makeRotationY(-lon*rad));
    ctx.clearRect(-150, -150, 300, 300);
    circle(0, 0, radius, ocean);
    ctx.strokeStyle = "#9ec5d6";
    ctx.lineWidth = 0.65;
    ctx.stroke();
    ctx.beginPath();
    for (const line of grid) {
      let previous = false;
      for (const p of line) {
        const visible = project(p);
        if (visible) {
          if (previous) ctx.lineTo(radius*v.x, -radius*v.y);
          else ctx.moveTo(radius*v.x, -radius*v.y);
        }
        previous = visible;
      }
    }
    ctx.strokeStyle = "#a2c8dc70";
    ctx.stroke();
    projection.rotate([-lon, -lat]);
    ctx.lineWidth = .6;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#ffffff";
    for (const shape of countries) {
      ctx.beginPath();
      path(shape);
      ctx.fillStyle = byCode.get(shape.id)?.color || neutral;
      ctx.fill();
      ctx.stroke();
    }
    for (const pin of pins) {
      pin.visible = project(pin.position);
      if (!pin.visible) continue;
      pin.x = radius*v.x;
      pin.y = -radius*v.y;
      // Small territories remain visible even when their outline is subpixel.
      if (pin.small || pin === selected) {
        circle(pin.x, pin.y, pin === selected ? 5 : 4, "#fff");
        circle(pin.x, pin.y, pin === selected ? 3.6 : 2.9, pin.color);
      }
    }
  }
  function select(pin) {
    selected = pin;
    if (pin) caption.replaceChildren(flag(pin.country), `${pin.name} · ${pin.pageviews.toLocaleString("en")} ${pin.pageviews === 1 ? "view" : "views"}`);
    else caption.textContent = `${pins.length} ${pins.length === 1 ? "region" : "regions"} in this period`;
    for (const button of section.querySelectorAll(".region-focus")) {
      button.setAttribute("aria-pressed", String(button.parentElement.dataset.country === pin?.country));
    }
  }
  function updateSpin() {
    cancelAnimationFrame(spin);
    if (!inView || hovering || drag || focusing || motion.matches ||
        document.hidden || canvas.matches(":focus-visible")) return;
    let previous = Math.max(performance.now(), holdUntil);
    function step(now) {
      if (!canvas.isConnected) return;
      // A two-minute revolution, capped at 24 redraws/s without catching up after stalls.
      const elapsed = now - previous;
      if (elapsed >= 1000 / 24) {
        previous = now;
        lon = (lon + Math.min(elapsed, 100) * 360 / 120000) % 360;
        draw();
        if (selected && !selected.visible) select(null);
      }
      spin = requestAnimationFrame(step);
    }
    spin = requestAnimationFrame(step);
  }
  function focus(pin) {
    cancelAnimationFrame(animation);
    focusing = true;
    updateSpin();
    select(pin);
    const y0 = lat, x0 = lon;
    const delta = pin.lon - lon - 360 * Math.round((pin.lon - lon) / 360);
    const start = performance.now();
    function frame() {
      if (!canvas.isConnected) return;
      const t = motion.matches ? 1 : Math.min(1, (performance.now()-start) / 550);
      const ease = t*t*(3-2*t);
      lat = y0 + (pin.lat-y0)*ease;
      lon = x0 + delta*ease;
      draw();
      if (t < 1) animation = requestAnimationFrame(frame);
      else {
        focusing = false;
        holdUntil = performance.now() + 3000;
        updateSpin();
      }
    }
    frame();
  }
  for (const cell of section.querySelectorAll("th[data-country]")) {
    const pin = pins.find(p => p.country === cell.dataset.country);
    if (!pin) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "region-focus";
    button.title = "Show " + pin.name + " on the globe";
    button.append(...cell.childNodes);
    button.onclick = () => focus(pin);
    cell.append(button);
  }
  figure.onpointerenter = e => {
    if (e.pointerType === "touch") return;
    hovering = true;
    updateSpin();
  };
  figure.onpointerleave = () => {
    hovering = false;
    updateSpin();
  };
  canvas.onfocus = canvas.onblur = updateSpin;
  canvas.onpointerdown = e => {
    cancelAnimationFrame(animation);
    focusing = false;
    canvas.setPointerCapture(e.pointerId);
    drag = {x:e.clientX, y:e.clientY, lon, lat};
    updateSpin();
  };
  canvas.onpointermove = e => {
    if (!drag) return;
    lon = drag.lon - (e.clientX - drag.x)*.55;
    lat = Math.max(-85, Math.min(85, drag.lat + (e.clientY - drag.y)*.55));
    draw();
    if (selected && !selected.visible) select(null);
  };
  function endDrag(e) {
    drag = null;
    if (e.pointerType === "touch") holdUntil = performance.now() + 3000;
    updateSpin();
  }
  canvas.onpointercancel = endDrag;
  canvas.onpointerup = e => {
    if (drag && Math.hypot(e.clientX-drag.x, e.clientY-drag.y) < 6) {
      const box = canvas.getBoundingClientRect();
      const x = (e.clientX-box.left)*300/box.width-150;
      const y = (e.clientY-box.top)*300/box.height-150;
      const distance = p => Math.hypot(p.x-x, p.y-y);
      let pin = pins.filter(p => p.visible && (p.small || p === selected) && distance(p) < 7)
        .sort((a,b) => distance(a)-distance(b))[0];
      if (!pin) {
        for (const shape of countries) {
          if (!byCode.has(shape.id)) continue;
          ctx.beginPath();
          path(shape);
          if (ctx.isPointInPath((x + 150)*2, (y + 150)*2)) {
            pin = byCode.get(shape.id);
            break;
          }
        }
      }
      if (pin) focus(pin);
    }
    endDrag(e);
  };
  canvas.onkeydown = e => {
    if (!["ArrowLeft","ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    const next = pins.indexOf(selected) + (e.key === "ArrowLeft" ? -1 : 1);
    focus(pins[selected ? (next + pins.length) % pins.length : 0]);
  };
  select(pins[0]);
  draw();
  const visibility = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    updateSpin();
  });
  visibility.observe(canvas);
  motion.addEventListener("change", updateSpin);
  document.addEventListener("visibilitychange", updateSpin);
  return () => {
    visibility.disconnect();
    motion.removeEventListener("change", updateSpin);
    document.removeEventListener("visibilitychange", updateSpin);
    cancelAnimationFrame(spin);
    cancelAnimationFrame(animation);
  };
}
