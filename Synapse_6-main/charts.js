const NS = "http://www.w3.org/2000/svg";

export const DONUT_COLORS = [
  "#0DB9A5", "#0DB9A5", "#0DB9A5", "#0DB9A5", "#0DB9A5", "#0DB9A5",
];

export const STATUS_COLORS = {
  Closed: "#0DB9A5",
  "In Progress": "#0DB9A5",
  Open: "#F0784B",
  Assigned: "#0DB9A5",
  Pending: "#0DB9A5",
  Unspecified: "#94a3b8",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function svgNode(tag, attrs, label) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  if (label !== undefined) node.textContent = label;
  return node;
}

function empty(target, text) {
  const item = document.createElement("p");
  item.className = "no-data";
  item.textContent = text;
  target.replaceChildren(item);
}

function countLabel(count) {
  return Math.round(count).toLocaleString("en-US");
}

function niceAxis(rawMax, tickCount = 4) {
  const safeMax = Math.max(1, rawMax);
  const roughStep = safeMax / tickCount;
  const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const fraction = roughStep / magnitude;
  let niceFraction;
  if (fraction <= 1) niceFraction = 1;
  else if (fraction <= 1.25) niceFraction = 1.25;
  else if (fraction <= 2) niceFraction = 2;
  else if (fraction <= 2.5) niceFraction = 2.5;
  else if (fraction <= 5) niceFraction = 5;
  else niceFraction = 10;

  const step = niceFraction * magnitude;
  const max = Math.ceil(safeMax / step) * step;
  const steps = Math.max(1, Math.round(max / step));
  return {max, step, steps};
}

function shortBorough(name) {
  const clean = name.toUpperCase();
  if (clean === "STATEN ISLAND") return "Staten Isl.";
  if (clean === "UNSPECIFIED") return "Unspec.";
  return name.toLowerCase().replace(/\b\w/g, letter => letter.toUpperCase());
}

function fullBorough(name) {
  return name.toLowerCase().replace(/\b\w/g, letter => letter.toUpperCase());
}

function formatDay(isoDay) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDay);
  if (!match) return isoDay;
  const month = MONTHS[Number(match[2]) - 1] || match[2];
  return month + " " + match[3];
}

function topRoundedBarPath(x, y, width, height, radius = 4) {
  if (height <= 0) return "";
  const r = Math.min(radius, width / 2, height);
  const right = x + width;
  const bottom = y + height;
  return [
    `M ${x} ${bottom}`,
    `L ${x} ${y + r}`,
    `Q ${x} ${y} ${x + r} ${y}`,
    `L ${right - r} ${y}`,
    `Q ${right} ${y} ${right} ${y + r}`,
    `L ${right} ${bottom}`,
    "Z",
  ].join(" ");
}

export function boroughChart(target, entries, options = {}) {
  if (!entries.length) {
    empty(target, "No boroughs in this view.");
    return;
  }
  const {activeBorough = "", onSelect} = options;
  const rawMax = Math.max(1, ...entries.map(([, count]) => count));
  const {max, steps} = niceAxis(rawMax, 4);

  const left = 58;
  const right = 444;
  const top = 26;
  const floor = 198;
  const available = right - left;
  const chart = svgNode("svg", {
    viewBox: "0 0 460 236",
    role: "img",
    "aria-label": entries.map(([name, count]) => fullBorough(name) + ": " + countLabel(count)).join(", "),
  });

  // Rotated Y-axis label
  chart.append(svgNode("text", {
    x: 14,
    y: (top + floor) / 2,
    "text-anchor": "middle",
    transform: `rotate(-90 14 ${(top + floor) / 2})`,
    class: "axis-title",
  }, "Requests"));

  for (let tick = 0; tick <= steps; tick++) {
    const val = (max * tick) / steps;
    const y = floor - ((floor - top) * tick) / steps;
    chart.append(
      svgNode("line", {x1: left, x2: right, y1: y, y2: y, class: tick === 0 ? "baseline" : "guide"}),
      svgNode("text", {x: left - 8, y: y + 4, "text-anchor": "end", class: "axis"}, countLabel(val)),
    );
  }

  const slot = available / entries.length;
  entries.forEach(([name, count], index) => {
    const barWidth = Math.min(54, slot * 0.62);
    const x = left + index * slot + (slot - barWidth) / 2;
    const proportional = ((floor - top) * count) / max;
    const height = count > 0 ? Math.max(3, proportional) : 0;
    const y = floor - height;
    const isSelected = activeBorough && activeBorough === name;
    const isDimmed = activeBorough && activeBorough !== name;
    const fill = "#0DB9A5";

    const path = svgNode("path", {
      d: topRoundedBarPath(x, y, barWidth, height, 4),
      fill,
      "fill-opacity": isSelected ? "1" : isDimmed ? "0.28" : "0.82",
      class: "borough-bar" + (isDimmed ? " is-dimmed" : ""),
      tabindex: onSelect ? "0" : "-1",
    });
    path.append(svgNode("title", {}, fullBorough(name) + ": " + countLabel(count) + " requests"));

    if (onSelect) {
      path.addEventListener("click", () => onSelect(name));
      path.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect(name);
        }
      });
    }

    chart.append(
      path,
      svgNode("text", {x: x + barWidth / 2, y: y - 7, "text-anchor": "middle", class: "bar-value"}, countLabel(count)),
      svgNode("text", {x: x + barWidth / 2, y: floor + 18, "text-anchor": "middle", class: "axis"}, shortBorough(name)),
    );
  });

  target.replaceChildren(chart);
}

