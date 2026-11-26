# Marketing employee workflow API

All protected routes require `Authorization: Bearer <token>`. IDs in payloads
are MongoDB ObjectIds. Marketing target periods use India-facing `YYYY-MM-DD`
dates: daily starts on the target date, weekly starts on Monday and covers seven
days, and monthly starts on the first day and ends on the last day of that
month.

Productivity is the approved email and WhatsApp activity divided by the combined
assigned email and WhatsApp target. Each channel's approved activity is capped
at that channel's target before calculating the percentage. Pending and
rejected submissions do not count toward productivity.

## Admin APIs

### Create a marketing employee

`POST /api/admin/marketing-employees` (admin token; multipart form data).
Required fields: `name`, `email`, `password`. Optional: `phone`, `designation`,
`department`, and `profilePhoto` file.

Example response (`201`):

```json
{
  "success": true,
  "message": "marketing_employee account created successfully",
  "data": {
    "id": "665000000000000000000001",
    "name": "Asha Sharma",
    "email": "asha@example.com",
    "role": "marketing_employee",
    "phone": "9876543210",
    "designation": "Marketing Executive",
    "department": "Marketing",
    "profilePhoto": "",
    "isActive": true
  }
}
```

### Marketing employee dropdown/list

`GET /api/admin/marketing-employees?isActive=true` (admin token).
`isActive` is optional and accepts `true` or `false`.

Example response (`200`):

```json
{
  "success": true,
  "total": 1,
  "marketingEmployees": [
    {
      "_id": "665000000000000000000001",
      "name": "Asha Sharma",
      "email": "asha@example.com",
      "role": "marketing_employee",
      "designation": "Marketing Executive",
      "department": "Marketing",
      "profilePhoto": "",
      "isActive": true
    }
  ]
}
```

### Marketing employee dropdown with assigned targets

`GET /api/admin/marketing/employees/targets` (admin token). Returns active
Sales & Marketing employees and each employee's daily, weekly, and monthly
target assignments. Optional filters: `marketingEmployeeId`,
`periodType=daily|weekly|monthly`, and `includeInactive=true` to include
soft-deleted target records.

Response (`200`):

```json
{
  "success": true,
  "total": 1,
  "filters": {
    "marketingEmployeeId": null,
    "periodType": null,
    "includeInactive": false
  },
  "employees": [
    {
      "_id": "665000000000000000000001",
      "name": "Asha Sharma",
      "email": "asha@example.com",
      "role": "marketing_employee",
      "department": "Sales and Marketing",
      "isActive": true,
      "assignedTargets": {
        "total": 3,
        "daily": [
          {
            "_id": "665000000000000000000011",
            "periodType": "daily",
            "periodStart": "2026-11-26",
            "periodEnd": "2026-11-26",
            "emailTarget": 50,
            "whatsappTarget": 20,
            "assignmentScope": "all_trainers",
            "productivityPercent": 0
          }
        ],
        "weekly": [],
        "monthly": []
      }
    }
  ]
}
```

### Activate/deactivate a marketing employee

`PATCH /api/admin/marketing-employees/:userId/status` (admin token, JSON).
Use this endpoint to restore an account after the employee has requested a
soft-delete.

```json
{ "isActive": true }
```

Response (`200`):

```json
{
  "success": true,
  "message": "Marketing employee activated successfully",
  "data": {
    "_id": "665000000000000000000001",
    "name": "Asha Sharma",
    "email": "asha@example.com",
    "role": "marketing_employee",
    "isActive": true
  }
}
```

### Admin deletes a marketing employee

`DELETE /api/admin/marketing-employees/:userId` (admin token). This soft-deletes
the account (`isActive: false`), blocks future login, and retains attendance,
targets, and submission/review history. Use
`GET /api/admin/marketing-employees?isActive=false` to find deactivated
accounts; restore access with the status endpoint above.

Response (`200`):

