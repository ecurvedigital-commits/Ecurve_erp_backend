# Admin Project Productivity API

These endpoints require an authenticated admin bearer token.

## List employees

`GET /api/admin/project-upload-productivity/employees`

Returns all employee accounts (admins are excluded). Use an employee `_id` to request their productivity.

## View selected employee productivity

`GET /api/admin/project-upload-productivity/employees/:employeeId`

Returns daily, weekly, and monthly upload productivity across the employee's assigned client projects. The response includes project and employee details. Employees with no project assignments still receive zeroed metrics.

Daily target is 3 uploads per active assigned project. Weekly and monthly percentages count assigned days when every active assigned project met that target. Dates use India time.
