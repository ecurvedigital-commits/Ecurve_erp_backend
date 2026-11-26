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

## Trainer sets the per-lead rate

`GET /api/trainer/lead-generators` returns active Lead Generator accounts and
any trainer/rate already configured for them.

`PUT /api/trainer/lead-generators/:leadGeneratorId/rate`:

```json
{
  "perLeadRate": 250
}
```

The rate must be a positive amount with up to two decimal places. A Lead
Generator can be assigned to one trainer; only that trainer can change the rate
and review their submitted leads. Each new submission records the rate that
was active when it was submitted.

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
    "trainer": {
      "_id": "<trainer-id>",
      "name": "Trainer",
      "email": "trainer@example.com"
    },
    "perLeadRate": 250,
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
`rateAtSubmission`, and the Cloudinary `screenshotUrl`. A trainer must set the
per-lead rate before submissions are accepted.

```json
{
  "success": true,
  "message": "Lead submitted for trainer approval",
  "data": {
    "_id": "<lead-task-id>",
    "leadGeneratorId": "<user-id>",
    "trainerId": "<trainer-id>",
    "taskDate": "2026-11-26",
    "title": "Potential customer",
    "description": "Contact and qualification details",
    "screenshotUrl": "<cloudinary-url>",
    "rateAtSubmission": 250,
    "incentiveAmount": 0,
    "status": "pending"
  }
}
```

`GET /api/lead-generator/leads?month=2026-11&status=pending` returns the
Lead Generator's submissions. Both query parameters are optional.

## Lead Generator dashboard

`GET /api/lead-generator/dashboard?month=2026-11` returns the employee profile,
assigned trainer and rate, monthly lead status counts, recent submissions,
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
  "trainer": {
    "_id": "<trainer-id>",
    "name": "Trainer",
    "email": "trainer@example.com"
  },
  "perLeadRate": 250,
  "salary": {
    "monthlyBaseSalary": 30000,
    "monthlyIncentive": 500,
    "estimatedMonthlyTotal": 30500,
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
    "rejectedLeads": 1
  },
  "recentLeads": []
}
```

Productivity is calculated from the account creation date. Each calendar day
with at least one approved lead adds `1`; each completed day without one
subtracts `1`. Pending/rejected leads do not count, and the current day is not
deducted until it is complete. Multiple approved leads on one day count as one
productive day.

The salary response separates the admin-set monthly base salary from the
approved-lead incentive. Incentive is the sum of each approved lead's
`rateAtSubmission`; the estimated monthly total is base salary plus incentive.
The admin can set/update the base salary using
`PUT /api/admin/adjust-salary/:userId` with `{"salary": 30000}`.

## Trainer reviews submitted leads

`GET /api/trainer/lead-generators/leads?month=2026-11&status=pending&leadGeneratorId=<id>`
returns leads assigned to the authenticated trainer. All query parameters are
optional.

`PATCH /api/trainer/lead-generators/leads/:taskId/review`:

```json
{
  "status": "approved",
  "comment": "Lead details verified"
}
```

`status` must be `approved` or `rejected`; `comment` is optional. Approval
records the submission's snapshotted per-lead rate as its incentive and makes
that date count toward productivity. Rejected leads have no incentive. A lead
can be reviewed only once.

Successful response (`200`) returns the updated lead in `data`, including its
final `status`, `incentiveAmount`, `reviewedBy`, `reviewedAt`, and
`reviewComment`.
