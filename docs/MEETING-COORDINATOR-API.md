# Meeting coordinator APIs

Protected endpoints require `Authorization: Bearer <JWT>`. Admin creates the
account using `POST /api/admin/create-meeting-coordinator`; the created account
has the `meeting_coordinator` role.

## Login

`POST /api/meeting-coordinator/login` (`application/json`):

```json
{
  "email": "coordinator@example.com",
  "password": "your-password"
}
```

Success response (`200`):

```json
{
  "success": true,
  "message": "MEETING_COORDINATOR login successful",
  "token": "<jwt>",
  "user": {
    "id": "<coordinator-id>",
    "name": "Meeting Coordinator",
    "email": "coordinator@example.com",
    "role": "meeting_coordinator",
    "designation": "Meeting Coordinator",
    "department": "Operations",
    "isActive": true
  }
}
```

## Dashboard, monthly productivity, and salary

`GET /api/meeting-coordinator/dashboard?month=2026-11`. The `month` query
parameter is optional and defaults to the current India month. Productivity is
`approvedTasks / totalTasks * 100` for tasks whose selected `taskDate` is in
that month. The dashboard reads the current salary record, so salary changes
made by an admin appear on the next dashboard request.

Response (`200`):

```json
{
  "success": true,
  "month": "2026-11",
  "profile": {
    "_id": "<coordinator-id>",
    "name": "Meeting Coordinator",
    "email": "coordinator@example.com",
    "role": "meeting_coordinator"
  },
  "salary": {
    "hasSalary": true,
    "amount": 50000,
    "formattedAmount": "₹ 50,000",
    "inHand": 46000,
    "formattedInHand": "₹ 46,000",
    "epf": 2500,
    "tax": 1500,
    "totalDeductions": 4000,
    "formattedDeductions": "₹ 4,000",
    "updatedAt": "2026-11-26T08:30:00.000Z"
  },
  "productivity": {
    "totalTasks": 4,
    "approvedTasks": 2,
    "pendingTasks": 1,
    "rejectedTasks": 1,
    "successRate": 50
  },
  "recentTasks": []
}
```

An unset salary returns `hasSalary: false` and null salary values.

## Upload daily work

`POST /api/meeting-coordinator/tasks` (`multipart/form-data`).

| Field | Required | Notes |
| --- | --- | --- |
| `taskType` | yes | `email` (target 100/day), `one_to_one` (target 50/day) or `meeting_followup` |
| `screenshots` | yes | One or more image files (repeat the field, max 30) |
| `count` | no | Whole number of emails / messages / follow-ups the screenshots cover |
| `description` | no | Free-text note for the reviewer |
| `title` | no | Defaults from `taskType` (for example "Emails sent") |

The work date is **always today in India time**; any `taskDate` sent is ignored.
Older records without a `taskType` are returned as `meeting_followup` with a
`screenshotUrls` array holding their single screenshot.

Success response (`201`) returns the task with `taskType`, `count`,
`screenshotUrl` (first image), `screenshotUrls` (all images) and
`status: "pending"`.

## Attendance and salary

- `GET /api/meeting-coordinator/attendance/today` – today's punch record.
- `GET /api/meeting-coordinator/attendance?view=monthly&month=December&year=2026`
  – same response as the marketing attendance endpoint.
- `GET /api/meeting-coordinator/salary` – monthly salary set by the admin.
- Punch in/out uses the shared `POST /api/attendance/punch-in` and
  `/punch-out` endpoints (multipart field `image`).

## Activity report (admin and trainer)

`GET /api/admin/meeting-coordinator/activity?month=2026-12` and
`GET /api/trainer/meeting-coordinator/activity?month=2026-12` (`coordinatorId`
optional). Returns every coordinator with month totals per task type, status
counts and a `days` array (one entry per date with its tasks and screenshots).
The admin response also includes each coordinator's `salary`; the admin sets it
with `PUT /api/admin/adjust-salary/:userId`.

