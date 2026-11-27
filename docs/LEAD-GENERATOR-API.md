# Lead Generator Admin API

## Create a Lead Generator account

`POST /api/admin/create-lead-generator`

Requires an authenticated admin token. Send the request as `multipart/form-data`
if uploading a profile photo, or as JSON if not.

Required fields: `name`, `email`, and `password`.
Optional fields: `phone`, `designation`, `department`, and `profilePhoto`
(URL, or the `profilePhoto` file field for an upload).

Example request:

```json
{
  "name": "Aarav Sharma",
  "email": "aarav@example.com",
  "password": "your-password",
  "phone": "9876543210",
  "designation": "Lead Generator",
  "department": "Sales"
}
```

Success response (`201`):

```json
{
  "success": true,
  "message": "lead_generator account created successfully",
  "data": {
    "id": "<user-id>",
    "name": "Aarav Sharma",
    "email": "aarav@example.com",
    "role": "lead_generator",
    "phone": "9876543210",
    "designation": "Lead Generator",
    "department": "Sales",
    "profilePhoto": "",
    "isActive": true
  }
}
```

Missing required fields return `400`; an already-registered email returns
`400`. The created account password is stored hashed and is not included in
the response.

## Lead Generator login

`POST /api/lead-generator/login` (`application/json`):

```json
{
  "email": "aarav@example.com",
  "password": "your-password"
}
```

Success response (`200`) includes a JWT `token` and the Lead Generator profile
under `user`. Use `Authorization: Bearer <token>` for the authenticated APIs
below.

```json
{
  "success": true,
  "message": "LEAD_GENERATOR login successful",
  "token": "<jwt>",
  "user": {
    "id": "<user-id>",
    "name": "Aarav Sharma",
    "email": "aarav@example.com",
    "role": "lead_generator",
    "phone": "9876543210",
    "designation": "Lead Generator",
    "department": "Sales",
    "profilePhoto": "",
    "isActive": true
  }
}
```

## Admin sets the fixed daily earning amount

`GET /api/admin/lead-generators` returns active Lead Generator accounts with
their current Admin-set rate, if one exists.

Response (`200`):

```json
{
  "success": true,
  "total": 1,
  "leadGenerators": [
    {
      "_id": "<user-id>",
      "name": "Aarav Sharma",
      "email": "aarav@example.com",
      "role": "lead_generator",
      "rateSetBy": {
        "_id": "<admin-id>",
        "name": "Admin",
        "email": "admin@example.com"
      },
      "dailyAmount": 1000,
      "perLeadRate": 1000
    }
  ]
}
```

Admin can view Trainer-approved leads by day using
`GET /api/admin/lead-generators/approved-leads?date=2026-11-27`, or by month
using `?month=2026-11`. Use either `date` or `month`, not both. Optional
`meetingStatus` filter values are `pending`, `in_discussion`, `rejected`, and
`successful`.

The response contains the approved leads for the selected date/month and
their Meeting Coordinator status and screenshot:

```json
{
  "success": true,
  "total": 1,
  "date": "2026-11-27",
  "month": null,
  "leads": [
    {
      "_id": "<lead-task-id>",
      "leadGeneratorId": {
        "_id": "<user-id>",
        "name": "Aarav Sharma",
        "email": "aarav@example.com"
      },
      "taskDate": "2026-11-27",
      "title": "Potential customer",
      "status": "approved",
      "meetingStatus": "pending",
      "meetingStatusScreenshotUrl": null,
      "meetingStatusUpdatedBy": null,
      "meetingStatusUpdatedAt": null
    }
  ]
}
```

`PUT /api/admin/lead-generators/:leadGeneratorId/rate`:

```json
{
  "perLeadRate": 1000
}
```

Only Admin can set or change the rate. It must be a positive amount with up to
two decimal places. Although the request field remains `perLeadRate` for API
compatibility, it is treated as a fixed daily amount: one or more leads
submitted on the same date use the rate from that date's first submission.
Later rate changes affect a new date, not additional leads submitted on the
same date.

Response (`200`):

```json
{
  "success": true,
  "message": "Lead Generator per-lead rate updated successfully",
  "data": {
    "leadGenerator": {
      "_id": "<user-id>",
      "name": "Aarav Sharma",
      "email": "aarav@example.com"
    },
    "admin": {
      "_id": "<admin-id>",
      "name": "Admin",
      "email": "admin@example.com"
    },
    "dailyAmount": 1000,
    "perLeadRate": 1000,
    "updatedAt": "2026-11-26T10:00:00.000Z"
  }
}
```

