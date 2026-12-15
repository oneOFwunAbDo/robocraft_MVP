package app.friday.incomingcall

import com.google.firebase.messaging.RemoteMessage
import expo.modules.notifications.service.ExpoFirebaseMessagingService

/**
 * Receives Friday's pushes before expo-notifications does. A call ({type: call.incoming}) rings
 * natively at once, so the phone rings even when the app was swiped away or its JavaScript
 * can't start; a cancel stops it. Everything else goes on to expo-notifications as before.
 */
class RingService : ExpoFirebaseMessagingService() {
  override fun onMessageReceived(remoteMessage: RemoteMessage) {
    val data = remoteMessage.data
    val id = data["callSessionId"]
    when {
      data["type"] == "call.incoming" && id != null ->
        Ringer.show(
          applicationContext,
          id,
          "Friday is calling",
          data["reason"]?.takeIf { it.isNotBlank() } ?: "Friday needs you for a moment.",
          RING_MS,
        )
      data["type"] == "call.cancel" && id != null -> Ringer.dismiss(applicationContext, id)
      else -> super.onMessageReceived(remoteMessage)
    }
  }

  private companion object {
    /** A little longer than core rings for (RING_TIMEOUT_S, 30s), like the app's own ring. */
    const val RING_MS = 35_000L
  }
}
