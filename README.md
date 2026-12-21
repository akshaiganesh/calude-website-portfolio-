# Halftone portfolio

A single-page personal portfolio in cobalt blue and white. Every image is screened into halftone live in the browser.

## Run it

```bash
npm install
npm run dev      # http://localhost:4321
npm run build    # static site in dist/
npm run preview  # serve the build
```

Built with Astro 5 (Node 18.20+, 20.3+ or 22+). No framework runtime ships to the browser; the page loads about 6 KB of JavaScript, gzipped, and has no runtime dependencies.

## Make it yours

All copy, projects, skills and links live in one file: `src/data/site.ts`. The name, projects and bio are placeholders.

| To change | Edit |
| --- | --- |
| Name, roles, email, socials, projects, skills | `src/data/site.ts` |
| Colours, fonts, spacing | the `:root` block in `src/styles/global.css` |
| Images | files in `public/plates/` |
| Social preview image | `public/og.jpg` |

### Swapping images

Drop any photo into `public/plates/` and point `plate` (or a `src` prop) at it. You do not need to halftone it yourself. Photos with a dark background and strong light work best, because dark areas become the page colour.

Each `<Plate>` accepts:

- `screen`: `dot` (round halftone dots), `bayer` (ordered pixel dither) or `line` (line screen)
- `pitch`: dot size in CSS pixels
- `angle`: screen angle in degrees
- `ink` / `paper`: hex colours (`paper` defaults to transparent)
- `data-gain`, `data-zoom`, `data-focus="x,y"`: exposure and framing
- `data-lens`, `data-parallax`, `data-hover-pitch`: interaction

Prefix a data option with `m-` (for example `data-m-pitch`) to override it on narrow or portrait screens.

## Structure

```
src/
  data/site.ts          all content
  components/           Nav, Hero, Marquee, About, Work, Expertise, Contact, Plate
  scripts/halftone.ts   WebGL2 halftone engine (draws only when something changes)
  scripts/motion.ts     anchor glides, reveals, parallax, nav state
  styles/global.css     tokens, type, shared utilities
public/plates/          grayscale source images
art-source/             full-resolution originals of the generated artwork
```

## Notes

- Without WebGL2 or JavaScript, each plate falls back to its plain image and all content stays visible.
- Mouse-wheel scrolling is eased into one continuous glide (see the wheel smoothing block in `src/scripts/motion.ts`; raise the `130` to make it floatier, lower it to make it snappier). Touch, keyboard and scrollbar scrolling stay native.
- `prefers-reduced-motion` turns off wheel smoothing, anchor glides, reveals, parallax and the status dot animation.
- Project links point to `#contact` until you add real case-study URLs in `site.ts`.
