## Release candidate (`dev` → `main`)

Use with `?template=release-candidate.md`. D127: the D48 checks run here, not on every pull request.

## Packages in this release

<!-- List the Linear issues (BIZ-n) and their PRs. -->

## Agent pre-check (run on the preview of this PR)

- [ ] axe: no serious or critical issues (link the report)
- [ ] Contrast: light and dark pass
- [ ] Lighthouse mobile, Slow 4G: LCP ≤ 2.5 s, page weight ≤ 300 KB before images (Design inputs, Performance)
- [ ] Phone-size screenshots (360 × 800): Today, sidebar, sign-in, Settings, dark mode

## Human check (D48)

- [ ] Reviewed on a mid-range Android (4 GB RAM, Android 12–14), over throttled 4G. Any such phone counts; it does not have to be a Moto G.
- [ ] Every deferred "D48 phone checks" item from the merged PRs is ticked here

## Rollback note