## Lead Generator submits a lead

`POST /api/lead-generator/leads` (`multipart/form-data`):

| Field | Required | Description |
| --- | --- | --- |
| `taskDate` | Yes | Lead date in `YYYY-MM-DD`; future dates are not allowed |
| `title` | Yes | Lead title |
| `description` | Yes | Lead details |
| `screenshot` | Yes | Screenshot file |

Response (`201`) includes the created lead task with `status: "pending"`,
`rateAtSubmission`, and the Cloudinary `screenshotUrl`. Admin must set the
fixed daily amount before submissions are accepted. The task then appears in the
Trainer review queue.

```json
{
  "success": true,
  "message": "Lead submitted for trainer approval",
  "data": {
    "_id": "<lead-task-id>",
    "leadGeneratorId": "<user-id>",
    "taskDate": "2026-11-26",
    "title": "Potential customer",
    "description": "Contact and qualification details",
    "screenshotUrl": "<cloudinary-url>",
    "rateAtSubmission": 1000,
    "incentiveAmount": 0,
    "status": "pending"
  }
}
```

`GET /api/lead-generator/leads?month=2026-11&status=pending` returns the
Lead Generator's submissions. Both query parameters are optional.

## Lead Generator dashboard

`GET /api/lead-generator/dashboard?month=2026-11` returns the employee profile,
Admin-set daily amount, monthly lead status counts, recent submissions,
salary and productivity. `month` is optional and defaults to the current
India-time month.

The dashboard's `salary.adminUpdatedSalary` contains the exact amount most
recently saved by Admin. The incentive and estimated total are shown separately.

For salary-only refreshes, use `GET /api/lead-generator/salary` with the Lead
Generator token:

```json
{
  "success": true,
  "salary": {
    "hasSalary": true,
    "amount": 30000,
    "formattedAmount": "₹30,000",
    "updatedAt": "2026-11-20T08:30:00.000Z"
  }
}
```

If Admin has not set salary yet, `hasSalary` is `false`, and `amount`,
`formattedAmount`, and `updatedAt` are `null`.

Example response shape:

```json
{
  "success": true,
  "month": "2026-11",
  "rateSetBy": {
    "_id": "<admin-id>",
    "name": "Admin",
    "email": "admin@example.com"
  },
  "perLeadRate": 1000,
  "earnings": {
    "dailyAmount": 1000,
    "perLeadAmount": 1000,
    "approvedDays": 1,
    "approvedLeads": 2,
    "pendingLeads": 3,
    "rejectedLeads": 1,
    "approvedDayEarnings": 1000,
    "approvedLeadEarnings": 1000
  },
  "salary": {
    "monthlyBaseSalary": 30000,
    "monthlyIncentive": 1000,
    "estimatedMonthlyTotal": 31000,
    "updatedAt": "2026-11-20T08:30:00.000Z"
  },
  "productivity": {
    "dailyTarget": 1,
    "cumulativeScore": 4,
    "productiveDays": 10,
    "missedDays": 6,
    "monthScore": 2,
    "monthProductiveDays": 5,
    "monthMissedDays": 3
  },
  "monthly": {
    "totalLeads": 6,
    "approvedLeads": 2,
    "pendingLeads": 3,
    "rejectedLeads": 1,
    "approvedDays": 1
  },
  "recentLeads": []
}
```

Productivity is calculated from the account creation date. Each calendar day
with at least one approved lead adds `1`; each completed day without one
subtracts `1`. Pending/rejected leads do not count, and the current day is not
deducted until it is complete. Multiple approved leads on one day count as one
productive day.

Daily lead earnings are calculated once for each date with at least one
approved lead, using that date's fixed rate. Approving additional leads on the
same date does not increase that day's earning. Dates with no approved leads
(including dates with no uploaded leads) earn `0`; pending and rejected leads
do not qualify. `earnings.dailyAmount` is the configured daily amount,
`earnings.approvedDays` is the number of qualifying dates, and
`earnings.approvedDayEarnings` is the monthly daily-rate total.
`earnings.perLeadAmount` and `earnings.approvedLeadEarnings` remain in the
response for compatibility; the latter now contains the daily-rate total.
If an Admin-set monthly base salary also exists, it is shown separately and
included in `estimatedMonthlyTotal`. The Admin can set/update the base salary using
`PUT /api/admin/adjust-salary/:userId` with `{"salary": 30000}`.

