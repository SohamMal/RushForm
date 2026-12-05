// Simplified vehicle dynamics. Tune here; rendering must not own physics state.
export const VEHICLE = {
  mass: 790,
  maxPowerAccel: 12.0,       // m/s² at low speed, scaled down at high speed
  reverseAccel: 5,
  maxReverseSpeed: 8,
  maxBrake: 15.5,            // m/s²
  drag: 0.002,
  rollingResistance: 0.55,
  maxSteer: 0.34,            // radians at low speed
  wheelbase: 3.6,
  cornerStiffness: 10.5,
  axleGrip: 0.54, // fraction of static load on the rear axle
  lateralGrip: 16.5,         // approximate lateral acceleration limit, m/s²
  offroadGrip: 0.43,
  handbrakeGrip: 0.34,
  maxSpeed: 94,              // m/s, roughly 338 km/h
};

export function createVehicleState(position, yaw) {
  return { x: position.x, z: position.z, yaw, speed: 0, steer: 0, lateralVelocity: 0, yawRate: 0, longitudinalAccel: 0 };
}

export function stepVehicle(state, input, dt, onRoad = true) {
  const p = VEHICLE;
  const throttle = Math.max(0, Math.min(1, input.throttle || 0));
  const brake = Math.max(0, Math.min(1, input.brake || 0));
  const steerInput = Math.max(-1, Math.min(1, input.steer || 0));
  const handbrake = !!input.handbrake;

  const speedAbs = Math.abs(state.speed);
  const speedFactor = Math.max(0.22, 1 - speedAbs / (p.maxSpeed * 1.12));
  const grip = p.lateralGrip * (onRoad ? 1 : p.offroadGrip);
  // Express forces per unit mass. Downforce grows with airspeed; load
  // transfer shifts normal force rearward under power and forward on braking.
  const normal = 9.81 + Math.min(14, 0.0026 * speedAbs ** 2);
  const rearLoad = Math.max(0.35, Math.min(0.72,
    p.axleGrip + 0.32 * state.longitudinalAccel / (p.wheelbase * normal)));
  const frontCapacity = grip * normal / 9.81 * (1 - rearLoad);
  const rearCapacity = grip * normal / 9.81 * rearLoad;
  const rearAngle = Math.atan2(state.lateralVelocity + p.wheelbase * (1-p.axleGrip) * state.yawRate, Math.max(3,speedAbs));
  const cornerDemand = Math.min(1, Math.abs(rearAngle) * 13 + Math.abs(state.steer) * 2);
  const accel = throttle * Math.min(p.maxPowerAccel * speedFactor, rearCapacity * (0.82 - 0.65 * cornerDemand));
  // ABS reserves cornering capacity on each axle during trail braking.
  const frontBrake = Math.min(brake * p.maxBrake * 0.59, frontCapacity * 0.87);
  const rearBrake = Math.min(brake * p.maxBrake * 0.41, rearCapacity * 0.77);
  const resistance = p.drag * speedAbs * speedAbs + p.rollingResistance
    + (handbrake ? p.maxBrake * 0.45 : 0);
  const reverse = brake > 0 && state.speed <= 0 && !throttle && !handbrake;
  const deceleration = resistance + (reverse ? 0 : frontBrake + rearBrake);
  const coastSpeed = Math.sign(state.speed) * Math.max(0, speedAbs - deceleration * dt);
  state.speed = coastSpeed + (accel - (reverse ? brake * p.reverseAccel : 0)) * dt;
  state.speed = Math.max(-p.maxReverseSpeed, Math.min(p.maxSpeed, state.speed));

  state.longitudinalAccel += (accel - frontBrake - rearBrake - state.longitudinalAccel) * (1 - Math.exp(-8*dt));
  const steerLimit = Math.min(p.maxSteer, Math.atan(p.wheelbase * grip / (speedAbs * speedAbs + 1)) + 0.035);
  const targetSteer = -steerInput * steerLimit;
  state.steer += (targetSteer - state.steer) * Math.min(1, dt * (steerInput ? 3.2 : 6));

  // Body-frame lateral velocity is positive to the right, yaw is positive left.
  const frontArm = p.wheelbase * p.axleGrip;
  const rearArm = p.wheelbase - frontArm;
  const kinematicYaw = state.speed * Math.tan(state.steer) / p.wheelbase;
  if (state.speed < 5) {
    const blend = 1 - Math.exp(-12 * dt);
    state.yawRate += (kinematicYaw - state.yawRate) * blend;
    state.lateralVelocity += (-rearArm * kinematicYaw - state.lateralVelocity) * blend;
  } else {
    const frontSlip = state.steer + Math.atan2(state.lateralVelocity - frontArm * state.yawRate, state.speed);
    const rearSlip = Math.atan2(state.lateralVelocity + rearArm * state.yawRate, state.speed);
    const brakeUse = frontBrake / frontCapacity;
    const driveUse = accel / rearCapacity;
    const spareGrip = use => Math.sqrt(Math.max(0, 1 - Math.min(1, use) ** 2));
    const frontWheelForce = frontCapacity * spareGrip(brakeUse) * Math.tanh(p.cornerStiffness * frontSlip);
    const front = frontWheelForce * Math.cos(state.steer);
    state.speed -= frontWheelForce * Math.sin(state.steer) * dt;
    const rear = rearCapacity * spareGrip(Math.max(rearBrake / rearCapacity, driveUse))
      * (handbrake ? p.handbrakeGrip : 1) * Math.tanh(1.55 * p.cornerStiffness * rearSlip);
    state.yawRate += (frontArm * front - rearArm * rear) * dt / (frontArm * rearArm);
    state.lateralVelocity += (state.speed * state.yawRate - front - rear) * dt;
    state.speed -= state.yawRate * state.lateralVelocity * dt;
  }
  state.yaw += state.yawRate * dt;

  const forwardX = -Math.sin(state.yaw), forwardZ = -Math.cos(state.yaw);
  const rightX = Math.cos(state.yaw), rightZ = -Math.sin(state.yaw);
  state.x += (forwardX * state.speed + rightX * state.lateralVelocity) * dt;
  state.z += (forwardZ * state.speed + rightZ * state.lateralVelocity) * dt;

  if (!throttle && !brake && Math.abs(state.speed) < 0.05) {
    state.speed = 0;
    state.yawRate *= 0.92;
    state.lateralVelocity *= 0.85;
  }
}

// Approximate the car by an oriented footprint against the nearest wall.
export function resolveWall(state, near, offset) {
  const side = Math.sign(near.lateral);
  const nx = near.nx * side, nz = near.nz * side;
  const sin = Math.sin(state.yaw), cos = Math.cos(state.yaw);
  const forward = -sin * nx - cos * nz, right = cos * nx - sin * nz;
  const clearance = 0.2 + 3.25 * Math.abs(forward) + 2 * Math.abs(right);
  const overlap = Math.abs(near.lateral) + clearance - offset;
  if (overlap <= 0) return;
  state.x -= nx * overlap;
  state.z -= nz * overlap;
  const impact = Math.max(0, state.speed * forward + state.lateralVelocity * right);
  state.speed -= impact * forward;
  state.lateralVelocity -= impact * right;
  state.yawRate *= 0.85;
}