The trainer task list (`GET /api/trainer/meeting-coordinator/tasks`) also
accepts `taskType` and `date` (`YYYY-MM-DD`) filters.

## Task history

`GET /api/meeting-coordinator/tasks?month=2026-11&status=approved`. Both query
filters are optional; `status` accepts `pending`, `approved`, or `rejected`.
Returns `{ "success": true, "total": 1, "tasks": [...] }`.

## Tasks grouped by date and status

`GET /api/meeting-coordinator/tasks/summary?month=2026-11`. The `month`
parameter is optional and defaults to the current India month. This endpoint
returns monthly totals and every task grouped under its selected `taskDate`,
including title, screenshot, and review status.

Response (`200`):

```json
{
  "success": true,
  "month": "2026-11",
  "summary": {
    "totalTasks": 4,
    "pendingTasks": 1,
    "approvedTasks": 2,
    "rejectedTasks": 1,
    "successRate": 50
  },
  "dates": [
    {
      "date": "2026-11-26",
      "totalTasks": 2,
      "pendingTasks": 1,
      "approvedTasks": 1,
      "rejectedTasks": 0,
      "tasks": [
        {
          "_id": "<task-id>",
          "taskDate": "2026-11-26",
          "title": "Client project kickoff",
          "description": "Held kickoff meeting and confirmed milestones.",
          "screenshotUrl": "https://res.cloudinary.com/example/image/upload/meeting.png",
          "status": "pending",
          "reviewedBy": null,
          "reviewedAt": null,
          "reviewComment": ""
        }
      ]
    }
  ]
}
```

## Lead Generator submissions

`GET /api/meeting-coordinator/lead-generator-submissions?month=2026-11&status=pending`

Returns Lead Generator submissions for all statuses by default, including
trainer-pending submissions. Optional filters: `month` (`YYYY-MM`) and `status`
(`pending`, `approved`, or `rejected`). Each result includes the Lead
Generator's name, submission date, title, description, screenshot URL, and
trainer review status. Meeting status is only populated after trainer approval.

The Meeting Coordinator can view submissions before approval, but can update
meeting status or meeting screenshots only after a Trainer approves the lead.

## Trainer-approved Lead Generator leads

When a Trainer approves a Lead Generator submission, it automatically appears
in the approved-leads list for every active Meeting Coordinator. No separate
assignment is needed.

`GET /api/meeting-coordinator/approved-leads?month=2026-11&meetingStatus=in_discussion`

Both query parameters are optional. `meetingStatus` accepts
`pending`, `in_discussion`, `rejected`, or `successful`. A newly approved
lead has `meetingStatus: "pending"` until a Meeting Coordinator updates it.

Response (`200`):

```json
{
  "success": true,
  "total": 1,
  "leads": [
    {
      "_id": "<lead-task-id>",
      "leadGeneratorId": {
        "_id": "<lead-generator-id>",
        "name": "Aarav Sharma",
        "email": "aarav@example.com",
        "phone": "9876543210"
      },
      "taskDate": "2026-11-27",
      "title": "Potential customer",
      "description": "Contact and qualification details",
      "screenshotUrl": "<lead-submission-screenshot>",
      "status": "approved",
      "meetingStatus": "in_discussion",
      "meetingStatusScreenshotUrl": "<meeting-update-screenshot>",
      "meetingStatusUpdatedBy": {
        "_id": "<coordinator-id>",
        "name": "Meeting Coordinator",
        "email": "coordinator@example.com",
        "role": "meeting_coordinator"
      },
      "meetingStatusUpdatedAt": "2026-11-27T10:00:00.000Z"
    }
  ]
}
```

### Update the meeting status and optional screenshot

`PATCH /api/meeting-coordinator/approved-leads/:leadId/meeting-status`
(`multipart/form-data`):

| Field | Required | Values |
| --- | --- | --- |
| `meetingStatus` | Yes | `in_discussion`, `rejected`, or `successful` |
| `screenshot` | No | Screenshot/file evidence for the selected status |

