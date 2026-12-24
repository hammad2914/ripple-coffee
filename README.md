# Ripple Coffee Co.

**[See it live](https://ripple-coffee.vercel.app)**

![The first screen: a coffee cup seen from above, its long shadow pointing at 4 on a dial of 24 hours, with the words "It's 4:10. Time for a cortado."](docs/home.jpg)

A design concept for a coffee bar in Lahore. The first screen is a clock: the cup's shadow points at the time in Lahore, and the page suggests what to drink at that hour.

Ripple is not a real business. The bars, prices and email address are made up, and no order or sign-up is sent to a server.

<p>
  <img src="docs/draw.jpg" width="49%" alt="A cup from above with a leaf drawn in milk, and the milk jug beside it">
  <img src="docs/steam.jpg" width="49%" alt="Steam rising from a cup and spelling the words See you soon">
</p>

## What's on the page

- **The clock.** The light follows today's real sunrise and sunset in Lahore. Drag the shadow to move through the day, and the drink and the open bars change with it.
- **The drawing.** Your mouse or finger is the milk jug. Save your cup as a picture, or send it as a link that pours your drawing again on someone else's screen. The drawing is stored in the link itself, so nothing is uploaded.
- **The menu.** Point at a drink and a glass pours it, layer by layer. The glass is modelled in centimetres, so 36 ml of espresso fills as much of it as it really would.
- **The beans.** A 3D bag for each origin, with its label printed on it. Pick a grind, a bar and how many bags, and it opens an email with the order written.
- **The bars.** A 3D map of Lahore in the site's own colours. Choose a bar and the camera flies there and circles it.
- **The steam.** The steam from the last cup writes words. Type your name and it writes that too.

## How it's made

- **3D:** every cup, glass and bag is built in code with Three.js. There are no 3D model files or photos on the site.
- **Milk:** each drop pushes the milk already there aside, the way latte art works (`src/lib/milk.ts`)
- **Steam:** a small wind simulation in WebGL shaders (`src/lib/steam.ts`)
- **Map:** MapLibre GL with OpenFreeMap tiles
- **Movement:** GSAP and Lenis smooth scrolling, with less motion for visitors who ask their system for that
- **Site:** Next.js 16, React 19, TypeScript, Tailwind CSS 4

## Keeping it smooth

The page has five 3D scenes and a map, and I built it on a PC with an old 512 MB graphics card. At first it froze for up to 2.7 seconds on the way down.

The longest freeze had a surprising cause. The menu glass was drawing faster than the card could finish, and the unfinished pictures piled up until the page stopped, one section later. Now a scene skips a picture when the card is behind, and the scenes get ready one at a time in small steps.

On that same card, at 1920 × 1080, each section now averages 52 to 60 frames a second, and the longest pause is under 0.3 seconds. The code is in `src/lib/motion.ts` and `src/lib/cup.ts`.

## Run it

```
npm install
npm run dev      # http://localhost:3000
```

It needs Node 20.9 or newer, and no keys or accounts.

## Credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, with tiles from [OpenFreeMap](https://openfreemap.org).
