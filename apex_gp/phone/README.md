# Apex GP phone controller

Connect the laptop and phone to the same private Wi-Fi. On Windows, double-click **Play Apex GP with Phone.cmd** in the project folder. Keep the launcher window open. It builds the phone-enabled game into a separate cache and opens the game on the laptop.

1. Open the **https** address shown under **Pair phone controller** in the laptop game. If several addresses appear, use the laptop's Wi-Fi address. The launcher also prints the addresses and six-digit code.
2. Enter the code on your phone. Choose Practice or Grand Prix on the laptop. Use automatic gears, or shift with E and Q on the laptop.
3. Hold the phone sideways with the screen facing you, as if gripping a steering wheel. Tap **Enable tilt & centre** and grant motion access if prompted. Keep it still until **Wheel ready** appears.
4. Rotate the wheel left or right. Hold **Accelerate** or **Brake** with your thumbs. The first 3 degrees either side of centre are neutral. At 48 degrees you reach the available steering limit. Steering Assist on the laptop reduces this limit as speed rises, with High giving the gentlest response. Tap the centre button again if your grip changes. **Touch** steering gives you a spring-centred slider if motion is unavailable.

For a touchscreen gamepad, select **Xbox-style** under **Controller mode** after pairing. The left thumbstick steers and springs to centre on release. Hold **A** for full throttle or **B** for full brake. For finer control, press or slide along **RT** (throttle) or **LT** (brake). The left edge applies 25% and the right end applies 100%. **Y** cycles the camera and **X** pauses or resumes. Switching modes clears held controls.

A new launcher session generates a temporary local HTTPS certificate. Your phone may show a certificate warning. The launcher prints the SHA-256 fingerprint for comparison with the browser's certificate details. If your browser requires a trusted certificate, set **APEX_PHONE_CERT** and **APEX_PHONE_KEY** to a trusted PEM certificate chain and matching private key before launching, and open the address covered by that certificate. Certificate generation uses OpenSSL (including the Git for Windows copy) or Python with cryptography installed.

If the address does not open, check that Windows allows Node.js on the private network, that both devices are on the same LAN and that the Wi-Fi permits devices to communicate. The default phone port is 8443. Set **APEX_PHONE_PORT** before launch to select a different port.

The controller sends its current steering and pedal state about 30 times per second. The game drops input older than 300 ms at the next rendered frame. A disconnected phone releases control back to the laptop. Another phone can pair after four seconds without input from the previous phone. While the controller is active, a gap in motion readings holds the last steering angle and the pedals still respond. Centre is set manually and kept across mode changes for the life of the page. Leaving the active page releases its controls. If you change your grip, tap the centre button to set a new neutral position.

In Xbox-style mode, wherever your thumb lands inside the stick is neutral for that drag. Rest your thumb first, then slide it sideways. Steering assist scales the available steering angle with car speed. Use High for the gentlest high-speed corrections, or Off for direct steering.

## Verification

After running the launcher build, run `node phone/smoke.mjs` from the game folder for the two-browser integration check. It starts its own relay on a free port. The test supplies synthetic motion to the phone UI and reads the vehicle state from the running game. The Vitest phone-input test covers stale input at the fixed-step command boundary. Telemetry device value 3 identifies the wireless phone.

## Netlify phone controller

Deploy the contents of `apex_gp/dist` to Netlify, or connect the package root as a repository with the included `netlify.toml`. Keep both devices on the same Wi-Fi. In the desktop game, open **Phone controller**, create a pairing link and send it privately to the phone. Open it in the phone browser, copy the reply back to the laptop and select **Connect phone**. Select Tilt, Touch slider or Xbox-style on the phone. For tilt, tap **Enable tilt & centre** while holding the phone in its neutral position.

The two browsers exchange input directly over WebRTC. The link and reply carry one session's connection details. Refreshing either page requires a new pairing. Wi-Fi networks that isolate devices and browsers that block local WebRTC connections can prevent pairing. This static mode has no internet relay. The original local launcher still supports PIN pairing.
