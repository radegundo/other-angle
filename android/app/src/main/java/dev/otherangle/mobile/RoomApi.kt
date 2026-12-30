package dev.otherangle.mobile

import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.io.RandomAccessFile
import java.security.MessageDigest
import java.util.Base64
import java.util.UUID
import java.util.concurrent.TimeUnit

data class Room(val base: String, val id: String, val token: String, val role: String) {
    fun invite(): String {
        require(role == "guest") { "Only a guest capability can be placed in an invitation." }
        return "${base}/#join=${id}.${token}"
    }
    override fun toString() = "Room(role=$role)"

    companion object {
        private val capability = Regex("join=([a-f0-9]{32})\\.([A-Za-z0-9_-]{43})")
        fun endpoint(raw: String): HttpUrl {
            val url = raw.trim().toHttpUrlOrNull() ?: error("Enter the full server URL.")
            require(url.username.isEmpty() && url.password.isEmpty() && url.query == null) { "Use a server address without credentials or a query." }
            require(url.isHttps || BuildConfig.DEBUG && url.scheme == "http") { "This server requires HTTPS." }
            require(url.encodedPath == "/") { "Use the server's root address." }
            return url.newBuilder().fragment(null).build()
        }
        fun parse(raw: String): Room {
            val parsed = raw.trim().toHttpUrlOrNull() ?: error("Paste the full invitation link.")
            val m = capability.matchEntire(parsed.fragment ?: "") ?: error("The invitation is incomplete.")
            return Room(endpoint(raw).toString().trimEnd('/'), m.groupValues[1], m.groupValues[2], "guest")
        }
    }
}

class HttpFailure(val code: Int) : IOException(when (code) {
    404, 410 -> "This room expired, was closed, or the link is incorrect."
    409 -> "The request changed. Refresh the room and check the new moment."
    413 -> "The approved video is too large."
    422 -> "The server could not verify this file or request."
    429 -> "The server is busy. Try again shortly."
    else -> "Server returned HTTP $code."
})

data class Status(val state: String, val rev: Int, val upload: String?, val delivery: String?,
                  val size: Long, val mime: String?, val hash: String?, val start: Long?) {
    companion object {
        private val resourceId = Regex("[a-f0-9]{32}")
        fun read(j: JSONObject): Status {
            val invalid = "The server returned an invalid room status."
            try {
                fun optional(key: String) = if (j.isNull(key)) null else j.getString(key)
                val status = Status(j.getString("state"), j.getInt("revision"), optional("upload_id"),
                    optional("delivery_id"), j.optLong("size", 0), optional("mime"), optional("sha256"),
                    if (j.isNull("start_ms")) null else j.getLong("start_ms"))
                require(status.state in setOf("waiting", "uploading", "ready", "declined") && status.rev > 0 &&
                    listOfNotNull(status.upload, status.delivery).all(resourceId::matches) &&
                    status.mime in setOf(null, "video/mp4", "video/webm") && status.size in 0..33_554_432L &&
                    (status.hash == null || Regex("[a-f0-9]{64}").matches(status.hash)) &&
                    (status.start == null || status.start in 0..86_400_000L)) { invalid }
                return status
            } catch (_: org.json.JSONException) {
                throw IOException(invalid)
            }
        }
    }
}

data class Transfer(val file: File, val startMs: Int, val revision: Int, val hash: String, val key: String) {
    override fun toString() = "Transfer(revision=$revision, startMs=$startMs)"
}
data class NewRoom(val room: Room, val invite: String, val status: Status) {
    override fun toString() = "NewRoom(state=${status.state}, revision=${status.rev})"
}

