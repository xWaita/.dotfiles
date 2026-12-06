# Token breakdown: $title

| | |
|---|---|
| Plan | $plan |
| Hosts | $hosts |
| Generated | $generated |
| Transcript data | $data_range |
| Requests / snapshots | $counts |
| Pricing | API list prices, per request ($pricing_source) |

## Allocations (regressed)

What one window of each limit allows: each 1% step is regressed on the usage spent during it. "all models" falls back to the median per-window estimate until the regression has enough data. A model's row is what the limit allows if spent on that model alone, and Token allocation converts it at that model's token mix. Weight vs API compares one API-$$ of a model against one API-$$ of the reference model (1.00): 1.84 means it uses 1.84× as much of the limit, so above 1 the limit charges it more than API price ratios imply, and a range that includes 1 means API prices hold.

$allocations

## Weekly totals

Tokens with API list cost in brackets. Est. allocation is usage up to the week's highest logged % divided by that %, in tokens at the week's mix; it is shown only above $min_pct%.

$weekly_totals_table

## Weekly breakdown

$weekly_breakdown

## Notes

$notes

## Insights

<!-- insights -->
