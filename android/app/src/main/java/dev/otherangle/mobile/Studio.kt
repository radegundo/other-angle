package dev.otherangle.mobile

import android.app.Application
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.*
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.media3.common.util.UnstableApi
import kotlinx.coroutines.*
import java.io.DataInputStream
import java.io.File
import java.util.Base64

enum class Page { HOME, SOURCE, SEARCH, REVIEW, ROOM, REPLAY }

@UnstableApi
class Studio(application: Application) : AndroidViewModel(application) {
    val context = application
    private val prefs = context.getSharedPreferences("private-room", 0)
    private val files = File(context.noBackupFilesDir, "other-angle").apply { mkdirs() }
    private val api = RoomApi()
    var page by mutableStateOf(Page.HOME)
    var source by mutableStateOf<Recording?>(null)
    var startMs by mutableIntStateOf(0)
    var packet by mutableStateOf<ByteArray?>(null)
    var demoTarget by mutableStateOf<Uri?>(null)
    var recordings by mutableStateOf(emptyList<Recording>())
    var result by mutableStateOf<AudioMatch.Result?>(null)
    var hit by mutableStateOf<AudioMatch.Hit?>(null)
    var export by mutableStateOf<File?>(null)
    var delivered by mutableStateOf<File?>(null)
    var incomingInvite by mutableStateOf<String?>(null)
    var room by mutableStateOf<Room?>(null)
    var status by mutableStateOf<Status?>(null)
    var revision by mutableIntStateOf(1)
    var invite by mutableStateOf("")
    var server by mutableStateOf(prefs.getString("server", "") ?: "")
    var busy by mutableStateOf("")
    var info by mutableStateOf("")
    var error by mutableStateOf("")
    var transfer by mutableStateOf<Transfer?>(null)
    private var createKey = RoomApi.key()
    private var action: Job? = null

    init {
        files.listFiles()?.filter { it.name.startsWith("preview-") }?.forEach { it.delete() }
        try {
            val id = prefs.getString("id", null)
            if (id != null) {
                room = Room(server, id, prefs.getString("token", "")!!, prefs.getString("role", "guest")!!)
                invite = prefs.getString("invite", "")!!
                revision = prefs.getInt("rev", 1)
                packet = prefs.getString("packet", null)?.let { Base64.getDecoder().decode(it) }
                source = prefs.getString("source", null)?.let { Recording(Uri.parse(it), prefs.getString("sourceName", "My video")!!, prefs.getInt("duration", 5000)) }
                startMs = prefs.getInt("start", 0)
                val approved = File(files, "approved.mp4")
                val key = prefs.getString("transferKey", null)
                if (key != null && approved.isFile) {
                    transfer = Transfer(approved, prefs.getInt("transferStart", 0), prefs.getInt("transferRev", 1), prefs.getString("transferHash", "")!!, key)
                    export = approved
                }
                page = Page.ROOM
            }
        } catch (_: Exception) { clear() }
        releaseUnusedGrants(source?.uri?.takeIf { room?.role == "owner" })
    }

    private suspend fun save() {
        val r = room ?: return
        val edit = prefs.edit().putString("server", r.base).putString("id", r.id).putString("token", r.token)
            .putString("role", r.role).putString("invite", invite).putInt("rev", revision)
            .putString("source", source?.uri?.toString()).putString("sourceName", source?.name)
            .putInt("duration", source?.durationMs ?: 0).putInt("start", startMs)
            .putString("packet", packet?.let { Base64.getEncoder().encodeToString(it) })
            .putString("transferKey", transfer?.key).putString("transferHash", transfer?.hash)
            .putInt("transferStart", transfer?.startMs ?: 0).putInt("transferRev", transfer?.revision ?: 0)
        withContext(Dispatchers.IO) { check(edit.commit()) { "Could not save this room on the device." } }
    }

