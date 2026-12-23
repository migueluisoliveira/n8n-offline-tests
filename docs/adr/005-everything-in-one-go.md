# 5. No clock, no network, no waiting

A test that depends on the day it runs, or on a server, fails when nobody changed anything.

- **The time** comes from `now` in the case, for `Date` and for luxon alike.
- **Requests** through `this.helpers.httpRequest` are answered by the case.
- **Timers** aren't offered. With nothing to wait for, a node runs from start to end in one go. Code that still waits is a broken case, and code that never ends is stopped after a second.

This uses Node's `vm`. It keeps names apart, but **it isn't a security boundary**: run only workflows you trust.

**The price:** code with a pause in it can't be tested as it is.
