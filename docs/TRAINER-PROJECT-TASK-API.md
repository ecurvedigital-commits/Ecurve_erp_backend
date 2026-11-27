# Trainer project and employee task APIs

All endpoints require `Authorization: Bearer <JWT>`. Trainer endpoints are
available to trainers; employee task endpoints are available to active
employees. Dates use `YYYY-MM-DD`.

## Create a project

`POST /api/trainer/projects` (`application/json`)

```json
{
  "projectName": "Website Redesign",
  "deadline": "2026-12-15",
  "description": "Refresh the company website"
}
```

`projectName` and `deadline` are required; `description` is optional. The
response (`201`) includes the created project and its ID.

## Assign a daily or weekly task

`POST /api/trainer/tasks` (`application/json`)

```json
{
  "projectId": "<project-id>",
  "employeeId": "<employee-id>",
  "title": "Build the landing page",
  "description": "Implement the approved landing page design",
  "frequency": "daily",
  "dueDate": "2026-12-10"
}
```

`projectId`, `employeeId`, `title`, and `description` are required.
`frequency` accepts `daily` or `weekly` and defaults to `daily`; these are
task categories and do not automatically generate repeat assignments.
`dueDate` is optional and defaults to the selected project's deadline. A task
cannot have a due date later than its project deadline.

`GET /api/trainer/projects` returns projects for the signed-in trainer.
`GET /api/trainer/employees` returns the employee list.
`GET /api/trainer/tasks` returns assigned tasks; use
`?frequency=daily` or `?frequency=weekly` to filter.

## Employee dashboard and task list

`GET /api/employee/dashboard` includes `tasksAssignedToday`, assigned tasks,
separate `dailyTasks` and `weeklyTasks` lists, and productivity stats. The
today count uses India Standard Time.

`GET /api/employee/tasks` returns the employee's tasks. It accepts the same
optional `frequency=daily|weekly` filter.

Productivity is the percentage of assigned tasks whose latest submission was
approved:

```text
approvedTasks / totalAssignedTasks * 100
```

Tasks without a submission, pending review, or rejected by the trainer are not
counted as approved. The score is between 0 and 100. Trainers can see each
employee's score at `GET /api/trainer/productivity`; employees are sorted from
lowest score to highest.

## Submit task work

`POST /api/employee/tasks/upload` (`multipart/form-data`)

Required form fields: `taskId`, `description`. `title` is optional and defaults
to the assigned task title. Upload a screenshot using the `screenshot` field
(`image` remains supported for compatibility).

The submission is saved as `Pending` and appears in
`GET /api/trainer/task-submissions`. A task cannot have more than one
submission awaiting review. If the trainer rejects a submission, the employee
can upload a corrected submission.

## Trainer reviews a submission

`PATCH /api/trainer/task-submissions/:submissionId/review`
(`application/json`)

```json
{
  "status": "Accepted",
  "comment": "Work approved"
}
```

`status` accepts `Accepted` or `Rejected`; `comment` is optional. Only pending
submissions can be reviewed. An accepted task is marked `Completed`; a
rejected task can be resubmitted by the employee.
