# Pileup

Why support queues explode at 85%. A browser simulator of a support team: tickets arrive at random, a few agents answer them, and you watch the line in front of their desks as utilization climbs.

**Try it:** https://deepunyk.github.io/pileup/ · **Write-up:** https://www.deepaknayak.online/blog/pileup-support-queues

![Pileup running at 90% load](docs/desktop-running-hot.png)

## What it does

- Discrete-event simulation in plain TypeScript (`src/engine`): Poisson arrivals (steady or a working-day curve), exponential / long-tail lognormal / fixed handle times, non-preemptive priority for urgent tickets, first-response SLA.
- Checks itself against the closed-form M/M/c result (Erlang C), shown next to the simulated numbers in the UI.
- Canvas "floor" with desks and the queue, a queue-length chart, and the hockey-stick curve of wait against utilization.

## Numbers

`npm run bench` runs long simulations and prints the tables used in the write-up (5 agents, 20-minute handle time, 15-minute SLA):

| Utilization | Mean wait | p90 wait | SLA breach |
| --- | --- | --- | --- |
| 70% | 5 min | 18 min | 12% |
| 80% | 11 min | 35 min | 26% |
| 90% | 31 min | 82 min | 53% |
| 95% | 72 min | 179 min | 73% |

It also covers pooling (one team of 6 vs three pairs: 14 vs 52 min mean wait at the same load), adding one agent at 95% load (72 → 8 min), handle-time variability and daily peaks. Full output in `scripts/bench-results.json`.

## Develop

```sh
npm install
npm run dev     # http://localhost:5173/pileup/
npm test        # engine tests, incl. agreement with Erlang C
npm run bench   # benchmark tables
```

React 19 + Vite, no chart library, no server. Deployed to GitHub Pages on push to `main`.
