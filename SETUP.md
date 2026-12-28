# Desk player

A now playing display for a phone on a desk stand: https://asheralittle.github.io/deskplayer/

## Put it on an iPhone
1. Open the address in Safari, then Share > Add to Home Screen.
2. Open it from the Home Screen icon, tap the sliders icon, then Connect Spotify.
   Do this in the Home Screen app, because it keeps its own login separate from Safari.
3. Turn off the iPhone's rotation lock so it can switch between horizontal and vertical.

Spotify asks for a new login about every 180 days.

## Let someone else use it
Add their name and Spotify email under User Management at developer.spotify.com/dashboard. Spotify allows up to five people.

## Controls
- Swipe the cover sideways to change song, or up and down for the big clock.
- The Spotify logo opens the current song in Spotify.

## Files
- `app.js`: the screen, buttons and settings
- `spotify.js`: everything that talks to Spotify, with the Client ID at the top
- `demo.js`: the made-up demo songs
- `style.css`: the look

If the web address ever changes, update the Redirect URI in the Spotify dashboard to match.
