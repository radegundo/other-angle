# Other Angle · protocol 1

[Architecture](architecture.md) · [Runbook](runbook.md) · [Tests](verification.md)

All routes share the host that serves the web app. Use HTTPS between devices. The local development service binds to 127.0.0.1:8765 by default. Allow an HTTP base URL only in debug builds for private testing. Production requires HTTPS. No credentials in paths, queries, analytics or logs. All API responses are no-store. There is one requester and one responding clip owner per room. Times are UTC ISO 8601 strings.

## OAF1

A 5-second mono query becomes 7,144 bytes. Bytes 0–3 are ASCII OAF1. Bytes 4–5 and 6–7 are unsigned little-endian 223 and 32. The rest are signed int8 values in row-major order. See the [portable reference](../engine/reference.cjs) for the 8 kHz input, 512-sample symmetric Hann window, 160-sample step, mel filters, edge padding, normalization and clipping of 12 frames per side. The search compares mean framewise cosine at 20 ms steps. Minimum score 0.25, minimum lead 0.07 over other candidates including the strongest different time more than 500 ms away in the same clip. Show alternatives on ambiguity and require explicit choice. Never automatically send any media. A packet is sensitive data.

## Create and invite

POST /api/rooms with Content-Type application/json and the following body. Also send a new random Idempotency-Key per create operation (16–96 URL-safe characters, reuse it only for retries). packet is standard base64 with padding. ttl_minutes defaults to 60 and accepts 5–1440. No video or original file name is sent.

    {"packet":"...","ttl_minutes":60}

201 (200 on retry) returns the status described below plus owner_token and guest_token. IDs are 32 lowercase hex characters. Tokens use URL-safe base64, no padding, 43 characters. The requester keeps owner_token private. Construct the guest link from the chosen base URL as follows.

    https://host/#join=ROOM_ID.GUEST_TOKEN

Support copying, pasting and opening this link even if the receiving app has no configured server. Strip the fragment from browser history immediately. A token is a capability. A guest with the link may retrieve the packet and respond. Do not send it to other parties.

## Read and change state

All remaining routes have prefix /api/rooms/{room_id}. Send Authorization: Bearer TOKEN on every call. GET the prefix itself for status. Poll every 2–3 seconds while visible and waiting, with backoff when offline. Example status for the requester with all fields shown. No credentials are returned on status reads.

    {"id":"...","role":"owner","state":"waiting","revision":1,"expires_at":"2026-12-30T18:00:00Z","upload_id":null,"offset":0,"size":0,"mime":null,"start_ms":null,"duration_ms":null,"delivery_id":null,"sha256":null}

States are waiting, uploading, ready, declined. Roles are owner (requester) or guest (respondent). The upload fields are populated after approval, with delivery_id added when ready. The original filenames and input recordings stay off the server. Missing, deleted and invalid credentials all yield 404. Expired access can yield 410 or 404.

- GET /request returns the binary packet, application/octet-stream, either role. ETag is the quoted request revision. A stale revision must never be approved.
- PUT /request is owner-only. JSON {"packet":"...","revision":1} replaces the query while waiting or declined. Return updated status with revision incremented. Previously opened guests must search again.
- POST /decline is guest-only, JSON {"revision":1}. Valid while waiting, repeatable once declined, returns status.
- DELETE the room prefix with either token to cancel or withdraw, including a delivery. Returns 204 and prevents further access. Already downloaded files cannot be recalled.

## Approve and send

Preview a new silent 5-second excerpt on the guest device. Use H.264 in MP4 or VP8/VP9 in WebM with one video track. The web client emits 150 frames at 30 fps. Android renders a silent H.264 MP4. Suppress file metadata and hidden preroll, use actual re-encoding. After the guest explicitly approves, POST /uploads with a fresh Idempotency-Key, stored together with the local export until delivery. A retry of the identical approval returns the current status for the same upload. Different approvals while uploading or ready return 409. SHA-256 is lowercase hex of the exact approved output, using a standard library. The server verifies it on completion.

    {"revision":1,"start_ms":7340,"duration_ms":5000,"size":1234567,"mime":"video/mp4","sha256":"..."}

start_ms is a nonnegative integer on the responding clip (maximum 86,400,000), duration_ms is exactly 5,000, size is 1–33,554,432 bytes. Supported media types are video/mp4 and video/webm without codec parameters. 201 or 200 returns the status containing upload_id, offset, size and the approved metadata.

- HEAD /uploads/{upload_id} returns 200 with Upload-Offset and Upload-Length, including after finalization. Use this after a lost response or interruption.
- PATCH /uploads/{upload_id} with Content-Type application/offset+octet-stream, Upload-Offset: N and 1 to 1,048,576 bytes as the raw body. Expect 204 with Upload-Offset set to the next byte. On 409 reconcile via HEAD. A 503 or lost connection is retryable. Send the next part from the confirmed byte. An offset strictly less than the committed cursor cannot append duplicate bytes.
- POST /uploads/{upload_id}/complete with empty body returns 200 and ready status. Repeating returns the same delivery_id. Incomplete upload is 409. A file that fails verification returns 422. DELETE /uploads/{upload_id} lets the guest discard an unfinished upload, returning 204. Re-approval requires a new key. The server permits up to 24 distinct starts per room.
- GET /delivery is owner-only after completion. Authenticated bytes, Content-Type and Content-Length of the approved file. Byte ranges supported. A full authenticated download to a private cache is fine. Verify the SHA-256 before playback. Align time zero of this excerpt with the selected start in the original. Do not forward authorization on redirects.

## Errors

Use standard HTTP status codes. JSON errors have a string detail. 409 means refresh state or offset. 413 means too large. 422 means invalid input. 429 means back off. A client may discard an unfinished upload after verification fails. Closing the room prevents later reads and leaves a replay barrier for the original creation key for 24 hours from creation. See [retention details](architecture.md#trust-and-data-lifetime).

The chunk protocol uses offset semantics inspired by [tus](https://tus.io/protocols/resumable-upload) with a JSON approval resource and an explicit completion step. It is an application-specific API.
