# Park AI Calculation Engine (Android, experimental v0.47.2)

Optional Android 8+ app. Start the engine in the app before loading your park, then return to OpenRCT2. An ongoing foreground-service notification has a Stop action. It listens only on 127.0.0.1:47847. No park files, account, cloud, external network endpoints, or permissions beyond local socket/foreground-service/notification permissions. Android may still stop the app; the game must fall back locally. Android's loopback interface is shared with other apps; this pilot is not a trusted security boundary and accepts only bounded numeric jobs. No result can directly execute game actions.

Test APK signed with an ephemeral CI test key; uninstall before installing a future CI build signed with a different key. No Play Store publication. Build: Android SDK 35, build-tools 35.0.0, JDK 17; run bash build-apk.sh. Test APK in build/. A new branch workflow builds and verifies the signature.
