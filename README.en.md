# AzurLane Wallpaper

**Browse Azur Lane artwork, animated illustrations and Live2D in one place. Download what you like and make your own wallpapers.**

[Download 1.2.2 update](https://github.com/zhichelong/AzurLaneWallpaper/releases/latest) · [简体中文](README.md) · [Screenshots](#screenshots) · [Build and run](BUILDING.md) · [Changelog](CHANGELOG.md)

Windows x64 · 1.2.2 · 2026-12-19

![AzurLane Wallpaper: images, Spine and Live2D](media/overview.svg)

AzurLane Wallpaper brings **character artwork, skin illustrations, animated Spine scenes and interactive Live2D models** into one Windows application. Find something you like, explore its layers and interactions, adjust the composition, and export an image or video.

## Why AzurLaneWallpaper?

Finding a favorite illustration or animated wallpaper can mean searching websites, forums, channels and file hosts—or downloading a huge resource archive for just a few images.

**Open the app, browse the supported catalogue, and download the items you want.**

- **Browse in one place:** explore image sets, Spine and Live2D in the same library, with character grouping, search, filters, sorting and favorites.
- **Download on demand:** fetch the selected item and its required files, then export images or videos as needed. No full resource archive is required.
- **Find new resources:** refresh the online catalogue for content subsequently made available by the source service. Coverage and update timing depend on that service.
- **Choose a regional source:** use CN, JP or EN resources, with configurable defaults and fallback on failure.
- **Use what you already have:** import compatible local folders. Before downloading, check existing items and choose reuse, supplementation or repair.
- **Make it your own:** compose image layers, switch expressions, use supported animated interactions, adjust framing, and create wallpapers.

**Find, browse, adjust and export—all in one application.**

This is an independent community tool. Online content depends on community resource services; no game assets are bundled in the repository. See [online sources](#online-sources) and [project-and-asset information](#project-and-asset-information).

## Features

| Resource | Available features |
| --- | --- |
| Image sets | Compose backgrounds, costumes and expressions; switch variants, inspect layers, export PNG/WebP/JPG or all expression variants |
| Spine wallpapers | Read 3.8/4.3 skeletons, JSON/binary data, multiple skeleton layers and external scene images; select animations, inspect layers and export frames or videos |
| Live2D | Render Cubism models with resource-driven clicks, drags, state/pose transitions, interaction guides, voice lines and subtitles |
| Layers and framing | Independent previews, visibility, opacity, groups, on-screen location, point picking, background analysis and reference-layer export framing |
| Library | Search, filters, grouped sorting, favorites, notes, related wallpapers, usage records, network/actual previews and palettes |
| AI super-resolution (experimental) | Optional Real-ESRGAN engines, selectable enhanced texture versions for image sets/Spine/Live2D, external image batches, version management and export integration |
| Export | Background task queues, short framing previews, resolution, quality, encoders, output naming and optional backgrounds for transparent areas |
| Desktop handoff | Send generated images or MP4 files to the external Lively Wallpaper application for independent playback |

Live2D video export can retain entrance animations, current interaction state and layer effects. It also exposes source/effective pose and effect periods for loop adjustment. Default settings and export options use remembered collapsible sections.

Super-resolution is experimental. Engines and models are installed on demand. Results and VRAM use vary by resource and device. See the [super-resolution guide](SUPER_RESOLUTION.md) (Chinese).

## Screenshots

These are actual application screens using original geometric demo content created for this repository. They do not display or distribute extracted game artwork or models.

![Library interface](media/library.png)

| Default settings | Export sections |
| --- | --- |
| ![Collapsible defaults](media/defaults.png) | ![Image export options](media/export.png) |

## Running and obtaining resources

The current target is **Windows x64**. A complete portable package includes self-contained .NET 10, a fixed WebView2 runtime and media tools; end users do not need the .NET SDK or Chrome. WebGL-capable graphics drivers are required. NVENC options need compatible NVIDIA encoding hardware, while software encoding does not. A complete minimum Windows/GPU/VRAM compatibility matrix has not been established.

1. For a new setup, extract the [1.2.1 portable package](https://github.com/zhichelong/AzurLaneWallpaper/releases/tag/v1.2.1) first. Extract the [1.2.2 update](https://github.com/zhichelong/AzurLaneWallpaper/releases/tag/v1.2.2-20261219) into the same folder and replace matching app files. Existing 1.2.1 users can apply the update directly.
2. Use Wallpaper / Add to scan or import supported, already organized local resources, or refresh the online catalogue and review a download plan.
3. Adjust the view, playback and layers. Export from Tools / Export and inspect progress under Tasks.
4. Close the application before upgrading and keep `root/` and `dependencies/`. If moving to a new folder, migrate the whole `root/` directory and retain any referenced external files.

Personal data lives in `root/`. Default outputs are `root/Screenshots/` and `root/Video/`. These directories are not source repository content.

### Online sources

The downloader uses third-party community datasets labelled `CN`, `JP` and `EN` to obtain **already exported resources**. It is not an in-app game login client or a general official Unity bundle extractor. Defaults distinguish model source, source fallback, voice source and dialogue languages.

- Catalogue and descriptors: `data.nagami.moe`.
- Models, images, voices and network avatars: `azlassets.nagami.moe`.
- Optional metadata: Azur Lane BWiki.

Before downloading, the application checks local candidates and offers reuse, component supplementation or redownload/repair. HTTP/network failures can trigger a **complete-package** source switch, with the actual source recorded. Failed downloads do not replace an existing valid object. Identical names or HX variants do not prove that files from different regions are identical.

Availability depends on the service maintainers. Public access, download capability and attribution do not grant redistribution rights to game assets. Artwork and data rights remain with their respective holders; the existence of these services does not establish official authorization for this project.

## Limitations

- Current Spine runtimes cover 3.8 and 4.3, not 4.0–4.2.
- Some particles, lighting, special materials and game interactions are not fully reproduced. Partial-effect warnings remain meaningful.
- Motions, voices and interactions depend on the actual resource. The application does not claim complete game parity for every skin or mini-game.
- Image sets need supported layout/manifest data. This is not an arbitrary-folder photo viewer, and ordinary video files are excluded from library scanning.
- Video output is MP4 without an alpha channel; transparent regions use a black matte or the selected background.
- Closing the application interrupts exports. They may be queued again after restarting; encoding does not resume at an exact saved frame.
- There is no installer or in-app automatic binary updater. About in 1.2.2 links to the GitHub project and [releases](https://github.com/zhichelong/AzurLaneWallpaper/releases), alongside the permanent [update page](https://t.me/s/Picture12Ks/267).

## Architecture

A .NET 10 C#/WPF host runs the HTML/CSS/JavaScript interface through WebView2. Images use Canvas2D composition; Live2D uses PixiJS/Cubism; Spine uses version-matched WebGL runtimes. Independent export workers render frames, FFmpeg encodes video, and libvips converts images.

```text
src/Host/               Windows host, library, downloads, tasks and exports
src/Frontend/           UI, image/Live2D/Spine rendering and interaction
create/Launcher/        Native portable launcher
create/ReleaseBuilder/  Packaging and optional UI translation utility
tests/                  Basic checks without game resource fixtures
third-party/            Dependency identities, sources and license texts
media/                  Original illustrations and game-free UI screenshots
```

Runtime files must be obtained separately under their applicable terms. [BUILDING.md](BUILDING.md) explains the layout. GitHub Actions only compiles source and runs resource-free checks; it does not publish binary packages or download game samples.

## FAQ

**Do I need the whole game or a resource archive first?** Not when using the online catalogue. Choose an item and the application downloads the required files from its manifest. You can also import compatible local folders.

**Is Lively required?** Not for browsing, interaction or export. It is required only for desktop media handoff, and its executable path can be configured in Settings.

**Can a source checkout run immediately?** The C# projects compile, but playback and media export require separately supplied dependencies. No third-party SDK binaries or game resources are included.

**Will another server fix every download error?** No. Shared-domain restrictions, unavailable files or unsupported content can affect all sources. Do not mix different textures based on guessed filenames.

**How do I report a problem?** Include the application version, resource type, public skin ID, reproduction steps and error text. Do not attach extracted models, credentials, cookies, personal catalogues or private paths. Read [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## Project and asset information

This is an independent community project, not official Azur Lane software. It does not implement game account login or purchase verification. The repository contains no game models, textures, voices, personal library or third-party runtime binaries. The source publication baseline starts at **1.2.1**; earlier private development history is not included.

A project-wide open-source license has not been selected. Public source visibility does not itself grant unrestricted use, modification or redistribution. Third-party components have their own terms, and distribution of a complete binary package requires a separate review. See [third-party notices](THIRD-PARTY-NOTICES.md).

Maintainer: **TG @Picture12k**. This repository is not an official game resource mirror and grants no rights to game artwork or third-party components.
