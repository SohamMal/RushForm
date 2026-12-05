# Acceptance Tests

## Prototype manual tests
1. Start the local server and load the game. Confirm the circuit and car render.
2. Press W for 3 seconds. Confirm speed increases.
3. Release W. Confirm drag reduces speed.
4. Press S. Confirm braking reduces speed.
5. Press A and D while moving. Confirm the car turns in both directions.
6. Hold Space while moving. Confirm stronger speed loss.
7. Press C. Confirm camera mode changes.
8. Press R. Confirm car returns to start and speed resets.
9. Complete a lap across the start/finish line. Confirm lap counter and lap time update.
10. Drive off the road. Confirm the car slows compared with road driving.

## Regression checks for future work
- No console errors at load
- No NaN or infinite values in vehicle state
- No car teleportation during normal driving
- Reset remains reliable
- Lap detection does not trigger repeatedly while parked on the line
- Reverse back over the start/finish line, then drive forward across it. No lap should be counted and LAST/BEST stay unchanged.
- Rock back and forth over the line several times. The lap counter must not change.
- Wait about 30 seconds, press R, then complete a clean lap. The lap time must cover only the time since the reset, not the earlier session time.
- Camera does not invert or clip through the ground
- HUD remains readable at common desktop resolutions

## Driving controls
- From rest, accelerate with W and press A. The nose should turn left in chase view. Repeat from reset with D and verify a right turn.
- Hold S while driving forward. The car should brake to rest, then reverse with R displayed in the gear indicator. Reverse speed should stay below 29 km/h.
- Coast to rest on a level surface and confirm the car stays stationary. Repeat a coasting run with Space held and confirm a shorter stop.
- Hold C and verify a single camera change until the key is released and pressed again.

- In overhead view, compare short left and right taps at parking speed. In chase view, repeat at 60 km/h and verify the front wheels steer into each bend.
- Enter the same bend at the same speed twice. Brake before turn-in on one run and hold heavy braking into the bend on the other. Check for reduced initial steering response under heavy braking.
- Cross the start gantry, then check that the distance boards are readable approaching the marked bends.

- On dry asphalt initialize the vehicle at 15, 25 and 40 m/s. At 120 Hz hold full throttle and full steering for three seconds in each direction. Peak absolute body sideslip should stay below 8 degrees. Release both keys for two seconds and verify absolute yaw rate drops below 0.02 rad/s.