Use `in_discussion` for the meeting being scheduled or discussions in progress.
The screenshot is optional. When a new screenshot is uploaded, it replaces the
previous meeting-status screenshot; if omitted, the previous screenshot is
kept.

Success response (`200`):

```json
{
  "success": true,
  "message": "Lead meeting status updated successfully",
  "data": {
    "_id": "<lead-task-id>",
    "taskDate": "2026-11-27",
    "title": "Potential customer",
    "status": "approved",
    "meetingStatus": "in_discussion",
    "meetingStatusScreenshotUrl": "<meeting-update-screenshot>",
    "meetingStatusUpdatedBy": {
      "_id": "<coordinator-id>",
      "name": "Meeting Coordinator",
      "email": "coordinator@example.com",
      "role": "meeting_coordinator"
    },
    "meetingStatusUpdatedAt": "2026-11-27T10:00:00.000Z"
  }
}
```

Only Trainer-approved Lead Generator submissions can be updated. All active
Meeting Coordinators can view and update these leads.

### Replace a meeting-status screenshot

`PUT /api/meeting-coordinator/approved-leads/:leadId/meeting-screenshot`
(`multipart/form-data`):

| Field | Required | Description |
| --- | --- | --- |
| `screenshot` | Yes | Replacement screenshot file |

This replaces the screenshot without changing the current `meetingStatus`.
A meeting status must already be set.

Success response (`200`):

```json
{
  "success": true,
  "message": "Meeting status screenshot replaced successfully",
  "data": {
    "_id": "<lead-task-id>",
    "status": "approved",
    "meetingStatus": "in_discussion",
    "meetingStatusScreenshotUrl": "<replacement-screenshot-url>",
    "meetingStatusUpdatedBy": {
      "_id": "<coordinator-id>",
      "name": "Meeting Coordinator",
      "email": "coordinator@example.com",
      "role": "meeting_coordinator"
    },
    "meetingStatusUpdatedAt": "2026-11-27T10:30:00.000Z"
  }
}
```

### Remove a meeting-status screenshot

`DELETE /api/meeting-coordinator/approved-leads/:leadId/meeting-screenshot`

No request body is required. This clears the screenshot from the lead record
without changing its meeting status.

Success response (`200`):

```json
{
  "success": true,
  "message": "Meeting status screenshot removed successfully",
  "data": {
    "_id": "<lead-task-id>",
    "status": "approved",
    "meetingStatus": "in_discussion",
    "meetingStatusScreenshotUrl": null,
    "meetingStatusUpdatedAt": "2026-11-27T10:35:00.000Z"
  }
}
```

## Trainer review queue

`GET /api/trainer/meeting-coordinator/tasks?month=2026-11&status=pending`
returns tasks from all meeting coordinators. Optional filters: `month`,
`status`, and `coordinatorId`.

## Trainer approves or rejects

`PATCH /api/trainer/meeting-coordinator/tasks/:taskId/review`
(`application/json`):

```json
{
  "status": "approved",
  "comment": "Meeting evidence reviewed"
}
```

`status` must be `approved` or `rejected`; `comment` is optional.
Success response (`200`) includes the updated task, `reviewedBy`, `reviewedAt`,
and `reviewComment`. A task can be reviewed only once while its status is
pending; repeated reviews return `409`.

## Trainer deletes a task

`DELETE /api/trainer/meeting-coordinator/tasks/:taskId` (trainer token). There
is no request body. Trainers can delete a meeting task in any review status:
`pending`, `approved`, or `rejected`. Deletion is permanent; deleting an
approved task removes it from the coordinator's monthly productivity totals.

Response (`200`):

```json
{
  "success": true,
  "message": "Meeting coordinator task deleted successfully",
  "data": {
    "_id": "<task-id>",
    "coordinatorId": "<coordinator-id>",
    "taskDate": "2026-11-26",
    "title": "Client project kickoff",
    "status": "approved",
    "reviewedBy": "<trainer-id>"
  }
}
```
