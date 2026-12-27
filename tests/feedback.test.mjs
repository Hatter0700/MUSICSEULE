import assert from "node:assert/strict";
import test from "node:test";
import { parseFeedback } from "../utils/feedback.ts";

test("feedback accepts the browser's normalized payload with or without a contact address", () => {
  for (const contact of ["", null, undefined, " user@example.com "]) {
    const form = parseFeedback({ category:"rights", message:"  issue with track  ", contact, user_id:42 });
    assert.deepEqual(form, { category:"rights", message:"issue with track", contact:contact?.trim() || null });
    assert.deepEqual(parseFeedback(JSON.parse(JSON.stringify(form))),form);
  }
});
test("feedback rejects bad input before calling the database", () => {
  const payload = { category:"bug", message:"valid message" };
  for (const partial of [{category:"__proto__"},{category:"unknown"},{contact:42},{contact:"invalid"},
    {message:"     "},{message:"👋👋👋"},{message:"a".repeat(1501)},{message:"hello\0"}]) {
    assert.equal(parseFeedback({...payload,...partial}),null);
  }
});
