# NFL GM

**Play it: https://yossirott.github.io/nfl-gm/**

You are the head coach and the general manager of an NFL team. Call the plays, set the depth chart, run practice, negotiate contracts, trade, scout and draft, season after season. It runs on your iPhone, fully offline, with no account and no server.

Unofficial fan project. Not affiliated with the NFL or NFLPA. Player ratings are estimates calculated from public statistics.

## Install on iPhone

1. Open **https://yossirott.github.io/nfl-gm/** in **Safari**.
2. Tap the **Share** button, then **Add to Home Screen**, then **Add**.
3. Close Safari and open **NFL GM** from its new icon while you are still online.
4. Wait for the green **Ready for offline** badge at the bottom of the start screen. This takes a few seconds.

Start your career in the app from the icon, not in the Safari tab: iOS can keep separate storage for the two. To move a career over, use Export in one and Import in the other.

## Before your flight

- [ ] Open the app from the Home Screen icon once while online.
- [ ] Check that the start screen (or Office, Settings) says **Ready for offline**. If not, tap **Download everything now**.
- [ ] Update if the app offers "New version available".
- [ ] Open your career and tap **Office, Saves, Export save** to keep a backup in Files.
- [ ] Turn on Airplane Mode, close the app completely, open it again and start a game as a test.
- [ ] On a long flight, turn on **Battery saver** in Settings.

## Good to know

- The game saves itself after every decision. You can keep several careers and extra copies.
- iOS can delete website data when the phone runs out of space. The app asks for protected storage and reminds you once a week to export a backup.
- Too many decisions? **Office, Delegation** hands any area to your staff.
- Player photos are the only thing loaded from the internet. Offline you see a drawn avatar.

## Run it on a computer

You need [Node.js](https://nodejs.org) 20 or newer. All commands work on Windows, macOS and Linux.

```
npm install
npm run dev        # development server
npm run build      # finished app in dist/
npm run preview    # serve dist/ locally
npm run check      # types, lint and unit tests
npm run e2e:install && npm run e2e   # browser tests on WebKit (iPhone) and Chromium
npm run soak       # 20 simulated seasons, writes balance-report.md
npm run screenshots
```

## Update the rosters

```
npm run data:build   # downloads current rosters, contracts, stats, schedule and logos
npm run build
```

Commit and push to `main`: GitHub Actions publishes the new version, and the app offers the update the next time it is online. Running careers keep their own players. New data is used for new careers.

Sources: [nflverse](https://github.com/nflverse/nflverse-data) (rosters, stats, contracts from OverTheCap, schedule, draft picks), nflverse team info (logos and colors) and Wikipedia (coordinators).

## Use your own logos

Put a PNG per team into `public/logos/`, named by abbreviation: `KC.png`, `PHI.png`, `LA.png` (Rams), `LAC.png`, `WAS.png` and so on. About 200 x 200 pixels with a transparent background works best. If a file is missing, the app draws a badge with the abbreviation in team colors. Then run `npm run build`.

## Other hosting

The build uses relative paths, so it works in any folder. Run `npm run build` and drag the `dist/` folder onto [Cloudflare Pages](https://pages.cloudflare.com) (Create, Upload assets) or [Netlify Drop](https://app.netlify.com/drop). HTTPS is required for offline use; opening a local address like `http://192.168.x.x` on the phone will not work offline.

To publish your own copy on GitHub: create a repository, push this code to `main`, then choose **Settings, Pages, Source: GitHub Actions**. The workflow in `.github/workflows/deploy.yml` does the rest.

## Optional: a native iOS app

This needs a Mac with Xcode.

```
npm install @capacitor/core @capacitor/cli @capacitor/ios
npx cap init "NFL GM" com.example.nflgm --web-dir dist
npm run build
npx cap add ios
npx cap sync
npx cap open ios
```

Choose your team under Signing & Capabilities in Xcode, connect the iPhone and press Run. A free Apple ID works, but the app then has to be installed again every 7 days. Export your save in the web app and import it in the native one.

## How it is built

React, TypeScript and Vite. The whole game engine (`src/engine`) is plain TypeScript with a seeded random generator and runs in a Web Worker. Saves are compressed JSON in IndexedDB. See [DECISIONS.md](DECISIONS.md) for the reasons behind the design, [PROGRESS.md](PROGRESS.md) for the feature checklist, [balance-report.md](balance-report.md) for the long-run simulation and [screenshots](screenshots) for every screen.