```json
{
  "success": true,
  "message": "Marketing employee deactivated; attendance, targets, and submission history were retained",
  "data": {
    "_id": "665000000000000000000001",
    "name": "Asha Sharma",
    "email": "asha@example.com",
    "role": "marketing_employee",
    "isActive": false
  }
}
```

### Admin marketing overview

`GET /api/admin/marketing/dashboard` (admin token). Optional query parameters:

- `department=Sales%20and%20Marketing`
- `marketingEmployeeId=<id>`
- `periodType=daily|weekly|monthly`
- `periodType` filters both assigned target counts and submissions by the
  period type of their linked target
- `fromDate=YYYY-MM-DD&toDate=YYYY-MM-DD` (targets overlapping the range and
  submissions whose work date is in the range)
- `isActive=true|false` (filter employee accounts; omitted includes both)

The response gives each employee's assigned target counts by period and task
submission counts by review status.

Example response (`200`):

```json
{
  "success": true,
  "filters": {
    "marketingEmployeeId": null,
    "department": "Sales and Marketing",
    "periodType": null,
    "fromDate": "2026-11-01",
    "toDate": "2026-11-30",
    "isActive": null
  },
  "total": 1,
  "employees": [
    {
      "_id": "665000000000000000000001",
      "name": "Asha Sharma",
      "email": "asha@example.com",
      "role": "marketing_employee",
      "department": "Sales and Marketing",
      "isActive": true,
      "assignedTargets": {
        "total": 3,
        "active": 3,
        "daily": 1,
        "weekly": 1,
        "monthly": 1
      },
      "uploadedTasks": {
        "total": 4,
        "pending": 1,
        "approved": 2,
        "rejected": 1
      }
    }
  ]
}
```

### Admin target history

`GET /api/admin/marketing/targets` (admin token). Optional filters:
`marketingEmployeeId`, `periodType`, `fromDate`, `toDate`, and
`includeInactive=true`. Pagination: `page` (default `1`) and `limit` (default
`25`, maximum `100`). Date filters select targets whose periods overlap the
requested range.

Response (`200`): `{ "success": true, "page": 1, "limit": 25, "total": 3,
"totalPages": 1, "targets": [...] }`. Each target includes the employee,
trainer, assigned email/WhatsApp target, and approved productivity metrics.

### Admin assigns a marketing target

`POST /api/admin/marketing/targets` (admin token, JSON). An admin-created
target is shared with every trainer, who can see it and review submissions.

```json
{
  "marketingEmployeeId": "665000000000000000000001",
  "periodType": "weekly",
  "periodStart": "2026-11-23",
  "emailTarget": 100,
  "whatsappTarget": 60
}
```

Response (`201`) returns the new target with
`"assignmentScope": "all_trainers"`, `trainerId: null`, and the admin in
`assignedBy`. Trainers continue to assign targets using
`POST /api/trainer/marketing/targets`; those targets have
`"assignmentScope": "trainer"` and remain trainer-specific.

Example response (`201`):

```json
{
  "success": true,
  "message": "Marketing target assigned successfully",
  "data": {
    "_id": "665000000000000000000010",
    "marketingEmployeeId": {
      "_id": "665000000000000000000001",
      "name": "Asha Sharma",
      "email": "asha@example.com"
    },
    "trainerId": null,
    "assignedBy": {
      "_id": "665000000000000000000003",
      "name": "Admin",
      "email": "admin@example.com",
      "role": "admin"
    },
    "assignmentScope": "all_trainers",
    "periodType": "weekly",
    "periodStart": "2026-11-23",
    "periodEnd": "2026-11-29",
    "emailTarget": 100,
    "whatsappTarget": 60,
    "approvedEmails": 0,
    "approvedWhatsappMessages": 0,
    "productivityPercent": 0
  }
}
```

### Admin uploaded task history and review status

