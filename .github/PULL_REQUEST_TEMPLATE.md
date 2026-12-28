## Summary

<!-- Explain what this PR changes and why. Link any related issue (`Fixes #...`). -->

## Type of change

- [ ] Bug fix
- [ ] New feature / core improvement
- [ ] New city configuration (`cities/<slug>/`)
- [ ] Mobile / UI polish
- [ ] Documentation / governance

## Checklist

- [ ] `npm test` passes locally (including tests for both main path and refusal/edge cases)
- [ ] Test caches are isolated (`fixture-config.js` / temp dir) — no changes to `data/`
- [ ] Verified on both **mobile** (`390×844`) and **desktop** viewports (if UI changed)
- [ ] Open-data attributions and `/privacy` remain accurate
- [ ] No secrets, raw visitor IPs, or personal data logged or committed
- [ ] `README.md` / `cities/README.md` updated if behavior or env vars changed
