# Monthly Project Onboarding Target API

The onboarding metric counts `ClientProject` records created in each calendar
month, regardless of whether an admin or trainer created them. Date boundaries
use India time. All endpoints require a bearer token.

## Set or update a monthly target

`PUT /api/admin/project-onboarding-targets/:month`

Admin only. Use a `YYYY-MM` month and send a positive whole-number target:

```json
{
  "targetProjects": 100
}
```

The same endpoint creates the target if it does not exist and updates it
otherwise. Trainers cannot create or change targets.

## Read a target and achievement summary

Admin:

`GET /api/admin/project-onboarding-targets/summary?month=2026-11&date=2026-11-18`

Trainer:

`GET /api/trainer/project-onboarding-targets/summary?month=2026-11&date=2026-11-18`

Both query parameters are optional. `month` defaults to the current month in
India time. `date` defaults to today for the current month; for a historical or
future month, omit `date` to return no daily result. If provided, `date` must
belong to `month`.

The response includes the monthly target, number of projects created, remaining
projects, and monthly status. Daily target is `floor(targetProjects / 26)`;
daily achievement compares the selected day's projects against that threshold.
Monthly status is `in_progress` until the month ends, then `target_missed` if
the target was not reached. A reached target is `target_success`.

## Dashboard summaries

`GET /api/admin/dashboard` and `GET /api/trainer/dashboard` each include a
`projectOnboarding` object for the current month. Use the summary endpoints
above to display another month or select a specific day.

The summary object has this shape:

```json
{
  "month": "2026-11",
  "targetProjects": 100,
  "achievedProjects": 10,
  "remainingProjects": 90,
  "daily": {
    "date": "2026-11-18",
    "targetProjects": 3,
    "achievedProjects": 1,
    "status": "target_missed"
  },
  "monthlyStatus": "in_progress",
  "workingDaysPerMonth": 26,
  "targetCreatedAt": "2026-10-25T10:00:00.000Z",
  "targetUpdatedAt": "2026-10-25T10:00:00.000Z"
}
```

When no target exists, target-related counts are `null` and status is
`target_not_set`. Daily status may also be `not_applicable` when the selected
month has no default day.
