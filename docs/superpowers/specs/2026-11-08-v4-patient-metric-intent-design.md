# CarePoint V4 Patient Home — Preserve Explicit Metric Selection During Save

## Intent

A patient may record a measurement, close the dialog, and select another chart metric while the write API is pending. The late save completion currently forces the chart back to the recorded metric. Respect the most recent **explicit user metric choice** without changing the recorded observation or confirmation toast.

## Approaches

1. **Selected: private explicit-choice revision counter.** Increment only when the patient changes the chart dropdown; capture revision after the dialog returns and before awaiting `recordPatientObservation`. On successful write, update selection/reload the recorded metric only if revision is unchanged. Always show success confirmation. A→B→A remains detectable even when the metric code matches again.
2. Compare selected metric code before/after write. Rejected: misses explicit A→B→A intent.
3. Reuse chart history request generation. Rejected: dashboard refreshes and automatic chart reloads are not explicit user selections and would incorrectly cancel desired post-save behavior.

## Behavior, tests, and risk

- Preserve write payload, glucose context, unit, time, errors, disposal behavior and success snackbar. Only skip forcing `selectedMetric=metricCode` and `_loadMeasurements(metricCode)` when the user made a newer dropdown choice after write started. The current chosen metric/history must remain owned by the recent user action.
- Existing immediate dropdown state change and chart history logic remain; add one counter increment within onChanged. Do not change selection on dialog open/close or `Future.wait` dashboard loads.
- Late valid write may leave the current A chart unchanged even if the recorded metric is also A after A→B→A; a subsequent user refresh will show the newest observation. This is preferable to overwriting the deliberate newer selection; more aggressive refresh policy is a later UX decision.
- Source-only Node18 smoke must fail before production change and pass after; rerun existing Patient Home guards. Flutter analyzer, widget, authenticated write, visual UAT NOT_RUN, and this change does not resolve shared history error state.
