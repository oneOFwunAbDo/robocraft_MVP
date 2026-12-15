package app.friday.incomingcall

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import io.github.expo.modules.v2.ExpoModule
import io.github.expo.modules.v2.JS
import io.github.expo.modules.v2.Module
import io.github.expo.modules.v2.react.androidContext
import io.github.expo.modules.v2.react.currentActivity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** The app's side of ringing (see [Ringer]), plus the lock-screen and permission helpers. */
@ExpoModule("FridayIncomingCall")
class IncomingCallModule : Module() {
  private val manager: NotificationManager
    get() = androidContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  @JS
  fun show(callSessionId: String, title: String, body: String, timeoutMs: Double) =
    Ringer.show(androidContext, callSessionId, title, body, timeoutMs.toLong())

  @JS
  fun dismiss(callSessionId: String) = Ringer.dismiss(androidContext, callSessionId)

  /** While a call rings or is live, the call screen may show over the lock screen. */
  @JS
  suspend fun setShowOverLockScreen(on: Boolean): Unit = withContext(Dispatchers.Main) {
    val activity = currentActivity ?: return@withContext
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      activity.setShowWhenLocked(on)
      activity.setTurnScreenOn(on)
    }
  }

  /** Android 14+ lets people turn off full-screen calls for an app; true when allowed. */
  @JS
  fun canRingFullScreen(): Boolean =
    if (Build.VERSION.SDK_INT >= 34) manager.canUseFullScreenIntent() else true

  @JS
  fun notificationsEnabled(): Boolean = NotificationManagerCompat.from(androidContext).areNotificationsEnabled()

  @JS
  fun openFullScreenSettings() {
    val ctx = androidContext
    val intent = if (Build.VERSION.SDK_INT >= 34) {
      Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:${ctx.packageName}"))
    } else {
      Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
    }
    ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
  }
}