`GET /api/admin/marketing/submissions` (admin token). Optional filters:
`marketingEmployeeId`, `periodType=daily|weekly|monthly`,
`status=pending|approved|rejected`, `date=YYYY-MM-DD`, or
`fromDate=YYYY-MM-DD&toDate=YYYY-MM-DD`. Use either `date` or a date range.
Pagination: `page` (default `1`) and `limit` (default `25`, maximum `100`).
This endpoint includes previous dates and returns each uploaded task with
employee, target, trainer, review status, and review comment.

Example response (`200`):

```json
{
  "success": true,
  "page": 1,
  "limit": 25,
  "total": 1,
  "totalPages": 1,
  "submissions": [
    {
      "_id": "665000000000000000000020",
      "workDate": "2026-11-24",
      "channel": "email",
      "activityCount": 30,
      "reviewStatus": "pending",
      "description": "Sent campaign follow-up emails",
      "marketingEmployeeId": {
        "_id": "665000000000000000000001",
        "name": "Asha Sharma",
        "email": "asha@example.com"
      },
      "reviewedBy": null,
      "reviewComment": ""
    }
  ]
}
```

## Trainer APIs

### Marketing overview/counts

`GET /api/trainer/marketing/dashboard` (trainer or admin token). Trainers see
their own targets plus admin-created targets shared with all trainers.

Example response (`200`):

```json
{
  "success": true,
  "stats": {
    "totalMarketingEmployees": 4,
    "assignedMarketingEmployees": 2,
    "pendingSubmissions": 3
  },
  "targets": []
}
```

The existing `GET /api/trainer/dashboard` also includes
`stats.totalMarketingEmployees`, `stats.assignedMarketingEmployees`, and
`stats.pendingMarketingSubmissions`.

### Employee dropdown

`GET /api/trainer/marketing/employees` (trainer or admin token).

Example response (`200`):

```json
{
  "success": true,
  "total": 1,
  "marketingEmployees": [
    {
      "_id": "665000000000000000000001",
      "name": "Asha Sharma",
      "email": "asha@example.com",
      "designation": "Marketing Executive",
      "department": "Marketing",
      "profilePhoto": ""
    }
  ]
}
```

### Employee dropdown with assigned targets

`GET /api/trainer/marketing/employees/targets` (trainer token). Returns the
employee dropdown plus each employee's daily, weekly, and monthly target
details. The trainer sees targets assigned by them and admin targets shared
with all trainers. Optional query filters are `marketingEmployeeId`,
`periodType=daily|weekly|monthly`, and `includeInactive=true`.

### Assign a target

`POST /api/trainer/marketing/targets` (trainer or admin token, JSON).
The selected marketing employee is linked to this trainer through the target.
Admin-created targets use `POST /api/admin/marketing/targets` and are shared
with all trainers. The endpoint returns `assignmentScope: "trainer"` for a
trainer-created target.

```json
{
  "marketingEmployeeId": "665000000000000000000001",
  "periodType": "weekly",
  "periodStart": "2026-11-23",
  "emailTarget": 100,
  "whatsappTarget": 60
}
```

Example response (`201`):

```json
{
  "success": true,
  "message": "Marketing target assigned successfully",
  "data": {
    "_id": "665000000000000000000010",
    "marketingEmployeeId": {
      "_id": "665000000000000000000001",
      "name": "Asha Sharma",
      "email": "asha@example.com"
    },
    "trainerId": {
      "_id": "665000000000000000000002",
      "name": "Trainer",
      "email": "trainer@example.com"
    },
    "periodType": "weekly",
    "periodStart": "2026-11-23",
    "periodEnd": "2026-11-29",
    "emailTarget": 100,
    "whatsappTarget": 60,
    "approvedEmails": 0,
    "approvedWhatsappMessages": 0,
    "productivityPercent": 0
  }
}
```

Admin can also assign a target through `POST /api/admin/marketing/targets`
(admin token, same JSON payload). Admin-created targets are shared with all
trainers; trainer-created targets are visible to the assigning trainer.

### List targets

`GET /api/trainer/marketing/targets?marketingEmployeeId=<id>` (trainer or admin
token; filter is optional).

Example response (`200`):

