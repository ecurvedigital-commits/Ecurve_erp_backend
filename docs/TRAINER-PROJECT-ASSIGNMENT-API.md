# Trainer Project API

These endpoints require an authenticated trainer bearer token.

## Trainer: list projects

`GET /api/trainer/projects`

Returns the trainer's projects, including project name, status, deadline, and assigned employees.

## Trainer: list employees available for assignment

`GET /api/trainer/employees`

Returns active employees.

## Trainer: list active client projects

`GET /api/trainer/client-projects`

Returns selectable client projects that are not marked 100% complete.

## Trainer: assign a client project to an employee

`POST /api/trainer/client-project-assignments`

Request body:

```json
{
  "clientProjectId": "<clientProjectId>",
  "employeeId": "<employeeId>"
}
```

The employee receives a project-assigned notification. A project can be assigned to different employees, but cannot be assigned twice to the same employee.

## Trainer: see assigned projects and employees

`GET /api/trainer/client-project-assignments`

Returns the trainer's assignments with populated client/project and employee details.

## Trainer: view employee uploads for an assignment

`GET /api/trainer/client-project-assignments/:assignmentId/tasks`

Returns the uploaded title, description, screenshot URL, and submission time for tasks under the trainer's assignment.

## Trainer: select an employee with assigned projects

`GET /api/trainer/client-project-assignment-employees`

Returns all active employees for the trainer's employee selector.

## Trainer: view an employee's uploads by date

`GET /api/trainer/client-project-task-uploads?employeeId=<employeeId>&date=YYYY-MM-DD`

Returns that employee's uploads for the selected date, grouped by client project. Each project includes `taskCount`, uploaded task details, and a summary message. Results are scoped to the signed-in trainer's assignments. If there are no uploads, the response has `totalTasks: 0`, an empty `projects` array, and a `No tasks found` message.

## Trainer: daily project-task report including projects with no uploads

`GET /api/trainer/client-project-task-daily-report?employeeId=<employeeId>&date=YYYY-MM-DD`

Returns all client projects assigned by the signed-in trainer to the selected employee for that date (defaults to today in India time). Each project includes task details, assigned team members, task count, and upload status. `noTaskProjects` lists assigned projects with no upload that day and their team members.

## Trainer: delete an employee upload

`DELETE /api/trainer/client-project-task-uploads/:taskId`

Deletes an uploaded task belonging to an assignment created by the signed-in trainer. The upload will no longer appear in employee or trainer task lists and daily counts.

## Trainer: assign a project to employees

`POST /api/trainer/projects/:projectId/assign-employees`

Request body:

```json
{
  "employeeIds": ["<employeeId>"]
}
```

The project is assigned to the listed employees. Each newly assigned employee receives a persisted project-assigned notification. Repeated assignments do not create duplicate notifications for employees already assigned to that project.

## Trainer: create and assign a task

`POST /api/trainer/tasks`

The request includes `projectId`, `employeeId`, `title`, and `description`; `frequency` and `dueDate` are optional. Creating the task assigns it to the employee and creates a task-assigned notification.

## Trainer: assign an existing task

`PATCH /api/trainer/tasks/:taskId/assign-employee`

Request body:

```json
{
  "employeeId": "<employeeId>"
}
```

Assigning a task to a different employee creates a notification. Assigning it again to the same employee does not create a duplicate notification. Notifications are available through the employee notification API for 48 hours.

## Trainer: update project status

`PATCH /api/trainer/projects/:projectId/status`

Request body:

```json
{
  "status": "completed"
}
```

Allowed statuses: `assigned`, `in-progress`, `completed`. The project list returns the updated status.

## Productivity on the trainer dashboard

`GET /api/trainer/dashboard` includes `projectUploadProductivity.employees`. Each employee has daily, weekly, and monthly project-upload productivity. A project scores `+1` per day with at least 3 uploads and `-1` with fewer than 3. Weekly/monthly `productivityPercent` is the percentage of assigned days when all active assigned projects met the 3-upload target. Weeks run Monday through today; months run from the first through today. Dates use India time.

## Trainer: select an employee for project-upload productivity

`GET /api/trainer/project-upload-productivity/employees`

Returns all active employees. Use an employee `_id` from this list for the productivity request.

`GET /api/trainer/project-upload-productivity/employees/:employeeId`

Returns the selected employee's daily, weekly, and monthly project-upload productivity across their assigned client projects. Employees with no project assignments still receive zeroed productivity metrics.
