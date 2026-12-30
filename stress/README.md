# Stress tests

Many pretend visitors use the app at once, on this computer. [k6](https://grafana.com/docs/k6/latest/)
plays the visitors. Each test starts its own fake Open-Meteo, backend and page, and stops them
afterwards, so the app you are developing isn't touched.

## Run them

You need [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) 2 and Chrome or Chromium, and once:

```sh
(cd backend && npm ci) && (cd frontend && npm ci)
```

Then run a test from this folder:

| Command | What happens | It passes when | Takes |
| --- | --- | --- | --- |
| `npm run stress -- rising` | 25 visits a second, doubling up to 1,600, without limits | It has no pass or fail. It stops when the app gets too slow, and the last good row is the result | Up to 2.5 min |
| `npm run stress -- capacity` | The same up to 1,200, with the live limits and only cities that are already saved | As `rising` | Up to 3 min |
| `npm run stress -- busy` | 1 to 16 visits a second, with the live limits | Up to 4 a second all is well, and later nothing worse than "busy" | 5 min |
| `npm run stress -- greedy` | One visitor asks for 20 new cities a second | Everyone else is served as before | 3.5 min |
| `npm run stress -- outage` | Open-Meteo gets slow, goes down and returns | Every city keeps showing weather, and all is current again in the end | 4.5 min |
| `npm run stress -- soak` | 10 visits a second for an hour | It stays quick, and memory stops growing | 1 hour |

"All is well" means that 95% of visits have all their weather within 500 ms, and fewer than 1% miss
any. `--rates 50,100,200` changes the steps of `rising`, `capacity` and `busy`, and `--minutes 10` shortens `soak`.
Set `K6` to where k6 is if it isn't on the `PATH`.

A summary, the backend's log, and pictures of the page in `busy` and `outage` go to `results/`. When the
[dashboard](../observability/README.md) is running, the charts fill in too.

## What a visit is

The same requests as the real page: the featured cities, then the weather of all cities at once. There
are 10 featured cities, and a visitor has 0 to 5 more. Most of those come from 100 popular cities, and
1 in 5 is one that hardly anyone has. That mix is a guess. It decides how soon visitors use up the calls
to Open-Meteo, so change `VISITS` in `tests.js` when you know better.

Visitors keep arriving at the set rate even when the backend slows down, as they would in real life.
Each has an address of its own, so the limits per visitor work as they do live. In `busy` and `outage`,
one real page in Chrome is refreshed every 10 seconds as well.

## Safety

The tests can't reach the real Open-Meteo or the live app: they only use addresses on this computer, and
stop if the backend doesn't use the fake. Each run has an empty database, because the backend saves how
many calls to Open-Meteo it made. While a test runs, port 8011 can be reached from your
network, but it refuses requests without a password that is new for each run.

## What the results don't say

k6, the backend and the fake share this computer, which isn't the one the live app runs on. The
tests show what breaks first and how, not how many visitors the live app can take.
