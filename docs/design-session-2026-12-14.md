# Design session notes: 14 December 2026

A record of what was done on the dashboard's design in this session: the design skills installed, a mockup test that ran three of them in turn, a prototype of free tile sizes, and a rework of the themes in the real app.

## 1. Design skills installed

Installed globally in `~/.claude/skills`, so they work in every project:

| Source | Skills |
|---|---|
| Impeccable (Paul Bakaus) | `impeccable` |
| Better interface skills (Jakub Krehel) | `afk`, `better-accessibility`, `better-colors`, `better-interface`, `better-layout`, `better-motion`, `better-typography`, `better-ui`, `better-writing`, `break`, `build-design`, `explain-interface`, `interface-review`, `state-machine`, `upskill`, `variant`, `viewport-audit` |
| Emil Kowalski | `animate`, `animate-expo`, `animation-performance`, `animation-vocabulary`, `apple-design`, `ask-emil`, `ask-sonner`, `break-ui`, `choreograph`, `emil-design-eng`, `find-animation-opportunities`, `fix-layout-shift`, `gestures`, `improve-animations`, `interrupt-ui`, `learn-taste`, `mobile-native`, `pick-ui-library`, `remove-animations`, `review-animations`, `write-swift` |

Emil's `prototype` skill was not installed: it has the same name as the existing `prototype` skill and would have replaced it.

## 2. Mockup test: three skills in turn

A standalone HTML mockup of the dashboard home screen, refined by one skill after another, with the real app left untouched.

1. **Impeccable**: a refinement that kept the frosted-glass look and the tile layout.
   - The greeting, resource meters and cluster stats became one strip instead of three mismatched boxes.
   - Stats inside tiles are separated by thin lines instead of sitting in boxes of their own.
   - The group heading counts problems ("7 services · 1 monitor down"), and a tile with a down monitor gets a red edge.
   - Numbers use fixed-width digits so they don't shift when values change.
2. **Better Interface**: a review across accessibility, layout, writing, typography, color, UI and motion. It found 4 high, 5 medium and 3 low issues, and all were fixed:
   - The search field had no visible focus ring.
   - Warnings were shown by color alone; they now carry an icon too.
   - Stat labels were cut off on phones.
   - The tabs claimed to be a keyboard tab widget without working like one; they're plain links now.
   - Also added: a skip link and main landmark, an empty state with an action, 16px input text on phones, and clearer button names.
3. **Emil Kowalski**: motion limited to feedback, since a dashboard is opened many times a day.
   - Buttons shrink slightly when pressed.
   - The active tab highlight slides between tabs.
   - The first toolbar tooltip waits half a second; the next ones appear immediately.
   - The tile menu grows out of its button, and arrow keys move through it.
   - Notices pause their timer while hovered.
   - There's no loading animation, and live numbers don't animate.

## 3. Prototype: free tile sizes (mockup only)

You asked for tiles that can be any size instead of the four presets (`small`, `wide`, `tall`, `large`), so services with little content stop leaving tall empty tiles.

- **Grid:** 12 columns with 8px rows. A tile has a width in columns and a height that is either "fit content" (the default) or fixed. Small tiles stack next to tall ones.
- **Resizing:** drag a tile's corner in edit mode.
  - The tile follows the pointer exactly, while a dashed outline shows where it will land.
  - The other tiles glide out of the way.
  - Past a size limit the tile stretches with growing resistance instead of stopping dead.
  - Arrow keys work too, double-click fits the height, and Escape cancels.
- **Content fits the size instead of being cut off:**
  - Charts grow or shrink with the tile.
  - Extras (captions, the "Response time" line) drop first, then the chart.
  - Lists show whole rows plus "+N more".
  - The header, stats and status bar always stay, and a tile can't be made shorter than they need.

None of this is in the real app yet. Bringing it over means changing three places:

- **Config:** the `size` setting becomes columns plus a height.
- **Grid:** the service grid moves to the 12-column layout.
- **Editor:** the resize handle goes into the layout editor.

The open question is what happens to the current "columns per group" setting.

## 4. In the app: themes redone (branch `themes-redo`)

Three commits on the `themes-redo` branch, none pushed:

| Commit | What |
|---|---|
| `0cc22e5` | Themes bring their card style and gradient; looks, card styles and gradients cut down |
| `2356b5c` | Eight sky and nature themes drawn as true gradients |
| `2efa40b` | Every theme in dark and light; Violet Daybreak is the default; themes bring their accent |

### How appearance works now

- A **theme** brings its colors, card style, background gradient and accent. There is no separate card style or gradient setting any more.
- **Mode** (Dark / Light / System) picks the theme's dark or light version. System follows the device, accent included.
- **Accent** defaults to `theme`, which follows the theme's own accent. Picking a theme switches back to it, and a color or `auto` (from the wallpaper) still overrides it.
- **Card styles** kept: Glass, Liquid, Aero, Neon. Removed: Brutal, Soft, Retro, Minimal, Solid.
- **Looks**: only Matcha Latte is left. It's now the same as picking the Matcha theme.
- **Custom themes** keep their own gradient, can pick one of the four card styles, and can start from any built-in theme in either mode, keeping its exact gradient stops.

