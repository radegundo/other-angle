package dev.otherangle.mobile

import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

/** Included only with -PangleLive=true and an explicit fixture plus loopback URL. */
class LiveRoomTest {
    @get:Rule val folder = TemporaryFolder()

    /** Check the unparsed status body, including optional fields the client ignores. */
    private fun assertPrivateStatus(owner: Room, guest: Room) {
        val probe = OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).build()
        for (room in listOf(owner, guest)) {
            val request = Request.Builder().url("${room.base}/api/rooms/${room.id}")
                .header("Authorization", "Bearer ${room.token}").build()
            probe.newCall(request).execute().use { response ->
                assertEquals(200, response.code)
                assertTrue(response.cacheControl.noStore)
                val body = requireNotNull(response.body).string()
                assertFalse("A status response included a capability", body.contains(owner.token) || body.contains(guest.token))
                val fields = JSONObject(body)
                assertFalse(fields.has("owner_token") || fields.has("guest_token"))
                assertEquals(room.role, fields.getString("role"))
            }
        }
    }

    @Test fun createReviseApproveVerifyAndWithdraw() {
        val url = requireNotNull(System.getProperty("angle.live.url")).toHttpUrl()
        require(url.host in setOf("127.0.0.1", "::1") && url.encodedPath == "/" && url.query == null &&
            url.fragment == null && url.username.isEmpty() && url.password.isEmpty()) { "Use a literal loopback server address." }
        val fixture = File(requireNotNull(System.getProperty("angle.live.clip")))
        require(fixture.isFile && fixture.length() in 1..33_554_432) { "Supply the five-second silent test MP4." }
        val packet = File(requireNotNull(System.getProperty("angle.vectors")), "seed.angle").readBytes()
        val api = RoomApi()
        val createKey = RoomApi.key()
        val first = api.create(url.toString(),packet,createKey)
        val owner = first.room
        var withdrawn = false
        try {
            val retry = api.create(url.toString(),packet,createKey)
            assertTrue(retry.room == owner && retry.invite == first.invite)
            assertFalse("Invite must never carry owner privilege", first.invite.contains(owner.token))
            val guest = Room.parse(first.invite)
            assertPrivateStatus(owner, guest)
            assertEquals("waiting",api.status(guest).state)
            val (received, rev) = api.fetch(guest)
            assertArrayEquals(packet,received)
            assertEquals(1,rev)
            assertEquals("declined",api.decline(guest,rev).state)
            val replacement = packet.clone().apply { this[100] = (this[100].toInt() xor 1).toByte() }
            val changed = api.revise(owner,replacement,rev)
            assertEquals(rev+1,changed.rev); assertEquals("waiting",changed.state)
            val (newPacket,newRev) = api.fetch(guest)
            assertArrayEquals(replacement,newPacket); assertEquals(changed.rev,newRev)
            val approved = Transfer(fixture,7340,newRev,RoomApi.digest(fixture),RoomApi.key())
            val stale = approved.copy(revision=rev, key=RoomApi.key())
            assertEquals(409,assertThrows(HttpFailure::class.java){ api.upload(guest,stale,{_,_->},{}) }.code)
            val sent = mutableListOf<Long>()
            val delivered = api.upload(guest,approved,{ bytes,_ -> sent.add(bytes) },{})
            assertEquals(0L,sent.first()); assertEquals(fixture.length(),sent.last())
            assertEquals("ready",delivered.state)
            val repeated = api.upload(guest,approved,{_,_->},{})
            assertTrue("Delivery must be stable on retry",delivered.delivery != null && repeated.delivery == delivered.delivery)
            assertPrivateStatus(owner, guest)
            val status = api.status(owner)
            assertEquals(approved.hash,status.hash)
            val target = File(folder.root,"received.mp4")
            api.download(owner,status,target)
            assertEquals(fixture.length(),target.length()); assertEquals(approved.hash,RoomApi.digest(target))
            assertEquals(403,assertThrows(HttpFailure::class.java){ api.download(guest,status,File(folder.root,"guest.mp4")) }.code)
            api.close(guest)
            withdrawn=true
            for (r in listOf(owner,guest)) assertEquals(404,assertThrows(HttpFailure::class.java){api.status(r)}.code)
        } finally {
            if (!withdrawn) runCatching { api.close(owner) }
        }
    }
}
