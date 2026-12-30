package dev.otherangle.mobile

import android.content.Intent
import android.net.Uri
import androidx.media3.common.util.UnstableApi
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@UnstableApi
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class RoomLifecycleTest {
    @Test fun activeOwnerRetainsOnlySourceAcrossHomeAndReleasesItOnExit() {
        val app = RuntimeEnvironment.getApplication()
        val resolver = app.contentResolver
        val source = Uri.parse("content://documents/document/owner")
        val unrelated = Uri.parse("content://documents/document/old-selection")
        val read = Intent.FLAG_GRANT_READ_URI_PERMISSION
        resolver.takePersistableUriPermission(source, read)
        resolver.takePersistableUriPermission(unrelated, read)
        val prefs = app.getSharedPreferences("private-room", 0)
        prefs.edit().putString("server", "http://127.0.0.1").putString("id", "a".repeat(32))
            .putString("role", "owner").putString("token", "b".repeat(43)).putString("source", source.toString())
            .putInt("start", 2300).putInt("duration", 12_000).commit()
        val studio = Studio(app)
        assertEquals(Page.ROOM, studio.page)
        assertEquals(listOf(source), resolver.persistedUriPermissions.map { it.uri })
        studio.page = Page.SOURCE
        studio.setStart(4000)
        studio.home()
        assertEquals(Page.HOME, studio.page)
        assertEquals(2300, studio.startMs)
        assertNotNull(studio.room)
        assertEquals(listOf(source), resolver.persistedUriPermissions.map { it.uri })
        val restored = Studio(app)
        assertEquals(studio.room, restored.room)
        assertEquals(2300, restored.startMs)
        restored.clear()
        assertTrue(resolver.persistedUriPermissions.isEmpty())
        assertNull(Studio(app).room)
    }

    @Test fun guestRestorationDropsAllFormerDocumentGrants() {
        val app = RuntimeEnvironment.getApplication()
        val uri = Uri.parse("content://documents/document/guest")
        app.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        app.getSharedPreferences("private-room", 0).edit().putString("role", "guest")
            .putString("server", "http://127.0.0.1").putString("id", "a".repeat(32))
            .putString("token", "b".repeat(43)).commit()
        assertEquals("guest", Studio(app).room?.role)
        assertTrue(app.contentResolver.persistedUriPermissions.isEmpty())
    }
}
