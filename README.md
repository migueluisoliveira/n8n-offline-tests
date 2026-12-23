# n8n-offline-tests

Tests the Code nodes of an [n8n](https://n8n.io) workflow on your own computer, without n8n, on made-up data. The old and the new version get the same cases, and every case says what the old one must do. Then it takes the rules out of the new code one at a time and names the ones no case notices.

It comes from a personal automation system with 80+ n8n workflows. Before a change went live I tested it offline, with a new script each time. More than 60 of those scripts brought their own small copy of n8n, and most were more forgiving than n8n. With a node renamed and the code still reading the old name, one of them still said 16 of 16 ok. n8n would have stopped there. **All workflows and data here are made up.**

## Example

A town library asks a model whether a book request fits. In the old version, an answer that couldn't be read counted as a yes.

```js
{
  name: 'an unreadable answer is never a yes',
  node: 'Read answer',
  nodes: { 'Write question': [{ reader: 7, title: 'Knots for Beginners', price: 18 }] },
  input: [{ text: 'Sure! I think it fits' }],
  check: ([out]) => assert.equal(out.buy, false),
  old: 'fails',
}
```

```
$ n8n-offline-tests run examples/library.cases.mjs
ok    Read answer: a yes is a yes (old: passes)
ok    Read answer: a no comes with its reason (old: passes)
ok    Read answer: an unreadable answer is never a yes (old: fails)
ok    Read answer: a book over the limit is not bought (old: fails)
ok    Late books: a book due today is not late (old: fails)
ok    Late books: three days late are three days (old: fails)

6 cases, 0 wrong
```

All fine. But what did I forget?

```
$ n8n-offline-tests rules examples/library.cases.mjs
Read answer, line 8: <= becomes <
      request.price <= LIMIT
Read answer, line 10: ? :, always the second
      buy ? `We'll buy "${request.title}".` : `Sorry, no: ${why}`

13 rules taken out, 2 not noticed by any case
```

No case has a book that costs exactly the limit, and none looks at the text of a yes. A reader could get "Sorry, no" for a book that is being bought, and every case would pass.

## How it works

```mermaid
flowchart LR
    C[cases] --> O[old version] --> A{does what<br/>the case says?}
    C --> N[new version] --> B{passes?}
    A -- yes --> R
    B -- yes --> R[take out one rule,<br/>run the cases again]
    R --> U[rules nobody notices]
    S[small pieces of code] --> X[real n8n] --> E{same answers?}
    S --> Y[this tool] --> E
```

- **Unknown is an error, never empty.** A name that doesn't exist stops the code, as in n8n. If the case doesn't say what a node gave, the case is broken ([ADR 001](docs/adr/001-unknown-is-an-error.md)).
- **"The old code fails" has to be for the right reason.** A crash or a typo in the case doesn't count ([ADR 002](docs/adr/002-three-outcomes.md)).
- **The stand-in for n8n is compared with a real n8n**, 2.40.7, on 137 small pieces of code. For 27 of them, things n8n has and this tool doesn't, it refuses to answer ([ADR 003](docs/adr/003-measured-against-real-n8n.md)).
- **Rules are taken out of the syntax**, not the text, and the result is a list to read ([ADR 004](docs/adr/004-rules-taken-out-of-the-syntax.md)).
- **No clock, no network, no waiting** ([ADR 005](docs/adr/005-everything-in-one-go.md)).

## What the real n8n does

Some of what came out when I asked it (version 2.40.7, default settings):

| In a Code node | What happens |
|---|---|
| `$('Nope')?.first?.()` for a node that doesn't exist | An error. The `?.` doesn't help |
| `$('Nope').isExecuted` | The same error. It's only `false` for a node that exists and didn't run |
| `fetch`, `URL`, `structuredClone`, `crypto` | Don't exist |
| `return [{ json: {...}, extra: 1 }]` | An error if the node runs once for all items. If it runs for each item, `extra` is dropped without a word |
| Giving back the wrong shape, with "Continue (using error output)" on | The node reports an error, but its **input** goes out on the success side |

## Use

```
git clone https://github.com/migueluisoliveira/n8n-offline-tests && cd n8n-offline-tests
npm ci
node src/cli.ts run examples/library.cases.mjs
```

- `run <cases.mjs>`: all cases on both versions. Also names that are read anywhere in the new workflow but no longer exist, in nodes without cases too.
- `rules <cases.mjs>`: takes rules out, once every case is right.
- `names <workflow.json>`: every name that is read but doesn't exist, in one workflow.
- Exit code: 0 all fine, 1 something is wrong or unnoticed, 2 used wrongly.

The workflows are the JSON files n8n exports. A cases file gives `new`, `cases`, and if there is one, `old`; `timezone` if the code uses dates ([example](examples/library.cases.mjs)). A case has:

| | |
|---|---|
| `name`, `node` | what it shows, and which Code node runs |
| `input`, `nodes` | what comes in, and what other nodes gave. `null`: that node didn't run |
| `check` or `stops` | a function that uses `node:assert`, or the message the code has to stop with |
| `old` | `'passes'`, `'fails'`, or the message the old version stops with |
| `now`, `http`, `staticData`, `also` | the time, answers to requests, static data, and anything else the code reads, such as `$execution` |

Node ≥ 22.18 runs the TypeScript directly, so there's no build step. Two runtime packages: `acorn` reads the JavaScript, and `luxon` is the date library n8n uses.

## Limits

- **Only JavaScript Code nodes run.** Expressions in other nodes are only searched for names. IF, Switch and HTTP nodes don't run.
- **It's not a sandbox.** Run only workflows you trust.
- Which item belongs to which (`.item`) is only answered if the other node gave one item, or as many as came in.
- A plain `new Date().getHours()` uses the timezone of your computer, as n8n uses the server's. Set `TZ` to the same one.
- The comparison covers one n8n version, and only what I thought of asking.
- To put a change live safely, see [n8n-safe-patch](https://github.com/migueluisoliveira/n8n-safe-patch).

## Tests

```
npm test       # 117 tests, no n8n needed
npm run real   # asks the real n8n again, needs Docker
```

To check the tests themselves, I took rules out of this tool's own source in the same way. At first 60 of 391 went unnoticed. Now it's 18 of 376: the layout of the output, and checks that another one already covers.

## How this was built

I wrote and used the original scripts, and this repo is a clean-room rewrite: no workflows, texts or data were copied. I used Claude Code as a pair programmer.

## License

MIT
