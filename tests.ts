import assert from "node:assert/strict";
import { parseStore } from "./src/utils/storeRecovery.ts";
import { applyDailyRollover, addFromSchedule, complete, recordFocusSessionImmutable, recognize } from "./src/utils/dateLogic.ts";
const old = {
  skin: "dark-fluid", autoCycle: true, soundEnabled: true, lastLogicalDate: "2026-12-13", nextId: 3,
  todos: [{ id: 1, title: "周报", cat: "core", completed: false, focused: true, repeat: "每周", carriedOver: false }],
  schedules: [{ id: 2, title: "周会", cat: "urgent", date: "2026-12-14", createdAt: 0 }], focusLogs: []
};
const s = parseStore(JSON.stringify(old))!;
assert.equal(s.settings.rollover, 4);
assert.equal(s.history.length, 0);
assert.equal(parseStore(JSON.stringify({ ...old, settings: { focus: 0 } })), null);
const done = complete(s, s.todos[0]);
assert.equal(done.history.length, 1);
assert.equal(complete(done, done.todos[0]).history.length, 0);
assert.equal(applyDailyRollover(done, new Date(2026, 11, 14, 3, 59)), done);
const next = applyDailyRollover({ ...done, settings: { ...done.settings, autoAdd: true } }, new Date(2026, 11, 14, 4));
assert.equal(next.todos[1].completed, false);
assert.equal(next.todos.length, 2);
assert.equal(addFromSchedule(next, next.schedules[0]), next);
assert.equal(complete(next, next.todos[0]).schedules[0].done, true);
const focus = recordFocusSessionImmutable(next, 50, null, new Date(2026, 11, 14, 11));
assert.equal(focus.focusLogs[0].free, 50);
assert.deepEqual(parseStore(JSON.stringify(focus)), JSON.parse(JSON.stringify(focus)));
assert.equal(recognize("明天下午三点开会", s.lastLogicalDate).time, "15:00");
assert.equal(recognize("三天后复习英语", s.lastLogicalDate).date, "2026-12-16");
assert.equal(recognize("每周一整理计划", s.lastLogicalDate).date, "2026-12-14");
console.log("Store migration, rollover, history, schedule linking, focus and date parser OK");

const event = { ...s.schedules[0], auto: true, time: "14:30", reminder: 10 };
const custom = { ...s, settings: { ...s.settings, rollover: 6 }, schedules: [event] };
assert.equal(applyDailyRollover(custom, new Date(2026, 11, 14, 5)), custom);
const arrived = applyDailyRollover(custom, new Date(2026, 11, 14, 6));
assert.equal(arrived.todos[0].scheduleId, event.id);
assert.equal(applyDailyRollover(arrived, new Date(2026, 11, 14, 7)), arrived);
const finished = complete(arrived, arrived.todos[0]);
const tomorrow = applyDailyRollover(finished, new Date(2026, 11, 15, 6));
assert.equal(tomorrow.todos.length, 1);
assert.equal(tomorrow.history[0].title, "周会");
assert.equal(parseStore(JSON.stringify({ ...custom, schedules: [{ ...event, time: "25:99" }] })), null);
const customWeek = { ...done, todos: [{ ...done.todos[0], weekdays: [2, 4] }] };
const mon = applyDailyRollover(customWeek, new Date(2026, 11, 14, 6));
assert.equal(mon.todos[0].completed, true);
assert.equal(applyDailyRollover(mon, new Date(2026, 11, 15, 6)).todos[0].completed, false);
let log = s;
for (let i = 0; i < 70; i++)log = recordFocusSessionImmutable(log, 15, "core", new Date(2026, 0, i + 1, 9));
assert.equal(log.focusLogs.length, 70);
console.log("Auto-add, linked completion, custom weeks, time validation and log retention OK");
import { readFileSync } from "node:fs";
const fixture = readFileSync(new URL("./tests/v06.json", import.meta.url), "utf8");
assert.deepEqual(parseStore(fixture), JSON.parse(fixture));
console.log("Shared Rust / TypeScript v0.6 fixture OK");