export function dayChart(target, entries) {
  if (!entries.length) {
    empty(target, "No readable dates in this view.");
    return;
  }
  const shown = entries.slice(-20);
  const rawMax = Math.max(1, ...shown.map(([, count]) => count));
  const {max, steps} = niceAxis(rawMax * 1.15, 4);

  const left = 58;
  const right = 442;
  const top = 22;
  const floor = 190;
  const width = right - left;
  const gradientId = "trend-grad-" + Math.random().toString(36).slice(2, 8);

  const chart = svgNode("svg", {
    viewBox: "0 0 460 226",
    role: "img",
    "aria-label": shown.map(([day, count]) => formatDay(day) + ": " + countLabel(count)).join(", "),
  });

  const defs = svgNode("defs", {});
  const grad = svgNode("linearGradient", {id: gradientId, x1: "0", y1: "0", x2: "0", y2: "1"});
  grad.append(
    svgNode("stop", {offset: "0%", "stop-color": "#0DB9A5", "stop-opacity": "0.28"}),
    svgNode("stop", {offset: "100%", "stop-color": "#0DB9A5", "stop-opacity": "0.02"}),
  );
  defs.append(grad);
  chart.append(defs);

  chart.append(svgNode("text", {
    x: 14,
    y: (top + floor) / 2,
    "text-anchor": "middle",
    transform: `rotate(-90 14 ${(top + floor) / 2})`,
    class: "axis-title",
  }, "Requests"));

  for (let tick = 0; tick <= steps; tick++) {
    const val = (max * tick) / steps;
    const y = floor - ((floor - top) * tick) / steps;
    chart.append(
      svgNode("line", {x1: left, x2: right, y1: y, y2: y, class: tick === 0 ? "baseline" : "guide"}),
      svgNode("text", {x: left - 8, y: y + 4, "text-anchor": "end", class: "axis"}, countLabel(val)),
    );
  }

  const padX = shown.length === 1 ? width / 2 : 28;
  const spanX = Math.max(1, width - padX * 2);
  const points = shown.map(([day, count], index) => ({
    day,
    count,
    x: shown.length === 1 ? left + width / 2 : left + padX + (index * spanX) / (shown.length - 1),
    y: floor - ((floor - top) * count) / max,
  }));

  if (points.length > 1) {
    const area = `M ${points[0].x} ${floor} L ` +
      points.map(point => `${point.x} ${point.y}`).join(" L ") +
      ` L ${points[points.length - 1].x} ${floor} Z`;
    const line = "M " + points.map(point => `${point.x} ${point.y}`).join(" L ");
    chart.append(
      svgNode("path", {d: area, fill: `url(#${gradientId})`}),
      svgNode("path", {d: line, class: "trend-line"}),
    );
  }

  const labelEvery = Math.max(1, Math.ceil(shown.length / 7));
  points.forEach(({day, count, x, y}, index) => {
    const point = svgNode("circle", {cx: x, cy: y, r: 4.5, class: "trend-point"});
    point.append(svgNode("title", {}, `${formatDay(day)} (${day}): ${countLabel(count)} requests`));
    chart.append(point);
    if (index % labelEvery === 0 || index === points.length - 1) {
      chart.append(svgNode("text", {x, y: floor + 20, "text-anchor": "middle", class: "axis"}, formatDay(day)));
    }
  });

  target.replaceChildren(chart);
}