```json
{
  "success": true,
  "total": 1,
  "targets": [
    {
      "_id": "665000000000000000000010",
      "marketingEmployeeId": {
        "_id": "665000000000000000000001",
        "name": "Asha Sharma",
        "email": "asha@example.com"
      },
      "trainerId": "665000000000000000000002",
      "periodType": "weekly",
      "periodStart": "2026-11-23",
      "periodEnd": "2026-11-29",
      "emailTarget": 100,
      "whatsappTarget": 60,
      "approvedEmails": 30,
      "approvedWhatsappMessages": 15,
      "productivityPercent": 32
    }
  ]
}
```

### Update a target

`PATCH /api/trainer/marketing/targets/:targetId` (trainer or admin token, JSON).
Send any fields to change; the target must belong to the trainer, unless the
caller is an admin.

```json
{
  "emailTarget": 120,
  "whatsappTarget": 80
}
```

`periodType` and `periodStart` can also be updated; `periodEnd` is recalculated
from them.

Response (`200`):

```json
{
  "success": true,
  "message": "Marketing target updated successfully",
  "data": {
    "_id": "665000000000000000000010",
    "periodType": "weekly",
    "periodStart": "2026-11-23",
    "periodEnd": "2026-11-29",
    "emailTarget": 120,
    "whatsappTarget": 80,
    "approvedEmails": 30,
    "approvedWhatsappMessages": 15,
    "productivityPercent": 23
  }
}
```

### Delete a target

`DELETE /api/trainer/marketing/targets/:targetId` (trainer or admin token).
This is a soft-delete: the target is hidden from active target lists and cannot
receive new submissions, but existing submissions and reviews are preserved.

Response (`200`):

```json
{
  "success": true,
  "message": "Marketing target deactivated; submission history was preserved",
  "data": {
    "_id": "665000000000000000000010",
    "isActive": false
  }
}
```

### Review submissions

`GET /api/trainer/marketing/submissions?status=pending` returns submissions for
the signed-in trainer's targets. Optional filters: `status` (`pending`,
`approved`, `rejected`), `date` (`YYYY-MM-DD`), and `targetId`.

Example response (`200`):

```json
{
  "success": true,
  "total": 1,
  "submissions": [
    {
      "_id": "665000000000000000000020",
      "targetId": {
        "_id": "665000000000000000000010",
        "periodType": "weekly",
        "emailTarget": 100,
        "whatsappTarget": 60
      },
      "marketingEmployeeId": {
        "_id": "665000000000000000000001",
        "name": "Asha Sharma",
        "email": "asha@example.com"
      },
      "workDate": "2026-11-24",
      "emailsSent": 30,
      "whatsappMessagesSent": 15,
      "description": "Campaign follow-ups",
      "attachmentUrl": "",
      "reviewStatus": "pending",
      "reviewComment": ""
    }
  ]
}
```

`PATCH /api/trainer/marketing/submissions/:submissionId/review` (JSON):

```json
{
  "status": "approved",
  "comment": "Proof checked"
}
```

Example response (`200`):

```json
{
  "success": true,
  "message": "Marketing work approved successfully",
  "data": {
    "_id": "665000000000000000000020",
    "workDate": "2026-11-24",
    "emailsSent": 30,
    "whatsappMessagesSent": 15,
    "reviewStatus": "approved",
    "reviewComment": "Proof checked",
    "reviewedBy": {
      "_id": "665000000000000000000002",
      "name": "Trainer"
    }
  }
}
```

### Trainer deletes an uploaded marketing task

`DELETE /api/trainer/marketing/submissions/:submissionId` (trainer token).
There is no request body. A trainer can delete only submissions assigned to
that trainer. This permanently deletes the selected submission; if it was
approved, its activity is no longer included in productivity totals.

Example response (`200`):

```json
{
  "success": true,
  "message": "Marketing task deleted successfully",
  "data": {
    "_id": "665000000000000000000020",
    "targetId": "665000000000000000000010",
    "marketingEmployeeId": "665000000000000000000001",
    "workDate": "2026-11-24",
    "channel": "email",
    "activityCount": 30,
    "reviewStatus": "pending"
  }
}
```

