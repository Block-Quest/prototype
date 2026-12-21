# Curriculum generation

Selecting or dropping a valid .txt or .md file sends its extracted text, subject and topic to the same-origin `POST /api/quests/generate` route. Pasted material goes through the same route when the teacher selects Generate quest. The upload limit is 100 KB and the lesson text limit is 20,000 characters.

The server forwards the request to a configured chat-completions endpoint that supports strict JSON Schema output. The request uses the full contents of `game-parser.system.md` and `game-config.schema.json`. The server validates the returned JSON against every keyword in that schema, then checks the puzzle references, age range and verbatim source evidence. Invalid responses appear as generation errors. Files opened directly in the browser, offline connections and temporarily unavailable services use the offline generator.

The teacher can review the source and solution, edit the mission title, briefing, objective, success message, next sector and hint, then play the saved draft in the preview. Edits are checked before saving. Publishing makes the reviewed draft available to Student Mode in the same browser.

## Local and hosted setup

Run `node backend/server.mjs` with Node.js 24 and open the loopback address it prints. Configure `BLOCKQUEST_LLM_URL` with the provider's full HTTPS chat-completions endpoint and `BLOCKQUEST_LLM_MODEL` with its model ID. Supply `BLOCKQUEST_LLM_API_KEY` as a server environment secret if the endpoint requires a bearer token. The frontend receives only the validated quest or a safe error. A local configuration file can be loaded with `node --env-file=.env.local backend/server.mjs`.

Run `node backend/build-worker.mjs` to build the Sites Worker into `dist/server/index.js`. For the private hosted site, configure the same variables as Sites server environment bindings, then use the Sites build and publication workflow. The downloadable HTML uses offline generation when opened directly. Keep live hosting owner-only while using the endpoint.

Run `node --test tests/*.test.cjs` for the upload, schema validation, failure handling and assignment checks. The provider tests use a synthetic response and exercise the real request and validation code.
