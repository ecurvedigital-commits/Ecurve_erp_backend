# Lead Generator Panel API Integration

Base URL: `http://<host>:<port>/api`

Authenticated endpoints require:

```http
Authorization: Bearer <token>
```

## Admin panel

### Create a Lead Generator account

`POST /admin/create-lead-generator`

Send JSON, or `multipart/form-data` when uploading `profilePhoto`.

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

Success (`201`):

```json
{
  "success": true,
  "message": "lead_generator account created successfully",
  "data": {
    "id": "<lead-generator-id>",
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

### List active Lead Generators and their configured daily amount

`GET /admin/lead-generators`

No request body.

Success (`200`):

```json
{
  "success": true,
  "total": 1,
  "leadGenerators": [
    {
      "_id": "<lead-generator-id>",
      "name": "Aarav Sharma",
      "email": "aarav@example.com",
      "role": "lead_generator",
      "rateSetBy": {
        "_id": "<admin-id>",
        "name": "Admin",
        "email": "admin@example.com"
      },
      "dailyAmount": 500,
      "perLeadRate": 500
    }
  ]
}
```

### Set or update the fixed daily amount

`PUT /admin/lead-generators/:leadGeneratorId/rate`

```json
{
  "perLeadRate": 500
}
```

`perLeadRate` is retained as the request field name for compatibility; its
value is the fixed amount earned for a qualifying day, not an amount multiplied
by the number of leads.

Success (`200`):

```json
{
  "success": true,
  "message": "Lead Generator per-lead rate updated successfully",
  "data": {
    "leadGenerator": {
      "_id": "<lead-generator-id>",
      "name": "Aarav Sharma",
      "email": "aarav@example.com"
    },
    "admin": {
      "_id": "<admin-id>",
      "name": "Admin",
      "email": "admin@example.com"
    },
    "dailyAmount": 500,
    "perLeadRate": 500,
    "updatedAt": "2026-11-27T10:00:00.000Z"
  }
}
```

### View approved leads by date (Admin)

`GET /admin/lead-generators/approved-leads?date=2026-11-27`

Use either `date` (`YYYY-MM-DD`) to view one day or `month` (`YYYY-MM`) for
the month. Optional `meetingStatus` values are `pending`, `in_discussion`,
`rejected`, and `successful`. No request body.

Success (`200`):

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
        "_id": "<lead-generator-id>",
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

Every Trainer-approved lead appears in the Meeting Coordinator workflow with
`meetingStatus: "pending"` until a coordinator updates it. The Admin can use
this endpoint to review the selected day's approved leads and their latest
meeting status/evidence.

## Trainer panel

Trainer routes require a Trainer token.

### Get submissions to review

`GET /trainer/lead-generators/leads?month=2026-11&status=pending`

Optional query parameters: `month` (`YYYY-MM`), `status` (`pending`,
`approved`, or `rejected`), `date` (`YYYY-MM-DD`), and `leadGeneratorId`.
Use either `date` or `month`, not both. To view approved leads for a selected
day use `GET /trainer/lead-generators/leads?status=approved&date=2026-11-27`.

Success (`200`):

```json
{
  "success": true,
  "total": 1,
  "tasks": [
    {
      "_id": "<lead-task-id>",
      "leadGeneratorId": {
        "_id": "<lead-generator-id>",
        "name": "Aarav Sharma",
        "email": "aarav@example.com"
      },
      "taskDate": "2026-11-27",
      "title": "Potential customer",
      "description": "Contact and qualification details",
      "screenshotUrl": "<cloudinary-url>",
      "rateAtSubmission": 500,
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

### Approve or reject a submission

`PATCH /trainer/lead-generators/leads/:taskId/review`

Approve:

```json
{
  "status": "approved",
  "comment": "Lead details verified"
}
```

Reject:

```json
{
  "status": "rejected",
  "comment": "Please provide valid lead details"
}
```

Success (`200`):

```json
{
  "success": true,
  "message": "Lead approved successfully",
  "data": {
    "_id": "<lead-task-id>",
    "leadGeneratorId": {
      "_id": "<lead-generator-id>",
      "name": "Aarav Sharma",
      "email": "aarav@example.com",
      "role": "lead_generator"
    },
    "taskDate": "2026-11-27",
    "title": "Potential customer",
    "status": "approved",
    "rateAtSubmission": 500,
    "incentiveAmount": 500,
    "reviewedBy": {
      "_id": "<trainer-id>",
      "name": "Trainer",
      "email": "trainer@example.com",
      "role": "trainer"
    },
    "reviewedAt": "2026-11-27T10:00:00.000Z",
    "reviewComment": "Lead details verified",
    "meetingStatus": "pending",
    "meetingStatusScreenshotUrl": null,
    "meetingStatusUpdatedAt": null,
    "meetingStatusUpdatedBy": null
  }
}
```

Only the first approved lead for a date has the daily amount in
`incentiveAmount`; additional approved leads that date have `0`. A submission
can only be reviewed once.

The same Trainer lead list response also includes `meetingStatus`,
`meetingStatusScreenshotUrl`, `meetingStatusUpdatedAt`, and
`meetingStatusUpdatedBy`. These fields let the Trainer see the Meeting
Coordinator's latest follow-up status for each lead. Status is `null` until a
lead is approved; it is `pending` after approval until a Meeting Coordinator
updates it.

For the Trainer app's approved-lead day view, use:

`GET /trainer/lead-generators/leads?status=approved`

There is no request body. The Trainer token is required. Example response
fields to display:

```json
{
  "success": true,
  "total": 1,
  "tasks": [
    {
      "_id": "<lead-task-id>",
      "status": "approved",
      "taskDate": "2026-11-27",
      "meetingStatus": "pending",
      "meetingStatusScreenshotUrl": null,
      "meetingStatusUpdatedAt": null,
      "meetingStatusUpdatedBy": null
    }
  ]
}
```

After approval, the lead automatically appears for all active Meeting
Coordinators at `GET /api/meeting-coordinator/approved-leads`. They can set
`in_discussion`, `rejected`, or `successful` using
`PATCH /api/meeting-coordinator/approved-leads/:leadId/meeting-status`. Both
the meeting-status screenshot and current status are visible to the Trainer.
To fix a wrong screenshot without changing status, replace it using
`PUT /api/meeting-coordinator/approved-leads/:leadId/meeting-screenshot`
(`multipart/form-data`, required `screenshot` field), or remove it using
`DELETE /api/meeting-coordinator/approved-leads/:leadId/meeting-screenshot`.
See [MEETING-COORDINATOR-API.md](./MEETING-COORDINATOR-API.md) for request and
response examples.

### Delete a submission

`DELETE /trainer/lead-generators/leads/:taskId`

No request body. Success (`200`) returns:

```json
{
  "success": true,
  "message": "Lead Generator submission deleted successfully",
  "data": {
    "_id": "<lead-task-id>",
    "leadGeneratorId": {
      "_id": "<lead-generator-id>",
      "name": "Aarav Sharma",
      "email": "aarav@example.com",
      "role": "lead_generator"
    },
    "taskDate": "2026-11-27",
    "title": "Potential customer",
    "status": "approved",
    "rateAtSubmission": 500,
    "incentiveAmount": 500
  }
}
```

## Lead Generator panel

### Login

`POST /lead-generator/login`

```json
{
  "email": "aarav@example.com",
  "password": "your-password"
}
```

Success (`200`) returns `token` and `user`. Send the token as a Bearer token
for the remaining Lead Generator endpoints.

### Submit a lead

`POST /lead-generator/leads` (`multipart/form-data`)

| Field | Required | Description |
| --- | --- | --- |
| `taskDate` | Yes | Date in `YYYY-MM-DD`; cannot be a future date |
| `title` | Yes | Lead title |
| `description` | Yes | Lead details |
| `screenshot` | Yes | Screenshot file |

Success (`201`):

```json
{
  "success": true,
  "message": "Lead submitted for trainer approval",
  "data": {
    "_id": "<lead-task-id>",
    "leadGeneratorId": "<lead-generator-id>",
    "taskDate": "2026-11-27",
    "title": "Potential customer",
    "description": "Contact and qualification details",
    "screenshotUrl": "<cloudinary-url>",
    "rateAtSubmission": 500,
    "incentiveAmount": 0,
    "status": "pending"
  }
}
```

### Get own leads

`GET /lead-generator/leads?month=2026-11&status=approved`

Both query parameters are optional.

Success (`200`):

```json
{
  "success": true,
  "total": 1,
  "tasks": [
    {
      "_id": "<lead-task-id>",
      "leadGeneratorId": "<lead-generator-id>",
      "taskDate": "2026-11-27",
      "title": "Potential customer",
      "description": "Contact and qualification details",
      "screenshotUrl": "<cloudinary-url>",
      "rateAtSubmission": 500,
      "incentiveAmount": 500,
      "status": "approved",
      "reviewComment": "Lead details verified"
    }
  ]
}
```

### Get dashboard and earnings

`GET /lead-generator/dashboard?month=2026-11`

`month` is optional and defaults to the current India-time month.

Success (`200`, relevant fields):

```json
{
  "success": true,
  "month": "2026-11",
  "profile": {
    "_id": "<lead-generator-id>",
    "name": "Aarav Sharma",
    "email": "aarav@example.com",
    "role": "lead_generator"
  },
  "rateSetBy": {
    "_id": "<admin-id>",
    "name": "Admin",
    "email": "admin@example.com"
  },
  "perLeadRate": 500,
  "earnings": {
    "dailyAmount": 500,
    "perLeadAmount": 500,
    "approvedDays": 1,
    "approvedLeads": 2,
    "pendingLeads": 0,
    "rejectedLeads": 0,
    "approvedDayEarnings": 500,
    "approvedLeadEarnings": 500
  },
  "salary": {
    "hasAdminSetSalary": true,
    "adminUpdatedSalary": 30000,
    "monthlyBaseSalary": 30000,
    "monthlyIncentive": 500,
    "estimatedMonthlyTotal": 30500,
    "updatedAt": "2026-11-20T08:30:00.000Z"
  },
  "monthly": {
    "totalLeads": 2,
    "approvedLeads": 2,
    "pendingLeads": 0,
    "rejectedLeads": 0,
    "approvedDays": 1
  },
  "recentLeads": []
}
```

Earnings are approval-based: one or more approved leads on a date earn that
date's fixed daily amount once. More approved leads on the same date do not
increase the daily earning. Dates without an approved lead earn `0`.
`approvedDayEarnings` is the total for the selected month.

For salary-only refreshes, use `GET /lead-generator/salary`. Its response
contains `salary.hasSalary`, `salary.amount`, `salary.formattedAmount`, and
`salary.updatedAt`.

See [LEAD-GENERATOR-API.md](./LEAD-GENERATOR-API.md) for additional workflow
details and validation rules.
