# glb-to-2p5d: how it works

Mapped at 2027-01-02 from commit d9beba1 by Atlas 1.28.0.

## What this is

9 parts, mostly JavaScript (54 files), HTML (5), Astro (4), CSS (2), TypeScript (2), GDScript (1) and Python (1). Work enters through 6 doors; CI and Handbook and coverage each reach 4 parts, and CI is followed because it comes first by name. It publishes a package to npm, chosen at run time. It deploys a site to GitHub Pages. People run glb-to-2p5d.

## What changed since 2027-01-02 (43520ca)

- site/src/components/CaseViewer.astro is now also read by test/inspection-a11y.test.js.
- site/src/styles/starlight-custom.css is now read by test/wave-g9-remediation.test.js.
- src/match.html is now also read by test/inspection-a11y.test.js.
- And 4 more new writers and readers of places.
- 1 file added and 5 changed content, across 3 parts.

## What comes in

1. **CI.** On a pull request; on a push to main. Runs examples/demo.js, scripts/verify-pack.mjs, src/cli.js and 17 more.
2. **Handbook and coverage.** On a pull request; on a push to main; or by hand. Runs site/scripts/check-viewer.mjs, site/scripts/check.mjs, site/scripts/coverage.mjs and 21 more.
3. **npm release.** By hand. On main, it runs src/cli.js and test/.
4. **CodeQL.** On a pull request to main; on a push to main; on a schedule (`41 6 * * 1`), Monday at 06:41 UTC; or by hand. Runs no file this map can see.
5. **Dependency Review.** On a pull request. Runs no file this map can see.
6. **glb-to-2p5d** (a command people run). Runs src/cli.js.

## What happens through CI

1. The workflow runs examples/demo.js in examples, scripts/verify-pack.mjs in scripts, src/cli.js in src and test/ in test.
2. It writes to out/, which is not tracked.

## Who reads the results

CI writes only to out/, which is not tracked.

## The other doors

**Handbook and coverage** runs site/scripts/check-viewer.mjs, site/scripts/check.mjs, site/scripts/coverage.mjs and 21 more, reaches examples and src, writes to dist/ and site/dist/, which are not tracked, runs git, and deploys the site on a push to main or by hand.

**npm release** runs src/cli.js and test/ on main, reaches examples, and publishes a package to npm, chosen at run time, on main.

**CodeQL** runs no file this map can see and scans code with CodeQL.

**Dependency Review** runs no file this map can see and reviews dependency changes.

**glb-to-2p5d** (a command people run) runs src/cli.js.

## What breaks what

- **src** is imported by 2 parts (examples, the site), and by 1 more only from tests; it sits on the path of 4 doors.
- **examples** is imported by 1 part (the site), and by 1 more only from tests; it sits on the path of 3 doors.
- **test** is imported by no other part and sits on the path of 3 doors.

## What tends to change together

No two source files changed together often enough to name.

Window: 180 days; a pair counts from 3 shared commits, since the window holds fewer than 30 qualifying commits.

## What no test touches

- **integrations** is imported by no test.
- **scripts** is imported by no test.

## Written but never read

No place this map can see is written, so none goes unread.

## Helpers that look duplicated

No two parts export a helper that looks alike.

## Generated, never hand-edited

Nothing in this repository writes to a tracked place this map can see.

## Hand-authored

People write .github/, the repository root and site/. Nothing in this repository writes to them. The data in docs/ is written by no code this map names.

## Where to start

.github/workflows/ci.yml → src/cli.js → src/paint.js → src/pack.js → src/model.js → src/plan.js → src/cells.js

Read those in order to follow one pull request end to end.

## What this map cannot see

- 5 imports could not be resolved: `test/checks.test.js` imports a path built at run time; `test/direct.test.js` imports a path built at run time; `test/rehearse.test.js` imports a path built at run time; and 2 more.
- 10 reads use paths built at run time and are not named here.
- 3 writes go to places this repository does not track, so they are not listed as generated.
- 30 writes and 36 reads go to a path their caller passes, not to this repository.
- 1 write and 5 reads go to a temporary directory or a path their caller passes, not to this repository.
- 2 writes and 1 read go to a temporary directory, not to this repository.
- 2 reads go to the directory the command is run in (site/), not to this repository.
- 2 commands are built at run time and not followed, all of them in tests.
- Statistics confidence is low: fewer than 30 qualifying commits in the window, and fewer than 25 source files reach 10 revisions.

Regenerate with `npx --yes @dogfood-lab/atlas map`.
