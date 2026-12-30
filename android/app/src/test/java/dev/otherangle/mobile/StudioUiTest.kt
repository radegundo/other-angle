package dev.otherangle.mobile

import android.graphics.Bitmap
import android.graphics.Canvas
import java.io.File
import androidx.lifecycle.ViewModelProvider
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.Assert.assertNotNull
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.media3.common.util.UnstableApi
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@UnstableApi
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w390dp-h844dp-port")
class StudioUiTest {
    @get:Rule val ui = createAndroidComposeRule<MainActivity>()

    @Test fun roomBackAndResumeKeepWithdrawalWithinReach() {
        MockWebServer().use { server ->
            server.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest) = MockResponse().setBody("""{"state":"waiting","revision":1}""")
            }
            server.start()
            val studio = ViewModelProvider(ui.activity)[Studio::class.java]
            ui.runOnIdle {
                studio.packet = ByteArray(AudioMatch.BYTES)
                studio.room = Room(server.url("/").toString().trimEnd('/'), "a".repeat(32), "b".repeat(43), "guest")
                studio.page = Page.ROOM
            }
            ui.onNodeWithContentDescription("Go back").performClick()
            ui.onNodeWithText("Withdraw room for both people").assertHasClickAction()
            ui.onNodeWithText("Resume private room").performClick()
            ui.onNodeWithText("Requested angle").assertExists()
            ui.onNodeWithText("Return to home").performScrollTo().performClick()
            ui.onNodeWithText("Withdraw room for both people").assertHasClickAction()
            ui.runOnIdle { assertNotNull(studio.room); studio.clear() }
        }
    }

    @Test fun homeExposesOfflineAndRemoteEntryPoints() {
        ui.onNodeWithText("Choose my video").assertIsDisplayed()
        ui.runOnIdle {
            val root = ui.activity.window.decorView
            val bitmap = Bitmap.createBitmap(root.width,root.height,Bitmap.Config.ARGB_8888)
            root.draw(Canvas(bitmap))
            val output = File("build/reports/other-angle-home.png")
            requireNotNull(output.parentFile).mkdirs()
            output.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG,100,it) }
            bitmap.recycle()
        }
        ui.onNodeWithText("Try the two-camera demo").assertIsDisplayed()
        ui.onNodeWithText("Join with an invite link").performScrollTo().assertIsDisplayed()
        ui.onNodeWithText("Open an offline .angle file").assertExists()
    }
}
