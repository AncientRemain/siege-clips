# stats.cc fixes

Installed copies of Siege Clips read `compat.json` from this folder on GitHub when they start, every
6 hours and whenever stats.cc updates. That way a stats.cc change can be handled within hours,
without a new Siege Clips version. Only a file signed with the release key is accepted
(see `tools/sign.js`).

Edit `rules.json`, then sign and publish it:

```powershell
npm run sign-compat
git add compat
git commit -m "stats.cc fixes: <what changed>"
git push
```

What `rules.json` can hold:

| Key | What it does |
| --- | --- |
| `adDomains` | More ad servers to block in stats.cc, like `"newads.com"` (also blocks its subdomains) or `"*.ads.example.com"`. Applies the next time stats.cc starts. |
| `allowDomains` | Servers to stop blocking, for when blocking one breaks stats.cc's page. |
| `statscc` | Per stats.cc version: `{ "match": "0.17.", "tab": false, "adblock": false, "note": "..." }`. `match` is a version (`"0.17.0"`) or its start (`"0.17."`); the first entry that matches counts. `tab: false` turns the Clips tab off and `adblock: false` turns the ad block off for that version, until a fixed Siege Clips is out. |
| `note` | A short message shown in every copy (library page and Settings). Keep it plain. |

Anything else (stats.cc reporting games differently, the Clips tab needing new placement code)
needs a new Siege Clips version: fix it, raise the version in `package.json`, and run
`npm run release -- --notes-file=release-notes.md`.