export function donutChart(target, entries, total, label, palette = DONUT_COLORS) {
  if (!entries.length || !total) {
    empty(target, "No requests in this view.");
    return;
  }
  const chart = svgNode("svg", {
    viewBox: "0 0 184 184",
    role: "img",
    "aria-label": entries.map(([name, count]) => `${name}: ${countLabel(count)}`).join(", "),
  });

  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  entries.forEach(([name, count], index) => {
    const fraction = count / total;
    const length = circumference * fraction;
    const color = Array.isArray(palette) ? palette[index % palette.length] : (palette[name] || DONUT_COLORS[index % DONUT_COLORS.length]);
    const arc = svgNode("circle", {
      cx: 92,
      cy: 92,
      r: radius,
      fill: "none",
      stroke: color,
      "stroke-opacity": Array.isArray(palette) ? Math.max(0.42, 1 - index * 0.11) : (name === "Open" ? 1 : name === "Unspecified" ? 0.55 : 0.82),
      "stroke-width": 24,
      "stroke-dasharray": `${length} ${Math.max(0, circumference - length)}`,
      "stroke-dashoffset": -offset,
      transform: "rotate(-90 92 92)",
    });
    arc.append(svgNode("title", {}, `${name}: ${countLabel(count)} (${(fraction * 100).toFixed(1)}%)`));
    chart.append(arc);
    offset += length;
  });

  chart.append(
    svgNode("text", {x: 92, y: 90, "text-anchor": "middle", class: "donut-total"}, countLabel(total)),
    svgNode("text", {x: 92, y: 108, "text-anchor": "middle", class: "donut-sub"}, label),
  );
  target.replaceChildren(chart);
}

export function resolutionChart(target, entries) {
  if (!entries.length) {
    empty(target, "No valid closed durations in this view.");
    return;
  }
  const rawMax = Math.max(1, ...entries.map(([, value]) => value.mean));
  const {max, steps} = niceAxis(rawMax, 4);

  const left = 58;
  const right = 444;
  const top = 26;
  const floor = 198;
  const available = right - left;

  const chart = svgNode("svg", {
    viewBox: "0 0 460 236",
    role: "img",
    "aria-label": entries.map(([name, value]) =>
      `${fullBorough(name)}: ${value.mean.toFixed(1)} hours from ${countLabel(value.count)} records`
    ).join(", "),
  });

  chart.append(svgNode("text", {
    x: 14,
    y: (top + floor) / 2,
    "text-anchor": "middle",
    transform: `rotate(-90 14 ${(top + floor) / 2})`,
    class: "axis-title",
  }, "Avg. Resolution Time (hrs)"));

  for (let tick = 0; tick <= steps; tick++) {
    const val = (max * tick) / steps;
    const y = floor - ((floor - top) * tick) / steps;
    chart.append(
      svgNode("line", {x1: left, x2: right, y1: y, y2: y, class: tick === 0 ? "baseline" : "guide"}),
      svgNode("text", {x: left - 8, y: y + 4, "text-anchor": "end", class: "axis"}, countLabel(val)),
    );
  }

  const slot = available / entries.length;
  const minMean = Math.min(...entries.map(([, value]) => value.mean));

  entries.forEach(([name, value], index) => {
    const barWidth = Math.min(54, slot * 0.62);
    const x = left + index * slot + (slot - barWidth) / 2;
    const proportional = ((floor - top) * value.mean) / max;
    const height = value.mean > 0 ? Math.max(3, proportional) : 0;
    const y = floor - height;
    const isLowest = entries.length > 2 && value.mean === minMean;
    const fill = "#0DB9A5";

    const path = svgNode("path", {
      d: topRoundedBarPath(x, y, barWidth, height, 4),
      fill,
      "fill-opacity": isLowest ? "0.58" : "0.88",
    });
    path.append(svgNode("title", {}, `${fullBorough(name)}: ${value.mean.toFixed(1)} hrs (${countLabel(value.count)} closed records)`));

    chart.append(
      path,
      svgNode("text", {x: x + barWidth / 2, y: y - 7, "text-anchor": "middle", class: "bar-value"}, value.mean.toFixed(1)),
      svgNode("text", {x: x + barWidth / 2, y: floor + 18, "text-anchor": "middle", class: "axis"}, shortBorough(name)),
    );
  });

  target.replaceChildren(chart);
}
