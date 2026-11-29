# Today's Absent Employees API

`GET /api/attendance/absent-today`

Requires an admin or trainer bearer token. The same `attendanceOverview` is
included in both `GET /api/admin/dashboard` and `GET /api/trainer/dashboard`.

The API uses the current date in India time and lists active employees who have
not punched in. Employees with approved leave for today are excluded. Sundays
are marked as non-working days and return an empty `absentEmployees` list.

Example response:

```json
{
  "success": true,
  "data": {
    "date": "2026-11-30",
    "day": "Monday",
    "isWorkingDay": true,
    "totalEmployees": 25,
    "presentCount": 20,
    "onApprovedLeaveCount": 2,
    "absentCount": 3,
    "absentEmployees": [
      {
        "_id": "674...",
        "name": "Employee Name",
        "email": "employee@example.com",
        "department": "Sales",
        "employeeId": "EMP-101",
        "status": "Absent"
      }
    ]
  }
}
```
