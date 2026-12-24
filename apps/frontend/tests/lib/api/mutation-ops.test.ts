import { describe, expect, it } from "vitest";
import { describeChange } from "../../../app/lib/api/describe-change";
import { toRequests } from "../../../app/lib/api/mutation-executor";
import type { MutationOp } from "../../../app/lib/api/offline-wal";
import { SAMPLE_OPS } from "../../support/mutation-ops";

const relative = (url: string) => url.replace(/^.*\/api\/v1/, "");

describe("queued changes", () => {
    it("builds the same requests for every operation", () => {
        const lines = SAMPLE_OPS.map((op) =>
            toRequests(op)
                .map((r) => JSON.stringify([op.type, { ...r, url: relative(r.url) }]))
                .join("\n"),
        );
        expect(lines.join("\n")).toMatchInlineSnapshot(`
          "["update_task",{"method":"PATCH","url":"/tasks/i","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"}}]
          ["delete_task",{"method":"DELETE","url":"/tasks/i"}]
          ["reorder_task",{"method":"PATCH","url":"/tasks/i/reorder","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"}}]
          ["duplicate_task",{"method":"POST","url":"/tasks/i/duplicate"}]
          ["update_inbox",{"method":"PATCH","url":"/inbox/i","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"}}]
          ["delete_inbox",{"method":"DELETE","url":"/inbox/i"}]
          ["unprocess_inbox",{"method":"POST","url":"/inbox/i/unprocess"}]
          ["update_inbox_section",{"method":"PATCH","url":"/inbox/sections/i","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"}}]
          ["delete_inbox_section",{"method":"DELETE","url":"/inbox/sections/i"}]
          ["update_habit",{"method":"PATCH","url":"/habits/i","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"}}]
          ["delete_habit",{"method":"DELETE","url":"/habits/i"}]
          ["resolve_habit",{"method":"POST","url":"/habits/i/resolve","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"}}]
          ["add_task_tag",{"method":"POST","url":"/tasks/i/tags","json":{"tagId":"g"}}]
          ["remove_task_tag",{"method":"DELETE","url":"/tasks/i/tags/g"}]
          ["update_subtask",{"method":"PATCH","url":"/subtasks/i","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"}}]
          ["delete_subtask",{"method":"DELETE","url":"/subtasks/i"}]
          ["reorder_subtask",{"method":"PATCH","url":"/subtasks/i/reorder","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"}}]
          ["update_project",{"method":"PATCH","url":"/projects/i","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"}}]
          ["update_tag",{"method":"PATCH","url":"/tags/i","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"}}]
          ["update_section",{"method":"PATCH","url":"/sections/i","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"}}]
          ["create_task",{"method":"POST","url":"/tasks","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"},"key":"new"}]
          ["batch_state",{"method":"PATCH","url":"/tasks/batch/state","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"}}]
          ["batch_reschedule",{"method":"POST","url":"/tasks/batch/reschedule","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"}}]
          ["batch_delete",{"method":"POST","url":"/tasks/batch/delete","json":{"taskIds":["a","b"]}}]
          ["create_inbox",{"method":"POST","url":"/inbox","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"},"key":"new"}]
          ["create_inbox_section",{"method":"POST","url":"/inbox/sections","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"}}]
          ["create_habit",{"method":"POST","url":"/habits","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"},"key":"new"}]
          ["create_project",{"method":"POST","url":"/projects","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"},"key":"new"}]
          ["create_tag",{"method":"POST","url":"/tags","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"},"key":"new"}]
          ["create_section",{"method":"POST","url":"/sections","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"},"key":"new"}]
          ["create_subtask",{"method":"POST","url":"/tasks/k/subtasks","json":{"id":"new","title":"T","name":"N","rawText":"R","taskIds":["a","b"],"targetDate":"2026-03-09"},"key":"new"}]
          ["upsert_note",{"method":"PATCH","url":"/tasks/k/note","json":{"body":"b"},"key":"o"}]
          ["process_inbox_to_task",{"method":"POST","url":"/inbox/in/process","json":{"priority":1,"title":"R"}}]
          ["process_inbox_to_task",{"method":"POST","url":"/inbox/in/process","json":{"title":"T"}}]
          ["update_task",{"method":"PATCH","url":"/tasks/i","json":{"state":"COMPLETE"}}]
          ["update_task",{"method":"PATCH","url":"/tasks/i","json":{"state":"ARCHIVED"}}]
          ["update_task",{"method":"PATCH","url":"/tasks/i","json":{"state":"ACTIVE"}}]
          ["update_task",{"method":"PATCH","url":"/tasks/i","json":{"dueDate":null}}]
          ["update_task",{"method":"PATCH","url":"/tasks/i","json":{"linkedUrl":"https://example.com"}}]
          ["update_habit",{"method":"PATCH","url":"/habits/i","json":{"linkedAppId":"google-calendar"}}]
          ["resolve_habit",{"method":"POST","url":"/habits/i/resolve","json":{"targetDate":"2026-03-09","time":"08:00"}}]
          ["update_subtask",{"method":"PATCH","url":"/subtasks/i","json":{"isComplete":false}}]
          ["batch_delete",{"method":"POST","url":"/tasks/batch/delete","json":{"taskIds":["a"]}}]"
        `);
    });

    it("describes every operation", () => {
        const titled = SAMPLE_OPS.map((op) => describeChange(op, () => "Title"));
        const untitled = SAMPLE_OPS.map((op) => describeChange(op, () => undefined));
        expect([...titled, ...untitled].join("\n")).toMatchInlineSnapshot(`
          "Edit “Title”
          Delete “Title”
          Move “Title”
          Copy “Title”
          Edit a capture
          Delete a capture
          Move a task back to Capture
          Edit a Capture section
          Delete a Capture section
          Edit “Title”
          Delete “Title”
          Log “Title” for Mar 9
          Tag “Title”
          Untag “Title”
          Rename a step
          Delete a step
          Reorder steps
          Edit a list
          Edit a tag
          Edit a section
          Add “T”
          Update 2 tasks
          Reschedule 2 tasks
          Delete 2 tasks
          Capture “R”
          Add section “N”
          Add routine “T”
          Add list “N”
          Add tag “N”
          Add section “N”
          Add step “T”
          Edit the note on “Title”
          Make “  ” a task
          Make “ T ” a task
          Complete “Title”
          Move “Title” to Trash
          Restore “Title”
          Reschedule “Title”
          Website: example.com on “Title”
          App: Google Calendar on “Title”
          Log “Title” for Mar 9 at 8:00 AM
          Tick a step
          Delete 1 task
          Edit a task
          Delete a task
          Move a task
          Copy a task
          Edit a capture
          Delete a capture
          Move a task back to Capture
          Edit a Capture section
          Delete a Capture section
          Edit a routine
          Delete a routine
          Log a routine for Mar 9
          Tag a task
          Untag a task
          Rename a step
          Delete a step
          Reorder steps
          Edit a list
          Edit a tag
          Edit a section
          Add “T”
          Update 2 tasks
          Reschedule 2 tasks
          Delete 2 tasks
          Capture “R”
          Add section “N”
          Add routine “T”
          Add list “N”
          Add tag “N”
          Add section “N”
          Add step “T”
          Edit the note on a task
          Make “  ” a task
          Make “ T ” a task
          Complete a task
          Move a task to Trash
          Restore a task
          Reschedule a task
          Website: example.com on a task
          App: Google Calendar on a routine
          Log a routine for Mar 9 at 8:00 AM
          Tick a step
          Delete 1 task"
        `);
    });

    it("keeps the unknown-operation fallbacks", () => {
        const unknown = { type: "gone_type" } as unknown as MutationOp;
        expect(describeChange(unknown, () => undefined)).toBe("gone_type");
        expect(() => toRequests(unknown)).toThrow("Unknown mutation operation: gone_type");
    });
});
