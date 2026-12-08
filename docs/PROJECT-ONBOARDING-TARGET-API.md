# Monthly Project Onboarding Target API

The onboarding metric counts `ClientProject` records created in each calendar
month, regardless of whether an admin or trainer created them. Date boundaries
use India time. All endpoints require a bearer token.

## Set or update a monthly target

`PUT /api/admin/project-onboarding-targets/:month`

Admin only. Use a `YYYY-MM` month and send whole numbers per category:

```json
{
  "categoryTargets": { "website": 60, "seo": 10 }
}
```

Category keys: `active_client`, `erp_software`, `google_ads`, `meta_ads`,
`custom_software`, `website`, `gmb`, `seo`. At least one must be above 0. The
total `targetProjects` is calculated by the server. Trainers cannot change
targets.

`POST /api/client-project/add` requires `category` (one of the keys above) and
accepts an optional `description`.

## Read a target and achievement summary

Admin:

`GET /api/admin/project-onboarding-targets/summary?month=2026-11&date=2026-11-18`

Trainer:

`GET /api/trainer/project-onboarding-targets/summary?month=2026-11&date=2026-11-18`

Both query parameters are optional. `month` defaults to the current month in
India time. `date` defaults to today for the current month; for a historical or
future month, omit `date` to return no daily result. If provided, `date` must
belong to `month`.

## Daily target, delay and status

The monthly target is spread over every calendar day of the month: due by day
`d` is `ceil(target * d / daysInMonth)`, and a day's target is the difference
from the previous day. 60 in a 30-day month is 2 per day.

Each item of `categories` has `target`, `achieved`, `remaining`, `delayed`
(due by the selected date minus uploaded by that date) and
`daily { target, achieved, status }`.

Daily status: `target_success` (green), `partial` (orange), `target_missed`
(red), `no_target_today`, `target_not_set`, `not_applicable`.

`daily.projects` lists the uploads of the selected date.
`uncategorizedProjects` counts this month's projects without a category; they
do not count toward any category target.

`GET /api/admin/dashboard` and `GET /api/trainer/dashboard` include the same
object as `projectOnboarding` for the current month.