## Trainer reviews submitted leads

`GET /api/trainer/lead-generators/leads?month=2026-11&status=pending&leadGeneratorId=<id>`
returns Lead Generator submissions for Trainer review. Use
`?status=approved&date=2026-11-27` for a selected day's approved leads and
their Meeting Coordinator status/screenshot. `date` (`YYYY-MM-DD`) and
`month` (`YYYY-MM`) are optional but cannot be used together. Any Trainer can
see and review the submissions.

Example response:

```json
{
  "success": true,
  "total": 1,
  "tasks": [
    {
      "_id": "<lead-task-id>",
      "leadGeneratorId": {
        "_id": "<user-id>",
        "name": "Aarav Sharma",
        "email": "aarav@example.com"
      },
      "taskDate": "2026-11-26",
      "title": "Potential customer",
      "description": "Contact and qualification details",
      "screenshotUrl": "<cloudinary-url>",
      "rateAtSubmission": 1000,
      "incentiveAmount": 0,
      "status": "pending",
      "meetingStatus": null,
      "meetingStatusScreenshotUrl": null,
      "meetingStatusUpdatedAt": null,
      "meetingStatusUpdatedBy": null
    }
  ]
}
```

`PATCH /api/trainer/lead-generators/leads/:taskId/review`:

```json
{
  "status": "approved",
  "comment": "Lead details verified"
}
```

`status` must be `approved` or `rejected`; `comment` is optional. The first
approved lead for a date carries that date's fixed daily amount in
`incentiveAmount`; additional approved leads on that date have
`incentiveAmount: 0`. Rejected leads have no incentive. A lead can be reviewed
only once.

Successful response (`200`) returns the updated lead in `data`, including its
final `status`, `incentiveAmount`, `reviewedBy`, `reviewedAt`, and
`reviewComment`.

An approval sets `incentiveAmount` to the fixed daily amount if no other lead
for that date has been approved; otherwise it sets it to `0`. Rejection sets
it to `0`. The Lead Generator dashboard calculates earnings once per approved
date, independently of how many leads were approved that day.

When a lead is approved, `meetingStatus` is set to `pending` and the lead
appears in the Meeting Coordinator workflow. The Trainer can see that pending
state and subsequent status/screenshot changes in the approved-leads response.

After approval, the lead automatically appears in every active Meeting
Coordinator's approved-leads list. The Coordinator can update its separate
meeting status to `in_discussion`, `rejected`, or `successful`, with an
optional latest screenshot. The Trainer's lead list includes the latest
meeting status and screenshot fields. See
[MEETING-COORDINATOR-API.md](./MEETING-COORDINATOR-API.md) for the Coordinator
endpoints and request/response examples.

## Trainer deletes a lead submission

`DELETE /api/trainer/lead-generators/leads/:taskId` (Trainer token). No request
body is required. A Trainer can permanently delete a lead in `pending`,
`approved`, or `rejected` status.

Response (`200`):

```json
{
  "success": true,
  "message": "Lead Generator submission deleted successfully",
  "data": {
    "_id": "<lead-task-id>",
    "leadGeneratorId": {
      "_id": "<user-id>",
      "name": "Aarav Sharma",
      "email": "aarav@example.com",
      "role": "lead_generator"
    },
    "taskDate": "2026-11-26",
    "title": "Potential customer",
    "status": "approved",
    "rateAtSubmission": 1000,
    "incentiveAmount": 1000
  }
}
```

Deleting an approved submission removes it from the Lead Generator's approved
count, earnings, and productivity calculation.

Example approval response:

```json
{
  "success": true,
  "message": "Lead approved successfully",
  "data": {
    "_id": "<lead-task-id>",
    "leadGeneratorId": {
      "_id": "<user-id>",
      "name": "Aarav Sharma",
      "email": "aarav@example.com",
      "role": "lead_generator"
    },
    "taskDate": "2026-11-26",
    "title": "Potential customer",
    "status": "approved",
    "rateAtSubmission": 1000,
    "incentiveAmount": 1000,
    "reviewedBy": {
      "_id": "<trainer-id>",
      "name": "Trainer",
      "email": "trainer@example.com",
      "role": "trainer"
    },
    "reviewedAt": "2026-11-26T14:00:00.000Z",
    "reviewComment": "Lead details verified"
  }
}
```
