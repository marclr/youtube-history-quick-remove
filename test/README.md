# Manual testing

## Option A: local fixture (no YouTube)

1. Open a terminal at the project root and serve the files, for example:
   `npx --yes serve .` or `python -m http.server 8080`.
2. Open the server's main page in the browser, for example
   `http://localhost:8080/test/`. The fixture `test/fixture.html` loads
   `../content.css` and expects `content.js` to run too.
3. To load `content.js` in the fixture, temporarily add this at the end of the
   `<body>` of `test/fixture.html`:
   `<script src="../content.js"></script>`, or paste it into the browser
   console: `fetch("../content.js").then(r => r.text()).then(t => (0, eval)(t));`
4. The fixture page has a `location.pathname` other than `/feed/history`, so
   `content.js` will not act on its own. To test the logic in the fixture, open
   the console and run: `history.pushState({}, "", "/feed/history");` then re-run
   `content.js`.

Expected result in the fixture:

- A `yhr-remove-btn` button (trash icon) appears next to each menu button (⋮) of
  the 3 rows.
- Opening a row's menu hides the "Remove from history..." element
  (`data-yhr-hidden="true"`).
- Clicking the trash button opens the menu, clicks the remove element, and the
  row disappears. `Removed via fixture: ...` appears in the console.
- No duplicate buttons are added on re-render (each row has a single
  `.yhr-remove-btn`).

## Option B: real YouTube

1. In `chrome://extensions` (Chrome) or `brave://extensions` (Brave), turn on
   developer mode.
2. Click "Load unpacked" and select the project folder (the one with `manifest.json`).
3. Go to `https://www.youtube.com/feed/history` while signed in.
4. Expected result: each video shows an extra trash-icon button next to the menu
   (⋮).
5. Open the menu (⋮): the "Remove from watch history" element should not be
   visible.
6. Click the trash button: the menu opens, "Remove from history" is clicked,
   and the video disappears from history.

## Validate the manifest

```
node -e "JSON.parse(require('fs').readFileSync('manifest.json','utf8')); console.log('manifest OK')"
```
