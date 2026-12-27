const calmMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- Phone menu ---------- */

const menuButton = document.querySelector(".menu-toggle");
const siteNav = document.getElementById("site-nav");

function setMenu(open) {
  siteNav.classList.toggle("is-open", open);
  document.documentElement.classList.toggle("menu-open", open);
  menuButton.setAttribute("aria-expanded", String(open));
  menuButton.textContent = open ? "Close" : "Menu";
}

menuButton.addEventListener("click", () => {
  setMenu(!siteNav.classList.contains("is-open"));
});

siteNav.addEventListener("click", (event) => {
  if (event.target.closest("a")) setMenu(false);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && siteNav.classList.contains("is-open")) {
    setMenu(false);
    menuButton.focus();
  }
});

/* ---------- Mark the section you are reading in the menu ---------- */

const navLinks = new Map(
  [...siteNav.querySelectorAll("a")].map((link) => [link.hash.slice(1), link])
);

const sectionObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      navLinks.forEach((link, id) => {
        if (id === entry.target.id) link.setAttribute("aria-current", "true");
        else link.removeAttribute("aria-current");
      });
    });
  },
  { rootMargin: "-35% 0px -60% 0px" }
);

document.querySelectorAll("main > section[id]").forEach((section) => {
  sectionObserver.observe(section);
});

/* ---------- Ranking log: draw one line per search term ---------- */

const ranks = document.getElementById("ranks");
const SVG = "http://www.w3.org/2000/svg";
const CHART_HEIGHT = 46;
const BAND_HEIGHT = 34;

const ordinal = (n) => {
  const ending = { 1: "st", 2: "nd", 3: "rd" }[n % 10];
  return n + (ending && Math.floor(n / 10) !== 1 ? ending : "th");
};

const describe = (position) => (position ? ordinal(position) : "Not ranked");

const shape = (name, attributes) => {
  const node = document.createElementNS(SVG, name);
  Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
  return node;
};

