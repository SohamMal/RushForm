import { bakeSky } from './render/track/skyBake';
import { bakeSun } from './render/track/sunBake';
import { MUMBAI_NIGHT } from './render/track/mumbaiNight';
import { stewardReport } from './ui/stewardReport';
import { SafetyCar } from './render/safetyCar';
import { IncidentView } from './render/incidentView';

import { Rain } from './render/rain';
import { PitCrew } from './render/pitCrew';
import { PitRadio } from './ui/pitRadio';
import { NameTags } from './ui/nameTags';
import { RoadStrip } from './ui/roadStrip';
import { tyreCardsHtml } from './ui/tyreCards';
import { StewardPopup } from './ui/stewardPopup';
import { ClipLibrary, ClipPlayer } from './audio/engineerClips';
import { EngineerVoice } from './audio/radioVoice';
import { lines as engineerLines, resetLines, surname } from './ui/engineerLines';
import { NO_STOP_PENALTY, NO_STOP_REASON, stopRequired, STOP_REQUIRED_OVER, type Slick } from './sim/race/stint';
import { trackMapSvg, trackLengthKm } from './ui/trackMeta';

import { ProximityRadar } from './ui/proximityRadar';
import { PracticeGhost } from './render/practiceGhost';
import { practiceBest, practiceBestKey, recordPracticeLap } from './ui/practiceBest';
import * as THREE from 'three';
import './ui/hud.css';
import './ui/normal.css';
import './ui/menus.css';
import './ui/worldTour.css';
import { isTourCity } from './ui/worldTour';
import { UiSound } from './audio/uiSound';
import { Flyover } from './ui/flyover';
import { onEnter } from './ui/enter';
import './ui/broadcast.css';
import { InputController } from './input/input';
import { CameraRig } from './render/cameras';
import { CarView } from './render/carView';
import { DEFAULT_LIVERY } from './render/car/materials';
import { CarEffects } from './render/effects';
import { ContactShadows } from './render/contactShadows';
import { RacingLineView } from './render/racingLineView';
import { LINE_MODES, loadLineMode, saveLineMode } from './render/racingLineModel';
import { CAMERA_LABEL, CAMERA_MODES, type CameraMode } from './render/cameras';
import { driverEye, exhaustOutlet } from './render/car/agp26Model';
import { SceneRig, specOverrides, type QualityPreset } from './render/scene';
import { DynamicResolution } from './render/dynamicResolution';
import { TrackView } from './render/trackView';
import { createProjection } from './sim/track/trackModel';
import { LobbyView } from './render/lobbyView';
import { createCommand, matchPreset } from './sim/commands';
import { SELECTABLE_TRACKS, createDefaultSimulation, trackName } from './sim/factory';
import { currentTrack, isComplete, newChampionship, recordRound, standings, type Championship } from './sim/race/championship';
import { progress } from './platform/progress';
import { SLOT_KEYS } from './sim/career/store';
import { CHAMP_KEY, loadChampionship, readTrack, saveChampionship, switchTrack, takePendingStart } from './ui/trackChoice';
import { CareerUi } from './ui/careerUi';
import { GridShow } from './ui/gridShow';
import { skipJuniors } from './ui/careerSkip';
import { finishLoader, prepareLoader } from './ui/loader';
import { activeChampionship, roundSettings } from './sim/career/career';
import { careerLapFraction, careerOpponents, careerPlayer, careerPlayerSpec, careerTeamSpecs, practiceTarget } from './sim/career/entrants';
import { NEUTRAL_SPEC } from './sim/vehicle/carSpec';
import { showPhonePanel } from './input/hostedPhone';
import { FixedStepLoop } from './sim/loop';
import { TestDriver } from './sim/testDriver';
import { createSnapshot, interpolateSnapshot } from './sim/world';
import { Hud, formatLap } from './ui/hud';
import { QuickRaceCard } from './ui/quickRaceCard';
import { Tips } from './ui/tips';
import { PauseDriving } from './ui/pauseDriving';
import { TelemetryOverlay } from './ui/telemetryOverlay';
import { estimateGrip } from './sim/gripEstimate';
import { AssistsMenu, LEVEL_SHORT, loadAssists } from './ui/assistsMenu';
import visuals from './content/visuals.json';
import { AudioEngine } from './audio/audioEngine';
import type { ListenerMode } from './audio/soundModel';
import { Race } from './sim/race/race';
import { AI_DRIVERS, PLAYER_DRIVER, TEAMS, teamNameOf, type Driver } from './sim/race/roster';
import { Podium } from './render/podium';
import { TRACK_META } from './ui/trackMeta';
import { FinishShow, playFanfare } from './ui/finishShow';
import { aiLapEstimate, countsInQualifying, entrants, gridOrder, qualifying, type QualiResult, type WeekendSettings } from './sim/race/weekend';
import { CAREER_OPEN, FORMATION_OPEN, MainMenu, Modal, RaceHud, creditsHtml, qualiTable, raceTable, standingsTable, shortTrackName } from './ui/raceUi';
import { AUTO_FLAG_KEY, AutoQualityProbe, OLD_AUTO_FLAG_KEY, QUALITY_KEY, isIntegratedGpu, needsAutoQuality } from './ui/autoQuality';
import type { VehicleSnapshot } from './sim/world';
import { isTouchDevice } from './input/mobileDrive';
import { PHONE_SHADOWS, phoneShadows } from './mobile/phoneShadows';
import { PhoneResolution } from './mobile/phoneResolution';
import { AutoRejoin } from './sim/autoRejoin';
import { RejoinCard } from './ui/rejoinCard';
import { MobileScreen } from './mobile/mobileScreen';
import { PhoneMenu, nextCity, nextCityLabel, phoneResultHtml, resultPicture } from './mobile/phoneMenu';
import './mobile/phoneMenu.css';
import { PHONE_CAR_DETAIL, joinParts, lightenScenery } from './mobile/phoneGraphics';
import { fitPhone, matchPhonePreset, phonePreset } from './mobile/phoneAssists';
import { CRAZYGAMES, initPlatform, platformLoaded, setPlaying } from './platform/crazygames';

type Mode = 'menu' | 'practice' | 'qualifying' | 'race';
/** Timed laps allowed in qualifying. */
const NO_YELLOW: readonly boolean[] = [false, false, false];
const QUALI_LAPS = 3;

const PRESET_ORDER: QualityPreset[] = ['low', 'medium', 'high'];
/** Phones and tablets: the touch layout (src/mobile) and the Low preset. Never true on a computer. */
const TOUCH = isTouchDevice();
/** Low draws one pixel per CSS pixel, which is blurry on a phone's dense screen. */
const PHONE_PIXELS = { pixelRatioCap: 2.25 };

function readQuality(): QualityPreset {
  const fromUrl = new URLSearchParams(location.search).get('quality');
  if (fromUrl && (PRESET_ORDER as string[]).includes(fromUrl)) return fromUrl as QualityPreset;
  if (!needsAutoQuality(location.search)) try {
    const v = localStorage.getItem(QUALITY_KEY);
    if (v && (PRESET_ORDER as string[]).includes(v)) return v as QualityPreset;
  } catch { /* storage unavailable */ }
  if (TOUCH) return 'low';
  return isIntegratedGpu(gpuName()) ? 'low' : 'medium';
}

/** The graphics chip the browser renders with; empty when it does not say. */
/** The context made to check for WebGL 2; gpuName() reads the graphics card from it and lets it go. */
let probe: WebGL2RenderingContext | null = null;
function gpuName(): string {
  const gl = probe;
  if (!gl) return '';
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return name;
}

