# 3. Measured against the real n8n

The stand-in for n8n is the part everything else rests on, so "I think n8n does it like this" isn't enough.

`real/snippets.ts` holds small pieces of code. `npm run real` gives them to a real n8n 2.40.7 in a Docker container without network and saves what it did in `real/answers.json`. The tests run the same pieces here and compare. Where n8n has something this tool doesn't offer (27 names, such as `$execution`), it has to refuse, not say `undefined`. CI asks the real one again.

These are easy to get wrong:

- `fetch`, `URL`, `structuredClone` and `crypto` don't exist in a Code node with the default settings.
- `$('Nope')?.first?.()` doesn't help: a name that doesn't exist is an error as soon as it's read.
- An extra key next to `json` is an error when the node runs once for all items. When it runs for each item, the key is dropped without a word.

**The price:** the answers belong to one version and its default settings. For another version, change the number in `real/ask.ts`, run it, and see what differs.
