/* ==========================================================================
   content.js — the data layer
   Semester 1: content/plan.md, content/weeks/week-NN.md, images/weeks/week-NN.jpg
   Semester 2: content/semester-2/plan.md and YYYY-MM-DD.md, and
   images/semester-2/YYYY-MM-DD.jpg. No build step, no dependency.
   ========================================================================== */

const VLD = (() => {
  const semester = window.VLDSemester === 2 ? 2 : 1;

  // Text written for the other semester is dropped before anything animates.
  document.querySelectorAll("[data-sem]").forEach((el) => {
    if (el.dataset.sem !== String(semester)) el.remove();
  });

  const CONFIG = {
    weeks: 16,
    contentBase: "content/weeks/",
    imageBase: "images/weeks/",
    planFile: "content/plan.md",
    s2: {
      contentBase: "content/semester-2/",
      imageBase: "images/semester-2/",
      planFile: "content/semester-2/plan.md",
    },
    // Convention is week-NN.jpg; anything else is named in the entry's `image:`.
    imageExt: "jpg",
    source: {
      title: "21 Photography Tips for Intermediate Photographers",
      author: "Spencer Cox",
      site: "Photography Life",
      url: "https://photographylife.com/photography-tips-for-intermediate-photographers",
    },
  };

  /* ---------- helpers ---------- */

  const pad = (n) => String(n).padStart(2, "0");

  const esc = (s) =>
    String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const oneLine = (s) => String(s || "").replace(/\s+/g, " ").trim();

  /* ---------- Markdown subset: paragraphs, bold, italic, links, lists, quotes */

  function inline(text) {
    return esc(text)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
      .replace(/_([^_\n]+)_/g, "<em>$1</em>")
      .replace(
        /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
      )
      .replace(/\n/g, "<br>");
  }

  function markdown(src) {
    if (!src || !src.trim()) return "";
    return src
      .trim()
      .split(/\n{2,}/)
      .map((block) => {
        const lines = block.split("\n");
        if (lines.every((l) => /^\s*[-*+]\s+/.test(l))) {
          return `<ul>${lines
            .map((l) => `<li>${inline(l.replace(/^\s*[-*+]\s+/, ""))}</li>`)
            .join("")}</ul>`;
        }
        if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) {
          return `<ol>${lines
            .map((l) => `<li>${inline(l.replace(/^\s*\d+[.)]\s+/, ""))}</li>`)
            .join("")}</ol>`;
        }
        if (lines.every((l) => /^\s*>\s?/.test(l))) {
          return `<blockquote>${inline(
            lines.map((l) => l.replace(/^\s*>\s?/, "")).join("\n")
          )}</blockquote>`;
        }
        return `<p>${inline(block)}</p>`;
      })
      .join("");
  }

  /* ---------- frontmatter ---------- */

  function parseFile(raw) {
    const match = raw.match(/^﻿?---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n)?([\s\S]*)$/);
    if (!match) return { meta: {}, body: raw.trim() };
    const meta = {};
    match[1].split(/\r?\n/).forEach((line) => {
      const m = line.match(/^\s*([A-Za-z_][\w-]*)\s*:\s*(.*)$/);
      if (m) meta[m[1].toLowerCase()] = m[2].trim().replace(/^["']|["']$/g, "");
    });
    return { meta, body: match[2].trim() };
  }

  /* ---------- dates ---------- */

  function toDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "").trim());
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  }

  const dateLabel = (d) =>
    d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const dateShort = (d) => d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
  const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  // ?today=2026-10-20 previews the site as it will look on that date.
  function today() {
    const override = toDate(new URLSearchParams(location.search).get("today"));
    const now = override || new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  /* ---------- reading ----------
     When the author has linked GitHub on this device, files are read straight
     from the repository so a just-published entry shows immediately. Everyone
     else reads the published copy.
  --------------------------------------------------------------------- */

  const author = () =>
    window.VLDAuthor && window.VLDAuthor.connected() ? window.VLDAuthor : null;

  async function readText(path) {
    const a = author();
    if (a) {
      try {
        const text = await a.readText(path);
        if (text !== null) return text;
      } catch (e) {
        /* fall back to the published copy */
      }
    }
    try {
      const res = await fetch(path, { cache: "no-cache" });
      return res.ok ? res.text() : null;
    } catch (e) {
      return null;
    }
  }

  // Resolves to the image's natural size, or null if it can't be loaded.
  function probe(url) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () =>
        resolve(img.naturalWidth > 0 ? { w: img.naturalWidth, h: img.naturalHeight } : null);
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  async function findImage(base, stem, explicit) {
    const name = explicit && explicit.trim() ? explicit.trim() : `${stem}.${CONFIG.imageExt}`;
    const path = name.includes("/") ? name : base + name;
    const size = await probe(path);
    if (size) return { src: path, ...size };
    const a = author();
    if (a) {
      const raw = a.rawUrl(path);
      const url = raw ? `${raw}?t=${Date.now()}` : "";
      const rawSize = url ? await probe(url) : null;
      if (rawSize) return { src: url, ...rawSize };
    }
    return null;
  }

  /* ---------- plan ---------- */

  async function loadPlan() {
    const plan = {};
    const text = (await readText(CONFIG.planFile)) || "";
    text.split(/\r?\n/).forEach((line) => {
      if (!line.trim() || line.trim().startsWith("#")) return;
      const [wk, tip, title, ...rest] = line.split("|").map((s) => s.trim());
      const n = parseInt(wk, 10);
      if (n) plan[n] = { tip: tip && tip !== "-" ? tip : "", title: title || "", desc: rest.join(" | ").trim() };
    });
    return plan;
  }

  /* ---------- weeks ---------- */

  async function loadWeek(n, plan, now) {
    const file = `${CONFIG.contentBase}week-${pad(n)}.md`;
    const raw = await readText(file);
    const { meta, body } = parseFile(raw || "");
    const date = toDate(meta.date) || new Date(2026, 8, 1 + 7 * (n - 1));
    const isPlanning = n === 1 || (meta.kind || "").toLowerCase() === "planning";
    const planned = plan[n] || { tip: "", title: "", desc: "" };

    const note = isPlanning ? oneLine(meta.note) || oneLine(body) : "";
    const reflection = isPlanning ? "" : body;
    const written = isPlanning ? Boolean(note) : Boolean(reflection.trim());
    // Upcoming, unwritten weeks cannot have a photo yet — skip the request.
    const mayHavePhoto = !isPlanning && (Boolean(meta.image) || written || date <= now);
    const photo = mayHavePhoto ? await findImage(CONFIG.imageBase, `week-${pad(n)}`, meta.image) : null;
    const image = photo ? photo.src : "";

    return {
      semester: 1,
      index: n - 1,
      week: n,
      num: pad(n),
      name: `Week ${n}`,
      openLabel: `week ${pad(n)}`,
      url: `week.html?w=${pad(n)}`,
      draftKey: `vld-draft-${pad(n)}`,
      commitName: `Week ${n}`,
      imageBase: CONFIG.imageBase,
      imageStem: `week-${pad(n)}`,
      extra: "",
      source: null,
      file,
      date,
      dateISO: isoOf(date),
      dateLabel: dateLabel(date),
      dateShort: dateShort(date),
      isPlanning,
      graded: !isPlanning,
      tip: planned.tip,
      planTitle: planned.title,
      description: planned.desc,
      concept: oneLine(meta.concept) || planned.title,
      settings: oneLine(meta.settings),
      note,
      reflection,
      html: markdown(reflection),
      image,
      imageW: photo ? photo.w : 0,
      imageH: photo ? photo.h : 0,
      hasImage: Boolean(image),
      hasReflection: Boolean(reflection.trim()),
      written,
      status: written ? "written" : date > now ? "upcoming" : "open",
    };
  }

  /* ---------- Semester 2: one entry per date ---------- */

  const breaks = [];

  async function loadPlan2() {
    const text = (await readText(CONFIG.s2.planFile)) || "";
    const sessions = [];
    breaks.length = 0;
    text.split(/\r?\n/).forEach((line) => {
      if (!line.trim() || line.trim().startsWith("#")) return;
      const c = line.split("|").map((x) => x.trim());
      if (c[0].toLowerCase() === "break") {
        const from = toDate(c[1]);
        const to = toDate(c[2]);
        if (from && to) breaks.push({ from, to, name: c[3] || "Break", range: `${dateShort(from)} – ${dateLabel(to).replace(/^\S+ /, "")}` });
        return;
      }
      if (!toDate(c[0])) return;
      sessions.push({
        iso: c[0],
        title: c[1] || "",
        desc: c[2] || "",
        extra: c[3] || "",
        source: /^https:\/\//.test(c[5] || "") ? { title: c[4] || c[5], url: c[5] } : null,
      });
    });
    return sessions.sort((a, b) => a.iso.localeCompare(b.iso));
  }

  async function loadSession(p, index, now) {
    const file = `${CONFIG.s2.contentBase}${p.iso}.md`;
    const { meta, body } = parseFile((await readText(file)) || "");
    const date = toDate(p.iso);
    const mmdd = `${pad(date.getMonth() + 1)}/${pad(date.getDate())}`;
    const written = Boolean(body.trim());
    const mayHavePhoto = Boolean(meta.image) || written || date <= now;
    const photo = mayHavePhoto ? await findImage(CONFIG.s2.imageBase, p.iso, meta.image) : null;

    return {
      semester: 2,
      index,
      num: mmdd,
      name: mmdd,
      openLabel: mmdd,
      url: `week.html?d=${p.iso}`,
      draftKey: `vld-draft-${p.iso}`,
      commitName: `Semester 2, ${mmdd}`,
      imageBase: CONFIG.s2.imageBase,
      imageStem: p.iso,
      extra: p.extra,
      source: p.source,
      file,
      date,
      dateISO: p.iso,
      dateLabel: dateLabel(date),
      dateShort: dateShort(date),
      isPlanning: false,
      graded: true,
      tip: "",
      planTitle: p.title,
      description: p.desc,
      concept: oneLine(meta.concept) || p.title,
      settings: oneLine(meta.settings),
      note: "",
      reflection: body,
      html: markdown(body),
      image: photo ? photo.src : "",
      imageW: photo ? photo.w : 0,
      imageH: photo ? photo.h : 0,
      hasImage: Boolean(photo),
      hasReflection: written,
      written,
      status: written ? "written" : date > now ? "upcoming" : "open",
    };
  }

  let cache = null;

  function load() {
    if (cache) return cache;
    const now = today();
    if (semester === 2) {
      cache = loadPlan2().then((plan) => Promise.all(plan.map((p, i) => loadSession(p, i, now))));
      return cache;
    }
    cache = loadPlan().then((plan) =>
      Promise.all(Array.from({ length: CONFIG.weeks }, (_, i) => loadWeek(i + 1, plan, now)))
    );
    return cache;
  }

  const invalidate = () => {
    cache = null;
  };

  function stats(weeks) {
    const now = today();
    const graded = weeks.filter((w) => w.graded);
    const past = weeks.filter((w) => w.date <= now);
    return {
      total: weeks.length,
      graded: graded.length,
      sessionsSoFar: past.length,
      written: graded.filter((w) => w.written).length,
      photos: graded.filter((w) => w.hasImage).length,
      latest: [...weeks].reverse().find((w) => w.written) || null,
      current: past[past.length - 1] || weeks[0],
      // False once the last session is more than a week old (breaks, end of term).
      isThisWeek: past.length > 0 && now - past[past.length - 1].date < 7 * 864e5,
    };
  }

  /* ---------- writing: the exact file format loadWeek reads ---------- */

  function serialize(entry) {
    if (entry.isPlanning) {
      return `---\nweek: ${entry.week}\ndate: ${entry.dateISO}\nkind: planning\nnote: ${oneLine(entry.note)}\n---\n`;
    }
    const body = String(entry.reflection || "").replace(/\r\n/g, "\n").trim();
    return (
      `---\n${entry.week ? `week: ${entry.week}\n` : ""}date: ${entry.dateISO}\nconcept: ${oneLine(entry.concept)}\n` +
      `settings: ${oneLine(entry.settings)}\nimage: ${oneLine(entry.image)}\n---\n\n${body}\n`
    );
  }

  const isFileProtocol = location.protocol === "file:";

  return { CONFIG, semester, breaks, load, invalidate, stats, serialize, markdown, esc, pad, today, isFileProtocol };
})();
