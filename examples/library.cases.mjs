import assert from 'node:assert/strict'

const request = { reader: 7, title: 'Knots for Beginners', price: 18 }
const answered = (text, price = request.price) => ({ node: 'Read answer', nodes: { 'Write question': [{ ...request, price }] }, input: [{ text }] })
const lent = { node: 'Late books', now: '2026-12-01T09:00', input: [{ title: 'Knots for Beginners', due: '2026-12-01' }, { title: 'Tides', due: '2026-11-28' }] }

export default {
  old: 'library-old.json',
  new: 'library-new.json',
  timezone: 'Europe/Lisbon',
  cases: [
    { name: 'a yes is a yes', ...answered('{"fits": true}'), check: ([out]) => assert.equal(out.buy, true), old: 'passes' },
    { name: 'a no comes with its reason', ...answered('{"fits": false, "reason": "too special"}'), check: ([out]) => assert.equal(out.text, 'Sorry, no: too special'), old: 'passes' },
    { name: 'an unreadable answer is never a yes', ...answered('Sure! I think it fits'), check: ([out]) => assert.equal(out.buy, false), old: 'fails' },
    { name: 'a book over the limit is not bought', ...answered('{"fits": true}', 55), check: ([out]) => assert.equal(out.text, 'Sorry, no: it costs too much'), old: 'fails' },
    { name: 'a book due today is not late', ...lent, check: (out) => assert.deepEqual(out.map((b) => b.title), ['Tides']), old: 'fails' },
    { name: 'three days late are three days', ...lent, check: (out) => assert.equal(out.at(-1).days, 3), old: 'fails' },
  ],
}
