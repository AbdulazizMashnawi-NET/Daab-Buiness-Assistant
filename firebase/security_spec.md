# Security Specification & Payload-First TDD

## 1. Data Invariants

1. **Strict Ownership Isolation**: Every document in `/tasks/{taskId}` must carry an `ownerId` matching the authenticated, email-verified user's `request.auth.uid`. Cross-user `get`, `list`, `create`, `update`, and `delete` operations are strictly denied.
2. **Immutable Provenance**: `ownerId` and `createdAt` can never change after document creation.
3. **Server Timestamp Integrity**: `createdAt` (on create) and `updatedAt` (on create and update) must equal `request.time`.
4. **Bounded Payload Schema**: Only the 9 declared fields (`ownerId`, `title`, `completed`, `priority`, `dueDate`, `dueTime`, `category`, `createdAt`, `updatedAt`) are permitted; no shadow or arbitrary fields are allowed.
5. **Path ID & Boundary Safety**: Document IDs must match `^[a-zA-Z0-9_\-]+$` (`1..128` chars), `title` is `1..200` chars, `priority` is `'low' | 'medium' | 'high'`, `dueDate` is `null` or `YYYY-MM-DD`, `dueTime` (when present) is `null` or `HH:MM`, and `category` (when present) is `'work' | 'finance' | 'health' | 'personal'`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unauthenticated Create**: Create `/tasks/task-1` with `auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Create**: Create `/tasks/task-2` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Identity Spoofing on Create**: User A creates `/tasks/task-3` with `ownerId: "user-b"` -> `PERMISSION_DENIED`.
4. **Shadow / Ghost Field Injection**: User A creates `/tasks/task-4` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
5. **Cross-User Read (`get`)**: User B reads `/tasks/user-a-task` -> `PERMISSION_DENIED`.
6. **Blanket Collection Scrape (`list`)**: User B queries `/tasks` without `where('ownerId', '==', 'user-b')` -> `PERMISSION_DENIED`.
7. **Cross-User Update**: User B updates `completed: true` on `/tasks/user-a-task` -> `PERMISSION_DENIED`.
8. **Cross-User Delete**: User B deletes `/tasks/user-a-task` -> `PERMISSION_DENIED`.
9. **Owner Transfer on Update**: User A updates `/tasks/user-a-task` changing `ownerId` to `"user-b"` -> `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: User A creates or updates a task with a backdated `createdAt` or `updatedAt` != `request.time` -> `PERMISSION_DENIED`.
11. **Oversized Title / Invalid Priority**: User A writes a `title` > 200 characters or `priority: "urgent"` -> `PERMISSION_DENIED`.
12. **Invalid Path ID / Malformed Due Date**: User A writes to `/tasks/bad$id` or sets `dueDate: "tomorrow"` -> `PERMISSION_DENIED`.


## Task links (added with the Tasks redesign)

Tasks may carry an optional `link` to one of the owner's contracts or invoices: `{ type: 'contract' | 'invoice', id, label }` or `null`.

Invariants:
- `link` is either absent, `null`, or a map with exactly `type`, `id`, `label`.
- `type` is `contract` or `invoice`; `id` is 1–128 characters; `label` is 1–120 characters.
- `link` may change only through the same update paths as the other editable fields (it never rides along with an ownership change).

Payloads the rules must reject:
- `link: { type: 'payment', id: 'x', label: 'y' }` (unknown type)
- `link: { type: 'contract', id: '', label: 'y' }` (empty id)
- `link: { type: 'contract', id: 'x', label: 'y', ownerId: 'other' }` (extra key)
- `link: 'contract:x'` (not a map)
