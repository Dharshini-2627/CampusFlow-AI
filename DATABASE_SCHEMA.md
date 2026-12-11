# Database Schema — CampusFlow AI

CampusFlow AI uses SQLite (WAL mode) managed via SQLAlchemy ORM (`database/models.py`) with safe additive migrations that preserve existing records.

## Tables

1. **`profiles`**
   - `user` (PK, `VARCHAR(30)`)
   - `data` (`TEXT` JSON containing `name`, `email`, `college`, `degree`, `department`, `graduation_year`, `cgpa`, `backlogs`, `skills`, `technical_skills`, `programming_languages`, `certifications`, `projects`, `preferred_roles`, `preferred_locations`)

2. **`workflows`**
   - `id` (PK, `VARCHAR(32)`), `user` (indexed), `status` (`queued`, `running`, `waiting_approval`, `paused`, `interrupted`, `completed`, `failed`, `cancelled`), `step` (`INTEGER`), `state` (`TEXT` JSON), `pause` (`INTEGER`), `created` (`VARCHAR(32)`)

3. **`documents`**
   - `id` (PK, `VARCHAR(32)`), `user` (indexed), `filename`, `file_type`, `file_size`, `sha256` (indexed for duplicate detection), `category`, `status`, `stored_path`, `extracted_text`, `extracted_json`, `ai_analysis`, `error_detail`, `wf_id` (FK -> `workflows.id`, `ON DELETE SET NULL`), `created`, `updated`

4. **`applications`**
   - `id` (PK, `VARCHAR(32)`), `user` (indexed), `wf` (FK -> `workflows.id`, `ON DELETE SET NULL`), `company`, `role`, `eligibility`, `deadline`, `salary`, `skills`, `priority`, `status` (12 lifecycle statuses), `progress` (`INTEGER`), `notes`, `apply_link`, `contact_email`, `updated`

5. **`tasks`**
   - `id` (PK, `VARCHAR(64)`), `user` (indexed), `wf` (FK -> `workflows.id`, `ON DELETE CASCADE`), `title`, `description`, `tool`, `priority` (`Critical`/`High`/`Medium`/`Low`), `deadline`, `status` (`pending`/`in_progress`/`done`), `result`, `created`, `updated`

6. **`approvals`**
   - `id` (PK, `VARCHAR(32)`), `user` (indexed), `wf` (FK -> `workflows.id`, `ON DELETE CASCADE`), `action_name`, `requesting_agent`, `reason`, `risk_level`, `payload`, `status` (`pending`/`approved`/`rejected`/`expired`), `created`

7. **`memories`**
   - `id` (PK, `VARCHAR(32)`), `user` (indexed), `kind` (`preference`/`learned_rule`/`note`/`application_history`), `key`, `value`, `source_wf`, `created`, `updated`

8. **`feedback`**
   - `id` (PK, `VARCHAR(32)`), `user` (indexed), `wf`, `rating`, `category`, `comment`, `learned_rule`, `created`

9. **`audit`** (Append-only)
   - `id` (PK, autoincrement), `user` (indexed), `wf` (indexed), `execution_id`, `ts`, `agent`, `action_name`, `tool`, `permission_decision`, `status`, `detail`