    private fun run(label: String, work: suspend () -> Unit) {
        if (action?.isActive == true) return
        error = ""; info = ""; busy = label
        action = viewModelScope.launch {
            try { work() }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = e.localizedMessage ?: "The operation could not finish." }
            finally { busy = "" }
        }
    }

    fun pauseWork() {
        action?.cancel()
        info = if (transfer != null) "Upload paused. Resume will check which bytes have arrived." else "Operation cancelled."
    }

    fun home() {
        if (page == Page.SOURCE && room != null) cancelEdit()
        page = Page.HOME
    }

    private fun releaseUnusedGrants(retain: Uri?) {
        val resolver = context.contentResolver
        resolver.persistedUriPermissions.filter { it.uri != retain && it.isReadPermission }.forEach {
            try { resolver.releasePersistableUriPermission(it.uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
            catch (_: SecurityException) { /* Already revoked by the document provider. */ }
        }
    }

    private fun retainRoomSource() {
        val uri = source?.uri?.takeIf { it.scheme == "content" } ?: return
        try { context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
        catch (_: SecurityException) { info = "This provider grants temporary access. Your original may need reopening after a restart." }
    }

    fun clear() {
        action?.cancel()
        room = null; status = null; invite = ""; transfer = null; export = null; delivered = null
        source = null; startMs = 0; packet = null; result = null; hit = null; recordings = emptyList()
        demoTarget = null; revision = 1; createKey = RoomApi.key(); page = Page.HOME; info = ""; error = ""
        prefs.edit().clear().putString("server", server).apply()
        files.listFiles()?.forEach { it.delete() }
        releaseUnusedGrants(null)
    }

    fun chooseSource(uri: Uri) = run("Opening recording…") {
        require(room == null) { "Finish the open room before selecting another source." }
        val media = withContext(Dispatchers.IO) { LocalMedia.inspect(context, uri) }
        demoTarget = null; source = media; startMs = 0; packet = null; result = null; hit = null; recordings = emptyList()
        createKey = RoomApi.key(); page = Page.SOURCE
    }
    fun reconnectSource(uri: Uri) = run("Checking the original recording…") {
        require(room?.role == "owner")
        val expected = requireNotNull(packet)
        val start = startMs
        val recording = withContext(Dispatchers.Default) {
            val scope = this
            val media = LocalMedia.inspect(context, uri)
            require(media.durationMs >= start + 5000) { "Choose the same recording used to open this room." }
            val decoded = LocalMedia.decode(context, uri, start, 5000) { scope.ensureActive() }
            require(AudioMatch.packet(decoded).contentEquals(expected)) { "This recording does not contain your original request at the saved start." }
            media
        }
        source = recording
        retainRoomSource()
        save()
        releaseUnusedGrants(uri)
        if (info.isEmpty()) info = "Original recording reconnected."
    }
    private suspend fun sample(name: String): Uri = withContext(Dispatchers.IO) {
        val id = context.resources.getIdentifier(name, "raw", context.packageName)
        require(id != 0) { "The sample recordings are missing from this build." }
        val output = File(files, "$name.mp4")
        context.resources.openRawResource(id).use { input -> output.outputStream().use { input.copyTo(it) } }
        Uri.fromFile(output)
    }
    fun demo(match: Boolean = false) = run("Opening Artemis I…") {
        val first = sample("launch_a")
        val b = sample("launch_b")
        val a = withContext(Dispatchers.IO) { LocalMedia.inspect(context, first).copy(name = CAMERA_A) }
        source = a; demoTarget = b; startMs = 0; packet = null
        recordings = emptyList(); result = null; hit = null; createKey = RoomApi.key(); page = Page.SOURCE
        if (match) {
            searchVideos(listOf(b))
            if (result?.verdict == AudioMatch.Verdict.FOUND) {
                hit = result?.options?.firstOrNull()
                if (hit != null) page = Page.REPLAY
            }
        }
    }
    fun cancelEdit() {
        val r = room ?: return
        if (r.role == "owner") {
            startMs = prefs.getInt("start", startMs)
            packet = prefs.getString("packet", null)?.let { Base64.getDecoder().decode(it) }
        }
        page = Page.ROOM
    }
    fun setStart(value: Int) {
        startMs = value.coerceIn(0, (source?.durationMs ?: 5000) - 5000)
        packet = null; result = null; hit = null; createKey = RoomApi.key()
    }

    private suspend fun make(): ByteArray {
        packet?.let { return it }
        val s = requireNotNull(source) { "Choose your recording first." }
        val start = startMs
        val built = withContext(Dispatchers.Default) {
            val scope = this
            AudioMatch.packet(LocalMedia.decode(context, s.uri, start, 5000) { scope.ensureActive() })
        }
        require(AudioMatch.usable(built)) { "This section is too quiet or steady. Choose another five seconds." }
        packet = built
        return built
    }
    fun compareLocal() = run("Preparing sound request…") { make(); page = Page.SEARCH }
    fun savePacket(uri: Uri) = run("Saving request…") {
        val bytes = make()
        withContext(Dispatchers.IO) { requireNotNull(context.contentResolver.openOutputStream(uri, "wt")).use { it.write(bytes) } }
        info = "Saved the 7,144-byte sound request."
    }
    fun importPacket(uri: Uri) = run("Opening request…") {
        val bytes = withContext(Dispatchers.IO) {
            requireNotNull(context.contentResolver.openInputStream(uri)).use {
                val data = ByteArray(AudioMatch.BYTES)
                DataInputStream(it).readFully(data)
                require(it.read() == -1) { "Unexpected request length." }
                AudioMatch.validate(data); data
            }
        }
        source = null; startMs = 0; packet = bytes; result = null; hit = null
        recordings = emptyList(); page = Page.SEARCH
    }
    fun search(uris: List<Uri>) = run("Checking recordings…") { searchVideos(uris) }
    fun searchDemo() = run("Opening Camera B…") {
        val clip = sample("launch_b")
        demoTarget = clip
        searchVideos(listOf(clip))
    }
    private suspend fun searchVideos(uris: List<Uri>) {
        require(uris.isNotEmpty())
        val choices = uris.distinct()
        require(choices.size <= 12) { "Choose up to 12 videos per search." }
        val bytes = make()
        val inputs = mutableListOf<Recording>()
        val options = mutableListOf<AudioMatch.Hit>()
        val skipped = mutableListOf<String>()
        for ((i, uri) in choices.withIndex()) {
            busy = "Checking recording ${i + 1} of ${choices.size}…"
            try {
                val (recording, matches) = withContext(Dispatchers.Default) {
                    val scope = this
                    val inspected = LocalMedia.inspect(context, uri)
                    val m = if (isSampleCamera(context,uri,"launch_b")) inspected.copy(name = CAMERA_B) else inspected
                    require(m.durationMs <= LocalMedia.SEARCH_LIMIT_MS) { "Choose recordings of five minutes or less." }
                    val pcm = LocalMedia.decode(context, uri, 0, m.durationMs) { scope.ensureActive() }
                    m to AudioMatch.candidates(bytes, pcm, inputs.size) { scope.ensureActive() }
                }
                inputs.add(recording); options.addAll(matches)
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { skipped.add("Video ${i + 1}: ${e.message ?: "Unreadable recording."}") }
        }
        require(inputs.isNotEmpty()) { skipped.joinToString("\n") }
        recordings = inputs; result = AudioMatch.decide(bytes, options); hit = null; export = null
        info = skipped.joinToString("\n"); page = Page.SEARCH
    }

    fun review(choice: AudioMatch.Hit) {
        hit = choice; export = null; page = Page.REVIEW; error = ""; info = ""
    }
    fun prepare() = run("Rendering five silent seconds…") {
        val selected = requireNotNull(hit)
        val temp = File.createTempFile("preview-", ".mp4", files)
        Excerpt.render(context, recordings[selected.source], selected.startMs, temp)
        export?.takeIf { it != transfer?.file }?.delete()
        export = temp; info = "Preview the exported five seconds before sharing."
    }
    fun saveExcerpt(uri: Uri) = run("Saving excerpt…") {
        val f = requireNotNull(export)
        withContext(Dispatchers.IO) { f.inputStream().use { src ->
            requireNotNull(context.contentResolver.openOutputStream(uri, "wt")).use { src.copyTo(it) }
        } }
        info = "Saved the silent five-second excerpt."
    }

    fun create() = run("Creating private room…") {
        val bytes = make()
        val r = room
        if (r != null) {
            require(r.role == "owner")
            val fresh = withContext(Dispatchers.IO) { api.revise(r, bytes, revision) }
            status = fresh; revision = fresh.rev
        } else {
            val new = withContext(Dispatchers.IO) { api.create(server, bytes, createKey) }
            room = new.room; server = new.room.base; invite = new.invite; status = new.status; revision = new.status.rev
            retainRoomSource()
        }
        save(); page = Page.ROOM
    }
    fun join(link: String) = run("Opening invitation…") {
        val r = Room.parse(link)
        require(room == null || room == r) { "Close the current room before opening another." }
        val (fresh, bytes) = withContext(Dispatchers.IO) { api.status(r) to api.fetch(r) }
        room = r; server = r.base; status = fresh; revision = bytes.second; packet = bytes.first
        source = null; result = null; hit = null; export = null; recordings = emptyList()
        save(); page = if (fresh.state == "waiting") Page.SEARCH else Page.ROOM
    }
    fun decline() = run("Declining request…") {
        val r = requireNotNull(room)
        status = withContext(Dispatchers.IO) { api.decline(r, revision) }; page = Page.ROOM
    }
    fun closeRoom() = run("Closing room…") {
        val r = requireNotNull(room)
        try { withContext(Dispatchers.IO) { api.close(r) } }
        catch (e: HttpFailure) { if (e.code != 404 && e.code != 410) throw e }
        clear()
    }

    suspend fun refresh(): Boolean {
        val r = room ?: return true
        if (busy.isNotEmpty()) return true
        try {
            val fresh = withContext(Dispatchers.IO) { api.status(r) }
            if (room != r || busy.isNotEmpty()) return true
            if (r.role == "guest" && (fresh.rev != revision || packet == null)) {
                val new = withContext(Dispatchers.IO) { api.fetch(r) }
                if (room != r || busy.isNotEmpty()) return true
                revision = new.second; packet = new.first; result = null; hit = null; export = null; transfer = null
                recordings = emptyList()
                if (page != Page.HOME) page = Page.SEARCH
                save()
                info = "The requester chose a different moment. Search your videos again."
            }
            status = fresh
            if (fresh.state == "ready" && r.role == "guest" && page != Page.HOME) page = Page.ROOM
            return true
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) {
            if (room == r && busy.isEmpty()) {
                if (e is HttpFailure && e.code in listOf(404, 410)) {
                    clear()
                    info = e.message.orEmpty()
                } else info = "Connection interrupted. Your room is saved."
            }
            return false
        }
    }

    fun approve() = run("Preparing approved transfer…") {
        val r = requireNotNull(room)
        require(r.role == "guest" && status?.state == "waiting")
        val snippet = requireNotNull(export)
        val chosen = requireNotNull(hit)
        val file = File(files, "approved.mp4")
        val t = withContext(Dispatchers.IO) {
            require(snippet.renameTo(file)) { "Cannot preserve the approved excerpt." }
            Transfer(file, chosen.startMs, revision, RoomApi.digest(file), RoomApi.key())
        }
        transfer = t; export = file; save(); page = Page.ROOM
        send(r, t)
    }
    fun retry() = run("Resuming approved transfer…") { send(requireNotNull(room), requireNotNull(transfer)) }
    private suspend fun send(r: Room, t: Transfer) {
        val scope = viewModelScope
        val fresh = withContext(Dispatchers.IO) {
            val worker = this
            api.upload(r, t, { sent, total ->
                scope.launch { busy = "Sending approved excerpt · ${100 * sent / total}%" }
            }, { worker.ensureActive() })
        }
        status = fresh; info = "The requester can now replay the approved angle."; save()
    }
    fun receive() = run("Verifying delivered excerpt…") {
        val r = requireNotNull(room)
        val s = requireNotNull(status)
        val ext = if (s.mime == "video/webm") "webm" else "mp4"
        val file = File(files, "delivery.$ext")
        withContext(Dispatchers.IO) { api.download(r, s, file) }
        delivered = file; page = Page.REPLAY
    }
}