async function boot(): Promise<void> {
  const assists = loadAssists(); // shared, mutated in place by the menu; the sim reads it every step
  if (TOUCH) fitPhone(assists);
  const trackId = readTrack(); // ?track= or the stored choice; changing track reloads the page
  document.getElementById('loading-stage')!.textContent = 'Preparing ' + trackName(trackId) + '…';
  prepareLoader(trackId);
  await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  const sim = createDefaultSimulation(assists, { hz: 500, telemetryHz: 100, telemetrySeconds: 600 }, undefined, trackId);
  const sub = document.querySelector('.hud-top-left .sub');
  if (sub) sub.textContent = trackName(trackId).toUpperCase();
  const timingPanel = document.querySelector<HTMLElement>('.lap-timing')!;
  const rearButton = document.querySelector<HTMLButtonElement>('#rear-view')!;
  let rearPointer: number | null = null;
  let lookingBack = false;
  rearButton.onpointerdown = event => {
    if (event.button !== 0 || rearPointer !== null) return;
    event.preventDefault();
    rearPointer = event.pointerId;
    rearButton.setPointerCapture(event.pointerId);
  };
  rearButton.onpointerup = rearButton.onpointercancel = rearButton.onlostpointercapture = event => {
    if (event.pointerId === rearPointer) rearPointer = null;
  };
  window.addEventListener('blur', () => { rearPointer = null; });
  const params = sim.vehicle.p;
  const quality = readQuality();
  probe?.getExtension('WEBGL_lose_context')?.loseContext(); probe = null; // the game makes its own

  const rig = new SceneRig(document.getElementById('game') as HTMLElement, quality, { ...(TOUCH && quality === 'low' ? { ...PHONE_PIXELS, ...(phoneShadows() ? PHONE_SHADOWS : {}) } : {}), ...specOverrides(location.search) }, sim.track.def.id);
  // Dynamic resolution (all presets): trims the render resolution while below ~57 FPS. ?dynres=0 turns it off.
  const dynres = new URLSearchParams(location.search).get('dynres') === '0' ? null
    : TOUCH ? new PhoneResolution((s) => rig.setDynamicScale(s)) : new DynamicResolution((s) => rig.setDynamicScale(s));
  const aniso = Math.min(8, rig.maxAnisotropy);
  const trackView = new TrackView(sim.track, aniso);
  if (TOUCH) lightenScenery(trackView.group);
  const cameraAt = createProjection();
  rig.scene.add(trackView.group);
  // Mumbai: the evening sky and the city's long shadows are drawn once, before the first frame (and again if the graphics card resets).
  const bakeEvening = sim.track.def.id === 'mumbai' && !MUMBAI_NIGHT ? () => {
    bakeSky(rig.renderer, rig.scene, rig.sky as THREE.Mesh, rig.sunDir, (rig.scene.fog as THREE.Fog).color);
    bakeSun(rig.renderer, trackView.group, sim.track, rig.sunDir, !rig.renderer.shadowMap.enabled);
  } : null;
  bakeEvening?.();
  // Monsoon circuits: the mirrored world for the wet road and the lake, and water thrown up by every car.
  const wet = trackView.wet, wetCars: { x: number; y: number; yaw: number; speed: number }[] = [];
  if (wet) rig.beforeScene = (r, s, c) => wet.render(r, s, c, rig.preset === 'low' ? 0.3 : rig.preset === 'medium' ? 0.42 : 0.5);
  const safetyCar = new SafetyCar();
  rig.scene.add(safetyCar.root);
  const incidentView = new IncidentView();
  rig.scene.add(incidentView.root);
  const rain = new Rain();
  rig.scene.add(rain.mesh);
  const crew = sim.track.pit ? new PitCrew(sim.track) : null;
  if (crew) rig.scene.add(crew.root);
  const car = new CarView(params, aniso);
  car.mergeShadows(); // a few shadow casters instead of ~65 per cascade (see CarView.mergeShadows)
  rig.scene.add(car.root);
  const ghost = new PracticeGhost('rushform.ghost.v1.' + trackId, () => {
    const material = new THREE.MeshBasicMaterial({ color: 0x89efff, transparent: true, opacity: 0.28, depthWrite: false });
    const model = car.shadowGeometry ? new THREE.Mesh(car.shadowGeometry, material) : car.root.clone();
    model.traverse(node => {
      if (node instanceof THREE.Mesh) { node.material = material; node.castShadow = false; node.receiveShadow = false; }
    });
    rig.scene.add(model);
    return model;
  });
  const ghostButton = document.querySelector<HTMLButtonElement>('#practice-ghost')!;
  ghostButton.onclick = () => {
    ghost.enabled = !ghost.enabled;
    ghostButton.textContent = ghost.enabled ? 'Ghost on' : 'Ghost off';
    ghostButton.setAttribute('aria-pressed', String(ghost.enabled));
  };
  const lobby = new LobbyView(params, aniso, car);
  lobby.group.visible = false;
  rig.scene.add(lobby.group);
  // Soft contact shadow under every car (one instanced draw); AI roots are added as they are created.
  const contactShadows = new ContactShadows(params, 24), shadowRoots: THREE.Object3D[] = [car.root];
  rig.scene.add(contactShadows.mesh);
  const racingLine = new RacingLineView(sim.track, params, loadLineMode(), aniso);
  rig.scene.add(racingLine.mesh);
  const effects = new CarEffects(aniso, quality);
  rig.scene.add(effects.group);
  const visual = (visuals.cars as Record<string, { glb: string | null }>)[params.id];
  if (visual?.glb) void car.tryLoadGlb(`${import.meta.env.BASE_URL}${visual.glb}`);

  // Trackside camera poles every ~250 m, outside the barrier.
  const poles: THREE.Vector3[] = [];
  for (let s = 0; s < sim.track.length; s += 250) {
    const p = sim.track.poseAt(s, (s / 250) % 2 ? sim.track.def.barrierOffset + 6 : -(sim.track.def.barrierOffset + 6));
    poles.push(new THREE.Vector3(p.x, 9.5, -p.y)); // TV platform above the 4.2 m catch fence
  }
  const cameras = new CameraRig(rig.camera, poles, driverEye(params));
  cameras.close = TOUCH;
  // The chosen view is kept between visits (before: every visit started in chase view).
  const CAMERA_KEY = 'rushform.camera.v1';
  try { const c = localStorage.getItem(CAMERA_KEY) as CameraMode | null; if (c && CAMERA_MODES.includes(c)) cameras.mode = c; } catch { /* default view */ }
  const input = new InputController(params.steering.maxRoadWheelAngle, params.wheelbase, estimateGrip(params));
  input.settings.steering = assists.steering;
  const hud = new Hud();
  const overlay = new TelemetryOverlay(document.body);
  const loop = new FixedStepLoop(sim.hz, 0.1);
  const cmd = createCommand();
  const circuitMap = document.createElement('div');
  circuitMap.className = 'rf-circuit-map';
  circuitMap.innerHTML = trackMapSvg(trackId);
  const outline = circuitMap.querySelector('path')!;
  const marker = circuitMap.querySelector('circle')!;
  marker.setAttribute('fill', '#fff');
  const controlMarker = marker.cloneNode(false) as SVGCircleElement;
  controlMarker.setAttribute('fill','#ffbe21');
  controlMarker.setAttribute('stroke','#171309');
  controlMarker.setAttribute('r','4');
  controlMarker.setAttribute('visibility','hidden');
  marker.before(controlMarker);
  document.body.appendChild(circuitMap);
  const mapLength = outline.getTotalLength();
  let nextMapTime = 0;
  const radar = new ProximityRadar();
  const nameTags = new NameTags();
  const roadStrip = new RoadStrip();
  const view = createSnapshot();
  const help = document.getElementById('help') as HTMLElement;
  const pausedEl = document.getElementById('paused') as HTMLElement;
  let paused = false;
  let menuPausedGame = false;
  const menu = new AssistsMenu(assists, () => { input.settings.steering = assists.steering; });
  const toggleMenu = (show: boolean) => {
    menu.setVisible(show);
    if (show) tips.used('assists');
    if (show && !paused) { menuPausedGame = true; setPaused(true); }
    if (!show && menuPausedGame) { menuPausedGame = false; setPaused(false); }
  };
  let autopilot: TestDriver | null = null;

  // Sound: browsers allow audio only after a user gesture, so start (or resume) on one.
  const audio = new AudioEngine();
  const startAudio = () => {
    audio.start().then(() => clipsLoaded.then((ok) => { if (ok && audio.context) void clipLibrary.preload(audio.context); }))
      .catch((e: unknown) => console.warn('Audio unavailable:', e));
  };
  window.addEventListener('keydown', startAudio);
  window.addEventListener('pointerdown', startAudio);
  window.addEventListener('touchend', startAudio); // an iPhone counts a finished tap only, also after a call or another app
  // Menu sound. Buttons are caught on the way down, before a click redraws the screen.
  const uiSound = new UiSound(audio);
  onEnter(() => uiSound.cue('whoosh'));
  document.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('button') : null;
    if (!b?.closest('.overlay, .grid-show, .finish-show')) return;
    uiSound.cue(b.matches('[data-tyre]') ? 'gun' : b.matches('.sm-go[data-act="start"], [data-act="hero"]') ? 'rev' : 'click');
  }, true);
  await initPlatform((muted) => audio.setPlatformMuted(muted), [SLOT_KEYS, [CHAMP_KEY], ...SELECTABLE_TRACKS.map((id) => [practiceBestKey(id)])]);
  const carPos = new THREE.Vector3(), camLocal = new THREE.Vector3();
  let lastListenDist = -1, radialSpeed = 0; // -1: no previous frame (after a teleport or camera switch)

  /** CPU time of the last frame, split (ms). Read by the performance profile (e2e/perf.spec.ts). */
  const frameCpu = { simMs: 0, renderMs: 0, totalMs: 0, steps: 0 };
  // No saved choice: check while driving that the preset keeps up (see ui/autoQuality.ts).
  let pendingQuality: QualityPreset | null = null; // decided mid-session; applies on the next load
  const autoProbe = quality !== 'low' && needsAutoQuality(location.search) ? new AutoQualityProbe(quality, (p) => {
    try {
      localStorage.setItem(QUALITY_KEY, p);
      localStorage.setItem(AUTO_FLAG_KEY, `${quality}->${p}`);
      localStorage.removeItem(OLD_AUTO_FLAG_KEY);
    } catch { /* storage unavailable */ }
    if (p === quality) return;
    pendingQuality = p;
    hud.showFlash(`STUTTER DETECTED · PRESS G FOR ${p.toUpperCase()} GRAPHICS`, 5);
  }) : null;
  // ---------------------------------------------------------------- race weekend
  let mode: Mode = 'menu';
  let race: Race | null = null;
  let weekend: WeekendSettings | null = null;
  let seed = 1;
  let qualiFrom = 0;
  let raceStartedAt = 0;
  let lapDeletedShown = false;
  let quali: QualiResult[] | null = null;
  let lastOrder: number[] = [];
  let lastPos = 0, posFlashAt = -Infinity;
  const phoneMenu = input.mobile ? new PhoneMenu(trackId) : null;
  const mainMenu: MainMenu = phoneMenu ?? new MainMenu(trackId);
  let championship: Championship | null = loadChampionship();
  /** True while the current weekend is a championship round (its result counts). */
  let champRound = false;
  let scoredRace: Race | null = null;
  /** Career mode: the round being raced counts for the saved career (see ui/careerUi.ts, sim/career). */
  let careerRound = false;
  const careerUi = new CareerUi((() => { try { void localStorage; return progress; } catch { return null; } })());
  const weekendDrivers = (opponents:number) => careerRound && careerUi.career ? careerOpponents(careerUi.career, opponents)
    : champRound && championship?.pairedTeams ? AI_DRIVERS.slice(0,opponents) : entrants(opponents);
  mainMenu.championship = championship;
  mainMenu.careerInfo = () => {
    const c = careerUi.career;
    return c ? { season: c.season, stage: c.stage, round: c.championship?.round, next: careerUi.nextTrack() } : null;
  };
  mainMenu.soundOn = () => !audio.settings.muted;
  mainMenu.onSound = () => { audio.toggleMute(); };
  mainMenu.refresh(); // the constructor drew it without these
  const modal = new Modal();
  const quickCard = new QuickRaceCard();
  const tips = new Tips();
  const raceHud = new RaceHud();
  const aiViews = new Map<string, CarView>();
  const aiSnap: VehicleSnapshot = createSnapshot();
  /** Menus and result screens freeze the simulation without showing the pause box. */
  const guide = document.querySelector<HTMLDialogElement>('#driver-guide')!;
  function openGuide(): void {
    const gamepad = Array.from(navigator.getGamepads?.() ?? []).some(Boolean);
    const bindings = gamepad ? ['Right trigger', 'Left trigger', 'Left stick', 'Start']
      : ['W or ↑', 'S or ↓', 'A / D or ← / →', CRAZYGAMES ? 'P' : 'P or Esc'];
    const list = document.getElementById('guide-bindings')!;
    list.replaceChildren();
    ['Accelerate', 'Brake', 'Steer', 'Pause'].forEach((label, i) => {
      const action = document.createElement('dt'), control = document.createElement('dd');
      action.textContent = label;
      control.textContent = bindings[i];
      list.append(action, control);
    });
    document.getElementById('guide-help')!.textContent = gamepad
      ? 'More views, assists and the racing line: in the pause menu, or as tips while you drive.' : 'More views, assists and the racing line: in Pause (P), or as tips while you drive.';
    guide.showModal();
  }
  guide.addEventListener('keydown', event => event.stopPropagation());
  guide.addEventListener('keyup', event => event.stopPropagation());
  guide.addEventListener('close', () => {
    try { localStorage.setItem('rushform.v4.guideSeen', '1'); } catch { /* Storage unavailable. */ }
  });
  const blocked = () => mainMenu.visible || modal.visible || careerUi.visible;
  const aiView = (d: Driver): CarView => {
    // Keyed by team as well: between career seasons a driver can move and must be repainted.
    const key = d.code + ':' + d.team;
    let v = aiViews.get(key);
    if (!v) {
      v = new CarView(params, aniso, { template: car, livery: { team: TEAMS[d.team], number: d.number }, cockpit: false, liveryRes: 1024 });
      rig.scene.add(v.root);
      if (carLods) v.attachLods(carLods, car.shadowGeometry);
      if (TOUCH) v.dropFullModel();
      aiViews.set(key, v);
      shadowRoots.push(v.root);
    }
    return v;
  };
  // Opponent levels of detail: simplified once from the player's car, shared by every opponent.
  let carLods: Awaited<ReturnType<CarView['buildLods']>> | null = null;
  // ?lod=0 keeps every opponent on the full model (for matched performance comparisons).
  if (new URLSearchParams(location.search).get('lod') !== '0') car.buildLods().then((l) => { carLods = l; if (TOUCH) car.eachWheelPart(joinParts); for (const v of aiViews.values()) { v.attachLods(l, car.shadowGeometry); if (TOUCH) v.dropFullModel(); } })
    .catch((e: unknown) => console.warn('Car LODs unavailable, opponents use the full model:', e));
  /** Camera distance (m) beyond which an opponent drops to LOD1 / LOD2. */
  // Distances (m) at which opponents drop to LOD1 and LOD2. ?lodd=a,b overrides them for performance experiments.
  const lodOverride = new URLSearchParams(location.search).get('lodd')?.split(',').map(Number);
  const LOD_DIST = lodOverride?.length === 2 && lodOverride.every(Number.isFinite) ? lodOverride : [22, 70];
  const hideAiViews = () => { for (const v of aiViews.values()) v.root.visible = false; };

  const retireButton = pausedEl.querySelector<HTMLButtonElement>('button[data-pause="retire"]')!;
  /** Set while the practice of a career round is being driven. */
  let careerPractice: { target: number } | null = null;
  const quickButton = pausedEl.querySelector<HTMLButtonElement>('button[data-pause="quick"]')!;
  /** How the player drives: key names are shown to keyboard players only. */
  const inputKind = (): 'keyboard' | 'touch' | 'gamepad' => input.mobile ? 'touch' : input.source === 'keyboard' ? 'keyboard' : 'gamepad';
  const setCamera = (m: CameraMode, announce: boolean) => {
    cameras.mode = m;
    cameras.snap(); rig.resetMotion(); lastListenDist = -1;
    try { localStorage.setItem(CAMERA_KEY, m); } catch { /* this visit only */ }
    tips.used('camera');
    if (announce) hud.showFlash(`${CAMERA_LABEL[m].toUpperCase()} VIEW${inputKind() === 'keyboard' ? ' · C NEXT VIEW' : ''}`, 1.5);
  };
  const nextCamera = () => setCamera(CAMERA_MODES[(CAMERA_MODES.indexOf(cameras.mode) + 1) % CAMERA_MODES.length], true);
  const setLine = (m: (typeof LINE_MODES)[number]) => {
    racingLine.mode = m; saveLineMode(m);
    tips.used('line');
  };
  // Tip triggers: each tip appears at the moment its feature helps (rules on how often live in Tips).
  let tipDriveTime = 0, behindTime = 0, wasOffTrack = false;
  const offTrackTimes: number[] = [];
  const updateTips = (dt: number, frozen: boolean) => {
    const r = race;
    // In a race: not before 1.5 km (start and first corner), not on the last lap.
    const racing = mode === 'race' && !!r && r.started && r.phase === 'racing' && !r.player.finished && !r.player.retired
      && r.player.classDist > 1500 && r.lapOf(r.player) < r.config.laps;
    if (frozen || autopilot || !(mode === 'practice' || racing) || quickCard.visible || phone?.coaching) return;
    tipDriveTime += dt;
    if (sim.offTrack && !wasOffTrack) offTrackTimes.push(tipDriveTime);
    wasOffTrack = sim.offTrack;
    while (offTrackTimes.length && tipDriveTime - offTrackTimes[0] > 180) offTrackTimes.shift();
    if (tipDriveTime < 10) return;
    const kind = inputKind(), keys = kind === 'keyboard';
    if (r && racing && tips.wants('rear')) {
      // A car within 0.6 s behind for 3 s: the player is being attacked.
      const me = r.player, reach = Math.max(10, sim.vehicle.speed) * 0.6; // 0.6 s at our speed
      const close = r.cars.some((c) => c !== me && !c.retired && !c.finished && me.classDist - c.classDist > 0 && me.classDist - c.classDist < reach);
      behindTime = close ? behindTime + dt : 0;
      if (behindTime > 3 && tips.offer('rear', { key: 'V', title: 'Car close behind', sub: keys ? 'Hold V to look back' : 'Hold the Rear view button to look back' }, kind)) return;
    }
    const recent = (seconds: number) => offTrackTimes.filter((t) => tipDriveTime - t <= seconds).length;
    if (racingLine.mode === 'off' && recent(90) >= 2 && tips.wants('line')) {
      tips.offer('line', { key: 'L', title: 'Show the racing line', sub: 'Green: keep going · red: brake', action: kind === 'touch' ? { label: 'Show line', run: () => setLine('full') } : undefined }, kind);
    } else if (matchPreset(assists) !== 'easy' && recent(180) >= 3 && tips.wants('assists')) {
      tips.offer('assists', { key: 'O', title: 'Corners hard to hold?', sub: 'Assists can brake and catch slides for you',
        action: { label: 'Easy assists', run: () => { menu.preset('easy'); hud.showFlash('ASSISTS: EASY' + (keys ? ' · O TO CHANGE' : ''), 2); } } }, kind);
    } else if (racingLine.mode !== 'off' && recent(180) >= 3 && tips.wants('corner')) {
      // With the braking assist on High the car already brakes for every corner: what is left is turning in on time.
      const carBrakes = assists.braking === 'high';
      tips.offer('corner', carBrakes
        ? { key: 'A/D', title: 'Turn in a little earlier', sub: 'The car brakes for you: follow the arrows into the corner' }
        : { key: 'S', title: 'Brake where the line turns red', sub: 'Slow down first, then steer' }, kind);
      offTrackTimes.length = 0; // the second showing needs three new trips off
    } else if (sim.vehicle.speed > 200 / 3.6 && tips.wants('camera')) {
      tips.offer('camera', { key: 'C', title: 'Try another view', sub: keys ? 'Chase · TV pod · cockpit · trackside' : kind === 'touch' ? 'Tap for the next view' : 'Pause → Driving → Camera',
        action: kind === 'touch' ? { label: 'Next view', run: nextCamera } : undefined }, kind);
    }
  };
  const pauseDriving = new PauseDriving(pausedEl.querySelector<HTMLElement>('.pause-driving')!, () => ({
    camera: cameras.mode,
    cameras: CAMERA_MODES.map((id) => ({ id, label: CAMERA_LABEL[id].replace(/^./, (c) => c.toUpperCase()).replace('Tv', 'TV') })),
    assists: matchPreset(assists),
    line: racingLine.mode,
    lines: [{ id: 'off', label: 'Off' }, { id: 'corners', label: 'Corners' }, { id: 'full', label: 'Full' }],
    ghost: mode === 'practice' ? ghost.enabled : null,
    keys: inputKind() === 'keyboard',
  }), {
    camera: (id) => setCamera(id as CameraMode, false),
    assists: (p) => { menu.preset(p); tips.used('assists'); },
    customAssists: () => toggleMenu(true),
    line: (id) => setLine(id as (typeof LINE_MODES)[number]),
    ghost: (on) => { if (ghost.enabled !== on) ghostButton.click(); },
    shortcuts: () => help.classList.toggle('show'),
  });
  const setPaused = (requested: boolean) => {
    paused = requested || rig.contextLost;
    audio.setPaused(paused || blocked());
    pausedEl.classList.toggle('show', paused && !menu.visible && !blocked());
    phone?.setPaused(paused && !menu.visible && !blocked());
    retireButton.hidden = mode !== 'qualifying' && mode !== 'race';
    quickButton.hidden = mode !== 'practice' || !!careerPractice;
    if (paused) pauseDriving.render();
    if (paused) { quickCard.hide(); tips.hide(); }
    retireButton.textContent = 'Retire from session'; // drops an unconfirmed first click
  };
  // The browser can take the GPU context away (driver reset, memory pressure): pause until it is back.
  rig.onContextLost = () => {
    setPaused(true);
    hud.showFlash('GRAPHICS RESET BY THE BROWSER · RESTORING… (RELOAD THE PAGE IF IT DOES NOT COME BACK)', 30);
  };
  rig.onContextRestored = () => { bakeEvening?.(); hud.showFlash('GRAPHICS RESTORED · PRESS P TO RESUME', 4); };
  window.addEventListener('blur', () => setPaused(true));
  document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });

  const afterTeleport = () => {
    input.reset();
    loop.reset();
    cameras.snap();
    rig.resetMotion();
    lastListenDist = -1;
    effects.reset();
  };

  const setLobbyVisible = (active: boolean) => {
    lobby.group.visible = active;
    trackView.group.visible = !active;
    car.root.visible = !active;
    contactShadows.mesh.visible = !active;
    racingLine.mesh.visible = !active;
    effects.group.visible = !active;
    rig.setLobbyMode(active);
  };

  /** The player's car: the team's car in a career F1 round, the standard car everywhere else. */
  let paintedTeam: number | null = null;
  const applyPlayerCar = () => {
    const c = careerRound ? careerUi.career : null;
    sim.vehicle.carSpec = c ? careerPlayerSpec(c) : NEUTRAL_SPEC;
    // In a career F1 round the car wears the team's colours; everywhere else the standard paint.
    const team = c && c.stage === 'f1' ? c.player.team : null;
    if (team === paintedTeam) return;
    paintedTeam = team;
    car.setLivery(team === null ? DEFAULT_LIVERY : { team: TEAMS[team], number: PLAYER_DRIVER.number }, aniso);
  };
  const practiceBanner = document.createElement('div');
  practiceBanner.className = 'practice-banner';
  practiceBanner.hidden = true;
  document.body.appendChild(practiceBanner);
  const showMenu = () => {
    careerPractice = null; careerRound = false; applyPlayerCar();
    quickCard.hide(); tips.hide();
    sim.vehicle.slickGrip = 1;
    race = null; mode = 'menu';
    modal.hide();
    raceHud.hideAll();
    hideAiViews();
    sim.resetToGrid();
    afterTeleport();
    setLobbyVisible(true);
    mainMenu.setVisible(true);
    setPaused(false);
  };

  let autopilotUsedOnLap = false;
  const startPractice = () => {
    careerPractice = null; careerRound = false; applyPlayerCar();
    autopilotUsedOnLap = false;
    ghost.reset();
    sim.vehicle.slickGrip = 1;
    race = null; mode = 'practice';
    setLobbyVisible(false);
    mainMenu.setVisible(false); modal.hide();
    raceHud.hideAll();
    hideAiViews();
    sim.resetToGrid();
    afterTeleport();
    setPaused(false);
    if (!input.mobile) hud.showFlash(`PRACTICE · R = RESET TO GRID · ${CRAZYGAMES ? 'P = PAUSE' : 'ESC = MENU'}`, 2.5);
  };

  const clipLibrary = new ClipLibrary();
  const radio = new PitRadio(new EngineerVoice(audio, { clips: new ClipPlayer(audio, clipLibrary) }));
  // The recorded engineer: loads in the background; until it is there (or if it is missing) the browser's voice is used.
  const clipsLoaded = clipLibrary.load();
  const stewardPopup = new StewardPopup();
  let slick: Slick | undefined;
  /** A lap in this race beat the player's record on this circuit (shown on the finish card). */
  let newBest = false;
  const flyover = new Flyover(sim.track);
  const startRace = (w: WeekendSettings, order: number[], intro = true) => {
    quickCard.hide(); tips.hide();
    flyover.stop();
    cancelFinishShow();
    newBest = false;
    setLobbyVisible(false);
    mainMenu.setVisible(false); modal.hide();
    hideAiViews();
    stewardPopup.clear();
    const drivers = weekendDrivers(w.opponents);
    lastOrder = order;
    raceStartedAt = performance.now();
    resetLines();
    race = new Race({ startingSlick: slick, laps: w.laps, drivers, player: careerRound && careerUi.career ? careerPlayer(careerUi.career) : undefined, teamSpecs: careerRound && careerUi.career ? careerTeamSpecs(careerUi.career) : undefined, difficulty: w.difficulty, gridOrder: order, seed, trackId, incidents: 'normal', penalties: w.penalties, formationLap: FORMATION_OPEN && w.formation === true, pitApproach: !!input.mobile, lightPhysics: TOUCH }, sim);
    for (const c of race.cars) if (!c.isPlayer) aiView(c.driver).root.visible = true;
    mode = 'race';
    lastPos = race.player.position;
    race.onEvent = (e) => {
      if (!race) return;
      // After retiring the result is settled at once: no radio, popups or flashes.
      if (race.player.retired && e.type !== 'complete') return;
      if (e.type === 'control') { if (!e.car || e.car.isPlayer) radio.say(e.text, e.priority ?? 'urgent'); }
      else if (e.type === 'callout') {
        if (e.call === 'trackLimits') { if (e.car.isPlayer) radio.say(engineerLines.trackLimits(e.left ?? 0), 'urgent'); }
        else radio.say(engineerLines.incident(e.call, e.sector ?? 0, surname(e.car.driver.name)), 'normal');
      }
      else if (e.type === 'flag') radio.say(engineerLines.flag(e.flag, e.flag === 'yellow' ? Math.max(0, race.control.yellow.indexOf(true)) : undefined), 'urgent');
      else if (e.type === 'penalty') {
        const head = e.kind === 'time' ? `+${e.seconds} SECOND TIME PENALTY` : e.kind === 'drivethrough' ? 'DRIVE-THROUGH PENALTY' : `${e.seconds} SECOND STOP-GO PENALTY`;
        // Banners are for the player's own decisions; the others' penalties show in the results.
        if (e.car.isPlayer) stewardPopup.show('penalty', e.car, head, e.reason);
        if (e.car.isPlayer) radio.say(engineerLines.penalty(e.kind, e.seconds, e.reason), 'urgent');
      }
      else if (e.type === 'investigation' && e.car.isPlayer) stewardPopup.show('investigation', e.car, 'INCIDENT NOTED', e.reason);
      else if (e.type === 'warning' && e.car.isPlayer) stewardPopup.show('warning', e.car, e.reason.toUpperCase(), e.left + (e.left === 1 ? ' warning left before a penalty' : ' warnings left before a penalty'));
      else if (e.type === 'noaction' && e.cars.some((c) => c.isPlayer)) stewardPopup.show('noaction', e.cars.find((c) => c.isPlayer)!, 'RACING INCIDENT', e.cars[0].driver.code + ' and ' + e.cars[1].driver.code + ' · no further action');
      else if (e.type === 'served') {
        if (e.car.isPlayer) stewardPopup.show('served', e.car, e.kind === 'drivethrough' ? 'DRIVE-THROUGH SERVED' : 'STOP-GO SERVED');
        if (e.car.isPlayer) radio.say(engineerLines.served(e.kind), 'urgent');
      }
      else if (e.type === 'formation') {
        if (e.stage === 'start') { hud.showFlash('FORMATION LAP · ENTER TO SKIP', 4); radio.say(engineerLines.formationStart(), 'urgent'); }
        else if (e.stage === 'waiting') radio.say(engineerLines.formationWaiting(), 'normal');
        else if (e.stage === 'parking') { hud.showFlash('PARKING IN YOUR GRID SLOT', 2.5); radio.say(engineerLines.formationParking(), 'urgent'); }
        else {
          afterTeleport();
          radio.say(engineerLines.formationDone(), 'urgent');
          if (w.penalties !== 'off') hud.showFlash('WAIT FOR LIGHTS OUT · MOVING EARLY IS A PENALTY', 3.5);
        }
      }
      else if (e.type === 'lightsOut') { hud.showFlash('LIGHTS OUT · GO!', 1.5); radio.say(engineerLines.lightsOut(), 'chatter'); }
      else if (e.type === 'chequered') hud.showFlash(e.car.isPlayer ? 'CHEQUERED FLAG · FIRST ACROSS THE LINE' : `CHEQUERED FLAG · ${e.car.driver.name.toUpperCase()} TAKES THE FLAG`, 3);
      else if (e.type === 'complete' && champRound) scoreChampionshipRound(race);
      else if (e.type === 'complete' && careerRound) scoreCareerRound(race);
      else if (e.type === 'finish' && e.car.isPlayer) startFinishShow();
      else if (e.type === 'rejoin' && e.car.isPlayer) hud.showFlash('REJOINED', 1.2);
    };
    afterTeleport();
    setPaused(false);
    const warn = () => { if (w.penalties !== 'off') hud.showFlash('WAIT FOR LIGHTS OUT · MOVING EARLY IS A PENALTY', 3.5); };
    // Not for a restart or a formation lap, and not under browser automation (timed drives start at once).
    if (intro && race.phase !== 'formation' && !navigator.webdriver) {
      flyover.onEnd = () => { afterTeleport(); warn(); };
      flyover.start(sim.s, `${TRACK_META[trackId].country} · ${careerRound ? 'Career' : champRound ? 'Championship' : 'Grand Prix'}`, shortTrackName(trackId), [
        `${trackLengthKm(trackId)} km`, `${TRACK_META[trackId].turns} corners`, `${w.laps} laps`, `You start P${order.indexOf(0) + 1}`,
      ]);
    } else if (race.phase !== 'formation') warn();
  };

  const podium = new Podium(sim.track);
  rig.scene.add(podium.root);
  const finishEl = document.createElement('div');
  finishEl.className = 'finish-show';
  document.body.append(finishEl);
  const finishShow = new FinishShow(finishEl);
  /** Scene objects put away for the ceremony, to be brought back after it. */
  let hiddenForPodium: THREE.Object3D[] = [];
  const endPodium = () => {
    podium.hide();
    for (const o of hiddenForPodium) o.visible = true;
    hiddenForPodium = [];
    document.body.classList.remove('podium-mode');
    cameras.snap();
    rig.resetMotion();
  };
  const cancelFinishShow = () => { finishShow.cancel(); endPodium(); };
  const startFinishShow = () => {
    const r = race;
    if (!r) return;
    const position = r.classification().find((c) => c.car.isPlayer)!.position;
    r.coolDown();
    radio.say(position === 1 ? engineerLines.finishWin() : position <= 3 ? engineerLines.finishPodium() : position <= 10 ? engineerLines.finishPoints() : engineerLines.finishOther(), 'urgent');
    const row = r.classification().find((c) => c.car.isPlayer)!;
    const gained = lastOrder.indexOf(0) + 1 - position;
    finishShow.start(position, {
      podium: () => {
        const top = r.classification().slice(0, 3);
        podium.show(top.map((c) => ({ name: c.car.driver.name, team: c.car.driver.team, me: c.car.isPlayer })), `${TRACK_META[trackId].circuit} Grand Prix`.toUpperCase());
        finishShow.cards(top.map((c) => ({ position: c.position, name: c.car.driver.name, team: teamNameOf(c.car.driver), colour: TEAMS[c.car.driver.team].accent, me: c.car.isPlayer })));
        hiddenForPodium = [car.root, ...[...aiViews.values()].map((v) => v.root), safetyCar.root, incidentView.root, contactShadows.mesh, racingLine.mesh, effects.group].filter((o) => o.visible);
        document.body.classList.add('podium-mode');
        playFanfare(audio.context, audio.output);
      },
      results: () => { endPodium(); showRaceResults(); },
    }, {
      track: shortTrackName(trackId),
      stats: [
        [gained > 0 ? `+${gained}` : String(gained), gained < 0 ? 'places lost' : 'places gained'],
        [Number.isFinite(row.bestLap) ? formatLap(row.bestLap) : '–', newBest ? 'best lap · new record' : 'best lap'],
        [String(row.points), 'points'],
      ],
    });
  };

  /** A phone shows every race result in its own layout; World Tour's with the city behind and a doorway to the next one. */
  const phoneResult = (r: Race, retired = false) => phoneResultHtml({
    rows: r.classification(), laps: r.config.laps, track: trackId, startedAt: r.config.gridOrder.indexOf(0) + 1, provisional: r.phase !== 'complete' && !retired, newBest, retired,
    note: r.player.penalties.includes(NO_STOP_REASON) ? 'No pit stop' : undefined,
  });
  const PHONE_SHADE = 'linear-gradient(90deg,#090b0de8,#090b0d99)';
  const phoneResultActions = (again: () => void) => {
    const home = { label: 'Home', key: 'Escape', fn: () => { showMenu(); phoneMenu!.openHome(); } }, race = { label: 'Race again', key: 'Enter', fn: again };
    if (phoneMenu!.onTour && isTourCity(trackId)) {
      const city = nextCity(trackId);
      return [{ label: nextCityLabel(city), fn: () => { showMenu(); phoneMenu!.openTour(city); } }, home, race];
    }
    return [home, { label: 'New circuit', fn: () => { showMenu(); phoneMenu!.openCircuits(); } }, race];
  };
  const phonePicture = () => phoneMenu!.onTour && isTourCity(trackId) && !careerRound && !champRound ? resultPicture(trackId) : PHONE_SHADE;

  const showRaceResults = () => {
    if (!race || !weekend) return;
    const r = race;
    const title = () => r.phase === 'complete' ? 'RACE RESULT' : 'RACE RESULT · PROVISIONAL (cars still finishing)';
    // A single race ends with one obvious next step: race again, or start the championship (it saves between visits).
    const again = () => { if (weekend && scoredRace !== r) startRace(weekend, lastOrder, false); };
    const actions = phoneMenu ? phoneResultActions(again) : [
      { label: 'Main menu', key: 'Escape', fn: showMenu },
      { label: 'Start a championship', fn: () => { showMenu(); mainMenu.openSetup('championship'); } },
      { label: 'Race again ⏎', key: 'Enter', fn: again },
    ];
    const playerLine = () => {
      const me = r.classification().find((row) => row.car.isPlayer);
      if (!me || !r.player.finished || r.player.retired) return '';
      const from = r.config.gridOrder.indexOf(0) + 1, gained = from - me.position;
      const change = gained > 0 ? ` (+${gained})` : gained < 0 ? ` (${gained})` : '';
      const best = Number.isFinite(me.bestLap) ? ` Your best lap this race: <b>${formatLap(me.bestLap)}</b>.` : '';
      return `<p class="race-hint">You started <b>P${from}</b> and finished <b>P${me.position}</b>${change}.${best}</p>`;
    };
    const report = () => phoneMenu ? phoneResult(r) : (r.player.penalties.includes(NO_STOP_REASON) ? `<p>No pit stop: ${NO_STOP_PENALTY} s added to your race time.</p>` : '') + raceTable(r.classification(), r.config.laps) + playerLine() + stewardReport(r);
    const display = () => {
      // A career race has one way on, back to the career, even while slower cars are still finishing.
      const finalActions = careerRound ? [{ label: 'Continue career →', key: 'Enter', fn: () => finishCareerRound(r) }]
        : champRound && r.phase === 'complete' ? [{ label: phoneMenu ? 'Home' : 'Main menu', key: 'Escape', fn: showMenu },
        { label: 'Championship standings →', key: 'Enter', fn: () => finishChampionshipRound(r) }] : actions;
      modal.show(phoneMenu ? '' : title(), report(), finalActions, phoneMenu ? phonePicture() : undefined);
    };
    display();
    const tick = () => {
      if (race !== r || !modal.visible) return;
      if (r.phase === 'complete') { display(); return; }
      modal.setBody(report());
      setTimeout(tick, 500);
    };
    setTimeout(tick, 500);
  };

  const retireFromSession = () => {
    if (mode === 'qualifying') { setPaused(false); endQualifying(); return; }
    if (mode !== 'race' || !race || !weekend || race.player.finished) return;
    const r = race, w = weekend;
    r.retirePlayer();
    r.estimateResult(); // the rest of the field is classified at once
    raceHud.hideAll();
    stewardPopup.clear();
    scoreCareerRound(r); // a career retirement counts at once
    modal.show(phoneMenu ? '' : 'RETIRED (DNF) · RACE RESULT', phoneMenu ? phoneResult(r, true) : raceTable(r.classification(), r.config.laps) + stewardReport(r), careerRound
      ? [{ label: 'Continue career →', key: 'Enter', fn: () => finishCareerRound(r) }]
      : phoneMenu && !champRound ? phoneResultActions(() => startRace(w, lastOrder, false)) : [
      { label: 'Main menu', key: 'Escape', fn: showMenu },
      champRound ? { label: 'Championship standings →', key: 'Enter', fn: () => finishChampionshipRound(r) }
        : { label: 'Restart race', key: 'KeyR', fn: () => startRace(w, lastOrder, false) },
    ], phoneMenu ? phonePicture() : undefined);
    setPaused(false);
  };

  const startQualifying = (w: WeekendSettings) => {
    applyPlayerCar();
    cancelFinishShow();
    sim.vehicle.slickGrip = 1;
    race = null; mode = 'qualifying';
    quickCard.hide(); tips.hide();
    setLobbyVisible(false);
    mainMenu.setVisible(false); modal.hide();
    raceHud.hideAll();
    hideAiViews();
    // Out lap: start 600 m before the grid so the first timed lap begins at speed.
    sim.placeAt(-sim.track.def.gridOffset - 600, 0, true);
    qualiFrom = sim.timing.completedLaps.length;
    lapDeletedShown = false;
    afterTeleport();
    setPaused(false);
    weekend = w;
    hud.showFlash(`QUALIFYING · OUT LAP · ${QUALI_LAPS} TIMED LAPS`, 2.5);
  };

  const qualiBest = () => {
    let b = Number.NaN;
    for (const l of sim.timing.completedLaps.slice(qualiFrom)) if (countsInQualifying(l, weekend?.penalties) && !(l.time >= b)) b = l.time;
    return b;
  };

  const endQualifying = () => {
    if (!weekend) return;
    const w = weekend;
    quali = qualifying(weekendDrivers(w.opponents), w.difficulty, seed, qualiBest(), trackId, careerRound && careerUi.career ? careerLapFraction(careerUi.career) : undefined,
      careerRound && careerUi.career ? careerPlayer(careerUi.career) : undefined);
    const order = gridOrder('qualifying', weekendDrivers(w.opponents), w.difficulty, seed, quali);
    const me = quali.findIndex((q) => q.entry === 0) + 1;
    modal.show(`QUALIFYING RESULT · YOU ARE P${me}`, qualiTable(quali) + '<p>Your time is your best valid lap. AI times come from their measured lap pace at this difficulty.</p>', [
      careerRound ? { label: 'Back to career', key: 'Escape', fn: openCareer } : { label: 'Main menu', key: 'Escape', fn: showMenu },
      { label: careerRound ? 'To the grid ⏎' : 'Start race ⏎', key: 'Enter', fn: () => careerRound ? showGrid(w, order) : startRace(w, order) },
    ]);
  };

  const gridShow = new GridShow();
  const showGrid = (w: WeekendSettings, order: number[]) => {
    const c = careerUi.career;
    if (!c || !quali) { startRace(w, order); return; }
    modal.hide();
    mode = 'menu'; // the qualifying run is over; startRace takes it from here
    const drivers = weekendDrivers(w.opponents);
    const me = careerPlayer(c);
    const pole = quali[0]?.time ?? Number.NaN;
    const slots = order.map((entry, i) => {
      const d = entry === 0 ? me : drivers[entry - 1];
      const time = quali!.find((q) => q.entry === entry)?.time ?? Number.NaN;
      return {
        code: d.code, name: d.name, team: TEAMS[d.team], teamName: teamNameOf(d), number: d.number, me: entry === 0,
        time: !Number.isFinite(time) ? 'No time' : i === 0 ? formatLap(time) : `+${(time - pole).toFixed(3)}`,
      };
    });
    gridShow.show(`${trackName(trackId)} · ${c.stage === 'junior' ? 'Junior series' : `Season ${c.season}`}`, slots, () => startRace(w, order));
  };

  const driverByCode = new Map<string, Driver>([PLAYER_DRIVER, ...AI_DRIVERS].map((d) => [d.code, d]));
  const nameOf = (code: string) => driverByCode.get(code) ?? { name: code, team: 0 };

  const scoreChampionshipRound = (r: Race) => {
    if (!championship || !champRound || r.phase !== 'complete' || scoredRace === r || currentTrack(championship) !== r.config.trackId) return;
    scoredRace = r;
    championship = recordRound(championship,r.classification().map(row=>({code:row.car.driver.code,points:row.points})));
    saveChampionship(championship);
    mainMenu.championship = championship; mainMenu.refresh();
  };

  /** Career: record the finished round (once) with the player's steward penalties and lap pace. */
  const scoreCareerRound = (r: Race) => {
    const c = careerUi.career;
    if (!c || !careerRound || r.phase !== 'complete' || scoredRace === r || careerUi.nextTrack() !== r.config.trackId) return;
    scoredRace = r;
    const rows = r.classification();
    const best = rows.find((row) => row.car.isPlayer)?.bestLap ?? Number.NaN;
    try {
      careerUi.recordRace(rows.map((row) => ({ code: row.car.driver.code, points: row.points })), {
        penalties: r.stewards.forCar(r.player).map((p) => ({ kind: p.kind, seconds: p.seconds })),
        bestLapRatio: Number.isFinite(best) ? best / aiLapEstimate(trackId, 0.94) : undefined,
      });
    } catch (e) { console.warn('Career result not recorded:', e); }
  };
  const openCareer = () => {
    showMenu(); // ends the session behind the screen
    mainMenu.setVisible(false);
    careerUi.open();
  };
  const finishCareerRound = (r: Race) => {
    if (r.phase !== 'complete') r.estimateResult(); // cars still running are classified now
    scoreCareerRound(r);
    openCareer();
  };
  /** Career free practice: a flying lap in this round's car, with a target time to beat. */
  const startCareerPractice = () => {
    const c = careerUi.career;
    if (!c || careerUi.nextTrack() !== trackId) return;
    careerUi.close();
    careerRound = true; champRound = false;
    applyPlayerCar();
    careerPractice = { target: practiceTarget(c, trackId) };
    autopilotUsedOnLap = false;
    ghost.reset();
    sim.vehicle.slickGrip = 1;
    race = null; mode = 'practice';
    setLobbyVisible(false);
    mainMenu.setVisible(false); modal.hide();
    raceHud.hideAll();
    hideAiViews();
    sim.placeAt(-sim.track.def.gridOffset - 600, 0, true);
    afterTeleport();
    setPaused(false);
    practiceBanner.textContent = `PRACTICE · beat ${formatLap(careerPractice.target)} · Enter: back to the weekend`;
  };
  const backToWeekend = () => { openCareer(); careerUi.openWeekend(); };

  /** Race the career's next round: here if it is this circuit, otherwise reload on it. */
  const startCareerRound = () => {
    const c = careerUi.career, next = careerUi.nextTrack();
    if (!c || !next) return;
    if (next !== trackId) { switchTrack(next, 'career'); return; }
    careerUi.close();
    slick = undefined;
    champRound = false; careerRound = true;
    applyPlayerCar();
    weekend = { ...roundSettings(c) };
    seed = (Date.now() % 100000) + 1;
    mainMenu.setVisible(false);
    const w = weekend;
    const launch = (choice?: Slick) => {
      slick = choice;
      if (w.grid === 'qualifying') startQualifying(w);
      else startRace(w, gridOrder(w.grid, weekendDrivers(w.opponents), w.difficulty, seed));
    };
    if (!sim.track.pit) { launch(); return; }
    modal.show(`${trackName(trackId)} · Choose your tyres`, tyreCardsHtml(w.laps) + `<p>${stopRule(w.laps)}</p>`, [
        { label: 'Back', key: 'Escape', fn: () => { careerRound = false; careerUi.open(); } },
      ]);
      modal.el.querySelectorAll<HTMLButtonElement>('button[data-tyre]').forEach((card) => card.addEventListener('click', () => launch(card.dataset.tyre as Slick)));
      modal.el.querySelector<HTMLButtonElement>('button[data-tyre="medium"]')?.focus();
  };
  careerUi.onRace = startCareerRound;
  careerUi.onWeekend = () => {
    const next = careerUi.nextTrack();
    if (!next || next === trackId) return true;
    switchTrack(next, 'career');
    return false;
  };
  careerUi.onPractice = () => startCareerPractice();
  careerUi.onClose = showMenu;
  mainMenu.onCareer = () => { mainMenu.setVisible(false); careerUi.open(); };

  const finishChampionshipRound = (r: Race) => {
    scoreChampionshipRound(r);
    champRound = false;
    showChampionshipStandings();
  };

  const showChampionshipStandings = () => {
    if (!championship) return;
    const c = championship;
    const done = isComplete(c);
    const next = currentTrack(c);
    const me = standingsTable(c, nameOf);
    modal.show(done ? 'CHAMPIONSHIP · FINAL STANDINGS' : `CHAMPIONSHIP · AFTER ROUND ${c.round} OF ${c.calendar.length}`, me, done ? [
      { label: 'Main menu', key: 'Escape', fn: showMenu },
    ] : [
      { label: 'Main menu', key: 'Escape', fn: showMenu },
      { label: `Next round: ${trackName(next!)} ⏎`, key: 'Enter', fn: continueChampionship },
    ]);
  };

  /** Race the championship's next round: here if it is this circuit, otherwise reload on it. */
  const continueChampionship = () => {
    const next = championship && currentTrack(championship);
    if (!championship) return;
    if (!next) { mainMenu.setVisible(false); showChampionshipStandings(); return; }
    if (next !== trackId) { switchTrack(next, 'championship'); return; }
    startWeekend(championship.settings, true);
  };

  const stopRule = (laps: number) => stopRequired(laps)
    ? `You must pit at least once, or ${NO_STOP_PENALTY} s is added to your race time.`
    : `No stop is required (only races over ${STOP_REQUIRED_OVER} laps). Worn tyres lose grip sharply near the end of their life.`;

  const startWeekend = (w: WeekendSettings, inChampionship = false) => {
    careerRound = false;
    slick = undefined;
    champRound = inChampionship;
    weekend = { ...w };
    seed = (Date.now() % 100000) + 1;
    const launch = () => {
      if (w.grid === 'qualifying') startQualifying({ ...w });
      else startRace({ ...w }, gridOrder(w.grid, weekendDrivers(w.opponents), w.difficulty, seed));
    };
    if (!sim.track.pit) { launch(); return; } // no pit lane, no tyres to choose
    mainMenu.setVisible(false);
    modal.show('Choose your tyres', tyreCardsHtml(w.laps) + `<p>${stopRule(w.laps)}</p>`, [{ label: 'Back', key: 'Escape', fn: showMenu }]);
    modal.el.querySelectorAll<HTMLButtonElement>('button[data-tyre]').forEach((card) => card.addEventListener('click', () => {
      slick = card.dataset.tyre as Slick;
      launch();
    }));
    modal.el.querySelector<HTMLButtonElement>('button[data-tyre="medium"]')?.focus();
  };
  mainMenu.onGrandPrix = (w) => startWeekend(w);

  // Quick race: practice → racing in one step. No setup screen, no tyre choice, no qualifying lap:
  // the practice best lap on this circuit is the qualifying time.
  const QUICK = { laps: 3, opponents: 9, difficulty: 'medium' } as const;
  let quickSeed = 1;
  const quickGrid = () => {
    const drivers = entrants(QUICK.opponents);
    const best = practiceBest(trackId);
    const q = qualifying(drivers, QUICK.difficulty, quickSeed, Number.isFinite(best) ? best : Number.NaN, trackId);
    return { order: gridOrder('qualifying', drivers, QUICK.difficulty, quickSeed, q), slot: q.findIndex((r) => r.entry === 0) + 1, timed: Number.isFinite(best) };
  };
  const startQuickRace = () => {
    careerRound = false; champRound = false;
    weekend = { ...mainMenu.settings, ...QUICK, grid: 'qualifying', formation: false };
    seed = quickSeed;
    // Hards: the only slick that lasts the whole race, so a newcomer needs no pit stop (a medium is finished before the flag).
    slick = sim.track.pit ? 'hard' : undefined;
    startRace(weekend, quickGrid().order);
  };
  const offerQuickRace = () => {
    quickSeed = (Date.now() % 100000) + 1;
    const g = quickGrid();
    quickCard.show(g.timed ? `Your best lap counts as qualifying: you start <b>P${g.slot}</b>.` : 'No clean lap yet: you start at the back.', startQuickRace);
  };
  // Quick race: straight to the lights on this circuit with the saved settings, on hard tyres, no qualifying.
  mainMenu.onQuickRace = (w) => {
    careerRound = false; champRound = false;
    slick = sim.track.pit ? 'hard' : undefined; // as after practice: no stop needed
    weekend = { ...w, grid: w.grid === 'qualifying' ? 'random' : w.grid };
    seed = (Date.now() % 100000) + 1;
    startRace({ ...weekend }, gridOrder(weekend.grid, weekendDrivers(weekend.opponents), weekend.difficulty, seed));
  };
  mainMenu.onTrack = (id, then) => switchTrack(id, then);
  mainMenu.onTourStart = (id, what) => {
    if (id !== trackId) switchTrack(id, what);
    else if (what === 'practice') startPractice();
    else mainMenu.onQuickRace(mainMenu.settings);
  };
  mainMenu.onNewChampionship = (w, calendar) => {
    championship = newChampionship(w, calendar);
    saveChampionship(championship);
    mainMenu.championship = championship;
    continueChampionship();
  };
  mainMenu.onContinueChampionship = continueChampionship;
  // Phone pairing (hosted builds; the local launcher has its own panel): a button in the main and
  // pause menus, since hosts may cover a corner of the page with their own badge.
  if (document.getElementById('phone-panel')) {
    mainMenu.onPhone = showPhonePanel; mainMenu.refresh();
    const pb = pausedEl.querySelector<HTMLButtonElement>('button[data-pause="phone"]');
    if (pb) pb.hidden = false;
  }
  mainMenu.onCredits = () => {
    mainMenu.setVisible(false);
    modal.show('CREDITS', creditsHtml(), [{ label: 'Back', key: 'Escape', fn: () => { modal.hide(); mainMenu.setVisible(true); } }]);
  };
  mainMenu.onAbandonChampionship = () => {
    championship = null; saveChampionship(null);
    mainMenu.championship = null; mainMenu.refresh();
  };
  mainMenu.onPractice = startPractice;
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Enter' && mode === 'qualifying' && !blocked()) { e.preventDefault(); endQualifying(); }
    if (e.code === 'Enter' && !e.repeat && mode === 'practice' && quickCard.visible && !blocked() && !paused) { e.preventDefault(); startQuickRace(); }
    else if (e.code === 'Enter' && !e.repeat && mode === 'practice' && careerPractice && !blocked() && !paused) { e.preventDefault(); backToWeekend(); }
    if (e.code === 'Enter' && !e.repeat && finishShow.active && finishShow.time > 0.6 && !blocked() && !paused) { e.preventDefault(); finishShow.next(); }
    // Not on the key press that started the race: only once the lap has been running for a moment.
    if (e.code === 'Enter' && !e.repeat && race?.phase === 'formation' && !blocked() && performance.now() - raceStartedAt > 1500) { e.preventDefault(); race.skipFormation(); }
  });
  const press = (act: string) => pausedEl.querySelector<HTMLButtonElement>(`button[data-pause="${act}"]`)!.click();
  pausedEl.querySelectorAll<HTMLButtonElement>('button[data-pause]').forEach((b) => b.addEventListener('click', () => {
    const act = b.dataset.pause;
    if (act === 'resume') setPaused(false);
    else if (act === 'menu') showMenu();
    else if (act === 'retire') {
      // Two clicks, so a session is not thrown away by accident.
      if (retireButton.textContent === 'Confirm: retire (DNF)') retireFromSession();
      else retireButton.textContent = 'Confirm: retire (DNF)';
    }
    else if (act === 'guide') openGuide();
    else if (act === 'quick') { quickSeed = (Date.now() % 100000) + 1; startQuickRace(); }
    else if (act === 'phone') showPhonePanel();
    else if (act === 'restart') {
      if (mode === 'race' && weekend) startRace(weekend, lastOrder, false);
      else if (mode === 'qualifying' && weekend) startQualifying(weekend);
      else if (careerPractice) startCareerPractice();
      else startPractice();
    }
  }));

  /** Back on the road where the car is, facing the right way. False while cars are passing. */
  const rejoinHere = (): boolean => {
    if (race) { if (!race.started || !race.rejoin(race.player)) return false; }
    else {
      sim.placeAt(sim.s, 0, false); // the lap goes on but does not count
      hud.showFlash('BACK ON TRACK', 1.2);
    }
    ghost.reset();
    afterTeleport();
    autoRejoin.done();
    return true;
  };
  const autoRejoin = new AutoRejoin();
  const rejoinCard = TOUCH ? null : new RejoinCard(() => { rejoinHere(); }, () => autoRejoin.cancel());

  const phone = input.mobile ? new MobileScreen(input.mobile, {
    resume: () => setPaused(false),
    restart: () => press('restart'),
    leave: () => { if (mode === 'qualifying') retireFromSession(); else if (careerPractice) { setPaused(false); backToWeekend(); } else showMenu(); },
    fullScreen: !CRAZYGAMES, // a portal has its own full-screen button
    leaveLabel: () => mode === 'qualifying' ? 'End session' : careerPractice ? 'To weekend' : 'Leave',
    rejoin: () => { if (!rejoinHere()) hud.showFlash('CANNOT REJOIN · TRAFFIC', 1.2); },
    quickRace: () => { quickSeed = (Date.now() % 100000) + 1; startQuickRace(); },
    assists: () => matchPhonePreset(assists),
    setAssists: (p) => { menu.apply(phonePreset(p)); tips.used('assists'); },
    levels: () => assists,
    setLevel: (key, level) => { menu.setLevel(key, level); tips.used('assists'); },
    autoRejoin: () => menu.autoRejoin,
    setAutoRejoin: (on) => menu.setAutoRejoin(on),
    sound: () => ({ on: !audio.settings.muted, volume: audio.settings.volume }),
    toggleSound: () => { audio.toggleMute(); },
    stepVolume: (by) => { audio.nudgeVolume(by); },
    credits: () => mainMenu.onCredits(),
    camera: () => cameras.mode,
    setCamera: (id) => setCamera(id as CameraMode, false),
    line: () => racingLine.mode,
    setLine: (id) => setLine(id as (typeof LINE_MODES)[number]),
    confirmBox: () => {
      const stint = race?.player.stint;
      if (race && stint) radio.say(engineerLines.boxConfirm(race.lapOf(race.player), stint.next), 'urgent');
    },
  }) : null;

  if (phoneMenu && phone) {
    phoneMenu.onSettings = (open) => { if (open) phone.openSettings(); else phone.closeSettings(); };
    phoneMenu.careerPlace = () => {
      const c = careerUi.career, ch = c && activeChampionship(c);
      if (!ch || !ch.round) return null;
      const rows = standings(ch), at = rows.findIndex((row) => row.code === 'YOU');
      return at < 0 ? null : { place: at + 1, points: rows[at].points };
    };
    phoneMenu.onCareerDoor = (door) => {
      mainMenu.setVisible(false);
      careerUi.open(door === 'standings' ? 'standings' : 'home');
      // Straight to the race weekend, unless the career has something else to say first (a ban, offers, an interview).
      if (door === 'race') careerUi.el.querySelector<HTMLButtonElement>('.hub [data-act="race"]')?.click();
    };
  }

  const resetCar = () => {
    autopilotUsedOnLap = false;
    ghost.reset();
    if (race) {
      if (race.started && !race.rejoin(race.player)) hud.showFlash('CANNOT REJOIN · TRAFFIC', 1.2);
      else if (race.started) afterTeleport();
      return;
    }
    if (mode === 'qualifying' && weekend) { startQualifying(weekend); return; }
    sim.resetToGrid();
    input.reset();
    loop.reset();
    cameras.snap();
    rig.resetMotion();
    lastListenDist = -1;
    effects.reset();
    hud.showFlash('RESET TO GRID');
  };

  const exportCsv = () => {
    const blob = new Blob([sim.telemetry.toCSV()], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `apexgp-telemetry-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    hud.showFlash('TELEMETRY CSV EXPORTED');
  };

  // Debug/test hook (used by Playwright smoke tests and for manual inspection in devtools).
  (window as unknown as { __apex: unknown }).__apex = {
    sim,
    setAutopilot(on: boolean) { autopilot = on ? new TestDriver(sim) : null; },
    get paused() { return paused; },
    get race() { return race; },
    get crew() { return crew; },
    frameCpu,
    get dynamicScale() { return rig.dynamicScale; },
    get mode() { return mode; },
    startPractice,
    startWeekend,
    offerQuickRace,
    startQuickRace,
    tips,
    updateTips,
    showMenu,
    setPaused,
    reset: resetCar,
    assists,
    menu,
    renderer: rig.renderer,
    rig,
    audio,
    effects,
    /** Inspection camera: world position and look-at target (three.js coords), or null to resume. */
    lookFrom(pos: [number, number, number] | null, target?: [number, number, number]) { debugView = pos ? { pos, target: target ?? [0, 0, 0] } : null; rig.resetMotion(); },
  };
  let debugView: { pos: [number, number, number]; target: [number, number, number] } | null = null;

  // Lock-up hint: with ABS off a held brake KEY is 100 % pedal, which locks the fronts once the
  // downforce fades (below ~220 km/h), and a locked tyre cannot steer. Say so instead of leaving
  // the player to guess (2026-12-04 feedback: "cannot brake and turn at the same time").
  let lockTime = 0, lastLockHint = -Infinity;
  let lastT = performance.now();
  const hazeA = new THREE.Vector3(), hazeB = new THREE.Vector3();
  let fpsAcc = 0, fpsFrames = 0, fps = 0;
  let litBefore = 0;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const cpu0 = performance.now();
    const frameTime = Math.min(0.25, (now - lastT) / 1000);
    lastT = now;
    fpsAcc += frameTime; fpsFrames++;
    if (autoProbe && !autoProbe.done && mode !== 'menu' && !paused && !blocked()) autoProbe.frame(frameTime * 1000, !document.hidden);
    dynres?.frame(frameTime * 1000, !document.hidden);
    if (fpsAcc > 0.5) { fps = fpsFrames / fpsAcc; fpsAcc = 0; fpsFrames = 0; }

    uiSound.update(mainMenu.visible || careerUi.visible);
    // An upright phone shows "turn your phone": the drive waits behind it.
    const sideways = !!phone?.upright;
    input.mobile?.setActive(!paused && !blocked() && mode !== 'menu' && !flyover.active && !finishShow.active && !sideways && input.source !== 'gamepad');
    input.beginFrame();
    const a = input.takeActions();
    if (a.menu && !blocked()) toggleMenu(!menu.visible);
    if (a.pause && !blocked()) { if (menu.visible) toggleMenu(false); else setPaused(!paused); }
    if (a.help) help.classList.toggle('show');
    if (a.pitMenu && !blocked()) radio.toggle();
    if (a.askTyre && !blocked()) radio.askTyre();
    if (a.reset && !blocked()) resetCar();
    if (a.camera) nextCamera();
    if (a.telemetry) overlay.setVisible(!overlay.visible);
    if (a.toggleAbs) hud.showFlash(`ANTI-LOCK BRAKES ${LEVEL_SHORT[menu.cycle('abs')]}`);
    if (a.toggleTc) hud.showFlash(`TRACTION CONTROL ${LEVEL_SHORT[menu.cycle('tractionControl')]}`);
    if (a.toggleAuto) { menu.setAutoShift(!assists.autoShift); hud.showFlash(`GEARBOX ${assists.autoShift ? 'AUTO' : 'MANUAL (Q/E)'}`); }
    if (a.toggleAssist) hud.showFlash(`STEERING ASSIST ${LEVEL_SHORT[menu.cycle('steering')]}`);
    if (a.toggleBraking) hud.showFlash(`BRAKING ASSIST ${LEVEL_SHORT[menu.cycle('braking')]}`);
    if (a.exportCsv && !CRAZYGAMES) exportCsv(); // portals do not allow file downloads
    if (a.racingLine) {
      setLine(LINE_MODES[(LINE_MODES.indexOf(racingLine.mode) + 1) % LINE_MODES.length]);
      hud.showFlash(`RACING LINE ${racingLine.mode === 'corners' ? 'CORNERS ONLY' : racingLine.mode.toUpperCase()}`);
    }
    if (a.mute) { hud.showFlash(audio.toggleMute() ? 'SOUND MUTED' : `SOUND ${Math.round(audio.settings.volume * 100)} %`); if (mainMenu.visible) mainMenu.refresh(); }
    if (a.volumeUp || a.volumeDown) hud.showFlash(`SOUND ${Math.round(audio.nudgeVolume(a.volumeUp ? 0.1 : -0.1) * 100)} %`);
    if (a.quality) {
      const next = pendingQuality ?? PRESET_ORDER[(PRESET_ORDER.indexOf(quality) + 1) % PRESET_ORDER.length];
      try { localStorage.setItem(QUALITY_KEY, next); localStorage.removeItem(OLD_AUTO_FLAG_KEY); } catch { /* ignore */ }
      location.reload();
      return;
    }

    let alpha = 1;
    const finishingField = !!race && race.player.finished && race.phase !== 'complete' && modal.visible;
    const frozen = paused || flyover.active || (blocked() && !finishingField) || sideways;
    const sim0 = performance.now();
    if (!frozen) {
      alpha = loop.advance(frameTime, (dt) => {
        if (autopilot) { autopilot.drive(cmd); if (race && !race.started) cmd.throttle = 0; } else input.sample(dt, sim.vehicle.vx, cmd);
        sim.driverInput.device = autopilot ? 2 : (input.source === 'phone' || input.source === 'touch') ? 3 : input.source === 'gamepad' ? 1 : 0;
        sim.driverInput.keys = !autopilot && input.source === 'keyboard' ? input.keyMask : 0;
        const wasTiming = sim.timing.timing;
        const lapsBefore = sim.timing.completedLaps.length;
        if (mode === 'practice' && autopilot) autopilotUsedOnLap = true;
        if (race) race.step(cmd); else sim.step(cmd);
        // Race and qualifying laps in the standard car count for the circuit's record and medals too.
        if (mode !== 'practice' && !careerRound && !autopilot && sim.timing.completedLaps.length > lapsBefore) {
          const lap = sim.timing.completedLaps[lapsBefore];
          if (lap.valid && recordPracticeLap(trackId, lap.time)) newBest = true;
        }
        if (mode === 'practice' && sim.timing.completedLaps.length > lapsBefore) {
          const lap = sim.timing.completedLaps[lapsBefore];
          if (careerPractice) {
            // The team car is not the standard one: its laps do not touch the practice records.
            if (lap.valid && !autopilotUsedOnLap && lap.time <= careerPractice.target) { careerUi.passPractice(); hud.showFlash('PRACTICE GOAL MET · ENTER: BACK TO THE WEEKEND', 4); }
          } else {
            if (lap.valid && !autopilotUsedOnLap && recordPracticeLap(trackId, lap.time)) hud.showFlash(`NEW PERSONAL BEST · ${formatLap(lap.time)}`, 2.5);
            if (lap.valid && !autopilotUsedOnLap) ghost.finish(lap.time, sim.curr);
            if (!autopilotUsedOnLap) offerQuickRace();
          }
          ghost.reset();
          autopilotUsedOnLap = !!autopilot;
        }
        if (mode === 'practice') {
          if (sim.timing.timing) ghost.sample(sim.timing.currentLapTime, sim.curr);
          else if (wasTiming) ghost.reset();
        }
      });
    } else {
      loop.reset();
    }
    frameCpu.simMs = performance.now() - sim0;
    practiceBanner.hidden = !(mode === 'practice' && careerPractice);
    circuitMap.hidden = mode === 'menu';
    // The phone layout has no map, radar, road strip or name tags: do not work on what is not shown.
    if (!TOUCH && !circuitMap.hidden && now >= nextMapTime) {
      nextMapTime = now + 100;
      const pos = outline.getPointAtLength(mapLength * sim.s / sim.track.length);
      marker.setAttribute('cx', String(pos.x));
      marker.setAttribute('cy', String(pos.y));
      const control=race?.control;
      const visible=!!control && control.flag!=='green' && !control.paceCarInGarage;
      controlMarker.setAttribute('visibility',visible?'visible':'hidden');
      if (visible && control) {
        const distance=control.flag==='safety'||control.flag==='restart'?control.paceDistance:control.hazard;
        const point=outline.getPointAtLength(mapLength * sim.track.wrapS(distance)/sim.track.length);
        controlMarker.setAttribute('cx',String(point.x)); controlMarker.setAttribute('cy',String(point.y));
      }
    }
    safetyCar.update(race);
    incidentView.update(race);
    hud.setYellowSectors(race?.control.yellow ?? NO_YELLOW);
    crew?.update(race);
    rain.update(Math.max(race?.water ?? 0, wet && mode !== 'menu' ? 0.3 : 0), race?.time ?? now / 1000, rig.camera);
    wetCars.length = 0;
    trackView.setWater(race?.water ?? 0);
    trackView.update(rig.camera.position.x, rig.camera.position.z);
    radar.update(TOUCH || frozen || modal.visible ? null : race, now);
    roadStrip.update(TOUCH || mode !== 'race' || modal.visible || mainMenu.visible ? null : race, now);
    frameCpu.steps = frozen ? 0 : loop.stepsLastFrame;
    if (race) {
      for (const c of race.cars) {
        if (c.isPlayer) continue;
        const v = aiView(c.driver);
        interpolateSnapshot(c.sim.prev, c.sim.curr, race.drawAt(c, alpha), aiSnap);
        v.setCompound(c.stint?.compound ?? 'soft');
        v.lift = crew?.lift(c.index) ?? 0;
        v.update(aiSnap);
        if (wet) { v.root.userData.reflect = true; wetCars.push({ x: aiSnap.x, y: aiSnap.y, yaw: aiSnap.yaw, speed: c.sim.vehicle.speed }); }
        const dx = aiSnap.x - rig.camera.position.x, dz = -aiSnap.y - rig.camera.position.z;
        const d2 = dx * dx + dz * dz;
        if (TOUCH) v.setDetail(d2 < PHONE_CAR_DETAIL ** 2 ? 1 : 2);
        else v.setDetail(d2 < LOD_DIST[0] ** 2 ? 0 : d2 < LOD_DIST[1] ** 2 ? 1 : 2);
        const cv = c.sim.vehicle;
        if (!frozen) v.setRearLight(cv.speed > 28 && (cv.brake > 0.05 || cv.throttle < 0.02), frameTime);
      }
      if (modal.visible) raceHud.hideAll(); else raceHud.update(race, frameTime);
      const pos = race.player.position;
      if (race.started && pos !== lastPos && !race.player.finished && now - posFlashAt > 1200) {
        hud.showFlash(`P${pos}`, 1);
        posFlashAt = now;
        lastPos = pos;
      }
    } else if (mode === 'qualifying') {
      const done = sim.timing.completedLaps.length - qualiFrom;
      raceHud.quali(done + 1, QUALI_LAPS, qualiBest(), sim.timing.timing);
      // The timing already throws such a lap away; say so at the moment it happens.
      if (!sim.timing.timing || !sim.timing.invalid) lapDeletedShown = false;
      else if (!lapDeletedShown && sim.offTrack && weekend?.penalties === 'strict') { lapDeletedShown = true; hud.showFlash('LAP TIME DELETED · TRACK LIMITS', 2.5); }
      if (done >= QUALI_LAPS && !blocked()) endQualifying();
    }
    if (!paused && !autopilot && input.source === 'keyboard' && assists.abs === 'off') {
      const fw = sim.vehicle.wheels;
      const locked = sim.vehicle.vx > 8 && Math.min(fw[0].slipRatio, fw[1].slipRatio) < -0.35;
      lockTime = locked ? lockTime + frameTime : 0;
      if (lockTime > 0.35 && performance.now() - lastLockHint > 15000) {
        hud.showFlash('FRONTS LOCKED · ABS OFF · EASE OFF THE BRAKE TO TURN · 1 = ABS', 3);
        lastLockHint = performance.now();
      }
    } else lockTime = 0;
    interpolateSnapshot(sim.prev, sim.curr, alpha, view);
    car.setCompound(race?.player.stint?.compound ?? 'soft');
    car.lift = crew?.lift(race?.player.index ?? -1) ?? 0;
    car.setDriverHead(mode === 'menu' || cameras.mode !== 'tvpod' || !!debugView);
    document.body.classList.toggle('race-hud', mode === 'race');
    document.body.classList.toggle('cockpit-cam', mode !== 'menu' && cameras.mode === 'cockpit');
    car.update(view);
    contactShadows.update(shadowRoots);
    racingLine.update(sim.s, sim.vehicle.speed);
    // From behind the car its ~50 parts cannot be seen.
    if (TOUCH && car.steeringWheel) car.steeringWheel.root.visible = cameras.mode !== 'chase';
    if (car.steeringWheel?.root.visible) car.steeringWheel.update(view.steerInput, sim.vehicle.rpm / params.engine.limiterRpm, sim.vehicle.gear, sim.vehicle.speed * 3.6, paused ? 0 : frameTime);
    if (!frozen) effects.update(frameTime, view, sim.vehicle, rig.camera, rig.renderer);
    if (!paused) {
      // Camera shake: kerbs and bumps through the suspension, plus a light buffet at high speed.
      const v = sim.vehicle;
      let kerb = 0, bump = 0;
      for (const w of v.wheels) { if (w.surface.surface === 1) kerb += 0.25; bump += Math.abs(w.compressionVel); }
      const fast = Math.min(1, v.speed / 40);
      cameras.shake = Math.min(1, kerb * fast * 0.9 + Math.min(0.5, bump * 0.6) + 0.15 * Math.max(0, (v.speed - 50) / 40));
    } else cameras.shake = 0;
    ghostButton.hidden = mode !== 'practice';
    ghost.show(mode === 'practice' && sim.timing.timing ? sim.timing.currentLapTime : -1);
    timingPanel.hidden = mode === 'menu' || !!frozen;
    if (timingPanel.hidden) rearPointer = null;
    const rear = !timingPanel.hidden && (input.rearViewHeld || rearPointer !== null);
    if (rear !== lookingBack) {
      lookingBack = rear;
      cameras.snap();
      rig.resetMotion();
      lastListenDist = -1;
      rearButton.classList.toggle('active', rear);
      if (rear) tips.used('rear');
    }
    updateTips(frameTime, !!frozen);
    if (lobby.group.visible && !debugView) lobby.update(frameTime, rig.camera);
    else cameras.update(view, frameTime, lookingBack);
    if (debugView) { rig.camera.position.set(...debugView.pos); rig.camera.lookAt(...debugView.target); }
    if (flyover.active && mode !== 'race') { flyover.onEnd = () => {}; flyover.stop(); }
    const sweep = paused ? null : flyover.update(frameTime);
    if (sweep) { rig.camera.position.set(...sweep.pos); rig.camera.lookAt(...sweep.target); }
    // A tone as each start light comes on, and a longer one when they go out.
    const lit = mode === 'race' && race ? race.lightsLit : 0;
    if (lit > litBefore) uiSound.cue('beep');
    else if (lit === 0 && litBefore === 5) uiSound.cue('go');
    litBefore = lit;
    if (finishShow.active) {
      if (mode !== 'race') cancelFinishShow();
      else if (!frozen) finishShow.update(frameTime);
    }
    if (finishShow.stage === 'podium') {
      for (const o of hiddenForPodium) o.visible = false;
      podium.update(paused ? 0 : frameTime);
      const shot = podium.view(finishShow.time, rig.camera.aspect);
      rig.camera.fov = 45; rig.camera.updateProjectionMatrix();
      rig.camera.position.set(...shot.pos); rig.camera.lookAt(...shot.target);
    }
    if (!paused) {
      const v = sim.vehicle;
      car.setRearLight(v.speed > 28 && (v.brake > 0.05 || v.throttle < 0.02), frameTime);
      if (rig.heatHaze) {
        // Plume from the exhaust, carried back and rising; strongest on throttle at high revs.
        const c = Math.cos(view.yaw), sn = Math.sin(view.yaw);
        const ex = exhaustOutlet(params), len = 1.1 + v.speed * 0.012;
        hazeA.set(view.x + c * ex.x, ex.y + view.heave, -(view.y + sn * ex.x));
        hazeB.set(view.x + c * (ex.x - len), ex.y + 0.18, -(view.y + sn * (ex.x - len)));
        const rpmFrac = Math.min(1, v.rpm / params.engine.limiterRpm);
        rig.camera.updateMatrixWorld();
        rig.heatHaze.setPlume(rig.camera, hazeA, hazeB, 1.4 * (0.35 + 0.65 * v.throttle) * (0.5 + 0.5 * rpmFrac), now / 1000);
      }
    }
    if (wet) { car.root.userData.reflect = true; wetCars.push({ x: view.x, y: view.y, yaw: view.yaw, speed: sim.vehicle.speed }); wet.spray.set(wetCars); }
    // Light, weather and scenery follow the camera round the lap (circuits that cross several countries).
    { const c = rig.camera.position; sim.track.project(c.x, -c.z, cameraAt); rig.setPlace(cameraAt.s, sim.track.length); trackView.setPlace(cameraAt.s, sim.track.length); rig.prepare(trackView.ahead); }
    rig.render(paused ? 0 : frameTime, car.root);
    const screen = rig.renderer.domElement;
    if (!TOUCH) nameTags.update(modal.visible || mainMenu.visible || mode !== 'race' ? null : race, rig.camera,
      screen.clientWidth, screen.clientHeight, (c) => aiView(c.driver).root.position);
    if (!paused) {
      const v = sim.vehicle;
      carPos.set(view.x, 0.6, -view.y);
      const dist = rig.camera.position.distanceTo(carPos);
      if (lastListenDist >= 0 && frameTime > 0) radialSpeed += ((dist - lastListenDist) / frameTime - radialSpeed) * Math.min(1, frameTime * 12);
      else radialSpeed = 0;
      lastListenDist = dist;
      camLocal.copy(carPos).applyMatrix4(rig.camera.matrixWorldInverse);
      audio.update({
        rpm: v.rpm, load: v.throttle * v.tcFactor, shifting: v.shiftTimer > 0, speed: v.speed,
        wheels: v.wheels.map((w) => ({ phi: w.forces.phi, slipRatio: w.slipRatio, surface: w.surface.surface })),
        mode: (debugView ? 'trackside' : cameras.mode === 'tvpod' ? 'chase' : cameras.mode) as ListenerMode,
        distance: dist, radialSpeed: Math.max(-120, Math.min(120, radialSpeed)),
        pan: Math.atan2(camLocal.x, -camLocal.z) / (Math.PI / 2),
      }, v.gear, sim.wallHits);
    }
    setPlaying(mode !== 'menu' && !paused && !blocked() && !guide.open);
    const qualityLabel = rig.dynamicScale < 1 ? `${quality} ${Math.round(rig.dynamicScale * 100)}%` : quality;
    radio.update(race, paused || modal.visible || mode !== 'race');
    stewardPopup.update(frameTime, paused || modal.visible || mode !== 'race' || !race);
    hud.forgiveTrackLimits = mode === 'qualifying' && weekend?.penalties !== 'strict';
      hud.update(sim, assists, { camera: lookingBack ? "rear view" : CAMERA_LABEL[cameras.mode], quality: qualityLabel, fps, input: autopilot ? 'autopilot' : input.source, brakingActive: sim.brakingAssist.active > 0.02 }, frameTime);
    const me = race?.player;
    const mayRejoin = menu.autoRejoin && mode !== 'menu' && !frozen && !blocked() && !finishShow.active && !autopilot
      && (!race || !me || (race.started && !me.finished && !me.retired && !me.inPit && !me.stint?.active && !me.stint?.guiding));
    if (autoRejoin.update(frozen ? 0 : frameTime, sim, mayRejoin)) rejoinHere();
    rejoinCard?.show(autoRejoin.left);
    phone?.update({
      rejoin: autoRejoin.left, cancelRejoin: () => autoRejoin.cancel(), mode, sim, race, driving: mode !== 'menu' && !frozen && !blocked() && !finishShow.active,
      qualiLap: sim.timing.timing ? `Lap ${Math.min(QUALI_LAPS, sim.timing.completedLaps.length - qualiFrom + 1)} / ${QUALI_LAPS}` : 'Out lap',
    }, frameTime, now);
    overlay.draw(sim);
    frameCpu.renderMs = rig.frameStats.cpuMs;
    frameCpu.totalMs = performance.now() - cpu0;
  };

  platformLoaded();
  let seenGuide = false;
  try { seenGuide = localStorage.getItem('rushform.v4.guideSeen') === '1'; } catch { /* First visit. */ }
  const firstVisit = phone ? phone.firstVisit : !seenGuide;
  const pendingStart = takePendingStart();
  if (!pendingStart) phoneMenu?.openHome(); // a phone always opens on Home
  // Straight into a session (a circuit change, a portal's first drive, ?mode=practice): no ending to watch.
  const direct = !!pendingStart || new URLSearchParams(location.search).get('mode') === 'practice' || ((CRAZYGAMES || TOUCH) && firstVisit);
  const skipped = import.meta.env.DEV && skipJuniors((c) => careerUi.set(c));
  if (skipped) {
    showMenu();
    mainMenu.setVisible(false);
    careerUi.open();
  } else if (new URLSearchParams(location.search).get('mode') === 'practice' || pendingStart === 'practice'
    // A portal visitor's first screen is the track: one click (the guide) from driving.
    || ((CRAZYGAMES || TOUCH) && firstVisit && !pendingStart)) startPractice();
  else if (pendingStart === 'grandprix') startWeekend(mainMenu.settings);
  else if (pendingStart === 'quick') mainMenu.onQuickRace(mainMenu.settings);
  else if (pendingStart === 'career' && CAREER_OPEN && careerUi.nextTrack() === trackId) {
    showMenu();
    mainMenu.setVisible(false);
    careerUi.openWeekend();
  } else if (pendingStart === 'championship' && championship && currentTrack(championship) === trackId) {
    showMenu();
    startWeekend(championship.settings, true);
  } else showMenu();
  rig.setPlace(sim.track.project(sim.vehicle.x, sim.vehicle.y, cameraAt).s, sim.track.length); trackView.setPlace(cameraAt.s, sim.track.length);
  await rig.compile();
  // Straight into a session the wipe runs while the first frames draw; to the menu it is waited for.
  if (direct) void finishLoader(true, pendingStart ? 2200 : 0); else await finishLoader(false, 2200);
  if (!seenGuide && !phone) { // a phone teaches while driving (mobile/mobileScreen.ts)
    openGuide();
    await new Promise<void>(resolve => guide.addEventListener('close', () => resolve(), { once: true }));
  }
  requestAnimationFrame(frame);
}

/** Full-screen message in place of the game (the #boot element), for when it cannot start. */
function showStartError(title: string, body: string, detail?: string): void {
  const b = document.getElementById('boot');
  if (!b) return;
  b.className = 'boot boot-error';
  b.replaceChildren();
  const box = document.createElement('div');
  const h = document.createElement('h2');
  h.textContent = title;
  const p = document.createElement('p');
  p.textContent = body;
  box.append(h, p);
  if (detail) {
    const d = document.createElement('code');
    d.textContent = detail;
    box.append(d);
  }
  b.append(box);
}

function hasWebGL2(): boolean {
  if (new URLSearchParams(location.search).get('simulate') === 'nowebgl') return false; // to test the message
  try { probe = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }); return !!probe; } catch { return false; }
}

if (!hasWebGL2()) {
  showStartError(
    'Your browser cannot run RUSHFORM',
    'The game needs WebGL 2 (3D graphics in the browser). Use a current version of Chrome, Edge, Firefox or Safari, '
    + 'and make sure hardware acceleration is turned on in the browser settings. On some computers, updating the graphics driver helps.',
  );
} else {
  void boot().catch((err) => {
    showStartError('RUSHFORM could not start', 'Something went wrong while starting the game. Reloading the page often helps.', (err as Error).message);
    console.error(err);
  });
}
