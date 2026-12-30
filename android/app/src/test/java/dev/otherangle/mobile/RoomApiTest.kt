package dev.otherangle.mobile

import okhttp3.mockwebserver.*
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.util.concurrent.TimeUnit

class RoomApiTest {
    @get:Rule val folder = TemporaryFolder()
    private val id = "a".repeat(32)
    private val token = "b".repeat(43)
    private val upload = "c".repeat(32)
    private fun body(state: String) = JSONObject().put("revision",1).put("state",state).put("upload_id",upload).toString()
    private fun response(body: String) = MockResponse().setBody(body)
    @Test fun pasteRecoversOriginAndRejectsCredentialBearingUrl() {
        val raw = "https://example.test:8443/#join=$id.$token"
        val room = Room.parse(raw)
        assertEquals(raw, room.invite()); assertEquals("guest",room.role)
        assertThrows(IllegalArgumentException::class.java) { Room.parse(raw.replace("https://", "https://name@")) }
        assertThrows(IllegalStateException::class.java) { Room.parse("https://example.test/#join=$id.wrong") }
    }
    @Test fun credentialsStayOutOfOrdinaryResponsesErrorsAndDebugStrings() {
        MockWebServer().use { server ->
            server.start()
            val guestToken = "d".repeat(43)
            val endpoint = server.url("/").toString().trimEnd('/')
            val room = Room(endpoint, id, token, "owner")
            val api = RoomApi()
            val created = JSONObject(body("waiting")).put("id", id).put("owner_token", token).put("guest_token", guestToken)
            server.enqueue(response(created.toString()))
            val issued = api.create(endpoint, ByteArray(AudioMatch.BYTES), RoomApi.key())
            assertFalse(issued.toString().contains(token) || issued.toString().contains(guestToken))
            assertFalse(room.toString().contains(token))
            assertThrows(IllegalArgumentException::class.java) { room.invite() }
            val failures = listOf(
                response(JSONObject(body("waiting")).put("guest_token", guestToken).toString()),
                response(JSONObject(body("waiting")).put("debug", token).toString()),
                response(JSONObject(body("waiting")).put("revision", guestToken).toString()),
                response(JSONObject(body("waiting")).put("upload_id", "../$guestToken").toString()),
                response("invalid JSON $guestToken"),
                response(guestToken).setResponseCode(401)
            )
            for (bad in failures) {
                server.enqueue(bad)
                val message = assertThrows(Exception::class.java) { api.status(room) }.message.orEmpty()
                assertFalse(message.contains(token) || message.contains(guestToken))
            }
        }
    }
    @Test fun resumesAtAcknowledgedByteAndReusesApprovalKey() {
        MockWebServer().use { server ->
            server.start()
            val room = Room(server.url("/").toString().trimEnd('/'),id,token,"guest")
            val file = folder.newFile()
            file.writeBytes(ByteArray(1500) { (it % 127).toByte() })
            val t = Transfer(file,2400,1,RoomApi.digest(file),"fixed-approved-key-one")
            server.enqueue(response(body("uploading")))
            server.enqueue(MockResponse().setHeader("Upload-Offset", 300).setHeader("Upload-Length", 1500))
            server.enqueue(MockResponse().setResponseCode(409))
            server.enqueue(MockResponse().setHeader("Upload-Offset", 700).setHeader("Upload-Length", 1500))
            server.enqueue(MockResponse().setResponseCode(204).setHeader("Upload-Offset",1500))
            server.enqueue(response(body("ready")))
            assertEquals("ready", RoomApi().upload(room,t,{_,_->},{ }).state)
            val calls = (1..6).map { server.takeRequest(2, TimeUnit.SECONDS)!! }
            assertEquals(listOf("POST","HEAD","PATCH","HEAD","PATCH","POST"), calls.map { it.method })
            assertTrue(calls.all { it.getHeader("Authorization") == "Bearer $token" })
            assertEquals(t.key,calls[0].getHeader("Idempotency-Key"))
            assertEquals(2400,JSONObject(calls[0].body.readUtf8()).getInt("start_ms"))
            assertEquals("700",calls[4].getHeader("Upload-Offset"))
            assertArrayEquals(file.readBytes().copyOfRange(700,1500), calls[4].body.readByteArray())
        }
    }
    @Test fun retryAfterLostChunkAcknowledgmentSendsOnlyRemainingBytes() {
        MockWebServer().use { server ->
            server.start()
            val room = Room(server.url("/").toString().trimEnd('/'),id,token,"guest")
            val file = folder.newFile().apply { writeBytes(ByteArray(700_000) { (it % 233).toByte() }) }
            val transfer = Transfer(file, 7340, 1, RoomApi.digest(file), "one-approval-reused")
            fun head(offset: Int) = MockResponse().setHeader("Upload-Offset",offset).setHeader("Upload-Length",file.length())
            server.enqueue(response(body("uploading"))); server.enqueue(head(0))
            server.enqueue(MockResponse().setResponseCode(503))
            val api = RoomApi()
            assertEquals(503,assertThrows(HttpFailure::class.java){ api.upload(room,transfer,{_,_->},{}) }.code)
            server.enqueue(response(body("uploading"))); server.enqueue(head(524_288))
            server.enqueue(MockResponse().setResponseCode(204).setHeader("Upload-Offset",700_000))
            server.enqueue(response(body("ready")))
            assertEquals("ready",api.upload(room,transfer,{_,_->},{}).state)
            val calls = (1..7).map { server.takeRequest(2,TimeUnit.SECONDS)!! }
            assertEquals(calls[0].getHeader("Idempotency-Key"), calls[3].getHeader("Idempotency-Key"))
            assertEquals("524288",calls[5].getHeader("Upload-Offset"))
            assertArrayEquals(file.readBytes().copyOfRange(524_288,700_000), calls[5].body.readByteArray())
        }
    }
    @Test fun redirectsNeverForwardTokensAndDeliveryHashIsChecked() {
        MockWebServer().use { a -> MockWebServer().use { other ->
            a.start(); other.start()
            val room = Room(a.url("/").toString().trimEnd('/'),id,token,"owner")
            a.enqueue(MockResponse().setResponseCode(302).setHeader("Location",other.url("/")))
            assertThrows(HttpFailure::class.java){ RoomApi().status(room) }
            assertEquals(0,other.requestCount)
            val target = java.io.File(folder.root,"approved.mp4")
            a.enqueue(response("abcd"))
            val s=Status("ready",1,upload,"done",4,"video/mp4","0".repeat(64),2400)
            assertThrows(IllegalArgumentException::class.java){RoomApi().download(room,s,target)}
            assertFalse(target.exists()); assertFalse(java.io.File(folder.root,"approved.mp4.part").exists())
        } }
    }
}
