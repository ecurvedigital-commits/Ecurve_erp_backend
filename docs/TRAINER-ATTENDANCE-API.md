# Trainer Attendance API

These endpoints require an authenticated trainer bearer token.

## Select an employee or yourself

`GET /api/attendance/trainer/employees`

Returns all employees and the signed-in trainer, excluding admins. Each entry has `isSelf` to identify the trainer's own attendance.

## View attendance

`GET /api/attendance/records?view=daily&date=29&month=November&year=2026&userId=<userId>`

The trainer can select an employee or their own user ID. Omitting `userId` returns attendance for all employees and the signed-in trainer. Admin and other trainer records are not included. Use `view=monthly` with `month` and `year` to see the selected month.

## Correct punch times

`PATCH /api/attendance/trainer/records/:attendanceId/correction`

The trainer can correct an existing attendance record belonging to themselves or an employee. This also supports backdated records; no current-date restriction is applied. It does not create missing attendance records.

```json
{
  "punchInTime": "2026-11-25T09:10:00+05:30",
  "punchOutTime": "2026-11-25T18:15:00+05:30"
}
```

Send either or both fields as ISO-8601 datetimes. Set `punchOutTime` to `null` to clear an incorrect punch-out. The API recalculates attendance date, day, status, formatted times, and total hours. It rejects punch-out times earlier than punch-in and duplicate attendance rows for the same user and date. The response includes `correctedBy` and `correctedAt`.

HRMS monthly/yearly reports mark a day as `Absent` if it has a punch-in but no punch-out. The stored punch status is left unchanged so an employee can still complete an active punch-out.

Unapproved leave days count as absences. If absences exceed 3 days in a month, the report deducts the daily wage for every actual Sunday in that month (4 or 5, depending on the calendar).

## HRMS dashboard access

Trainers can also use `GET /api/hrms/employees` and the monthly/yearly report endpoints. The employee selector includes employees, marketing employees, and the signed-in trainer, but excludes admins. A trainer may request reports only for employees, marketing employees, or themselves. Trainer responses include attendance and payroll data, with `payrollVisible: true`; admin records remain excluded.