### The themes

| Theme | Card style | Designed for | Gradient |
|---|---|---|---|
| Violet Daybreak (default) | Liquid | dark | `#1B0D5A` `#4E27B2` `#C469CC` `#F19D9C` `#B22F68` |
| Peach Sunrise | Glass | light | `#C637A0` `#FB81A2` `#FFDAB0` `#F79D67` `#C6382A` |
| Star River | Neon | dark | `#091131` `#2C2C84` `#ACA0E5` `#3B4895` `#091741` |
| Stratosphere | Liquid | dark | `#6F96F0` 0% · `#628DEC` 33% · `#626ACE` 67% · `#4854B7` 100% |
| Cloud Line | Aero | light | `#B7E3FB` 0% · `#ABE0FD` 33% · `#B7CAFA` 67% · `#E4C3EA` 100% |
| Cruising | Aero | light | `#64C5FC` 0% · `#59BEFD` 33% · `#4B9EF4` 67% · `#3A86EB` 100% |
| Bamboo Light | Glass | dark | `#015036` `#539859` `#DDE793` `#78BE50` `#04463F` |
| Lagoon Morning | Liquid | dark | `#256BCE` `#6CCCED` `#CBFAF0` `#39CDC2` `#004C8D` |
| Matcha Latte | Glass | both | Soft glows: matcha greens and latte cream |

The five-color gradients are spread evenly from top to bottom; the other three use the positions shown. Each gradient is drawn with exactly these stops in the mode it was designed for. In the other mode it's partly covered with the page color (35–60%, depending on the theme), so light mode looks light and dark mode looks dark.

### Readability

The card, text and accent colors weren't in your images, so they were chosen to pass contrast checks:

- **Text on cards:** at least 7:1 for body text and 4.5:1 for muted text, over every stop of every gradient, in both modes.
- **Accent:** at least 3:1 on cards. White text on accent fills is at least 4.5:1 in light mode and 3:1 in dark mode.
- **Text on the bare background** (page title, group headings):
  - In the opposite mode it passes 4.5:1 on its own, thanks to the page-color cover.
  - In the designed mode no gradient can pass everywhere without being washed out, so this text gets a soft halo in the page color instead. That improves legibility but isn't a measured contrast pass.
- **Opaque cards:** Bamboo Light in light mode needs almost solid cards (96%) to get there.

Unit tests check all of the above, so a color change that breaks readability fails the build.

### Older settings keep loading

- `theme: dark`, `light` and `system` load as Violet Daybreak in that mode.
- Other removed themes (Nord, Dracula, OLED, Sepia, the Discord themes…) load as Violet Daybreak, dark or light to match.
- `matcha-light` loads as Matcha in light mode.
- The old default accent `#8b5cf6`, which nearly every existing `settings.yaml` contains, is read as `theme`.
- Old `style:` and gradient keys are ignored instead of causing errors.
- Saving from Settings writes the new values and drops the old keys.
- Users' own appearance settings migrate the same way. There, the old Dark/Light/System only set their mode, and the theme stays the dashboard's.

### Tests

At the last commit:

- **Unit tests:** all 560 pass, and lint and type checks are clean.
- **Browser tests:** all 122 pass.
- **Flaky:** the French translation test file sometimes fails to load during a full run and passes on the rerun.

## 5. Where things are

| What | Where |
|---|---|
| Theme code | `src/lib/theme.ts` (themes, modes, migration, palette CSS) |
| Settings schema | `src/lib/config/schema.ts` |
| Theme and mode pickers | `src/components/settings/LookPickers.tsx` |
| Background drawing | `src/components/Background.tsx` |
| Mockups and theme demo | `C:\Users\Lucas\AppData\Local\Temp\claude\s\465241960894\scratchpad\nanodash-mockup\` |

The mockups live in a temporary folder that can be cleared. Copy that folder somewhere permanent to keep them:

- `index.html` switches between all stages.
- `theme-demo.html` is the theme demo.
- `stage4-resize.html` is the tile resizing prototype.

They were served locally with `python -m http.server 8765` from that folder.

## 6. Open items

- **Branch:** `themes-redo` isn't pushed, and there's no pull request yet.
- **Free tile sizes:** still a mockup. See section 3 for what porting it involves.
- **Custom themes:** they have one dark-or-light design and ignore Mode. Supporting both would mean editing two palettes per theme.
- **Matcha Latte look:** now the same as the Matcha theme. It could be removed along with the Looks row.
- **Accent contrast in dark themes:** white on accent is 3.2–3.6:1 for the eight new themes, a little below the old default purple (4.2:1). That's fine for bold labels but not for small text.
- **Impeccable setup:** it reported setup issues in the Dashboard project. Run `/impeccable doctor` to see them.
