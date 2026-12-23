// The commands behind the terminal. Each gets `io`, which prints lines and steers the page.
// A line is { text, tone?, href?, indent?, pre? }.
import { about, journey, moreWork, projects, site, socials, stack } from "../data/content";
import { ask } from "./ask";
import { isSoundOn, play, setSound } from "./sound";

const SECTIONS = ["top", "about", "work", "city", "journey", "stack", "faq", "contact"];
const plain = (text) => text.replace(/\*/g, "");
const everything = [
  ...projects.map((p) => ({ title: p.title, note: p.tagline, year: p.year, href: p.links[0].href })),
  ...moreWork.map((w) => ({ title: w.title, note: w.note, year: w.year, href: w.href })),
];

function findProject(query) {
  const index = Number.parseInt(query, 10);
  if (index >= 1 && index <= everything.length) return everything[index - 1];
  const needle = query.toLowerCase().replace(/[^a-z0-9]/g, "");
  return needle && everything.find((p) => p.title.toLowerCase().replace(/[^a-z0-9]/g, "").includes(needle));
}

function ago(date) {
  const minutes = Math.max(1, Math.round((Date.now() - new Date(date)) / 60000));
  const format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (minutes < 60) return format.format(-minutes, "minute");
  if (minutes < 1440) return format.format(-Math.round(minutes / 60), "hour");
  return format.format(-Math.round(minutes / 1440), "day");
}

// The avatar as text, for neofetch.
async function portrait(columns, rows) {
  const image = new Image();
  image.src = "/img/avatar/base-560.webp";
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = columns;
  canvas.height = rows;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, image.width, image.height * 0.86, 0, 0, columns, rows);
  // The picture's eyes are empty; the real irises are separate layers.
  ctx.fillStyle = "#1c0f08";
  for (const x of [0.4, 0.606]) ctx.fillRect(Math.round(x * columns) - 1, Math.round(0.512 * rows) - 1, 2, 1);
  const { data } = ctx.getImageData(0, 0, columns, rows);
  const ramp = " .:-=+*xo#%@";
  let out = "";
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const i = (y * columns + x) * 4;
      const light = ((0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]) / 255) * (data[i + 3] / 255);
      const step = data[i + 3] < 60 ? 0 : 1 + Math.min(ramp.length - 2, Math.floor(light ** 0.75 * (ramp.length - 1)));
      out += ramp[step];
    }
    out += "\n";
  }
  return out;
}

async function graphicsCard() {
  try {
    const adapter = await navigator.gpu?.requestAdapter();
    const info = adapter?.info;
    if (info) return `${[info.vendor, info.architecture].filter(Boolean).join(" ") || "unknown"} (WebGPU)`;
  } catch {
    // Not every browser will say.
  }
  return "WebGL2";
}

