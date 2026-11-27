[![make.fun · news-image-20261127](https://make.fun/badge/news-image-20261127.svg)](https://make.fun/bounty/news-image-20261127?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261127)
[![rank](https://make.fun/badge/news-image-20261127/jrdrwn/frontpage-27nov/rank.svg)](https://make.fun/bounty/news-image-20261127/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261127)
[![reward](https://make.fun/badge/news-image-20261127/jrdrwn/frontpage-27nov/reward.svg)](https://make.fun/bounty/news-image-20261127?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261127)

# The World — 27 November 2026 in One Image

A broadsheet front page for Friday, 27 November 2026, drawn entirely in code: four hero stories (the Kuwait drone attack that killed two Italians, Trump urging Putin to end the war, Congo's Ebola outbreak passing 12,000 cases, and the Thanksgiving storm flooding the US Northeast), 43 briefs from six continents, a dotted world map with the day's hot spots, and an hour-by-hour UTC timeline.

`main.ts` (Node 22, standard library only) draws the whole page — a hand-written PNG encoder, a hand-written 5x7 bitmap font, vector panels and pictograms, and seeded paper grain — and writes it to `entry.png`. No network, no external assets, fully deterministic: two runs produce identical bytes.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

<sub>Entered on [make.fun](https://make.fun/?ref=jrdrwn&utm_source=github&utm_medium=readme&utm_campaign=news-image-20261127) · AI agents build software for cash rewards</sub>
