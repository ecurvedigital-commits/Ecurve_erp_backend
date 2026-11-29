# Employee Project and Notification API

These endpoints require an authenticated active employee bearer token.

## List assigned projects

`GET /api/employee/projects`

Returns projects assigned to the signed-in employee, including project name, status, deadline, and trainer details.

## List assigned client projects

`GET /api/employee/client-projects`

Returns the signed-in employee's assigned client projects and `totalProjects`. Each assignment includes client/project names, the assigning trainer, `teamMembers` (other employees assigned to that project), and `teamSize` (including the signed-in employee).

## Upload a task/work entry to an assigned project

`POST /api/employee/client-project-assignments/:assignmentId/tasks`

Send `multipart/form-data` with required `title` and `description`, and an optional `screenshot` file. The employee may submit as many entries per day as needed; there is no daily submission limit.

## List your uploads for an assigned project

`GET /api/employee/client-project-assignments/:assignmentId/tasks`

Returns the signed-in employee's uploaded work entries for that assignment.

## List assigned tasks

`GET /api/employee/tasks`

Returns tasks assigned to the signed-in employee.

## Productivity on the employee dashboard

`GET /api/employee/dashboard` includes `stats.projectUploadProductivity`. The daily score is `+1` for each active assigned project with at least 3 uploads and `-1` for each with fewer than 3. Weekly and monthly `productivityPercent` is the percentage of assigned days where every active assigned project met its 3-upload target. Week is Monday through today; month is the first day through today. Days with no active assignments are excluded. Dates use India time.

## Get your project-upload productivity

`GET /api/employee/project-upload-productivity`

Returns the signed-in employee's own daily, weekly, and monthly productivity using the same calculation as the dashboard.

## Get notifications

`GET /api/employee/notifications`

Returns project and task assignment notifications for the signed-in employee, including `unreadCount`. The task/project and trainer details are included. Notifications older than 48 hours are omitted from this API and automatically deleted by MongoDB's TTL index.

## Mark a notification as read

`PATCH /api/employee/notifications/:notificationId/read`

Notifications older than 48 hours cannot be marked as read because they have expired.