class RoomApi {
    private val http = OkHttpClient.Builder().connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(35, TimeUnit.SECONDS).callTimeout(50, TimeUnit.SECONDS)
        .followRedirects(false).followSslRedirects(false).build()
    private val json = "application/json".toMediaType()
    private fun route(room: Room, suffix: String = "") = Request.Builder()
        .url("${room.base}/api/rooms/${room.id}$suffix").header("Authorization", "Bearer ${room.token}")
    private fun result(req: Request, issuing: Boolean = false): JSONObject = http.newCall(req).execute().use { r ->
        if (!r.isSuccessful) throw HttpFailure(r.code)
        // Avoid including an unexpected server response or a capability in a UI error.
        val text = r.body?.byteStream()?.use { input ->
            val bytes = java.io.ByteArrayOutputStream()
            val block = ByteArray(4096)
            while (true) {
                val n = input.read(block)
                if (n < 0) break
                require(bytes.size() + n <= 32_768) { "Unexpectedly large server response." }
                bytes.write(block, 0, n)
            }
            bytes.toString("UTF-8")
        }.orEmpty()
        if (!issuing) {
            val bearer = req.header("Authorization")?.removePrefix("Bearer ")
            check(bearer.isNullOrEmpty() || !text.contains(bearer)) { "The server returned a credential in an ordinary response." }
        }
        val payload = try { JSONObject(text.ifEmpty { "{}" }) }
        catch (_: org.json.JSONException) { throw IOException("The server returned malformed JSON.") }
        check(issuing || !payload.has("owner_token") && !payload.has("guest_token")) {
            "The server returned unexpected credentials."
        }
        payload
    }
    private fun body(j: JSONObject) = j.toString().toRequestBody(json)
    private fun requestJson(packet: ByteArray) = JSONObject().put("packet", Base64.getEncoder().encodeToString(packet))
    fun create(server: String, packet: ByteArray, key: String): NewRoom {
        val base = Room.endpoint(server).toString().trimEnd('/')
        val j = result(Request.Builder().url("$base/api/rooms").header("Idempotency-Key", key)
            .post(body(requestJson(packet).put("ttl_minutes", 60))).build(), issuing = true)
        val id = j.optString("id")
        val owner = j.optString("owner_token")
        val guest = j.optString("guest_token")
        val token = Regex("[A-Za-z0-9_-]{43}")
        require(Regex("[a-f0-9]{32}").matches(id) && token.matches(owner) && token.matches(guest) && guest != owner) {
            "The server returned an invalid room."
        }
        val room = Room(base, id, owner, "owner")
        return NewRoom(room, room.copy(token = guest, role = "guest").invite(), Status.read(j))
    }
    fun status(room: Room) = Status.read(result(route(room).get().build()))
    fun fetch(room: Room): Pair<ByteArray, Int> =
        http.newCall(route(room, "/request").get().build()).execute().use { r ->
            if (!r.isSuccessful) throw HttpFailure(r.code)
            val rev = r.header("ETag")?.trim('"')?.toIntOrNull() ?: error("Server omitted the request revision.")
            val packet = r.body!!.byteStream().buffered().use { stream ->
                val data = ByteArray(AudioMatch.BYTES)
                java.io.DataInputStream(stream).readFully(data)
                require(stream.read() == -1) { "Unexpected request length." }
                data
            }
            AudioMatch.validate(packet)
            packet to rev
        }
    fun revise(room: Room, packet: ByteArray, revision: Int) = Status.read(
        result(route(room, "/request").put(body(requestJson(packet).put("revision", revision))).build()))
    fun decline(room: Room, revision: Int) = Status.read(result(route(room, "/decline")
        .post(body(JSONObject().put("revision", revision))).build()))
    fun close(room: Room) { result(route(room).delete().build()) }

    fun upload(room: Room, transfer: Transfer, progress: (Long, Long) -> Unit, check: () -> Unit): Status {
        val size = transfer.file.length()
        require(size in 1..33_554_432) { "The export must be below 32 MiB." }
        val payload = JSONObject().put("revision", transfer.revision).put("start_ms", transfer.startMs)
            .put("duration_ms", 5000).put("size", size).put("mime", "video/mp4").put("sha256", transfer.hash)
        val begin = Status.read(result(route(room, "/uploads").header("Idempotency-Key", transfer.key)
            .post(body(payload)).build()))
        if (begin.state == "ready") return begin
        val path = "/uploads/${requireNotNull(begin.upload)}"
        fun offset(): Long = http.newCall(route(room, path).head().build()).execute().use { r ->
            if (!r.isSuccessful) throw HttpFailure(r.code)
            require(r.header("Upload-Length")?.toLongOrNull() == size) { "The upload length changed." }
            requireNotNull(r.header("Upload-Offset")?.toLongOrNull()?.takeIf { it in 0..size })
        }
        RandomAccessFile(transfer.file, "r").use { file ->
            var sent = offset()
            var conflicts = 0
            progress(sent, size)
            while (sent < size) {
                check()
                file.seek(sent)
                val bytes = ByteArray(minOf(512 * 1024L, size - sent).toInt())
                file.readFully(bytes)
                val req = route(room, path).header("Upload-Offset", sent.toString())
                    .patch(bytes.toRequestBody("application/offset+octet-stream".toMediaType())).build()
                val next = http.newCall(req).execute().use { r ->
                    when {
                        r.code == 409 && conflicts++ < 3 -> null
                        !r.isSuccessful -> throw HttpFailure(r.code)
                        else -> r.header("Upload-Offset")?.toLongOrNull()
                    }
                }
                sent = if (next == sent + bytes.size) next else offset()
                progress(sent, size)
            }
        }
        check()
        return Status.read(result(route(room, "$path/complete").post(ByteArray(0).toRequestBody()).build()))
    }

    fun download(room: Room, status: Status, target: File) {
        require(status.state == "ready" && status.size in 1..33_554_432 && status.hash?.length == 64)
        val part = File(target.parentFile, "${target.name}.part")
        try {
            http.newCall(route(room, "/delivery").get().build()).execute().use { r ->
                if (!r.isSuccessful) throw HttpFailure(r.code)
                require(r.body!!.contentLength() == status.size) { "The delivery has an unexpected length." }
                r.body!!.byteStream().use { input -> part.outputStream().use { output ->
                    val buffer = ByteArray(32_768)
                    var left = status.size
                    while (left > 0) {
                        val n = input.read(buffer, 0, minOf(left, buffer.size.toLong()).toInt())
                        require(n > 0) { "Download interrupted." }
                        output.write(buffer, 0, n)
                        left -= n
                    }
                    require(input.read() == -1) { "Unexpected delivery bytes." }
                } }
            }
            require(digest(part) == status.hash) { "Delivery verification failed. Try again." }
            check(part.renameTo(target)) { "Could not save the verified excerpt." }
        } finally { part.delete() }
    }

    companion object {
        fun key() = UUID.randomUUID().toString()
        fun digest(file: File): String {
            val md = MessageDigest.getInstance("SHA-256")
            file.inputStream().use { source ->
                val buf = ByteArray(32_768)
                while (true) {
                    val n = source.read(buf)
                    if (n < 0) break
                    md.update(buf, 0, n)
                }
            }
            return md.digest().joinToString("") { "%02x".format(it) }
        }
    }
}
