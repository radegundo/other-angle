package dev.otherangle.mobile

import android.content.Intent
import android.net.Uri
import android.os.Looper
import androidx.lifecycle.ViewModelProvider
import androidx.media3.common.util.UnstableApi
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowDialog
import java.time.Duration

@UnstableApi
@RunWith(RobolectricTestRunner::class)
@Config(sdk=[34], qualifiers="w390dp-h844dp-port")
class InviteLaunchTest {
    @Test fun deepLinkShowsConfirmationAndMakesZeroRequests() {
        MockWebServer().use { server ->
            server.start()
            val invite = server.url("/").toString() + "#join=" + "a".repeat(32) + "." + "b".repeat(43)
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse("otherangle://join#" + Uri.encode(invite)))
            val controller = Robolectric.buildActivity(MainActivity::class.java,intent).setup()
            try {
                shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(600))
                assertTrue("An invitation confirmation must be visible", ShadowDialog.getLatestDialog()?.isShowing == true)
                assertNull(ViewModelProvider(controller.get())[Studio::class.java].room)
                assertEquals(0,server.requestCount)
            } finally { controller.pause().stop().destroy() }
        }
    }
}