## Marketing employee APIs

### Login

`POST /api/marketing/login` (JSON):

```json
{ "email": "asha@example.com", "password": "your-password" }
```

Successful response (`200`) includes `success`, `message`, `token`, and `user`
with `id`, `name`, `email`, `role`, and profile fields.

Example response:

```json
{
  "success": true,
  "message": "MARKETING_EMPLOYEE login successful",
  "token": "<jwt>",
  "user": {
    "id": "665000000000000000000001",
    "name": "Asha Sharma",
    "email": "asha@example.com",
    "role": "marketing_employee",
    "designation": "Marketing Executive",
    "department": "Marketing",
    "isActive": true
  }
}
```

### Dashboard

`GET /api/marketing/dashboard?date=2026-11-24` (marketing employee token;
`date` is optional and defaults to today's India date). Response includes
`profile`, all assigned `targets` with productivity metrics,
`activeTargets` that cover the requested date, `dailyTargets` for the daily
work-entry dropdown (includes daily, weekly, and monthly target assignments),
and `recentSubmissions`. Each target has `isActiveForDate`; only submit work
against a target that covers the submitted `workDate`.

Example response (`200`):

```json
{
  "success": true,
  "date": "2026-11-24",
  "profile": {
    "_id": "665000000000000000000001",
    "name": "Asha Sharma",
    "email": "asha@example.com",
    "role": "marketing_employee"
  },
  "targets": [
    {
      "_id": "665000000000000000000010",
      "periodType": "weekly",
      "periodStart": "2026-11-23",
      "periodEnd": "2026-11-29",
      "emailTarget": 100,
      "whatsappTarget": 60,
      "approvedEmails": 30,
      "approvedWhatsappMessages": 15,
      "productivityPercent": 32,
      "isActiveForDate": true
    }
  ],
  "activeTargets": [
    {
      "_id": "665000000000000000000010",
      "periodType": "weekly",
      "periodStart": "2026-11-23",
      "periodEnd": "2026-11-29",
      "emailTarget": 100,
      "whatsappTarget": 60,
      "approvedEmails": 30,
      "approvedWhatsappMessages": 15,
      "productivityPercent": 32,
      "isActiveForDate": true
    }
  ],
  "dailyTargets": [
    {
      "_id": "665000000000000000000010",
      "periodType": "weekly",
      "periodStart": "2026-11-23",
      "periodEnd": "2026-11-29",
      "emailTarget": 100,
      "whatsappTarget": 60,
      "approvedEmails": 30,
      "approvedWhatsappMessages": 15,
      "productivityPercent": 32,
      "isActiveForDate": true
    }
  ],
  "recentSubmissions": []
}
```

### Get marketing profile

`GET /api/marketing/profile` (marketing employee token).

### Update marketing profile

`PATCH /api/marketing/profile` (marketing employee token). Send JSON or
`multipart/form-data` when uploading a new `profilePhoto`. Editable fields:
`name`, `phone`, `designation`, `department`, and `profilePhoto`. Email, role,
and active status cannot be changed through this endpoint.

```json
{
  "name": "Asha Sharma",
  "phone": "9876543210",
  "designation": "Marketing Executive",
  "department": "Marketing"
}
```

The response is `{ "success": true, "message": "...", "data": { "id": "...",
"name": "...", "email": "...", "role": "marketing_employee", ... } }`.

### Delete marketing profile

`DELETE /api/marketing/profile` (marketing employee token). This deactivates the
account and blocks future logins while preserving its targets and submission
history. An admin can reactivate it using
`PATCH /api/admin/marketing-employees/:userId/status` with
`{ "isActive": true }`.

### View own attendance

`GET /api/marketing/attendance/today` returns today's attendance, an approved
leave record, or `data: null` if no record exists.

`GET /api/marketing/attendance?view=monthly&month=November&year=2026` returns
the signed-in marketing employee's own attendance history. `view` can be
`monthly` (default) or `daily`; for daily view, pass a day number:
`?view=daily&month=November&year=2026&date=26`. Only this account's attendance
and approved leave are included; callers cannot request another employee's
records.

Example response (`200`):

```json
{
  "success": true,
  "userId": "665000000000000000000001",
  "view": "monthly",
  "month": "November",
  "year": 2026,
  "count": 1,
  "summary": {
    "punchInDays": 1,
    "punchOutDays": 1,
    "approvedLeaveDays": 0
  },
  "data": [
    {
      "_id": "665000000000000000000030",
      "recordType": "attendance",
      "date": 26,
      "month": "November",
      "year": 2026,
      "punchInTime": "2026-11-26T03:30:00.000Z",
      "punchOutTime": "2026-11-26T12:30:00.000Z",
      "totalHours": "9.00 hrs",
      "status": "punched-out"
    }
  ]
}
```

### View current salary

`GET /api/marketing/salary` (marketing employee token). This reads the latest
salary saved by the admin and returns the same salary breakdown used by the
employee panel.

When an admin updates salary using
`PUT /api/admin/adjust-salary/:userId` with `{ "salary": 50000 }`, the marketing
employee can call this endpoint to fetch the updated amount.

Response (`200`):

```json
{
  "success": true,
  "hasSalary": true,
  "message": "Salary fetched successfully",
  "data": {
    "amount": 50000,
    "formattedAmount": "₹ 50,000",
    "inHand": 46000,
    "formattedInHand": "₹ 46,000",
    "epf": 2500,
    "tax": 1500,
    "totalDeductions": 4000,
    "formattedDeductions": "₹ 4,000",
    "updatedAt": "2026-11-26T08:30:00.000Z"
  }
}
```

### Submit daily work

`POST /api/marketing/submissions` (multipart form data; marketing employee
token). Required fields: `targetId`, `workDate`, `channel` (`email` or
`whatsapp`), `activityCount` (positive integer), and `description`. Optional
file: `attachment`. Submit once per channel, target, and date; both an email and
a WhatsApp submission can be made for the same target/date. The date must fall
within that target period.

Example request fields:

```text
targetId=665000000000000000000010
workDate=2026-11-24
channel=email
activityCount=30
description=Sent campaign follow-up emails
attachment=<optional evidence file>
```

Example response (`201`):

```json
{
  "success": true,
  "message": "Daily marketing work submitted for trainer review",
  "data": {
    "_id": "665000000000000000000020",
    "targetId": "665000000000000000000010",
    "marketingEmployeeId": "665000000000000000000001",
    "trainerId": "665000000000000000000002",
    "workDate": "2026-11-24",
    "channel": "email",
    "activityCount": 30,
    "emailsSent": 30,
    "whatsappMessagesSent": 0,
    "description": "Sent campaign follow-up emails",
    "attachmentUrl": "",
    "reviewStatus": "pending",
    "reviewedAt": null,
    "reviewedBy": null,
    "reviewComment": ""
  }
}
```

### Submission history

`GET /api/marketing/submissions?date=2026-11-24` returns the signed-in
employee's submissions. `date`, `targetId`, and `status` are optional filters.
Its response uses the same `{ "success": true, "total": 1, "submissions": [...] }`
shape shown in the trainer submissions example.

Validation errors return `{ "success": false, "message": "..." }`; common status
codes are `400` for invalid input, `401`/`403` for authentication or role
problems, `404` for missing records, and `409` for duplicate targets or daily
submissions.

### Existing database index migration

The earlier submission schema allowed only one submission per target/date.
Before deploying this per-channel submission update to a database that already
has the old index, replace it once in `mongosh`:

```javascript
db.marketingsubmissions.dropIndex("targetId_1_workDate_1");
db.marketingsubmissions.createIndex(
  { targetId: 1, workDate: 1, channel: 1 },
  { unique: true }
);
```