const COMMANDS = {
  help: {
    about: "show this list",
    run: (_, io) => {
      Object.entries(COMMANDS)
        .filter(([, c]) => c.about)
        .forEach(([name, c]) => io.print({ text: `${(c.usage ?? name).padEnd(18)}${c.about}`, pre: true }));
      io.print({ text: "Anything else you type is a question. Try: does Apurba know Rust?", tone: "soft" });
    },
  },
  whoami: {
    about: "who is Apurba?",
    run: (_, io) => {
      io.print({ text: `${site.name}. ${site.role}, ${site.location}.`, tone: "bright" });
      io.print({ text: plain(about.manifesto) });
      about.now.forEach((n) => io.print({ text: `${n.k}: ${n.v}`, tone: "soft" }));
    },
  },
  projects: {
    about: "everything I've built",
    run: (_, io) => {
      everything.forEach((p, i) => io.print({ text: `${String(i + 1).padStart(2)}  ${p.title}  ·  ${p.year}`, note: p.note, href: p.href, tone: "bright" }));
      io.print({ text: "open 1, or open ritual, to visit one.", tone: "soft" });
    },
  },
  open: {
    usage: "open <project>",
    about: "open a project in a new tab",
    run: (query, io) => {
      const project = findProject(query);
      if (!project) return io.print({ text: query ? `No project called "${query}". Type projects to see them all.` : "Which one? Try: open ritual", tone: "error" });
      io.print({ text: `Opening ${project.title}…`, href: project.href });
      window.open(project.href, "_blank", "noopener");
    },
  },
  skills: {
    about: "tools I use",
    run: (_, io) => stack.forEach((row) => io.print({ text: `${row.label}: `, note: row.items.join(", "), tone: "bright" })),
  },
  journey: {
    about: "hackathons, communities, open source",
    run: (_, io) => journey.forEach((j) => io.print({ text: `${j.title}${j.when ? `  ·  ${j.when}` : ""}`, note: j.detail, tone: "bright" })),
  },
  github: {
    about: "what I pushed most recently, live",
    run: async (_, io) => {
      const response = await fetch(`https://api.github.com/users/${site.handle}/repos?sort=pushed&per_page=8`, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error("GitHub isn't answering right now. Try again in a bit.");
      const repos = (await response.json()).filter((repo) => !repo.fork && repo.name !== site.handle);
      repos.forEach((repo) => io.print({ text: repo.name, note: `${repo.language ?? "Docs"}, pushed ${ago(repo.pushed_at)}`, href: repo.html_url, tone: "bright" }));
    },
  },
  taxi: {
    about: "take a ride through Commit City",
    run: (_, io) => {
      play("horn");
      io.goTo("city");
    },
  },
  goto: {
    usage: "goto <section>",
    about: SECTIONS.slice(1).join(", "),
    run: (section, io) => {
      if (!SECTIONS.includes(section)) return io.print({ text: `Sections: ${SECTIONS.join(", ")}`, tone: "error" });
      io.goTo(section);
    },
  },
  contact: {
    about: "email and socials",
    run: (_, io) => {
      io.print({ text: site.email, href: `mailto:${site.email}`, tone: "bright" });
      socials.forEach((s) => io.print({ text: s.label, note: s.handle, href: s.href, tone: "bright" }));
    },
  },
  hire: {
    about: "the best command here",
    run: (_, io) => {
      io.print({ text: "Good call. Taking you to the contact form." });
      setTimeout(() => {
        io.goTo("contact");
        setTimeout(() => document.querySelector("#contact input[name=name]")?.focus({ preventScroll: true }), 1800);
      }, 700);
    },
  },
  neofetch: {
    about: "my specs, and yours",
    run: async (_, io) => {
      const months = Math.floor((Date.now() - new Date(site.launched)) / (30.44 * 86400000));
      const [face, gpu] = await Promise.all([io.wide ? portrait(46, 22) : null, graphicsCard()]);
      io.print({
        face,
        facts: [
          ["Name", site.name],
          ["Role", site.role],
          ["Base", `${site.location}, ${new Date().toLocaleTimeString("en-GB", { timeZone: site.timeZone, hour: "2-digit", minute: "2-digit" })} right now`],
          ["School", site.school],
          ["Status", site.available],
          ["Site uptime", `${Math.floor(months / 12)} yr ${months % 12} mo`],
          ["Built with", "React 19, GSAP, WebGPU, WebGL2, no 3D library"],
          null,
          ["Your GPU", gpu],
          ["Your screen", `${window.screen.width} × ${window.screen.height} @${window.devicePixelRatio.toFixed(1)}x`],
          ["Your CPU", `${navigator.hardwareConcurrency ?? "?"} threads`],
        ],
      });
    },
  },
  sound: {
    usage: "sound on|off",
    about: "interface sounds",
    run: (value, io) => {
      setSound(value === "on" ? true : value === "off" ? false : !isSoundOn());
      io.print({ text: `Sound is ${isSoundOn() ? "on" : "off"}.` });
    },
  },
  clear: { about: "clear the screen", run: (_, io) => io.clear() },
  exit: { about: "close the terminal (Esc works too)", run: (_, io) => io.close() },
  sudo: {
    run: (rest, io) =>
      /hire/i.test(rest)
        ? COMMANDS.hire.run("", io)
        : io.print({ text: "visitor is not in the sudoers file. This incident will be reported to Apurba.", tone: "error" }),
  },
};
const ALIASES = { ls: "projects", work: "projects", about: "whoami", stack: "skills", email: "contact", socials: "contact", city: "taxi", quit: "exit", cls: "clear", "?": "help", cd: "goto" };

export const SUGGESTIONS = ["neofetch", "projects", "github", "taxi", "hire"];

// Finishes a half-typed command, project or section name.
export function complete(input) {
  const [name, ...rest] = input.split(" ");
  const start = (list, typed) => list.find((item) => item.toLowerCase().startsWith(typed.toLowerCase()));
  if (!rest.length) return start(Object.keys(COMMANDS).filter((c) => COMMANDS[c].about), name) ?? input;
  const typed = rest.join(" ");
  const match = name === "open" ? start(everything.map((p) => p.title), typed) : name === "goto" || name === "cd" ? start(SECTIONS, typed) : null;
  return match ? `${name} ${match.toLowerCase()}` : input;
}

export async function run(input, io) {
  const text = input.trim();
  if (!text) return;
  const [first, ...rest] = text.split(/\s+/);
  const name = ALIASES[first.toLowerCase()] ?? first.toLowerCase();
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : null;
  // "open to internships?" is a question, not a command.
  const isQuestion = !command || /\?$/.test(text) || (rest.length > 2 && !["open", "sudo", "goto"].includes(name)) || (name === "open" && rest[0] === "to");
  try {
    if (!isQuestion) await command.run(rest.join(" ").toLowerCase(), io);
    else {
      const question = first.toLowerCase() === "ask" ? rest.join(" ") : text;
      const line = io.stream();
      for await (const { text: piece, source } of ask(question)) line.add(piece, source);
    }
  } catch (error) {
    io.print({ text: error.name === "TimeoutError" ? "That took too long. Try again in a bit." : error.message, tone: "error" });
  }
}
