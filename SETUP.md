# Desk player setup

## 1. Put it online
The app needs its own https address. With GitHub Pages (free):
1. Make a public repository at github.com, for example `deskplayer`.
2. Upload everything inside this folder.
3. Go to Settings > Pages, choose "Deploy from a branch", then `main` and `/ (root)`.
4. Your address will be `https://YOURNAME.github.io/deskplayer/`.

There are no passwords or keys in these files, so a public repository is fine.

## 2. Connect Spotify
1. Open your address, tap the sliders icon, and copy the redirect address shown there.
2. At developer.spotify.com/dashboard, create an app, paste that redirect address, and choose Web API.
   The account that owns the app needs Premium.
3. If someone else will use it, add their name and Spotify email under User Management.
4. Copy the Client ID. You never need the Client Secret.

## 3. Put it on your iPhone
1. Open your address in Safari, then Share > Add to Home Screen.
2. Open it from the Home Screen icon, tap the sliders icon, paste the Client ID, and tap Connect Spotify.
   Do this in the Home Screen app, because it keeps its own login separate from Safari.
3. Turn off the iPhone's rotation lock so it can switch between horizontal and vertical.

## Controls
- Swipe the cover sideways to change song, or up and down for the big clock.
- The Spotify logo opens the current song in Spotify.

## Files
- `app.js`: the screen, buttons and settings
- `spotify.js`: everything that talks to Spotify
- `demo.js`: the made-up demo songs
- `style.css`: the look

These same files can later go inside a real iPhone app using Capacitor and Xcode. The login will need a small change then.
