# Other Angle

The app opens on the shot. One playhead lets you see what each camera saw at the same instant.

## What shaped the design

The reference for the app, walkthrough and Gantt is the Final Cut multicamera editor. The picture should take priority over the controls.

- [Final Cut Pro](https://www.apple.com/final-cut-pro/) shows the timeline as an extension of the picture. I reviewed the desktop editing view, iPad touch timeline and Live Multicam viewer. They use dark neutral surrounds, square footage, little type on the picture and thin dividers. Those are visual observations from stills.
- Apple's [angle switcher](https://support.apple.com/en-kw/guide/final-cut-pro-ipad/devf57a72f52/ipados) and [precise editing controls](https://support.apple.com/en-euro/guide/final-cut-pro-ipad/dev06c7d60ae/ipados) describe movement between frames and changing angles under the same playhead. These are documented behaviors. There is no inferred animation curve.
- [Linear’s project timeline](https://linear.app/docs/timeline) separates names from time, aligns dates along a shared ruler and keeps details available on selection. That informs the planning view.
- I consulted the [Apple style reference](https://github.com/VoltAgent/awesome-design-md/blob/990a5dcc995de6690a4af28ad65c2cad0b2eb475/design-md/apple/DESIGN.md) at revision `990a5dcc995de6690a4af28ad65c2cad0b2eb475` (`VA:apple`) for restrained type weights and square photography. The retail hero, display type and product cards would interrupt use of the editor.

Only the original project graphics, licensed type and [credited footage](docs/footage.md) appear in the deliverable. There is no Apple or Linear artwork. The scope is a working native and web video editor.

## Working rules

- Use the actual recording for the viewer, thumbnails and timeline. Keep camera IDs legible. Fit the full frame. Reserve saturated color for the material and the current selection. The unselected surroundings should recede when a bright frame appears.
- Keep main actions in reach. Import opens the system picker. A sample match runs a real search. A guest has to preview the actual silent export and explicitly approve it. A match, a choice and an approval remain distinct.
- Show a neutral charcoal work area (`#151516`), toolbars (`#202022`), raised controls (`#2c2c2e`), subtle dividers (`#414145`), primary text (`#f5f5f6`) and secondary text (`#b6b6bb`). Use a white playhead, yellow (`#ffcc32`) for selection and a muted blue audio track. Pair color with text or geometry.
- The mark is two offset viewfinders. Use system sans on Android and Inter on the web. Keep controls at 13–15 px, titles around 16–20 px, with distinct monospaced timecode. Use the display space for the picture. Keep buttons compact with larger touch targets. On small screens the viewer and transport precede the inspector. Use the same reading order with a keyboard.
- Scrubbing and jogging update the picture directly. Keep the playhead still when toggling cameras. Use time for playback, never for a decorative reveal. A reduced-motion user can start playback explicitly. Avoid constantly moving idle elements.
- The planning view carries its own foreground and background colors, with the same structural hierarchy in light and dark environments. A standalone still has fixed, matching ink and paper. Keep the mismatched-host test.

## Review

Compare the earlier and revised app at desktop and phone sizes. Inspect real renders of the viewer, selection, replay, guest approval, interrupted delivery, room verification and chart. Check focus, arrow keys, quantization, scrub position, fit, dark and light text contrast, mobile wrapping and accessible error recovery. Use the [verification record](docs/verification.md) for tested scope and limits.
