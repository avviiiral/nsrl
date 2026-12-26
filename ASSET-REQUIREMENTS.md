# Asset requirements

## In use (verified, from nsrl.in)

| File | Source | Notes |
| --- | --- | --- |
| `public/brand/nsrl-logo.png` | nsrl.in/nsrl-logo.png | Original, byte for byte |
| `public/brand/nsrl-logo-160.webp`, `-320.webp` | resampled from the original | Delivery copies; not redrawn or recoloured |
| `public/favicon.ico` | nsrl.in/favicon.ico | Original |
| `public/images/nsrl-truck-loading-dock-{480,800,1200}.webp` | nsrl.in/north-south-roadlines-truck-view.jpeg | Company's own photo, resized |
| `public/clients/britannia.svg`, `tata.svg` | the Wikimedia files nsrl.in itself displays | Official logos |
| `public/clients/dmart.png` | inline image on nsrl.in (196×46) | Low resolution; replace with a vector |

The 3D truck, road and scenery are procedural (no downloaded models). The truck is an Indian
two-axle box truck modelled on the company's own Eicher photo above: rust-red semi-forward cab,
right-hand drive, black tassels at the front corners, painted bumper insert, yellow commercial
plate (only the MP 09 series is shown; no registration number is made up), side and rear
under-run guards, retro-reflective tape, and "HORN OK PLEASE" on the rear doors. The body's front
repeats the real truck's "GOODS ● CARRIER" panel. Every livery draws the original logo file; it
does not recreate it. The headlamps are real spot lights that light the road (worn asphalt
whose tyre-polished wheel tracks catch them) rather than a painted beam; the truck's materials
carry road dust, dirt runs and occlusion under the body. On desktop the low sun casts the
truck's shadow, and the frame is rendered in HDR so lamps bloom, with fine film grain.

## Still needed

| Asset | Where it goes | Until supplied |
| --- | --- | --- |
| Bisleri, Samsung, Nilkamal official logos (SVG) | `public/clients/`, `CLIENTS` in site.config | Name set in type. Wikimedia rate-limited downloads; the live Samsung link is dead |
| DMart logo as SVG | `public/clients/dmart.svg` | Small PNG from the live site |
| Licensed photography: highway fleet (wide), yard/fleet in Indore, dispatch floor, warehouse, highway infrastructure, office exterior | `public/images/`, `IMAGES` in site.config (WebP/AVIF, ~1600–2400 px, record width/height) | Drawn road plates or diagrams; only one real photo exists |
| Optional: a GLB of a real NSRL vehicle (≤1.5 MB, Draco-compressed) | would replace `src/app/three/truck.ts` | Procedural truck |

Never use stock photos presented as NSRL's own operation, and never add client logos without a
confirmed client relationship.

## Hero truck (2026-12-26)
Modelled on `public/images/nsrl-truck-loading-dock-1200.webp` (Eicher Pro 1059XP): rust-red cab, signboard, 4x2, single rear tyres (assumed from published specs; the photo shows only the front). A rear and side photo of the real truck would confirm body and wheel details.
