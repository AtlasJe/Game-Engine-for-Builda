# BuildaGame Agent Installed (project-scoped)

Runtime (all inside this project):

- CLI: ./.builda-agent/builda
- Skill: ./.builda-agent/SKILL.md
- Env: ./.builda-agent/publish.env
- Installed version: 0.4.188 (CLI/publish skill version; SDK is pinned independently)

Credentials stay under $HOME/.builda-agent/ (token / refresh-token only; run `builda auth status` for this project's store).

Next for SDK-only tasks:

    ./.builda-agent/builda check
    ./.builda-agent/builda auth
    ./.builda-agent/builda sdk install
    ./.builda-agent/builda sdk check
    ./.builda-agent/builda sdk smoke

Next for upload-draft tasks:

    ./.builda-agent/builda check
    ./.builda-agent/builda auth

Game identity lives in ./.builda-agent/game.json (committed with the project).