if (ranks) {
  // Days since the first check. A second check on the same day sits half a day later.
  const dates = ranks.dataset.checks.split(",");
  const dayNumber = (date) => Date.parse(date) / 86400000;
  const days = dates.map(
    (date, i) => dayNumber(date) - dayNumber(dates[0]) + (date === dates[i - 1] ? 0.5 : 0)
  );
  const lastDay = days[days.length - 1];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const shortDate = (date) => `${Number(date.slice(8))} ${months[Number(date.slice(5, 7)) - 1]}`;

  const tip = document.createElement("div");
  tip.className = "ranks__tip";
  tip.setAttribute("aria-hidden", "true");
  tip.hidden = true;
  ranks.parentElement.append(tip);

  // On phones the rows are laid out as a grid. These roles keep the table
  // readable as a table for screen readers.
  const roles = { TABLE: "table", THEAD: "rowgroup", TBODY: "rowgroup", TR: "row", TD: "cell" };
  [ranks, ...ranks.querySelectorAll("thead, tbody, tr, th, td")].forEach((node) => {
    node.setAttribute("role", roles[node.tagName] || (node.scope === "row" ? "rowheader" : "columnheader"));
  });

  const charts = [...ranks.querySelectorAll("[data-log]")].map((cell) => {
    // "-" is not ranked (0), a blank is a day with no check
    const checks = cell.dataset.log
      .split(",")
      .map((value, i) => ({ date: dates[i], day: days[i], position: value === "-" ? 0 : Number(value), known: value !== "" }))
      .filter((check) => check.known);

    const svg = shape("svg", { role: "img" });
    svg.setAttribute(
      "aria-label",
      checks.map((check) => `${shortDate(check.date)}: ${describe(check.position)}`).join(", ")
    );
    cell.append(svg);

    const chart = { svg, checks, x: () => 0, y: () => 0 };

    chart.draw = () => {
      const width = cell.clientWidth;
      if (!width) return;

      chart.x = (check) => 6 + (check.day / lastDay) * (width - 12);
      chart.y = (check) =>
        check.position ? 6 + ((check.position - 1) / 9) * (BAND_HEIGHT - 11) : CHART_HEIGHT - 5;

      const points = checks.map((check) => ({ ...check, px: chart.x(check), py: chart.y(check) }));
      const last = points[points.length - 1];
      const lines = shape("g", {});

      points.slice(1).forEach((point, i) => {
        const from = points[i];
        const out = !from.position && !point.position;
        lines.append(
          shape("path", {
            class: out ? "climb__line climb__line--out" : "climb__line",
            d: `M${from.px} ${from.py}L${point.px} ${point.py}`,
          })
        );
      });

      lines.append(
        shape("circle", {
          class: last.position ? "climb__dot" : "climb__dot climb__dot--out",
          cx: last.px,
          cy: last.py,
          r: 5,
        })
      );

      svg.setAttribute("viewBox", `0 0 ${width} ${CHART_HEIGHT}`);
      svg.replaceChildren(
        shape("rect", { class: "climb__band", x: 0, y: 0, width, height: BAND_HEIGHT }),
        lines
      );
      chart.lines = lines;
    };

    // Point at a line to read the date and position
    const cursor = shape("line", { class: "climb__cursor", y1: 0, y2: CHART_HEIGHT });
    const marker = shape("circle", { class: "climb__dot", r: 5 });

    svg.addEventListener("pointermove", (event) => {
      const box = svg.getBoundingClientRect();
      const pointer = event.clientX - box.left;
      const near = checks.reduce((a, b) =>
        Math.abs(chart.x(b) - pointer) < Math.abs(chart.x(a) - pointer) ? b : a
      );
      const x = chart.x(near);

      cursor.setAttribute("x1", x);
      cursor.setAttribute("x2", x);
      marker.setAttribute("cx", x);
      marker.setAttribute("cy", chart.y(near));
      svg.append(cursor, marker);

      const value = document.createElement("b");
      value.textContent = describe(near.position);
      tip.replaceChildren(value, ` on ${shortDate(near.date)}`);
      tip.hidden = false;

      const frame = ranks.parentElement.getBoundingClientRect();
      const half = tip.offsetWidth / 2;
      const left = box.left - frame.left + x;
      tip.style.left = `${Math.min(Math.max(left, half), frame.width - half)}px`;
      tip.style.top = `${box.top - frame.top}px`;
    });

    svg.addEventListener("pointerleave", () => {
      cursor.remove();
      marker.remove();
      tip.hidden = true;
    });

    return chart;
  });

  const drawAll = () => charts.forEach((chart) => chart.draw());
  const resizeObserver = new ResizeObserver(drawAll);
  resizeObserver.observe(ranks);
  drawAll();

  // The lines draw themselves once, the first time the log comes into view
  if (!calmMotion) {
    const climbObserver = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        climbObserver.disconnect();
        charts.forEach((chart, i) => {
          chart.svg.animate(
            { clipPath: ["inset(-10px 100% -10px 0)", "inset(-10px -10px -10px 0)"] },
            { duration: 1100, delay: i * 45, easing: "cubic-bezier(.3, .6, .2, 1)", fill: "backwards" }
          );
        });
      },
      { threshold: 0.12 }
    );
    climbObserver.observe(ranks);
  }
}

/* ---------- Copy the email address ---------- */

document.querySelectorAll(".copy").forEach((button) => {
  if (!navigator.clipboard) return;
  button.hidden = false;

  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.copy);
      button.textContent = "Copied";
    } catch {
      button.textContent = "Couldn’t copy";
    }
    setTimeout(() => (button.textContent = "Copy"), 2000);
  });
});

/* ---------- Contact form: open the message in the visitor's email app ---------- */

const contactForm = document.getElementById("contact-form");

contactForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const data = new FormData(contactForm);
  const field = (name) => String(data.get(name)).trim();
  const body = `Name: ${field("name")}\nEmail: ${field("email")}\n\n${field("message")}`;

  document.getElementById("form-status").textContent =
    "Your email app should now be open with the message ready. If it isn’t, write to harishk9270@gmail.com.";

  window.location.href =
    `mailto:harishk9270@gmail.com?subject=${encodeURIComponent(field("subject"))}&body=${encodeURIComponent(body)}`;
});

/* ---------- Footer year ---------- */

document.getElementById("year").textContent = new Date().getFullYear();
