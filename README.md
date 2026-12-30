# Shooting Script Liner

A free, open-source web app for creating a lined shooting script and building a shot list. Import the script PDF, draw coverage lines on it, build your scenes and shots beside it, plan setups and storyboards, and export it all as PDFs and spreadsheets.

**Use it online:** [phomenfx.github.io/ShootingScriptLiner](https://phomenfx.github.io/ShootingScriptLiner/). The tool runs entirely locally in your browser, and works offline once installed as an app or run from the portable version. Projects are saved as `.zip` files containing a `.json` project file and the original script PDF.

Tested in Chrome, Edge and Firefox. Built with TypeScript, React, PDF.js and pdf-lib.

## Features

### Lining the script

- **Lines** with any number of points, a different pattern per segment (straight, dashes, dotted, wavy, zigzag, double, triple, hashed, straight + wavy, hidden, or your own dash pattern), smooth or sharp bends, and endings (arrows, square, circle, diamond, bracket, double arrow and more).
- **Captions** on each line built from the shot's fields, such as `1A-WS Subject (Info)`. Choose the fields, their order and the dividers between them; a line can hide fields just for itself.
- **Notes, shapes and images**: text notes, rectangles, ellipses, highlights, polygons, stars and stamps, Freehand strokes, a point-by-point Pen (with curve handles, and corner, smooth, free or automatic points), and pictures dropped or pasted onto the page. Sizes have a slider and a number you can type, scroll or step with its arrows (**Shift** for ten steps).
- **Arranging**: nudge marks with the arrow keys, bring them to the front or send them to the back, and align or evenly space several at once. Alignment guides and rulers with draggable guide lines are there when you want them (View menu, off by default).
- **Outlines** around lines, captions, notes and shapes so they read over the script.
- **Lines over several pages**: drag a line on to the next page, or hold it past the bottom until the page turns. Each page gets its piece, marked `(cont.)`, in one step to undo. Let go past the edge and the line only shows `(cont.)`.
- **Find on script** (Ctrl+F), with every match highlighted.
- **Update script**: load a new draft and your lines move to where their text is now, across pages too. Whatever isn't certain stays put and is listed for you to check. Scenes that are new in the draft can go into the scene list in their place, without renumbering your shots. It needs text in both PDFs, so a scan has to go through text recognition first.
- **Coverage check** (View menu or Alt+C, off by default) tints text in scenes that no line runs past. It needs text in the PDF, and never prints.
- **Project check** (View menu or Alt+P) lists what is still open: shots with no line, lines with no shot, scenes with no shots, and text no line covers. Setups, times, days and storyboard frames are checked once you use them. Click an item to go to it.
- **Search everything** (Ctrl+Shift+F) finds scenes, shots, setups, storyboard frames and notes from any tab.
- **Add coverage**: right-click a scene and pick a pattern, like a master, singles and an insert. It finds who is in the scene and adds the shots in one step. Keep a scene's own shots as a pattern, or edit the patterns in Settings.
- **Detect scenes** from the script's headings, using its printed scene numbers if it has them. The button is in the empty Outliner once a script is imported.

### Scenes and shots

- **Scene list** with drag-and-drop, collapse, search, and show or hide per shot or scene.
- **Shot fields**: shot type, angle, subject, cast, tags, additional info, movement, system, cameras and lenses, audio, FPS, sync, day, status, priority, setup, estimated time and notes. Scene values flow down to setups and shots until one sets its own, and a gray value with a closed lock is one that is passed down.
- **Numbering**: `1A, 1B` or `1.1, 1.2`, counted by position, or type your own numbers (gaps like `1A, 1C` and inserts like `5A` are fine).
- **Suggestion lists** for shot type, angle, cast, movement, system, lenses, audio and FPS, editable per project. Cast stays with its project.
- **Outliner**: every scene with its setups and their shots in them, like folders, beside each tab. Edit text in place, change status and priority, and drag shots between setups and scenes.
- **Table tab**: tables of the shots, the setups and the schedule. In the table of shots, sort inside each scene, reorder, resize and hide columns, filter, zoom, edit cells and paste blocks from a spreadsheet. Pick several shots with Ctrl, Shift or a drag, and typing in one fills them all. Each scene says how many pages it is, counted from its heading in the script to the next one, or from its lines when the script has no headings to read. A small dot marks what was filmed differently from the plan.
- **Choose your columns**: camera, lighting, wardrobe, props and more. Add your own, turn off the ones a project doesn't need, and sort or filter by any of them. New projects start with 14 basic columns.
- **Settings profiles**: start from Basics, Director, Camera, Sound or Script supervisor, save your own, or copy the settings of another project. Pick which one new projects start with.
- **Setups**: group shots that share a camera and lighting position, give them their values and time in one place, and put the setups in shooting order with start times.
- **Script, Setups and Storyboards tabs**: each setup has a page to sketch its plan on, and storyboards have frames of their own. They use the same drawing tools as the script plus an Eraser, and their marks never count toward a shot's pages or lines. They print on their own or with the script.
- **Schedule**: shooting days with their setups, loose shots and time blocks such as lunch or a company move. Start times follow from each day's call time, on a 12 or 24 hour clock. Something can be on the schedule more than once, such as a pickup, each time with its own estimated time. Drag things to another time or day, or use the Move buttons, the right-click menu or the Day list in Properties. Remove takes something off its day and keeps it in the project.
- **Storyboards**: frames linked to shots, in an order of their own that never changes the shot list. Draw freehand, with arrows and push-in or pull-out boxes, show the frame before as a faint ghost to draw over, or give a frame a photo. The scene's other frames stay in a strip under the drawing, and a frame's shot is one tab away. Boards drawn on paper come in with **Import boards**: it finds the boxes on photos, scans or a PDF, or you set a grid or draw them, and straightens each drawing. They wait in Unorganized, above the first scene, until you drag them to a scene or shot, there or in the Outliner. **Sheets** shows your frames on the pages they print on, where you can still open them and drag them to a new order. Pick the frame shape (2.39:1 to 9:16) and what is written under frames, and present them full screen with the arrow keys.
- **Floor plans**: cameras and lights with view cones you shape by hand (filled, outlined or both), lights and grip picked from a list of drawings (lamp, LED panel, tube, lantern, practical, sunlight, bounce, reflector, flag and V-flat, any lamp with a softbox or octabox on it) with their models, which the gear list adds up along with the softboxes and octaboxes, actors by name or from your cast, facing the way you turn them, walls, doors, windows, furniture, stands, a north arrow, and a 180° line that puts a red exclamation point beside cameras on the wrong side. Line thickness, fill, cone opacity and outline can be changed for one item or several at once, for plans over a dark picture, and so can the font, size, color and outline of their names and captions, which can be dragged elsewhere, rewritten or hidden. Right-click the plan and pick **New** to put any item down right there. **Set as default** starts new items of a kind in the same style. Setups can share a room: move a shared table and every setup in the room follows, or keep the change to one setup with **Only here**. A camera shows its lens, the same one its setup lists, and can start a new shot.
- **Placing and movement**: see an item under the pointer before you click, and press and drag to aim a camera, light or actor. Hold **Shift** or double-click a tool to place several, and double-click an item to name it. With **Move**, drag a camera, actor, light or piece of furniture to where it goes next: it gets numbered positions you can aim one by one. Let go on another camera, actor or light and the arrow stays with both.
- **Rooms**: put down a square, L, U or T-shaped room, or click walls from corner to corner. Walls stay joined: push one or drag a corner and the rest of the room follows, with doors and windows staying in their wall. Double-click a wall to add a corner, then push either part out to make a nook or a step. Hold **Alt** to move one wall by itself. Plans drawn to scale, in feet or meters, show lengths while you drag, and you can click a wall's length to type it, such as `10' 6"` or `3.2 m`.
- **Import a shot list** from CSV or pasted text; the app remembers how your columns map.

### Exports

The **Export** button opens one window with everything in it: pick what you want on the left, its choices on the right, and see how many pages it makes before you export. **File > Export** has the same list by name, and saves the CSVs right away.

- **Lined PDF**: the script with your lines, captions, notes and shapes, filtered by status, priority, scene and kind of mark, for all pages, only marked pages or a page range.
- **Shot list PDF**: choose the columns, paper size, orientation, scale or fit-to-width, font, grouping and filters. The boxes for ticking off shots print ticked for what is filmed.
- **Schedule PDF**: each shooting day on a page of its own, with the columns the Schedule shows, and a bar for everyone in the cast from their call time to their last shot.
- **Storyboard PDF**: as many columns and rows of frames as you like, up to 6 by 6, with the words you picked under them. Places left over print as empty boxes to draw in.
- **Setup sheets PDF**: a page for each setup with its floor plan, gear, lighting and shots, and if you like a page for each room with every camera in it.
- **Gear list PDF**: cameras, lenses, support, lights and grip gear for each shoot day, added up from the setups, their floor plans and the shots, with a box to tick. Write `2x C-stand` when you need two.
- **Setup table PDF and CSV**, in script order or shooting order.
- **Day report PDF**: what was filmed on a day with its takes and sound, and a list of what wasn't reached.
- **Shot list CSV** and **Takes CSV** for spreadsheets and editors.

Most of these can go in the lined PDF too, before or after the script: tick them under **Also in this PDF**.

Export choices are saved with the project, and **Save as my defaults** makes them the starting point for new projects.

### Saving

- **Save** writes a `.zip` with the project (`.json`) and the script PDF. **Open** reads a `.zip` or `.json`.
- **Autosave** keeps unsaved work in your browser and offers it back on the next start (restore it, discard it, or decide later), and **restore points** keep earlier copies you can go back to.
- **Large projects**: photos are made smaller as they come in (2600 pixels on the longer side, sharp enough for print), and the app says so when a save gets very large. **File > Shrink large pictures** does the same for projects from before.
- Projects reopen at the page, zoom and layout you left them at.

### Tablets and touch

- On narrower screens one side panel is open at a time; on the narrowest it slides over the script.
- A pen draws; fingers scroll once you've used a pen (or always draw or always scroll, in Settings). Two fingers pinch to zoom; holding a finger still opens the right-click menu.
- Buttons and handles grow on touch screens.

## Privacy

Everything happens on your own device. Your script and projects are never uploaded anywhere.

- Opening a script or project reads it in your browser; drawing, the shot list, Find, scene detection and script comparison all run locally.
- Exports (PDFs, CSVs, project ZIP) are made on your device and downloaded straight to it.
- Autosave, restore points and the cached script stay in your browser's storage on that computer. Clearing the browser's site data removes them.
- No accounts, analytics or tracking. The website only delivers the app's own files when you open it; after that the installed app (or the portable version) works with no connection at all.

## Keyboard shortcuts

Press **?** in the app for the full list.

| Action | Keys |
| --- | --- |
| Select, Line, Text, Shape, Freehand, Pen, Image, Eraser tools | V, F, T, R, B, G, I, E (change them in Settings; the Eraser is on the Setups and Storyboards tabs) |
| Save / Open | Ctrl+S / Ctrl+O |
| Export lined PDF | Ctrl+E |
| Undo / Redo | Ctrl+Z / Ctrl+Shift+Z |
| Copy / Paste / Paste in place | Ctrl+C / Ctrl+V / Ctrl+Shift+V |
| Duplicate / Delete | Ctrl+D / Del |
| Lock in place | Ctrl+L |
| Move selected marks | Arrow keys (Shift for bigger steps) |
| Bring to front / Send to back | ] / [ |
| Select all on page | Ctrl+A |
| Alignment guides / Rulers / Coverage check | Alt+G / Alt+R / Alt+C |
| Project check | Alt+P |
| Script / Setups / Storyboards / Table / Schedule / On set | Alt+1 to Alt+6 |
| On set: new take, rate it Best / Good / Okay / Bad | N, 1 / 2 / 3 / 4 |
| On set: start or stop timing, filmed and next shot | Space, Alt+Enter |
| Open the table, or go back | Alt+T |
| Find on script | Ctrl+F |
| Search everything | Ctrl+Shift+F |
| Hide shot / scene, show everything | Ctrl+H / Ctrl+Shift+H, Alt+H |
| Zoom in / out / fit | Ctrl+= / Ctrl+- / Ctrl+0 |
| Settings | Ctrl+, |

## Develop

```bash
npm install
npm run dev
```

Open the URL shown (usually http://localhost:5173/ShootingScriptLiner/).

Before pushing, run the same checks the website's deploy runs:

```bash
npm run lint
npm test
```

## Build

```bash
npm run build
npm run preview
```

`npm run build` type-checks and builds the app into `dist/`. `npm run preview` serves that build locally, with offline support turned on.

## Test

```bash
npm test
```

## Portable / offline

Double-click **`Start-Windows.bat`** (or `Start-macOS.command` / `start-linux.sh`) in the project root. The script opens the app in your browser at http://127.0.0.1:8080/index.html.

**First-time setup:**

```bash
npm install
npm run build:portable
```

That fills [`portable/dist/`](portable/dist/) (the built app and fonts), downloads small server binaries under `portable/server/`, and generates `portable/Start-*.bat`, `Start-macOS.command`, `start-linux.sh` and `portable/README.md`. The launchers in the project root use those files. If `portable/dist` is missing but Node.js is installed, the start script tries to build it automatically.

Zip the whole `portable/` folder for release downloads. Don't commit the generated portable output to git.

## Built with

- **App and UI:** TypeScript, React, Vite, Zustand (with zundo for undo), Radix UI, dnd-kit, Lucide icons
- **PDF:** PDF.js (shows the script), pdf-lib (writes the exported PDFs)
- **Project files:** JSZip
- **Portable package:** Node.js, miniserve
- **Development:** Visual Studio Code, Vitest

## License

Free and open source under the MIT license — see [LICENSE](LICENSE). Source: [github.com/phomenfx/ShootingScriptLiner](https://github.com/phomenfx/ShootingScriptLiner).

Icons, including the app icon (made from `file-pen-line`), are from [Lucide](https://lucide.dev) under the ISC license — see [public/ICONS-LICENSE.txt](public/ICONS-LICENSE.txt).

On floor plans, the drawings of actors, softboxes, octaboxes, flags, bounces, V-flats, reflectors and stands are adapted from the [PIXLS.US lighting diagram assets](https://github.com/ThiloVau/pixls-lighting-diagram) by Pat David and Lee Lumpkin, under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). They are in [src/lib/planArt.ts](src/lib/planArt.ts), which stays under that license. If you publish a floor plan with them, credit them too. The lantern is from [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) by Microsoft, under the MIT license.

## AI Disclosure

AI was used in the development of this project to assist with  refactoring, debugging, and documentation.  I'm a filmmaker, not a programmer; I created this tool because this kept becoming a slow portion of my preproduction workflow and, as far as I could find, no other tool filled this niche.  If that affects whether you trust or use the tool, I completely understand.  As a creative, I am not a fan of AI either, but it made this project possible to be made.  All creative decisions (features, UX, shot/outliner behavior, and base functionality) are mine.
