# Content-to-game-state boundary

The local prototype currently uses the local rule-based parser. No LLM is called and there is no server endpoint or API key. Curriculum files are read locally by the existing upload handler. `quest-generator.js` calls `BQParser.parseMaterial(input)` and stores its validated `gameConfig` in a v3 quest.

For a future server-side LLM integration:

1. Receive subject, topic and source text (maximum 20,000 characters; file import remains .txt/.md, maximum 100 KB).
2. Use `buildParserRequest` from the shared parser module; it supplies the system instruction, JSON-encoded untrusted source data, and strict JSON output schema. Keep provider credentials on the server.
3. Pass the LLM's raw JSON to `parseLLMResponse(raw, originalSource)`. This rejects raw quizzes, unknown templates/fields, invalid IDs, ambiguous pieces, missing nodes, incorrect age range and evidence not literally present in the source.
4. Return only the validated `{gameConfig}`. The teacher previews the selected component and all source-to-target solutions before a separate assignment publication action.
5. The frontend calls `BQComponents.mount(container, gameConfig, {saved,onSave,onRead})`. No generated code, HTML or asset URLs are executed. `BridgeBuilder`, `CircuitBreaker` and `SignalDecoder` are fixed reusable renderers.

The runtime verifies structure, provenance and graph references, not semantic truth. A teacher must still verify the concept mappings. This is a ready-to-connect contract, not a deployed AI backend. Source material is never automatically sent to a provider in this version. Runtime schema and system-prompt sources are in dist/game-config.js and dist/content-parser.js; the adjacent files are generated documentation copies.
