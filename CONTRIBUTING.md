# Contributing

Issues and pull requests are welcome in English or Spanish.

```sh
npm test            # nothing to install
npm run build       # the website, in site/
npm run docs        # draws the picture of the README again. It needs nginx
```

## Where things are

| | |
|---|---|
| [`src/request.js`](src/request.js) | Asks, and writes down when each piece arrives |
| [`src/body.js`](src/body.js) | Takes off the compression and finds the events |
| [`src/judge.js`](src/judge.js) | Looks only at the times and says what happened |
| [`src/index.js`](src/index.js) | Asks again in other ways and decides who keeps the answer |
| [`src/path.js`](src/path.js) | The proxies and the frameworks, how each one is recognized and what it needs |

## Add somebody who keeps the words

Add it to `src/path.js` and, in Spanish, to `web/people.es.js`. It needs a header or an address that gives it away, what to write to fix it, and a link to its own documentation. If you had this problem yourself, tell us in the pull request what you saw: that is worth more than any manual.

## The one rule

Say only what was measured. If two things could explain what happened, say both, and how to tell them apart.
