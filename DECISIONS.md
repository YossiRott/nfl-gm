# Decisions

One line each: decision, then reason.

- Relative base (`./`) and hash routing: the same build works on GitHub Pages, a root domain or drag-and-drop hosting, and offline.
- `vite-plugin-pwa` with prompt-style updates: the player decides when to reload; a game in progress is never interrupted.
- Own tiny hash router instead of react-router: fewer kilobytes, only a few dozen flat screens.
- gettext-style i18n (`t('English text', vars)`): English strings are the keys, so one dictionary adds a language. ESLint blocks raw text in UI files.
- The engine mutates one League object inside a Web Worker; the UI only gets snapshots. Keeps the UI at 60 fps and the engine testable in Node.
- Seeded mulberry32 RNG stored in the save: same save + same choices = same result, and tests are repeatable.
- Money is stored in thousands of dollars as integers. The 2026 cap is $301.2M.
- A new career starts at Week 1 of 2026 with the real schedule (optional: training camp start with preseason).
- Players on real injured reserve late in the season are treated as healthy at the start: the save starts in September.
- 2026 real stats only feed ratings, they are never shown as already played in the save.
- Dead money and cap rollover are approximated per team: the public data does not include them.
- AI general managers get generated names; head coaches come from the nflverse schedule, coordinators from Wikipedia lists (nflverse does not include them).
- DE covers all edge rushers, including 3-4 outside linebackers: one position for one job.
- Delegation has three modes: me / ask / staff. "Ask" shows the staff's suggestion as a to-do the user approves.
- `autoPlay` setting lets the AI control the user's team: used by the soak test and available as "let staff run everything".
- npm cache, temp files and Playwright browsers live on drive E: because C: is almost full.
- `NFL_GM_Build_Prompt.md` and `run.ps1` are git-ignored: they are the owner's private working files and the repo is public.
- The GitHub repository is public: GitHub Pages on a free plan needs that.
- Commits use the GitHub no-reply address: the owner's private e-mail is never published.
- Vite 6 / Vitest 3 / plugin-react 4: the newest set that works together without peer conflicts.
- The worker saves by itself (900 ms after the last change, gzip): an iPhone can kill the app at any moment, so there is no "save before you leave".
- The offline badge compares Cache Storage with `assets.json`, a file list written by the build. A service worker that is "active" but incomplete is not reported as ready.
- The offline test runs its own small server and really shuts it down: Playwright's offline switch blocks page reloads on WebKit, and a missing server is closer to a plane anyway.
- The "New version available" toast only appears when an older version was already active; the first install is not an update.
- Design: one bold element, the slanted score-bug slab in team colours. Everything else is quiet. Very dark logos get a thin light edge on dark surfaces.
- Hubs with tiles for Team, League and Office keep every screen within two taps of the tab bar.
- Mentality ("killer instinct", "complacent") is rolled per team when a game starts and updated by big moments, so the same roster does not behave the same every week.
- Target share and sack share are flattened compared with pure ratings: the first version produced 2,600-yard receivers and 28-sack seasons. `tests/unit/leaders.test.ts` guards this.
- The "much better team wins 75-88%" test uses the strongest against the weakest real roster, with a tolerance of 70-92% for 240 games.
- A position without a healthy starter, a roster over the limit and a team over the cap each have a one-tap staff solution on the screen the red button leads to. A test plays two seasons with on-screen buttons only to prove there is no dead end.
- Getting fired always leads to at least one job offer. Retiring can be taken back.
- "Pro Bowl" and award names are used as plain text, as the prompt asks; the app carries a notice that it is an unofficial fan project.
- The big board can be reordered by dragging or with an arrow button: dragging 30 rows with a thumb is slow.
- Player photos load from public URLs only when online and fail silently. They are never precached, to keep the install small.
- Source data decides who is active. If a retired player is listed by nflverse as active, he starts in the game and usually retires after the first season.
- `window.__app` and `window.__act` exist for the browser tests. The game has no server or leaderboard, so they give nobody an advantage.
