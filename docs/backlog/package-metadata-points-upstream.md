---
worth: later
where: package.json
added: 2026-12-17
---
# package metadata still points at the upstream project

`author` is `lotrez` and `repository` is `lotrez/facebook-cli`. `@types/bun` is `latest`. `build` targets
`node`, but the entry has a `bun` shebang and Bun 1.3+ is required, so a published `dist` started under
Node would launch agent-browser with `process.execPath` = node.

Unknown that settles worth: whether this fork will ever be published. If it will, fix the metadata, pin
`@types/bun`, and build with `--target bun`.
