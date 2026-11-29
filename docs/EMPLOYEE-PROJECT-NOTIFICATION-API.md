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

## Get notifications

`GET /api/employee/notifications`

Returns project and task assignment notifications for the signed-in employee, including `unreadCount`. The task/project and trainer details are included. Notifications older than 48 hours are omitted from this API and automatically deleted by MongoDB's TTL index.

## Mark a notification as read

`PATCH /api/employee/notifications/:notificationId/read`

Notifications older than 48 hours cannot be marked as read because they have expired.
