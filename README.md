# Swipely

Swipely is a free photo carousel maker that runs in a phone browser. You pick photos, it places them on one long canvas, and it cuts that canvas into slides for Instagram or TikTok. It has no account, no watermark and no paid tier.

## What it does

- Builds a carousel from up to 100 photos in one of five styles. A button makes another layout from the same photos.
- Fills a template with all the photos you pick at once. If photos are left over, it offers to add slides.
- Includes 21 templates. The smallest holds 1 photo and the largest holds 51.
- Moves, scales, rotates, crops, swaps and filters photos. It also adds text, stickers, frame styles and backgrounds.
- Exports up to 20 slides as JPG or PNG. Each slide is 1080 pixels wide.

## Run it

The app has no build step and no dependencies to install. Serve the folder with any static server.

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Files

| File | Contents |
| --- | --- |
| `index.html` | Page structure and styles |
| `engine.js` | Storage, drawing, templates and automatic layouts |
| `app.js` | Screens, touch gestures, editor tools and export |

## How it works

A project is one canvas that is `slides x 1080` pixels wide. A photo can sit across the line between two slides. The export draws each slide from the same coordinates, so the two halves line up.

The editor, the previews and the export all call the same `draw()` function. The export draws one slide at a time to limit memory use on phones.

Photos and projects are stored in IndexedDB in your browser. The app does not upload them. It contacts Google Fonts to load typefaces.

## Add a template

Add an entry to `TEMPLATES` in `engine.js`. This one makes a single square slide with two photos.

```js
{ n: 'Two up', cat: 'Grids', f: '1:1', make() {
  return [bgs(1, '#ffffff'), [frame(60, 60, 470, 960), frame(550, 60, 470, 960)]];
} },
```

## Limits

- Photos over 2160 pixels on the long edge are scaled down when you add them.
- Clearing browser data deletes your projects.
- Video, background removal and offline use are not built.
- The app was tested in Chrome at phone size. It has not been tested on an iPhone.

## Credits

The typefaces come from Google Fonts. The code draws the sample pictures, stickers and templates.

## License

The code is released under the MIT license. See `LICENSE`.
