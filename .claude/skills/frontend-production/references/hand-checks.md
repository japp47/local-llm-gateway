# Hand checks: what no script can prove

The scripts prove contrast, tokens, the CSP shape and the font budget. They cannot see the page
the way a person does. Do the checks that apply to what you changed, and say in the report which
ones you did and which you did not.

Start the page in single-user mode with a throwaway data folder:
`DATA_DIR=$(mktemp -d) npm run dev:single`, then `llm open` (or `npm run dev:web` for Vite).

## Every visible change

| Check | How | Pass when |
|---|---|---|
| Light and dark | Appearance: Light, then Dark; then System with the OS switched | every state readable; no element keeps the other theme's colour |
| No theme flash | Dark saved, OS light, hard reload (Cmd+Shift+R) a few times | the page never paints light first |
| Phone width | DevTools device mode, 390 x 844, then 320 wide | no sideways scroll except inside code blocks; targets feel 44px |
| Zoom | Cmd + to 200% on desktop | nothing overlaps or is cut off; the composer stays usable |
| Keyboard only | Tab from the skip link through the page | order matches `design.md` Accessibility; the ring is always visible; Escape closes what is open |

## When you touch these areas

| Area | Check | Pass when |
|---|---|---|
| Fonts or `index.html` | DevTools Network, cache disabled, reload | each `.woff2` downloads once; no request leaves the gateway; Wi-Fi off still renders |
| Text sizes | macOS Safari, Settings > Advanced > minimum font size, or browser text size larger | text grows; layout reflows, nothing clipped |
| High contrast | macOS Accessibility > Display > Increase contrast | borders and muted text darker; still readable in both themes |
| Forced colours | Chrome DevTools > Rendering > Emulate forced-colors: active | every button, field, focus ring, selected row and dialog edge visible; QR still white |
| Reduced motion | macOS Accessibility > Display > Reduce motion | drawer appears without sliding; Jump to latest jumps; status dot still |
| Screen reader | VoiceOver (Cmd+F5): send a message | hears "Waiting for the answer.", then "Answer ready." and the answer once; never the streaming text or the seconds |
| Dialogs and drawer | Open, Tab around, Escape | focus moves in, stays in, returns to the opener; page behind not reachable |
| Phone over Wi-Fi | `llm start --phone`, pair a real phone on plain HTTP | page works; Copy receipt falls back; theme choice is kept after reload |
| Safari | Open the page in Safari (desktop, and iPhone if you can) | fonts load once, theme right on first paint, composer does not zoom on focus |

## Reading comfort (answers)

Count characters per line in an answer at desktop width: about 60-75 is the target (the
column is `38rem` at 1.0625rem). Paste one full line of a long answer into
`node -e "console.log(process.argv[1].length)" "<line>"`.
