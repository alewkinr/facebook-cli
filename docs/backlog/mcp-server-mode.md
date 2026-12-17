---
worth: later
added: 2026-12-17
---
# no MCP server mode for agent use

The CLI targets LLM consumers (JSON and Markdown output, a shipped skill), but agents have to shell out and
parse its output. An `mcp` command exposing `search`, `listing`, `saved` and `doctor` as tools would give
typed inputs and structured errors.

Unknown that settles worth: whether the skill-plus-CLI route is actually causing friction. The serial
Chrome profile lock means the server would have to queue tool calls.
