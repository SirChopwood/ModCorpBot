# Global text packs

Put seasonal text packs here as `<pack-name>.csv`, for example `camp-neko.csv`.

Each line is the original English text and its replacement:

```csv
"Welcome to team %1!","Welcome to cabin %1, camper!"
"Points awarded","Merit badges earned"
```

- List only the text you want to change. Anything missing keeps its default.
- Keep placeholders such as `%1` in the replacement.
- A module can have its own packs in `modules/<module>/locales/`. Those win for text inside that module.
- Switch the active pack per server with `/locale` or on the website.
