# FRAMEFLOW — Brief
## What it is
Local-first Windows video editor. Tauri 2 + React/TypeScript, FFmpeg for export.
## How to run
npm install && npm run tauri dev
## Key files
- src/timeline/Timeline.tsx — timeline UI, zoom, clip drag
- src/engine/export.ts — FFmpeg export pipeline
- src-tauri/src/main.rs — native commands
## Status
Milestone 3: export
- [x] MP4 export
- [ ] Export progress bar
- [ ] Cancel export
## Next steps
Progress bar: parse FFmpeg `-progress` output in export.ts.
## Gotchas
- FFmpeg path differs in dev and in the bundled build; use resolveFfmpeg().
