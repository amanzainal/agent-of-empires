# Set up this fork

The branch `feat/voice-input-bridge` is AoE v1.30.0 plus two changes:

- A browser microphone bridge, so a plugin can offer dictation in the composer.
- A one-row composer: `+` menu, permission mode, context ring, model menu, mic and Send.

It works on Linux, WSL and macOS.

## 1. Install the tools

- The prerequisites in [docs/installation.md](docs/installation.md), with Node.js 22.12 or newer.
- On Ubuntu: `sudo apt install tmux git build-essential curl`.
- [rustup](https://rustup.rs). It installs the Rust version that `rust-toolchain.toml` names.
- [Go](https://go.dev/dl/) 1.27.1 or newer, only for the usage badge.
- Claude Code, signed in.

## 2. Build AoE

```bash
git clone -b feat/voice-input-bridge https://github.com/amanzainal/agent-of-empires.git
cd agent-of-empires
cargo build --release --features web
mkdir -p ~/.local/bin
cp target/release/aoe ~/.local/bin/aoe
cd ..
```

Make sure that `~/.local/bin` is in your `PATH`. Then `aoe --version` shows `1.30.0`.

## 3. Build and install the plugins

```bash
git clone -b feat/aoe-1.30 https://github.com/amanzainal/aoe-voice-input.git
aoe plugin install ./aoe-voice-input

git clone -b local/weekly-from-claude-cli https://github.com/amanzainal/aoe-plugin-usage-badge.git
cd aoe-plugin-usage-badge
CGO_ENABLED=0 go build -trimpath -o bin/usage-badge-worker ./cmd/usage-badge-worker
cd ..
aoe plugin install ./aoe-plugin-usage-badge
```

The first plugin is dictation. The second plugin shows the weekly Claude limit and is optional.

## 4. Start the dashboard

Dictation needs an OpenAI API key in the environment that starts `aoe serve`.
Never commit the key. The
[voice plugin README](https://github.com/amanzainal/aoe-voice-input/tree/feat/aoe-1.30#configure-transcription)
lists the other settings.

```bash
read -rs OPENAI_API_KEY && export OPENAI_API_KEY
aoe serve
```

Browsers give microphone access only to `localhost` and to HTTPS addresses.
For a phone, use `aoe serve --tailnet`; see [remote access](docs/guides/web-dashboard.md#remote-access).

## Updates

Do not run `aoe update`: it installs the official build, without these changes.
To move to a newer AoE, rebase this branch on the new release tag and build again.
