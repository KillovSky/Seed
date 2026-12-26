# Seed

[Português](README.md) · **English**

The bare base of [Íris](https://github.com/KillovSky/Iris): it connects to WhatsApp, receives messages and
dispatches commands. It ships with no commands, so you can build your bot from here. Multi-step
conversations, media, group actions, per-command restrictions, storage and replying to your own
number’s commands are already in place.

## Getting started

Requires Node.js 22.12 or newer.

```bash
npm install
cp config.example.json config.json
npm start
```

Edit `config.json` before starting. A QR code appears in the terminal; to pair with a code instead, set
`pairingPhone` to your bot's number.
With `"selfCommands": true`, it also answers what you type on that number. The session is kept in `auth/`, which must not be shared.

## Layout

```
src/
  index.ts        registers plugins and starts
  core/           kernel, events, config and logging
  whatsapp/       translates Baileys into the core contracts
  plugins/        WhatsApp connection and command dispatch
  commands/       your commands
```

## Full guide

The [guide](docs/guide.en.md) goes from your first command to going live: arguments, data, plugins, media,
tests and common problems.

## License

[MIT](LICENSE)
