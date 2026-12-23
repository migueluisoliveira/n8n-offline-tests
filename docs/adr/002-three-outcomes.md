# 2. Passes, fails, stops, and a case that can't be judged

A test that only ever ran on the new code may pass for the wrong reason. So every case also runs on the old version and says what has to happen there.

"The old code fails this" is only worth something if it fails for the right reason. Code that crashed because of a typo in the case looks the same, if all you ask is "did it go wrong?". So these are kept apart:

- **passes:** the check found nothing.
- **fails:** the code ran, and an `assert` in the check said no.
- **stops:** the code ended with an error. The case has to name the message.
- **can't be judged:** the case is broken, or the check itself crashed, or it gave something back instead of using `assert`. Always wrong, on both versions.

**The price:** a check that reaches into a missing item (`out.v` on nothing) counts as broken, not as failed. It has to compare the list first.
