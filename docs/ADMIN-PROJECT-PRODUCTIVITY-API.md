# Admin Project Productivity API

These endpoints require an authenticated admin bearer token.

## Overall project counts on the admin dashboard

`GET /api/admin/dashboard` includes `stats.totalClientProjects` and `stats.completedClientProjects`. A project counts as completed when its completion percentage is 100%.

## List employees

`GET /api/admin/project-upload-productivity/employees`

Returns all employee accounts (admins are excluded). Use an employee `_id` to request their productivity.

## View selected employee productivity

`GET /api/admin/project-upload-productivity/employees/:employeeId`

Returns daily, weekly, and monthly upload productivity across the employee's assigned client projects. The response includes project and employee details. Employees with no project assignments still receive zeroed metrics.

The response's `projectSummary` reports `totalAssignedProjects`, `completedProjects` (projects at 100% completion), and `remainingProjects`.

Daily target is 3 uploads per active assigned project. Weekly and monthly percentages count assigned days when every active assigned project met that target. Dates use India time.
