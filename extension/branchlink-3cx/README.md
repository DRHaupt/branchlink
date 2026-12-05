# BranchLink caller ID for 3CX (browser extension)

Opens BranchLink's **Call lookup** page with the caller's number when a call comes in on the 3CX web client. Works on the free 3CX plan: it needs no CRM integration, API or 3CX setting.

## How it detects a call

1. **Desktop notification (main method).** When 3CX shows its incoming-call notification, the extension reads the number from it. The notification is still shown as normal.
2. **Page text (backup).** It watches the 3CX web client for visible text such as "Incoming call" next to a phone number.
3. **Tab title (backup).** It checks the tab title for the same pattern.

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

## Requirements and limits

- The 3CX web client must be open in a tab (it can be in the background), and signed in.
- Allow notifications for the 3CX web client. Most reliable detection depends on them.
- If 3CX changes how its notifications or incoming-call panel are worded, detection can stop working. The **Recent calls detected** list in the settings shows what it has picked up, which helps when testing.
- Calls answered on a desk phone or the mobile app are detected only if the web client also shows the call.
- This reads what 3CX displays in your own browser. It doesn't change 3CX or call its servers. 3CX doesn't support it officially, so check that it's acceptable for your organisation.
