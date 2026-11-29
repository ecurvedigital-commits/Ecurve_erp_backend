# Employee Project and Notification API

These endpoints require an authenticated active employee bearer token.

## List assigned projects

`GET /api/employee/projects`

Returns projects assigned to the signed-in employee, including project name, status, deadline, and trainer details.

## Get notifications

`GET /api/employee/notifications`

Returns notifications for the signed-in employee, including `unreadCount`. Project assignment notifications include populated project and trainer details.

## Mark a notification as read

`PATCH /api/employee/notifications/:notificationId/read`
