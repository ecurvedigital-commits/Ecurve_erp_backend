# Expenses API

Expense dates are supplied as `YYYY-MM-DD` so the employee or trainer can
choose the purchase date in the panel. `title` is the item name and `amount`
is its price. `category`, `description`, and a receipt image are optional.
When uploading a receipt, send `multipart/form-data` with the file in `receipt`.
Without a receipt, JSON requests are also supported.

## Employee

`POST /api/employee/expenses`

```json
{
  "title": "Laptop adapter",
  "amount": 1250,
  "expenseDate": "2026-12-01",
  "category": "Equipment",
  "description": "Replacement adapter"
}
```

The expense is created as `pending` and sent to the employee's currently
assigned active trainer(s). If no assigned active trainer exists, the API
returns `409` and does not create an unreviewable request.

`GET /api/employee/expenses`

Returns all expenses created by the signed-in employee, including pending,
approved, and rejected status, purchase date, and reviewer information. To
filter by month, use `GET /api/employee/expenses?month=12&year=2026`.

## Trainer

`GET /api/trainer/expenses/requests?month=12&year=2026`

Lists pending requests assigned to the signed-in trainer. Add
`status=approved`, `status=rejected`, or `status=all` to filter reviewed
requests. Each assigned request has `canDelete: true`.

`PATCH /api/trainer/expenses/:expenseId/approve`

```json
{
  "comment": "Receipt verified"
}
```

Use `PATCH /api/trainer/expenses/:expenseId/reject` with an optional comment to
reject. Only a trainer assigned to the request can approve or reject it, and
only while it is pending. The combined
`PATCH /api/trainer/expenses/:expenseId/review` endpoint also remains available
with `{ "status": "approved" }` or `{ "status": "rejected" }`.

`DELETE /api/trainer/expenses/:expenseId`

Deletes the trainer's own expense or any expense submitted by an employee
assigned to them, regardless of approval status. Deleted records are also
removed from the admin expense list.

`POST /api/trainer/expenses`

Creates the trainer's own expense directly as approved. It uses the same
`title`, `amount`, and selectable `expenseDate` fields.

`GET /api/trainer/expenses?month=12&year=2026`

Returns the signed-in trainer's own expenses plus assigned employees'
pending/approved expense requests for the month. Use `status=pending`,
`status=approved`, `status=rejected`, or `status=all` to filter; the default
`status=active` includes pending and approved entries. Each listed item has
`canDelete: true`.

## Admin

`GET /api/admin/expenses?month=12&year=2026`

Returns employee requests and trainer expenses for the selected month, including
pending/rejected entries, submitter, item name, amount, purchase date, receipt,
assigned trainer(s), and review details. The summary separates approved,
pending, and rejected counts and amounts. Only approved amounts count as
approved expenses. `status` and `userId` may be supplied as optional filters.
