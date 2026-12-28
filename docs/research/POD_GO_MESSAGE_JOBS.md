# The POD Go 2.50's message jobs (`podgo/message_jobs.py`, every build)

The main processor sends its USB messages (answers, notifications, events) through a list of 60 jobs at `0x28116220` and a
shared message memory. The stock firmware has two faults there, found by reading it:

- **A lost job:** when there is no memory for a message, `0x28c856ec`, `0x28c83414`, `0x28c64058` and `0x28c640c0` return
  without giving their job back.
- **A write to address 0:** with all 60 taken, `0x28c5cd94` copies its 72-byte template to address 0 and the callers go on with
  job 0.

A computer that sends requests without a pause fills the message memory, so an editor can reach both.

## The change
168 bytes after the last code in Entry 0. Five calls go through them, and the end of `0x28c5cd94` returns 0 when no job is free. A job
without memory is given back; no job means no message, an error the callers already handle.

## Checked
- In an emulator with the stock program: stock loses a job each time and writes to address 0; with the change neither happens, and
  normal messages behave the same.
- On a POD Go Wireless, from RAM (2026-12-28), with the VU build: 20 minutes of snapshots, whole presets, loads and
  reconnects at full speed, no fault. HX-Companion was also changed to leave short pauses.
- **Not proven:** that this is what crashed a POD Go under the same traffic without pauses that day. The builds without VU meters
  have the same change but haven't run.
