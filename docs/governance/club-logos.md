# Club logos

DLFC draws every club a generated badge (a shield in a colour taken from the club's name, with its initials). It ships no real club logos.

## Adding real logos (optional, your responsibility)

1. Put image files (`.png`, `.svg`, `.webp` or `.jpg`) in `public/data/logos/`.
2. Create `public/data/logos.json` mapping the club name, exactly as it appears in the player database, to the file name:

```json
{ "Club Name": "club-name.png" }
```

Entries whose path is not a plain file name in that folder are ignored. A club with no entry keeps its generated badge. Rebuild and the logos show everywhere a badge is drawn: the career hub, line-ups, tables and results.

## Rights

Club logos are trademarks and usually copyrighted. Publishing them in a public repository or on GitHub Pages can lead to takedown requests, and the EPL-2.0 licence of the code gives you no right to them. Only add logos you have permission to distribute, or keep them out of git (add `public/data/logos/` and `public/data/logos.json` to `.gitignore`) and build a private copy for your own device.
