<div align="center">

<img src="assets/icon.png" width="120" alt="nomi">

# nomi

**🦝 A pocket monster for your desktop that _eats your clipboard._**

🇰🇷 [한국어로 읽기](README.ko.md)

</div>

<p align="center">
  <img src="assets/demo.gif" width="480" alt="nomi in action — a little raccoon roams the desktop and eats the clipboard">
</p>

---

Remember those little LCD pets that hung off your keychain in the 90s? The ones you fed,
named, and carried everywhere?

`nomi` is one of those — except it lives on your desktop, wanders around your screen,
and it's always hungry for **one thing: whatever you copy.**

Every time you hit `Ctrl+C`, your little raccoon quietly gobbles it up — text, images, all of
it. Later, right-click it and open **"What did it eat?"** to spit any of it back onto your
clipboard, ready to paste. It's a clipboard history manager wearing a very cute costume. 🍙

> **The name** <br>
> In Japan, a tanuki sits by the front door. <br>
> nomi is the one sitting in front of my screen. <br>
> Named after Nomi (能美), a town in Ishikawa I once called home.

## 🎮 Things it does

- 🚶 **Wanders your screen** — hops, breathes, blinks. Just… lives there.
- 🪃 **Throwable** — grab it and flick it. It flies, bounces off the edges, and rolls to a stop.
- 🍽️ **Eats your clipboard** — remembers the last 30 things you copied. Click any of them to get it back.
- ✏️ **Give it a name** — because of course you name your pet.

## ▶️ Get it running

Pick the path that fits you:

### 🟢 A. "I just want to play with it" (no coding)

1. Go to the [**Releases**](https://github.com/Gabriel-Hong/nomi/releases) page.
2. Download `nomi-portable-<version>.exe` (e.g. `nomi-portable-0.1.0.exe`).
3. **Double-click it.** That's it — nothing to install. 🎉

> 🛡️ Windows may pop a blue **"Windows protected your PC"** screen — that's only because the
> app isn't code-signed (it's a free hobby project, not malware). Click **More info → Run anyway**.

### 🟡 B. "I have Node.js and want to run the source"

Double-click **`run.bat`** — it sets everything up and launches the pet.

*(Or, in a terminal:)*

```bash
npm install
npm run gen-icons
npm start
```

### 🔵 C. "I'm a developer"

```bash
npm install          # deps
npm run gen-icons    # tray/app icons (first run only)
npm start            # run from source
npm run dist         # build the portable .exe → dist/
```

> Works on **Windows** (primary) and **macOS**. Pick a character in the little retro launcher,
> and your pet pops up at the bottom of the screen.

## 🕹️ How to play with it

- **Left-drag** to move it around. Flick fast to **throw** it.
- **Right-click** the pet (or its tray icon) for the menu — history, rename, language, quit.
- **🔒 Your clipboard stays yours.** Everything nomi remembers is stored **only on your
  computer** — nothing is ever uploaded anywhere. (Files live under `%APPDATA%/nomi` on
  Windows, `~/Library/Application Support/nomi` on macOS.)

---

<details>
<summary>🔧 <b>For hackers — how it's built</b></summary>

<br>

`nomi` is a plain Electron app (JavaScript, no bundler — it runs raw source). Canvas
sprite rendering, characters are pixel grids + palettes.

| File | Role |
|---|---|
| `src/main.js` | Transparent always-on-top window, 2D roam + throw physics, cursor-poll click-through, IPC hub, tray, all window management |
| `src/preload.js` | contextBridge for the pet window |
| `src/renderer.js` | Canvas sprite rendering + roam/breathe/blink/hop/drag (sprite-agnostic) |
| `src/sprite-data.js` | Built-in raccoon 21×15 pixel grid + palette |
| `src/characters.js` | Sprite registry (built-in + user JSON) with name overrides |
| `src/sprite-render.js` | Sprite → PNG buffer (tray/app icons) |
| `src/pet-state.js` | Minimal persistence: active character id, custom names, language |
| `src/clipboard-history.js` | Auto-capture (text/image) + restore + delete + thumbnails |
| `src/panel.{html,css,js}` + `src/panel-preload.js` | "What did it eat?" history popup |
| `src/prompt.{html,css,js}` + `src/prompt-preload.js` | Rename prompt window |
| `src/ctxmenu.{html,css,js}` + `src/ctxmenu-preload.js` | Custom right-click menu (line icons) |
| `src/device.{html,css,js}` + `src/device-preload.js` | Retro device launcher (character select) |
| `src/i18n.js` | English / Korean strings |
| `src/menu.js` | Tray menu |
| `scripts/gen-icons.js` | Generate icon PNGs from the built-in raccoon |

**Notes**

- `src/pixelize.js` (image → pixel-art character, via `jimp`) is kept but **dormant** — the
  in-app importer is disabled; it can be re-enabled later.
- **Packaging** uses `electron-builder` (`npm run dist` → portable `.exe` in `dist/`). Release
  binaries are built automatically by GitHub Actions (`.github/workflows/release.yml`) when you
  push a `v*` tag. Building locally on Windows may need **Developer Mode** enabled (so the
  toolchain can extract symlinks). macOS `.dmg` isn't wired up yet.
- **macOS** support is groundwork-level; if anything misbehaves (click-through, drag, tray),
  please open an issue.
- The project folder is still named `workmon` (the original codename); the app itself is `nomi`.

</details>

## License

[MIT](LICENSE) — go wild.
