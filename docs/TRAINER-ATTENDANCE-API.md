# Trainer Attendance API

These endpoints require an authenticated trainer bearer token.

## Punch in and punch out with a selfie

`POST /api/trainer/attendance/punch-in`

`POST /api/trainer/attendance/punch-out`

Use `multipart/form-data` and send the selfie in the `image` or `selfie` field.
A trainer can only punch for their own account through these endpoints.

`GET /api/trainer/attendance/today`

Returns the signed-in trainer's attendance for today.

`GET /api/trainer/attendance/employees`

Returns employees, marketing employees, and the signed-in trainer with
`isSelf: true` on the trainer's own entry.

`GET /api/trainer/attendance/records?userId=<trainerUserId>&view=daily&date=29&month=November&year=2026`

Returns the selected trainer's own records, including `punchInTime`,
`punchOutTime`, `time`, `punchOutFormattedTime`, selfie URLs, and `totalHours`.
The `userId` is optional; when omitted, it defaults to the signed-in trainer.
Only the signed-in trainer can be selected on trainer-specific record routes.
`GET /api/trainer/attendance` is an alias for this endpoint.

## Select an employee or yourself

`GET /api/attendance/trainer/employees`

Returns employees, marketing employees, and the signed-in trainer, excluding admins and other trainers. Each entry has `isSelf` to identify the trainer's own attendance.

## View attendance

`GET /api/attendance/records?view=daily&date=29&month=November&year=2026&userId=<userId>`

The trainer can select an employee, marketing employee, or their own user ID. Omitting `userId` returns attendance for all employees, marketing employees, and the signed-in trainer. Admin and other trainer records are not included. Use `view=monthly` with `month` and `year` to see the selected month.

## Correct attendance and punch times

`PATCH /api/attendance/trainer/records/:attendanceId/correction`

The trainer can correct an existing attendance record belonging to themselves, an employee, or a marketing employee. This also supports backdated records; no current-date restriction is applied. Punch times can be corrected even when the original record had no punch-in.

```json
{
  "punchInTime": "2026-11-25T09:10:00+05:30",
  "punchOutTime": "2026-11-25T18:15:00+05:30"
}
```

Send either or both fields as ISO-8601 datetimes. Set either punch field to `null` to clear it. The API recalculates attendance date, day, status, formatted times, and total hours when both punches are available. The response includes `correctedBy` and `correctedAt`.

To mark a date when no attendance row exists, use `PATCH /api/attendance/trainer/records/correction`:

```json
{
  "userId": "<employeeOrMarketingEmployeeId>",
  "date": "2026-11-29",
  "attendanceStatus": "present"
}
```

`attendanceStatus` may be `present` or `absent`. A trainer can set it with or without punch times. Marking a day present without punches counts as a full present day for payroll; marking it absent clears any saved punches. This applies to Saturdays and Sundays as well as weekdays. Explicit Sunday attendance overrides the usual unmarked-Sunday payroll handling. Saturday continues to count as a regular workday.

HRMS monthly/yearly reports and salary calculations honor the explicit attendance status. Without an explicit status, existing behavior remains: a day with punch-in but no punch-out is `Absent`.

Unapproved leave days count as absences. If absences exceed 3 days in a month, the report deducts the daily wage for each Sunday without an explicit trainer attendance status (4 or 5, depending on the calendar). Explicitly marked Sundays are handled by their present/absent status instead.

## HRMS dashboard access

Trainers can also use `GET /api/hrms/employees` and the monthly/yearly report endpoints. The employee selector includes employees, marketing employees, and the signed-in trainer, but excludes admins. A trainer may request reports only for employees, marketing employees, or themselves. Trainer responses include attendance and payroll data, with `payrollVisible: true`; admin and other trainer records remain excluded.
