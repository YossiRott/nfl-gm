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
