# Apex Pulse account isolation review

Reviewed source for Android 1.0.10 (11). This is a local review. No deployed rules, production accounts, or provider settings were inspected.

## Before release

1. Disable the former shared guest account in Firebase Authentication, revoke its sessions, and review its data before any recovery. Earlier app versions contained shared credentials. Removing the fallback from this client cannot block older clients. Verify anonymous authentication is enabled if guest access is offered.
2. Review which fields belong in public profiles. The checked-in Firestore rules allow any signed-in user, including guests, to read a full users/{uid} document, trophies and matches. The public flag does not restrict that rule. Notification preferences and time zone are written to that document. Move private fields to an owner-only document with coordinated client and server changes before promising private profiles.
3. Test sign-out while offline and account changes on a shared phone. Push registration now checks the active UID and explicit sign-out attempts device deletion before losing authorization. If deletion cannot reach Firestore, an old device binding may remain. Server-side token ownership and revocation need verification.
4. Test Google account choice, cancellation, retry and rotation on an Android phone with the intended distribution build. Verify that notification icons, camera cutouts, keyboard and bottom navigation leave controls visible.

## Local data

The app waits for Firebase before mounting the account UI. A changed UID remounts the UI and clears shared account data. Unowned legacy keys are moved under ap_unassigned: on first launch. They stay on the device and have no automatic restore path. Do not assign them to an account without establishing ownership. A signed-out first workout can still carry into the subsequent sign-in. Local storage is shared by same-origin tabs. Concurrent accounts in multiple tabs and device-level access are outside this check.

The checked-in rules restrict workout logs, programs, quests, backups, devices, blocks and story metadata to the owner for reads. Storage rules restrict reel writes by UID. Signed-in users can read public reel objects. Private reel objects disallow direct client reads.

Run **node tools/check-account-isolation.mjs** to exercise legacy data handling, same-account retention, direct switch, sign-out, delayed workout replies and anonymous sign-in failure using in-memory mocks. This does not exercise live Firebase, native plugins or deployed permissions.
