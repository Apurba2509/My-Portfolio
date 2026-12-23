# Apurba Das — Portfolio

The personal site of Apurba Das, a full-stack and mobile developer from Kolkata.
Live at **[apurba2509-portfolio.vercel.app](https://apurba2509-portfolio.vercel.app)**.

![Preview](public/og.jpg)

The whole page is one idea: taking things from **zero to one**. The loader counts from `0.00` to `1.00`,
every section is numbered along the way (`0.2 Whoami` → `1.0 Contact`), and a thin yellow line across the
top counts up as you scroll towards one.

## The good parts

- **The opening.** The loader's `1.00` cracks, and its pieces fly together as the name, in solid 3D letters.
- **Smash it.** Click the name, or the button. The letters shatter in slow motion while the camera circles,
  bounce on a black mirror and click back into place. They're built from the typeface's own outlines and
  drawn at the screen's full resolution. (`src/lib/world/`)
- **A head that turns.** The portrait is one flat picture, given relief by a depth map, so it follows the
  pointer with its whole head. Click the face for a wink.
- **Into the eye.** Scrolling flies through the letters, into the pupil and out through the zero that opens
  the next section, in one unbroken move. The iris is painted by a shader, so it stays sharp all the way.
- **Commit City.** A year of GitHub activity as a street in Kolkata: every building is a day, a yellow taxi
  drives over Howrah Bridge and through the months as you scroll, and the numbers come live from GitHub.
  (`src/lib/city.js`)
- **Take the wheel.** Drive the taxi yourself and flatten as much of the year as you can in sixty seconds.
  Every building breaks into pieces that keep their own lit windows. Keyboard on a computer, one thumb on a
  phone. (`src/lib/drive.js`, `src/components/Drive.jsx`)
- **The stack sculpture.** 65,536 particles with real spring physics turn from a zero into a phone, a cloud
  and a chip. WebGPU compute, with the same physics on WebGL2 for older browsers; add `?renderer=webgl` to
  compare. (`src/lib/particles/`)
- **A ray-traced black hole** on the Cosmic Scroll card, bending light around it per pixel.
  (`src/lib/black-hole.js`)
- **A terminal.** Press `/`. It runs commands and answers questions about Apurba, written by the browser's
  own on-device AI where there is one and looked up in the site's data where there isn't.
  (`src/lib/shell.js`, `src/lib/ask.js`)
- **A trip receipt** at the end, with how far you scrolled and how long you stayed.
- **Sound**, off by default and synthesised on the spot. (`src/lib/sound.js`)

There is no 3D library. Each scene loads only when it's needed, and wherever one can't run (no WebGL2, or
graphics drawn by the CPU) the flat page underneath takes over and reads the same.

## Stack

- **React 19** + **Vite 8**
- **Tailwind CSS v4** for layout, with a small design system in `src/index.css`
- **WebGPU** and **WebGL2**, with shaders written by hand
- **GSAP 3** (ScrollTrigger, SplitText, ScrambleText) for the scroll and interface animation
- **Lenis** for smooth scrolling
- **EmailJS** for the contact form
- Self-hosted fonts: Archivo (variable width), Instrument Serif, JetBrains Mono

## Updating the content

Everything the site says lives in **[`src/data/content.js`](src/data/content.js)**: your details, the
"Now" block, projects, the journey timeline, the tool list and social links. Edit that file and the
page updates. You shouldn't need to touch any component.

- **Add a project:** copy an entry in `projects`. Pick a `tone` (`"ink"`, `"bone"` or `"taxi"`) and a
  `poster`. The posters are drawn in code in `src/components/posters/`; reuse one or add a new
  component and register it in `posters/index.js`.
- **Smaller projects** go in `moreWork` and show up as rows under the cards.
- **Hackathons, roles, education** go in `journey`. `when` is optional.
- **Keep it fresh:** change `site.updated` whenever you update anything. It appears in the "Now"
  block and the footer.
- **Highlights:** wrap words in `*asterisks*` in `about.manifesto` to give them the yellow marker.
- **Quick answers:** questions in `faq` show up in the `0.9` section and as FAQ data for search engines.
- **Commit City** follows `site.handle` on GitHub. `src/data/contributions.js` is what it draws before the
  live numbers arrive (and if they can't).
- **Search:** `site.title` and `site.description` are what Google and AI engines show. See
  **[SEO.md](SEO.md)** for Search Console and Bing setup.

## Running it

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # production build in dist/, pre-rendered to real HTML
npm run preview   # serve the production build
npm run lint
```

## How it's put together

```
src/
├── data/content.js      # all copy and links
├── lib/                 # scenes, terminal, sound, GSAP and Lenis setup
├── components/
│   ├── Preloader.jsx    # 0.00 → 1.00 counter and curtain
│   ├── Hero.jsx         # the flat hero, and the 3D world laid exactly over it
│   ├── Avatar.jsx       # the flat portrait: eyes that follow you
│   ├── About.jsx        # the zoom through the "0", words filling in
│   ├── Tapes.jsx        # crossing marquees that react to scroll speed
│   ├── Work.jsx         # stacking project cards + "Also built"
│   ├── City.jsx         # Commit City and its counters
│   ├── Journey.jsx      # horizontal-scroll timeline (vertical on phones)
│   ├── Stack.jsx        # the particle sculpture and tool lists
│   ├── Faq.jsx          # quick answers (also published as FAQ data)
│   ├── Contact.jsx      # footer: email, socials, form
│   ├── Receipt.jsx      # your trip, printed
│   ├── Terminal.jsx     # the drop-down console
│   └── posters/         # generative artwork for each project
├── entry-server.jsx     # renders the page to HTML at build time
└── index.css            # colours, type, layout helpers
scripts/
├── seo.js               # head tags, structured data, sitemap, robots.txt, llms.txt
├── prerender.js         # writes the rendered HTML into dist/index.html
└── bake-iris.py         # paints the flat portrait's irises to match the shader
```

The build renders the whole page to static HTML, so search engines, AI crawlers and link previews see the
full content without running JavaScript. The browser then hydrates it and the animations take over.

Every scroll effect is wrapped in `gsap.matchMedia()`. Visitors who prefer reduced motion get a
static, fully readable page with no loader, pinning or smooth scrolling.

Easter egg: press **G** to see the 12-column grid.

## Deploying

The repo deploys to Vercel as a Vite project (`vercel.json` sets the build command and output
directory). Push to `main` and Vercel builds it.

## Contact

- GitHub: [@Apurba2509](https://github.com/Apurba2509)
- LinkedIn: [in/apurbadas2509](https://www.linkedin.com/in/apurbadas2509/)
- Instagram: [@\_\_\_apurbax\_\_\_](https://www.instagram.com/___apurbax___/)
