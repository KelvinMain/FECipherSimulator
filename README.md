# Cipher Offline Deck Tester

Personal offline Fire Emblem Cipher tester for Season 1 cards (B01-B04 plus S01-S06 exclusives).

## Card images

This app does not download or ship card art. To show your own SAMPLE images, put PNG files in the `cards` folder. Either printed ids or number-only names work:

- `B01-001.png`
- `B01-001SR.png`
- `B01-001SR+.png`
- `S01-001.png`
- `S01-001ST.png`

Booster cards B01-B04 use the B files. Starter exclusives are separate prints, so S01-S06 need their own images, for example `S01-001.png` for Marth: Star and Savior. Subfolders such as `cards/starter/` also work.

During development, use the `cards` folder in this project. In the packaged app, put a `cards` folder next to the `.exe`.

If an image is missing, the table shows a readable fallback frame with stats and English skill text.

## Run

```bash
npm install
npm test
npm run dev
```

For the desktop window during development, start Vite and then launch Electron against `http://localhost:5173`.

## Package a Windows exe

```bash
npm run package:win
```

The portable exe is written under `release/`. Put your `cards` folder next to that exe, or keep it in the project folder above `release/`.
