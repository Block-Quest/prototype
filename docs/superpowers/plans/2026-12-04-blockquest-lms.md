# BlockQuest LMS Implementation Plan

Goal: Build the approved local mock quest-builder and student-assignment workflow.
Architecture: Keep the original player and progress key. Add validated quest/store/generator modules and an LMS shell with a generic safe-text player. Extend existing styling and read-aloud through a public speech event.
Tech: Buildless HTML, CSS, classic JS modules with Node test exports.
Spec: ../specs/2026-12-04-blockquest-lms.md

- [x] Model/generator/store: tests first for generation, validation, idempotent assignment, notification persistence, progress isolation, corruption and storage failures. Implement modules.
- [x] Teacher shell: role switch, file/paste input, persistence, labelled generator, reviewable preview and explicit publish; no publication without review.
- [x] Student shell: library/Oracle, safe generic player, progress and feedback, read-aloud hook. Retain original adventure and rendering.
- [x] Browser QA: end-to-end publish/play/reload, safe HTML-like input, empty/bad file, role changes, existing adventure and responsive checks. Run read-aloud regression.
- [x] Fresh review, address findings and regenerate standalone output. Record limitations.
- [ ] Publish updated private Site after explicit approval of the reviewed update.

Review focus: source-as-code injection; damaged/full local storage; duplicate publication; mixed-quest progress; inaccessible or unsupported read-aloud.

Publication is the remaining blocked step: upload rejected by automatic approval review pending explicit approval of this reviewed update. No live change.
