# Swipely

Swipely is a free photo carousel maker that runs in a phone browser. You pick photos, it places them on one long canvas, and it cuts that canvas into slides for Instagram or TikTok. It has no account, no watermark and no paid tier.

## Install

**Open the app: https://hassannasir-code.github.io/swipely/**

You do not need a GitHub account.

- **iPhone.** Open the link in Safari. Tap Share, then Add to Home Screen.
- **Android.** Open the link in Chrome. Open the menu, then tap Add to Home screen.
- **Computer.** Open the link in any current browser. Chrome and Edge show an install button in the address bar.

After the first visit, the app opens without a connection. The [website](https://hassannasir-code.github.io/swipely/site/) has a guide with pictures.

## What it does

- Builds a carousel from up to 100 photos in one of five styles. A button makes another layout from the same photos.
- Fills a template with all the photos you pick at once. If photos are left over, it offers to add slides.
- Includes 31 templates. Eight of them are made for Stories. You can save your own layouts as templates.
- Turns a carousel into a Story video of up to 60 seconds. There are eight scroll styles, and you set the speed, size, corners and background.
- Edits photos with 15 filters, seven sliders, crop and frame styles. One button applies a look to every photo.
- Adds text with five effects, stickers, gradients, patterns and blurred photo backgrounds.
- Switches a project between 4:5, 3:4, 9:16 and 1:1.
- Exports up to 20 slides as JPG or PNG. Each slide is 1080 pixels wide.
- Saves a project as a backup file that you can open on another device.

## The free promise

Every feature works for every person. The app must not add a paywall, a trial, a locked item, a watermark, an advert or an account. The app runs on the phone and needs no server, so extra users do not add a processing bill.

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
| `story.js` | Story scroll styles, video and pictures |
| `app.js` | Screens, touch gestures, editor tools and export |
| `site/` | The website and the guide |
| `sw.js` | Offline copy of the app |
| `vendor/mp4-muxer.js` | Writes MP4 files. MIT license, by Vanilagy |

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
- Clearing browser data deletes your projects. Safari may also delete them after 7 days without a visit. Add the app to the Home Screen or save a backup file.
- Story videos have no sound. Add music in Instagram.
- Video clips and background removal are not built.
- The app was tested in Chrome at phone size. It has not been tested on an iPhone.

## Credits

The app loads its typefaces from Google Fonts. The website includes Anybody and Hanken Grotesk under the SIL Open Font License. The code draws the sample pictures, stickers and templates.

## License

The code is released under the MIT license. See `LICENSE`.
