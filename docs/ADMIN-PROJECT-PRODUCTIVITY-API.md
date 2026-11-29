# Admin Project Productivity API

These endpoints require an authenticated admin bearer token.

## Overall project counts on the admin dashboard

`GET /api/admin/dashboard` reports the client-project directory count in `stats.totalProjects` and `stats.totalClientProjects`; `stats.completedClientProjects` counts entries at 100%. The former trainer-created `Project` collection count is available separately as `stats.totalTrainerProjects`.

## List employees

`GET /api/admin/project-upload-productivity/employees`

Returns all employee accounts (admins are excluded). Use an employee `_id` to request their productivity.

## View selected employee productivity

`GET /api/admin/project-upload-productivity/employees/:employeeId`

Returns daily, weekly, and monthly upload productivity across the employee's assigned client projects. The response includes project and employee details. Employees with no project assignments still receive zeroed metrics.

The response's `projectSummary` reports `totalAssignedProjects`, `completedProjects` (projects at 100% completion), and `remainingProjects`.

## View one employee's daily project uploads

`GET /api/admin/client-project-task-daily-report?employeeId=<employeeId>&date=YYYY-MM-DD`

Returns every client project assigned to the selected employee for the selected date (defaults to today in India time), each project's uploaded task details, and a `noTaskProjects` list containing projects with no upload that day and their assigned team members.

Daily target is 3 uploads per active assigned project. Weekly and monthly percentages count assigned days when every active assigned project met that target. Dates use India time.
