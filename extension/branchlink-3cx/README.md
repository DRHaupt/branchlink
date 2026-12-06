# BranchLink caller ID for 3CX (browser extension)

Opens BranchLink's **Call lookup** page with the caller's number when a call comes in on the 3CX web client. Works on the free 3CX plan: it needs no CRM integration, API or 3CX setting.

## How it detects a call

It reacts only to text that says a call is **incoming**, never to "Call ended" or "Missed", and only when an external number (10 or more digits) is shown.

1. **Notification.** When the 3CX page shows its incoming-call notification (the one with Answer and Decline), the extension reads the number from it. The notification itself is unchanged.
2. **Messages to and from 3CX's service worker.** It reads these for the same information.
3. **Incoming-call box on the page.** It watches for the box being added or shown. Anything already on screen when the page loads, such as call history, is ignored.
4. **Tab title.** It checks this too.

It ignores internal calls between extensions (fewer than 10 digits). Repeats of the same number within 30 seconds are also ignored. It only runs on the 3CX address you enter, and you grant that access when you save.

## Install (Chrome or Edge, each person once)

1. Copy this `branchlink-3cx` folder to the computer.
2. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the folder.
4. Click the extension's icon (pin it from the puzzle-piece menu) to open its settings:
   - **3CX web client address:** for example `https://yourcompany.3cx.ca`.
   - **BranchLink address:** for example `http://branchlink.yourcompany.local`.
5. Click **Save**, allow access to the 3CX address when asked, then reload the 3CX web client tab.
6. Click **Test with a sample call**. BranchLink should open on the Call lookup page.

To roll it out to many computers without Developer mode, package it and deploy it with Chrome or Edge group policy.

## If it doesn't open BranchLink

1. Open the extension settings. **Connection** should say "Connected to the 3CX web client". If it doesn't, the 3CX address doesn't exactly match the one in your browser bar (for example `https://1251.3cx.cloud`). Fix it, click **Save**, and reload the 3CX tab.
2. Tick **Record what the extension sees**, reload the 3CX tab, and take a test call from an outside number.
3. Click **Copy diagnostics** and send the result to whoever supports BranchLink. It shows what the extension saw and why it did or didn't open BranchLink.

If the log stays empty during a call, 3CX is showing its notification from its background service worker, where extensions can't read it. In that case detection relies on the incoming-call box in the 3CX tab, so keep that tab open.

## Requirements and limits

- The 3CX web client must be open in a tab (it can be in the background), and signed in.
- Allow notifications for the 3CX web client. Most reliable detection depends on them.
- If 3CX changes how its notifications or incoming-call panel are worded, detection can stop working. The **Recent calls detected** list in the settings shows what it has picked up, which helps when testing.
- Calls answered on a desk phone or the mobile app are detected only if the web client also shows the call.
- This reads what 3CX displays in your own browser. It doesn't change 3CX or call its servers. 3CX doesn't support it officially, so check that it's acceptable for your organisation.

## Notes for later

Field testing on 1251.3cx.cloud showed that 3CX's service worker sends the open web client tab a message for each call:

```json
{"type":"PUSH","data":{"notification":{"title":"Incoming call","body":"12506182520 Holding:+12506182520","icon":"assets/img/user.png","tag":"call-1099", ...}}}
```

"Call ended" uses the same shape and the same `tag`. Detection already works through this message ("worker-message" in diagnostics). A possible tightening is to parse this structure directly: the title must be exactly "Incoming call", the number is the first number in the body, and repeats are recognised by `tag` instead of the 30-second same-number window.
