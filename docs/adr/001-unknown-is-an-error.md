# 1. Unknown is an error, never empty

A small stand-in for n8n is easily too friendly. If `$('Write question')` gives back nothing when there is no such node, the code takes its fallback, the test is green, and n8n stops on the first real run.

So there are three different answers when code reads another node:

- **It's not in the workflow:** the code gets n8n's own error, "Referenced node doesn't exist".
- **It's there, but didn't run:** written in the case as `null`. The code gets "hasn't been executed", and `isExecuted` is false.
- **It's there, and the case doesn't mention it:** the case is broken. The tool can't know what the node gave, so it doesn't guess.

The same goes for the time, for requests, and for what n8n has and this tool doesn't (`$execution`, `$env`, timers). A broken case can't be hidden by a `try` in the code: it's remembered outside.

**The price:** cases are longer. Every node the code reads has to be written down.
